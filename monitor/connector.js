import {platformName} from './platforms.js';

const docs = 'https://maxaeo.cn/docs/developers/';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
  {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]
));
const actions = {suggested: '待处理', todo: '计划做', doing: '进行中', published: '已发布', ignored: '已忽略'};
const statuses = {...actions, draft: '草稿', unlinked: '未关联', link_issue: '链接异常', record_only: '仅记录',
  waiting_citation: '等待引用', stale: '待更新', cited: '已引用', cited_no_brand: '引用但未提及品牌'};
const labels = {
  brand_id: '品牌 ID', name: '名称', website: '官网', created_at: '创建时间', platforms: '监控平台', query_count: '启用问法数',
  mention_rate: '提及率', avg_rank: '平均提及位置', rank: '排名', citation_count: '引用次数',
  platform: '平台', mention_count: '提及次数', valid_count: '有效回答数', query_id: '问法 ID', question: '问题', days: '每日数据',
  date: '日期', answer_id: '回答 ID', mentioned: '提及品牌', summary: '摘要', refs: '引用网页', configured: '已设为竞品',
  articles: '文章', title: '标题', url: '发布地址', positive_count: '正面回答', positive_rate: '正面占比',
  neutral_count: '中性回答', neutral_rate: '中性占比', negative_count: '负面回答', negative_rate: '负面占比',
  negative_summaries: '负面回答摘要', action_id: '建议 ID', run_id: '批次 ID', type: '类型', status: '状态',
  priority: '优先级', description: '建议说明', target_question: '目标问题', asset_id: '资产 ID', cited_count: '被引用次数',
  start_date: '开始日期', end_date: '结束日期', page_size: '每页条数', cursor: '翻页游标', total: '总条数', next_cursor: '下一页游标',
};
const period = ['brand_id', 'start_date', 'end_date', 'platform'];
const paging = ['page_size', 'cursor'];
const resources = {
  list_brands: {
    title: '品牌列表', description: '读取授权账户下已启用的品牌。选中一行即可在其他接口沿用该品牌 ID。',
    fields: paging, columns: ['name','brand_id','website','platforms','query_count','created_at'],
  },
  get_brand_overview: {
    title: '品牌概览', description: '比较整体提及率、平均位置、相对竞品排名和平台表现。',
    fields: period, columns: ['mention_rate','avg_rank','rank','citation_count','platforms'],
    nested: ['platform','mention_rate','mention_count','valid_count'],
  },
  get_query_trend: {
    title: '问法趋势', description: '按问法逐日查看提及和有效回答次数。点选一行可继续查看回答。',
    fields: [...period, 'query_id', ...paging], columns: ['question','query_id','days'], nested: ['date','mention_count','valid_count'],
  },
  get_query_answers: {
    title: '回答摘要', description: '问法 ID 可从“问法趋势”取得。每条回答最多返回 400 字摘要和 3 条引用。',
    fields: [...period,'query_id', ...paging], columns: ['date','platform','mentioned','rank','summary','refs','answer_id'],
    nested: ['title','url'],
  },
  list_competitors: {
    title: '竞品', description: '以北京时间最近 7 天为固定周期，涵盖已配置和系统发现的竞品。',
    fields: ['brand_id', ...paging], columns: ['name','configured','rank','mention_rate'],
  },
  get_citation_sources: {
    title: '引用来源', description: '按引用次数查看媒体及其代表文章，每个来源最多返回 3 篇。',
    fields: [...period, ...paging], columns: ['name','platform','citation_count','articles'], nested: ['title','url'],
  },
  get_sentiment: {
    title: '情感分析', description: '按品牌或单个问法查看情感分布。负面回答摘要最多 5 条，每条最多 200 字。',
    fields: [...period, 'query_id'],
    columns: ['positive_rate','positive_count','neutral_rate','neutral_count','negative_rate','negative_count','negative_summaries'],
  },
  list_optimization_actions: {
    title: '优化建议', description: '可按批次、状态和平台筛选。查询单条详情时，只需品牌 ID、批次 ID 和建议 ID。',
    fields: ['brand_id','run_id','status','platform','action_id', ...paging],
    columns: ['title','priority','status','summary','type','run_id','action_id'], nested: ['description','target_question'],
  },
  list_content_assets: {
    title: '内容资产', description: '查看内容发布地址、资产状态和被 AI 引用的次数。',
    fields: ['brand_id', ...paging], columns: ['title','status','cited_count','url','asset_id'],
  },
};
const taskRoutes = [
  ['平台清单', '/platforms/get', '本页平台表与新建监控时的实时单价、服务状态', 'list-platforms'],
  ['提交任务', '/task/submit', '启动监控或单题试跑，每个问题在每个平台单独提交', 'submit-task'],
  ['查询任务', '/task/get', '同步任务进度，取回原文、引用、搜索过程与媒体卡片', 'get-task'],
  ['任务列表', '/task/key/list', '核对当前 Key 的提交记录，找回提交结果不明的任务', 'list-tasks'],
  ['取消任务', '/task/cancel', '取消排队中的任务，以上游返回状态为准', 'cancel-task'],
  ['重试任务', '/task/retry', '重试 7 天内抓取失败的任务，沿用原任务 ID', 'retry-task'],
];
const brandPlatforms = ['doubao','deepseek','kimi','yuanbao','qianwen','wenxin','zhipu','xunfei','tiangong','metaso',
  'chatgpt','gemini','claude','perplexity','copilot','grok','google-ai-mode','google-ai-overview'];
const fmt = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit',
  day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false});
const time = value => value > 0 && Number.isFinite(new Date(value * 1000).getTime()) ? fmt.format(value * 1000) : '—';
const percent = n => typeof n === 'number' && Number.isFinite(n) ? Number((n * 100).toFixed(2)) + '%' : '—';
const asList = value => Array.isArray(value) ? value : [];
const link = (path, title) => `<a href="${docs}${path}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`;
const button = (id, label, disabled = false, cls = '') =>
  `<button type="button" data-mx="${id}" class="btn ${cls}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const table = (columns, body) => `<div class="table-wrap"><table><thead><tr>${columns.map(s => `<th scope="col">${esc(s)}</th>`).join('')}</tr></thead>
  <tbody>${body}</tbody></table></div>`;
const cell = content => `<td>${content}</td>`;
const pill = (text, active) => `<span class="mx-pill ${active ? 'mx-live' : ''}">${esc(text)}</span>`;

function website(url, title = url) {
  try {
    const u = new URL(url);
    if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password)
      return `<a target="_blank" rel="noopener noreferrer" href="${esc(u.href)}">${esc(title || u.hostname)} ↗</a>`;
  } catch { /* Some providers return text in place of a URL. */ }
  return esc(title || url || '—');
}

function display(field, value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (field.endsWith('_rate')) return percent(value);
  if (field === 'created_at') return time(value);
  if (field === 'platform') return esc(platformName(value));
  if (field === 'platforms') return asList(value).map(v => esc(platformName(v))).join('、') || '—';
  if (field === 'status') return esc(Object.hasOwn(statuses,value) ? statuses[value] : value);
  if (['url', 'website'].includes(field)) return website(value);
  if (['refs','articles'].includes(field)) {
    return asList(value).map(v => `<div>${website(v.url, v.title)}</div>`).join('') || '—';
  }
  if (field === 'days' && asList(value).length) {
    return `<details><summary>${value.length} 天明细</summary>${dataTable(resources.get_query_trend.nested, value)}</details>`;
  }
  if (Array.isArray(value)) return value.map(v => `<p>${esc(v)}</p>`).join('') || '—';
  return esc(value);
}

function dataTable(fields, rows, drill) {
  if (!rows.length) return '<p class="mx-callout">当前条件下没有记录。</p>';
  const titles = fields.map(k => labels[k]);
  if (drill) titles.unshift('继续查询');
  return table(titles, rows.map((row, i) => `<tr>
    ${drill ? cell(button('row:' + i, drill)) : ''}
    ${fields.map(k => cell(display(k, row[k]))).join('')}</tr>`).join(''));
}

function results(name, data) {
  const {columns, nested} = resources[name];
  if (name === 'get_brand_overview' || name === 'get_sentiment') {
    const stats = columns.slice(0,-1).map(k => `<div><span>${labels[k]}</span><strong>${display(k, data[k])}</strong></div>`).join('');
    const extra = name === 'get_brand_overview' ? dataTable(nested, asList(data.platforms)) :
      `<h4>负面回答摘要</h4>${display('negative_summaries', data.negative_summaries)}`;
    return `<div class="mx-kpis">${stats}</div>${extra}`;
  }
  if (name === 'list_optimization_actions' && data.action_id != null) {
    return `<dl class="mx-detail">${[...columns, ...nested].map(k => `<dt>${labels[k]}</dt><dd>${display(k, data[k])}</dd>`).join('')}</dl>`;
  }
  const drill = {list_brands:'查看概览', get_query_trend:'查看回答', list_optimization_actions:'查看详情'}[name];
  return dataTable(columns, asList(data.items), drill);
}

function platformTable(rows, ready) {
  const status = {normal:'正常', degraded:'服务波动', maintenance:'维护中'};
  return table(['平台','标识','地区','状态','P2 / 题','P1 / 题','成功率','中位耗时','样本量','统计时间（北京）'],
    rows.map(row => {
      const stats = ready && row.has_stats;
      const credits = value => ready && Number.isFinite(value) ? value + ' 点' : '—';
      const cells = [
        esc(platformName(row.platform)), `<code>${esc(row.platform)}</code>`,
        row.region === 'overseas' ? '海外' : '国内',
        pill(ready && Object.hasOwn(status,row.platform_status) ? status[row.platform_status] : '待查询', ready && row.platform_status === 'normal'),
        credits(row.p2_credits), credits(row.p1_credits), stats ? percent(row.success_rate) : '—',
        stats && Number.isFinite(row.p50_duration_seconds) ? row.p50_duration_seconds + ' 秒' : '—',
        ready ? esc(row.sample_count ?? '—') : '—', ready ? time(row.stats_updated_at) : '—',
      ];
      return `<tr>${cells.map(cell).join('')}</tr>`;
    }).join(''));
}

function paramsFor(form, name) {
  const data = {};
  for (const key of resources[name].fields) {
    const value = form.elements.namedItem(key)?.value.trim();
    if (!value) continue;
    if (key.endsWith('_id') || key === 'page_size') {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value) || +value < 1 || (key === 'page_size' && +value > 50)) {
        throw Error('请检查' + labels[key] + '的取值。');
      }
      data[key] = Number(value);
    } else data[key] = value;
  }
  if (name !== 'list_brands' && !data.brand_id) throw Error('请先选择品牌或填写品牌 ID。');
  if (name === 'get_query_answers' && !data.query_id) throw Error('请填写问法 ID。');
  if (data.action_id) {
    if (!data.run_id) throw Error('查询建议详情还需要批次 ID。');
    return {brand_id:data.brand_id, run_id:data.run_id, action_id:data.action_id};
  }
  if (data.start_date || data.end_date) {
    const duration = Date.parse(data.end_date) - Date.parse(data.start_date);
    if (!Number.isFinite(duration) || duration < 0 || duration >= 90 * 86400000)
      throw Error('开始和结束日期须同时填写，含首尾最多 90 天。');
  }
  return data;
}

export function mountConnector(root, {api, platforms = [], ready, brandReady, toast}) {
  const host = root.ownerDocument.createElement('div');
  host.className = 'mx-connector';
  root.replaceChildren(host);
  const find = selector => host.querySelector(selector);
  const brands = new Map();
  const queries = new Map();
  const values = {page_size:20};
  let active = 'list_brands', version = 0, pages = [], page = 0, filters = {};
  host.innerHTML = `<section class="card mx-platforms"></section>
    <section class="card mx-explorer">
      <header class="mx-line"><h2>品牌数据 · 9 个只读接口</h2>${link('api/brand-data/', '品牌授权说明')}</header>
      <div class="mx-auth"></div>
      <div class="mx-tabs">${Object.entries(resources).map(([name, r]) =>
        `<button data-mx="tab:${name}" type="button">${r.title}</button>`).join('')}</div>
      <div class="mx-console"></div>
    </section>
    <section class="card mx-mapping">
      <header class="mx-line"><h2>问答接口 · 6 项</h2>${link('api/', '开发者文档')}</header>
      <p class="muted">工作台通过服务端调用问答接口。提交会预占点数，仅成功结算。下表链接到对应接口文档。</p>
      ${table(['接口','POST 路径','站内用途'], taskRoutes.map(([title, path, use, slug]) =>
        `<tr>${cell(link('api/' + slug + '/', title))}${cell('<code>' + path + '</code>')}${cell(use)}</tr>`).join(''))}
      <p class="muted">公开接口未提供全账户余额及额度明细。可在 <a href="https://maxaeo.cn/developers/usage" target="_blank" rel="noopener noreferrer">开发者用量统计 ↗</a> 核对。</p>
    </section>`;

  function connection() {
    find('.mx-platforms').innerHTML = `<header class="mx-line"><h2>MaxAEO 数据连接</h2>
      ${button('refresh', '刷新平台清单')}</header>
      <div class="mx-line"><div class="mx-badges">
        ${pill(ready ? '问答接口已连接' : '问答接口待连接', ready)}
        ${pill(brandReady ? '品牌读取凭据已配置' : '品牌读取待授权', brandReady)}
      </div>${link('guides/rate-limits/', '调用限制')}</div>
      <details><summary>平台状态与单价 · ${platforms.length} 个平台</summary>
        <p class="muted">${ready ? '成功率与中位耗时来自上游近 24 小时的平台样本，样本不足时留空。' : '当前展示内置平台清单，价格和服务状态需成功连接问答接口后获取。'}</p>
        ${platformTable(platforms,ready)}</details>`;
    find('.mx-auth').innerHTML = brandReady
      ? '<p class="muted">使用已授权账户的品牌看板数据，每分钟合计最多 60 次查询，不消耗问答点数。授权状态以查询结果为准。</p>'
      : `<div class="mx-callout">当前可查看接口与字段。读取数据需要有效套餐和含 <code>brand:read</code> 范围的 OAuth 访问令牌。请通过${link('authentication/', '官方授权流程')}取得令牌，并由站长在服务端配置 <code>MAXAEO_BRAND_TOKEN</code>。普通问答 Key 仅能使用问答接口。</div>`;
  }

  function field(key) {
    const value = esc(values[key]);
    const required = key === 'brand_id' || (key === 'query_id' && active === 'get_query_answers');
    let input;
    if (key === 'status') {
      input = `<select name="status"><option value="">全部状态</option>${Object.entries(actions).map(([k,v]) =>
        `<option value="${k}" ${value === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
    } else if (key === 'platform') {
      const choices = asList(brands.get(+values.brand_id)?.platforms);
      input = `<input name="platform" list="mx-platform" value="${value}" placeholder="全部平台"><datalist id="mx-platform">
        ${(choices.length ? choices : brandPlatforms).map(id => `<option value="${esc(id)}">${esc(platformName(id))}</option>`).join('')}</datalist>`;
    } else if (key.endsWith('_date')) {
      input = `<input type="date" name="${key}" value="${value}">`;
    } else {
      const choices = key === 'brand_id' ? [...brands.values()].map(v => [v.brand_id, v.name]) :
        key === 'query_id' ? [...(queries.get(+values.brand_id) || [])] : [];
      input = `<input name="${key}" inputmode="numeric" value="${value}" ${required ? 'required' : ''}
        ${choices.length ? 'list="mx-' + key + '"' : ''} placeholder="${key === 'page_size' ? '1 至 50' : required ? '必填' : '选填'}">
        <datalist id="mx-${key}">${choices.map(([id,title]) => `<option value="${esc(id)}">${esc(title)}</option>`).join('')}</datalist>`;
    }
    return `<label class="field">${labels[key]}${required ? ' *' : ''}${input}</label>`;
  }

  function show(name) {
    active = name;
    version++;
    page = 0;
    pages = [];
    const r = resources[name], paged = r.fields.includes('cursor'), dated = r.fields.includes('start_date');
    host.querySelectorAll('[data-mx^="tab:"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mx === 'tab:' + name));
    const describe = keys => keys.map(k => `<span><b>${labels[k]}</b> <code>${k}</code></span>`).join('');
    const topFields = [...(dated ? ['brand_id','start_date','end_date'] : name === 'list_competitors' ? ['start_date','end_date'] : []),
      ...(paged ? ['total','next_cursor'] : []), ...r.columns];
    find('.mx-console').innerHTML = `<div class="mx-line"><h3>${r.title}</h3><code>POST /brand/${name}</code></div>
      <p class="muted">${r.description}</p>
      <details class="mx-fields"><summary>查看请求参数与返回字段</summary>
        <h4>可用参数</h4><div>${describe(r.fields)}</div>
        <h4>${paged ? '返回值及 items 列表' : '返回值'}</h4><div>${describe(topFields)}</div>
        ${r.nested ? `<h4>${name === 'list_optimization_actions' ? '详情附加字段' : '子项字段'}</h4><div>${describe(r.nested)}</div>` : ''}
        ${link('mcp/tools/#' + name,'官方字段定义')}</details>
      <form method="post" class="mx-form" autocomplete="off">
        <div class="mx-inputs">${r.fields.filter(k => k !== 'cursor').map(field).join('')}</div>
        ${dated ? '<p class="muted">按北京时间查询，日期留空取最近 7 天，含首尾最多 90 天。</p>' : ''}
        <button type="submit" class="btn primary" ${brandReady ? '' : 'disabled'}>查询${r.title}</button>
      </form>
      <p class="mx-error" role="alert" hidden></p>
      <div class="mx-results" aria-live="polite"></div>`;
  }

  function displayPage() {
    const data = pages[page];
    const title = [brands.get(filters.brand_id)?.name || (filters.brand_id && '品牌 ' + filters.brand_id),
      data.start_date && data.end_date && (data.start_date + ' 至 ' + data.end_date),
      data.total != null && ('共 ' + data.total + ' 条'), data.total != null && ('第 ' + (page+1) + ' 页')].filter(Boolean);
    find('.mx-results').innerHTML = `<div class="mx-line"><strong>${esc(title.join(' · ') || '查询结果')}</strong>
      ${button('download', '下载本页 JSON')}</div>
      ${results(active, data)}
      ${page || data.next_cursor ? `<div class="mx-line">${button('prev','上一页',!page)}${button('next','下一页',!data.next_cursor)}</div>` : ''}
      <details><summary>查看原始数据</summary><pre>${esc(JSON.stringify(data,null,2))}</pre></details>`;
  }

  function fail(error) {
    const alert = find('.mx-error');
    alert.textContent = error?.message || '请求未完成，请稍后重试。';
    alert.hidden = false;
  }

  async function load(next = false) {
    if (!brandReady) return;
    const form = find('.mx-form');
    const submit = form.querySelector('[type=submit]');
    if (submit.disabled) return;
    find('.mx-error').hidden = true;
    const request = ++version;
    if (!next) {
      try { filters = paramsFor(form,active); }
      catch (e) { fail(e); return; }
      pages = [];
      page = 0;
      find('.mx-results').replaceChildren();
    }
    const query = next ? {...filters, cursor: pages[page].next_cursor} : {...filters};
    submit.textContent = '查询中…';
    submit.disabled = true;
    find('.mx-results').inert = true;
    try {
      const data = await api('/brand/' + active, query);
      if (request !== version || !host.parentNode) return;
      if (active === 'list_brands') {
        for (const row of asList(data.items)) brands.set(row.brand_id, row);
      }
      if (active === 'get_query_trend') {
        const map = queries.get(filters.brand_id) || new Map();
        for (const row of asList(data.items)) map.set(row.query_id,row.question);
        queries.set(filters.brand_id,map);
      }
      pages.push(data);
      page = pages.length - 1;
      displayPage();
    } catch (e) {
      if (request === version) fail(e);
    } finally {
      if (request === version) {
        submit.disabled = !brandReady;
        submit.textContent = '查询' + resources[active].title;
        find('.mx-results').inert = false;
      }
    }
  }

  host.onsubmit = e => {
    e.preventDefault();
    load();
  };
  host.oninput = e => {
    const {name,value} = e.target;
    if (!name) return;
    if (name === 'brand_id' && value !== values.brand_id) {
      for (const k of ['query_id','run_id','action_id','platform']) {
        delete values[k];
        const el = find(`[name="${k}"]`);
        if (el) el.value = '';
      }
    }
    values[name] = value;
    version++;
    find('.mx-error').hidden = true;
    find('.mx-results').replaceChildren();
    find('.mx-results').inert = false;
    const submit = find('[type=submit]');
    submit.disabled = !brandReady;
    submit.textContent = '查询' + resources[active].title;
  };
  host.onclick = async e => {
    const control = e.target.closest('[data-mx]');
    if (!control || control.disabled) return;
    const [action, arg] = control.dataset.mx.split(':');
    if (action === 'refresh') {
      control.disabled = true;
      control.textContent = '刷新中…';
      try {
        const state = await api('/platforms');
        if (!host.parentNode) return;
        platforms = asList(state.platforms);
        ready = state.ready;
        const changed = brandReady !== state.brandReady;
        brandReady = state.brandReady;
        connection();
        if (changed) show(active);
        toast(ready ? '平台清单已更新' : '问答服务暂未连接，正在显示内置清单');
      } catch (err) {
        control.disabled = false;
        control.textContent = '刷新平台清单';
        toast(err?.message || '未能更新平台清单');
      }
    }
    if (action === 'tab') show(arg);
    if (action === 'row') {
      const row = pages[page].items[+arg];
      if (active === 'list_brands') {
        Object.assign(values, {brand_id:row.brand_id, query_id:'', platform:'', run_id:'', action_id:''});
        show('get_brand_overview');
      } else if (active === 'get_query_trend') {
        values.query_id = row.query_id;
        show('get_query_answers');
      } else {
        Object.assign(values, {run_id:row.run_id, action_id:row.action_id});
        show('list_optimization_actions');
      }
      await load();
    }
    if (action === 'prev' && page) { page--; displayPage(); }
    if (action === 'next' && pages[page]?.next_cursor) {
      if (page + 1 < pages.length) { page++; displayPage(); }
      else await load(true);
    }
    if (action === 'download') {
      const url = URL.createObjectURL(new Blob([JSON.stringify(pages[page],null,2)], {type:'application/json'}));
      const a = root.ownerDocument.createElement('a');
      a.href = url;
      a.download = 'maxaeo-' + active + '-' + (page+1) + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  };
  connection();
  show(active);
}
