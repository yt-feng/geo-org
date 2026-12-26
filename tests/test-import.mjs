import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../monitor-service/worker.mjs';
import {getProject, launch} from '../monitor-service/engine.mjs';

const schema = ['auth','schema'].map(name =>
  readFileSync(new URL('../monitor-service/'+name+'.sql',import.meta.url),'utf8')).join('\n');
const route = '/projects/import';
const source = 'MaxAEO · 归档一';
const project = {
  name:'示例品牌',category:'早餐',questions:Array.from({length:10},(_,i)=>'第 '+(i+1)+' 个问题？'),
  platforms:['doubao','yuanbao','deepseek','qianwen','kimi','wenxin','chatgpt','gemini'],
  aliases:[],competitors:['同行'],priority:2,thinking:false,country:'',frequency:'daily',
};
const row = {day:'2026-01-05',platform:'doubao',query:project.questions[0],answer:'完整回答',refs:[
  {title:'正文引用',url:'https://example.test/source',cited:true},{title:'搜索结果',cited:false},{title:'未标注'},
]};
const batch = (rows=[row],extra={}) => ({source,project,rows,...extra});

async function fixture(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  db.exec(schema);
  const forbidden = t.mock.fn(() => { throw Error('Unexpected external call or scheduled work'); });
  t.mock.method(globalThis,'fetch',forbidden);
  t.after(() => {db.close(); assert.equal(forbidden.mock.callCount(),0);});
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql);
      let args=[];
      return {
        bind(...v) {args=v; return this;},
        first() {return stmt.get(...args) ?? null;},
        all() {return {results:stmt.all(...args)};},
        run() {return {meta:{changes:stmt.run(...args).changes}};},
      };
    },
    batch(statements) {
      db.exec('BEGIN');
      try {
        const result=statements.map(s=>s.run());
        db.exec('COMMIT');
        return result;
      } catch(error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = {DB, MONITOR_AUTH_SECRET:crypto.randomUUID(),OWNER_SETUP_TOKEN:crypto.randomUUID(),fetchImpl:forbidden};
  let owner='';
  async function call(path,data,status=200,cookie=owner,headers={}) {
    const req=new Request('https://monitor.example.test'+path,{
      method:data===undefined?'GET':'POST',
      headers:{Cookie:cookie,Origin:'https://eco-geo.org','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.9',...headers},
      body:typeof data==='string'?data:JSON.stringify(data),
    });
    const res=await worker.fetch(req,env,{waitUntil:forbidden});
    const body=await res.json();
    assert.equal(res.status,status,path+' '+(body.error||''));
    assert.match(res.headers.get('cache-control'),/no-store/);
    if (status!==200) assert.deepEqual(Object.keys(body),['error']);
    return {...body,cookie:(res.headers.get('set-cookie')||'').split(';')[0]};
  }
  const setup=await call('/auth/setup',{token:env.OWNER_SETUP_TOKEN,password:crypto.randomUUID(),
    email:'owner@example.test',workspace_name:'主组织',monthly_limit:0});
  owner=setup.cookie;
  async function add(role) {
    const {token}=await call('/auth/invite',{email:role+'@example.test',role});
    return (await call('/auth/accept',{token,password:crypto.randomUUID()})).cookie;
  }
  function count(table) {return db.prepare('SELECT count(*) AS n FROM '+table).get().n;}
  return {db,env,owner,call,add,count,workspace:setup.user.workspace_id};
}

test('80 historical cells import in small batches without any provider secret, job or quota', async t=>{
  const {db,env,call,count}=await fixture(t);
  const rows=project.questions.flatMap((query,index)=>project.platforms.map(platform=>({
    ...row,query,platform,answer:index+' '+platform,sourceId:index+':'+platform,mentioned:index===1,rank:index===1?2:0,
  })));
  const first=await call(route,batch(rows.slice(0,20)));
  assert.match(first.id,/^import-[a-f0-9]+$/);
  assert.equal(first.inserted,20);
  for (let i=20;i<80;i+=20) {
    const result=await call(route,batch(rows.slice(i,i+20)));
    assert.equal(result.id,first.id);
    assert.equal(result.total,i+20);
    assert.equal(result.upgraded,0);
    assert.equal(result.skipped,0);
  }
  const repeated=await call(route,batch(rows.slice(0,8)));
  assert.equal(repeated.skipped,8);
  assert.equal(repeated.inserted,0);
  assert.equal(repeated.total,80);
  const {projects,used}=await call('/projects');
  assert.equal(projects.length,1);
  const p=projects[0];
  assert.equal(p.imported,true);
  assert.equal(p.frequency,'once');
  assert.equal(p.source,source);
  assert.equal(p.active,0);
  assert.equal(p.revision,1);
  assert.deepEqual(p.questions,project.questions);
  assert.deepEqual(p.platforms,project.platforms);
  assert.equal(p.next_at,null);
  assert.equal(p.ceiling,null);
  assert.deepEqual(p.importStats,{total:80,full:80,summary:0,missing:0,from:row.day,to:row.day});
  assert.equal(used,0);
  const path='/projects/'+p.id+'/tasks';
  const tasks=[];
  let before='';
  do {
    const result=await call(path+before);
    tasks.push(...result.tasks);
    before=result.before?'?before='+result.before:'';
  } while(before);
  assert.equal(tasks.length,80);
  assert.equal(new Set(tasks.map(r=>[r.query,r.platform].join('/'))).size,80);
  assert.ok(tasks.every(r=>r.kind==='import' && r.contentKind==='full' && r.status==='succeeded' &&
    r.due===0 && r.remote===null && !r.submitted && r.credits===0 && r.unit===0 && r.day===row.day));
  assert.equal((await call(path+'?from=2025-01-01&to=2026-01-04')).tasks.length,0);
  await worker.scheduled({},env);
  for(const table of ['runs','tasks','payloads'])assert.equal(count(table),0);
  assert.equal(db.prepare('SELECT scheduler FROM projects').get().scheduler,null);
});

test('summary and missing text stay distinct from full text, preserving source flags and citation tri-state',async t=>{
  const {call}=await fixture(t);
  const input=[
    {...row,sourceId:45,mentioned:false,rank:0},
    {...row,query:project.questions[1],sourceId:'A1',answer:'',summary:'只有摘要',mentioned:true,rank:3},
    {query:project.questions[2],day:'2026-02-03',platform:'gemini',rank:'',mentioned:false},
    {query:project.questions[3],day:'2026-02-03',platform:'gemini',answer:' \u200b ',summary:null},
  ];
  const result=await call(route,batch(input));
  assert.equal(result.full,1); assert.equal(result.summary,1);assert.equal(result.missing,2);
  assert.equal(result.from,row.day);assert.equal(result.to,'2026-02-03');
  const {tasks}=await call('/projects/'+result.id+'/tasks');
  const [full,summary,missing,unknown]=tasks.reverse();
  assert.equal(full.sourceId,45);
  assert.equal(full.mentioned,false);assert.equal(full.rank,null);
  assert.equal(summary.contentKind,'summary');assert.equal(summary.status,'summary');
  assert.equal(summary.answer,'');assert.equal(summary.summary,input[1].summary);
  assert.equal(summary.sourceId,'A1');assert.equal(summary.mentioned,true);assert.equal(summary.rank,3);
  assert.equal(missing.status,'missing');assert.equal(missing.mentioned,false);assert.equal(missing.rank,null);
  assert.equal(unknown.contentKind,'missing');assert.equal(unknown.mentioned,null);
  assert.equal(unknown.sourceId,null);assert.equal(unknown.answer,'');assert.equal(unknown.summary,'');
  const {task,raw}=await call('/tasks/'+summary.id);
  assert.deepEqual(task,summary);
  assert.equal(raw.source,source);assert.equal(raw.answer,'');assert.equal(raw.summary,input[1].summary);
  assert.deepEqual(raw.raw_result.references,row.refs);
  assert.deepEqual(raw.refs,row.refs);
});

test('replay-safe upgrades keep the same cell and never replace a full answer with less information',async t=>{
  const {call,count}=await fixture(t);
  const a={...row,answer:'',sourceId:'S1',mentioned:true,rank:1};
  const b={...a,summary:'初始摘要'};
  const first=await call(route,batch([a,a]));
  assert.equal(first.inserted,1);assert.equal(first.skipped,1);
  const second=await call(route,batch([b,b]));
  assert.equal(second.upgraded,1);assert.equal(second.summary,1);assert.equal(second.total,1);
  const path='/projects/'+first.id+'/tasks';
  const {id}=(await call(path)).tasks[0];
  const third=await call(route,batch([row]));
  assert.equal(third.upgraded,1);assert.equal(third.full,1);assert.equal(third.summary,0);
  const replay=await call(route,batch([a,b,{...row,answer:'另一版本'}]));
  assert.equal(replay.skipped,3);
  const final=(await call('/tasks/'+id)).task;
  assert.equal(final.answer,row.answer);assert.equal(final.summary,b.summary);
  assert.equal(final.mentioned,true);assert.equal(final.rank,1);assert.equal(final.sourceId,'S1');
  await call(route,batch([{...row,day:'2026-01-06'}],{project:{...project,name:'别的品牌'}}),409);
  assert.equal(count('imported_answers'),1);
  const other=await call(route,batch([row],{source:'另一归档'}));
  assert.notEqual(other.id,first.id);
});

test('owner-only import, workspace-bound identity, and normal read access in the same workspace',async t=>{
  const {call,add,workspace}=await fixture(t);
  await call(route,batch(),401,'');
  const first=await call(route,batch());
  const path='/projects/'+first.id+'/tasks';
  const task=(await call(path)).tasks[0];
  for (const role of ['viewer','editor','admin']) {
    const cookie=await add(role);
    await call(route,batch(),403,cookie);
    assert.equal((await call(path,undefined,200,cookie)).tasks.length,1);
    assert.equal((await call('/tasks/'+task.id,undefined,200,cookie)).task.answer,row.answer);
  }
  const other=(await call('/auth/workspaces',{name:'独立组织'})).workspace.id;
  await call('/auth/switch',{workspace_id:other});
  await call(route,batch(),409,undefined,{'X-Workspace-Id':workspace});
  await call(path,undefined,404);
  await call('/tasks/'+task.id,undefined,404);
  const second=await call(route,batch());
  assert.notEqual(second.id,first.id);
  assert.equal((await call('/projects')).projects.length,1);
  assert.equal((await call('/projects')).projects[0].importStats.total,1);
});

test('metadata arriving after an empty record preserves explicit false and never fabricates full text',async t=>{
  const {call}=await fixture(t);
  const blank={...row,answer:'',refs:[]};
  const {id}=await call(route,batch([blank]));
  const added=await call(route,batch([{...blank,mentioned:false,sourceId:8}]));
  assert.equal(added.upgraded,1);assert.equal(added.missing,1);
  const more=await call(route,batch([{...blank,mentioned:true,refs:row.refs}]));
  assert.equal(more.upgraded,1);
  const [r]=(await call('/projects/'+id+'/tasks')).tasks;
  assert.equal(r.mentioned,false);
  assert.equal(r.sourceId,8);
  assert.deepEqual(r.refs,row.refs);
  assert.equal(r.answer,'');assert.equal(r.summary,'');
  assert.equal(r.status,'missing');
});

test('all launch and task controls stay blocked with credentials present and even on a stale timer',async t=>{
  const {db,call,env,count,workspace}=await fixture(t);
  env.MAXAEO_API_KEY='offline-only';
  env.MAXAEO_BRAND_TOKEN='offline-only';
  const {id}=await call(route,batch());
  const path='/projects/'+id;
  const task=(await call(path+'/tasks')).tasks[0];
  for(const tail of ['pause','sync','run'])await call(path+'/'+tail,{revision:1,price:240},409);
  await call(path+'/run',{revision:1,sample:true,index:0,platform:'doubao',price:3},409);
  for(const op of ['retry','cancel'])await call('/tasks/'+task.id+'/'+op,{price:0},409);
  const p=await getProject(env.DB,workspace,id);
  await assert.rejects(launch(env,{workspace_id:workspace},p,{revision:1,price:240},true),{status:409});
  db.prepare('UPDATE projects SET next_at=1 WHERE id=?').run(id);
  await worker.scheduled({},env);
  assert.equal(count('runs'),0);assert.equal(count('tasks'),0);
  assert.equal((await call('/projects')).used,0);
});

test('validate the entire batch before writes, retain the old request limit elsewhere, enforce a 1 MiB cap',async t=>{
  const {call,count}=await fixture(t);
  for(const entry of [{day:'2026-02-29'}, {query:'题库之外'}, {platform:'unknown'}, {mentioned:1},
    {rank:-2}, {refs:['bad']}, {refs:[{cited:'false'}]}, {summary:[]}, {sourceId:{}}]) {
    await call(route,batch([row,{...row,...entry}]),400);
  }
  await call(route,batch([]),400);
  await call(route,batch(Array(21).fill(row)),400);
  await call(route,batch([row],{source:' '}),400);
  await call(route,batch([row],{project:{...project,questions:project.questions.slice(1)}}),400);
  await call(route,batch([{...row,answer:'字'.repeat(350000)}]),413);
  await call('/projects',{...project,ignored:'x'.repeat(70000)},413);
  assert.equal(count('projects'),0);assert.equal(count('imported_answers'),0);
  const long={...row,answer:'字'.repeat(80000),refs:[{title:'文'.repeat(70000)}]};
  const {id}=await call(route,batch([long]));
  const preview=(await call('/projects/'+id+'/tasks')).tasks[0];
  assert.equal(preview.large,1);assert.equal(preview.refs.length,0);
  const {raw}=await call('/tasks/'+preview.id);
  assert.equal(raw.answer,long.answer);assert.deepEqual(raw.raw_result.references,long.refs);
});

test('overlapping submissions converge on one project and one record per day, question and platform',async t=>{
  const {call,count}=await fixture(t);
  const rows=Array.from({length:10},(_,i)=>({...row,query:project.questions[i]}));
  const [a,b]=await Promise.all([call(route,batch(rows)),call(route,batch(rows.slice().reverse()))]);
  assert.equal(a.id,b.id);
  assert.equal(a.inserted+b.inserted,10);
  assert.equal(a.skipped+b.skipped,10);
  assert.equal(count('projects'),1);
  assert.equal(count('imported_answers'),10);
});
