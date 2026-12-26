import {createMaxAEO, MaxAEOError} from './maxaeo.mjs';
import {catalog} from '../monitor/platforms.js';
export const now = () => Math.floor(Date.now()/1000);
export const day = (t=now()) => new Date((t+28800)*1000).toISOString().slice(0,10);
export function check(ok,message,status=400) {
  if(!ok) throw Object.assign(new Error(message),{status});
}
const state = new Set(['queued','dispatching','pending','running','succeeded','failed','canceled']);
const active = "status NOT IN ('succeeded','failed','canceled')";
export const client = env=>createMaxAEO({apiKey:env.MAXAEO_API_KEY,brandToken:env.MAXAEO_BRAND_TOKEN,
  timeoutMs:16000,fetchImpl:env.fetchImpl||fetch});
export const configRow = p=>({...JSON.parse(p.config),id:p.id,revision:p.revision,next_at:p.next_at,
  notice:p.notice,created:p.created,ceiling:p.ceiling});
function text(s,n,optional=false){
  check(typeof s==='string'&&[...s].length<=n&&(optional||/[^\s\p{Cf}\p{Cc}]/u.test(s)),'请检查项目字段与字数');
  return s.trim();
}
function list(a,max,len=80){
  check(Array.isArray(a)&&a.length<=max,'请检查数量');
  const v=a.map(s=>text(s,len));
  check(new Set(v.map(s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,''))).size===a.length,'请去掉重复项');
  return v;
}
export function validate(b) {
  const x={name:text(b.name,80),category:text(b.category,80),aliases:list(b.aliases||[],20),
    competitors:list(b.competitors||[],20),questions:list(b.questions,10,300),platforms:list(b.platforms,40,50),
    priority:b.priority,thinking:b.thinking,country:text(b.country||'',2,true).toUpperCase(),frequency:b.frequency};
  for(const key of ['facts','audience','region','official']) x[key]=text(b[key]||'',key==='facts'?1500:150,true);
  check(x.questions.length===10,'每个监控项目须选择 10 个不同的问题');
  check(x.platforms.length&&x.platforms.every(s=>/^[a-z0-9_-]+$/.test(s)),'请选择平台');
  check([1,2].includes(x.priority)&&typeof x.thinking==='boolean'&&(!x.country||/^[A-Z]{2}$/.test(x.country)),'平台设置无效');
  check(['once','daily','weekly'].includes(x.frequency),'请选择监控周期');
  list([x.name,...x.aliases,...x.competitors],41);
  return x;
}
export async function platforms(env,strict=false){
  if(env.MAXAEO_API_KEY) try{
    const {items}=await client(env).platforms();
    check(Array.isArray(items)&&items.length,'未返回平台清单',503);
    return {ready:true,platforms:items};
  } catch(e){if(strict)throw e;}
  check(!strict,'平台连接尚未就绪',503);
  return {ready:false,platforms:catalog};
}
export async function used(db,ws){
  return (await db.prepare('SELECT COALESCE(SUM(size),0) AS n FROM runs WHERE workspace=? AND day>=?')
    .bind(ws,day().slice(0,7)+'-01').first()).n;
}
export async function getProject(db,ws,id) {
  const p=await db.prepare('SELECT * FROM projects WHERE workspace=? AND id=?').bind(ws,id).first();
  check(p,'项目不存在',404);
  return configRow(p);
}

// Revision, active-task check and quota reservation share D1's batch transaction.
// No call reaches the provider before the whole run has been reserved.
export async function launch(env,user,p,b,scheduled=false){
  check(!p.imported,'历史导入项目仅供查阅',409);
  const db=env.DB, time=now(), date=day(time), id=crypto.randomUUID();
  const sample=b.sample===true;
  check(b.revision===p.revision,'项目状态已变化，请刷新后重试',409);
  check(!sample||(Number.isInteger(b.index)&&b.index>=0&&b.index<10&&p.platforms.includes(b.platform)),'请选择一个问题和平台');
  const {platforms:available}=await platforms(env,true);
  const items=(sample?[b.platform]:p.platforms).map(name=>{
    const item=available.find(it=>it.platform===name);
    const price=item?.['p'+p.priority+'_credits'];
    check(item&&item.platform_status!=='maintenance'&&Number.isSafeInteger(price)&&price>0,'平台不可用或没有报价，请重新选择',409);
    return {...item,price};
  });
  const questions=sample?[p.questions[b.index]]:p.questions;
  const price=questions.length*items.reduce((n,it)=>n+it.price,0);
  check(Number.isSafeInteger(b.price)&&price>0&&(scheduled?price<=b.price:price===b.price),'平台价格已变化，请刷新并重新确认',409);
  const size=questions.length*items.length;
  const periodic=!sample&&p.frequency!=='once';
  const next=periodic?time+(p.frequency==='daily'?86400:604800):null;
  const kind=sample?'sample':scheduled?'schedule':'manual';
  const batch=[
    db.prepare(`INSERT INTO runs(id,project,workspace,actor,kind,day,size,price,created)
       SELECT ?,p.id,w.id,u.id,?,?,?,?,? FROM projects p JOIN workspaces w ON w.id=p.workspace
       JOIN users u ON u.id=? AND (u.workspace_id=w.id OR u.role='owner')
       WHERE p.id=? AND p.revision=? AND w.id=? AND u.enabled=1 AND u.role!='viewer' AND u.password_hash IS NOT NULL
       AND (u.expires_at IS NULL OR u.expires_at>?)
       AND NOT EXISTS(SELECT 1 FROM tasks WHERE project=p.id AND ${active})
       AND ?+(SELECT COALESCE(SUM(size),0) FROM runs WHERE workspace=w.id AND day>=?)<=w.monthly_limit`)
       .bind(id,kind,date,size,price,time,user.id,p.id,p.revision,user.workspace_id,new Date().toISOString(),size,date.slice(0,7)+'-01'),
    db.prepare(`UPDATE projects SET revision=revision+1, notice='', next_at=CASE WHEN ? THEN next_at ELSE ? END,
       scheduler=CASE WHEN ? THEN scheduler ELSE ? END,ceiling=CASE WHEN ? THEN ceiling ELSE ? END
       WHERE id=? AND EXISTS(SELECT 1 FROM runs WHERE id=?)`).bind(+sample,next,+sample,periodic?user.id:null,+sample,price,p.id,id),
    db.prepare(`INSERT INTO tasks(id,project,run,day,platform,query,status,due,created,unit,region)
       SELECT lower(hex(randomblob(16))),project,runs.id,day,j.value->>'platform',q.value,'waiting',created,created,j.value->>'price',j.value->>'region'
       FROM runs CROSS JOIN json_each(?) j CROSS JOIN json_each(?) q WHERE runs.id=?`)
       .bind(JSON.stringify(items.map(it=>({platform:it.platform,price:it.price,region:it.region||'domestic'}))),JSON.stringify(questions),id)
  ];
  const result=await db.batch(batch);
  check(result[0].meta.changes===1,'该项目有未结束任务、月度额度不足或操作权限已变化',409);
  return {run:id,size,price};
}

async function persist(db,t,payload){
  check(state.has(payload.status),'上游任务状态未知',502);
  const done=['succeeded','failed','canceled'].includes(payload.status);
  const answer=String(payload.answer||payload.raw_result?.rawContent||'');
  const refs=Array.isArray(payload.raw_result?.references)?payload.raw_result.references:[];
  const refText=JSON.stringify(refs);
  const large=answer.length>50000||refText.length>60000;
  const batch=[db.prepare(`UPDATE tasks SET remote=?,status=?,due=?,credits=?,code=?,note=?,finished=?,answer=?,refs=?,large=?
    WHERE id=? AND ${active}`).bind(payload.task_id,payload.status,done?0:now()+30,Number(payload.credits)||0,
    payload.error_code||'',payload.error_message||'',done?payload.finished_at||now():null,
    answer.slice(0,50000).replace(/[\uD800-\uDBFF]$/,''),refText.length>60000?'[]':refText,+large,t.id)];
  if(done){
    batch.push(db.prepare('DELETE FROM payloads WHERE task=?').bind(t.id));
    // Store the raw response as UTF-8 chunks well below D1's per-row limit.
    const data=new TextEncoder().encode(JSON.stringify(payload));
    for(let i=0;i<data.length;i+=900000)
      batch.push(db.prepare('INSERT INTO payloads(task,part,chunk) VALUES(?,?,?)').bind(t.id,i/900000,data.slice(i,i+900000).buffer));
  }
  await db.batch(batch);
}
export async function payload(db,id){
  const {results}=await db.prepare('SELECT chunk FROM payloads WHERE task=? ORDER BY part').bind(id).all();
  if(!results.length)return null;
  const decoder=new TextDecoder();
  return JSON.parse(results.map(row=>decoder.decode(new Uint8Array(row.chunk),{stream:true})).join('')+decoder.decode());
}
async function reconcile(api,t,c){
  const result=await api.list({platform:t.platform,keyword:[...t.query].slice(0,240).join(''),page_size:100,
    start_time:t.submitted-5,end_time:t.submitted+60});
  const matches=result.items.filter(m=>m.query===t.query&&m.platform===t.platform&&m.priority===c.priority&&
    m.monitor_date===t.day&&!!m.thinking===c.thinking&&(m.country||'').toUpperCase()===(t.region==='overseas'?c.country:''));
  if(result.total<=100&&matches.length===1)return api.get(matches[0].task_id);
  throw new Error('uncertain');
}
async function processOne(db,api,t){
  const c=JSON.parse(t.config), time=now(), send=t.status==='waiting';
  const acquired=await db.prepare(`UPDATE tasks SET due=?,status=CASE WHEN status='waiting' THEN 'posting' ELSE status END,
    submitted=CASE WHEN status='waiting' THEN ? ELSE submitted END WHERE id=? AND status=? AND due>0 AND due<=?`).bind(time+120,time,t.id,t.status,time).run();
  if(!acquired.meta.changes)return;
  let response;
  try{
    if(send) response=await api.submit({platform:t.platform,query:t.query,priority:c.priority,thinking:c.thinking,
      country:t.region==='overseas'?c.country:'',monitor_date:t.day});
    else response=t.remote?await api.get(t.remote):await reconcile(api,t,c);
    await persist(db,t,response);
  }catch(e){
    const known=send&&!response&&e instanceof MaxAEOError&&!e.uncertain;
    const backoff=known&&[1024,1025].includes(e.ret);
    const status=known?(backoff?'waiting':'failed'):t.remote?t.status:'uncertain';
    const message=known?e.message:t.remote?'读取暂未成功，稍后自动同步':'提交结果待核对，不会重复提交';
    const fatal=known&&[1022,1023,1030,1003].includes(e.ret);
    await db.prepare(`UPDATE tasks SET status=?,due=?,code=?,note=?,finished=? WHERE id=? AND ${active}`)
      .bind(status,status==='failed'?0:now()+(backoff?120:180),String(e.ret||''),message,status==='failed'?now():null,t.id).run();
    if(fatal) {
      await db.batch([
        db.prepare("UPDATE tasks SET status='failed',due=0,code=?,note=?,finished=? WHERE run=? AND status='waiting'").bind(String(e.ret),message,now(),t.run),
        db.prepare("UPDATE projects SET next_at=NULL,notice=?,revision=revision+1 WHERE id=?").bind(message,t.project)
      ]);
    }
  }
}
export async function drain(env,run=null){
  if(!env.MAXAEO_API_KEY)return;
  const db=env.DB, api=client(env);
  const {results}=await db.prepare(`SELECT t.*,p.config FROM tasks t JOIN projects p ON p.id=t.project
    WHERE due>0 AND due<=? AND (? IS NULL OR t.run=?) ORDER BY due,t.seq LIMIT 10`).bind(now(),run,run).all();
  for(let i=0;i<results.length;i+=3)await Promise.all(results.slice(i,i+3).map(t=>processOne(db,api,t)));
}
// An analyst can refresh known IDs while a new cron trigger propagates.
// Never claim unsubmitted rows or initiate a paid operation on this path.
export async function refreshResults(env,project){
  const {results}=await env.DB.prepare(`SELECT t.*,p.config FROM tasks t JOIN projects p ON p.id=t.project
    WHERE t.project=? AND remote IS NOT NULL AND due>0 AND due<=? AND t.status!='waiting'
    ORDER BY due,t.seq LIMIT 4`).bind(project,now()).all();
  const api=client(env);
  await Promise.all(results.map(t=>processOne(env.DB,api,t)));
  return results.length;
}
export async function tick(env){
  const db=env.DB;
  const {results}=await db.prepare(`SELECT * FROM projects WHERE next_at<=?
    AND json_extract(config,'$.imported') IS NOT 1 ORDER BY next_at LIMIT 3`).bind(now()).all();
  for(const row of results){
    const p=configRow(row);
    try{await launch(env,{id:row.scheduler,workspace_id:row.workspace},p,{price:row.ceiling,revision:p.revision},true);}
    catch(e){
      const note=e.status===409?e.message:'平台暂不可用，请核对后重新开启';
      await db.prepare('UPDATE projects SET next_at=NULL,notice=?,revision=revision+1 WHERE id=? AND revision=?')
        .bind(note,p.id,p.revision).run();
    }
  }
  await drain(env);
}
export async function action(env,t,op){
  const db=env.DB,api=client(env);
  if(op==='cancel'&&t.status==='waiting'){
    const r=await db.prepare("UPDATE tasks SET status='canceled',finished=?,due=0 WHERE id=? AND status='waiting'").bind(now(),t.id).run();
    check(r.meta.changes===1,'任务已更新，请刷新',409);return;
  }
  const retry=op==='retry';
  check(t.remote&&(retry?t.status==='failed'&&t.code==='crawl_failed'&&now()-t.submitted<604800:
    ['queued','pending','dispatching'].includes(t.status)),'此任务当前无法操作',409);
  const claim=await db.prepare("UPDATE tasks SET status='pending',due=? WHERE id=? AND status=? AND due<=?")
    .bind(now()+100,t.id,t.status,now()+35).run();
  check(claim.meta.changes,'状态已变化，请稍后刷新',409);
  // After an ambiguous retry/cancel, poll the existing task ID instead of mutating twice.
  const result=await api[op](t.remote);
  await persist(db,t,result);
}
