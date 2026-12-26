import {classifyLayer, createInspector} from './metrics.js';
import {platformName} from './platforms.js';

const layers = {L1:'自然发现',L2:'竞品种子',L3:'点名诊断'};
const stages = ['需求定义','候选清单','方案比较','信任验证','价格可及','使用服务','待归类'];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
  {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]
));
const plain = s => String(s??'').trim();
const fold = s => plain(s).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const unique = values => [...new Set(values)];
const count = (values,test) => values.filter(test).length;
const cut = (s,max=56) => {
  const letters = [...plain(s)];
  return esc(letters.length>max ? letters.slice(0,max).join('')+'…' : s);
};
function orderedGroups(values,key) {
  const groups = new Map();
  for (const value of values) {
    const name = key(value);
    if (!name) continue;
    if (!groups.has(name)) groups.set(name,[]);
    groups.get(name).push(value);
  }
  return [...groups].sort((a,b)=>b[1].length-a[1].length);
}
function stageOf(query) {
  const s = fold(query);
  if (/售后|维修|故障|耗材|保养|维护|培训|退换|保修|使用方法|怎么用|安装|售后服务|support|repair|maintenance|warranty/.test(s)) return stages[5];
  if (/可信|信赖|可靠|口碑|真假|资质|认证|证据|隐患|安全|投诉|召回|靠谱吗|放心|禁忌|副作用|局限|测评|评价|验证|trust|reliab|review|safe|evidence/.test(s)) return stages[3];
  if (/性价比|买得起|价格|报价|多少钱|费用|哪[里儿]买|在哪.{0,6}买|购买渠道|官网|门店|网点|医保|报销|预算|便宜|采购|price|cost|where to buy|budget/.test(s)) return stages[4];
  if (/对比|比较|区别|差异|差别|替代|相近|谁更|优劣|优缺点|相比|还是|竞品|怎么选.{0,6}哪个|compare|versus|\bvs\b|alternative/.test(s)) return stages[2];
  if (/推荐|清单|品牌|哪家|哪[个种款些]|名单|有哪些|排名|榜单|候选|recommend|brands?|which|shortlist/.test(s)) return stages[1];
  if (/需求|适合|症状|遇到|怎么|如何|什么|选购|挑选|解决|指标|关注|误区|标准|场景|方案|应当|\b(?:how|what|why|need)\b/.test(s)) return stages[0];
  return stages[6];
}

const sourceLabels = {own:'本品牌官网',public:'监管与政府',research:'学术与医疗',press:'新闻与媒体',store:'电商与交易',social:'导购与社区',other:'其他待识别',self:'平台及基础设施'};
const sourceRules = {
  self: /(^|\.)(doubao\.com|chat\.deepseek\.com|yuanbao\.tencent\.com|chatgpt\.com|gemini\.google\.com|chat\.qwen\.ai|kimi\.com|claude\.ai|perplexity\.ai|grok\.com|copilot\.microsoft\.com|yiyan\.baidu\.com|chatglm\.cn|google-analytics\.com|googletagmanager\.com|gstatic\.com|byteimg\.com|alicdn\.com|cloudfront\.net)$/,
  public: /(^|\.)(gov(\.[a-z]{2})?|europa\.eu|who\.int|un\.org)$/,
  research: /(^|\.)(edu(\.[a-z]{2})?|ac\.(cn|uk|jp)|cnki\.net|nature\.com|sciencedirect\.com|thelancet\.com|nejm\.org|mayoclinic\.org|nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov)$/,
  press: /(^|\.)(people\.com\.cn|xinhuanet\.com|news\.cn|cctv\.com|chinadaily\.com\.cn|thepaper\.cn|yicai\.com|caixin\.com|stcn\.com|bbc\.com|reuters\.com|apnews\.com)$/,
  store: /(^|\.)(jd\.com|taobao\.com|tmall\.com|pinduoduo\.com|1688\.com|amazon\.(com|cn|co\.uk|co\.jp)|suning\.com|ebay\.com|walmart\.com|meituan\.com)$/,
  social: /(^|\.)(smzdm\.com|maigoo\.com|xiaohongshu\.com|zhihu\.com|douyin\.com|bilibili\.com|weibo\.com|dianping\.com|reddit\.com|youtube\.com|tiktok\.com|tieba\.baidu\.com|baijiahao\.baidu\.com)$/
};
function trustedLink(value,allowDomain=false) {
  const input=plain(value);
  if (!input) return null;
  try {
    const url=new URL(allowDomain && !/^[a-z]+:/i.test(input) ? 'https://'+input : input);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return null;
    const host=url.hostname.replace(/^www\./,'').replace(/\.$/,'');
    return host.includes('.') ? {host,url:url.href} : null;
  } catch { return null; }
}
function source(ref,site,inspect) {
  const status = ref.cited===true?'cited':ref.cited===false?'search':'unknown';
  if (status!=='cited') return {status};
  const link = trustedLink(ref.url);
  const host = link?.host || (!ref.url && trustedLink(ref.domain,true)?.host) || '';
  let type = 'other';
  if (site && (host===site || host.endsWith('.'+site))) type='own';
  else for (const key of ['self','research','public','press','store','social']) {
    if (sourceRules[key].test(host)) { type=key; break; }
  }
  const brands = inspect({answer:[ref.title,ref.snippet].join(' ')}).order;
  return {status, type, host, title:plain(ref.title), url:link?.url, brands};
}
function structure(rows) {
  const refs = rows.flatMap(r=>r.refs);
  const cited = refs.filter(r=>r.status==='cited');
  const external = cited.filter(r=>r.type!=='self');
  const counts = Object.fromEntries(Object.keys(sourceLabels).map(k=>[k,count(cited,r=>r.type===k)]));
  const articles = orderedGroups(external,r=>r.url).map(([url,items])=>({
    url,host:items[0].host,title:items.find(r=>r.title)?.title||items[0].host,n:items.length
  }));
  return {n:rows.length,cited:cited.length,search:count(refs,r=>r.status==='search'),unknown:count(refs,r=>r.status==='unknown'),
    counts,authority:counts.public+counts.research+counts.press,commercial:counts.store+counts.social,
    domains:orderedGroups(external,r=>r.host).map(([host,items])=>({host,n:items.length})),articles};
}

const aspects = [
  ['适用场景',/场景|适合|适用|日常|人群|需求|suitable|daily/i],
  ['产品选择',/系列|型号|款式|规格|产品线|产品矩阵|model|series/i],
  ['成分与原理',/配方|原料|成分|工艺|原理|技术|ingredient|formula|technology/i],
  ['研究与资质',/研究|学术|临床|专家|监管|认证|备案|资质|临床|certifi|research/i],
  ['使用边界',/限制|禁忌|注意|慎用|不适用|年龄|安全|safety|precaution/i],
  ['品质与体验',/体验|口味|口感|肤感|质地|品质|质量|稳定|可靠|性能|味道|好吃|quality|experience|performance/i],
  ['价格与预算',/便宜|价格|性价比|偏贵|实惠|费用|预算|价位|price|cost|affordable/i],
  ['评价与销量',/口碑|评价|好评|差评|销量|排名|测评|榜单|review|rating/i],
  ['渠道与服务',/售后|服务|渠道|配送|门店|覆盖|方便|保修|购买|service|support|delivery/i],
];
const checks = [
  ['绝对化表述', /100\s*[%％]|百分之百|绝对|一定能|最好|唯一|第一名|保证有效|闭眼入|不会出错|\b(?:guaranteed|always works)\b/i],
  ['治疗或功效', /治愈|根治|抗炎|止痒|治疗|替代药物|\b(?:cures?|heals?)\b/i],
  ['背书待核实',/医生推荐|权威认证|专家推荐|医院实证|临床证实|第一品牌|\bclinically proven\b/i],
  ['边界待核实',/感染|渗液|湿疹|破溃|严重过敏/],
];
const negative = /不(?:一定|太|建议|值得|宜|再|会|是|优先|强烈){0,3}(?:建议|推荐|首选|考虑)|慎选|避雷|\b(?:not|never|cannot|avoid)\b/i;
const recommend = /推荐|建议(?:选|买|用|购买)|首选|首推|可(?:以)?考虑|\brecommend(?:s|ed)?\b|top pick|first choice/i;
function excerpt(s,at=0) {
  const index=Math.max(0,at-40);
  const start=index>0 && /[\uDC00-\uDFFF]/.test(s[index]) ? index-1 : index;
  const part=[...s.slice(start,start+260)];
  return (start?'…':'')+part.slice(0,122).join('')+(part.length>122?'…':'');
}
// A heading can provide context for the reader, but its following sentence
// does not acquire an implicit brand mention for any of the metrics.
function headingContext(heading,next,inspect) {
  if (!next || /^(?:#{1,6}\s|[-+*>|~`]|_{2}|\d+[.、)）]|https?:|!?\[)/i.test(next) ||
      inspect({answer:next}).order.length) return '';
  return excerpt(heading+'\n'+next);
}
// Require an explicit target name in the same sentence for content attribution.
// Sentences that name other brands are kept for human review, never endorsements.
function reading(answer,inspect,project,facts) {
  const topics=new Set(), reasons=new Set(), flags=new Map(), matched=new Set();
  const sentences=[], examples=[];
  const names=new Set([project.name,...(project.aliases||[])].map(fold));
  const parts=answer.split(/(?<=[。！？!?；;\n])|(?<=\.)(?=\s|$)/u).filter(s=>s.trim());
  let shared=false, quote='', negativeQuote='';
  for (const [i,raw] of parts.entries()) {
    const sentence=raw.trim();
    const part=inspect({answer:sentence});
    if (!part.rank) continue;
    if (part.order.length>1) {
      shared=true;
      if (!flags.has('多品牌归属') && /成分|认证|效果|资质|专利|独家|首选|推荐|证实|研究|适用/.test(sentence)) flags.set('多品牌归属',excerpt(sentence));
      continue;
    }
    sentences.push(sentence);
    const label=sentence.replace(/^(?:#{1,6}\s*|[-+*]\s+|\d+[、)）]\s*)/,'')
      .replace(/\*\*|__|`/g,'').replace(/[：:]$/,'').trim();
    if (names.has(fold(label))) {
      quote ||= headingContext(label,parts[i+1]?.trim(),inspect);
    } else {
      const text=excerpt(sentence,Math.max(0,sentence.indexOf(project.name)));
      quote ||= text;
      if (part.tone==='negative') negativeQuote ||= text;
    }
    const normalized=fold(sentence.replace(/https?:\/\/[^\s)\]。，！？；]+/gi,'').replace(/\*\*|__|`/g,''));
    const terms = aspects.filter(([,pattern])=>pattern.test(normalized)).map(([label])=>label);
    terms.forEach(k=>topics.add(k));
    for (const fact of facts) if (normalized.includes(fact)) matched.add(fact);
    const signal=normalized.match(recommend);
    if (signal && !negative.test(normalized) && !/\?$|推荐(?:榜|指数|理由|清单)|是否推荐|能否推荐|推荐吗/.test(normalized)) {
      terms.forEach(k=>reasons.add(k));
      if (terms.length) examples.push({terms,quote:excerpt(sentence,sentence.match(recommend)?.index ?? signal.index)});
    }
    for (const [key,pattern] of checks) {
      const hit=sentence.match(pattern);
      if (!hit || flags.has(key)) continue;
      if (key==='边界待核实' && /就医|就诊|医生|咨询|遵医嘱/.test(sentence)) continue;
      flags.set(key,excerpt(sentence,hit.index));
    }
  }
  const own=inspect({answer:sentences.join('\n')});
  const tone=own.rank ? own.tone : 'unclear';
  return {tone,shared,topics:[...topics],reasons:[...reasons],flags,matched,example:examples[0],
    quote:tone==='negative' && negativeQuote ? negativeQuote : quote};
}
const emptyReading = () => ({tone:null,topics:[],reasons:[],flags:new Map(),matched:new Set()});
function opportunity(data,names) {
  if (data.length<2 || names.length<2) return null;
  const hits=[];
  for (const row of data) {
    if (row.rank) continue;
    for (const brand of row.order) {
      const ref=row.refs.find(r=>r.status==='cited' && r.type!=='self' && r.host && r.brands.includes(brand) && !r.brands.includes(names[0]));
      if (ref) hits.push({brand,ref,row});
    }
  }
  const best=orderedGroups(hits,r=>r.brand)[0]?.[1];
  return best ? {...best[0],n:best.length} : null;
}
export function evidenceModel({project,tasks=[]}) {
  const {names,inspect}=createInspector(project);
  const site=trustedLink(project.official,true)?.host || '';
  const facts=unique(plain(project.facts).split(/\r?\n/).map(line=>fold(line).replace(/[。.!?]+$/,'')).filter(Boolean));
  const queries=new Map();
  function describe(query) {
    if (!queries.has(query)) queries.set(query,{query,layer:classifyLayer(project,query),stage:stageOf(query)});
    return queries.get(query);
  }
  for (const question of project.questions || []) if (plain(question)) describe(plain(question));
  const rows=[];
  for (const t of tasks) {
    const query=plain(t.query);
    if (t.status!=='succeeded'||typeof t.answer!=='string'||!t.answer.trim()||!query) continue;
    const {rank,order}=inspect({answer:t.answer});
    const refs=(Array.isArray(t.refs)?t.refs:[]).filter(r=>r&&typeof r==='object').map(ref=>source(ref,site,inspect));
    rows.push({...describe(query),rank,order,platform:plain(t.platform),day:plain(t.day),refs,large:!!Number(t.large),
      ...(rank?reading(t.answer,inspect,project,facts):emptyReading())});
  }
  const groups=Object.entries(layers).map(([code,label])=>{
    const subset=rows.filter(r=>r.layer===code);
    const prompts=[...queries.values()].filter(q=>q.layer===code);
    const byStage=stages.map(stage=>{
      const planned=prompts.filter(q=>q.stage===stage).length;
      const answers=subset.filter(row=>row.stage===stage);
      return {stage,planned,covered:unique(answers.map(r=>r.query)).length,n:answers.length,mentions:count(answers,r=>r.rank)};
    });
    const platforms=orderedGroups(subset,r=>r.platform||'未知平台').map(([platform,items])=>({platform,...structure(items)}));
    return {code,label,rows:subset,stages:byStage,platforms,summary:structure(subset),
      opportunity:code==='L3'?null:opportunity(subset,names)};
  });
  return {site,names,groups,facts,hasLarge:rows.some(r=>r.large)};
}

const note = message=>`<p class="dg-note">${message}</p>`;
const sub = value=>`<small>${value}</small>`;
const heading = (num,title)=>`<h2><span class="dg-no">${num}</span>${title}</h2>`;
const label = group=>`${group.code} · ${group.label}`;
const refLabel = row=>[row.day,platformName(row.platform),`「${plain(row.query)}」`].filter(Boolean).map(item=>cut(item)).join(' · ');
const link = r=>r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${cut(r.title||r.host,46)} ↗</a>` : esc(r.host || '缺少域名');
const tones = {positive:'正面',neutral:'中性',negative:'负面',unclear:'待核对'};
function table(name,cols,rows,cls='') {
  return `<div class="dg-scroll ${cls}"><table aria-label="${esc(name)}">
    <thead><tr>${cols.map(c=>`<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([name,...values])=>`<tr><th scope="row">${name}</th>${values.map((value,i)=>
    `<td data-col="${esc(cols[i+1])}">${value}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}
function share(n,d,total) {
  if (!d) return '—';
  const count=n+' / '+d;
  if (total<2 || d<2) return count;
  const pct=n/d*100;
  return `${pct>0 && pct<.1?'&lt;0.1':pct<100 && pct>99.9?'&gt;99.9':Number(pct.toFixed(1))}%${sub(count)}`;
}
function sourceGrid({site,groups}) {
  const grid=groups.flatMap(g=>g.platforms.map(p=>[
    esc(platformName(p.platform))+sub(g.code+' · '+p.n+' 条回答'),
    p.cited,p.search,p.unknown,site?share(p.counts.own,p.cited,p.n):'—',
    share(p.authority,p.cited,p.n),share(p.commercial,p.cited,p.n)
  ]));
  if (!grid.length) return note('尚无有效回答，无法比较各平台的引用。');
  return table('分层查看各平台的信源',['平台与层级','已引用','仅搜索','未标注','官网','权威候选','电商与导购'],grid)+
    note('仅将平台明确采用的条目计入“已引用”。每一列占比以同层、同平台已引用条目为分母，重复出现分别计数。只有一条回答或一条引用时只列数量。')+
    note(site ? `官网只匹配 ${esc(site)} 及其子域。权威候选包括已识别的公共机构、学术医疗和新闻媒体，仍需核对作者及原文。` :
      '尚未配置有效官网域名，官网占比留空。权威候选包括已识别的公共机构、学术医疗和新闻媒体，仍需核对作者及原文。');
}
function sourceTypes({groups,site}) {
  const items=Object.entries(sourceLabels);
  const counts=items.map(([id,name])=>[name,...groups.map(({summary:s})=>s.cited && (id!=='own'||site)?s.counts[id]:'—')]);
  const domains=groups.map(g=>{
    const {domains,articles,cited}=g.summary;
    const top=domains.slice(0,5).map(d=>`<span class="eg-ev-domain">${esc(d.host)} <b>× ${d.n}</b></span>`).join(' ');
    const links=articles.slice(0,3).map(r=>`<div class="eg-ev-article">${link(r)} <b>× ${r.n}</b></div>`).join('');
    return [label(g)+sub(cited+' 条已引用'),top||'—',links||'—'];
  });
  return `<h3>已引用来源的类型 <span>按域名归类</span></h3>${table('信源类型数量',['类型',...groups.map(label)],counts)}
    ${note('同一条目只归入一个类型。平台自身及基础设施域名单列，未参与外部来源排行。无法识别的域名归入其他。域名分类只能作为查阅线索。')}
    <h3>常见外部域名与高频文章</h3>${table('已引用的外部域名及文章',['层级','前五个域名','前三篇文章'],domains,'eg-ev-text')}
    ${note('按已引用次数排序，完整地址相同的文章合并计数。仅展示平台返回的网页链接，文章内容未逐篇核验。')}`;
}
function sourceFindings({groups,site,names}) {
  const [natural]=groups;
  const s=natural.summary;
  let message='没有自然发现层的有效回答。';
  if (s.n===1) message='只有一条自然回答，先核对该条来源，再补充独立样本。';
  if (s.n>1) {
    if (!s.cited) message='自然回答中未见平台明确标为已引用的条目，无法判断来源占比。';
    else {
      const own = site ? `其中 ${s.counts.own} 条来自本品牌官网。` : '';
      message=`${s.n} 条自然回答共返回 ${s.cited} 条明确引用。${own}权威候选 ${s.authority} 条，电商与导购 ${s.commercial} 条。`;
    }
  }
  const findings = groups.slice(0,2).map(g=>{
    const item=g.opportunity;
    let finding;
    if (!item) finding = names.length<2 ? '请先配置竞品。' : g.rows.length<2 ? '有效回答不足两条，暂不判断竞品差距。' :
      '未找到同时满足正文提及竞品、正文缺少本品牌、外部引用标题或摘要匹配该竞品的回答。';
    else {
      const {brand,ref,row,n}=item;
      finding=`${n} 条回答没提到本品牌，却提到了${esc(brand)}，且至少有一条已引用来源的标题或摘要提到该竞品。例见 ${refLabel(row)}，来源为 ${link(ref)}。可据此核对${sourceLabels[ref.type]}中的比较依据，补上${g.code==='L1'?'面向该问题的选购指南':'适用场景、差异和证据出处对照表'}。`;
    }
    return `<div><b>${label(g)}</b><p>${finding}</p></div>`;
  });
  return `<p class="dg-finding">${message}</p>${sourceGrid({site,groups})}`+
    (groups.some(g=>g.summary.cited) ? sourceTypes({groups,site}) : note('没有可排行的明确引用。仅搜索与未标注的条目保留在原始记录中。'))+
    `<h3>竞品证据与补充机会</h3><div class="dg-readings">${findings.join('')}</div>`+
    note('每层展示符合条件的回答数最多的一项，未把点名诊断样本并入。来源与竞品同时出现只能用于核对内容线索，无法据此推断投放行为。');
}

function journey({groups}) {
  const rows=stages.map((stage,i)=>{
    const cells=groups.map(g=>g.stages[i]);
    if (stage==='待归类'&&!cells.some(c=>c.planned)) return null;
    return [stage,...cells.map(c=>c.planned ? `${c.covered} / ${c.planned} 题` + sub(c.n ? `${c.mentions} / ${c.n} 条提及` : '暂无有效回答') : '—')];
  }).filter(Boolean);
  const natural=groups[0].stages.slice(0,6);
  const missing=natural.filter(c=>!c.covered).map(c=>c.stage);
  const intro=missing.length===6?'尚无可归入六个阶段的自然问题回答。':
    `自然回答覆盖 ${6-missing.length} 个阶段。${missing.length?'可优先补测'+missing.join('、')+'。':'可针对各阶段的未提及回答补充证据。'}`;
  return `<p class="dg-finding">${intro}</p>`+
    table('用户旅程题目覆盖',['用户旅程',...groups.map(label)],rows)+
    note('按问题关键词确定一个主要阶段。上行列出有有效回答的题数 / 当前题目数，下行列出提及本品牌的回答数 / 有效回答数。缺题留空。这里衡量题库覆盖，无法推断各阶段实际需求量。');
}
function top(rows,key) {
  const hits=orderedGroups(rows.flatMap(row=>row[key]),s=>s);
  return hits.slice(0,4).map(([name,list])=>`${name} × ${list.length}`).join('、')||'—';
}
function toneSummary({groups,facts}) {
  const totals=[],topics=[],examples=[];
  for (const g of groups) {
    const rows=g.rows.filter(row=>row.rank);
    const hitFacts=unique(rows.flatMap(r=>[...r.matched]));
    const recommendations=rows.filter(r=>r.example);
    totals.push([label(g),g.rows.length?rows.length:'—',...Object.keys(tones).map(key=>rows.length?count(rows,r=>r.tone===key):'—')]);
    topics.push([label(g),top(rows,'topics'),top(rows,'reasons'),rows.length&&facts.length?`${hitFacts.length} / ${facts.length}`:'—']);
    const picked=unique([recommendations[0],rows.find(r=>r.tone==='negative'),rows.find(r=>r.quote)].filter(Boolean)).slice(0,2);
    examples.push(...picked.map(r=>{
      const example=r.tone==='negative' ? null : r.example;
      const tags=example ? '推荐句中的'+example.terms.join('、') : '品牌表述';
      return `<div class="eg-ev-quote"><b>${g.code} · ${tones[r.tone]} · ${tags}</b>
        <blockquote>${esc(example?.quote||r.quote)}</blockquote>${sub(refLabel(r))}</div>`;
    }));
  }
  return `<h3>本品牌的情感倾向 <span>按回答计数</span></h3>`+
    table('本品牌各层情感',['层级','提及本品牌',...Object.values(tones)],totals)+
    note('只分析明确提及本品牌且未点名其他已配置品牌的句子。按该回答的正负面词命中次数初筛，次数相同或未命中记为中性。只有多品牌同句时列入待核对。')+
    `<h3>内容要点与推荐理由</h3>`+
    table('品牌内容与推荐依据',['层级','常见要点','与推荐词同句的要点','预设事实命中'],topics,'eg-ev-text eg-ev-topics')+
    note('每条回答的同类要点只计一次，每层最多列四项。推荐理由只列同句出现推荐词和要点的线索，疑问及否定句剔除。需核对因果关系。'+
      (facts.length?'预设事实按行去重，只匹配本品牌单独出现的句子。跨句表述、同义转述无法由此确认。':'未录入预设事实。'))+
    (examples.length?`<div class="eg-ev-quotes">${examples.join('')}</div>`+
      note('品牌名单独成行时，摘录可附上下一句供核对。未点名品牌的后文不计入同句分析。'):note('尚无可单独归属本品牌的句子。'));
}
function review({groups}) {
  const found=[];
  for (const g of groups) {
    const byTag=orderedGroups(g.rows.flatMap(r=>[...r.flags].map(([name,quote])=>({name,quote,r}))),item=>item.name);
    for (const [name,items] of byTag) {
      const {r,quote}=items[0];
      found.push([`${g.code} · ${name}`+sub(items.length+' 条回答'),esc(quote),refLabel(r)]);
    }
  }
  return '<h3>待复核措辞与原文摘录</h3>'+(found.length ?
    table('待复核表述',['层级与类型','回答摘录','平台与问题'],found,'eg-ev-text')+
    note('按品牌所在句初筛，每层每类展示一条例句。多品牌同句优先核对归属。绝对化、功效、背书及使用边界词可能出现在否定或提示语境，请对照完整回答和来源判断。'):
    note('当前样本没有匹配的待复核措辞。关键词筛查覆盖有限，仍需核对原文。'));
}
export function evidence(input) {
  const model=evidenceModel(input);
  const hasRows=model.groups.some(g=>g.rows.length);
  return `<div class="geo-diagnosis eg-ev">
    <section class="dg-section" id="diagnosis-sources">
      ${heading('04','引用来源与竞品证据')}
      ${model.hasLarge?note('部分正文或信源过长，本节和下节仅覆盖已加载内容。请到监控历史核对原文。'):''}
      ${sourceFindings(model)}
    </section>
    <section class="dg-section" id="diagnosis-journey">
      ${heading('05','用户旅程与品牌表述')}
      ${journey(model)}
      ${hasRows?toneSummary(model)+review(model):note('没有有效回答，暂不分析情感、推荐理由和待复核措辞。')}
    </section>
  </div>`;
}
