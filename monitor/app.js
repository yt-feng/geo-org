import {authPage,accountPage,bindAccounts} from './accounts.js';
import {mountCreate,estimate} from './create.js';
import {platformName} from './platforms.js';
import {reportPage,bindReports} from './reports.js';
import {classifyLayer} from './metrics.js';
import {routeFor,reportLink} from './report-route.js';
import {recordReader} from './records.js';
import {importKind,importLabels,importSummary,originalConclusion} from './history.js';

const root=document.querySelector('#app'),drawer=document.querySelector('#drawer');
const API='https://monitor-api.eco-geo.org';
const html=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmt=t=>t?new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
const dayAgo=n=>new Date(Date.now()+28800000-n*86400000).toISOString().slice(0,10);
const brand='<a class="brand" href="/"><img src="/logo.svg" alt=""> <span>eco-geo.org<small>Brand monitor</small></span></a>';
const roles={owner:'站点所有者',admin:'组织管理员',editor:'分析师',viewer:'只读成员'};
const labels={overview:'数据总览',mentions:'提及率',brands:'品牌对比',sentiment:'情感分析',citations:'引用分析',brief:'分析报告',plan:'问题与监控',history:'监控历史',usage:'用量统计',accounts:'账号管理',connector:'接口与平台',create:'新建监控'};
const layers={L1:'自然发现',L2:'只提竞品',L3:'点名诊断'};
const freq={once:'单次',daily:'每天',weekly:'每周'};
const statuses={waiting:'待提交',posting:'提交中',uncertain:'待核对',queued:'排队中',dispatching:'分配中',pending:'等待执行',running:'执行中',succeeded:'已完成',failed:'失败',canceled:'已取消'};
const importStatuses={succeeded:importLabels.full,summary:importLabels.summary,missing:importLabels.missing};
const historyRange=p=>p?.imported&&p.importStats?.from&&p.importStats?.to?p.importStats:null;
const rangeLabel=p=>historyRange(p)?p.importStats.from+' 至 '+p.importStats.to:'日期未标注';
const projectLabel=p=>p.name+' · '+p.category+' / '+(p.imported?'历史导入 · '+rangeLabel(p):fmt(p.created));
const inFullRange=p=>historyRange(p)&&state.from===p.importStats.from&&state.to===p.importStats.to;
function resetRange(p){
  const range=historyRange(p);
  state.from=range?.from||dayAgo(29);state.to=range?.to||dayAgo(0);
}
const state={view:'overview',user:null,projects:[],id:'',platform:'',from:dayAgo(29),to:dayAgo(0),layer:'L1',status:'',tasks:[],used:0,ready:false,platforms:[]};
let timer,serial=0,messageTimer,detailRequest=0;
const records=recordReader(api);
let report;
const current=()=>state.projects.find(p=>p.id===state.id);
const allowed=()=>state.user&&state.user.role!=='viewer';
function toast(message){
  const el=document.querySelector('#toast');
  el.hidden=false;el.textContent=message;clearTimeout(messageTimer);
  messageTimer=setTimeout(()=>el.hidden=true,5000);
}
async function api(path,body){
  const headers={};
  if(body!==undefined){headers['Content-Type']='application/json';records.clear();}
  if(state.user&&!path.startsWith('/auth/me'))headers['X-Workspace-Id']=state.user.workspace_id;
  let res;
  try{
    res=await fetch(API+path,{headers,credentials:'include',cache:'no-store',method:body===undefined?'GET':'POST',body:JSON.stringify(body)});
  }catch{throw Error('连接暂不可用，请稍后刷新。')}
  if(res.status===401&&state.user&&!path.startsWith('/auth/')){state.user=null;boot();}
  const value=await res.json().catch(()=>({error:'服务暂时没有返回，请检查任务状态'}));
  if(!res.ok||value.error)throw Error(value.error||'请稍后再试');
  return value;
}
const button=(act,label,cls='')=>`<button class="${cls}" data-action="${act}">${html(label)}</button>`;
const go=(view,label=labels[view],cls='')=>`<button class="${cls}" data-view="${view}">${html(label)}</button>`;
const option=(v,label,selected)=>`<option value="${html(v)}" ${v===selected?'selected':''}>${html(label)}</option>`;
function login(info,token,setupToken) {
  const options={...info,token,setupToken,api,toast,done:boot,user:null};
  root.innerHTML=`<div class="entry"><div class="intro">${brand}<div><div class="tagline">AI SEARCH INTELLIGENCE</div><h1>用户问 AI 时，<br>你的品牌出现了吗？</h1>
    <p>用 10 个问题追踪不同平台的回答，比较品牌被提及的位置，找到 AI 引用的原始文章。</p></div>
    <svg viewBox="0 0 720 240" aria-hidden="true" fill="none" stroke="#75d3b3">${Array.from({length:12},(_,i)=>`<path opacity="${.8-i*.045}" d="M0 ${209+i*5} C 155 250 235 ${48+i*8} 385 ${126+i*9} S 530 ${34+i*16} 745 0"/>`).join('')}</svg>
    <footer>© eco-geo.org　·　品牌认知与生成式搜索</footer></div><div class="entry-form">${authPage(options)}
    <div class="muted"><a href="/">返回官网</a>　　 <a href="/privacy/">隐私说明</a></div></div></div>`;
  bindAccounts(root,options);
}
async function boot(){
  records.clear();report=null;
  clearTimeout(timer);serial++;
  if(drawer.open)drawer.close();
  drawer.replaceChildren();
  const frag=new URLSearchParams(location.hash.slice(1));
  const token=frag.get('invite'),setupToken=frag.get('setup');
  try{
    const info=await api('/auth/me?projects=1');
    if(!info.user||token||setupToken){state.user=null;state.tasks=[];state.projects=[];state.id='';state.view='overview';login(info,token,setupToken);return;}
    if(state.user?.workspace_id!==info.user.workspace_id){state.id='';state.platform='';state.tasks=[];state.layer='L1';}
    state.user=info.user;
    if(state.user.role!=='owner'&&state.view==='connector')state.view='overview';
    const initial=info.initial??await api('/projects');
    const route=routeFor(location.search,initial.projects);
    if(route?.unavailable)toast('当前组织没有此报告的访问权限。');
    if(route?.id)await load('brief',route.id,initial,route);
    else await load(route?.unavailable?'overview':state.view,state.id,initial);
  }catch(e){root.innerHTML=`<div class="empty stack"><h2>工作台暂时无法打开</h2><p>${html(e.message)}</p>${button('boot','重试')}</div>`;}
}
async function load(target=state.view,id=state.id,initial,route){
  const version=++serial;
  const projects=initial??await api('/projects');
  if(version!==serial)return;
  const previous=current();
  Object.assign(state,projects);
  if(!state.projects.some(p=>p.id===id))id=state.projects[0]?.id||'';
  const next=state.projects.find(p=>p.id===id);
  if(state.id!==id){
    state.platform='';state.layer='L1';state.status='';state.tasks=[];
    if(previous?.imported||next?.imported||!previous)resetRange(next);
    if(next?.imported){
      const available=new Set(next.questions.map(q=>classifyLayer(next,q)));
      state.layer=Object.keys(layers).find(key=>available.has(key))||'L1';
    }
  }else if(next?.imported&&inFullRange(previous))resetRange(next);
  state.id=id;
  if(route && route.id===id){
    state.platform=route.platform;
    if(route.from){state.from=route.from;state.to=route.to;}
  }
  await render(target);
}
const icons={
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  mentions:'M3 20V4M3 20h18M6 14l5-5 4 3 6-8',brands:'M4 19v-7h4v7z M10 19V4h4v15z M16 19V9h4v10z',
  sentiment:'M21 11a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 13q4 5 8 0M9 9h.1M15 9h.1',
  citations:'M9 14l6-6M8 9l-3 3a5 5 0 1 0 7 7l3-3M16 15l3-3a5 5 0 1 0-7-7L9 8',
  brief:'M5 3h10l4 4v14H5z M9 10h6M9 14h6M9 18h4',plan:'M4 5h16v12H9l-5 4zM8 9h8M8 13h5',
  history:'M3 12a9 9 0 1 0 2-6L3 8M3 3v5h5M12 7v6l4 2',usage:'M21 13a9 9 0 1 1-10-10v10zM15 3a8 8 0 0 1 6 6h-6z',
  accounts:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 1 1 16 0v2z',connector:'M8 3v6M16 3v6M5 9h14v3a7 6 0 1 1-14 0zM12 18v4'
};
function shell(){
  const {user,view,projects,id,used}=state;
  const nav=key=>`<button data-view="${key}" class="${view===key?'active':''}" ${view===key?'aria-current="page"':''}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[key]}"/></svg>${labels[key]}</button>`;
  const project=current();
  root.innerHTML=`<div class="frame"><aside class="rail">${brand}
    <nav aria-label="工作台"><div class="navset">品牌表现</div>${['overview','mentions','brands','sentiment','citations','brief'].map(nav).join('')}
    <div class="navset">监控管理</div>${['plan','history','usage',...(user.role==='owner'?['connector']:[]),'accounts'].map(nav).join('')}</nav>
    <footer><span>组织本月任务　${used} / ${user.monthly_limit}</span><div class="meter"><i style="width:${Math.min(100,used*100/(user.monthly_limit||1))}%"></i></div>
    <span>${html(user.email)}<br>${roles[user.role]}</span>${button('logout','退出登录')}</footer></aside>
    <div class="stage"><div class="topline row between"><div class="row"><b class="org">${html(user.workspace_name)}</b>${projects.length?`<select id="choose" aria-label="切换项目">${projects.map(p=>option(p.id,projectLabel(p),id)).join('')}</select>`:''}</div>
    ${allowed()&&view!=='create'?go('create','＋ 新建监控','primary'):''}</div>
    <main><div class="toolbar row between"><div><h1>${labels[view]}</h1>${project&&!['accounts','create','connector'].includes(view)?`<p class="muted">${html(project.name)}　·　${project.questions.length} 个问题　·　${project.platforms.length} 个平台　·　${project.imported?'历史导入 · '+html(project.source)+' · '+html(rangeLabel(project)):project.active?'处理中 '+project.active+' 项':project.next_at?'已开启周期监控':'当前无在途任务'}</p>`:''}</div>
    ${project&&!['accounts','create','connector','brief'].includes(view)?`<div class="row">${button('refresh','刷新')}${go('brief','一键生成分析报告','primary')}</div>`:''}</div>
    <div id="content"><p class="loading">正在读取…</p></div></main></div></div>`;
  root.querySelector('.rail nav .active')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  return root.querySelector('#content');
}
function filters(type,p){
  const options=p.imported?importStatuses:statuses;
  const preset=historyRange(p)?(inFullRange(p)?'archive':''):[7,30,90].find(n=>state.from===dayAgo(n-1)&&state.to===dayAgo(0));
  const ranges=historyRange(p)?option('archive','全部历史日期',preset):[7,30,90].map(n=>option(n,'近 '+n+' 天',preset)).join('');
  return `<div class="filters row"><select aria-label="日期范围" data-filter="range">${ranges}<option disabled ${preset?'':'selected'}>自定义</option></select>
    <input aria-label="开始日期" type="date" value="${html(state.from)}" data-filter="from"><span>至</span><input aria-label="结束日期" type="date" value="${html(state.to)}" data-filter="to">
    <select aria-label="分析平台" data-filter="platform">${option('','全部平台',state.platform)}${p.platforms.map(k=>option(k,platformName(k),state.platform)).join('')}</select>
    ${type==='report'?`<select aria-label="问题分层" data-filter="layer">${Object.keys(layers).map(k=>option(k,k+' '+layers[k],state.layer)).join('')}</select>`:''}
    ${type==='history'?`<select aria-label="状态" data-filter="status">${option('','全部状态',state.status)}${Object.keys(options).map(k=>option(k,options[k],state.status)).join('')}</select>`:''}</div>`;
}
async function render(view,initial){
  const version=++serial;
  clearTimeout(timer);
  state.view=view;report=null;
  const p=current(),out=shell();
  if(view==='brief'&&p)history.replaceState(null,'',location.pathname+reportLink(state));
  else if(new URLSearchParams(location.search).has('report'))history.replaceState(null,'',location.pathname);
  const options={user:state.user,api,done:boot,toast};
  try{
    if(view==='accounts'){
      out.innerHTML=await accountPage(options);bindAccounts(out,options);return;
    }
    if(view==='create'||view==='connector'||(view==='plan'&&!p?.imported)){
      const data=await api('/platforms');
      if(version!==serial)return;
      Object.assign(state,data);
      if(view==='connector'){const {mountConnector}=await import('./connector.js');if(version===serial)mountConnector(out,{api,...data,toast});return;}
      if(view==='create')return mountCreate(out,{...data,initial,cancel:()=>render(p?'plan':'overview'),save});
    }
    if(!p){
      out.innerHTML=`<section class="card stack empty"><h2>开始第一个品牌监控</h2><p>${allowed()?'填写品牌和竞品，选定 10 个问题，再选择要比较的 AI 平台。你可以先保存草案，确认费用后再启动。':'组织还没有监控项目。请联系管理员或分析师创建。'}</p>${allowed()?go('create','创建监控项目','primary'):''}</section>`;return;
    }
    if(view==='plan'){out.innerHTML=plan(p);return;}
    if(view==='usage'&&p.imported){
      out.innerHTML=`<section class="card stack"><h2>历史导入不计用量</h2>
        <p>本项目只保存历史记录，不占用本月任务额度，也不产生预占或扣点。</p>
        <div class="row">${go('history','查看导入记录')}${go('brief','查看分析报告')}</div></section>`;return;
    }
    const scope={id:p.id,user:state.user.id,workspace:state.user.workspace_id,from:state.from,to:state.to,archive:p.imported};
    const indicator=out.querySelector('.loading');
    const progress=n=>{
      if(!indicator||version!==serial)return;
      indicator.textContent=n?'已读取 '+n+' 条记录…':p.importStats?
        '历史项目共 '+p.importStats.full+' 条原文，'+p.importStats.missing+' 个缺口。正在读取所选范围…':'正在读取监控记录…';
    };
    progress(0);
    const [rows,mod]=await Promise.all([records.read(scope,progress),view==='brief'?import('./brief.js'):null]);
    if(version!==serial)return;
    state.tasks=rows;
    const selected=rows.filter(t=>!state.platform||t.platform===state.platform);
    const normal=selected.filter(t=>t.kind!=='sample');
    const tasks=['usage','history'].includes(view)||!normal.length?selected:normal;
    const preview=!normal.length&&selected.length>0;
    const sampleNote=preview?'<p class="notice" style="margin-bottom:16px">当前范围只有单题试跑，仅供核对采集结果。正式监控开始后，试跑将从分析中排除。</p>':'';
    if(view==='brief'){
      const input={project:p,tasks,from:state.from,to:state.to,platform:state.platform};
      const book=mod.reportBook(input);
      out.innerHTML=filters('brief',p)+`<div class="row no-print" style="margin-bottom:18px">${button('pdf','下载 PDF','primary')}${button('export','下载离线 HTML')}${button('csv','导出逐题 CSV')}${button('print','打印')}</div><article id="brief">${mod.brief(input,book)}</article>`;
      mod.bindLibrary(out.querySelector('#brief'));
      report={mod,book};
    }else if(view==='history'){
      out.innerHTML=filters(view,p)+historyList(tasks.filter(t=>!state.status||state.status===t.status));
      if(!p.imported&&(p.active||rows.some(t=>t.kind!=='import'&&t.due>0)))timer=setTimeout(()=>{if(!drawer.open&&!document.hidden){records.clear();load().catch(e=>toast(e.message));}else renderWhenReady(version);},30000);
    }else if(view==='usage')out.innerHTML=filters(view,p)+usage(tasks.filter(t=>t.kind!=='import'));
    else{
      const scoped=tasks.filter(t=>classifyLayer(p,t.query)===state.layer);
      const config={view,project:p,tasks:scoped.filter(t=>t.kind!=='import'||importKind(t)==='full'),layer:state.layer};
      const imported=p.imported||scoped.some(t=>t.kind==='import');
      const history=imported?`<div class="stack" style="margin-bottom:18px">${importSummary(p,scoped)}
        <div class="row">${go('history','查看历史原文与摘要')}${!config.tasks.length&&scoped.length?'<span class="muted">本层没有完整原文，暂不生成正文分析。</span>':''}</div></div>`:'';
      out.innerHTML=filters('report',p)+sampleNote+history+(!imported&&!p.revision?`<div class="notice" style="margin-bottom:16px">项目已保存。请到问题与监控页启动采集。 ${go('plan','查看计划','small-action')}</div>`:'')+
        (imported&&!config.tasks.length?'':reportPage(config));
      bindReports(out,config);
    }
  }catch(e){out.innerHTML=`<div class="card stack empty"><p>${html(e.message)}</p>${button('refresh','重新读取')}</div>`;}
}
function renderWhenReady(version){
  if(version!==serial)return;
  timer=setTimeout(()=>{if(drawer.open||document.hidden)renderWhenReady(version);else {records.clear();load().catch(e=>toast(e.message));}},10000);
}
async function save(data,start){
  const {id,revision}=await api('/projects',data);
  if(start){
    try{await api('/projects/'+id+'/run',{price:data.price,revision});}
    catch(e){toast('已保存项目，请核对监控历史。'+e.message);return load('plan',id);}
  }
  state.from=dayAgo(29);state.to=dayAgo(0);
  await load(start?'history':'plan',id);
}

function unit(p,k){const entry=state.platforms.find(it=>it.platform===k);return entry?.platform_status==='maintenance'?0:entry?.['p'+p.priority+'_credits']||0;}
function importedPlan(p){
  const stats=p.importStats;
  return `<div class="stack"><section class="card stack">
    <div class="row between"><h2>${html(p.name)} · 历史导入</h2>${allowed()?button('copy','复制为新项目'):''}</div>
    <p>原始来源　${html(p.source)}　·　${html(rangeLabel(p))}</p>
    ${stats?`<div class="stats">${[['导入记录',stats.total],['有原文',stats.full],['仅摘要',stats.summary],['无原文或摘要',stats.missing]].map(([label,n])=>`<div class="card"><small>${label}</small><strong>${html(n)}</strong></div>`).join('')}</div>`:''}
    <p class="muted">本项目只供查阅，不发起采集，也不计用量。仅有原文的记录用于站内分析。</p>
    <div class="row">${p.platforms.map(k=>`<span class="pill">${html(platformName(k))}</span>`).join('')}</div>
    <div class="row">${go('history','查看历史记录')}${go('brief','查看分析报告','primary')}</div></section>
    <section class="card stack"><h2>${p.questions.length} 个历史问题</h2>
      <div class="table-wrap"><table><thead><tr><th>序号</th><th>问题层级</th><th>问法</th></tr></thead><tbody>${p.questions.map((q,i)=>{
        const l=classifyLayer(p,q);return `<tr><td>${i+1}</td><td><span class="pill">${l} · ${layers[l]}</span></td><td>${html(q)}</td></tr>`;
      }).join('')}</tbody></table></div></section></div>`;
}
function plan(p){
  if(p.imported)return importedPlan(p);
  const price=estimate(p.platforms,state.platforms,p.priority);
  const mutable=allowed()&&!p.active&&state.ready;
  return `<div class="stack">${p.notice?`<p class="notice">${html(p.notice)}</p>`:''}
    <section class="card stack"><div class="row between"><h2>${html(p.name)} · ${html(p.category)}</h2>
      ${allowed()?button('copy','复制并调整问题'):''}</div>
    <p>${[p.audience,p.region,p.official,p.competitors.length?'竞品：'+p.competitors.join('、'):''].filter(Boolean).map(html).join('　·　')}</p>
    ${p.facts?`<details><summary>品牌事实与卖点</summary><pre>${html(p.facts)}</pre></details>`:''}
    <div class="row">${p.platforms.map(k=>`<span class="pill">${html(platformName(k))} · ${unit(p,k)||'—'} 点 / 题</span>`).join('')}<span class="muted">P${p.priority}　${p.thinking?'深度思考':'常规回答'} ${html(p.country)}</span></div>
    <div class="row between"><div><b>${freq[p.frequency]} · 每轮 ${10*p.platforms.length} 个任务 · 预计 ${price||'—'} 点</b><p class="muted">${p.next_at?'下一轮 '+fmt(p.next_at)+' 北京时间':'未安排下一轮'}。成功才结算。</p></div>
    <div class="row">${p.next_at&&allowed()?button('pause','暂停后续轮次'):''}${mutable&&price&&!p.next_at?button('run','启动整轮监控','primary'):go('history','查看监控历史')}</div></div>
    ${!state.ready?'<p class="notice">当前无法获取平台实时报价，暂不能启动。</p>':''}</section>
    <section class="card stack"><div class="row between"><h2>10 个监控问题</h2>
    ${mutable?`<label class="muted">单题试跑平台　<select id="testPlatform">${p.platforms.map(k=>option(k,platformName(k)+' · '+(unit(p,k)||'—')+' 点',p.platforms[0])).join('')}</select></label>`:''}</div>
    <p class="muted">单题试跑会单独记入历史和用量，不会开启周期。调整题组将生成新项目，历史数据保留。</p>
    <div class="table-wrap"><table><thead><tr><th>序号</th><th>问题层级</th><th>问法</th><th></th></tr></thead><tbody>${p.questions.map((q,i)=>{
      const l=classifyLayer(p,q);return `<tr><td>${i+1}</td><td><span class="pill">${l} · ${layers[l]}</span></td><td style="min-width:160px">${html(q)}</td><td>${mutable?`<button class="small-action" style="white-space:nowrap" data-sample="${i}">试跑 1 题</button>`:''}</td></tr>`;}).join('')}</tbody></table></div></section></div>`;
}
const stage=t=>`<span class="pill ${['failed','uncertain','missing'].includes(t.status)?'warn':''}">${html(t.kind==='import'?importLabels[importKind(t)]:statuses[t.status]||t.status)}</span>`;
const charge=t=>t.kind==='import'?'不计用量':t.status==='succeeded'?t.credits+' 点':t.due&&t.credits?'预占 '+t.credits:'—';
function historyList(rows){
  const imported=current()?.imported;
  const actions=t=>{
    if(!imported&&t.kind!=='import'&&allowed()){
      if(['queued','dispatching','pending','waiting'].includes(t.status))return `<button data-cancel="${html(t.id)}" class="small-action">取消</button>`;
      if(t.status==='failed'&&t.code==='crawl_failed'&&t.submitted*1000>Date.now()-604800000)return `<button class="small-action" data-retry="${html(t.id)}">重试</button>`;
    }
    return `<button data-detail="${html(t.id)}" class="small-action">查看</button>`;
  };
  return `<section class="card stack"><div class="row between"><h2>${imported?'历史导入记录':'任务明细'} · ${rows.length}</h2>${rows.length?button('csv','下载当前明细'):''}</div>
  <p class="muted">${imported?'日期沿用原始记录。点击问题查看原始提及结论、回答原文、摘要和来源。无原文的记录不参与站内正文分析。':'每道题在一个平台上产生一个任务。日期采用北京时间，有在途任务时页面每 30 秒更新。'}</p>
  ${rows.length?`<div class="table-wrap"><table><thead><tr><th>${imported?'原记录日期':'监控时间'}</th><th>平台</th><th>${imported?'问题 / 原始结论':'问题 / 原文'}</th><th>${imported?'内容':'状态'}</th><th>${imported?'用量':'点数'}</th><th>操作</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${t.kind==='import'?html(t.day):fmt(t.created)}<br><small>${({sample:'单题试跑',manual:'手动',schedule:'定时',import:'历史导入'})[t.kind]||''}</small></td><td>${html(platformName(t.platform))}</td>
  <td><button data-detail="${html(t.id)}" class="q-link">${html(t.query)}</button><small>${html(t.kind==='import'?originalConclusion(t):t.note||(t.status==='succeeded'&&!t.answer?.trim()?'缺少正文':''))}</small></td>
  <td>${stage(t)}</td><td>${charge(t)}</td><td>${actions(t)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty stack">尚无匹配的${imported?'历史记录':'任务'} ${go('plan',imported?'查看历史题组':'查看问题与监控')}</div>`}</section>`;
}
function usage(rows){
  const summary=items=>{
    const finished=items.filter(t=>!t.due),ok=items.filter(t=>t.status==='succeeded');
    const elapsed=finished.filter(t=>t.finished&&t.finished>=t.created);
    return [items.length,ok.length,finished.length?(ok.length/finished.length*100).toFixed(1)+'%':'—',
      ok.reduce((n,t)=>n+t.credits,0),items.reduce((n,t)=>n+(t.due?t.credits:0),0),elapsed.length?Math.round(elapsed.reduce((n,t)=>n+t.finished-t.created,0)/elapsed.length)+' 秒':'—'];
  };
  const keys=['任务量','成功数','终态成功率','已扣点数','预占点数','平均耗时'];
  function group(title,by){
    const map=new Map();
    for(const t of rows){const key=by(t);if(!map.has(key))map.set(key,[]);map.get(key).push(t);}
    return `<section class="card stack"><h3>${title}</h3><div class="table-wrap"><table><thead><tr>${[title,...keys].map(s=>'<th>'+s+'</th>').join('')}</tr></thead><tbody>${[...map].map(([k,r])=>`<tr>${[k,...summary(r)].map(v=>'<td>'+html(v)+'</td>').join('')}</tr>`).join('')}</tbody></table></div></section>`;
  }
  return `<div class="stack"><div class="stats">${summary(rows).map((v,i)=>`<div class="card"><small>${keys[i]}</small><strong>${v}</strong></div>`).join('')}</div>
    <p class="muted">仅统计当前项目。成功率以已结束任务为分母，耗时包含排队。当前组织本月已分配 ${state.used} / ${state.user.monthly_limit} 个任务，含失败与取消。</p>
    ${group('每日用量',t=>t.day)}${group('平台',t=>platformName(t.platform))}${group('提交来源',t=>({manual:'手动监控',schedule:'周期监控',sample:'试跑'})[t.kind])}</div>`;
}
function link(url,name){
  try{const u=new URL(url);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)
    return `<a href="${html(u.href)}" target="_blank" rel="noreferrer noopener">${html(name||u.host)} ↗</a>`;}catch{}
  return html(name);
}
function download(text,name,type){
  const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function detail(id){
  const version=serial, request=++detailRequest;
  const {task:t,raw:r}=await api('/tasks/'+id);
  if(version!==serial||request!==detailRequest||!state.user)return;
  const raw=r?.raw_result||{},refs=raw.references||t.refs||[];
  const imported=t.kind==='import';
  const answer=r?.answer||raw.rawContent||t.answer||'';
  const record=imported?`<small>历史导入 · ${html(r?.source||current()?.source)}${t.sourceId!=null?'　·　原记录号 '+html(t.sourceId):''}</small>
    <h3>原始结论</h3><p>${originalConclusion(t)}</p>
    ${t.summary?`<h3>原摘要</h3><pre>${html(t.summary)}</pre>`:''}
    ${importKind({...t,answer})==='full'?`<h3>回答原文</h3><pre>${html(answer)}</pre>`:'<p class="notice">原记录未附回答原文，不参与站内正文分析。</p>'}`:
    `<small>${html(t.remote||'尚无上游编号')}　${html(t.note)}</small><pre>${html(answer||'暂无回答正文')}</pre>`;
  drawer.innerHTML=`<div class="stack"><div class="head row between"><b>${html(platformName(t.platform))} · ${html(t.day)}</b><button id="closeDrawer">关闭</button></div>
   <h2>${html(t.query)}</h2><div class="row">${stage({...t,answer})} ${charge(t)}　${link(r?.share_link||raw.shareLink,'')||''} ${r?'<button id="raw">下载原始 JSON</button>':''}</div>
   ${record}<h3>来源记录 · ${refs.length}</h3>
   ${refs.map((f,i)=>`<div><span class="pill">${f.cited===true?'已引用':f.cited===false?'仅搜索':'未标注'}</span> ${i+1}. ${link(f.url,f.title||f.domain||f.source)}<p class="muted">${html(f.snippet)}</p></div>`).join('')}
   ${[['检索与思考过程',raw.agentSteps],['图片、视频与商品卡',raw.mediaCards]].map(([name,list])=>list?.length?`<details><summary>${name} · ${list.length}</summary><pre>${html(JSON.stringify(list,null,2))}</pre></details>`:'').join('')}</div>`;
  drawer.querySelector('#closeDrawer').onclick=()=>drawer.close();
  if(r)drawer.querySelector('#raw').onclick=()=>download(JSON.stringify(r,null,2),'eco-geo-'+id+'.json','application/json');
  drawer.showModal();drawer.scrollTop=0;
}
function csv(p){
  const fields=['日期','平台','层级','问题','任务状态','已扣点数','回答','来源记录','任务号','备注'];
  const history=p.imported||state.tasks.some(t=>t.kind==='import');
  if(history)fields.push('导入来源','原始摘要','原始提及标记','原始排名');
  const normal=state.tasks.some(t=>t.kind!=='sample'&&(!state.platform||state.platform===t.platform));
  const data=state.tasks.filter(t=>(state.view!=='brief'||!normal||t.kind!=='sample')&&(!state.platform||t.platform===state.platform)&&(state.view!=='history'||!state.status||t.status===state.status)).map(t=>{
    const imported=t.kind==='import';
    const row=[t.day,platformName(t.platform),classifyLayer(p,t.query),t.query,imported?importLabels[importKind(t)]:statuses[t.status],
      imported?'':t.status==='succeeded'?t.credits:0,imported&&importKind(t)!=='full'?'':t.answer,JSON.stringify(t.refs),t.remote,t.note];
    if(history)row.push(...(imported?[p.source,t.summary,t.mentioned===true?'已提及':t.mentioned===false?'未提及':'未标注',t.rank??'']:['','','','']));
    return row;
  });
  const cell=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,'\'$&').replaceAll('"','""')+'"';
  download('\ufeff'+[fields,...data].map(r=>r.map(cell).join(',')).join('\r\n'),'eco-geo.org-'+state.to+'.csv','text/csv;charset=utf-8');
}
async function handle(target){
  const d=target.dataset,p=current();
  if(d.view)return render(d.view);
  if(d.detail)return detail(d.detail);
  if('print' in d||d.action==='print')return window.print();
  if(d.action==='export'&&report)return report.mod.exportBrief(document.querySelector('#brief'),p);
  if(d.action==='pdf'&&report){
    const active=report;
    target.textContent='正在生成 PDF…';
    try{
      const {downloadPdf}=await import('./pdf.js');
      await downloadPdf(active.book,()=>report===active);
    }finally{target.textContent='下载 PDF';}
    return;
  }
  if(d.action==='boot')return boot();
  if(d.action==='logout'){
    history.replaceState(null,'',location.pathname);
    records.clear();report=null;serial++;clearTimeout(timer);
    await api('/auth/logout',{});state.user=null;state.tasks=[];state.projects=[];state.id='';state.view='overview';
    drawer.replaceChildren();return boot();
  }
  if(d.action==='csv')return csv(p);
  if(d.action==='refresh'){
    records.clear();
    if(p&&!p.imported&&allowed()&&(p.active||state.tasks.some(t=>t.kind!=='import'&&t.project===p.id&&t.due)))await api('/projects/'+p.id+'/sync',{});
    return load();
  }
  if(d.action==='copy')return render('create',p);
  if(p?.imported&&(d.action==='pause'||d.action==='run'||d.sample!==undefined||d.cancel||d.retry))return toast('历史导入项目只供查阅。');
  if(d.action==='pause'&&confirm('确认暂停后续周期？已提交的任务会继续执行。')){
    await api('/projects/'+p.id+'/pause',{revision:p.revision});return load();
  }
  if(d.cancel||d.retry){
    const t=state.tasks.find(t=>t.id===(d.cancel||d.retry));
    if(!t||t.kind==='import')return toast('无法操作这条记录。');
    if(!confirm(d.cancel?'向平台申请取消这一个任务？':'重试这一个任务？成功需 '+t.unit+' 点。'))return;
    await api('/tasks/'+t.id+'/'+(d.cancel?'cancel':'retry'),{price:t.unit});
    return load();
  }
  if(d.action==='run'||d.sample!==undefined){
    const sample=d.sample!==undefined;
    const platform=sample?document.querySelector('#testPlatform').value:'';
    const price=sample?unit(p,platform):estimate(p.platforms,state.platforms,p.priority);
    const index=Number(d.sample);
    if(!price)throw Error('没有实时价格，请刷新后再试');
    const desc=sample?`仅试跑 ${platformName(platform)} 的 1 题「${p.questions[index]}」，预计 ${price} 点，不新增定时任务。`:
      `立即提交 ${p.platforms.length*10} 个任务。${freq[p.frequency]}执行，每轮预计 ${price} 点。`;
    if(!confirm(desc+'\n确认在 eco-geo.org 启动采集？'))return;
    await api('/projects/'+p.id+'/run',{revision:p.revision,price,...(sample?{sample,platform,index}:{})});
    Object.assign(state,{platform:'',status:'',from:dayAgo(29),to:dayAgo(0)});
    return load('history');
  }
}
root.addEventListener('click',async e=>{
  const t=e.target.closest('button[data-view],button[data-detail],button[data-action],button[data-retry],button[data-cancel],button[data-sample],button[data-print]');
  if(!t||t.disabled)return;
  t.disabled=true;
  try{await handle(t);}catch(error){toast(error.message);}finally{t.disabled=false;}
});
root.addEventListener('change',e=>{
  const el=e.target,filter=el.dataset.filter;
  if(el.id==='choose')return load('overview',el.value).catch(e=>toast(e.message));
  if(!filter)return;
  const prev={...state};
  if(filter==='range'&&el.value==='archive')resetRange(current());
  else if(filter==='range'){state.from=dayAgo(+el.value-1);state.to=dayAgo(0);}
  else state[filter]=el.value;
  if(!state.from||!state.to||state.from>state.to){Object.assign(state,prev);toast('请检查起止日期');}
  render(state.view);
});
window.addEventListener('pageshow',event=>{if(event.persisted)boot();});
window.addEventListener('hashchange',()=>{if(/^#(invite|setup)=/.test(location.hash))boot();});
boot();
