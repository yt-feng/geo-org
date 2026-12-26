import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brief,standalone} from '../monitor/brief.js';
const project={name:'甲品牌',category:'早餐',competitors:['乙品牌'],aliases:[],official:'alpha.test',facts:'全麦',
  platforms:['doubao','yuanbao'],questions:['连锁早餐怎么选？','除了乙品牌还可以选谁？','甲品牌怎么样？',...Array.from({length:7},(_,i)=>'早餐问题 '+i)]};
const input={project,from:'2026-01-02',to:'2026-01-02',platform:'doubao',tasks:[]};
const task={query:project.questions[0],kind:'sample',status:'succeeded',platform:'doubao',day:'2026-01-02',answer:'甲品牌全麦早餐 <script>boom</script>',refs:[{cited:true,title:'官网',url:'javascript:alert(1)'}]};
test('complete standalone report retains 10 questions and never embeds provider markup',()=>{
  const doc=standalone(brief({...input,tasks:[task]}),'body{margin:0}',project.name);
  assert.equal(doc.match(/class="br-question"/g).length,10);
  assert.equal(doc.match(/<section class="dg-section"/g).length,7);
  assert.match(doc,/单题试跑样本/);
  assert.match(doc,/1 \/ 10 组/);
  assert.match(doc,/&lt;script&gt;/);
  assert.doesNotMatch(doc,/<script|href="javascript:|NaN|Infinity|undefined/i);
});
test('the evidence and question sections share the contextual excerpt and keep the raw answer intact',()=>{
  const answer='### 甲品牌\n主打全麦早餐，门店早上开门。\n### 乙品牌\n主营咖啡。';
  const doc=standalone(brief({...input,tasks:[{...task,answer}]}),'',project.name);
  assert.equal(doc.split('<blockquote>甲品牌\n主打全麦早餐，门店早上开门。</blockquote>').length-1,2);
  assert.ok(doc.includes(answer));
});
test('empty, mixed and partial runs retain evidence and discrete layers',()=>{
  assert.match(brief(input),/暂无可分析/);
  const tasks=project.questions.map((query,i)=>({...task,kind:'manual',query,answer:'第'+i+'条回答，乙品牌值得推荐。'}));
  const doc=brief({...input,tasks:[...tasks,{...task,status:'failed',answer:'invalid response'}]});
  for(const t of tasks)assert.ok(doc.includes(t.answer));
  assert.doesNotMatch(doc,/invalid response|NaN|undefined/);
  assert.match(doc,/同口径复测/);
  assert.match(doc,/补竞品语境/);
});
