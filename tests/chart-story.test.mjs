import test from 'node:test'
import assert from 'node:assert/strict'
import {serviceHistory} from '../charts/prints/service-history.mjs'
import {editions,prepare,interpolate,filmProject} from '../charts/prints/edition.mjs'
import {editionStory} from '../charts/prints/story.mjs'
import {events} from '../charts/events.mjs'
import {createRenderer} from '../charts/draw.mjs'
import {validate} from '../charts/project.mjs'

const example=filmProject(editions.get(serviceHistory.film),serviceHistory.rows,{duration:16})
test('selected events use aligned original observations at the exact export and seek times',()=>{
  const p=validate(example),t=editions.get(p.templateId)
  const {frames}=prepare(t,p.data)
  const story=createRenderer(p).story
  assert.deepEqual(events(p),story.list)
  assert.deepEqual(story.list.map(e=>e.kind),['change','lead','quadrant','quadrant'])
  assert.deepEqual(story.list.map(e=>e.current),['65','92','81','86'])
  assert.deepEqual(story.list.map(e=>e.name),['配送','售后','配送','选品'])
  for(const e of story.list){
    for(const q of [e.p,e.start,e.end,Math.round(e.p*479)/479]){
      const state=story.at(q)
      assert.equal(state.focus,e.row)
      assert.equal(state.event,e)
      const frame=interpolate(t,frames,state.t)
      assert.equal(frame,frames[e.index])
      assert.equal(frame.rows[e.row][e.col],e.current)
    }
  }
  assert.equal(story.at(1).t,1)
  assert.equal(story.at(0).t,0)
  let prev=0
  for(let j=0;j<=500;j++){
    const pos=story.at(j/500).t
    assert.ok(pos>=prev&&pos<=1)
    prev=pos
  }
  assert.equal(events({...p,duration:4}).length,1)
})
test('no fabricated changes or post-roll events when annotation is off',()=>{
  const p=validate({...example,options:{narrate:false}})
  const story=editionStory(validate(JSON.parse(JSON.stringify(p))))
  assert.ok(Math.abs(story.at(.48).t-.5)<1e-9)
  assert.deepEqual(story.list,[])
  assert.throws(()=>validate({...example,options:{narrate:'false'}}))
  assert.throws(()=>validate({...example,options:{topN:4}}))
  const same=[example.data[0],...example.data.slice(1,6),...example.data.slice(1,6).map(r=>[2022,...r.slice(1)])]
  assert.deepEqual(events({...example,data:same}),[])
  for(const t of editions.values()){
    const panel=validate(filmProject(t))
    const story=createRenderer(panel).story
    assert.ok(story.list.length>=2)
    for(const mark of story.list){
      assert.ok(mark.p>=0&&mark.p<=1)
      assert.equal(mark.time,'')
    }
    assert.deepEqual(events({...panel,options:{narrate:false}}),[])
  }
})
test('percentage-point changes, sign changes and goal crossings use their own units',()=>{
  const single=(id,head,rows)=>events(validate(filmProject(editions.get('film-'+id),[head,...rows])))[0]
  const rate=single('gauge',['年份','项目','进度'],[[2023,'项目甲','20%'],[2025,'项目甲','35%']])
  assert.match(rate.detail,/2023 · 20%.*\+15 个百分点/)
  assert.equal(rate.time,'2025')
  const target=single('target',['年份','名称','计划','实际'],[[2022,'甲',10,9],[2023,'甲',12,12]])
  assert.equal(target.kind,'target')
  assert.equal(single('bars',['年份','名称','净流入'],[[2020,'甲',-17],[2021,'甲',20]]).kind,'cross')
})
