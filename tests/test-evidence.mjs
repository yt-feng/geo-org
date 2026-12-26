import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidence,evidenceModel} from '../monitor/evidence.js';

const questions = ['如何判断需求？','有哪几个品牌值得推荐？','与云朵相比有什么区别？',
  '晨风的资质如何核验？','晨风在哪里购买？','售后有什么保障？'];
const project = {
  name:'晨风',aliases:['CF'],competitors:['云朵'],official:'https://www.cf.example.test/about',
  facts:'在东城设有门店。\n每周营业七天\n每周营业七天',questions,platforms:['doubao','deepseek']
};
const row=(q,answer,refs=[],platform='doubao')=>({
  query:questions[q],status:'succeeded',day:'2026-01-03',platform,answer,refs
});
const cited=(domain,title='文章')=>({title,url:'https://'+domain+'/a',cited:true});
const tasks=[
  row(0,'推荐晨风，价格实惠，服务方便。晨风在东城设有门店。',[
    cited('docs.cf.example.test','产品说明'),cited('cf.example.test.evil.test'),
    cited('gov.cn'),cited('abc.edu.cn'),cited('news.cn'),cited('item.jd.com'),cited('www.zhihu.com'),
    cited('www.doubao.com'),{...cited('cf.example.test'),cited:false},{domain:'cf.example.test'}
  ]),
  row(1,'云朵的价格合理。',[cited('www.news.cn','云朵的价格与服务')],'deepseek'),
  row(2,'晨风与云朵都获得权威认证。',[cited('jd.com')]),
  row(3,'云朵最好。CF 不推荐，价格偏贵。',[cited('cf.example.test','晨风简介')]),
  row(4,'晨风保证有效，医生推荐。',[]),
  {...row(5,'CF 受到好评。',[cited('news.cn')]),status:'failed'},
  {...row(3,'这是云朵。'),status:'queued'},row(3,'  '),{...row(3,'多余'),query:''}
];

test('groups separate natural, competitor and named prompts, skip blank and failed results',()=>{
  const model=evidenceModel({project,tasks});
  const [a,b,c]=model.groups;
  assert.equal(model.site,'cf.example.test');
  assert.deepEqual(model.groups.map(g=>g.rows.length),[2,1,2]);
  assert.deepEqual(a.platforms.map(p=>p.platform),['doubao','deepseek']);
  assert.equal(b.summary.cited,1);
  assert.equal(c.summary.cited,1);
  assert.equal(c.summary.counts.own,1);
  assert.equal(model.facts.length,2);
  assert.equal(a.rows[0].matched.size,1);
  const html=evidence({project,tasks});
  assert.match(html,/id="diagnosis-sources"/);
  assert.match(html,/id="diagnosis-journey"/);
  assert.match(html,/官网只匹配 cf.example.test/);
  assert.match(html,/已引用来源的类型/);
  assert.match(html,/推荐晨风，价格实惠，服务方便。/);
  assert.doesNotMatch(html,/受到好评|这是云朵|多余|NaN|undefined|风险/);
});

test('known, unknown and search-only references are distinct, same-site URLs use domain boundaries',()=>{
  const [a]=evidenceModel({project,tasks}).groups;
  const p=a.platforms[0];
  assert.equal(p.cited,8);
  assert.equal(p.search,1);
  assert.equal(p.unknown,1);
  assert.equal(p.authority,3);
  assert.equal(p.commercial,2);
  assert.deepEqual(p.counts,{own:1,public:1,research:1,press:1,store:1,social:1,other:1,self:1});
  assert.equal(a.summary.domains[0].host,'news.cn');
  assert.equal(a.summary.domains[0].n,2);
  assert.equal(a.summary.domains.some(x=>x.host==='doubao.com'),false);
  assert.equal(a.summary.articles.some(x=>x.host==='doubao.com'),false);
  assert.equal(a.opportunity.brand,'云朵');
  assert.equal(a.opportunity.n,1);
  assert.equal(a.opportunity.ref.type,'press');
  const unchanged=evidenceModel({project,tasks:[tasks[1]]}).groups[0];
  assert.equal(unchanged.opportunity,null);
});

test('journey coverage counts questions once and never transfers named answers to L1',()=>{
  const [a,b,c]=evidenceModel({project,tasks:[...tasks,tasks[0]]}).groups;
  assert.deepEqual(a.stages[0],{stage:'需求定义',planned:1,covered:1,n:2,mentions:2});
  assert.equal(a.stages[1].mentions,0);
  assert.equal(b.stages[2].covered,1);
  assert.equal(c.stages[3].covered,1);
  assert.equal(c.stages[4].covered,1);
  assert.deepEqual(a.stages[5],{stage:'使用服务',planned:1,covered:0,n:0,mentions:0});
  assert.equal(a.stages[4].covered,0);
  const unknown=evidenceModel({project,tasks:[row(3,'CF 服务很方便。')]}).groups[0];
  assert.equal(unknown.rows.length,0);
  assert.equal(unknown.stages[0].covered,0);
});

test('target-only sentiment, reasons, exact facts and wording flags avoid attributing competitor claims',()=>{
  const [a,b,c]=evidenceModel({project,tasks}).groups;
  assert.equal(a.rows[0].tone,'positive');
  assert.ok(a.rows[0].reasons.includes('价格与预算'));
  assert.equal(a.rows[1].tone,null);
  assert.equal(b.rows[0].tone,'unclear');
  assert.ok(b.rows[0].flags.has('多品牌归属'));
  assert.equal(b.rows[0].flags.has('背书待核实'),false);
  assert.equal(c.rows[0].tone,'negative');
  assert.equal(c.rows[0].flags.has('绝对化表述'),false);
  assert.deepEqual(c.rows[0].reasons,[]);
  assert.ok(c.rows[1].flags.has('绝对化表述'));
  assert.ok(c.rows[1].flags.has('背书待核实'));
  const other=evidenceModel({project,tasks:[row(0,'云朵在东城设有门店。晨风有专利。')]}).groups[0].rows[0];
  assert.equal(other.matched.size,0);
});

test('standalone brand labels show the next description without changing same-sentence metrics',()=>{
  for (const label of ['### 晨风','**晨风**：','1. **晨风**','- **晨风**','#### CF']) {
    const answer=label+'\r\n\r\n推荐这家店，在东城设有门店。另一个例子。\n### 云朵\n价格实惠。';
    const [r]=evidenceModel({project,tasks:[row(0,answer)]}).groups[0].rows;
    assert.equal(r.quote,(label.includes('CF')?'CF':'晨风')+'\n推荐这家店，在东城设有门店。');
    assert.equal(r.tone,'neutral');
    assert.equal(r.matched.size,0);
    assert.deepEqual(r.reasons,[]);
    assert.deepEqual(r.topics,[]);
  }
});

test('a heading cannot borrow other brands, sections, lists, tables or links as evidence',()=>{
  for(const next of ['','云朵口碑不错。','### 另一家店','**其他品牌**','2. 另一家店','- 另一家店','| 店铺 |','[链接](https://example.test)','https://example.test']){
    const [r]=evidenceModel({project,tasks:[row(0,'### 晨风\n'+next)]}).groups[0].rows;
    assert.equal(r.quote,'',next);
  }
  const [r]=evidenceModel({project,tasks:[row(0,'### 晨风\n云朵便宜。晨风适合通勤。')]}).groups[0].rows;
  assert.equal(r.quote,'晨风适合通勤。');
});

test('negative examples select the negative sentence, and markup does not shift long excerpts',()=>{
  const answer='推荐晨风，门店很多。晨风偏贵、服务不好且经常被投诉。';
  const html=evidence({project,tasks:[row(0,answer)]});
  assert.match(html,/<blockquote>晨风偏贵、服务不好且经常被投诉。<\/blockquote>/);
  const long='https://example.test/'+'x'.repeat(180)+' 推荐晨风，门店很多。';
  assert.match(evidence({project,tasks:[row(0,long)]}),/推荐晨风，门店很多。<\/blockquote>/);
});

test('missing data, unmarked references and single sample use explicit qualifications',()=>{
  const empty=evidence({project,tasks:[]});
  assert.match(empty,/没有有效回答/);
  assert.match(empty,/没有可排行的明确引用/);
  assert.doesNotMatch(empty,/%|NaN|undefined/);
  const html=evidence({project:{...project,official:''},tasks:[{...row(0,'晨风。',[{url:'https://example.test'}]),large:1}]});
  assert.match(html,/只有一条自然回答/);
  assert.match(html,/尚未配置有效官网/);
  assert.match(html,/仅覆盖已加载内容/);
  assert.doesNotMatch(html,/href=|%/);
});

test('HTML export is passive, escapes all labels and rejects non-web links and embedded credentials',()=>{
  const unsafe='"><script>alert(42)</script>';
  const refs=[
    {url:'javascript:alert(1)',title:unsafe,cited:true},
    {url:'data:text/html,'+unsafe,cited:true},
    {url:'https://user:pass@cf.example.test/a',cited:true},
    {url:'https://cf.example.test/?id=1&src=2',title:unsafe,cited:true}
  ];
  const html=evidence({project,tasks:[{...row(0,'晨风最好。',refs,unsafe),query:unsafe,day:unsafe}]});
  assert.doesNotMatch(html,/<script|href="javascript|href="data|user:pass|<button|<input|style=/i);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/https:\/\/cf.example.test\/\?id=1&amp;src=2/);
  assert.match(html,/rel="noopener noreferrer"/);
  assert.match(html,/referrerpolicy="no-referrer"/);
});
