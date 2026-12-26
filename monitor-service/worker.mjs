import {handleAuth,requireUser} from './auth.mjs';
import {importHistory,attachHistoryStats,historyPage,historyDetail} from './import.mjs';
import {MaxAEOError} from './maxaeo.mjs';
import {now,check,client,configRow,validate,platforms,used,getProject,launch,drain,tick,payload,action,refreshResults} from './engine.mjs';

const origins=['https://eco-geo.org','https://www.eco-geo.org'];
async function parse(request,limit=65536){
  check(/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''),'请使用 JSON 提交',415);
  const reader=request.body?.getReader();
  if(!reader)return {};
  let length=0,s='';
  const decoder=new TextDecoder();
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    length+=value.length;
    check(length<=limit,'请求过长',413);
    s+=decoder.decode(value,{stream:true});
  }
  const body=JSON.parse(s+decoder.decode());
  check(body&&typeof body==='object'&&!Array.isArray(body),'提交格式错误');
  return body;
}
async function route(request,env,ctx) {
  const url=new URL(request.url), path=url.pathname, post=request.method==='POST';
  const db=env.DB;
  if(path==='/health'&&!post){
    const configured=Boolean(env.MONITOR_AUTH_SECRET&&env.DB);
    return Response.json({service:'eco-geo-monitor',ok:configured},{status:configured?200:503});
  }
  const auth=await handleAuth(request,env,path);
  if(auth)return auth;
  if(path==='/projects/import'&&post){
    const owner=await requireUser(request,env,'owner');
    return Response.json(await importHistory(db,owner,await parse(request,1024*1024)));
  }
  const user=await requireUser(request,env,path.startsWith('/brand/')?'owner':post?'editor':'viewer');
  const ws=user.workspace_id,b=post?await parse(request):{};
  if(path==='/platforms'&&!post)return Response.json({...await platforms(env),brandReady:user.role==='owner'&&!!env.MAXAEO_BRAND_TOKEN});
  if(path.startsWith('/brand/')&&post)return Response.json(await client(env).brand(path.slice(7),b));
  if(path==='/projects'){
    if(!post){
      const {results}=await db.prepare(`SELECT p.*,(SELECT count(*) FROM tasks WHERE project=p.id AND due>0) AS active
        FROM projects p WHERE workspace=? ORDER BY created DESC`).bind(ws).all();
      const projects=results.map(p=>({...configRow(p),active:p.active}));
      await attachHistoryStats(db,ws,projects);
      return Response.json({projects,used:await used(db,ws)});
    }
    const c=validate(b), id=crypto.randomUUID();
    await db.prepare('INSERT INTO projects(id,workspace,config,created) VALUES(?,?,?,?)').bind(id,ws,JSON.stringify(c),now()).run();
    return Response.json({id,revision:0});
  }
  const match=path.match(/^\/projects\/([a-z0-9-]+)\/(run|pause|tasks|sync)$/);
  if(match){
    const p=await getProject(db,ws,match[1]);
    check(!post||!p.imported,'历史导入项目仅供查阅',409);
    if(match[2]==='sync'&&post)return Response.json({checked:await refreshResults(env,p.id)});
    if(match[2]==='run'&&post){
      const result=await launch(env,user,p,b);
      ctx.waitUntil(drain(env,result.run));
      return Response.json(result,{status:202});
    }
    if(match[2]==='pause'&&post){
      const result=await db.prepare("UPDATE projects SET next_at=NULL,scheduler=NULL,revision=revision+1,notice='已暂停后续轮次' WHERE id=? AND revision=?")
        .bind(p.id,b.revision??-1).run();
      check(result.meta.changes,'请刷新项目后再试',409);
      return Response.json({ok:true});
    }
    if(match[2]==='tasks'&&!post){
      const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER);
      const from=url.searchParams.get('from')||'0000-01-01',to=url.searchParams.get('to')||'9999-12-31';
      check(Number.isSafeInteger(before)&&[from,to].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)),'日期或页码无效');
      if(p.imported)return Response.json(await historyPage(db,p.id,before,from,to));
      const {results}=await db.prepare(`SELECT t.*,r.kind FROM tasks t JOIN runs r ON r.id=t.run
        WHERE t.project=? AND t.seq<? AND t.day BETWEEN ? AND ? ORDER BY t.seq DESC LIMIT 20`)
        .bind(p.id,before,from,to).all();
      return Response.json({tasks:results.map(t=>({...t,refs:JSON.parse(t.refs||'[]')})),before:results.length===20?results.at(-1).seq:null});
    }
  }
  const detail=path.match(/^\/tasks\/([a-z0-9]+)(?:\/(retry|cancel))?$/);
  if(detail){
    if(detail[1].startsWith('i')){
      check(!post,'历史导入记录不可取消或重试',409);
      if(!detail[2])return Response.json(await historyDetail(db,ws,detail[1]));
    }
    const t=await db.prepare('SELECT t.* FROM tasks t JOIN projects p ON t.project=p.id WHERE t.id=? AND p.workspace=?').bind(detail[1],ws).first();
    check(t,'找不到该任务',404);
    if(!post&&!detail[2])return Response.json({task:{...t,refs:JSON.parse(t.refs||'[]')},raw:t.due===0?await payload(db,t.id):null});
    if(post&&detail[2]){
      if(detail[2]==='retry')check(b.price===t.unit&&user.monthly_limit>0,'请确认重试点数和组织额度');
      await action(env,t,detail[2]);return Response.json({ok:true});
    }
  }
  return Response.json({error:'未找到请求的资源'},{status:404});
}
export default {
  async fetch(request,env,ctx){
    const origin=request.headers.get('Origin'),method=request.method;
    const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Origin',
      'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Methods':'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type, X-Workspace-Id'};
    if((origin&&!origins.includes(origin))||(!origin&&method!=='GET'))return Response.json({error:'请求来源不符'},{status:403,headers});
    if(origin)headers['Access-Control-Allow-Origin']=origin;
    if(method==='OPTIONS')return new Response(null,{status:204,headers});
    if(!['POST','GET'].includes(method))return new Response(null,{status:405,headers});
    try{
      const response=await route(request,env,ctx);
      for(const [key,value] of Object.entries(headers))response.headers.set(key,value);
      return response;
    }catch(e){
      const upstream=e instanceof MaxAEOError;
      const status=upstream?502:e instanceof SyntaxError?400:(e.status||500);
      const msg=upstream?'MaxAEO '+e.ret+' · '+e.message:e.status?e.message:status===400?'请求内容无效':'暂时无法处理，请稍后刷新';
      return Response.json({error:msg},{status,headers});
    }
  },
  async scheduled(event,env){await tick(env)}
};
