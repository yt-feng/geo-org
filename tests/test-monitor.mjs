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
