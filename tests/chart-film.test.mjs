import test from 'node:test'
import assert from 'node:assert/strict'
import {validate,templates,atlasTemplates} from '../charts/project.mjs'
import {editions,prepare,interpolate,filmProject} from '../charts/prints/edition.mjs'
import {examples,recommendVideo} from '../charts/films.mjs'
import {samples} from '../charts/samples.mjs'
import {createRenderer} from '../charts/draw.mjs'
import {serviceHistory} from '../charts/prints/service-history.mjs'

test('all additions route through the studio, encoder validation and project restore',()=>{
  assert.equal(editions.size,36)
  assert.equal(templates.size,atlasTemplates.size+36)
  for(const item of examples){
    const report=recommendVideo(item.rows,{},item.demo)
    assert.equal(report.choices[0].id,item.demo)
    const original=filmProject(editions.get(item.demo))
    const saved=validate(JSON.parse(JSON.stringify(original)))
    assert.deepEqual(saved,validate(saved))
    assert.equal(typeof createRenderer(saved),'function')
    assert.equal(recommendVideo(saved.data,{},saved.templateId).choices[0].id,item.demo)
  }
  for(const item of samples){
    const first=recommendVideo(item.rows,{},item.demo).choices[0]
    assert.equal(first.id,item.demo==='commute'?'scatter-trails':item.demo)
  }
})
const series=[['年份','指标','满意度','重要性','改进难度'],
  ['2025','配送',68,87,16],['2025','包装',84,64,21],
  ['2024','包装',74,79,23],['2024','配送',82,66,28]]
test('align subjects, sort dates and interpolate on the shared clock',()=>{
  assert.equal(recommendVideo(serviceHistory.rows).choices[0].id,'film-priority')
  const report=recommendVideo(series)
  assert.equal(report.choices[0].id,'film-priority')
  const p=validate(report.choices[0].project)
  const template=editions.get(p.templateId)
  const {frames}=prepare(template,p.data)
  assert.deepEqual(frames.map(f=>f.time),['2024','2025'])
  assert.deepEqual(interpolate(template,frames,.5).rows[1],['配送','75','76.5','22'])
  assert.throws(()=>validate({...p,data:series.slice(0,-1)}))
  assert.throws(()=>validate({...p,data:[...series,series[1]]}))
  assert.throws(()=>validate({...p,data:[series[0],{row:1}]}))
  assert.throws(()=>validate({...p,data:[series[0],['2025','产品',null,1,3]]}))
})
test('raw files select data semantics, no demo copy, no invented trends',()=>{
  for(const id of ['waterfall','priority','matrix','pareto','funnel','pyramid','radar','profile','target','gauge','treemap','splitPie','rangeLine']){
    const t=editions.get('film-'+id)
    const p=recommendVideo(t.rows).choices[0].project
    assert.equal(p.templateId,'film-'+id)
    assert.equal(p.source,'')
    assert.notEqual(p.title,t.title)
  }
  const data=[['年份','品牌','销量'],[2020,'甲',30],[2020,'乙',20],[2021,'乙',40],[2021,'甲',35]]
  assert.ok(['line-story','ranked-bars'].includes(recommendVideo(data).choices[0].id))
})
