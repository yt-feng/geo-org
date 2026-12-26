import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyLayer, createInspector, inspectAnswer } from '../monitor/metrics.js';
import { analyzeReports, reportPage, bindReports } from '../monitor/reports.js';

const project = {
  name: '青禾', aliases: ['QH','青禾咖啡'], competitors: ['麦芽','青禾店','Bar+','阿山','东阁'],
  questions: ['哪款适合早餐？','哪种最方便？','选青禾还是麦芽？'],
};
const common = {platform:'doubao', query:project.questions[0], day:'2026-12-01', status:'succeeded'};
const tasks = [
  {...common,id:'a',answer:'麦芽。青禾咖啡口碑好，值得推荐。QH 也有线上门店。',refs:[
    {url:'https://www.example.org/1',title:'青禾和麦芽',snippet:'青禾的产品说明',cited:true},
    {url:'https://example.org/1',title:'青禾',cited:false},
    {url:'https://example.org/2',title:'青禾'}
  ]},
  {...common,id:'b',answer:'不推荐青禾，价格偏贵。',platform:'deepseek',day:'2026-12-03'},
  {...common,id:'c',answer:'麦芽、阿山和青禾店都在这里。',query:project.questions[1]},
  {...common,id:'d',answer:'青禾不错',query:project.questions[1],platform:'qianwen',status:'failed'},
  {...common,id:'e',answer:'   ',platform:'qianwen'},
  {...common,id:'f',answer:'青禾',status:'running'},
  {...common,id:'g',status:'canceled'},
];
const views = ['overview','mentions','brands','sentiment','citations'];

test('layers are based on the question, aliases and tracked competitors',()=>{
  assert.equal(classifyLayer(project,'哪款适合早餐？'),'L1');
  assert.equal(classifyLayer(project,'除了麦芽呢？'),'L2');
  assert.equal(classifyLayer(project,'青禾店怎么样？'),'L2');
  assert.equal(classifyLayer(project,'有没有 BAR+ 的替代品？'),'L2');
  assert.equal(classifyLayer(project,'青禾和麦芽哪个好？'),'L3');
  assert.equal(classifyLayer(project,'ＱＨ怎么样？'),'L3');
  assert.equal(classifyLayer(project,'AAQH3'),'L1');
  assert.equal(classifyLayer({name:'(.+?)'},'哪款好'),'L1');
  assert.equal(classifyLayer({name:'(.+?)'},'(.+?)'),'L3');
});

test('mentions, first occurrence and explicitly cited references use distinct counts',()=>{
  const {brands,sentiment} = inspectAnswer(project,tasks[0]);
  assert.deepEqual(brands[0],{name:'青禾',mentions:2,rank:2,sourceHits:1});
  assert.deepEqual(brands[1],{name:'麦芽',mentions:1,rank:1,sourceHits:1});
  assert.deepEqual(brands[2],{name:'青禾店',mentions:0,rank:null,sourceHits:0});
  assert.equal(sentiment,'positive');
  const {inspect} = createInspector(project);
  const hit = inspect({answer:'**麦芽**、阿山、Bar+、东阁、青禾店、青禾、青禾。'});
  assert.equal(hit.rank,6);
  assert.equal(hit.brands[0].mentions,2);
  assert.equal(hit.tone,'neutral');
  assert.equal(inspectAnswer(project,{answer:'[参考资料](https://site.org/QH)'}).sentiment,'unmentioned');
  assert.equal(inspectAnswer(project,{answer:'QH is not recommended.'}).sentiment,'negative');
  assert.equal(inspectAnswer(project,{answer:'青禾不稳定。麦芽值得推荐。'}).sentiment,'negative');
});

test('aggregate excludes failed, canceled, pending and blank answers, preserves empty slices',()=>{
  const {target,platforms,days,questions,rows,toneCounts,sourceCounts,domains} = analyzeReports({project,tasks});
  assert.equal(rows.length,3);
  assert.equal(target.mentions,2);
  assert.equal(target.rate,2/3);
  assert.equal(target.answerHits,3);
  assert.equal(target.answerShare,3/7);
  assert.equal(target.sourceShare,1/2);
  assert.equal(target.first,1/3);
  assert.equal(target.top3,2/3);
  assert.equal(target.average,1.5);
  assert.equal(target.position,1);
  assert.deepEqual(days.map(d=>d.name), ['2026-12-01','2026-12-03']);
  assert.equal(questions.length,2);
  assert.equal(questions[1].rate,0);
  assert.equal(platforms.find(p=>p.name==='qianwen').rate,null);
  assert.deepEqual(toneCounts,{positive:1,neutral:0,negative:1});
  assert.deepEqual(sourceCounts,{cited:1,unknown:1,found:1});
  assert.deepEqual(domains,[{name:'example.org',count:3}]);
});

test('empty samples and single responses are explicit, trends skip missing dates',()=>{
  for (const view of views) {
    const page = reportPage({view,project,tasks:tasks.slice(3)});
    assert.match(page,/暂无有效回答/);
    assert.doesNotMatch(page,/data-print|0%|NaN|undefined/);
  }
  const single = reportPage({view:'overview',project,tasks:[tasks[2]]});
  assert.match(single,/当前只有一条有效回答/);
  assert.doesNotMatch(single,/对照它的入选理由|<polyline/);
  assert.match(single,/暂无情感样本/);
  const page = reportPage({view:'overview',project,tasks,layer:'L1'});
  assert.match(page,/L1 自然发现/);
  assert.match(page,/3 \/ 7 条有效回答/);
  assert.match(page,/<polyline/);
  assert.doesNotMatch(page,/2026-12-02/);
  assert.match(page,/data-print/);
  for (const sub of views.slice(1)) assert.ok(page.includes('data-view="'+sub+'"'));
  assert.match(reportPage({view:'mentions',project,tasks}),/data-eg-query/);
  assert.match(reportPage({view:'brands',project,tasks}),/回答份额/);
  assert.match(reportPage({view:'sentiment',project,tasks}),/价格与性价比/);
  assert.match(reportPage({view:'citations',project,tasks}),/data-eg-sources/);
});

test('all dynamic fields are escaped, only HTTP(S) links without embedded credentials are rendered',()=>{
  const unsafe = '"><script>bad()</script><b>';
  const evil = {...common,query:unsafe,id:unsafe,answer:'青禾'+unsafe,platform:unsafe,refs:[
    {title:unsafe,url:'javascript:bad()'},{url:'data:text/html,unsafe',domain:unsafe},{url:'https://user:pass@invalid/'},
    {title:unsafe,url:'https://example.org/?a=1&b=2'}
  ]};
  for (const view of views) {
    const out = reportPage({view,project:{...project,competitors:[unsafe]},tasks:[evil,tasks[0]]});
    assert.doesNotMatch(out,/<script|href="javascript|href="data|user:pass@|undefined|NaN/);
    if (view==='citations') {
      assert.match(out,/https:\/\/example.org\/\?a=1&amp;b=2/);
      assert.match(out,/rel="noopener noreferrer"/);
    }
  }
});

test('drill down, query search and paging work without changing aggregate denominators',()=>{
  const model = {view:'mentions',project,tasks:Array.from({length:12},(_,i)=>({...tasks[i%2],id:'case-'+i}))};
  const handlers = {};
  const fields = ['query','keyword','platform','presence'].map(egFilter=>({dataset:{egFilter},value:'',matches:s=>s==='[data-eg-filter]'}));
  const list = {closest:()=>null};
  const report = {dataset:{},querySelector:()=>list,querySelectorAll:()=>fields,addEventListener:(k,fn)=>{handlers[k]=fn;}};
  bindReports({querySelector:()=>report},model);
  fields[1].value='早餐';
  handlers.input({target:fields[1]});
  assert.match(list.innerHTML,/共 12 条回答/);
  assert.equal((list.innerHTML.match(/data-detail=/g)||[]).length,10);
  const click = (attribute,dataset)=>handlers.click({target:{closest:()=>({dataset,hasAttribute:s=>s===attribute})}});
  click('data-eg-step',{egStep:'1'});
  assert.equal((list.innerHTML.match(/data-detail=/g)||[]).length,2);
  fields[2].value='deepseek';
  handlers.input({target:fields[2]});
  assert.match(list.innerHTML,/共 6 条回答/);
  fields[1].value='无此查询';
  handlers.input({target:fields[1]});
  assert.match(list.innerHTML,/没有符合条件/);
  click('data-eg-query',{egQuery:common.query});
  assert.match(list.innerHTML,/共 12 条回答/);
});

test('source areas cover all observations, truncation and insufficient comparison samples are explicit',()=>{
  const refs=Array.from({length:16},(_,i)=>({url:'https://site'+i+'.example.test/path',title:'来源'+i,cited:i%2===0}));
  const input={project,tasks:[{...tasks[0],refs,large:1}]};
  const html=reportPage({...input,view:'citations'});
  const map=html.match(/<svg class="eg-source-map"[^>]*>(.*?)<\/svg>/s)?.[1];
  assert.ok(map);
  assert.match(map,/其他来源/);
  const areas=[...map.matchAll(/width="([\d.]+)" height="([\d.]+)"/g)].map(m=>Number(m[1])*Number(m[2]));
  assert.equal(areas.length,11);
  assert.ok(Math.abs(areas.reduce((a,b)=>a+b)-450*194)<0.1);
  assert.match(html,/正文或信源过长/);
  assert.equal(analyzeReports(input).target.position,null);
  assert.equal(analyzeReports(input).target.answerShare,null);
  const noPeers=analyzeReports({project:{...project,competitors:[]},tasks});
  assert.equal(noPeers.target.sourceShare,null);
  assert.equal(noPeers.target.rate,1);
});
