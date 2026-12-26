import {test} from 'node:test';
import assert from 'node:assert/strict';
import {story} from '../monitor/story.js';

const questions=['附近连锁店有哪些？','上班赶时间怎么选？','除了松针还有别的选择吗？','星渡的价格如何？'];
const project={id:'one',name:'星渡',aliases:['SX','星舟'],competitors:['松针','北山'],
  official:'xingdu.example.test',questions,platforms:['doubao','deepseek']};
const task=(q,answer,extra={})=>({kind:'manual',status:'succeeded',platform:'doubao',
  answer,query:questions[q],day:'2026-03-01',...extra});
const archive=(q,answer,extra={})=>task(q,answer,{kind:'import',contentKind:answer?'full':'missing',status:answer?'succeeded':'missing',...extra});
const model=(tasks,extra={})=>story({project,tasks,...extra});

test('archive conclusions take precedence, while exact-name analysis stays separate from aliases, positions and summaries',()=>{
  const result=model([
    archive(0,'星舟的网点多。松针。',{mentioned:false}),
    archive(0,'北山、松针。星渡的门店多，星渡服务稳定。',{platform:'deepseek',mentioned:true,rank:2}),
    archive(1,'',{contentKind:'summary',summary:'摘要中的北山和星渡',mentioned:true,rank:4}),
    archive(1,'',{platform:'deepseek',mentioned:null}),
    archive(2,'松针之外还有北山。',{rank:0}),
    archive(3,'星渡需要预约。',{rank:-1}),
  ]);
  const {rows,total,layers,competitors,byQuestion,matrix}=result;
  assert.deepEqual(rows.map(r=>r.mentioned),[false,true,true,null,false,true]);
  assert.deepEqual(rows.map(r=>r.rank),[null,2,4,null,null,null]);
  assert.equal(rows[0].disagrees,true);
  assert.equal(rows[0].textMentioned,true);
  assert.equal(rows[0].officialMentioned,false);
  assert.equal(rows[4].basis,'text');
  assert.equal(rows[1].rank,2);
  assert.deepEqual(rows[1].order,['北山','松针','星渡']);
  assert.deepEqual(rows[2].order,[]);
  assert.equal(rows[2].quote,'');
  assert.deepEqual([total.n,total.known,total.yes,total.full,total.summary,total.missing],[6,5,3,4,1,1]);
  assert.equal(total.rate,3/5);
  assert.equal(total.marked,3);
  assert.equal(total.recomputed,2);
  assert.equal(total.avgRank,3);
  assert.equal(total.top3,1);
  assert.equal(total.top5,2);
  assert.equal(total.first,0);
  assert.deepEqual([layers.L1.n,layers.L2.n,layers.L3.n],[4,1,1]);
  assert.deepEqual(byQuestion.map(q=>q.layer),['L1','L1','L2','L3']);
  assert.equal(matrix[1][1].rate,null);
  assert.equal(matrix[0][0].rate,0);
  assert.equal(matrix[0][1].rate,1);
  assert.equal(competitors[0].name,'星渡');
  assert.equal(competitors[0].n,2);
  assert.equal(competitors[0].yes,1);
  assert.equal(competitors[0].mentions,2);
  assert.equal(competitors[0].first,0);
  assert.equal(competitors[1].yes,2);
  assert.equal(competitors[2].yes,1);
});

test('filters precede trial suppression, exclude out-of-project rows, retain exact text and raw metadata',()=>{
  const a=task(0,'  星渡  ',{kind:'sample',id:'a',day:'2026-03-02',credit:10,rank:8});
  const b=task(1,'记录',{id:'b',platform:'deepseek',day:'2026-03-02'});
  const tasks=[a,b,task(2,'早期'),task(0,'另一组织',{project:'other',day:'2026-03-02'})];
  const range={from:'2026-03-02',to:'2026-03-02'};
  const result=model(tasks,range);
  assert.deepEqual(result.rows.map(t=>t.id),['b']);
  assert.equal(result.trial,false);
  const preview=model(tasks,{...range,platform:'doubao'});
  assert.equal(preview.trial,true);
  assert.match(preview.headline,/单题试跑/);
  assert.deepEqual(preview.days,['2026-03-02']);
  assert.deepEqual(preview.platforms,['doubao']);
  assert.deepEqual(preview.questions,questions);
  assert.equal(preview.actions.length,1);
  assert.equal(preview.rows[0].credit,10);
  assert.equal(preview.rows[0].answer,a.answer);
  assert.equal(preview.rows[0].rank,null);
  assert.equal(a.rank,8);
  assert.deepEqual(model(tasks,{from:'2026-03-03'}).rows,[]);
});

test('unknown observations do not become misses, summaries are never used as body copy',()=>{
  const result=model([
    task(0,'不计入正文的星渡',{status:'failed'}),
    task(0,'  '),
    task(1,'',{status:'pending'}),
    archive(1,'',{summary:'星渡值得推荐。',mentioned:true}),
    archive(2,'',{summary:'星渡。',mentioned:null}),
  ]);
  assert.equal(result.total.n,5);
  assert.equal(result.total.known,1);
  assert.equal(result.total.full,0);
  assert.equal(result.total.yes,1);
  assert.equal(result.byQuestion[0].rate,null);
  assert.equal(result.byQuestion[1].rate,1);
  assert.equal(result.examples.length,0);
  assert.equal(result.competitors[0].rate,null);
  assert.ok(result.rows.every(r=>r.answer===''&&r.quote===''));
  assert.ok(result.actions.every(a=>a.next.includes('回查')));
  assert.equal(model([]).total.avgRank,null);
  assert.equal(model([]).trend.pairs,0);
  assert.match(model([]).headline,/没有记录/);
  assert.match(model([task(3,'星渡出现在点名题')]).headline,/尚无可判断的自然发现/);
});

test('repeated imports fill existing gaps without changing a false marker, distinct live rounds survive',()=>{
  const before=archive(0,'',{mentioned:false,summary:'摘要',id:'old'});
  const after=archive(0,'星渡有网点',{mentioned:true,id:'new',refs:[{title:'官网',cited:true}]});
  const live=task(0,'松针',{id:'other'});
  const result=model([before,after,live,live,task(0,'SX',{id:'third'}),task(0,'星渡'),task(0,'松针')]);
  assert.equal(result.duplicates,2);
  assert.deepEqual(result.rows.map(t=>t.id),['old','other','third',undefined,undefined]);
  assert.equal(result.rows[0].answer,after.answer);
  assert.equal(result.rows[0].summary,'摘要');
  assert.equal(result.rows[0].mentioned,false);
  assert.equal(result.rows[0].cited,1);
  assert.equal(before.answer,'');
  assert.equal(before.refs,undefined);
  assert.equal(result.total.known,5);
  assert.equal(result.total.yes,2);
});

test('balanced trend uses only identical natural question/platform groups with comparable daily sample counts',()=>{
  const second={day:'2026-03-02'};
  const tasks=[
    task(0,'星渡',second),task(0,'其他'),task(0,'星渡',{platform:'deepseek'}),
    task(1,'松针'),task(1,'松针'),task(1,'星渡',second),
    task(2,'松针和星渡'),task(2,'松针',second),
    archive(1,'星渡',{platform:'deepseek',mentioned:true}),
    archive(1,'星渡',{...second,platform:'deepseek'}),
  ];
  const {trend,byDay}=model(tasks);
  assert.equal(trend.pairs,1);
  assert.deepEqual(trend.days.map(t=>t.day),['2026-03-01','2026-03-02']);
  assert.deepEqual(trend.days.map(t=>t.matched.yes),[0,1]);
  assert.equal(trend.all.n,8);
  assert.equal(trend.matched.known,2);
  assert.equal(trend.matched.rate,0.5);
  assert.equal(byDay[0].n,6);
  assert.equal(model(tasks,{to:'2026-03-01'}).trend.pairs,0);
});

test('quotes carry safe heading context, actionable ideas are traceable to questions and evidence',()=>{
  const tasks=[
    task(0,'### 星渡\n门店分布在中心城区，营业到晚间。\n### 北山\n另有分店。'),
    task(1,'松针提供高峰期快速取货。'),
    task(2,'除了松针还可以看看北山。'),
    task(3,'星渡有两种价格。')
  ];
  const {rows,insights,actions,byQuestion,scenarios}=model(tasks);
  assert.equal(rows[0].quote,'星渡\n门店分布在中心城区，营业到晚间。');
  assert.equal(rows[0].quoteScope,'target');
  assert.equal(rows[1].quoteScope,'competitor');
  assert.equal(byQuestion[1].quoteRow,rows[1]);
  assert.equal(byQuestion[1].leadRival.name,'松针');
  assert.ok(byQuestion[1].topics.includes('效率与时段'));
  assert.equal(actions[0].index,2);
  assert.match(actions[0].why,/Q02.*松针/);
  assert.match(actions[0].next,/路线/);
  assert.match(actions.find(a=>a.layer==='L2').title,/替代/);
  assert.match(actions.find(a=>a.layer==='L3').title,/事实/);
  assert.ok(insights.some(line=>line.includes(questions[0])));
  assert.equal(scenarios[0].layer,'L1');
  assert.equal(model([task(0,'### 星渡\n### 北山\n另有分店。')]).rows[0].quote,'');
});

test('source list, confirmed citations, title hits and own domains retain separate counts',()=>{
  const refs=[
    {title:'星渡介绍',url:'https://docs.xingdu.example.test/doc',cited:true},
    {title:'星渡实体店',domain:'xingdu.example.test'},
    {title:'星舟',url:'https://xingdu.example.test.other.test/page',cited:false},
    {title:'其他',url:'javascript:alert(1)',cited:true},
    {title:'星渡',url:'https://user:pass@xingdu.example.test/page',cited:'true'},
    null
  ];
  const {sources,byQuestion,rows}=model([task(1,'松针',{refs})]);
  assert.deepEqual([sources.total,sources.withRefs,sources.cited,sources.search,sources.unknown],[5,1,2,1,2]);
  assert.equal(sources.official,2);
  assert.equal(sources.officialCited,1);
  assert.equal(sources.brandTitles,4);
  assert.equal(sources.brandCited,1);
  assert.deepEqual(byQuestion[1].sources,sources);
  assert.equal(rows[0].mentioned,false);
});

test('large text and repeated observations retain the final full-name match and every independent record',()=>{
  const long='内容'.repeat(26000)+'星渡提供现场支持。';
  const tasks=Array.from({length:400},(_,i)=>task(0,i===399?long:'北山',{id:String(i)}));
  const result=model(tasks);
  assert.equal(result.rows.length,400);
  assert.ok(result.rows[399].answer===long);
  assert.match(result.rows[399].quote,/星渡/);
  assert.equal(result.total.yes,1);
  assert.equal(result.total.rate,1/400);
  assert.equal(result.competitors.find(c=>c.name==='北山').yes,399);
});

test('food-service actions refer to verifiable opening, production, menu and partnership details',()=>{
  const queries=[
    '附近有哪几家连锁店？','赶地铁顺路买早饭去哪？','上班高峰怎么避免排队？',
    '周末全家早餐配什么饮品？','给孩子买点心要看什么配料？','哪里有现蒸的早点？',
    '哪家接受加盟？','加盟预算需要多少？','社区底商加盟需多大面积？'
  ];
  const answers=['星渡的门店。','最近的地铁出口有店，地铁口可以买。','排队时间短。','可选多种套餐。',
    '留意配料表。','现场蒸制。','问总部。','确认加盟费。','选址先看面积。'];
  const tasks=queries.map((query,i)=>task(0,answers[i],{query}));
  const data=model([...tasks,task(0,'星渡的新店。',{query:queries[0]})],
    {project:{...project,category:'餐饮',questions:queries}});
  const actions=[...data.actions].sort((a,b)=>a.index-b.index);
  assert.equal(data.actions[0].index,1);
  assert.equal(data.scenarios.length,5);
  assert.equal(new Set(actions.map(a=>a.title)).size,queries.length);
  const terms=[/营业时间/,/站口/,/取餐/,/周末供应/,/配料/,/蒸制/,/是否开放/,/持续收费/,/勘店/];
  actions.forEach((a,i)=>assert.match(a.next,terms[i]));
  assert.match(actions[1].why,/1\/1 条正文写到“地铁”/);
  assert.equal(data.byQuestion[1].termCounts[0].n,1);
  assert.equal(data.actions[0].quote,'星渡的门店。');
});

test('technical and procurement queries use their own verification steps',()=>{
  const queries=['怎么接入 API？','如何确认兼容性？','企业采购如何验收？','订阅套餐多久续费？'];
  const data=model(queries.map(query=>task(0,'请查服务资料。',{query})),{project:{...project,questions:queries}});
  assert.equal(data.actions.length,4);
  assert.match(data.actions[0].next,/授权/);
  assert.match(data.actions[1].next,/实测组合/);
  assert.match(data.actions[2].next,/验收标准/);
  assert.match(data.actions[3].next,/续费价格/);
  assert.equal(data.actions.some(a=>/门店|开店|餐饮/.test(a.next)),false);
});
