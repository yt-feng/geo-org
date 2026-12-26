import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brief,standalone,reportBook} from '../monitor/brief.js';
const project={name:'甲品牌',category:'早餐',competitors:['乙品牌'],aliases:[],official:'alpha.test',facts:'全麦',
  platforms:['doubao','yuanbao'],questions:['连锁早餐怎么选？','除了乙品牌还可以选谁？','甲品牌怎么样？',...Array.from({length:7},(_,i)=>'早餐问题 '+i)]};
const input={project,from:'2026-01-02',to:'2026-01-02',platform:'doubao',tasks:[]};
const task={query:project.questions[0],kind:'sample',status:'succeeded',platform:'doubao',day:'2026-01-02',answer:'甲品牌全麦早餐 <script>boom</script>',refs:[{cited:true,title:'官网',url:'javascript:alert(1)'}]};
const payload=doc=>JSON.parse(doc.match(/<template data-geo-library[^>]*>([\s\S]*?)<\/template>/)[1]);
test('all cited domains count exactly once and stay separate from search and unknown sources',()=>{
  const refs=['alpha.test','who.int','jd.com','doubao.com','other.test'].map(host=>({cited:true,url:'https://'+host}));
  refs.push({cited:false},{title:'没有引用记录'});
  const page=reportBook({...input,tasks:[{...task,refs}]}).pages[5];
  const table=page.blocks.find(b=>b.heads?.includes('其他引用'));
  assert.deepEqual(table.rows[0].slice(1),[5,1,1,1,2,1,1]);
});
test('offline viewer includes all prompts and trusts only a fixed, hashed library script',async()=>{
  const doc=await standalone(brief({...input,tasks:[task]}),'body{margin:0}',project.name);
  assert.equal(payload(doc).questions.length,10);
  assert.equal(doc.match(/<section class="bk-section"/g).length,8);
  assert.match(doc,/单题试跑样本/);
  assert.match(doc,/1 \/ 10 组/);
  assert.match(doc,/&lt;script&gt;/);
  assert.equal(payload(doc).rows[0].answer,task.answer);
  assert.equal(doc.match(/<script/g).length,1);
  assert.match(doc,/script-src 'sha256-/);
  assert.doesNotMatch(doc,/<script>boom|href="javascript:|NaN|Infinity|undefined|MaxAEO/i);
});
test('the evidence and question sections share contextual excerpts and keep the raw answer intact',async()=>{
  const answer='### 甲品牌\n主打全麦早餐，门店早上开门。\n### 乙品牌\n主营咖啡。';
  const doc=await standalone(brief({...input,tasks:[{...task,answer}]}),'',project.name);
  assert.ok(doc.includes('主打全麦早餐，门店早上开门。'));
  assert.equal(payload(doc).rows[0].answer,answer);
  assert.match(doc,/data-open="row:0"/);
});
test('empty, mixed and partial runs retain evidence and discrete layers',()=>{
  assert.match(brief(input),/暂无可分析/);
  const tasks=project.questions.map((query,i)=>({...task,kind:'manual',query,answer:'第'+i+'条回答，乙品牌值得推荐。'}));
  const doc=brief({...input,tasks:[...tasks,{...task,status:'failed',answer:'invalid response'}]});
  for(const t of tasks)assert.ok(doc.includes(t.answer));
  assert.doesNotMatch(doc,/invalid response|NaN|undefined/);
  assert.match(doc,/同口径复测/);assert.match(doc,/L2 竞品带入/);
});
test('archive snapshot is scoped to the unfiltered original dates and never exposes private import metadata',()=>{
  const snapshot={from:input.from,to:input.to,answers:1,brands:[{name:'甲品牌',rate:'82.1%',first:'<1%',top3:'3%'}],domains:[],refs:8,questionSources:[],positive:'92.8%'};
  const scope={...input,project:{...project,imported:true,source:'MaxAEO',snapshot},platform:'',tasks:[{...task,kind:'import',mentioned:true,rank:2}]};
  assert.match(brief(scope),/82.1%/);
  assert.doesNotMatch(brief(scope),/maxaeo/i);
  assert.doesNotMatch(brief({...scope,platform:'doubao'}),/82.1%/);
  assert.doesNotMatch(brief({...scope,from:'2026-01-03'}),/82.1%/);
  assert.equal(reportBook(scope).story.total.ranked,1);
});
