import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BRAND_ENDPOINTS, createMaxAEO, MaxAEOError} from '../monitor-service/maxaeo.mjs';

// Synthetic fixtures only. A missing stub must never dispatch a metered request.
const apiKey = 'offline-question-token';
const brandToken = 'offline-brand-token';
const base = 'https://maxaeo.cn/geoapi/geodata/developer';
const params = {platform: 'doubao', query: '如何选择品牌？'};
const task = {...params, task_id: 'task_example', status: 'queued', credits: 3};
const success = ent => new Response(JSON.stringify({ret: 1, data: {ent}}));
const failure = (ret, msg = '请求失败') =>
  Response.json({ret, msg}, {headers: {'ipalfish-trace-id': 'test-trace'}});
function client(fetchImpl, extra = {}) {
  return createMaxAEO({apiKey, brandToken, fetchImpl, ...extra});
}
const invalid = {name: 'MaxAEOError', ret: 1001, uncertain: false};

test('platforms: live status, prices, statistics and new fields survive text/plain JSON', async () => {
  const row = {platform: 'example-app', region: 'domestic', platform_status: 'maintenance',
    p1_credits: 7, p2_credits: 4, has_stats: false, success_rate: 0, future: 'metadata'};
  const ent = {platforms: [row.platform], items: [row]};
  let request;
  const api = client(async (url, init) => {
    request = {url, init};
    return success(ent);
  });
  assert.deepEqual(await api.platforms(), ent);
  assert.equal(request.url, base + '/platforms/get');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.redirect, 'manual');
  assert.equal(request.init.body, '{}');
  assert.equal(request.init.headers.Authorization, 'Bearer ' + apiKey);
  assert.equal(request.init.headers['Content-Type'], 'application/json');
});

test('all task routes use exact field names and keep raw answers, citation states and optional data', async () => {
  const requests = [];
  const answer = {...task, status: 'succeeded', answer: '原文', result_json: '{"extra":1}',
    share_link: 'https://example.org/share',
    raw_result: {rawContent: '原文', references: [{cited: true}, {cited: false}, {title: '未知'}],
      agentSteps: [{type: 'search', queries: ['检索']}], mediaCards: [{type: 'image'}], elapsedMs: '17'}};
  const list = {page: 1, page_size: 100, start_time: 1, end_time: 2, keyword: '选择', status: 'pending', platform: 'doubao'};
  const options = {...params, thinking: false, priority: 2, country: 'US', wait_seconds: 10, monitor_date: '2026-10-01'};
  const replies = [task, answer, {...task, status: 'running'}, {...task, status: 'dispatching',
    error_code: 'retry_uncertain'}, {total: 0, items: null}];
  const api = client(async (url, init) => {
    requests.push([url, JSON.parse(init.body)]);
    return success(replies.shift());
  });
  assert.deepEqual(await api.submit({...options, platform: 'DouBao', query: ' ' + params.query + '  '}), task);
  assert.deepEqual(await api.get(task.task_id), answer);
  assert.equal((await api.cancel(task.task_id)).status, 'running');
  assert.equal((await api.retry(task.task_id)).error_code, 'retry_uncertain');
  assert.deepEqual(await api.list(list), {total: 0, items: []});
  const id = {task_id: task.task_id};
  assert.deepEqual(requests, [
    [base + '/task/submit', options], [base + '/task/get', id], [base + '/task/cancel', id],
    [base + '/task/retry', id], [base + '/task/key/list', list],
  ]);
});

test('nine read-only brand routes are allowlisted, use independent OAuth and preserve pagination', async () => {
  const requests = [];
  const page = {page_size: 50, cursor: 'opaque'};
  const range = {brand_id: 1, start_date: '2026-01-01', end_date: '2026-03-31', platform: 'kimi'};
  const examples = {
    list_brands: page,
    get_brand_overview: range,
    get_query_trend: {...range, ...page, query_id: 9},
    get_query_answers: {...range, ...page, query_id: 9},
    list_competitors: {brand_id: 1, ...page},
    get_citation_sources: {...range, ...page},
    get_sentiment: {...range, query_id: 9},
    list_optimization_actions: {brand_id: 1, run_id: 2, action_id: 3},
    list_content_assets: {brand_id: 1, ...page},
  };
  const api = client(async (url, init) => {
    requests.push({url, token: init.headers.Authorization, body: JSON.parse(init.body)});
    return success({items: null, total: 0, next_cursor: 'more'});
  });
  assert.deepEqual(BRAND_ENDPOINTS, Object.keys(examples));
  for (const [name, body] of Object.entries(examples)) {
    assert.deepEqual(await api.brand(name, body), {items: [], total: 0, next_cursor: 'more'});
    assert.deepEqual(requests.at(-1), {url: base + '/brand/' + name, token: 'Bearer ' + brandToken, body});
  }
});

test('credentials never fall through to the other account or appear in a local error', async () => {
  let calls = 0;
  const blocked = async () => { calls++; };
  await assert.rejects(client(blocked, {apiKey: ''}).submit(params), {ret: 1030, uncertain: false});
  await assert.rejects(client(blocked, {brandToken: ''}).brand('list_brands'), {ret: 1054, uncertain: false});
  assert.equal(calls, 0);
  const api = client(async () => failure(1030, JSON.stringify({zh: '凭据错误 ' + apiKey, en: 'Invalid'})));
  await assert.rejects(api.platforms(), error => {
    assert.ok(error instanceof MaxAEOError);
    assert.equal(error.ret, 1030);
    assert.equal(error.traceId, 'test-trace');
    assert.equal(error.httpStatus, 200);
    assert.match(error.message, /凭据错误/);
    assert.ok(!error.message.includes(apiKey));
    return true;
  });
});

test('invalid parameters, extra fields, bad routes and excessive query sizes fail before fetch', async () => {
  let calls = 0;
  const api = client(async () => { calls++; return success(task); });
  for (const changes of [{query: ' \u200b '}, {query: '问'.repeat(4097)}, {thinking: 'false'}, {wait_seconds: 121},
    {country: 'USA'}, {priority: 3}, {api_key: apiKey}, {platform: '大'.repeat(22000)}]) {
    await assert.rejects(api.submit({...params, ...changes}), invalid);
  }
  await assert.rejects(api.get(' '), invalid);
  await assert.rejects(api.retry('x'.repeat(65)), invalid);
  await assert.rejects(api.list({keyword: 'x'.repeat(257)}), invalid);
  await assert.rejects(api.list({page_size: 101}), invalid);
  await assert.rejects(api.list({start_time: 1, end_time: 1}), invalid);
  for (const [name, body] of [
    ['../task/submit', {}], ['__proto__', {}], ['list_brands', {page_size: 51}],
    ['list_brands', {brand_id: 1}], ['list_competitors', {brand_id: 1, start_date: '2026-01-01'}],
    ['get_query_answers', {brand_id: 1}], ['get_brand_overview', {brand_id: '1'}],
    ['get_query_trend', {brand_id: 1, start_date: '2026-01-01'}],
    ['get_query_trend', {brand_id: 1, start_date: '2026-01-01', end_date: '2026-04-01'}],
    ['get_sentiment', {brand_id: 1, start_date: '2026-02-30', end_date: '2026-03-03'}],
    ['list_optimization_actions', {brand_id: 1, action_id: 7}],
  ]) await assert.rejects(api.brand(name, body), invalid);
  assert.equal(calls, 0);
  await api.submit({...params, query: '🍋'.repeat(4096)});
  assert.equal(calls, 1);
});

test('unknown submit outcome: no duplicate request even if JSON, transport or server fails', async () => {
  for (const response of [
    () => failure(-1), () => new Response(null, {status: 502}), () => new Response('not json'),
    () => success({status: 'queued'}), () => Response.json({ret: 1}), () => Response.json({}),
    () => { throw new Error('upstream ' + apiKey); },
  ]) {
    let count = 0;
    const api = client(async () => { count++; return response(); });
    await assert.rejects(api.submit(params), error =>
      error.ret === -1 && error.uncertain === true && !error.message.includes(apiKey));
    assert.equal(count, 1);
    await assert.rejects(api.get(task.task_id), {ret: -1, uncertain: false});
  }
});

test('explicit rejections are distinguishable from ambiguous submissions', async () => {
  for (const ret of [1001, 1022, 1023, 1024, 1025, 1029, 1030, 1037]) {
    await assert.rejects(client(async () => failure(ret)).submit(params), {ret, uncertain: false});
  }
  for (const status of [404, 405]) {
    await assert.rejects(client(async () => new Response(null, {status})).submit(params),
      {httpStatus: status, uncertain: false});
  }
  await assert.rejects(client(async () => success(task)).get('task_wrong'), {ret: -1, uncertain: false});
});

test('client timeout aborts in-flight fetch without assuming a submit failed', async () => {
  const api = client((_, {signal}) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true});
  }), {timeoutMs: 5});
  await assert.rejects(api.submit(params), {ret: -1, uncertain: true, message: 'MaxAEO 请求超时'});
});

test('redirect is never followed or reported as a successful platform response', async () => {
  let calls=0;
  const api=client(async (_,init) => {
    assert.equal(init.redirect,'manual');
    calls++;
    return Response.redirect('https://example.test/',307);
  });
  await assert.rejects(api.platforms(),{httpStatus:307,uncertain:false});
  assert.equal(calls,1);
});
