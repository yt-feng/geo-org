import test from 'node:test'
import assert from 'node:assert/strict'
import {timeline,narrator,events} from '../charts/events.mjs'
import {recommend} from '../charts/recommend.mjs'
import {atlasTemplates as templates,validate} from '../charts/project.mjs'
import {observationsAt} from '../charts/finance.mjs'
import {samples} from '../charts/samples.mjs'
const get=id=>recommend(samples.find(s=>s.demo===id).rows).choices[0].project

test('all dedicated demos are selectable and cover the project registry',()=>{
  const ids=new Set(),keys=new Set()
  for(const sample of samples){
    assert.ok(!keys.has(sample.demo))
    keys.add(sample.demo)
    const {choices,warnings}=recommend(sample.rows)
    assert.deepEqual(warnings,[])
    assert.equal(choices[0].id,sample.demo==='commute'?'scatter-trails':sample.demo)
    for(const {project} of choices)ids.add(validate(JSON.parse(JSON.stringify(project))).templateId)
  }
  assert.deepEqual(ids,templates)
  assert.equal(get('scatter-trails').options.xScale,'log')
  assert.equal(get('connected-scatter').options.xScale,'linear')
})
test('real comparisons, not interpolation or guessed missing observations',()=>{
  const project={templateId:'line-story',duration:10,options:{threshold:4},data:[
    {time:1,entity:'A',value:1},{time:1,entity:'B',value:4},
    {time:2,entity:'A',value:6},{time:2,entity:'B',value:2},
    {time:3,entity:'A',value:5},{time:4,entity:'B',value:9}
  ]}
  const n=narrator(project)
  assert.equal(n.at(0),'')
  assert.match(n.at(1),/突破 4/)
  assert.deepEqual(n.list.map(x=>x.kind),['threshold','overtake','diverge','turn'])
  assert.ok(!n.list.some(x=>x.time==='4'))
  assert.equal(events({...project,options:{narrate:false}}).length,0)
  assert.equal(events({...project,options:{focusEntity:'B'}}).length,0)
  assert.equal(events({...project,data:project.data.slice(0,2)}).length,0)
  assert.ok(events(get('spread-area')).some(x=>x.kind==='threshold'))
})
test('forecast vintages expose actuals only once the target has been reached',()=>{
  const p=get('rate-paths'),{times}=timeline(p.data)
  assert.equal(observationsAt(p.data,times[0]).length,1)
  assert.equal(observationsAt(p.data,times[4]).length,5)
  assert.ok(observationsAt(p.data,times.at(-1)).every(([t])=>t<=Date.parse(times.at(-1))))
  const q=structuredClone(p)
  q.data[0].x=0
  assert.throws(()=>validate(q),/目标日/)
  const r=structuredClone(p)
  r.data[5].actual=99
  assert.throws(()=>validate(r),/不一致/)
})
test('sector and market chapters report their own unit of comparison',()=>{
  const p=get('sector-swarm'),s=narrator(p)
  assert.match(s.at(timeline(p.data).times.length-1),/中位数.*科技.*能源/)
  for(const [i,chapter] of s.captions)assert.equal(s.at(i),chapter)
  assert.ok(events(get('single-swarm')).every(e=>e.description.includes('上涨占比')))
  const q=get('spread-area')
  q.duration=12
  const notes=narrator(q)
  assert.ok([...notes.captions.values()].some(t=>t.includes('突破 0')))
})
test('no invalid coordinates, log scales, duplicates or negative sizes',()=>{
  for(const [id,patch] of [['geo-bubbles',{x:181}],['scatter-trails',{x:0}],['single-swarm',{size:-1}]]){
    const p=get(id)
    Object.assign(p.data[0],patch)
    assert.throws(()=>validate(p))
  }
  const p=get('population-pyramid')
  p.data.push({...p.data[0]})
  assert.throws(()=>validate(p),/重复/)
})
