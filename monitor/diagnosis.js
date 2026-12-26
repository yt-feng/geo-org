import {classifyLayer, createInspector} from './metrics.js';
import {platformName} from './platforms.js';

const layers = {L1:'自然发现', L2:'竞品种子', L3:'点名诊断'};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
  {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]
));
const text = value => String(value ?? '').trim();
const distinct = values => [...new Set(values)];
const pair = (a,b) => JSON.stringify([a,b]);
const fold = value => text(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const quote = value => '「' + esc(value.length > 52 ? value.slice(0,52) + '…' : value) + '」';
const ratio = (n,d) => d ? n / d : null;
const percentage = n => n == null ? '—' : n > 0 && n < .001 ? '&lt;0.1%' :
  n > .999 && n < 1 ? '&gt;99.9%' : Number((n * 100).toFixed(1)) + '%';
const count = (rows, predicate) => rows.reduce((n,row) => n + Number(!!predicate(row)), 0);
const sum = (rows, value) => rows.reduce((total,row) => total + value(row), 0);
function group(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(row);
  }
  return map;
}

function host(value) {
  const input = text(value);
  if (!input) return '';
  try {
    const url = new URL(/^[a-z]+:/i.test(input) ? input : 'https://' + input);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    const name = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
    return name.includes('.') ? name : '';
  } catch {
    return '';
  }
}
function validDay(value) {
  return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value;
}

// These are observable phrases in the same sentence, not sentiment scores.
// A negation wins over a positive phrase nested within it. Shared sentences
// and conflicting observations are kept out of the positive numerator.
const reservations = /(?:不|没|非|未|慎|避免|谨慎)(?:再|是|太|会|作为|建议|值得|一定|有|能|宜|优先|明确|强烈){0,3}(?:推荐|建议|首选|首推|考虑)|慎选|避雷|\b(?:not|never|cannot|wouldn't|don't|can't)\b.{0,20}(?:recommend|consider|suggest|first choice)|\bavoid\b/i;
const strong = /强烈推荐|优先推荐|首选|首推|最推荐|优先考虑|\b(?:top pick|highly recommend(?:ed)?|first choice|strongly recommend)\b/i;
const ordinary = /值得推荐|推荐|可以考虑|可考虑|不妨考虑|建议(?:选|买|用|考虑|购买)|\b(?:recommend(?:ed|s)?|consider)\b/i;
function signals(answer, inspect) {
  const groups = new Map();
  const body = answer.normalize('NFKC').replace(/https?:\/\/[^\s)\]。，！？；]+/gi, '').replace(/\*\*|__|`/g, '');
  const sentences = body.split(/(?<=[。!?;\n])|\.(?=\s|$)/);
  for (const sentence of sentences) {
    const kind = reservations.test(sentence) ? 'reserved' : strong.test(sentence) ? 'strong'
      : ordinary.test(sentence) ? 'ordinary' : null;
    if (!kind) continue;
    const {order} = inspect({answer:sentence});
    const unclear = order.length > 1 || /\?\s*$|推荐(?:榜|指数|理由|清单)|是否推荐|能否推荐|推荐吗/.test(sentence);
    for (const brand of order) {
      if (!groups.has(brand)) groups.set(brand, new Set());
      groups.get(brand).add(unclear ? 'unclear' : kind);
    }
  }
  return new Map([...groups].map(([name, kinds]) => [name,
    kinds.has('unclear') || (kinds.has('reserved') && kinds.size > 1) ? 'unclear' :
      kinds.has('strong') ? 'strong' : [...kinds][0]]));
}

function summarize(rows, names) {
  const brands = names.map((name, index) => {
    const seen = rows.filter(row => row.brands[index].rank);
    const rec = {strong:0, ordinary:0, reserved:0, unclear:0, absent:0};
    for (const row of seen) rec[row.signals.get(name) || 'absent']++;
    return {
      name, appeared:seen.length, presence:ratio(seen.length,rows.length),
      first:count(seen,row => row.brands[index].rank === 1),
      top3:count(seen,row => row.brands[index].rank <= 3),
      average:ratio(sum(seen,row => row.brands[index].rank),seen.length),
      mentions:sum(rows,row => row.brands[index].mentions),
      citations:sum(rows,row => row.brands[index].sourceHits),
      together:count(seen,row => row.rank),
      rec, recommended:rec.strong + rec.ordinary
    };
  });
  const mentions = sum(brands,b => b.mentions);
  const citations = sum(brands,b => b.citations);
  const target = brands[0];
  const comparable = names.length > 1 && rows.length > 1;
  for (const b of brands) {
    b.answerSov = comparable ? ratio(b.mentions, mentions) : null;
    b.sourceSov = comparable ? ratio(b.citations, citations) : null;
    b.position = comparable && b.mentions ? 1 + count(brands,other => other.mentions > b.mentions) : null;
  }
  return {
    rows, n:rows.length, questions:distinct(rows.map(r => r.query)).length,
    brands, target, comparable, mentions, citations,
    cited:sum(rows,r => r.cited), official:sum(rows,r => r.official),
    facts:new Set(rows.flatMap(r => r.factHits))
  };
}

function compareDates(rows, names) {
  const byDay = group(rows.filter(r => r.day && r.platform), r => r.day);
  const days = [...byDay.keys()].sort();
  const periods = days.map(day => group(byDay.get(day),r => pair(r.query, r.platform)));
  return days.slice(1).map((to,i) => {
    const from = days[i], earlier = periods[i], later = periods[i+1];
    const keys = [...earlier.keys()].filter(k => earlier.get(k).length === later.get(k)?.length);
    const before = summarize(keys.flatMap(k => earlier.get(k)), names);
    const after = summarize(keys.flatMap(k => later.get(k)), names);
    const changed = keys.find(k => count(earlier.get(k),r => r.rank) !== count(later.get(k),r => r.rank));
    return {
      from, to, pairs:keys.length, before, after,
      excluded:byDay.get(from).length + byDay.get(to).length - 2 * before.n,
      example:changed ? {
        row:earlier.get(changed)[0],
        before:count(earlier.get(changed),r => r.rank),
        after:count(later.get(changed),r => r.rank),
        n:earlier.get(changed).length
      } : null
    };
  });
}

export function diagnosisModel({project,tasks = [],platform = ''}) {
  const {names,inspect} = createInspector(project);
  const site = host(project.official);
  const facts = new Map();
  const rawFacts = Array.isArray(project.facts) ? project.facts : String(project.facts || '').split(/\r?\n/);
  for (const fact of rawFacts) {
    const key = fold(fact).replace(/[。.!?]+$/,'');
    if (key && !facts.has(key)) facts.set(key, text(fact));
  }
  const rows = [], layerOf = new Map(), seeds = new Map();
  const scope = platform ? tasks.filter(t => t.platform === platform) : tasks;
  for (const task of scope) {
    if (task.status !== 'succeeded' || typeof task.answer !== 'string' || !task.answer.trim()) continue;
    const query = text(task.query);
    if (!query) continue;
    if (!layerOf.has(query)) {
      layerOf.set(query, classifyLayer(project,query));
      if (layerOf.get(query) === 'L2') seeds.set(query, inspect({answer:query}).order);
    }
    const {brands,rank,order} = inspect(task);
    const cited = Array.isArray(task.refs) ? task.refs.filter(ref => ref?.cited === true) : [];
    const official = site ? count(cited,ref => {
      const domain = host(ref.url || ref.domain);
      return domain === site || domain.endsWith('.' + site);
    }) : 0;
    const content = fold(task.answer.replace(/https?:\/\/[^\s)\]。，！？；]+/gi,'').replace(/\*\*|__|`/g,''));
    rows.push({
      query, layer:layerOf.get(query), platform:text(task.platform), day:validDay(task.day) ? task.day : '',
      rank, brands, order, official, cited:cited.length, seeds:seeds.get(query) || [],
      factHits:rank ? [...facts.keys()].filter(key => content.includes(key)) : [],
      signals:order.length ? signals(task.answer,inspect) : new Map()
    });
  }
  const split = group(rows,r => r.layer);
  const summaries = Object.fromEntries(Object.keys(layers).map(id => [id,summarize(split.get(id) || [],names)]));
  const configuredPlatforms = platform ? [platform] : distinct(project.platforms || []);
  const platforms = distinct([...configuredPlatforms, ...rows.map(r => r.platform)].filter(Boolean));
  const platformStats = platforms.map(id => ({
    id,
    ...Object.fromEntries(Object.keys(layers).map(layer => [layer,
      summarize(summaries[layer].rows.filter(r => r.platform === id),names)]))
  }));
  const configured = distinct((project.questions || []).map(text).filter(Boolean));
  const dates = distinct(rows.map(r => r.day).filter(Boolean)).sort();
  const answered = new Set(rows.map(r => pair(r.query,r.platform)));
  const planned = configured.flatMap(q => configuredPlatforms.map(p => pair(q,p)));
  return {
    names, site, facts, rows, summaries, platformStats, dates,
    questionCount:layerOf.size, platformCount:distinct(rows.map(r => r.platform).filter(Boolean)).length,
    planned:planned.length, covered:count(planned,k => answered.has(k)),
    excluded:scope.length - rows.length, comparisons:compareDates(summaries.L1.rows,names)
  };
}

function bar(value) {
  if (value == null) return '';
  return `<svg class="dg-bar" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true">
    <rect width="100" height="3"/><rect width="${(value * 100).toFixed(3)}" height="3"/></svg>`;
}
const note = content => `<p class="dg-note">${content}</p>`;
const sub = content => `<small>${content}</small>`;
const heading = (index, title) => `<h2><span class="dg-no">${index}</span>${title}</h2>`;
const reference = r => [r.day,platformName(r.platform)].filter(Boolean).map(esc).join(' · ') + ' ' + quote(r.query);
const fraction = (n,d) => d ? n + ' / ' + d : '—';
const rate = (n,d,sample = d) => !d ? '—' : sample < 2 ? fraction(n,d) :
  percentage(n / d) + sub(fraction(n,d));
const sov = (share,n,d) => share == null ? '—' : percentage(share) + sub(fraction(n,d));
const appearance = s => rate(s.target.appeared,s.n);
function table(title, headings, rows) {
  return `<div class="dg-scroll"><table aria-label="${esc(title)}">
    <thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([label,...cells]) => `<tr><th scope="row">${label}</th>${cells.map((value,i) =>
      `<td data-col="${esc(headings[i+1])}">${value}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function coreFour({site,facts,summaries:{L1:s}}) {
  const b = s.target;
  const metric = (name,label,n,d,context) => {
    const value = !d ? null : n / d;
    const display = s.n < 2 ? fraction(n,d) : percentage(value);
    return `<article class="dg-observation"><h4>${name}</h4><strong>${display}</strong>
      <span>${label}</span>${s.n > 1 ? bar(value) : ''}<p>${context}</p></article>`;
  };
  const missing = [...facts].find(([key]) => !s.facts.has(key));
  const noData = '尚无自然发现层的有效回答。';
  return `<h3>四项核心观察 <span>仅计 L1</span></h3>
    <div class="dg-four">
    ${metric('答案可见度','自然出现率', b.appeared,s.n,
      !s.n ? noData : `${s.n} 条回答中有 ${b.appeared} 条提及本品牌，涉及 ${distinct(s.rows.filter(r => r.rank).map(r => r.query)).length} 道题。`)}
    ${metric('品牌认知','预设事实原文覆盖',s.facts.size,s.n ? facts.size : 0,
      !facts.size ? '尚未录入品牌事实，无法核对。' : !s.n ? noData :
        `覆盖 ${s.facts.size} / ${facts.size} 条。${missing ? '未见' + quote(missing[1]) + '。' : '仍需逐条核对归属与表述。'}`)}
    ${metric('证据纳入',site ? '官网占明确引用的比例' : '品牌命中占明确引用的比例', site ? s.official : b.citations, s.cited,
      !s.n ? noData : !s.cited ? '平台未返回明确标为已引用的条目。' : site ?
        `${s.cited} 条已引用来源中有 ${s.official} 条来自 ${esc(site)} 或其子域。` :
        `未配置有效官网。已引用的 ${s.cited} 条中，${b.citations} 条标题或摘要含品牌名。`)}
    ${metric('推荐意向','提及回答中的推荐词占比',b.recommended,b.appeared,
      !s.n ? noData : !b.appeared ? '尚无提及本品牌的自然回答。' :
        `${b.appeared} 条提及中，${b.rec.strong} 条含强推荐词，${b.rec.ordinary} 条含一般推荐词。`)}
    </div>
    ${note('四项分别列示可复核的观察值，不合成健康分。事实按行去重，在提及本品牌的回答正文中匹配原文。覆盖仅说明文字出现，归属、否定语境与准确性仍需核对。推荐词无法证明真实转化。')}`;
}

function executive(model) {
  const {names,rows,dates,questionCount,platformCount,covered,planned,excluded,facts,summaries:{L1,L2,L3}} = model;
  const b = L1.target;
  const dateText = dates.length > 1 ? dates[0] + ' 至 ' + dates.at(-1) : dates[0] || '';
  const headline = !rows.length ? '暂无可分析的回答' : !L1.n ? '尚无自然发现样本，无法衡量自然可见度' :
    L1.n === 1 ? '目前只覆盖一条自然发现回答' : `${L1.n} 条自然回答中，${b.appeared} 条提及${esc(names[0])}`;
  const missing = L1.rows.find(r => !r.rank && r.order.length) || L1.rows.find(r => !r.rank);
  const shared = count(L2.rows,r => r.rank && r.order.length > 1);
  const l1 = !L1.n ? '补采不点名目标品牌和竞品的用户问题，再评估自然发现。' :
    L1.n === 1 ? `${reference(L1.rows[0])} ${b.appeared ? '提及本品牌' : '未提及本品牌'}。需补充更多同类问题。` :
    missing ? `还有 ${L1.n - b.appeared} 条自然回答未提及本品牌，例如 ${reference(missing)}。${missing.order.length ? '该条先提到了' + quote(missing.order[0]) + '。' : ''}` :
    `${L1.questions} 道已采集的自然问题中，每条回答都出现了本品牌。${L1.comparable ? '其中 ' + b.first + ' 条最先提及本品牌。' : ''}`;
  const l2 = !L2.n ? '尚无只点名竞品的问题样本。' :
    `只点名竞品的 ${L2.n} 条回答中，${L2.target.appeared} 条提及本品牌，${shared} 条与已配置竞品同现。`;
  const factGap = [...facts].find(([key]) => !L3.facts.has(key));
  const l3 = !L3.n ? '尚无点名本品牌的回答，待补充事实核对样本。' :
    `点名后的 ${L3.n} 条回答中有 ${L3.target.appeared} 条提及本品牌。` +
    (facts.size ? `预设事实原文覆盖 ${L3.facts.size} / ${facts.size} 条。${factGap ? '待核对' + quote(factGap[1]) + '。' : ''}` :
      '可录入品牌事实，核对模型如何描述品牌。');
  return `<section class="dg-section" id="diagnosis-summary">
    ${heading('01','执行摘要')}
    <div class="dg-lead"><strong>${headline}</strong>
      <p>${[dateText,`${rows.length} 条有效回答`,`${questionCount} 道问题`,`${platformCount} 个平台`].filter(Boolean).join(' · ')}</p>
      ${planned ? `<p>已覆盖 ${covered} / ${planned} 组预设问题与平台。${covered < planned ? '其余 ' + (planned - covered) + ' 组在当前范围内没有有效回答。' : ''}</p>` : ''}
    </div>
    <div class="dg-readings">${[l1,l2,l3].map((body,i) => `<div><b>L${i+1} · ${layers['L'+(i+1)]}</b><p>${body}</p></div>`).join('')}</div>
    ${note(`仅统计有问题文本、任务成功且正文非空的回答。${excluded ? '本次排除 ' + excluded + ' 条不符合条件的记录。' : ''}同题在不同平台或轮次分别计数。主指标只使用 L1，L2 和 L3 用于单独诊断。`)}
    ${coreFour(model)}
  </section>`;
}

function layerMetrics({summaries}) {
  const groups = Object.entries(summaries);
  const label = (id,s) => id + ' · ' + layers[id] + sub(`${s.questions} 题 · ${s.n} 条`);
  return table('分层指标',['问题层级','回答份额','出现率','前三率','首位率','来源份额','推荐词占比'],
    groups.map(([id,s]) => {
      const b = s.target;
      return [label(id,s),sov(b.answerSov,b.mentions,s.mentions),appearance(s),
        s.comparable ? rate(b.top3,s.n) : '—',s.comparable ? rate(b.first,s.n) : '—',
        sov(b.sourceSov,b.citations,s.citations),rate(b.recommended,b.appeared,s.n)];
    })) +
    note('L1 的问题不点名本品牌或已配置竞品。L2 只点名竞品。L3 点名本品牌或别名，即使同时点名竞品也归入本层。只有一条回答的分组只列覆盖和缺口。横线表示缺少分母、样本或可比品牌。') +
    `<h3>推荐强度 <span>按提及本品牌的回答计数</span></h3>` +
    table('各层推荐词信号',['问题层级','提及回答','强推荐词','一般推荐词','保留或否定','待核对','未见推荐词'],
      groups.map(([id,{target:b}]) => [id + ' · ' + layers[id],b.appeared,
        ...['strong','ordinary','reserved','unclear','absent'].map(kind => b.appeared ? b.rec[kind] : '—')])) +
    note('按同句词语识别。强推荐词包括“首选”“强烈推荐”，一般推荐词包括“推荐”“可以考虑”。否定表达优先识别。多品牌同句、疑问或相反信号归为待核对。每条提及回答只归一类，推荐词占比为两类推荐词合计除以提及回答数。');
}

function competition({names,summaries:{L1:s}}) {
  const header = '<h3>自然回答中的竞品格局 <span>L1</span></h3>';
  if (names.length < 2) return header + note('尚未设置竞品，暂不比较品牌份额或先后顺序。请补充直接竞品后复核。');
  if (s.n < 2) return header + note('自然发现回答不足两条，暂不判断竞品差距。');
  const sorted = [...s.brands].sort((a,b) => b.mentions - a.mentions);
  const b = s.target, rival = sorted.find(item => item.name !== b.name);
  const tied = sorted.filter(item => item.name !== b.name && item.mentions === rival.mentions);
  const leading = tied.slice(0,2).map(item => esc(item.name)).join('、') + (tied.length > 2 ? '等 ' + tied.length + ' 个竞品' : '');
  const message = !s.mentions ? '自然回答正文未出现竞争集中的品牌，无法计算回答份额。' :
    !rival.mentions ? '自然回答正文只出现了本品牌，建议核对当前竞争集是否覆盖用户实际比较的品牌。' :
    `本品牌出现 ${b.mentions} 次，${leading}${tied.length > 1 ? '各' : ''}出现 ${rival.mentions} 次。` +
    `有 ${rival.appeared - rival.together} 条回答提到${esc(rival.name)}，却没有提到本品牌。`;
  return header + `<p class="dg-finding">${message}</p>` +
    table('自然发现层品牌对比',['品牌','回答份额','出现率','平均位次','前三率','推荐词占比','来源份额','与本品牌同现'],
      sorted.map(item => [
        `${item.position ? '#' + item.position + ' ' : ''}${esc(item.name)}${item === b ? sub('本品牌') : ''}`,
        percentage(item.answerSov) + bar(item.answerSov) + sub(item.mentions + ' 次'),
        rate(item.appeared,s.n),item.average == null ? '—' : item.average.toFixed(2),
        percentage(item.top3 / s.n) + sub('首位 ' + percentage(item.first / s.n)),rate(item.recommended,item.appeared,s.n),
        percentage(item.sourceSov) + sub(item.citations + ' 次命中'),item === b ? '—' : item.together + ' 条'
      ])) +
    note('表内名次按正文提及词次降序，并列同名次。未提及的品牌不排名。平均位次仅以出现该品牌的回答为分母。同现指同一条回答同时出现本品牌与该竞品。');
}

function promptedPeers({names,summaries:{L2,L3}}) {
  if (names.length < 2 || Math.max(L2.n, L3.n) < 2) return '';
  const rows = [];
  for (let i = 1; i < names.length; i++) {
    const rival = names[i], seed = L2.rows.filter(r => r.seeds.includes(rival));
    const inL2 = L2.brands[i], inL3 = L3.brands[i];
    if (!seed.length && !inL2.appeared && !inL3.appeared) continue;
    rows.push([esc(rival),seed.length + ' 条',rate(count(seed,r => r.rank),seed.length),
      percentage(inL2.answerSov),rate(inL3.appeared,L3.n),percentage(inL3.answerSov)]);
  }
  if (!rows.length) return '';
  return '<h3>点名提问时的竞品表现 <span>辅助诊断</span></h3>' +
    table('竞品种子与点名诊断对比',['竞品','L2 点名该竞品','其中本品牌出现率','L2 竞品回答份额','L3 竞品出现率','L3 竞品回答份额'],rows) +
    note('前两项只看提问中包含该竞品的 L2 样本，多个竞品同题时分别计入。其余列各自使用对应层的全部有效回答。点名会影响提及，不能把这里的结果当作自然竞争力。');
}

function layerSection(model) {
  return `<section class="dg-section" id="diagnosis-layers">
    ${heading('02','分层表现与竞品格局')}
    <p class="dg-finding">竞争集包括${model.names.map(esc).join('、')}。本品牌的别名合并计数，结果只覆盖这些品牌。</p>
    ${layerMetrics(model)}
    ${competition(model)}
    ${promptedPeers(model)}
    ${note('回答份额（Answer SOV）按品牌在正文中的提及词次除以竞争集总词次。来源份额（Source SOV）只计平台明确引用、标题或摘要命中品牌的条目。每条来源对同一品牌最多计一次，分母为竞争集命中次数之和。')}
    ${note('出现率、前三率和首位率均以本层有效回答数为分母。位次取已配置品牌在正文第一次出现的顺序，无法据此确认推荐排名。' + (model.names.length > 1 && model.names.length <= 3 ? '竞争集不超过三个品牌，前三率与出现率相同。' : ''))}
  </section>`;
}

function platformFindings({platformStats,summaries:{L1}}) {
  const gaps = platformStats.filter(x => !x.L1.n).map(x => esc(platformName(x.id)));
  if (gaps.length) return `本次缺少${gaps.join('、')}的自然回答，缺样本的平台不按零出现率处理。`;
  if (platformStats.length < 2) return '只有一个平台有样本，暂不比较平台差异。';
  const matched = group(L1.rows.filter(r => r.day && r.platform), r => pair(r.day,r.query));
  for (const rows of matched.values()) {
    const byPlatform = [...group(rows,r => r.platform).values()].filter(group => group.length === 1);
    const yes = byPlatform.find(([row]) => row.rank)?.[0];
    const no = byPlatform.find(([row]) => !row.rank)?.[0];
    if (yes && no) {
      return `${yes.day} 的同题回答中，${esc(platformName(yes.platform))}提及了本品牌，${esc(platformName(no.platform))}未提及。可复核${quote(yes.query)}。此处只比较这一题。`;
    }
  }
  return '各平台的题目和轮次可能不同，按平台分别查看覆盖与缺口，不据此给平台排序。';
}

function trend({comparisons}) {
  const title = '<h3>可比跨期趋势 <span>仅计 L1</span></h3>';
  if (!comparisons.length) return title + note('至少需要两个有自然回答的采集日。请在同一平台复测相同问题后再看变化。');
  const recent = comparisons.slice(-8).reverse();
  const matched = recent.find(c => c.pairs >= 2);
  let message = '近期采集日之间缺少至少两组可配对样本，暂不计算变化。';
  if (matched) {
    const {from,to,before,after,example} = matched;
    const delta = Number(((after.target.presence - before.target.presence) * 100).toFixed(1));
    message = `${from} 至 ${to}，可比样本的自然出现率` +
      (!delta ? '持平。' : `${delta > 0 ? '上升' : '下降'} ${Math.abs(delta)} 个百分点。`) +
      (example ? `${esc(platformName(example.row.platform))}的${quote(example.row.query)}中，本品牌从 ${example.before} / ${example.n} 条出现变为 ${example.after} / ${example.n} 条。` : '');
  }
  const change = (a,b) => a == null || b == null ? '—' : percentage(a) + ' → ' + percentage(b);
  return title + `<p class="dg-finding">${message}</p>` +
    table('按相同问题与平台配对的跨期变化',['采集日期','两日可比组','出现率','回答份额','来源份额','未配对回答'],
      recent.map(({from,to,pairs,before,after,excluded}) => [
        `${from} → ${to}`, `${pairs} 组` + sub(`每日 ${before.n} 条`),
        ...['presence','answerSov','sourceSov'].map(key => pairs < 2 ? '—' : change(before.target[key],after.target[key])),
        excluded + ' 条'
      ])) +
    note('按相邻有效采集日配对。每组的题目文字、平台及有效回答数必须相同，至少两组才比较。每个日期区间独立匹配，样本集可能不同。变化只描述本次样本，无法据此判断原因。' +
      (comparisons.length > recent.length ? '表中展示最近八个日期区间。' : ''));
}

function platforms(model) {
  const {platformStats} = model;
  return `<section class="dg-section" id="diagnosis-trends">
    ${heading('03','平台表现与跨期趋势')}
    ${platformStats.length ? `<p class="dg-finding">${platformFindings(model)}</p>` +
      table('各平台分层表现',['平台','L1 出现率','L1 回答份额','L1 前三率','L1 首位率','L1 来源份额','L2 出现率','L3 出现率'],
      platformStats.map(({id,L1,L2,L3}) => {
        const b = L1.target;
        return [esc(platformName(id)) + sub(`L1 · ${L1.questions} 题`), appearance(L1),
          sov(b.answerSov,b.mentions,L1.mentions), L1.comparable ? percentage(b.top3 / L1.n) : '—',
          L1.comparable ? percentage(b.first / L1.n) : '—',sov(b.sourceSov,b.citations,L1.citations),
          appearance(L2),appearance(L3)];
      })) : note('缺少平台信息，无法按平台统计。')}
    ${trend(model)}
  </section>`;
}

export function diagnosis(input) {
  const model = diagnosisModel(input);
  return `<div class="geo-diagnosis">${executive(model)}${layerSection(model)}${platforms(model)}</div>`;
}
