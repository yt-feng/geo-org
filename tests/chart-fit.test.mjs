import test from 'node:test'
import assert from 'node:assert/strict'
import {recommendVideo} from '../charts/films.mjs'
import {samples} from '../charts/samples.mjs'
import {validate} from '../charts/project.mjs'
import {serviceHistory} from '../charts/prints/service-history.mjs'

function auto(input){
  const result=recommendVideo(input)
  for(const {id,project} of result.choices)assert.equal(validate(project).templateId,id)
  return result
}
const ids=report=>report.choices.map(c=>c.id)
const noParts=report=>assert.ok(!ids(report).some(id=>['film-pie','film-stack','stacked-area','donut-race'].includes(id)))

test('a share must be complete at every time; unrelated rates are not parts even when they sum to 100%',()=>{
  const partial=auto([['渠道','市场份额'],['零售','10%'],['电商','36%']])
  noParts(partial)
  assert.match(partial.warnings.join(' '),/完整构成/)
  assert.match(partial.choices[0].reason,/市场份额.*渠道/)
  noParts(auto([['品牌','转化率'],['A','40%'],['B','60%']]))
  noParts(auto([['阶段','人数'],['浏览',60],['下单',40]]))
  noParts(auto([['年份','品牌','市场份额'],[2023,'A',.6],[2023,'B',.4],[2024,'A',.6],[2024,'B',.3]]))
  assert.equal(ids(auto([['渠道','市场份额'],['甲','25%'],['乙','75%']]))[0],'donut-race')
})

test('percent matrices distinguish a moving composition from multiple independent time series',()=>{
  const complete=[{year:2024,A:'35%',B:'65%'},{year:2025,A:'45%',B:'55%'}]
  const partial=[complete[0],{...complete[1],B:'35%'}]
  assert.equal(ids(auto(complete))[0],'donut-race')
  const report=auto(partial)
  assert.equal(ids(report)[0],'line-story')
  assert.ok(!ids(report).includes('film-rings'))
  noParts(report)
  assert.equal(ids(auto([['地区','响应','解决'],['东','90%','80%'],['西','80%','60%']]))[0],'film-rings')
})

test('detect two measures from values, preserve both, and reorder rows by quarter without mutating input',()=>{
  const d=[['季度','Revenue','Conversion'],['2024Q3',3000,'30%'],['2024Q1',1000,'50%'],['2024Q2',2200,'40%']]
  const original=structuredClone(d)
  const result=auto(d),first=result.choices[0]
  assert.equal(first.id,'film-dual')
  assert.deepEqual(validate(first.project).data.slice(1),[d[2],d[3],d[1]].map(row=>row.map(String)))
  assert.match(first.reason,/3 期.*Revenue.*Conversion/)
  assert.equal(result.summary.timeCount,3)
  assert.deepEqual(d,original)
  const units=auto([['营收','日期','销量'],[300,2024,20],[150,2023,14]])
  assert.equal(ids(units)[0],'film-dual')
  assert.deepEqual(units.choices[0].project.data[0],['日期','营收','销量'])
  assert.ok(!ids(units).some(id=>['film-columns','film-trend','line-story','ranked-bars'].includes(id)))
  assert.equal(recommendVideo(d,{value:'Revenue'}).choices[0].id,'line-story')
  assert.deepEqual(recommendVideo(d,{},'film-table').choices[0].project.data,d)
})

test('long mixed-unit series retain every period on independent axes, not a fallback age pyramid',()=>{
  const d=[['日期','营收','销量'],...Array.from({length:13},(_,i)=>[2020+i,i*2,i*20])]
  const result=auto(d)
  assert.equal(ids(result)[0],'connected-scatter')
  assert.equal(result.choices[0].project.data.length,13)
  assert.ok(!ids(result).includes('film-pyramid'))
  assert.equal(result.mapping.x,'营收')
  assert.equal(result.mapping.y,'销量')
  assert.match(result.choices[0].reason,/营收.*销量/)
})

test('panel coverage and key uniqueness gate snapshots, and target comes before actual in the project',()=>{
  const sparse=auto([['年份','品牌','销量'],[2020,'甲',30],[2020,'乙',20],[2021,'乙',40],[2021,'丙',35]])
  assert.ok(['ranked-bars','line-story'].includes(ids(sparse)[0]))
  assert.ok(ids(sparse).every(id=>!id.startsWith('film-')))
  const duplicate=auto([['name','value'],['A',1],['A',2]])
  assert.deepEqual(ids(duplicate),[])
  assert.match(duplicate.warnings.join(' '),/重复/)
  const d=[['年份','品牌','实际','计划'],[2020,'甲',30,40],[2020,'乙',20,21],[2021,'乙',40,35],[2021,'甲',35,32]]
  const first=auto(d).choices[0]
  assert.equal(first.id,'film-target')
  assert.deepEqual(first.project.data[0],['年份','品牌','计划','实际'])
  assert.deepEqual(first.project.data[1],['2020','甲','40','30'])
  const panel=auto(serviceHistory.rows)
  assert.deepEqual(panel.summary,{rowCount:25,timeCount:5,entityCount:5})
  assert.match(panel.choices[0].reason,/5 期.*满意度.*重要性.*改进难度/)
})

test('the matrix generator cannot bypass atlas exclusions or interpret a network as a tree',()=>{
  const report=auto([['姓名','邮箱','价格'],['甲','a@example.org',200],['乙','b@example.org',400]])
  assert.doesNotMatch(JSON.stringify(report.choices),/邮箱|@example.org/)
  assert.ok(report.choices.length)
  assert.deepEqual(ids(auto([['来源','去向','金额'],['甲','乙',20],['甲','丙',10]])),['flow-network'])
})

test('all raw atlas examples keep their specialized first choice without demo hints',()=>{
  for(const sample of samples)assert.equal(ids(auto(sample.rows))[0],sample.demo==='commute'?'scatter-trails':sample.demo)
  const staticBubbles=auto([['国家','人均收入','寿命','人口'],['甲',100,70,10],['乙',120,72,12]])
  assert.equal(ids(staticBubbles)[0],'scatter-trails')
  assert.match(staticBubbles.choices[0].reason,/人均收入.*寿命.*人口/)
  const many=[['月份','A','B','C','D'],...Array.from({length:8},(_,i)=>[i+1+'月',i+1,i+3,i*2,i*4])]
  assert.equal(ids(auto(many))[0],'film-smallMultiple')
  assert.equal(ids(auto([['月份','净流量'],['1月',32],['2月',-18],['3月',23]]))[0],'film-connected')
})
