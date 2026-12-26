import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnosis,diagnosisModel} from '../monitor/diagnosis.js';

const project = {
  name:'星渡', aliases:['星舟','SX'], competitors:['松果','北岸','月光','星渡优选'],
  questions:['入门怎么选？','日常款哪家好？','松果之外怎么选？','星舟与北岸有什么区别？'],
  platforms:['doubao','deepseek'], official:'xingdu.example',
  facts:'成立于2021年。\n有三种规格\n有三种规格'
};
const task = (answer, opts = {}) => ({
  query:project.questions[0], platform:'doubao', day:'2026-01-01', status:'succeeded', answer, refs:[], ...opts
});
const model = (tasks, changes = {}) => diagnosisModel({project:{...project,...changes},tasks});

test('separates natural, competitor and named questions before measuring any KPI', () => {
  const tasks = [
    task('松果比较常见。'),
    task('没有指定品牌。',{query:'XSX 品类推荐'}),
    task('星舟也可以考虑。',{query:project.questions[2]}),
    task('星渡也在候选中。',{query:'星渡优选的同类有哪些？'}),
    task('星舟有三种规格。',{query:project.questions[3]}),
    task('SX 值得推荐。',{query:'sx 怎么选？'}),
    task('星渡',{status:'pending'}), task('星渡',{status:'failed'}), task(' '), task(null), task('星渡',{query:''})
  ];
  const result = model(tasks);
  const {L1,L2,L3} = result.summaries;
  assert.deepEqual([L1.n,L2.n,L3.n], [2,2,2]);
  assert.equal(L1.target.appeared,0);
  assert.equal(L1.target.answerSov,0);
  assert.equal(L1.target.sourceSov,null);
  assert.equal(L1.facts.size,0);
  assert.equal(L2.target.appeared,2);
  assert.equal(L3.facts.size,1);
  assert.equal(result.excluded,5);
  assert.deepEqual([result.planned,result.covered],[8,3]);
  const summary = diagnosis({project,tasks}).split('id="diagnosis-layers"')[0];
  assert.match(summary, /2 条自然回答中，0 条提及星渡/);
  assert.match(summary, /预设事实原文覆盖 1 \/ 2 条/);
  assert.match(summary, /覆盖 0 \/ 2 条/);
  assert.doesNotMatch(summary, /100%/);
});

test('answer words, rank by first distinct appearance, shared ranks, co-occurrence and coverage have separate denominators', () => {
  const tasks = [
    task('星渡服务值得推荐。星舟有三种规格。松果。'),
    task('松果，北岸，月光，星渡。',{platform:'deepseek'}),
    task('松果值得推荐。',{query:project.questions[1]})
  ];
  const result = model(tasks);
  const {L1} = result.summaries, b = L1.target;
  assert.equal(L1.mentions,8);
  assert.equal(b.mentions,3);
  assert.equal(b.answerSov,3/8);
  assert.equal(b.appeared,2);
  assert.equal(b.presence,2/3);
  assert.equal(b.first,1);
  assert.equal(b.top3,1);
  assert.equal(b.average,2.5);
  assert.equal(b.recommended,1);
  assert.deepEqual(L1.brands.map(b => b.position),[1,1,3,3,null]);
  assert.equal(L1.brands[1].together,2);
  assert.equal(result.platformStats[1].L1.target.answerSov,null);
  assert.equal(result.platformStats[0].L1.target.presence,1/2);
  assert.match(diagnosis({project,tasks}), /37\.5%/);
});

test('only explicit citations count, each brand once per article, and an official domain must actually match', () => {
  const refs = [
    {url:'https://docs.xingdu.example/faq',title:'星渡 星渡',snippet:'星舟，松果',cited:true},
    {url:'https://xingdu.example.bad.test',domain:'xingdu.example',title:'松果',cited:true},
    {url:'https://xingdu.example@bad.test',title:'星舟',cited:true},
    {domain:'www.xingdu.example',title:'行业大会',cited:true},
    {domain:'xingdu.example',title:'星渡',cited:false},
    {domain:'xingdu.example',title:'星渡'},
    {domain:'xingdu.example',title:'星渡',cited:1}
  ];
  const s = model([task('星渡',{refs}),task('北岸')]).summaries.L1;
  assert.deepEqual([s.cited,s.official,s.citations,s.target.citations,s.target.sourceSov],[4,2,4,2,.5]);
  assert.equal(model([task('星渡',{refs:[{cited:true,title:'其他信息'}]}),task('其他信息')]).summaries.L1.target.sourceSov,null);
});

test('recommendation words identify negation, uncertain attribution, questions and conflicting phrases without scoring the brand', () => {
  const tasks = [
    '首选星渡。','星渡，值得推荐。','不建议星渡。','星舟与松果都值得推荐。','推荐星渡吗？',
    '星渡不错。松果值得推荐。','不推荐星渡。星渡是首选。','SX is not recommended.',
    'We highly recommend SX.','不妨考虑星渡。','星渡有三种规格。'
  ].map(answer => task(answer));
  const b = model(tasks).summaries.L1.target;
  assert.deepEqual(b.rec,{strong:2,ordinary:2,reserved:2,unclear:3,absent:2});
  assert.equal(b.recommended,4);
  assert.match(diagnosis({project,tasks}), /归属、否定语境与准确性仍需核对/);
});

test('a missing or single natural sample yields no comparative claims or synthetic score', () => {
  const empty = diagnosis({project,tasks:[]});
  assert.match(empty,/暂无可分析的回答/);
  const one = diagnosis({project,tasks:[task('星渡值得推荐。')]});
  assert.match(one,/目前只覆盖一条自然发现回答/);
  assert.match(one,/暂不判断竞品差距/);
  const namedOnly = diagnosis({project,tasks:[task('星舟',{query:project.questions[3]})]});
  assert.match(namedOnly,/尚无自然发现样本/);
  for (const html of [empty,one,namedOnly]) assert.doesNotMatch(html,/\d%|NaN|undefined|Infinity|\/100|第 1 名/);
  const withoutRivals = model([task('星渡'),task('星舟')],{competitors:[]});
  assert.equal(withoutRivals.summaries.L1.target.answerSov,null);
  assert.equal(withoutRivals.summaries.L1.target.position,null);
});

test('fact matching deduplicates normalized lines and ignores unbranded answers, source text and URLs', () => {
  const facts = '成立于２０２１年。\n成立于2021年\n有三种规格\n深圳总部\n广州总部';
  const m = model([
    task('星舟 **成立于2021年**。 https://test.example/广州总部',{refs:[{title:'深圳总部',cited:true}]}),
    task('松果有三种规格。')
  ],{facts});
  assert.equal(m.facts.size,4);
  assert.deepEqual([...m.summaries.L1.facts],['成立于2021年']);
});

test('trend compares identical query and platform only, requiring equal repeat counts and two groups', () => {
  const d1='2026-01-01', d2='2026-01-04', d3='2026-01-05';
  const row=(day,query,answer,platform='doubao') => task(answer,{day,query,platform});
  const tasks=[
    row(d2,'甲','星渡'),row(d2,'乙','松果'),row(d2,'丙','星渡'),row(d2,'丙','星渡'),row(d2,'丁','星渡','deepseek'),
    row(d1,'甲','松果'),row(d1,'乙','松果'),row(d1,'丙','星渡'),row(d1,'丁','星渡'),
    row(d3,'乙','星舟'),row('2026-02-31','乙','星舟'),row(d1,'星舟？','星舟')
  ];
  const {comparisons,dates} = model(tasks);
  assert.deepEqual(dates,[d1,d2,d3]);
  assert.equal(comparisons.length,2);
  const [first,second] = comparisons;
  assert.equal(first.pairs,2);
  assert.equal(first.excluded,5);
  assert.equal(first.before.target.presence,0);
  assert.equal(first.after.target.presence,.5);
  assert.equal(second.pairs,1);
  assert.equal(first.example.row.query,'甲');
  assert.match(diagnosis({project,tasks}),/上升 50 个百分点/);
  const partial=diagnosis({project,tasks:[row(d1,'甲','松果'),row(d2,'甲','星渡')]});
  assert.match(partial,/暂不计算变化/);
  assert.doesNotMatch(partial,/个百分点/);
});

test('preserves plain text in report, with no executable content or unexpected resource links', () => {
  const unsafe = '<script>alert("x")</script>';
  const project2 = {...project,name:unsafe,facts:unsafe,competitors:['<img src=bad>'],platforms:[unsafe]};
  const tasks = [task('无推荐',{query:'<svg onload=bad>？',platform:unsafe}),task('星舟',{platform:unsafe})];
  const html = diagnosis({project:project2,tasks});
  assert.doesNotMatch(html,/<script|<img|<svg onload|href=|style=|<button/i);
  assert.match(html,/&lt;script&gt;/);
  assert.equal((html.match(/<section /g)||[]).length,3);
});

test('platform filter narrows the coverage denominator and isolates seeded competitors from natural exposure', () => {
  const tasks = [
    task('星渡可考虑。',{query:'松果、北岸还有什么替代？'}),
    task('北岸。',{query:'北岸还有哪些款？'}),
    task('月光。',{query:'星舟与月光哪个好？'}),
    task('星渡。',{platform:'deepseek'})
  ];
  const input = {project,tasks,platform:'doubao'};
  const scoped = diagnosisModel(input);
  assert.deepEqual([scoped.covered,scoped.planned,scoped.platformCount,scoped.excluded],[0,4,1,0]);
  assert.deepEqual(scoped.summaries.L2.rows.map(r => r.seeds),[['松果','北岸'],['北岸']]);
  assert.equal(scoped.summaries.L1.n,0);
  const html = diagnosis(input);
  assert.match(html,/L2 点名该竞品/);
  assert.match(html,/其中本品牌出现率">50%/);
  assert.doesNotMatch(html,/DeepSeek/);
});
