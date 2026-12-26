import {diagnosis} from './diagnosis.js';
import {evidence,evidenceModel} from './evidence.js';
import {platformName} from './platforms.js';
import {classifyLayer} from './metrics.js';

const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headings=['执行摘要','分层与竞品','平台与趋势','引用结构','旅程与表述','逐题核对','行动计划'];
const targets=['summary','layers','trends','sources','journey','questions','actions'];
export const importLabels={full:'有原文',summary:'仅摘要',missing:'无原文或摘要'};
export function importKind(t){
  if((!t.contentKind||t.contentKind==='full')&&t.status==='succeeded'&&t.answer?.trim())return 'full';
  return t.summary?.trim()?'summary':'missing';
}
export function originalConclusion(t){
  const mentioned=t.mentioned===true?'已提及':t.mentioned===false?'未提及':'提及未标注';
  return mentioned+' · '+(Number.isInteger(t.rank)&&t.rank>0?'第 '+t.rank+' 位':'排名未标注');
}
export function importSummary(project,tasks){
  const groups=new Map();
  for(const t of tasks){
    if(t.kind!=='import')continue;
    const layer=classifyLayer(project,t.query),key=JSON.stringify([layer,t.platform]);
    if(!groups.has(key))groups.set(key,{layer,platform:t.platform,full:0,summary:0,missing:0,marked:0,yes:0,ranked:0,top:0});
    const g=groups.get(key);
    g[importKind(t)]++;
    if(typeof t.mentioned==='boolean'){g.marked++;if(t.mentioned)g.yes++;}
    if(Number.isInteger(t.rank)&&t.rank>0){g.ranked++;if(t.rank<=3)g.top++;}
  }
  if(!groups.size)return '<p class="notice">当前筛选范围内没有历史记录。可调整日期、平台或问题层级。</p>';
  const counts=(n,total)=>total?n+' / '+total:'—';
  const rows=[...groups.values()].sort((a,b)=>a.layer.localeCompare(b.layer)||a.platform.localeCompare(b.platform));
  return `<section class="card stack" id="import-summary"><h3>历史导入 · 原始结论</h3>
    <div class="table-wrap"><table><thead><tr><th>层级与平台</th><th>有原文</th><th>仅摘要</th><th>无原文或摘要</th><th>提及 / 已标注</th><th>前三 / 有排名</th></tr></thead>
    <tbody>${rows.map(g=>`<tr><td>${g.layer} · ${escape(platformName(g.platform))}</td><td>${g.full}</td><td>${g.summary}</td><td>${g.missing}</td><td>${counts(g.yes,g.marked)}</td><td>${counts(g.top,g.ranked)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">提及和排名沿用原记录。提及数只统计明确标注的记录，前三只统计有排名的记录。未标注不算未提及。站内分析仅使用回答原文，按本项目品牌词重新计算，结果可能与原记录不同。</p></section>`;
}
function sourceLink(ref){
  const label=escape(ref.title||ref.domain||ref.source||'来源');
  try{
    const url=new URL(ref.url);
    if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return `<a href="${escape(url.href)}" target="_blank" rel="noreferrer noopener">${label}</a>`;
  }catch{}
  return label;
}
function actionFor(row){
  if(!row)return '先补采该问题，保留题干与平台设置。';
  if(row.flags.size)return '逐句核对品牌归属及证据，修订含糊或无法证明的表述。';
  if(row.layer==='L3')return '用官网产品页和事实清单核对名称、适用对象与限制。';
  if(!row.rank)return row.layer==='L2'?'补一张可核实的替代方案对照表，写清适用条件。':
    '围绕这道题补充选购指南，给出场景、选择标准及可核验实例。';
  if(!row.refs.some(ref=>ref.type==='own'))return '检查官网是否有直接回答这道题的页面，补齐事实出处和更新日期。';
  if(!row.reasons.length)return '补充适用场景与具体选择理由，区分提及和推荐。';
  return '保留当前依据，用同一问题复测推荐理由和来源是否稳定。';
}
function questions(input,model){
  const {project,tasks}=input;
  const groups=model.groups.flatMap(g=>g.rows);
  const taskMap=new Map();
  for(const r of groups){
    const k=JSON.stringify([r.query,r.platform,r.day]);
    if(!taskMap.has(k))taskMap.set(k,[]);
    taskMap.get(k).push(r);
  }
  return project.questions.map((q,i)=>{
    const layer=classifyLayer(project,q);
    const matches=tasks.filter(t=>t.query===q&&(t.kind==='import'||(t.status==='succeeded'&&t.answer?.trim())));
    const taskRows=matches.map(t=>{
      const imported=t.kind==='import';
      const full=!imported||importKind(t)==='full';
      const row=full?taskMap.get(JSON.stringify([q.trim(),t.platform,t.day]))?.shift():null;
      const refs=(t.refs||[]).filter(Boolean);
      const cited=refs.filter(r=>r.cited===true).length;
      const reasons=row?.reasons.length?row.reasons.join('、'):(row?.rank?'未识别到明确理由':'未提及本品牌');
      return `<div class="br-record"><div><b>${escape(platformName(t.platform))}　${escape(t.day)}</b>
        ${imported?`<span class="pill">历史导入 · ${importLabels[importKind(t)]}</span>`:''} ${row?`<span class="pill">${escape(row.stage)}</span>`:''}</div>
        ${imported?`<p>原始结论　${originalConclusion(t)}</p>${t.summary?`<p>原摘要</p><div class="br-answer">${escape(t.summary)}</div>`:''}`:''}
        ${row?`<p>${imported?'站内分析 · ':''}品牌出现顺序　${escape(row.order.join(' → ')||'未命中已配置品牌')}</p>
        <p>推荐线索　${escape(reasons)}　·　已标注引用 ${cited} / ${refs.length} 条</p>
        ${row.quote?`<blockquote>${escape(row.quote)}</blockquote>`:''}
        <p>${actionFor(row)}</p>`:!full?'<p class="muted">原记录未附回答原文，不参与站内正文分析。</p>':''}
        ${full||refs.length?`<details><summary>${full?'展开回答原文与全部来源':'展开原始来源 · '+refs.length}</summary>${full?`<div class="br-answer">${escape(t.answer)}</div>`:''}
        <ol>${refs.map(r=>`<li>${sourceLink(r)}　<small>${r.cited===true?'已引用':r.cited===false?'仅搜索':'未标注'}</small>${r.snippet?'<p>'+escape(r.snippet)+'</p>':''}</li>`).join('')}</ol></details>`:''}</div>`;
    }).join('');
    const count=project.imported?`${matches.length} 条记录 · ${matches.filter(t=>importKind(t)==='full').length} 条原文`:matches.length?matches.length+' 条有效回答':'待补采';
    return `<details class="br-question"><summary><span>${String(i+1).padStart(2,'0')} / ${layer}</span>${escape(q)} <small>${count}</small></summary>
      ${taskRows||(project.imported?'<p class="muted">当前筛选范围内没有这道题的历史记录。</p>':'<p class="muted">本期缺少有效正文。未执行、排队、失败和空正文都不计为品牌缺席。</p>')}</details>`;
  }).join('');
}
function actions({project,platform},model){
  const [natural,rivals,named]=model.groups.map(g=>g.rows);
  const available=natural.concat(rivals,named);
  const plans=[];
  const count=project.questions.length*(platform?1:project.platforms.length);
  const gaps=count-new Set(available.map(r=>JSON.stringify([r.query,r.platform]))).size;
  const add=(what,why,doNext,measure)=>plans.push([what,why,doNext,measure]);
  if(gaps>0)add('补齐样本',`${gaps} 组问题与平台尚无有效回答`,project.imported?'先回到原数据来源核对记录，补入完整回答后重新生成分析。':'先查监控历史，核对在途任务和空正文。补采前重新确认点数。','问题与平台覆盖数');
  if(!natural.length)add('建立自然基线','尚无有效 L1 回答','优先覆盖用户不点名任何品牌的品类需求，记录原问题和来源。','自然出现率与回答份额');
  if(available.length<2)add('保留当前观察','不足两条有效回答，无法归纳共同规律','先核对这条回答的原文、来源和平台，再用不同问法验证。','相同平台的重复观察');
  else{
    const flagged=available.filter(r=>r.flags.size);
    if(flagged.length)add('复核表述',`${flagged.length} 条回答有待核对语句`,'按第五节摘录核实主体、资质、承诺与使用边界，给每条事实配原始出处。','同题复测后待复核项数');
    const missed=natural.filter(r=>!r.rank);
    if(missed.length)add('补自然入口',`${missed.length} 条 L1 回答缺席。例如「${missed[0].query}」`,
      '针对该问法撰写 FAQ，先回答用户的选择标准，再列有出处的适用场景与产品。','同题 L1 出现率、前三率');
    const rivalGap=rivals.find(r=>!r.rank);
    if(rivalGap)add('补竞品语境',`「${rivalGap.query}」的候选中未见本品牌`,actionFor(rivalGap),'L2 进入候选及同现次数');
    if(!project.official||!project.facts||!named.length)add('补事实依据','官网、事实清单或 L3 采样不完整','在下一期配置官网与逐条事实，保留相同题组核对品牌描述。','事实覆盖与归属复核');
    else if(named.some(r=>r.matched.size<model.facts.length))add('校准品牌描述','点名回答未逐条覆盖预设事实','核对同义改写和否定语境，给确有遗漏的事实补充官网依据。','L3 原文覆盖与逐句校验结果');
    if(natural.length&&project.official&&!natural.some(r=>r.refs.some(s=>s.type==='own')))add('跟进官方证据','本期 L1 未见明确标记的官网引用','检查是否有可访问的事实页，列明更新时间、规格和原始依据，同时核对平台是否返回引用标记。','已标注引用的官网条目数');
  }
  add('同口径复测','建立可以复核的前后对照','保留原问题、竞争集和采集参数。下一轮只比较两期都有有效正文的同平台同题记录。','自然出现率、Answer SOV 与 Source SOV 的百分点变化');
  return plans.map(([title,why,next,measure],i)=>`<div class="br-action"><span>${String(i+1).padStart(2,'0')}</span><div><h3>${escape(title)}</h3><p>${escape(why)}</p><p>${escape(next)}</p><small>复测指标　${escape(measure)}</small></div></div>`).join('');
}
export function brief(input){
  if(input.platform)input={...input,tasks:input.tasks.filter(t=>t.platform===input.platform)};
  const {project,tasks,platform,from,to}=input;
  const imported=project.imported||tasks.some(t=>t.kind==='import');
  const analysis=imported?{...input,tasks:tasks.filter(t=>t.kind!=='import'||importKind(t)==='full')}:input;
  const model=evidenceModel(analysis);
  const originalOnly=imported&&!model.groups.some(g=>g.rows.length);
  const trial=tasks.length&&tasks.every(t=>t.kind==='sample');
  const totalRange=project.importStats;
  const origin=imported?`<p>历史导入 · ${escape(project.source||'原始记录')}${totalRange?'　/　完整范围 '+escape(totalRange.from)+' 至 '+escape(totalRange.to):''}</p>`:
    trial?'<p><b>单题试跑样本 · 仅供核对采集结果，尚未形成正式基线</b></p>':'<p>正式监控口径 · 不计单题试跑</p>';
  return `<header class="br-cover"><div>ECO GEO　/　BRAND MONITOR</div><h1>${escape(project.name)} · AI 品牌诊断报告</h1>
    <p>${escape([project.category,project.audience,project.region].filter(Boolean).join('　·　'))}</p>
    <p>${escape(from)} 至 ${escape(to)}　/　${escape(platform?platformName(platform):'全部平台')}　/　${imported?'原记录日期':'北京时间'}</p>
    ${origin}</header>
    <nav class="br-nav">${imported&&tasks.length?'<a href="#import-summary">历史原始结论</a>':''}${originalOnly?'<a href="#diagnosis-questions">逐题核对</a>':headings.map((title,i)=>`<a href="#diagnosis-${targets[i]}">0${i+1}　${title}</a>`).join('')}</nav>
    ${imported?importSummary(project,tasks):''}
    ${originalOnly?'<p class="notice">当前范围没有回答原文，暂不生成正文分析或优化建议。可逐题核对原始结论、摘要与来源。</p>':diagnosis(analysis)+evidence(analysis)}
    <div class="geo-diagnosis"><section class="dg-section" id="diagnosis-questions"><h2>${originalOnly?'':'<span class="dg-no">06</span>'}逐题核对</h2>
    <p class="muted">${imported?'逐题展开查看原始结论、摘要和保留的原文。原记录中的排名与站内识别的出现顺序分开列示。':'按原题顺序展开，查看当期回答、明确引用和建议。顺序仅指所配置品牌首次出现的位置。'}</p>
    ${questions(input,model)}</section>
    ${originalOnly?'':`<section class="dg-section" id="diagnosis-actions"><h2><span class="dg-no">07</span>优先行动与复测计划</h2>
    ${actions(analysis,model)}<p class="muted">基于已回收正文和来源字段做规则分析。品牌匹配、语气和来源分类需要结合原文复核。竞品表现仅描述这一组采集结果。</p></section>`}</div>`;
}
export function standalone(markup,styles,name){
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'"><title>${escape(name)} · Eco GEO 品牌诊断报告</title><style>${styles}</style></head><body><main><article id="brief">${markup}</article></main></body></html>`;
}
export async function exportBrief(article,p){
  const styles=await Promise.all(['base','diagnosis','evidence','brief'].map(async name=>{
    const res=await fetch(new URL(name+'.css',import.meta.url));
    if(!res.ok)throw Error('下载样式失败，请稍后重试');
    return res.text();
  }));
  const url=URL.createObjectURL(new Blob([standalone(article.innerHTML,styles.join('\n'),p.name)],{type:'text/html;charset=UTF-8'}));
  const a=document.createElement('a');a.href=url;
  a.download=p.name.replace(/[^\p{L}\p{N} -]/gu,'_')+'-Eco-GEO-诊断报告.html';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
