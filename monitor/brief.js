import {diagnosis} from './diagnosis.js';
import {evidence} from './evidence.js';
import {reportBook} from './book.js';
import {libraryMarkup,bindLibrary} from './library.js';
import {importSummary} from './history.js';
export {importKind,importLabels,importSummary,originalConclusion} from './history.js';
export {bindLibrary,reportBook};

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const entry=cell=>cell?.open?`<button type="button" data-open="${esc(cell.open)}">${esc(cell.label)}</button>`:esc(cell);
const filename=s=>s.replace(/[^\p{L}\p{N}.-]+/gu,'_').slice(0,70);

function grid(b,book){
  const cells=b.rows.map((row,i)=>'<tr'+(row[0]===book.name?' class="bk-own"':'')+'>'+row.map((value,j)=>{
    const tag=j?'td':'th',v=entry(value);
    if(b.style==='matrix'&&j&&j<row.length-1){
      const yes=parseInt(value,10)>0;
      return '<td><span class="bk-ratio '+(yes?'bk-hit':value==='—'?'bk-miss':'')+'">'+v+'</span></td>';
    }
    if((['brands','bars'].includes(b.style)&&j===(b.style==='bars'?1:2))||(b.style==='trend'&&j===4)){
      const width=Math.max(0,Math.min(100,parseFloat(value)||0));
      return `<td><span class="bk-meter"><i style="width:${width}%"></i><b>${v}</b></span></td>`;
    }
    return '<'+tag+(j?'':' scope="row"')+'>'+v+'</'+tag+'>';
  }).join('')+'</tr>').join('');
  return `<div class="bk-scroll" tabindex="0"><table class="bk-${b.style||'simple'}">${b.widths.length?'<colgroup>'+b.widths.map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup>':''}
    <thead><tr>${b.heads.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')}</tr></thead><tbody>${cells}</tbody></table></div>`;
}
function dots({story:s}){
  if(!s.rows.length)return '<p class="bk-note">暂无记录。</p>';
  const platform=new Map(s.platforms.map((k,i)=>[k,i]));
  return '<div class="bk-dots">'+s.byQuestion.map(q=>{
    const sorted=[...q.rows].sort((a,b)=>a.day.localeCompare(b.day)||platform.get(a.platform)-platform.get(b.platform));
    const key='Q'+pad(q.index);
    const marks=sorted.length>140
      ?`<span class="bk-band"><i style="width:${100*q.yes/q.n}%"></i><i style="width:${100*(q.known-q.yes)/q.n}%"></i></span>`
      :sorted.map(r=>`<i class="${r.mentioned==null?'missing':r.mentioned?'yes':'no'}"></i>`).join('');
    return `<button data-open="${key}" title="${esc(q.query)}"><b>${key}</b><span class="bk-points">${marks}</span><span>${q.yes}/${q.known}</span></button>`;
  }).join('')+'</div>';
}
function render(block,book){
  const b=block;
  switch(b.kind){
    case 'title':return '<h3>'+esc(b.text)+'</h3>';
    case 'kpis':return '<div class="bk-values">'+b.items.map(([v,l,n])=>'<div><strong>'+esc(v)+'</strong><b>'+esc(l)+'</b><small>'+esc(n)+'</small></div>').join('')+'</div>';
    case 'links':return '<div class="bk-actions">'+b.links.map(entry).join('')+'</div>';
    case 'box':return '<aside><b>'+esc(b.label)+'</b><p>'+esc(b.text)+'</p></aside>';
    case 'table':return grid(b,book);
    case 'note':return '<p class="bk-note">'+esc(b.text)+'</p>';
    case 'dots':return dots(book);
    default:throw Error('无法显示报告章节');
  }
}
export function brief(input,book=reportBook(input)){
  const {project,story:s,analysis}=book;
  const extra=s.total.full?`<details class="bk-more"><summary>深入分析 · 分层竞品、推荐理由、用户旅程与信源核查</summary>
    ${diagnosis(analysis,book.diagnosis)}${evidence(analysis,book.evidence)}</details>`:'';
  return `<div class="bk-book"><nav aria-label="报告目录">${book.pages.map(p=>`<a href="#report-${p.index}">${pad(p.index)}　${p.label}</a>`).join('')}</nav>
   ${book.pages.map(p=>`<section class="bk-section" id="report-${p.index}">
   <header><b>eco-geo.org</b><span>${esc(book.name)}　/　AI 搜索可见度</span><strong>${pad(p.index)}　${p.label}</strong></header>
   ${p.index===1?`<div class="bk-meta">${esc(book.meta)}</div><h1>${esc(book.name)} · 品牌诊断报告</h1>`:''}
   <h2>${esc(p.heading)}</h2><p class="bk-lead">${esc(p.lead)}</p>
   ${p.blocks.map(b=>render(b,book)).join('')}
   <footer><span>${esc(book.name)}　·　${esc(book.from)} — ${esc(book.to)}</span><span>eco-geo.org　/　${p.label}</span></footer>
   </section>`).join('')}
   ${s.imported?'<details class="bk-more"><summary>查看历史原始标记与位次</summary>'+importSummary(project,s.rows)+'</details>':''}
   ${extra}</div>${libraryMarkup({project,rows:s.rows,questions:s.questions,platforms:s.platforms})}`;
}
// Embed only the fixed viewer code. All untrusted data stays in inert escaped HTML.
export async function standalone(markup,styles,name){
  const script='('+bindLibrary.toString()+')(document.getElementById("brief"));';
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(script));
  const digest=btoa(String.fromCharCode(...new Uint8Array(hash)));
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'sha256-${digest}';base-uri 'none';form-action 'none'"><title>${esc(name)} · eco-geo.org 品牌诊断报告</title><style>${styles}</style></head><body><main><article id="brief">${markup}</article></main><script>${script}</script></body></html>`;
}
export async function exportBrief(article,p){
  const styles=await Promise.all(['base','diagnosis','evidence','brief','library'].map(async name=>{
    const res=await fetch(new URL('/monitor/'+name+'.css',import.meta.url));
    if(!res.ok)throw Error('下载样式失败，请稍后重试');
    return res.text();
  }));
  const html=await standalone(article.innerHTML,styles.join('\n'),p.name);
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=UTF-8'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=filename(p.name)+'-eco-geo.org-诊断报告.html';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
