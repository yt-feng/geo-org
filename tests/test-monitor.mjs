import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../monitor-service/worker.mjs';
import {day,now} from '../monitor-service/engine.mjs';

const origin = 'https://eco-geo.org';
const questions = Array.from({length:10},(_,i)=>'第 '+(i+1)+' 个早餐问题？');
const config = {name:'青禾',category:'早餐',questions,platforms:['doubao'],aliases:['QH'],competitors:['麦芽'],
  priority:2,thinking:false,country:'',frequency:'once'};
const sample = {sample:true,index:4,platform:'doubao',price:3,revision:0};
const schemas = ['auth','schema'].map(file=>readFileSync(new URL('../monitor-service/'+file+'.sql', import.meta.url),'utf8')).join('\n');

// Match D1's reads, BLOB writes and transactional batches using the actual schemas.
function storage(db) {
  db.exec(schemas);
  db.exec(schemas);
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...values) {
          args = values.map(v=>v instanceof ArrayBuffer ? new Uint8Array(v) : v);
          return this;
        },
        first() { return statement.get(...args) ?? null; },
        all() { return {results:statement.all(...args)}; },
        run() { return {meta:{changes:statement.run(...args).changes}}; }
      };
    },
    batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(s=>s.run());
        db.exec('COMMIT');
        return results;
      } catch(error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

async function fixture(t, monthly_limit=300) {
  t.mock.method(globalThis,'fetch',async()=>{ throw Error('Live HTTP disabled in integration tests'); });
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const env = {DB:storage(db),MONITOR_AUTH_SECRET:crypto.randomUUID(),OWNER_SETUP_TOKEN:crypto.randomUUID(),
    MAXAEO_API_KEY:crypto.randomUUID(),MAXAEO_BRAND_TOKEN:crypto.randomUUID()};
  const items = [
    {platform:'doubao',region:'domestic',platform_status:'normal',p1_credits:6,p2_credits:3},
    {platform:'deepseek',region:'domestic',platform_status:'maintenance',p1_credits:6,p2_credits:3},
    {platform:'gemini',region:'overseas',platform_status:'normal',p1_credits:10,p2_credits:5},
  ];
  const calls = [], remote = new Map();
  const ok = ent=>Response.json({ret:1,data:{ent}});
  const reject = (ret,msg)=>Response.json({ret,msg});
  const api = {mode:'queued',list:null,answer:'青禾的早餐',refs:[{rank:1,title:'原文',url:'https://example.test',cited:true}]};
  function complete(task) {
    return {...task,status:'succeeded',answer:api.answer,finished_at:now(),result_json:'{"ok":true}',
      raw_result:{references:api.refs,agentSteps:[{type:'search'}],mediaCards:[{type:'image'}]},
      share_link:'https://example.test/share'};
  }
  const log = path=>calls.filter(c=>c.path===path).map(c=>c.body);
  env.fetchImpl = async(url,opts)=>{
    assert.equal(new URL(url).origin,'https://maxaeo.cn');
    const path = new URL(url).pathname.split('/developer/')[1];
    const body = JSON.parse(opts.body);
    assert.equal(opts.headers.Authorization,'Bearer '+(path.startsWith('brand/')?env.MAXAEO_BRAND_TOKEN:env.MAXAEO_API_KEY));
    calls.push({path,body});
    if(path==='platforms/get')return ok({items,platforms:items.map(i=>i.platform)});
    if(path==='brand/list_brands')return ok({items:[{name:'测试品牌',brand_id:123}]});
    if(path==='task/submit'){
      if(typeof api.mode==='number')return reject(api.mode,'提交失败');
      const task = {...body,task_id:'task_'+(remote.size+1),status:'queued',credits:items.find(i=>i.platform===body.platform)['p'+body.priority+'_credits']};
      remote.set(task.task_id,task);
      if(api.mode==='lost') throw Error('Simulated lost response after upstream acceptance');
      if(api.mode==='failed')return ok({...task,status:'failed',error_code:'crawl_failed',credits:0});
      return ok(api.mode==='done'?complete(task):task);
    }
    if(path==='task/key/list'){
      const matches = api.list || [...remote.values()];
      return ok({items:matches,total:matches.length});
    }
    const task = remote.get(body.task_id);
    if(!task)return reject(1031,'任务不存在');
    if(path==='task/get')return ok(complete(task));
    if(path==='task/cancel')return ok({...task,status:'canceled',credits:0});
    if(path==='task/retry')return ok({...task,status:'pending'});
    throw Error('Unrecognized test endpoint '+path);
  };
  const pending = [];
  const ctx = {waitUntil:promise=>pending.push(promise)};
  const flush = async()=>{ await Promise.all(pending.splice(0)); };
  let owner = '';
  async function request(path,data,cookie=owner,headers={},method=data===undefined?'GET':'POST'){
    return worker.fetch(new Request('https://monitor.example.test'+path,{
      method,headers:{Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.7','Content-Type':'application/json',...headers},
      body:typeof data==='string'?data:JSON.stringify(data)
    }),env,ctx);
  }
  async function call(path,data,status=200,cookie=owner,headers={}){
    const res=await request(path,data,cookie,headers);
    const body=await res.json();
    assert.equal(res.status,status,path+' '+(body.error||''));
    assert.match(res.headers.get('Cache-Control'),/no-store/);
    if(status>=400)assert.deepEqual(Object.keys(body),['error']);
    await flush();
    return {...body,cookie:(res.headers.get('Set-Cookie')||'').split(';')[0]};
  }
  const setup = await call('/auth/setup',{email:'owner@example.test',workspace_name:'主组织',password:crypto.randomUUID(),token:env.OWNER_SETUP_TOKEN,monthly_limit});
  owner=setup.cookie;
  const add = async role=>{
    const {token}=await call('/auth/invite',{email:role+'@example.test',role});
    return (await call('/auth/accept',{token,password:crypto.randomUUID()})).cookie;
  };
  async function create(overrides={},cookie=owner){
    const {id}=await call('/projects',{...config,...overrides},200,cookie);
    return '/projects/'+id;
  }
  const due = ()=>db.exec('UPDATE tasks SET due=1 WHERE due>0');
  const tick = ()=>worker.scheduled({},env);
  const history = async path=>(await call(path+'/tasks')).tasks;
  return {db,env,api,items,remote,log,owner,workspace:setup.user.workspace_id,request,call,flush,create,add,tick,due,history};
}

test('API rejects untrusted origins, unverified sessions, malformed input and unpriced launches', async t=>{
  const {env,request,call,create,log}=await fixture(t);
  assert.ok((await call('/health')).ok);
  assert.equal((await request('/projects',undefined,'',{},'OPTIONS')).status,204);
  const bad = await request('/projects',config,undefined,{Origin:'https://other.example.test'});
  assert.equal(bad.status,403);
  assert.equal(bad.headers.has('Access-Control-Allow-Origin'),false);
  const valid = await request('/projects');
  assert.equal(valid.headers.get('Access-Control-Allow-Origin'),origin);
  assert.equal(valid.headers.get('Access-Control-Allow-Credentials'),'true');
  await call('/projects',undefined,401,'');
  await call('/projects',config,415,undefined,{'Content-Type':'text/plain'});
  await call('/projects','{',400);
  await call('/projects','{}'+' '.repeat(65536),413);
  for(const override of [{questions:questions.slice(1)},{questions:[...questions,questions[0]]},
    {questions:questions.map(()=>questions[0])},{aliases:['青禾']},{priority:0},{platforms:[]},{frequency:'minute'}]){
    await call('/projects',{...config,...override},400);
  }
  const blocked=await create({platforms:['deepseek']});
  await call(blocked+'/run',{revision:0,price:30},409);
  const p=await create();
  await call(p+'/run',{revision:0,price:0},409);
  delete env.MAXAEO_API_KEY;
  assert.equal((await call('/platforms')).ready,false);
  await call(p+'/run',{revision:0,price:30},503);
  assert.equal(log('task/submit').length,0);
  assert.equal((await call('/projects')).used,0);
});

test('one-question preview uses exactly the chosen platform, question and price, and never schedules itself', async t=>{
  const {call,create,log,history,due,tick}=await fixture(t);
  const p=await create({frequency:'daily',platforms:['doubao','gemini'],country:'jp',thinking:true,priority:1});
  await call(p+'/run',{...sample,index:10},400);
  await call(p+'/run',{...sample,platform:'deepseek'},400);
  await call(p+'/run',{...sample,platform:'gemini'},409);
  const launch=await call(p+'/run',{...sample,platform:'gemini',price:10},202);
  assert.equal(launch.size,1);
  assert.equal(launch.price,10);
  assert.deepEqual(log('task/submit'),[{platform:'gemini',country:'JP',thinking:true,query:questions[4],priority:1,monitor_date:day()}]);
  const [task]=await history(p);
  assert.equal(task.kind,'sample');
  assert.equal(task.status,'queued');
  assert.equal(task.unit,10);
  assert.equal((await call('/tasks/'+task.id)).raw,null);
  const view=await call('/projects');
  assert.equal(view.used,1);
  assert.equal(view.projects[0].active,1);
  assert.equal(view.projects[0].next_at,null);
  due();await tick();
  const {task:final,raw}=await call('/tasks/'+task.id);
  assert.equal(final.status,'succeeded');
  assert.equal(final.answer,'青禾的早餐');
  assert.equal(final.refs[0].cited,true);
  assert.equal(raw.raw_result.mediaCards[0].type,'image');
  assert.equal(raw.raw_result.agentSteps[0].type,'search');
  assert.equal((await call('/projects')).projects[0].active,0);
  assert.equal(log('task/submit').length,1);
});

test('ten questions cross all platforms, queue draining, cursor pagination and date filtering', async t=>{
  const {call,create,log,history,due,tick}=await fixture(t);
  const p=await create({platforms:['doubao','gemini'],country:'US'});
  const plan=await call(p+'/run',{revision:0,price:80},202);
  assert.equal(plan.size,20);
  const page=await call(p+'/tasks');
  assert.equal(page.tasks.length,20);
  assert.ok(page.before);
  assert.equal(page.tasks.filter(t=>t.status==='waiting').length,10);
  assert.equal((await call(p+'/tasks?before='+page.before)).tasks.length,0);
  assert.equal((await call(p+'/tasks?from=1990-01-01&to=1990-01-02')).tasks.length,0);
  await call(p+'/tasks?before=oops',undefined,400);
  await tick();
  assert.equal(log('task/submit').length,20);
  const pairs=new Set(log('task/submit').map(b=>b.query+'|'+b.platform));
  assert.equal(pairs.size,20);
  assert.ok(log('task/submit').every(b=>b.platform==='gemini'?b.country==='US':!b.country));
  due();await tick();await tick();
  const tasks=await history(p);
  assert.equal(tasks.filter(t=>t.status==='succeeded').length,20);
  assert.equal(tasks.reduce((n,t)=>n+t.credits,0),80);
  await call(p+'/run',{...sample,revision:1},202);
  const recent=await call(p+'/tasks');
  const older=await call(p+'/tasks?before='+recent.before);
  assert.equal(older.tasks.length,1);
  assert.equal(new Set([...recent.tasks,...older.tasks].map(t=>t.id)).size,21);
});

test('login optionally loads only the authenticated workspace and preserves a usable session if loading fails',async t=>{
  const {call,create,workspace,env}=await fixture(t);
  const path=await create();
  const email='reader@example.test',password=crypto.randomUUID();
  const {token}=await call('/auth/invite',{email,role:'viewer'});
  const {user}=await call('/auth/accept',{token,password},200,'');
  const {workspace:other}=await call('/auth/workspaces',{name:'另一组织'});
  await call('/auth/switch',{workspace_id:other.id});
  await create({name:'另一项目'});

  const login=data=>call('/auth/login',{email,password,...data},200,'');
  assert.equal((await login()).initial,undefined);
  assert.equal((await login({projects:'true'})).initial,undefined);
  await call('/auth/login',{email,password:crypto.randomUUID(),projects:true},401,'');
  const session=await login({projects:true,workspace_id:other.id});
  assert.equal(session.user.workspace_id,workspace);
  assert.equal(session.initial.used,0);
  assert.deepEqual(session.initial.projects.map(p=>'/projects/'+p.id),[path]);
  assert.deepEqual((await call('/auth/me?projects=1',undefined,200,session.cookie)).initial,session.initial);

  const prepare=env.DB.prepare;
  const failRead=t.mock.method(env.DB,'prepare',sql=>{
    if(sql.includes('FROM projects'))throw Error('Workspace unavailable');
    return prepare(sql);
  });
  const fallback=await login({projects:true});
  failRead.mock.restore();
  assert.equal(fallback.initial,undefined);
  assert.deepEqual((await call('/auth/me?projects=1',undefined,200,fallback.cookie)).initial,session.initial);
  await call('/auth/switch',{workspace_id:workspace});
  await call('/auth/members/'+user.id,{enabled:false});
  await call('/auth/login',{email,password,projects:true},401,'');
});

test('task reads reject every conflicting workspace hint, including stale headers and repeated parameters',async t=>{
  const {call,create,workspace,owner}=await fixture(t);
  const tasks=(await create())+'/tasks?compact=1&workspace=';
  const header=id=>({'X-Workspace-Id':id});
  await call(tasks+workspace);
  await call(tasks+workspace,undefined,200,owner,header(workspace));
  await call(tasks+workspace,undefined,401,'');
  await call(tasks,undefined,409);
  await call(tasks+workspace+'&workspace=stale',undefined,409);
  await call(tasks+workspace,undefined,409,owner,header('stale'));
  await call(tasks+'stale',undefined,409,owner,header(workspace));
  const {workspace:other}=await call('/auth/workspaces',{name:'另一组织'});
  await call('/auth/switch',{workspace_id:other.id});
  await call(tasks+workspace,undefined,409);
  await call(tasks+other.id,undefined,404);
});

test('organization boundaries protect project, task, mutation and brand APIs for all roles',async t=>{
  const {call,create,owner,workspace,add,history,log}=await fixture(t);
  const admin=await add('admin'),editor=await add('editor'),viewer=await add('viewer');
  await call('/projects',config,403,viewer);
  const p=await create({},editor);
  await call(p+'/run',sample,403,viewer);
  await call(p+'/run',sample,202,editor);
  const [task]=await history(p);
  await call('/tasks/'+task.id,undefined,200,viewer);
  await call('/tasks/'+task.id+'/cancel',{},403,viewer);
  for(const session of [admin,editor,viewer]){
    await call('/brand/list_brands',{},403,session);
    assert.equal((await call('/platforms',undefined,200,session)).brandReady,false);
  }
  assert.equal((await call('/brand/list_brands',{})).items[0].brand_id,123);
  assert.equal(log('brand/list_brands').length,1);
  const other=(await call('/auth/workspaces',{name:'另一组织',monthly_limit:10})).workspace;
  await call('/auth/switch',{workspace_id:other.id});
  await call('/projects',config,409,owner,{'X-Workspace-Id':workspace});
  assert.deepEqual((await call('/projects')).projects,[]);
  assert.equal((await call('/projects')).used,0);
  await call(p+'/tasks',undefined,404);
  await call(p+'/run',sample,404);
  await call(p+'/pause',{revision:1},404);
  await call('/tasks/'+task.id,undefined,404);
  await call('/tasks/'+task.id+'/cancel',{},404);
  assert.equal((await call('/projects',undefined,200,admin)).projects.length,1);
  assert.equal(log('task/cancel').length,0);
});

test('simultaneous launches reserve one run, reject stale revision, in-flight duplicates and excess workspace quota',async t=>{
  const {call,create,request,flush,log,history,due,tick,db}=await fixture(t,10);
  const p=await create(), other=await create({name:'另一项目'});
  const launch=()=>request(p+'/run',{price:30,revision:0});
  const attempts=await Promise.all([launch(),launch()]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[202,409]);
  await flush();
  assert.equal((await history(p)).length,10);
  await call(p+'/run',{price:30,revision:0},409);
  await call(p+'/run',{...sample,revision:1},409);
  due(); await Promise.all([tick(),tick()]);
  assert.equal(log('task/get').length,10);
  await call(other+'/run',sample,409);
  assert.equal((await history(other)).length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM runs').get().n,1);
  assert.equal(log('task/submit').length,10);
  db.exec("UPDATE runs SET day='1990-01-01'");
  assert.equal((await call('/projects')).used,0);
  await call(other+'/run',sample,202);
  assert.equal((await call('/projects')).used,1);
});

test('recurring jobs use the initial ceiling, preserve schedule across samples, and honor pause',async t=>{
  const {call,create,db,api,tick,items,log,history}=await fixture(t);
  api.mode='done';
  const p=await create({frequency:'daily'});
  const view=async ()=>(await call('/projects')).projects[0];
  const start=now();
  await call(p+'/run',{price:30,revision:0},202);
  const first=await view();
  assert.ok(first.next_at>=start+86400 && first.next_at<=now()+86400);
  assert.equal(first.ceiling,30);
  await call(p+'/run',{...sample,revision:1},202);
  const second=await view();
  assert.equal(second.next_at,first.next_at);
  assert.equal(second.ceiling,30);
  await tick();
  assert.equal(log('task/submit').length,11);
  db.exec('UPDATE projects SET next_at=1');
  await Promise.all([tick(),tick()]);
  assert.equal((await history(p)).filter(row=>row.kind==='schedule').length,10);
  assert.equal(log('task/submit').length,21);
  assert.equal((await view()).revision,3);
  db.exec('UPDATE projects SET next_at=1');
  items[0].p2_credits=4;
  await tick();
  assert.equal((await view()).next_at,null);
  assert.match((await view()).notice,/价格/);
  assert.equal(log('task/submit').length,21);
  await call(p+'/run',{revision:4,price:40},202);
  await call(p+'/pause',{revision:4},409);
  await call(p+'/pause',{revision:5});
  assert.equal((await view()).next_at,null);
  await tick();
  assert.equal(log('task/submit').length,31);
});

test('weekly scheduler rechecks the initiating account after access is revoked',async t=>{
  const {call,create,add,db,api,tick,log}=await fixture(t);
  api.mode='done';
  const editor=await add('editor');
  const p=await create({frequency:'weekly'},editor);
  const start=now();
  await call(p+'/run',{price:30,revision:0},202,editor);
  const plan=(await call('/projects')).projects[0];
  assert.ok(plan.next_at>=start+604800&&plan.next_at<=now()+604800);
  const member=(await call('/auth/members')).members.find(m=>m.role==='editor');
  await call('/auth/members/'+member.id,{enabled:false});
  db.exec('UPDATE projects SET next_at=1');
  await tick();
  assert.equal((await call('/projects')).projects[0].next_at,null);
  assert.equal(log('task/submit').length,10);
});

test('cancel distinguishes local waiting from remote queued tasks and preserves terminal status',async t=>{
  const {call,create,history,log,tick}=await fixture(t);
  const p=await create({platforms:['doubao','gemini']});
  await call(p+'/run',{revision:0,price:80},202);
  const rows=await history(p);
  const waiting=rows.find(t=>t.status==='waiting');
  const queued=rows.find(t=>t.status==='queued');
  await call('/tasks/'+waiting.id+'/cancel',{});
  assert.equal(log('task/cancel').length,0);
  await call('/tasks/'+queued.id+'/cancel',{});
  assert.deepEqual(log('task/cancel'),[{task_id:queued.remote}]);
  await call('/tasks/'+queued.id+'/cancel',{},409);
  await call('/tasks/'+queued.id+'/retry',{price:queued.unit},409);
  await tick();
  assert.equal(log('task/submit').length,19);
  const canceled=(await history(p)).filter(t=>t.status==='canceled');
  assert.equal(canceled.length,2);
  assert.ok(canceled.every(t=>t.due===0&&t.credits===0));
});

test('retry requires the original price and an eligible failed task, keeps the same remote id',async t=>{
  const {api,call,create,history,request,db,due,tick,log}=await fixture(t);
  api.mode='failed';
  const p=await create();
  await call(p+'/run',{revision:0,price:30},202);
  const [first,expired,wrongCode]=await history(p);
  const path='/tasks/'+first.id;
  assert.equal(first.code,'crawl_failed');
  db.prepare('UPDATE tasks SET submitted=? WHERE id=?').run(now()-604801,expired.id);
  db.prepare("UPDATE tasks SET code='unsupported' WHERE id=?").run(wrongCode.id);
  await call('/tasks/'+expired.id+'/retry',{price:3},409);
  await call('/tasks/'+wrongCode.id+'/retry',{price:3},409);
  await call(path+'/retry',{price:5},400);
  const retry=()=>request(path+'/retry',{price:3});
  const attempts=await Promise.all([retry(),retry()]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  assert.deepEqual(log('task/retry'),[{task_id:first.remote}]);
  assert.equal((await call(path)).task.status,'pending');
  due();await tick();
  const {task,raw}=await call(path);
  assert.equal(task.status,'succeeded');
  assert.equal(raw.status,'succeeded');
  assert.equal(raw.task_id,first.remote);
  assert.equal(log('task/submit').length,10);
});

test('lost submit response is reconciled only against a unique matching task, never resubmitted',async t=>{
  const {call,create,api,history,remote,log,due,tick}=await fixture(t);
  api.mode='lost';
  const p=await create();
  await call(p+'/run',sample,202);
  const [unknown]=await history(p);
  assert.equal(unknown.status,'uncertain');
  assert.equal(unknown.remote,null);
  const [actual]=remote.values();
  api.list=[actual,{...actual,task_id:'task_duplicate'}];
  due();await tick();
  assert.equal((await history(p))[0].status,'uncertain');
  assert.equal(log('task/get').length,0);
  api.list=[actual,{...actual,task_id:'task_other',priority:1}];
  due();await tick();
  const [final]=await history(p);
  assert.equal(final.status,'succeeded');
  assert.equal(final.remote,actual.task_id);
  assert.equal(log('task/submit').length,1);
  assert.equal(log('task/key/list').length,2);
  assert.equal(log('task/key/list')[0].keyword,questions[4]);
  assert.equal(log('task/get').length,1);
});

test('provider throttling defers a submission, insufficient credits stop remaining work and recurrence',async t=>{
  const {call,create,api,history,log,due,tick}=await fixture(t);
  api.mode=1025;
  const p=await create({frequency:'weekly'});
  await call(p+'/run',sample,202);
  const [waiting]=await history(p);
  assert.equal(waiting.status,'waiting');
  assert.ok(waiting.due>now());
  await tick();
  assert.equal(log('task/submit').length,1);
  api.mode='done';
  due();await tick();
  assert.equal((await history(p))[0].status,'succeeded');
  api.mode=1023;
  await call(p+'/run',{price:30,revision:1},202);
  const failed=(await history(p)).filter(t=>t.status==='failed');
  assert.equal(failed.length,10);
  assert.ok(failed.every(t=>t.code==='1023'&&t.credits===0));
  assert.equal((await call('/projects')).projects[0].next_at,null);
  assert.ok(log('task/submit').length<=5);
});

test('UTF-8 blobs reassemble raw multi-megabyte answers, references and media without truncation',async t=>{
  const {call,create,api,history,db}=await fixture(t);
  api.mode='done';
  api.answer='跨字节边界🍵'.repeat(125000);
  api.refs=[{title:'图文',snippet:'长内容'.repeat(23000),url:'https://example.test/large',cited:true}];
  const p=await create();
  await call(p+'/run',sample,202);
  const [short]=await history(p);
  assert.equal(short.large,1);
  assert.ok(short.answer.length<=50000 && short.answer.length>=49999);
  assert.ok(short.answer.startsWith(api.answer.slice(0,49999)));
  assert.deepEqual(short.refs,[]);
  const chunks=db.prepare('SELECT part,length(chunk) AS size,typeof(chunk) AS format FROM payloads ORDER BY part').all();
  assert.ok(chunks.length>=3);
  assert.ok(chunks.every((r,i)=>r.part===i && r.size<=900000 && r.format==='blob'));
  const {raw}=await call('/tasks/'+short.id);
  assert.ok(raw.answer===api.answer);
  assert.deepEqual(raw.raw_result.references,api.refs);
  assert.equal(raw.raw_result.mediaCards[0].type,'image');
});

test('manual sync polls only known due IDs and cannot start a new job',async t=>{
  const {call,create,due,log,history,add}=await fixture(t);
  const p=await create({platforms:['doubao','gemini']});
  const viewer=await add('viewer');
  await call(p+'/run',{price:80,revision:0},202);
  due();
  await call(p+'/sync',{},403,viewer);
  assert.equal((await call(p+'/sync',{})).checked,4);
  assert.equal(log('task/get').length,4);
  assert.equal(log('task/submit').length,10);
  assert.equal((await history(p)).filter(t=>t.status==='waiting').length,10);
});

test('compact normal history uses stable sequence cursors, byte budgets and the same task fields',async t=>{
  const {call,create,api,db}=await fixture(t);
  api.mode='done';
  const path=await create();
  await call(path+'/run',sample,202);
  const [original]=(await call(path+'/tasks')).tasks;
  const insert=db.prepare("INSERT INTO tasks(id,project,run,day,platform,query,status,due,created,unit,region,answer,refs) VALUES(?,?,?,?,?,?,'succeeded',0,?,?,?,?,?)");
  for(let i=1;i<=179;i++)insert.run('h'+i,original.project,original.run,original.day,original.platform,
    'question'+i,original.created,3,original.region,'第 '+i+' 条回答',JSON.stringify(api.refs));
  const url=path+'/tasks?compact=1';
  const page=await call(url);
  assert.equal(page.tasks.length,150);
  assert.equal(page.before,page.tasks.at(-1).seq);
  const second=await call(url+'&before='+page.before);
  assert.equal(second.tasks.length,30);
  assert.equal(second.before,null);
  assert.deepEqual(second.tasks.at(-1),original);
  assert.equal(new Set([...page.tasks,...second.tasks].map(task=>task.seq)).size,180);
  assert.equal((await call(url+'&from=1990-01-01&to=1990-01-01')).tasks.length,0);
  db.prepare("UPDATE tasks SET answer=? WHERE seq>155").run('文'.repeat(42000));
  const large=await call(url);
  assert.ok(large.tasks.length>1 && large.tasks.length<15);
  assert.ok(large.tasks.every(task=>task.answer.length===42000 && task.refs[0].cited));
  assert.ok(Buffer.byteLength(JSON.stringify(large))<2000000);
  const next=await call(url+'&before='+large.before);
  assert.equal(next.tasks[0].seq,large.before-1);
  const other=(await call('/auth/workspaces',{name:'新组织'})).workspace;
  await call('/auth/switch',{workspace_id:other.id});
  await call(url,undefined,404);
});

test('white label applies across config, platform and brand objects, task previews, raw JSON, and errors',async t=>{
  const {call,create,env,items,api,db}=await fixture(t);
  const host='https://api.maxaeo.cn/report?signature=not-public';
  const checkPublic=value=>assert.doesNotMatch(JSON.stringify(value),/max[ _-]?aeo|not-public/i);
  const workspace=(await call('/auth/workspaces',{name:'MaxAEO 团队'})).workspace;
  assert.equal(workspace.name,'eco-geo.org 团队');
  checkPublic(await call('/auth/workspaces'));
  items[0].description='MAXAEO';
  items[0].icon=host;
  checkPublic(await call('/platforms'));
  const path=await create({facts:'MaxAEO',official:host});
  checkPublic(await call('/projects'));
  api.mode='done';
  api.answer='Max-AEO 演示 '+host;
  api.refs=[{url:host,domain:'maxaeo.cn',title:'MaxAEO',cited:true}];
  const fake=env.fetchImpl;
  env.fetchImpl=async (url,opts)=>{
    const result=await fake(url,opts);
    const response=await result.json();
    response.data.ent.result_json=JSON.stringify({provider:'MAXAEO',url:host,MaxAEO:{deep:'Max AEO'}});
    response.data.ent.share_link=host;
    return Response.json(response);
  };
  await call(path+'/run',sample,202);
  const preview=await call(path+'/tasks?compact=1');
  checkPublic(preview);
  assert.equal(preview.tasks[0].refs[0].url,'https://eco-geo.org');
  const detail=await call('/tasks/'+preview.tasks[0].id);
  checkPublic(detail);
  assert.equal(JSON.parse(detail.raw.result_json).url,'https://eco-geo.org');
  assert.equal(db.prepare('SELECT answer FROM tasks').get().answer,api.answer);
  checkPublic(await call('/brand/list_brands',{}));
  env.fetchImpl=async()=>Response.json({ret:1001,msg:'MaxAEO '+host});
  const failure=await call('/brand/list_brands',{},502);
  checkPublic(failure);
  assert.match(failure.error,/eco-geo\.org 1001/);
  delete env.MAXAEO_BRAND_TOKEN;
  checkPublic(await call('/brand/list_brands',{},502));
});
