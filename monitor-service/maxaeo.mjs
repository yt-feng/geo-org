/** Server-side MaxAEO REST adapter. No retries here — the scheduler owns reconciliation. */
const BASE = 'https://maxaeo.cn/geoapi/geodata/developer';
const PAGING = ['cursor', 'page_size'];
const PERIOD = ['brand_id', 'platform', 'start_date', 'end_date'];
const brandFields = {
  list_brands: PAGING,
  get_brand_overview: PERIOD,
  get_query_trend: [...PERIOD, 'query_id', ...PAGING],
  get_query_answers: [...PERIOD, 'query_id', ...PAGING],
  list_competitors: ['brand_id', ...PAGING],
  get_citation_sources: [...PERIOD, ...PAGING],
  get_sentiment: [...PERIOD, 'query_id'],
  list_optimization_actions: ['brand_id', 'run_id', 'status', 'platform', 'action_id', ...PAGING],
  list_content_assets: ['brand_id', ...PAGING],
};
export const BRAND_ENDPOINTS = Object.freeze(Object.keys(brandFields));
const SUBMIT = ['platform', 'query', 'priority', 'thinking', 'country', 'monitor_date', 'wait_seconds'];
const LIST = ['page', 'page_size', 'start_time', 'end_time', 'platform', 'status', 'keyword'];

export class MaxAEOError extends Error {
  constructor(ret, message, {uncertain = false, httpStatus = 0, traceId = ''} = {}) {
    super(message);
    this.name = 'MaxAEOError';
    Object.assign(this, {ret, uncertain, httpStatus, traceId});
  }
}

function requireParam(ok, field) {
  if (!ok) throw new MaxAEOError(1001, 'MaxAEO 参数错误（' + field + '）');
}

function fields(params, allowed) {
  requireParam(params && typeof params === 'object' && !Array.isArray(params), 'JSON');
  const body = {};
  for (const [name, value] of Object.entries(params)) {
    requireParam(allowed.includes(name), '未知字段');
    if (value === undefined) continue;
    requireParam(['string', 'boolean', 'number'].includes(typeof value) &&
      (typeof value !== 'number' || Number.isSafeInteger(value)), name);
    body[name] = value;
  }
  return body;
}

function nonempty(value, limit) {
  return typeof value === 'string' && /[^\s\p{Cf}\p{Cc}]/u.test(value) &&
    (!limit || [...value.trim()].length <= limit);
}

function integer(value, min = 1, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && min <= value && value <= max;
}

function brandParams(name, params) {
  requireParam(BRAND_ENDPOINTS.includes(name), '品牌接口');
  const body = fields(params, brandFields[name]);
  if (name !== 'list_brands') requireParam(integer(body.brand_id), 'brand_id');
  if (name === 'get_query_answers') requireParam(integer(body.query_id), 'query_id');
  for (const id of ['query_id', 'action_id', 'run_id']) {
    if (id in body) requireParam(integer(body[id]), id);
  }
  if ('action_id' in body) requireParam('run_id' in body, 'run_id');
  if ('page_size' in body) requireParam(integer(body.page_size, 1, 50), 'page_size');
  if ('start_date' in body || 'end_date' in body) {
    const days = [body.start_date, body.end_date].map(value => {
      const ms = Date.parse(value);
      requireParam(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value, '日期');
      return ms;
    });
    requireParam(days[1] >= days[0] && days[1] - days[0] < 90 * 86400000, '日期区间');
  }
  return body;
}

function message(msg, token) {
  let text;
  if (typeof msg === 'string') {
    try {
      const parsed = JSON.parse(msg);
      text = parsed?.zh || parsed?.en;
    } catch {
      text = msg;
    }
  }
  if (typeof text !== 'string' || !text) return 'MaxAEO 请求失败';
  return text.replaceAll(token, '[已隐藏]').replace(/gdev_[\w-]+/gi, '[已隐藏]').slice(0, 300);
}

export function createMaxAEO({apiKey, brandToken, fetchImpl = fetch, timeoutMs = 30000} = {}) {
  async function post(path, params) {
    const brand = path.startsWith('/brand/');
    const token = (brand ? brandToken : apiKey)?.trim();
    if (!token) {
      throw brand ? new MaxAEOError(1054, '需要 MaxAEO 品牌读取授权') :
        new MaxAEOError(1030, '未配置 MaxAEO 问答凭据');
    }
    const body = JSON.stringify(params);
    requireParam(new TextEncoder().encode(body).byteLength <= 65536, '请求体超过 64 KiB');
    const submit = path === '/task/submit';
    const controller = new AbortController();
    const duration = params.wait_seconds ? Math.max(timeoutMs, (params.wait_seconds + 15) * 1000) : timeoutMs;
    const timer = setTimeout(() => controller.abort(), duration);
    let httpStatus = 0;
    let traceId = '';
    try {
      const response = await fetchImpl(BASE + path, {
        // Workers compatibility dates before 2026-12-22 reject redirect: error.
        // Never forward a credential. All 3xx responses fail the status check below.
        method: 'POST', redirect: 'manual', signal: controller.signal, body,
        headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
      });
      httpStatus = response.status;
      traceId = response.headers.get('ipalfish-trace-id') || '';
      if (httpStatus !== 200) {
        throw new MaxAEOError(-1, 'MaxAEO HTTP ' + httpStatus, {
          uncertain: submit && ![404, 405].includes(httpStatus), httpStatus, traceId,
        });
      }
      const data = await response.json(); // Some replies use text/plain.
      if (Number.isInteger(data?.ret) && data.ret !== 1) {
        throw new MaxAEOError(data.ret, message(data.msg, token), {
          uncertain: submit && data.ret === -1, httpStatus, traceId,
        });
      }
      const ent = data?.data?.ent;
      const task = path.startsWith('/task/') && path !== '/task/key/list';
      if (data?.ret !== 1 || !ent || typeof ent !== 'object' || Array.isArray(ent) ||
          (task && (!nonempty(ent.task_id, 64) || !nonempty(ent.status) ||
            (params.task_id && params.task_id !== ent.task_id)))) {
        throw new MaxAEOError(-1, 'MaxAEO 响应格式异常', {uncertain: submit, httpStatus, traceId});
      }
      if (ent.items === null) ent.items = [];
      if (ent.platforms === null) ent.platforms = [];
      return ent;
    } catch (error) {
      if (error instanceof MaxAEOError) throw error;
      // Fetch and JSON exceptions can contain sensitive URLs, tokens or answer text.
      throw new MaxAEOError(-1, controller.signal.aborted ? 'MaxAEO 请求超时' : (httpStatus ? 'MaxAEO 响应解析失败' : 'MaxAEO 连接失败'),
        {uncertain: submit, httpStatus, traceId});
    } finally {
      clearTimeout(timer);
    }
  }

  async function byId(path, id) {
    requireParam(nonempty(id, 64), 'task_id');
    return post(path, {task_id: id.trim()});
  }

  return {
    platforms: () => post('/platforms/get', {}),
    async submit(params) {
      const body = fields(params, SUBMIT);
      requireParam(nonempty(body.platform), 'platform');
      requireParam(nonempty(body.query, 4096), 'query');
      body.platform = body.platform.trim().toLowerCase();
      body.query = body.query.trim();
      if ('priority' in body) requireParam(integer(body.priority, 0, 2), 'priority');
      if ('thinking' in body) requireParam(typeof body.thinking === 'boolean', 'thinking');
      if ('wait_seconds' in body) requireParam(integer(body.wait_seconds, 0, 120), 'wait_seconds');
      if (body.country === '') delete body.country;
      if ('country' in body) requireParam(/^[a-z]{2}$/i.test(body.country), 'country');
      return post('/task/submit', body);
    },
    get: id => byId('/task/get', id),
    cancel: id => byId('/task/cancel', id),
    retry: id => byId('/task/retry', id),
    async list(params = {}) {
      const body = fields(params, LIST);
      if ('page' in body) requireParam(integer(body.page), 'page');
      if ('page_size' in body) requireParam(integer(body.page_size, 1, 100), 'page_size');
      if ('keyword' in body) requireParam(typeof body.keyword === 'string' && [...body.keyword].length <= 256, 'keyword');
      if ('start_time' in body && 'end_time' in body) requireParam(body.end_time > body.start_time, 'end_time');
      return post('/task/key/list', body);
    },
    async brand(name, params = {}) {
      return post('/brand/' + name, brandParams(name, params));
    },
  };
}
