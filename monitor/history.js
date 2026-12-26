import {platformName} from './platforms.js';
import {classifyLayer} from './metrics.js';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
