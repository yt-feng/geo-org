// Shared by the browser and Node. Only chart fields are copied into a project.
import {validate} from './project.mjs'
const RETURN=/^(?:return|returns|change|performance|pctchange|涨跌幅|涨幅|收益率|回报率|累计涨跌幅|累计收益率|涨跌|回报|涨跌率)/i
const ASSET=/^(?:股票|股票代码|证券|证券代码|代号|stock|security|ticker|symbol|company|公司)$/i
const CAP=/^(?:marketcap|capitalization|市值|总市值)/i
const PERSON=/^(?:个体ID|匿名ID|对象ID|员工ID|personid|entityid|userid|订单ID|订单号|参与者|个体)$/i
const AGE=/^(?:年龄|年龄段|年龄组|年龄档|age|ageband|agegroup)$/i
const SEX=/^(?:sex|gender|性别)$/i
const VINTAGE=/^(?:发布日期|发布日|预测发布日|预测日期|预测日|观测日|vintage|asof|forecastdate|issuedate)$/i
const TARGETDATE=/^(?:目标日|目标日期|预测目标日|到期日|targetdate|horizondate|deliverydate)$/i
const FORECAST=/^(?:预期利率|预测值|预期值|预测利率|隐含利率|forecast|prediction|impliedrate)/i
const ACTUAL=/^(?:实际利率|实际值|actual|realized)/i
const LON=/^(?:经度|longitude|lng|lon)$/i,LAT=/^(?:纬度|latitude|lat)$/i
const TIME = /^(?:time|date|year|yr|month|week|timestamp|period|quarter|yearmonth|datetime|时间|年月|时刻|期间|年份?|年度|季度|月份?|周次)$|日期$/i;
const ENTITY = /^(?:entity|label|name|country|company|brand|person|product|city|series|category|region|item|team|symbol|ticker|platform|market|province|channel|国家|地区|区域|公司|名称|对象|类别|类目|分类|城市|省份?|产品|品牌|行业|品类|渠道|个人|人物|主体|平台|市场|项目|系列|股票代码|国家地区|姓名)$/i;
const VALUE = /^(?:value|metric|amount|weight|count|number|volume|sales|revenue|share|flow|gdp|score|price|income|数值|值|指标|总量|金额|数量|价格|营收|流量|权重|份额|占比|销售额|销量|收入|产量|市值|用户数)/i;
const GROUP = /^(?:group|cluster|region|continent|segment|sector|industry|activity|groupname|type|分组|组别|群组|洲|大洲|区域|所属地区|所属行业|行业|活动|类型|阵营|状态)$/i;
const SOURCE = /^(?:source|from|origin|sender|起点|来源|源|出发地|流出地|发出方|付款方|源节点)$/i;
const TARGET = /^(?:target|to|destination|recipient|终点|去向|目标|目的地|流入地|接收方|收款方|目标节点)$/i;
const SIZE = /^(?:size|population|pop|radius|bubblesize|人口|规模|大小|气泡|气泡大小)/i;
const SENSITIVE = /(?:e?mail|phone|^mobile(?:number)?$|address|password|token|secret|apikey|passport|contact|identitynumber|邮箱|邮件|电话|手机号|微信号|联系|身份证|住址|地址|密码|密钥|证件)/i;
const IGNORE = /^(?:id|uid|uuid|code|index|rank|ranking|order|notes?|remark|comment|unit|url|icon|image|description|编号|索引|排序|名次|排名|序号|代码|单位|备注|说明|链接|网址|图标|图片|描述)$/i;
const RATE = /[%％]|rate|ratio|growth|yield|增速|增长|利率|率|均价|比例|人均|指数|单价|平均|得分|分数|评分|温度|寿命|price|temperature|score|average|价格|时长|时速|浓度|转化率|ctr|cvr/i;
const SHARE = /share|portion|份额|占比|比重|构成/i;
const ADDITIVE = /sales|revenue|volume|amount|count|users|visits|population|spending|expense|budget|销量|销售额|数量|金额|用户数|人数|人口|收入|营收|支出|预算|流量|产量|成本/i;
const TENOR = /^(?:tenor|maturity|term|期限|年期|到期期限|剩余期限)/i;
const YIELD = /yield|利率|收益率|到期收益/i;
const NAMES = {
  'sector-swarm':'行业蜂群','single-swarm':'单列蜂群','connected-scatter':'连线散点',
  'activity-swarm':'个体迁移','rate-paths':'多期利率预期','spread-area':'正负价差',
  'geo-bubbles':'地理气泡','population-pyramid':'人口金字塔',
  'ranked-bars': '横向排名', 'vertical-bars': '竖柱对比', 'line-story': '趋势折线',
  'area-overlap': '重叠面积', 'stacked-area': '堆叠面积', 'donut-race': '动态环图',
  'scatter-trails': '气泡散点', 'curve-trails': '期限曲线', 'flow-network': '流向网络',
  'force-clusters': '分组气泡'
};
const text = v => v == null ? '' : String(v).trim();
const distinct = items => new Set(items).size;
const compact = name => name.replace(/[(（\[].*$/, '').replace(/[\s_.\-\/]/g, '');
const missing = v => /^(?:|[-—–]+|n\/?a|nan|null|#n\/a|无数据|暂无)$/i.test(text(v));
const multipliers = { k: 1e3, m: 1e6, b: 1e9, bn: 1e9, t: 1e12, 千: 1e3, 万: 1e4, 百万: 1e6, 千万: 1e7, 亿: 1e8, 万亿: 1e12 };

// Share parsing and column exclusions with the cross-template ranking pass.
export {SENSITIVE,period,metric}

// Keep percentages in percentage points. Only remove valid thousands separators.
function metric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let s = text(value).normalize('NFKC').replace(/−/g, '-').replace(/\s+/g, '');
  if (s.startsWith('(') && s.endsWith(')')) s = '-' + s.slice(1, -1);
  s = s.replace(/^([+-]?)(?:US\$|USD|CNY|RMB|[$¥€£])/i, '$1');
  if (/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}(?:\D|$)/.test(s)) s = s.replaceAll('.', '').replace(',', '.');
  const match = /^([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(bn|[kmbt]|百万|千万|万亿|千|万|亿)?(?:%|元|美元|人民币|人|件|台|次|辆|吨|家|个|户|分|小时|分钟|岁|USD|CNY)?$/i.exec(s);
  if (!match) return null;
  const n = Number(match[1].replaceAll(',', '')) * (multipliers[match[2]?.toLowerCase()] ?? 1);
  return Number.isFinite(n) ? n : null;
}

function years(v) {
  const m = /^(\d+(?:\.\d+)?)\s*(y|yr|years?|年|m|months?|个月|月|d|days?|天)$/i.exec(text(v));
  if (!m) return null;
  return Number(m[1]) / (/^(d|天)/i.test(m[2]) ? 365 : /^(m|个|月)/i.test(m[2]) ? 12 : 1);
}

function period(raw) {
  const s = text(raw);
  if (raw instanceof Date && Number.isFinite(+raw)) return raw.toISOString().slice(0, 10);
  if (/^\d{4}年?$/.test(s)) return s.slice(0, 4);
  const q = /^(\d{4})(?:年|\s*[-/ ]?\s*)[Qq第]?([1-4])季度$|^(\d{4})[-/ ]?[Qq]([1-4])$/.exec(s);
  if (q) return (q[1] || q[3]) + '-Q' + (q[2] || q[4]);
  const clock = /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/.exec(s);
  if (clock) return clock[1].padStart(2, '0') + ':' + clock[2] + (clock[3] || '');
  const m = /^(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?|月)?$/.exec(s)
    || /^(\d{4})(\d{2})(\d{2})?$/.exec(s);
  if (m) {
    const stamp = new Date(Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1)));
    if (stamp.getUTCMonth() !== +m[2] - 1 || stamp.getUTCFullYear() !== +m[1]) return '';
    return stamp.toISOString().slice(0, m[3] ? 10 : 7);
  }
  if (/^\d{4}-\d\d-\d\d[T ]\d{2}:\d{2}/.test(s) && Number.isFinite(Date.parse(s))) return s;
  if (/^(?:[a-z]{3,9} \d{4}|\d{1,2} [a-z]{3,9} \d{4}|\d{1,2}\/\d{1,2}\/\d{4})$/i.test(s)) {
    const stamp = Date.parse(s + ' UTC');
    if (Number.isFinite(stamp)) return new Date(stamp).toISOString().slice(0, /^\D/.test(s) ? 7 : 10);
  }
  return '';
}

function table(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('请导入有表头和数据行的表格。');
  const matrix = Array.isArray(input[0]);
  if (!input.every(row => matrix ? Array.isArray(row) : row && !Array.isArray(row) && typeof row === 'object')) {
    throw new Error('每行需采用相同的表格结构。');
  }
  const keys = matrix ? input[0] : [...new Set(input.flatMap(row => Object.keys(row)))];
  const columns = Array.from(keys, text);
  if (!columns.length || columns.includes('') || distinct(columns) !== columns.length) {
    throw new Error('请检查表头，列名不能为空或重复。');
  }
  if (columns.length > 256 || columns.length * input.length > 1000000) throw new Error('表格过大，请保留需要展示的列，最多 256 列、100 万个单元格。');
  const rows = matrix ? input.slice(1) : input.map(row => keys.map(key => Object.hasOwn(row, key) ? row[key] : null));
  if (rows.some(row => row.length > columns.length && row.slice(columns.length).some(v => text(v)))) throw new Error('部分行超出表头列数，请检查分隔符和引号。');
  const valid = rows.filter(row => row.some(v => text(v)));
  if (!valid.length) throw new Error('表头下没有数据行。');
  if (valid.some(row => row.some(v => v && typeof v === 'object' && !(v instanceof Date)))) throw new Error('请先将嵌套对象展开成普通字段。');
  return { columns, rows: valid };
}

function profile(name, index, rows) {
  const values = rows.map(row => row[index]).filter(v => !missing(v));
  const key = compact(name);
  const count = values.length;
  const numeric = values.filter(v => metric(v) !== null).length;
  const dates = values.filter(v => period(v)).length;
  const percentage = values.filter(v => /[%％]$/.test(text(v))).length;
  const id = IGNORE.test(key) || /(?:_id|ID|编号|编码)$/.test(name);
  const label = ENTITY.test(key) || GROUP.test(key) || [ASSET,PERSON,AGE,SEX].some(rx=>rx.test(key));
  const time = count > 0 && (TIME.test(key) || (dates >= count * .9 && !id && !label
    && !VALUE.test(key) && !RATE.test(name) && !SIZE.test(key)
    && (values.some(v => /[-/:年月Qq]/.test(text(v))) ||
      (index === 0 && values.every(v => +v >= 1500 && +v <= 2200)))));
  const currency = new Set(values.map(v => text(v).match(/(?:US\$|\$|¥|￥|€|£|USD|CNY|RMB|美元|人民币)/i)?.[0]).filter(Boolean)
    .map(s => /美元|USD|\$/i.test(s) ? '$' : /[￥¥]|CNY|RMB|人民币/i.test(s) ? '¥' : s));
  return { name, key, index, id, count, time, label, percentage, currency, private: SENSITIVE.test(key),
    numeric: count > 0 && numeric >= .6 * count, unique: distinct(values.map(text)), dates };
}

function infer(columns, rows, overrides) {
  const fields = columns.map((name, index) => profile(name, index, rows));
  const activity=fields.some(f=>/^(活动|状态|activity|state|status)$/i.test(f.key))
  const allowed = fields.filter(f => !f.private && (!f.id||activity&&PERSON.test(f.key)) && f.count);
  const pick = (role, fallback) => {
    if (!Object.hasOwn(overrides, role)) return fallback;
    if (!overrides[role]) return undefined;
    const field = fields.find(f => f.name === overrides[role]);
    if (!field) throw new Error('找不到指定列「' + overrides[role] + '」。');
    return field;
  };
  const time = pick('time', allowed.find(f=>VINTAGE.test(f.key))||allowed.find(f => TIME.test(f.key)&&!TARGETDATE.test(f.key)) || (allowed.length > 1 ? allowed.find(f => f.time&&!TARGETDATE.test(f.key)) : undefined));
  const horizon=pick('horizon',allowed.find(f=>TARGETDATE.test(f.key)))
  const actual=pick('actual',horizon&&allowed.find(f=>ACTUAL.test(f.key)))
  const source = pick('source', allowed.find(f => SOURCE.test(f.key)));
  const target = pick('target', allowed.find(f => TARGET.test(f.key)));
  const remaining = allowed.filter(f => f !== time && f !== source && f !== target && f!==horizon && f!==actual);
  const labels = remaining.filter(f => f.label || (!f.numeric && !VALUE.test(f.key) && !TENOR.test(f.key) && !f.time));
  const entity = pick('entity', labels.find(f=>ASSET.test(f.key)||AGE.test(f.key)||PERSON.test(f.key))
    ||labels.find(f => ENTITY.test(f.key) && !GROUP.test(f.key))
    || labels.find(f => !GROUP.test(f.key) && (!time || f.unique < rows.length || f.label))
    || labels.find(f => GROUP.test(f.key)) || (source && !target ? source : !source && target ? target : undefined));
  const group = pick('group', labels.find(f=>f!==entity&&SEX.test(f.key))||labels.find(f => f !== entity && (GROUP.test(f.key)||/^(state|status)$/i.test(f.key))));
  const measures = remaining.filter(f => f !== entity && f !== group && f.numeric && !f.label && !TIME.test(f.key));
  const tenor = remaining.find(f => TENOR.test(f.key));
  const market=measures.find(f=>RETURN.test(f.key))
  const geoX=measures.find(f=>LON.test(f.key)),geoY=measures.find(f=>LAT.test(f.key))
  const size = pick('size', (measures.length>2||market||group ? measures.find(f => SIZE.test(f.key)||CAP.test(f.key)) : undefined) ||
    (geoX&&geoY?measures.find(f=>f!==geoX&&f!==geoY):undefined));
  const value = pick('value', (source && target && measures.find(f => /^(?:weight|flow|权重|流量)$/i.test(f.key))) ||
    (horizon&&measures.find(f=>FORECAST.test(f.key))) || market || measures.find(f => VALUE.test(f.key)&&f!==size)
    || measures.find(f => f !== size && f !== tenor) || measures[0]);
  const metrics = measures.filter(f => f !== size);
  const explicitX = metrics.find(f => /^x(?:value)?$|^横轴$/i.test(f.key));
  const explicitY = metrics.find(f => /^y(?:value)?$|^纵轴$/i.test(f.key) || YIELD.test(f.name));
  const x = pick('x', geoX || tenor || explicitX || (metrics.length >= 2 ? metrics.find(f => f !== explicitY) : undefined));
  const y = pick('y', geoY || (x && ((explicitY !== x && explicitY) || metrics.find(f => f !== x))));
  let series = [];
  const periods = measures.filter(f => period(f.name));
  if (!overrides.value && !overrides.x && !overrides.y && !Object.hasOwn(overrides, 'series')) {
    if (!time && entity && periods.length >= 2) series = periods;
    else if (time && !entity && metrics.length >= 2 && !tenor && !metrics.some(f => /^[xy]$/i.test(f.key))) {
      const units = new Set(metrics.map(f => /[(（\[]([^）)\]]+)/.exec(f.name)?.[1]).filter(Boolean));
      const compatible = units.size <= 1 && metrics.every(f => (RATE.test(f.name) || f.percentage > 0) === (RATE.test(metrics[0].name) || metrics[0].percentage > 0));
      if (compatible) series = metrics;
    }
  } else if (Array.isArray(overrides.series) && !overrides.value) {
    series = measures.filter(f => overrides.series.includes(f.name));
  }
  return { time, entity, horizon, actual, value: series.length ? undefined : value, x: series.length ? undefined : x,
    y: series.length ? undefined : y, size, source, target, group, series };
}

function numericLabel(value) {
  return String(Number(value.toPrecision(6)));
}

function bins(values) {
  const lo = values.reduce((a,b) => Math.min(a,b)), hi = values.reduce((a,b) => Math.max(a,b));
  const count = lo === hi ? 1 : Math.min(10, Math.ceil(Math.sqrt(values.length)));
  const width = (hi - lo) / count;
  if (!Number.isFinite(width)) throw new Error('数值范围过大，请调整单位后重试。');
  const data = Array.from({ length: count }, (_, i) => {
    const label = count === 1 ? numericLabel(lo) : '[' + numericLabel(lo + i * width) + ', ' +
      numericLabel(i === count - 1 ? hi : lo + (i + 1) * width) + (i === count - 1 ? ']' : ')');
    return { entity: label, value: 0 };
  });
  for (const value of values) data[width ? Math.min(count - 1, Math.floor((value - lo) / width)) : 0].value++;
  return data;
}

const cell = (row, field) => field ? row[field.index] : null;
const label = (row, field) => missing(cell(row, field)) ? '' : text(cell(row, field));
const num = (row, field) => metric(cell(row, field));
const compare = (a, b) => a.time === b.time ? 0 : a.time < b.time ? -1 : 1;

function prepared(rows, fields, warnings) {
  const { time, entity, group, series, source, target, x, y, size, value } = fields;
  const wide = series.length > 0;
  const horizontal = wide && !time && entity;
  const wideYield = wide && !horizontal && series.every(f => years(f.name) !== null);
  const namedTerms = entity && rows.every(r => years(label(r, entity)) !== null);
  const yieldCurve = !!(wideYield || (x && y && (TENOR.test(x.key) || (namedTerms &&
    (YIELD.test(y.name) || rows.every(r => Math.abs(years(label(r, entity)) - num(r,x)) < .001))))));
  const flow = source && target;
  const data = [], points = [], edges = [];
  let missingTime = 0, skipped = 0, invalidPoints = 0;
  for (const [i, row] of rows.entries()) {
    const t = label(row, time);
    const date = time ? (period(cell(row, time)) || (time.dates ? '' : t)) : '';
    if (time && !date) { missingTime++; continue; }
    const base = date ? { time: date } : {};
    const name = label(row, entity);
    if (flow) {
      const from = label(row, source), to = label(row, target), weight = num(row, value);
      if (!from || !to || weight == null) skipped++;
      else edges.push({ ...base, source: from, target: to, weight });
      continue;
    }
    if (entity && !name && !yieldCurve) { skipped++; continue; }
    if (wide) {
      for (const f of series) {
        const n = num(row, f);
        if (n == null) { skipped++; continue; }
        if (horizontal) data.push({ time: period(f.name), entity: name, value: n });
        else {
          data.push({ ...base, entity: f.name, value: n });
          if (wideYield) points.push({ ...base, entity: f.name, x: years(f.name), y: n });
        }
      }
      continue;
    }
    const groupName = label(row, group);
    if (groupName) base.group = groupName;
    if (x && y && x !== y) {
      const a = yieldCurve ? years(cell(row, x)) ?? num(row, x) : num(row, x);
      const b = num(row, y), c = num(row, size);
      if (a != null && b != null) {
        const point = { ...base, entity: name || (yieldCurve ? label(row, x) : time ? y.name : '#' + (i + 1)), x: a, y: b };
        if (c != null && c >= 0 && !yieldCurve) point.size = c;
        points.push(point);
      } else invalidPoints++;
    }
    if (value) {
      const n = num(row, value);
      if (n == null) { skipped++; continue; }
      data.push({ ...base, entity: name || value.name, value: n });
    }
  }
  if (missingTime) warnings.push('已忽略 ' + missingTime + ' 行空白或无效时间。');
  if (skipped) warnings.push('已跳过 ' + skipped + ' 条空白或无效记录，缺失值未补零。');
  if (invalidPoints && points.length) warnings.push('散点或曲线中有 ' + invalidPoints + ' 行坐标不全，已跳过。');
  if (points.some(p => p.size == null) && points.some(p => p.size != null)) {
    points.forEach(p => { delete p.size; });
    warnings.push('大小字段有负值或空白，气泡使用等大圆点。');
  }
  if (time && !time.dates) warnings.push('时间列按原表顺序展示，请确认排列正确。');
  if (horizontal || time?.dates) [data, edges, points].forEach(list => list.sort(compare));
  return { data, points, edges, yieldCurve, horizontal, wideYield };
}

function groupsOf(data) {
  const groups = new Map();
  for (const row of data) {
    if (!groups.has(row.time)) groups.set(row.time, []);
    groups.get(row.time).push(row);
  }
  return Array.from(groups.values());
}

function turns(groups) {
  let shifts = 0, changes = 0, leader, prev = new Map();
  for (const group of groups) {
    const order = group.slice().sort((a,b) => b.value - a.value);
    const next = order[0].value === order[1]?.value ? null : order[0].entity;
    if (leader && next && next !== leader) changes++;
    leader = next;
    const ranks = new Map();
    let rank = 0;
    order.forEach((row, i) => {
      if (i && row.value !== order[i - 1].value) rank = i;
      if (prev.has(row.entity) && prev.get(row.entity) !== rank) shifts++;
      ranks.set(row.entity, rank);
    });
    prev = ranks;
  }
  return { changes, shifts };
}

function offer(result, timeline) {
  return (id, reason, data, title, subtitle, options = {}, name = NAMES[id]) => {
    if (!data.length || result.choices.length >= 4 || result.choices.some(choice => choice.id === id)) return;
    if (data.length > 5000 || new TextEncoder().encode(JSON.stringify(data)).length > 780000) {
      result.warnings.push('展示数据超过 5000 行或约 780 KB，请先筛选时间、类别或减少列数。');
      return;
    }
    const project = {
      version: 1, templateId: id, title, subtitle: subtitle || title, source: '导入数据',
      duration: id==='scatter-trails'&&timeline>=20?45:Math.max(8, Math.min(id==='activity-swarm'?22:45, 7 + Math.ceil(timeline * .78))), fps: 30, aspect: '1:1', options, data
    };
    try {validate(project)} catch(error){result.warnings.push(error.message);return}
    result.choices.push({ id, title: name, reason, project });
  };
}

function network(result, edges, measure) {
  const dates = distinct(edges.map(e => e.time).filter(Boolean));
  const latest = edges.at(-1)?.time;
  const data = edges.filter(e => e.time === latest).map(({ source, target, weight }) => ({ source, target, weight }));
  const from = distinct(data.map(d => d.source)), to = distinct(data.map(d => d.target));
  result.summary.timeCount = dates;
  result.summary.entityCount = distinct(data.flatMap(d => [d.source, d.target]));
  if (!data.length) result.warnings.push('流向图需要起点、终点和数值权重。');
  else if (data.some(d => d.weight < 0) || !data.some(d => d.weight > 0)) result.warnings.push('流向权重须非负，且至少有一条正值。');
  else if (from > 8 || to > 8) result.warnings.push('流向图每端最多 8 个节点，请先筛选来源或去向。');
  else if (distinct(data.map(d => JSON.stringify([d.source,d.target]))) !== data.length) result.warnings.push('同一方向有多条记录，请按起点和终点汇总权重后导入。');
  else {
    if (dates > 1) result.warnings.push('流向图仅展示最后一期 ' + latest + '，未将各期相加。');
    offer(result, 0)('flow-network', from + ' 个来源、' + to + ' 个去向，连线宽度表示' + measure + '。', data,
      measure + '流向', [latest, data.length + ' 条连接'].filter(Boolean).join(' · '));
  }
}

function relation(result, points, fields, yieldCurve, wideYield, add) {
  if (points.length < 2) return;
  const { x, y, size } = fields;
  const labels = wideYield ? ['期限（年）', '收益率'] : [yieldCurve ? '期限（年）' : x.name, yieldCurve && y.key === 'y' ? '收益率' : y.name];
  if (distinct(points.map(p => JSON.stringify([p.time, yieldCurve ? p.x : p.entity]))) < points.length) {
    result.warnings.push('同一期内有重复的点，请为每条记录指定唯一对象或期限。');
    return;
  }
  const options = { xLabel: labels[0], yLabel: labels[1] };
  if (yieldCurve) {
    if (groupsOf(points).some(g => g.length < 2)) {
      result.warnings.push('期限曲线每期至少需要两个期限。');
      return;
    }
    const terms = distinct(points.map(p => p.x));
    add('curve-trails', '识别出 ' + terms + ' 档期限，可比较不同期限的收益率。', points,
      '收益率期限结构', terms + ' 档期限', { ...options, mode: 'yield', historyCount: 5, valueSuffix:'%' });
  } else {
    const sized = size && points.every(p => p.size != null);
    const motion = distinct(points.map(p => p.time)) > 1;
    const legend = [labels.join(' × '), sized ? '面积 · ' + size.name : ''].filter(Boolean).join('  /  ');
    const log=sized&&points.every(d=>d.x>0)&&Math.max(...points.map(d=>d.x))/Math.min(...points.map(d=>d.x))>=50
    const bubble=()=>add('scatter-trails', points.length + ' 对有效数值，' + (motion ? '追踪两个指标的同步变化' : '适合观察相关性和离群点') +
      (sized ? '，面积代表' + size.name : '') + '。', points, labels.join('与'), legend,
      { ...options, sizeScale: 'area',sizeLabel:sized?size.name:'',xScale:log?'log':'linear' },sized?'双轴气泡':'气泡散点');
    const paths=()=>{if(motion&&distinct(points.map(d=>d.entity))<points.length)
      add('connected-scatter','按时间连接每个对象的坐标，比较路径和转向。',points,labels.join('与'),labels.join(' × '),{...options,xScale:log?'log':'linear'})}
    if(sized||!motion||!fields.entity)bubble()
    paths();bubble()
  }
}

// Keep the area metric independent of the scatter coordinates. In particular,
// a country's GDP per person and life expectancy are not regional totals.
function groupedChoice(data, field, group, add) {
  if (!group || !field || field.currency.size > 1 || !data.length ||
      !data.every(d => d.group && d.value >= 0) || !data.some(d => d.value > 0)) return;
  const groups = distinct(data.map(d => d.group));
  if (groups < 2 || groups > 12) return;
  const members = new Map();
  let switches = 0;
  for (const d of data) {
    if (members.has(d.entity) && members.get(d.entity) !== d.group) switches++;
    members.set(d.entity, d.group);
  }
  if (members.size < 2) return;
  const measure = field.name;
  const percentage = field.percentage || /[%％]/.test(measure);
  const population = /^(?:人口|人口数|总人口|population|pop)$/i.test(field.key);
  const additive = !percentage && !RATE.test(measure) && !SHARE.test(measure) &&
    !/percapita|perperson|density|密度|中位|median|排名|rank/i.test(field.key) &&
    (population || ADDITIVE.test(measure) || CAP.test(field.key) || /^GDP$/i.test(field.key));
  const options = {sizeScale:'area', sizeLabel:measure, clusterStat:additive ? 'sum' : 'count'};
  if (percentage) options.valueSuffix = '%';
  else if (field.currency.size) options.valuePrefix = [...field.currency][0];
  const range = data[0].time === data.at(-1).time ? data[0].time : data[0].time + '–' + data.at(-1).time;
  const title = population && /^(?:大洲|洲|continent)$/i.test(group.key) ? '各地区人口分布' :
    measure + '分布 · 按' + group.name + '分组';
  const subtitle = [range, groups + ' 组', '气泡面积表示' + measure].filter(Boolean).join(' · ');
  const reason = members.size + ' 个对象分属 ' + groups + ' 组，面积表示' + measure + '。' +
    (switches ? '记录到 ' + switches + ' 次跨组迁移。' : '');
  return {preferred: switches > 0 || population, offer: () => add('force-clusters', reason, data, title, subtitle, options)};
}

function compareValues(result, data, fields, horizontal, add, allowClusters = true) {
  const dates = distinct(data.map(d => d.time).filter(Boolean));
  const count = distinct(data.map(d => d.entity));
  const { value, entity, series } = fields;
  const measure = value?.name || (horizontal ? '数值' : '各系列');
  const subject = horizontal || !series.length ? entity?.name : '';
  const label = [subject, measure].filter(Boolean).join(' · ');
  const animated = dates > 1;
  if(animated&&count===1&&/价差|基差|spread|basis/i.test(measure)){
    add('spread-area','以零线分开正负区间，观察价差变号与幅度。',data,measure+'变化','相对零线的价差',{yLabel:measure,threshold:0})
  }
  const columns = value ? [value] : series;
  const hasPercent = columns.every(f => f.percentage || /[%％]/.test(f.name));
  const currencies = new Set(columns.flatMap(f => [...f.currency]));
  const unit = hasPercent ? '%' : '';
  const options = unit ? { valueSuffix: unit } : currencies.size === 1 ? { valuePrefix: [...currencies][0] } : {};
  const nonnegative = data.every(d => d.value >= 0);
  const positive = data.some(d => d.value > 0);
  const byTime = groupsOf(data);
  const timespan = animated ? data[0].time + ' – ' + data.at(-1).time : data[0].time || '';
  const subtitle = [timespan, count + (series.length && !horizontal ? ' 个系列' : ' 个对象')].filter(Boolean).join(' · ');
  if (!animated && !entity && !series.length && data.length > 1) {
    add('vertical-bars', data.length + ' 个数值，按取值范围分箱统计记录数。', bins(data.map(d => d.value)),
      measure + '分布', data.length + ' 条记录 · 纵轴为频数', { ordered: true }, '频数分布');
    return;
  }
  if (byTime.some(g => distinct(g.map(d => d.entity)) !== g.length)) {
    result.warnings.push('同一对象存在重复记录，请调整对象列或先按对象和时间汇总。');
    return;
  }
  const clusters = allowClusters ? groupedChoice(data, value, fields.group, add) : undefined;
  // A group column is not needed by time series, ranked or composition charts.
  if (fields.group) data = data.map(({ time, entity, value }) => time ? { time, entity, value } : { entity, value });
  if (clusters?.preferred) clusters.offer();
  const balanced = byTime.every(g => g.length === count);
  const totals = byTime.map(g => g.reduce((sum, d) => sum + d.value, 0));
  const explicitShare = columns.some(f => SHARE.test(f.name));
  const additive = columns.every(f => ADDITIVE.test(f.name));
  const standaloneRate = columns.some(f => RATE.test(compact(f.name).replace(/[%％]/g, '')) && !SHARE.test(f.name));
  const nearWhole = totals.every(n => Math.abs(n - 100) < .6) || (!hasPercent && totals.every(n => Math.abs(n - 1) < .006));
  const normalized = nearWhole && !standaloneRate && (hasPercent || explicitShare || (animated && !additive));
  const looksRate = columns.some(f => RATE.test(f.name) || f.percentage);
  const composition = nonnegative && count > 1 && balanced && count <= 10 && totals.every(n => n > 0)
    && ((!looksRate && !explicitShare && additive) || normalized);
  if (explicitShare && !composition && count > 1) result.warnings.push('各组未形成可比的完整构成，保留原数值进行对比。');
  const raceOptions = { ...options, topN: Math.min(count, 10) };
  const unitText = measure.match(/[（(]([^()（）]{1,12})[）)]/u)?.[1];
  if(unitText && !options.valueSuffix && !options.valuePrefix)raceOptions.unit=unitText;
  if(/万辆|汽车销量|车辆销量|vehicle sales|car sales/i.test(measure))raceOptions.marker='car';
  const race = () => add('ranked-bars',
    animated ? '共 ' + dates + ' 期，' + (changes ? '首位更替 ' + changes + ' 次，' : '') + '横向排列便于跟踪名次和差距。'
      : count + ' 个对象，横向排列便于比较名称和数值。',
    data, label + (animated ? '排名变化' : '对比'), subtitle,
    { ...raceOptions }, animated ? '横向排名竞速' : '横向排名');
  const line = () => add('line-story', dates + ' 个时间点、' + count + ' 条序列，' +
    (nonnegative ? '逐段呈现转折和趋势。' : '保留负值，观察各期升降。'),
    data, label + '趋势', subtitle, options);
  const vertical = () => add('vertical-bars', count + ' 个对象，' +
    (animated ? '可同时跟踪高低差和名次变化。' : '逐根展开，突出绝对差距。'),
    data, label + '对比', subtitle, { ...raceOptions },
    animated ? '竖柱排名竞速' : '竖柱对比');
  const donut = () => add('donut-race',
    (normalized ? '各组数值合计接近 100%，' : '按各对象在合计中的比例，') +
      '用 ' + count + ' 个扇区展示构成。', data, label + '构成', subtitle, options);
  const stack = () => add('stacked-area', dates + ' 期均含 ' + count + ' 个系列，适合观察' +
    (normalized ? '各部分占比的变化。' : '总量与内部结构的变化。'),
    data, label + '构成变化', subtitle, { ...options, normalize: normalized });
  const { shifts, changes } = turns(byTime);
  const many = count > 6;
  const canRank = count > 1 && byTime.some(g => g.length > 1);
  if (composition && (explicitShare || normalized)) {
    if (count <= 6 && (!animated || dates < 12)) donut();
    if (animated) stack();
    if (count <= 6) donut();
  }
  if (animated && canRank && (many || (count >= 3 && (changes || shifts >= dates - 1 || (count >= 5 && shifts))))) race();
  if (animated && !many && count < data.length) line();
  if (canRank || !animated) race();
  if (canRank && count <= 10 && nonnegative) vertical();
  if (clusters && !clusters.preferred) clusters.offer();
  if (composition && animated) stack();
  if (composition && count <= 6) donut();
  if (!composition && animated && !series.length && balanced && !looksRate && !explicitShare &&
      /^(?:value|metric|amount|数值|值|指标|总量)$/i.test(measure) &&
      count >= 3 && count <= 8 && nonnegative && positive) {
    add('stacked-area', '若「' + measure + '」可相加，堆叠可以同时展示总量和 ' + count + ' 组的贡献。',
      data, label + '分项变化', subtitle, { ...options, normalize: false });
  }
  if (animated && count <= 3 && nonnegative && !looksRate && !explicitShare && count < data.length) {
    add('area-overlap', dates + ' 期非负数值，填充面积便于比较规模与波动。', data, label + '变化', subtitle, options);
  }
  if (!result.choices.length) result.warnings.push('各期对象缺少可比较的记录，请重新选择对象和指标。');
}

// Detect semantic tables before reducing them to a list of generic measurements.
function special(result,rows,f){
  const {time,entity,group,x,y,size,value,horizon,actual,series,source,target}=f
  if(source&&target||series.length)return false
  const isGeo=entity&&LON.test(x?.key)&&LAT.test(y?.key)
  const isAge=entity&&AGE.test(entity.key)&&group&&value
  const isForecast=time&&horizon&&value
  const isPerson=time&&entity&&group&&!value&&/^(活动|状态|activity|status|state|group|分组)$/i.test(group.key)
  const isMarket=entity&&value&&RETURN.test(value.key)&&!x&&(size||ASSET.test(entity.key)||group||/涨跌幅/.test(value.key))
  if(!isGeo&&!isAge&&!isPerson&&!isMarket&&!isForecast)return false
  const fail=msg=>{result.warnings.push(msg);return true}
  const data=[]
  for(const r of rows){
    const t=time?(period(cell(r,time))||(!time.dates&&label(r,time))):''
    if(time&&!t)return fail('时间列有缺失或无效值，请检查日期。')
    const d={...(time?{time:t}:{}),entity:label(r,entity)}
    if(!isForecast&&!d.entity)return fail('每行需有明确的对象或年龄段。')
    if(group)d.group=label(r,group)
    if(isForecast){
      d.entity=period(cell(r,horizon));d.x=Date.parse(d.entity);d.y=num(r,value)
      if(actual&&!missing(cell(r,actual)))d.actual=num(r,actual)
    }else if(isGeo){
      d.x=num(r,x);d.y=num(r,y);d.size=num(r,size)
      if(!size)return fail('请通过「字段」指定用于气泡大小的非负规模列。')
    }else{
      d.value=isPerson?1:num(r,value)
      if(isMarket&&size)d.size=num(r,size)
    }
    data.push(d)
  }
  if(time?.dates)data.sort(compare)
  const total=distinct(data.map(d=>d.entity)),dates=time?distinct(data.map(d=>d.time)):0
  Object.assign(result.summary,{entityCount:total,timeCount:dates})
  const add=offer(result,dates)
  const sizeLabel=size?.name||'规模'
  if(isForecast){
    add('rate-paths',dates+' 次发布，按目标日比较每批利率预期。',data,'利率预期如何变化？','同一目标日的不同预测批次',{yLabel:value.name,valueSuffix:/率|rate|%|％/i.test(value.name)||value.percentage?'%':''})
  }else if(isGeo){
    add('geo-bubbles',total+' 个固定经纬度，面积表示'+sizeLabel+'。',data,sizeLabel+'的地理分布','圆心为实际坐标，面积表示'+sizeLabel,{sizeLabel})
  }else if(isAge){
    add('population-pyramid','按年龄固定两侧，比较不同年份的人口结构。',data,'人口年龄结构',group.name+'对比 · '+value.name,{unit:value.name.slice(0,32)})
  }else if(isPerson){
    add('activity-swarm',total+' 个个体，按状态变更移动，未更新时保留原状态。',data,'个体状态如何变化？','每点一个对象 · '+group.name)
  }else{
    const groups=distinct(data.map(d=>d.group).filter(Boolean))
    const opt={sizeLabel,yLabel:value.name,valueSuffix:value.percentage||/[%％]|涨幅|涨跌幅|收益率|回报率|return/i.test(value.name)?'%':''}
    const sub='高度：'+value.name+(size?' · 面积：'+sizeLabel:' · 各对象等权')
    if(groups>1)add('sector-swarm',groups+' 个分组，查看组内离散程度与板块分化。',data,'不同行业的'+value.name,sub,opt)
    add('single-swarm',total+' 个对象共用一条数值轴，查看整体分布。',data,value.name+'分布',sub,opt)
    if(total<=120)compareValues(result,data.map(({size,...rest})=>rest),f,false,add)
  }
  return true
}

/** Pass header + rows or an array of flat JSON objects. A named override fixes a
 * role to that column, an empty string disables it, an omitted key infers it. */
export function recommend(input, overrides = {}) {
  const { columns, rows } = table(input);
  const fields = infer(columns, rows, overrides);
  const mapping = Object.fromEntries(Object.entries(fields).map(([key, field]) =>
    [key, key === 'series' ? field.map(f => f.name) : field?.name || '']));
  const summary = { rowCount: rows.length, entityCount: 0, timeCount: 0 };
  const result = { columns, mapping, summary, choices: [], warnings: [] };
  const { warnings } = result;
  for (const roleNames of [['time', 'entity', 'value'], ['source', 'target'], ['x', 'y', 'size']]) {
    const selected = roleNames.map(role => mapping[role]).filter(Boolean);
    if (distinct(selected) !== selected.length) {
      warnings.push('同一组坐标或指标使用了重复的列，请分开指定。');
      return result;
    }
  }
  const compared = fields.series.length ? fields.series : fields.value ? [fields.value] : [];
  if (new Set(compared.flatMap(f => [...f.currency])).size > 1) {
    warnings.push('同一图表包含多种币种，请先统一币种或只选一列。');
    return result;
  }
  if (compared.some(f => f.percentage && f.percentage < f.count)) {
    warnings.push('百分号与普通数字混用，普通数字按百分点处理，请核对单位。');
  }
  if(special(result,rows,fields))return result
  const { data, points, edges, yieldCurve, horizontal, wideYield } = prepared(rows, fields, warnings);
  const { source, target, value, series, x, y, entity } = fields;
  if (source && target) {
    network(result, edges, value?.name || '权重');
    return result;
  }
  const isXY = x && y && !series.length && (overrides.x || overrides.y || !fields.time ||
    mapping.size || (/^x$/i.test(x.key) && /^y$/i.test(y.key)) || (entity && !VALUE.test(value?.key)));
  const preferPoints = points.length >= 2 && (yieldCurve || (isXY && !overrides.value));
  const main = preferPoints || !data.length ? points : data;
  summary.entityCount = distinct(main.map(d => d.entity));
  summary.timeCount = distinct(main.map(d => d.time).filter(Boolean));
  const add = offer(result, summary.timeCount);
  if (preferPoints) relation(result, points, fields, yieldCurve, wideYield, add);
  const groupedScatter = preferPoints && !yieldCurve && entity && fields.group && fields.size &&
    !Object.hasOwn(overrides, 'value');
  if (groupedScatter && points.every(d => d.size != null)) {
    const grouped = points.map(({x, y, size, ...base}) => ({...base, value:size}));
    groupedChoice(grouped, fields.size, fields.group, add)?.offer();
  }
  if (data.length && !(yieldCurve && !wideYield) && !(preferPoints && !entity && !summary.timeCount)) {
    compareValues(result, data, fields, horizontal, add, !groupedScatter);
  }
  if (!preferPoints && points.length && !series.length) relation(result, points, fields, yieldCurve, wideYield, add);
  if (!result.choices.length && !warnings.length) warnings.push('未识别到可绘制的数值，请指定指标列并检查数据格式。');
  result.choices = result.choices.slice(0, 4);
  result.warnings = [...new Set(warnings)];
  return result;
}
