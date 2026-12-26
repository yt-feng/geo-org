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
const publicSource = 'eco-geo.org · 归档一';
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
  const reads=[];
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
        all() {
          const results=stmt.all(...args);
          reads.push(results.length);
          return {results};
        },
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
  return {db,env,owner,call,add,count,reads,workspace:setup.user.workspace_id};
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
  assert.equal(p.source,publicSource);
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
  assert.equal(raw.source,publicSource);assert.equal(raw.answer,'');assert.equal(raw.summary,input[1].summary);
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

test('compact archive returns 400 exact cells in one request using two bounded reads', async t=>{
  const {call,reads}=await fixture(t);
  const rows=Array.from({length:400},(_,i)=>({
    day:'2026-01-0'+(1+Math.floor(i/80)),platform:project.platforms[i%8],
    query:project.questions[Math.floor(i/8)%10],sourceId:i,
    answer:i%10===0?'':i+' 🍵 '+'问答正文'.repeat(300),
    summary:i%20===0?'只有摘要':'',mentioned:i%2===0,rank:i%2===0?2:null,
    refs:i%10===0?[]:Array.from({length:12},(_,n)=>({
      rank:n+1,title:'来源 '+i+' / '+n,url:'https://example.test/'+i+'/'+n,
      ...(n%3?{cited:n%3===2}:{})
    })),
  }));
  let id;
  for(let i=0;i<400;i+=20)({id}=await call(route,batch(rows.slice(i,i+20))));
  const url='/projects/'+id+'/tasks?compact=1';
  const {tasks:all,before}=await call(url);
  assert.deepEqual(reads.splice(0),[200,200]);
  assert.equal(before,null);
  assert.equal(all.length,400);
  assert.ok(all.every((r,i)=>!i||r.seq<all[i-1].seq));
  assert.equal(new Set(all.map(t=>t.id)).size,400);
  assert.equal(all.filter(r=>r.contentKind==='full').length,360);
  assert.equal(all.filter(r=>r.contentKind==='summary').length,20);
  assert.equal(all.filter(r=>r.contentKind==='missing').length,20);
  for(const [i,task] of all.reverse().entries()){
    assert.equal(task.large,0);
    assert.deepEqual(Object.fromEntries(Object.keys(rows[i]).map(key=>[key,task[key]])),rows[i]);
  }
  for(const n of [199,200,201]){
    const last=await call(url+'&before='+all[n].seq);
    assert.deepEqual(reads.splice(0),n<=200?[n]:[200,n-200]);
    assert.equal(last.before,null);
    assert.deepEqual(last.tasks,all.slice(0,n).reverse());
  }
  const filtered=await call(url+'&from=2026-01-02&to=2026-01-04');
  assert.equal(filtered.before,null);
  assert.deepEqual(filtered.tasks,all.slice(80,320).reverse());
  assert.deepEqual((await call(url+'&before='+all[0].seq)).tasks,[]);
  const legacy=await call('/projects/'+id+'/tasks');
  assert.deepEqual(legacy.tasks,all.slice(-20).reverse());
  assert.equal(legacy.before,legacy.tasks.at(-1).seq);
});

test('compact archive stops at 400, excludes later inserts and keeps the last sequence as cursor',async t=>{
  const {call,reads}=await fixture(t);
  const rows=Array.from({length:403},(_,i)=>({...row,day:'2026-01-0'+(1+Math.floor(i/80)),
    platform:project.platforms[i%8],query:project.questions[Math.floor(i/8)%10],sourceId:i}));
  let id;
  for(let i=0;i<400;i+=20)({id}=await call(route,batch(rows.slice(i,i+20))));
  await call(route,batch([rows[400]]));
  const url='/projects/'+id+'/tasks?compact=1';
  const page=await call(url);
  assert.deepEqual(reads.splice(0),[200,200]);
  assert.deepEqual(page.tasks.map(t=>t.sourceId),Array.from({length:400},(_,i)=>400-i));
  assert.equal(page.before,page.tasks.at(-1).seq);
  await call(route,batch([rows[401]]));
  const tail=await call(url+'&before='+page.before);
  assert.deepEqual(tail.tasks.map(t=>t.sourceId),[0]);
  assert.equal(tail.before,null);
  assert.deepEqual(reads.splice(0),[1]);
  await call(route,batch([{...rows[402],answer:'x'.repeat(50001)}]));
  const preview=await call(url);
  assert.deepEqual(reads.splice(0),[200]);
  assert.equal(preview.tasks[0].large,1);
  assert.equal(preview.before,preview.tasks.at(-1).seq);
  const rest=await call(url+'&before='+preview.before);
  assert.deepEqual(reads.splice(0),[200,3]);
  assert.equal(rest.before,null);
  assert.deepEqual([...preview.tasks,...rest.tasks].map(t=>t.sourceId),rows.map(t=>t.sourceId).reverse());
});

test('compact paging budgets actual UTF-8 bytes, preserving previews and full detail on large rows', async t=>{
  const {call,reads}=await fixture(t);
  const rows=Array.from({length:24},(_,i)=>({...row,query:project.questions[i%10],
    platform:project.platforms[Math.floor(i/10)],sourceId:i,
    answer:i===23?'🍵'.repeat(90000):'汉'.repeat(35000),
    refs:[{title:'原文',snippet:i===23?'句'.repeat(70000):'段'.repeat(5000)}],
  }));
  let id;
  for(let i=0;i<rows.length;i+=4)({id}=await call(route,batch(rows.slice(i,i+4))));
  const path='/projects/'+id+'/tasks?compact=1';
  const tasks=[];
  let cursor='';
  do {
    const page=await call(path+cursor);
    assert.ok(page.tasks.length>0 && page.tasks.length<16);
    assert.ok(Buffer.byteLength(JSON.stringify(page))<2000000);
    tasks.push(...page.tasks);
    assert.ok(tasks.length<=24);
    cursor=page.before?'&before='+page.before:'';
  } while(cursor);
  assert.equal(tasks.length,24);
  for(const [i,task] of tasks.reverse().entries()){
    assert.equal(task.sourceId,i);
    assert.equal(task.large,i===23?1:0);
    const complete=task.large?(await call('/tasks/'+task.id)).task:task;
    assert.equal(complete.answer,rows[i].answer);
    assert.deepEqual(complete.refs,rows[i].refs);
  }
  // Put a full batch of small cells ahead of the byte-limited batch. Its
  // abbreviated second read must advance exactly to the last delivered cell.
  const firstSize=reads[0];
  const small=Array.from({length:200},(_,i)=>({...row,day:'2026-01-0'+(6+Math.floor(i/80)),
    platform:project.platforms[i%8],query:project.questions[Math.floor(i/8)%10],sourceId:i+24}));
  for(let i=0;i<200;i+=20)await call(route,batch(small.slice(i,i+20)));
  reads.length=0;
  const joined=await call(path);
  assert.deepEqual(reads,[200,firstSize]);
  assert.equal(joined.before,joined.tasks.at(-1).seq);
  assert.deepEqual(joined.tasks.slice(200),tasks.slice(-firstSize).reverse());
  const next=await call(path+'&before='+joined.before);
  assert.equal(next.tasks[0].sourceId,23-firstSize);
});

test('public archive projection leaves the persisted source, original configuration and import ID intact',async t=>{
  const {db,call}=await fixture(t);
  const original={...project,category:'MaxAEO 测试',official:'https://docs.maxaeo.cn/internal?key=not-public'};
  const record={...row,answer:'对照 Max AEO。',summary:'MAXAEO.CN',sourceId:'maxaeo-id-1',
    refs:[{url:'https://assets.maxaeo.cn/private?hidden=1',title:'Max-AEO',domain:'assets.maxaeo.cn'}]};
  const input=batch([record],{project:original});
  const first=await call(route,input);
  const {projects}=await call('/projects');
  const stored=JSON.parse(db.prepare('SELECT config FROM projects WHERE id=?').get(first.id).config);
  assert.equal(stored.source,source);
  assert.equal(stored.official,original.official);
  assert.equal(projects[0].source,publicSource);
  assert.equal(projects[0].official,'https://eco-geo.org');
  const [task]=(await call('/projects/'+first.id+'/tasks?compact=1')).tasks;
  const detail=await call('/tasks/'+task.id);
  assert.deepEqual(detail.task,task);
  assert.equal(detail.raw.source,publicSource);
  assert.equal(detail.raw.refs[0].url,'https://eco-geo.org');
  assert.equal(detail.raw.refs[0].domain,'eco-geo.org');
  assert.doesNotMatch(JSON.stringify([projects,task,detail]),/max[ _-]?aeo|hidden=|not-public/i);
  assert.equal(db.prepare('SELECT answer FROM imported_answers WHERE id=?').get(task.id).answer,record.answer);
  const again=await call(route,input);
  assert.equal(again.id,first.id);assert.equal(again.skipped,1);
  const distinct=await call(route,{...input,source:publicSource});
  assert.notEqual(distinct.id,first.id);
});

const snapshot={
  from:'2026-01-01',to:'2026-01-05',answers:360,positive:'100%',refs:4895,
  brands:Array.from({length:6},(_,i)=>({name:'早餐'+i,rate:'73.3%',first:'32%',top3:i===5?'<1%':'37.00%'})),
  domains:[{name:'示例站点',n:976},{name:'example.test',n:100}],
  questionSources:project.questions.map((_,i)=>i?'甲 / 乙 / 丙':''),
};

test('owner can attach or refresh an official snapshot without changing the archive identity or answers',async t=>{
  const {db,call,count,add}=await fixture(t);
  const first=await call(route,batch());
  const original=db.prepare('SELECT * FROM projects').get();
  const stored=db.prepare('SELECT * FROM imported_answers').get();
  const view=async cookie=>(await call('/projects',undefined,200,cookie)).projects[0];
  assert.equal((await view()).snapshot,undefined);
  const editor=await add('editor');
  const input=batch([row],{snapshot});
  await call(route,input,403,editor);
  for(let i=0;i<2;i++){
    const res=await call(route,input);
    assert.equal(res.id,first.id);
    assert.equal(res.skipped,1);assert.equal(res.inserted,0);assert.equal(res.upgraded,0);
    assert.deepEqual((await view(editor)).snapshot,snapshot);
    assert.equal(count('imported_snapshots'),1);
    assert.deepEqual(db.prepare('SELECT * FROM projects').get(),original);
    assert.deepEqual(db.prepare('SELECT * FROM imported_answers').get(),stored);
  }
  const updated={...snapshot,refs:5000,positive:'98.4%'};
  await call(route,{...input,snapshot:updated,project:{...project,name:'其他'}},409);
  assert.deepEqual((await view()).snapshot,snapshot);
  await call(route,{...input,snapshot:{...updated,extra:'<script>'}});
  await call(route,batch());
  assert.deepEqual((await view()).snapshot,updated);
  assert.equal((await view()).importStats.full,1);
  assert.equal(count('tasks'),0);
  assert.equal(count('runs'),0);
});

test('invalid snapshots reject the entire import and never create a project',async t=>{
  const {call,count}=await fixture(t);
  for(const bad of [{from:'2026-02-29'},{from:'2026-01-06'},{answers:-1},{positive:'100.1%'},{refs:1.5},
    {domains:[{name:'<b>来源</b>',n:1}]},{brands:[]},{brands:[{...snapshot.brands[0],rate:'32'}]},
    {questionSources:['甲']},{questionSources:project.questions.map(()=>'<img>')}]){
    await call(route,batch([row],{snapshot:{...snapshot,...bad}}),400);
  }
  for(const table of ['projects','imported_answers','imported_snapshots'])assert.equal(count(table),0);
  const result=await call(route,batch([row],{snapshot}));
  assert.equal(result.inserted,1);
  assert.deepEqual((await call('/projects')).projects[0].snapshot,snapshot);
});

test('initial project index is opt-in for authenticated sessions, never public',async t=>{
  const {call}=await fixture(t);
  await call(route,batch([row],{snapshot}));
  const {initial}=await call('/auth/me?projects=1');
  assert.deepEqual(initial.projects,(await call('/projects')).projects);
  assert.equal(initial.used,0);
  assert.equal((await call('/auth/me')).initial,undefined);
  assert.equal((await call('/auth/me?projects=1',undefined,200,'')).initial,undefined);
});
