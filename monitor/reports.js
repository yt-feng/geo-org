import { createInspector } from './metrics.js';
import { platformName } from './platforms.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const fold = value => String(value ?? '').normalize('NFKC').toLowerCase().trim();
const ratio = (part, total) => total ? part / total : null;
const percent = value => {
  if (value == null) return '—';
  if (value > 0 && value < 0.001) return '&lt;0.1%';
  if (value > 0.999 && value < 1) return '&gt;99.9%';
  return Number((value * 100).toFixed(1)) + '%';
};
const number = n => n.toLocaleString('zh-CN');
const unique = a => [...new Set(a)];
const tones = { positive: '正面', neutral: '中性', negative: '负面' };
const tonesList = Object.keys(tones);
const sourceKinds = { cited: '已引用', unknown: '未标注', found: '仅搜索' };
function group(list, key) {
  const map = new Map();
  for (const row of list) {
    const name = row[key];
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(row);
  }
  return map;
}

function source(ref) {
  if (!ref || typeof ref !== 'object') return null;
  let url;
  try {
    const u = new URL(ref.url);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) url = u;
  } catch { /* Some platforms only identify a source by name. */ }
  const domain = (url?.hostname || fold(ref.domain) || fold(ref.source) || '未知信源').replace(/^www\./, '');
  return {domain, url: url?.href, title: String(ref.title || domain),
    kind: ref.cited === true ? 'cited' : ref.cited === false ? 'found' : 'unknown'};
}
function counts(rows, brand) {
  const ranks = rows.map(r => r.order.indexOf(brand) + 1).filter(Boolean);
  const rate = k => ratio(ranks.filter(n => n <= k).length,rows.length);
  return {
    valid: rows.length, mentions: ranks.length, rate: ratio(ranks.length, rows.length),
    first: rate(1), top3: rate(3), top5: rate(5),
    average: ratio(ranks.reduce((sum,n) => sum+n,0),ranks.length),
  };
}
function breakdown(rows, key, names, target) {
  const groups = group(rows, key);
  return names.map(name => {
    const subset = groups.get(name) || [];
    return {name, rows: subset, ...counts(subset, target)};
  });
}
function histogram(values) {
  const byName = new Map();
  for (const name of values) byName.set(name, (byName.get(name) || 0) + 1);
  return [...byName].map(([name,count]) => ({name,count})).sort((a,b) => b.count - a.count);
}
export function analyzeReports({project, tasks}) {
  const {names,inspect} = createInspector(project);
  const rows = [];
  for (const task of tasks) {
    if (task.status !== 'succeeded' || typeof task.answer !== 'string' || !task.answer.trim()) continue;
    rows.push({
      id: task.id, day: task.day, platform: task.platform, query: task.query, ...inspect(task),
      refs: (Array.isArray(task.refs) ? task.refs : []).map(source).filter(Boolean),
    });
  }
  rows.sort((a,b) => String(b.day).localeCompare(String(a.day)));
  const brands = names.map((name,index) => ({name,...counts(rows,name),
    answerHits:rows.reduce((n,r)=>n+r.brands[index].mentions,0),
    sourceHits:rows.reduce((n,r)=>n+r.brands[index].sourceHits,0),
  })).sort((a,b) => b.mentions-a.mentions);
  const totalHits = brands.reduce((n,b)=>n+b.answerHits,0);
  const totalSources = brands.reduce((n,b)=>n+b.sourceHits,0);
  for (const [i, item] of brands.entries()) {
    if (rows.length<2 || names.length<2) {
      item.answerShare = item.sourceShare = item.position = null;
      item.first = item.top3 = item.top5 = item.average = null;
      continue;
    }
    item.answerShare = ratio(item.answerHits,totalHits);
    item.sourceShare = ratio(item.sourceHits,totalSources);
    item.position = !item.mentions ? null : i && brands[i-1].mentions === item.mentions ? brands[i-1].position : i + 1;
  }
  const target = brands.find(b => b.name === project.name);
  const days = breakdown(rows, 'day', unique(rows.map(r => r.day)).sort(), project.name);
  const queries = new Set(tasks.map(t => t.query));
  const questions = breakdown(rows,'query',unique([...(project.questions || []).filter(q=>queries.has(q)), ...queries]),project.name);
  const platforms = breakdown(rows,'platform',unique(tasks.map(t => t.platform)),project.name);
  const refs = rows.flatMap(r => r.refs);
  return {project, target, brands, questions, days, platforms, refs, rows, total: tasks.length,
    domains: histogram(refs.map(r => r.domain)),
    topics: histogram(rows.flatMap(r => r.topics)),
    toneCounts: Object.fromEntries(tonesList.map(t => [t,rows.filter(r => r.tone === t).length])),
    sourceCounts: Object.fromEntries(Object.keys(sourceKinds).map(k => [k,refs.filter(r => r.kind === k).length]))};
}

const blank = msg => `<p class="eg-blank">${esc(msg)}</p>`;
const pill = (txt, cls='') => `<span class="eg-pill ${cls}">${esc(txt)}</span>`;
const table = (heads,rows) => `<div class="table-wrap"><table><thead><tr>${heads.map(v=>`<th scope="col">${esc(v)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const card = (title,content,note='',action='') => `<section class="card eg-card"><div class="eg-cardhead"><h3>${esc(title)}</h3>${action}</div>${note ? `<p class="eg-note">${esc(note)}</p>` : ''}${content}</section>`;
const pair = (a,b) => `<div class="eg-pair">${a}${b}</div>`;
const metrics = items => `<div class="eg-stats">${items.map(([label,value,sub])=>`<div class="card eg-stat"><span>${esc(label)}</span><strong>${value}</strong><small>${sub}</small></div>`).join('')}</div>`;
const avg = b => b.average == null ? '—' : b.average.toFixed(1);
const position = b => b.position ? '#' + b.position : '—';
const detail = (r,text='查看原文') => `<button type="button" class="eg-link" data-detail="${esc(r.id)}">${esc(text)} ↗</button>`;
const miniBar = (rate,cls='') => `<svg viewBox="0 0 100 7" class="eg-mini ${cls}" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="7" rx="3.5" fill="#eef3f2"/><rect width="${100 * (rate || 0)}" height="7" rx="3.5" fill="currentColor"/></svg>`;
const showPlatform = name => esc(platformName(name) || name);
const rateText = row => `${row.mentions} / ${row.valid}`;
function summary({target:b,brands,rows,refs}) {
  const cited = refs.filter(r=>r.kind==='cited').length;
  return metrics([
    ['品牌提及率', percent(b.rate), `${b.mentions} / ${rows.length} 条 · 回答份额 ${percent(b.answerShare)}`],
    ['提及率排名', position(b), rows.length<2 ? '仅一条有效回答，暂不排名' : brands.length > 1 ? `共 ${brands.length} 个品牌 · 同率并列` : '添加竞品后可比较'],
    ['首位出现率', percent(b.first), `前三 ${percent(b.top3)} · 前五 ${percent(b.top5)} · 平均位次 ${avg(b)}`],
    ['信源条目', number(refs.length), `已引用 ${number(cited)} 条 · 引用份额 ${percent(b.sourceShare)}`],
  ]);
}
function recommendation({platforms,questions,rows,target}) {
  if (!rows.length) return '';
  if (rows.length === 1) return `<div class="eg-focus"><div><strong>当前只有一条有效回答</strong><p>请核对原文并补充不同问题和平台的样本，再比较品牌表现。</p></div>${detail(rows[0],'核对回答')}</div>`;
  const weakest = platforms.filter(p => p.valid).sort((a,b) => a.rate-b.rate || b.valid-a.valid)[0];
  const missing = weakest.rows.filter(r=>!r.rank);
  const concern = rows.find(r=>r.tone==='negative');
  let focus, title, advice;
  if (missing.length) {
    const query = histogram(missing.map(r=>r.query))[0].name;
    focus = missing.find(r=>r.query===query);
    const rival = histogram(missing.flatMap(r=>r.order))[0];
    title = `${platformName(weakest.name)} 的 ${weakest.valid} 条回答中，有 ${missing.length} 条没提到${target.name}`;
    advice = `先核对「${query}」的回答。${rival ? `在这些未提及的回答中，${rival.count} 条提到了${rival.name}。对照它的入选理由，` : ''}补充可核验的产品说明与场景案例，再用原问题复测。`;
  } else if (concern) {
    focus = concern;
    title = `${platformName(focus.platform)} 有一条回答值得复核`;
    advice = `「${focus.query}」触发了负面词。请先读原文确认评价对象，再核对相关产品说明和来源。`;
  } else {
    focus = rows.find(r => r.rank > 1) || rows[0];
    title = `已采集的 ${rows.length} 条有效回答均提到${target.name}`;
    advice = questions.some(q=>!q.valid) ? '仍有问题缺少有效回答，请检查监控历史并补齐样本。' :
      focus.rank > 1 ? `在「${focus.query}」中核对先出现的品牌与对比依据，补齐能证明差异的事实。` :
      '可以增加同类问题的独立样本，观察不同日期的提及率是否稳定。';
  }
  return `<div class="eg-focus"><div><strong>${esc(title)}</strong><p>${esc(advice)}</p></div>${detail(focus,'核对回答')}</div>`;
}

const nav = (view,title) => `<button type="button" class="eg-link" data-view="${view}">${title} →</button>`;
function trend({days},compact=false) {
  const start = Date.parse(days[0].name), span = Date.parse(days.at(-1).name) - start;
  const x = d => span && Number.isFinite(Date.parse(d.name)) ? 54 + (Date.parse(d.name) - start) / span * 442 : 275;
  const y = d => 166 - d.rate * 145;
  const ticks = unique([0,Math.floor((days.length-1)/2),days.length-1]);
  const points = days.map(d=>`${x(d)},${y(d)}`).join(' ');
  const chart = `<svg viewBox="0 0 536 207" class="eg-chart" role="img" aria-label="有效回答提及率趋势，${days.length} 个采样日">
    ${[0,25,50,75,100].map(t=>`<text x="41" y="${171-t*1.45}" text-anchor="end">${t}%</text><line x1="54" x2="496" y1="${166-t*1.45}" y2="${166-t*1.45}" stroke="#e2eae7" stroke-dasharray="4 4"/>`).join('')}
    ${days.length>1?`<polygon points="54,166 ${points} 496,166" fill="#0eae87" fill-opacity=".09"/><polyline points="${points}" stroke="#00886e" fill="none" stroke-linejoin="round" stroke-width="3"/>`:''}
    ${days.map(d=>`<circle cx="${x(d)}" cy="${y(d)}" r="${days.length>40 ? 2.5 : 5}" stroke="white" stroke-width="1.5" fill="#00886e"><title>${esc(d.name)} · ${percent(d.rate)} · ${rateText(d)}</title></circle>`).join('')}
    ${ticks.map(i=>`<text x="${x(days[i])}" y="194" text-anchor="middle">${esc(String(days[i].name ?? "").slice(5))}</text>`).join('')}
  </svg>`;
  const last = days.at(-1);
  const note = days.length === 1 ? '当前只有一个采样日，新增日期后显示连线。' : '按各采样日的有效回答统计，题目或平台可能变化，缺失日期不补零。';
  const detailRows = days.slice().reverse().map(d=>`<tr><td>${esc(d.name)}</td><td>${d.mentions}</td><td>${d.valid}</td><td>${percent(d.rate)}</td><td>${percent(d.first)}</td></tr>`);
  return card('提及率趋势',chart + `<div class="eg-caption">${esc(last.name)}　<strong>${percent(last.rate)}</strong>　${rateText(last)} 条</div>` +
    (compact?'':`<details class="eg-days"><summary>逐日数据</summary>${table(['日期','提及','回答','提及率','首位'],detailRows)}</details>`),
    note,compact?nav('mentions','提及率'):'');
}
function ranking({brands,target},compact=false) {
  const list = compact ? brands.slice(0,6) : brands;
  if (compact && !list.includes(target)) list[5] = target;
  const heads = compact ? ['排名','品牌','提及率','首位','前三'] : ['排名','品牌','提及回答','提及率','首位','前三','前五','平均位次','正文词次','回答份额','引用条目','引用份额'];
  return card('品牌提及率排名',table(heads,list.map(b=>`<tr class="${b===target?'eg-target':''}">
    <td>${position(b)}</td><td class="eg-name">${esc(b.name)}</td>${compact?'':`<td>${number(b.mentions)}</td>`}
    <td>${percent(b.rate)}${miniBar(b.rate,b===target?'':'eg-blue')}</td><td>${percent(b.first)}</td><td>${percent(b.top3)}</td>
    ${compact?'':`<td>${percent(b.top5)}</td><td>${avg(b)}</td><td>${b.answerHits}</td><td>${percent(b.answerShare)}</td><td>${b.sourceHits}</td><td>${percent(b.sourceShare)}</td>`}</tr>`)),
    target.valid<2 || brands.length<2 ? '至少两条有效回答和两个品牌才能比较排名与份额。' : compact ? '按提及率排序，同率并列。' : '同率并列，零提及不排位。此表按每条回答是否出现品牌排序。诊断报告另按正文中出现的总词次排序。',compact?nav('brands','对比'):'');
}
function platformsPanel({platforms},compact=false) {
  const ordered = [...platforms].sort((a,b)=>(b.rate??-1)-(a.rate??-1));
  return card('各平台表现',`<div class="eg-bars">${ordered.map(p=>`<div><span>${showPlatform(p.name)}</span>${miniBar(p.rate)}<small>${rateText(p)}</small><b>${percent(p.rate)}</b></div>`).join('')}</div>`,
    '提及回答数 / 有效回答数',compact?nav('mentions','明细'):'');
}
function tonesPanel({toneCounts,target,topics},compact=false) {
  const links = compact?nav('sentiment','情感'):'';
  if (!target.mentions) return card('情感概览',blank('尚未提及目标品牌，暂无情感样本。'),'',links);
  let offset = 0;
  const arcs = tonesList.map(t=>{
    const v = toneCounts[t] / target.mentions * 100;
    const result = `<circle class="eg-${t}" cx="58" cy="58" r="48" fill="none" pathLength="100" stroke="currentColor" stroke-width="13" stroke-dasharray="${v} ${100-v}" stroke-dashoffset="${-offset}"/>`;
    offset += v;
    return result;
  });
  const chart = `<div class="eg-tones"><div class="eg-ring"><svg viewBox="0 0 116 116" aria-hidden="true">${arcs.join('')}</svg><strong>${number(target.mentions)}<small>提及回答</small></strong></div>
  <div>${tonesList.map(t=>`<div><span><i class="eg-${t}"></i>${tones[t]}</span><b>${percent(ratio(toneCounts[t],target.mentions))}</b><small>${toneCounts[t]} 条</small></div>`).join('')}</div></div>`;
  const tags = topics.length ? `<div class="eg-topics"><b>高频话题</b>${topics.map(t=>pill(t.name+' · '+t.count)).join('')}</div>` : '';
  return card('情感概览',chart+tags, '对品牌附近的中英文评价用词做初筛，建议结合原文判断。',links);
}
// Partition long axes by cumulative frequency. The remaining domains are
// collected in the last tile so its area still has the full source denominator.
function sourceMap(domains,total) {
  if (domains.length<2) return '';
  const colors = ['#056752','#117664','#2f8171','#2e659a','#386fa3','#526e95','#537f82','#745e36','#875735','#78685b','#486572'];
  const tiles = domains.slice(0,10);
  if (domains.length>10) tiles.push({name:'其他来源',count:total-tiles.reduce((sum,t)=>sum+t.count,0)});
  const parts = [];
  function split(items,weight,x,y,w,h) {
    if (items.length===1) {
      const {name,count} = items[0];
      const len = Math.floor((w-18)/10);
      const chars = [...name];
      const label = chars.length>len ? chars.slice(0,Math.max(0,len-1)).join('')+'…' : name;
      const text = h>31 && w>66 ? `<text x="${x+9}" y="${y+21}">${esc(label)}</text>` : '';
      const value = h>55 && w>76 ? `<text x="${x+9}" y="${y+44}" font-size="18" font-weight="650">${percent(count/total)}</text>` : '';
      parts.push(`<g><title>${esc(name)} · ${count} 条 · ${percent(count/total)}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${colors[parts.length]}" stroke="white" stroke-width="3"/>${text}${value}</g>`);
      return;
    }
    let first=items[0].count, i=1;
    while (i<items.length-1 && Math.abs(first+items[i].count-weight/2)<Math.abs(first-weight/2)) first+=items[i++].count;
    const width = w>=h ? w*first/weight : w, height = w>=h ? h : h*first/weight;
    split(items.slice(0,i),first,x,y,width,height);
    if (w>=h) split(items.slice(i),weight-first,x+width,y,w-width,h);
    else split(items.slice(i),weight-first,x,y+height,w,h-height);
  }
  split(tiles,total,0,0,450,194);
  return `<svg class="eg-source-map" role="img" fill="white" font-size="13" viewBox="0 0 450 194" aria-label="各信源面积表示返回条目占比">${parts.join('')}</svg>`;
}
function sourcePanel({domains,refs,sourceCounts},compact=false) {
  const links = compact ? nav('citations','信源') : '';
  if (!refs.length) return card('信源分布',blank('本次回答没有返回信源条目。'),'',links);
  const list = domains.slice(0,compact?5:10);
  const bars = list.map(d=>`<div><span title="${esc(d.name)}">${esc(d.name)}</span>${miniBar(d.count/refs.length,'eg-blue')}<small>${number(d.count)}</small><b>${percent(d.count/refs.length)}</b></div>`).join('');
  return card('信源分布',`${compact?'':sourceMap(domains,refs.length)}<div class="eg-bars eg-sources">${bars}</div>`,
    `${number(domains.length)} 个来源 · ${number(sourceCounts.cited)} 条已引用 · ${number(sourceCounts.unknown)} 条未标注 · ${number(sourceCounts.found)} 条仅搜索`,links);
}
function questionBtn(q) {
  return `<button type="button" class="eg-link eg-query" data-eg-query="${esc(q)}">${esc(q)}</button>`;
}
function matrix({questions,platforms,target,brands},compare=false) {
  const cols = compare ? brands : platforms;
  const labels = cols.map(c=>compare?c.name:platformName(c.name));
  const rows = questions.map(q=>{
    const values = compare ? null : group(q.rows,'platform');
    const cells = cols.map(c=> {
      const b = compare ? counts(q.rows,c.name) : counts(values.get(c.name)||[],target.name);
      const shade = !b.valid ? 0 : !b.rate ? 1 : Math.ceil(b.rate*4)+1;
      return `<td><span class="eg-cell eg-shade-${shade}" title="${rateText(b)}">${percent(b.rate)}<small>${rateText(b)}</small></span></td>`;
    });
    return `<tr><td>${questionBtn(q.name)}</td>${cells.join('')}</tr>`;
  });
  return card(compare?'各品牌在哪些问题中被提到':'问题与平台提及率',`<div class="eg-matrix">${table(['监控问题',...labels],rows)}</div>`,
    '点击问题筛选下方原文。每列按提及回答数 / 有效回答数计算，无样本显示 —。');
}
function sentimentTable({platforms}) {
  const rows = platforms.map(p=>`<tr><td>${showPlatform(p.name)}</td><td>${p.mentions}</td>${tonesList.map(t=>`<td>${percent(ratio(p.rows.filter(r=>r.tone===t).length,p.mentions))}</td>`).join('')}</tr>`);
  return card('平台情感分布',table(['平台','提及','正面','中性','负面'],rows),'每个平台只统计提及目标品牌的回答。');
}
function brandDetails({platforms,brands,target,rows}) {
  const grid = table(['AI 平台',...brands.map(b=>b.name)],platforms.map(p=>`<tr><td>${showPlatform(p.name)}</td>${brands.map(b=>`<td>${percent(counts(p.rows,b.name).rate)}</td>`).join('')}</tr>`));
  const rivals = brands.filter(b=>b!==target);
  const co = table(['竞品','双方提及','仅竞品','仅本品牌'],rivals.map(b=>{
    const both = rows.filter(r=>r.rank && r.order.includes(b.name)).length;
    return `<tr><td>${esc(b.name)}</td><td>${both}</td><td>${b.mentions-both}</td><td>${target.mentions-both}</td></tr>`;
  }));
  return pair(card('各平台提及率',grid),card('同场出现',rivals.length ? co : blank('添加竞品后可比较提及差异。'),'按每对品牌统计回答条数。'));
}
function article(ref) {
  const title = esc(ref.title || ref.domain);
  return ref.url ? `<a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${title} ↗</a>` : title;
}
function topArticles(refs,n=3) {
  const groups = group(refs.filter(r=>r.url),'url');
  const ranked = [...groups.values()].sort((a,b)=>b.length-a.length).slice(0,n);
  if (!ranked.length) return '—';
  return ranked.map(list=>`<div class="eg-article">${article(list[0])} <small>× ${list.length}</small></div>`).join('');
}
function sourceTable({questions},kind='') {
  const rows = questions.map(q=>{
    const all = q.rows.flatMap(r=>r.refs);
    const refs = kind ? all.filter(r=>r.kind===kind) : all;
    const top = histogram(refs.map(r=>r.domain)).slice(0,3);
    return `<tr><td>${questionBtn(q.name)}</td><td>${refs.length}</td><td>${top.map(t=>pill(t.name+' · '+t.count)).join(' ')||'—'}</td><td>${topArticles(refs)}</td></tr>`;
  });
  return table(['监控问题','条目','前三信源','高频文章'],rows);
}
const selectOptions = entries => entries.map(([value,text])=>`<option value="${esc(value)}">${esc(text)}</option>`).join('');
function sources(model) {
  const selector = `<select aria-label="问题信源状态" data-eg-sources><option value="">全部信源</option>${selectOptions(Object.entries(sourceKinds))}</select>`;
  return pair(sourcePanel(model),card('高频文章',topArticles(model.refs,10),'按返回的网址合并，次数包含未标注和仅搜索条目。')) +
    card('按问题查看信源',`<div class="eg-by-source">${sourceTable(model)}</div>`,'切换状态查看不同来源。点击问题筛选回答原文。',selector);
}

const pageSize = 10;
function renderEvidence(list,page,view) {
  if (!list.length) return blank('没有符合条件的回答，请调整上方筛选。');
  const slice = list.slice(page*pageSize,(page+1)*pageSize);
  const records = slice.map(r=>{
    const tone = r.tone ? pill(tones[r.tone],'eg-'+r.tone) : '';
    const terms = view==='sentiment' && r.terms.length ? `<small>匹配用词　${esc(r.terms.join('、'))}</small>` : '';
    const refs = view==='citations' ? `<div class="eg-refs">${r.refs.slice(0,3).map(ref=>`<div>${pill(sourceKinds[ref.kind])} ${article(ref)}</div>`).join('')}</div>` : '';
    const order = view==='brands' ? `<small>品牌出现顺序　${esc(r.order.join(' → ')||'—')}</small>` : '';
    return `<article><div class="eg-record"><b>${showPlatform(r.platform)}</b><small>${esc(r.day)}</small>${pill(r.rank?'第 '+r.rank+' 位':'未提及')}${tone}<small>${r.refs.length} 条信源</small>${detail(r)}</div>
      <h4>${esc(r.query)}</h4><p>${esc(r.excerpt)}</p>${terms}${order}${refs}</article>`;
  });
  const count = Math.ceil(list.length/pageSize);
  return records.join('') + `<div class="eg-pager"><span>共 ${list.length} 条回答</span>${count>1?`<button type="button" data-eg-step="-1" ${page?'':'disabled'}>上一页</button>${page+1} / ${count}<button type="button" data-eg-step="1" ${page+1<count?'':'disabled'}>下一页</button>`:''}</div>`;
}
function evidence(model,view) {
  const select = (name,title,entries)=>`<select aria-label="${title}" data-eg-filter="${name}"><option value="">${title}</option>${selectOptions(entries)}</select>`;
  const initial = view==='sentiment' ? model.rows.filter(r=>r.tone) : model.rows;
  const facets = [
    select('query','全部问题', model.questions.map(q=>[q.name,q.name])),
    select('platform','全部平台', model.platforms.map(p=>[p.name,platformName(p.name)])),
    view==='sentiment'?select('tone','全部情感',Object.entries(tones)):select('presence','提及情况',[['yes','有提及'],['no','未提及']]),
    view==='brands'?select('brand','全部品牌',model.brands.map(b=>[b.name,b.name])):'',
    view==='citations'?select('domain','全部信源',model.domains.map(d=>[d.name,d.name])):'',
  ];
  return card('回答原文与依据',`<div class="eg-filters">
    <input type="search" placeholder="搜索问题或信源标题" aria-label="搜索问题或信源标题" data-eg-filter="keyword">${facets.join('')}
    <button type="button" class="eg-link" data-eg-reset>重置</button></div>
    <div class="eg-evidence">${renderEvidence(initial,0,view)}</div>`,
    view==='sentiment'?'仅展示提及目标品牌的回答。点击查看原文核对评价对象。':'按监控日期倒序排列。');
}
function overview(model) {
  return recommendation(model) + summary(model) + pair(trend(model,true),ranking(model,true)) +
    pair(platformsPanel(model,true),tonesPanel(model,true)) + sourcePanel(model,true);
}
const methodology = `<details class="eg-method"><summary>查看统计口径</summary>
  <p>有效回答指执行成功且正文非空的任务。相同问题在不同平台、不同轮次分别计数。各项统计仅覆盖当前筛选条件，缺失样本不计为零。</p>
  <p>自然发现层用于衡量自然可见度。竞品种子层观察目标品牌能否进入对比，点名诊断层用于核对品牌事实。后两层单独解读。</p>
  <p>提及率按至少命中一次品牌名称或别名的有效回答数计算。首位、前三、前五按已配置品牌在每条正文中首次出现的顺序估算，均除以有效回答总数。平均位次只计算提及回答。出现顺序不代表 AI 认可或推荐。</p>
  <p>计算排名与份额需至少两条有效回答和两个已配置品牌。回答份额（Answer SOV）按品牌在正文的总词次除以已配置品牌的词次之和计算。引用份额（Source SOV）仅在平台明确标为已引用的信源中按标题或摘要匹配，每条对同一品牌最多计一次，再除以已配置品牌命中条目数之和。</p>
  <p>情感采用品牌附近的中英文词典，按正负面词次数多少分组。相同或未匹配归为中性。高频话题按命中对应关键词的回答数排序。反讽、否定和多品牌并列可能影响判断，请核对原文。</p>
  <p>信源条目按平台每次返回的记录计数，按域名或来源名合并，同一网址可重复出现。已引用、仅搜索、未标注分开统计，未标注不能判断是否被采用。</p>
</details>`;

export function reportPage({view,project,tasks,layer}) {
  const model = analyzeReports({project,tasks});
  const {days,rows,total,questions,platforms} = model;
  const sampled = questions.filter(q=>q.valid).length;
  const covered = platforms.filter(p=>p.valid).length;
  const period = days.length ? esc(days[0].name)+(days.length>1?' — '+esc(days.at(-1).name):'') : '';
  const scope = {L1:'L1 自然发现',L2:'L2 竞品种子',L3:'L3 点名诊断'}[layer] || '';
  const heading = `<div class="eg-heading"><div><b class="eg-print-title">eco-geo.org　/　${esc(project.name)}　${period}</b>
    <span>${scope ? esc(scope) + ' · ' : ''}当前筛选　${sampled} 个问题　${covered} 个平台　${number(rows.length)} / ${number(total)} 条有效回答</span></div>
    ${view==='overview'&&rows.length?'<button type="button" data-print>导出一页结果 ↗</button>':''}</div>`;
  const large = tasks.filter(t=>t.status==='succeeded' && Number(t.large)).length;
  const notice = large ? `<p class="eg-note">${large} 条回答的正文或信源过长，统计仅覆盖已载入部分。请到监控历史核对完整原文。</p>` : '';
  let body = '';
  if (!rows.length) {
    body = card('暂无有效回答',blank(total ? '本次筛选尚无成功且正文非空的任务。请到监控历史查看任务状态。' : '可以调整日期、平台或问题层级，或先启动一轮监控。'));
  } else if (view==='overview') body = overview(model);
  else {
    if (view==='mentions') body = summary(model) + pair(trend(model),platformsPanel(model)) + matrix(model);
    if (view==='brands') body = ranking(model) + brandDetails(model) + matrix(model,true);
    if (view==='sentiment') body = pair(tonesPanel(model),sentimentTable(model));
    if (view==='citations') body = sources(model);
    body += evidence(model,view);
  }
  return `<div class="eg-report eg-${esc(view)}">${heading}${notice}${body}${methodology}</div>`;
}

export function bindReports(root,{view,project,tasks}) {
  const report = root.querySelector('.eg-report');
  const list = report?.querySelector('.eg-evidence');
  if (!list || report.dataset.egBound) return;
  report.dataset.egBound = '1';
  const fields = [...report.querySelectorAll('[data-eg-filter]')];
  let page = 0, model;
  const data = () => model ||= analyzeReports({project,tasks});
  function redraw(step = 0,scroll = false) {
    const f = Object.fromEntries(fields.map(el=>[el.dataset.egFilter,el.value]));
    const keyword = fold(f.keyword);
    const rows = data().rows.filter(r=> (!f.query||r.query===f.query) && (!f.platform||r.platform===f.platform) &&
      (!f.presence||!!r.rank===(f.presence==='yes')) && (view!=='sentiment'||r.tone) &&
      (!f.tone||r.tone===f.tone) && (!f.brand||r.order.includes(f.brand)) &&
      (!f.domain||r.refs.some(ref=>ref.domain===f.domain)) &&
      (!keyword||fold(r.query).includes(keyword)||r.refs.some(ref=>fold(ref.title).includes(keyword))));
    page = step ? Math.max(0,Math.min(Math.ceil(rows.length/pageSize)-1,page+step)) : 0;
    list.innerHTML = renderEvidence(rows,page,view);
    if (scroll) list.closest('.eg-card')?.scrollIntoView({block:'start'});
  }
  report.addEventListener('input',e=>{
    if (e.target.matches('[data-eg-filter]')) redraw();
    if (e.target.matches('[data-eg-sources]')) report.querySelector('.eg-by-source').innerHTML = sourceTable(data(),e.target.value);
  });
  report.addEventListener('click',e=>{
    const action = e.target.closest('[data-eg-step],[data-eg-reset],[data-eg-query]');
    if (!action) return;
    if (action.hasAttribute('data-eg-step')) return redraw(Number(action.dataset.egStep),true);
    for (const el of fields) el.value = el.dataset.egFilter==='query' ? action.dataset.egQuery || '' : '';
    redraw(0,action.hasAttribute('data-eg-query'));
  });
}
