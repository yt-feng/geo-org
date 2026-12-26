import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../charts/samples.mjs'
import {recommend} from '../charts/recommend.mjs'
import {bubbleClock,narrator,timeline} from '../charts/events.mjs'
import {scale} from '../charts/bubbles.mjs'
import {shape,trajectories} from '../charts/bubble-motion.mjs'

test('one-year shocks remain short and seeks land at the exact observation',()=>{
  const years=['1800','1917','1918','1919','2024']
  const clock=bubbleClock(years)
  assert.equal(clock.at(.48).time,'1912')
  years.forEach((year,i)=>{
    assert.equal(clock.at(clock.progress(i)).time,year)
    assert.equal(clock.at(clock.progress(i)).i,i)
  })
  assert.ok(Math.abs(clock.progress(2)-clock.progress(1)-.92/224)<1e-9)
  assert.equal(bubbleClock(['2018-Q1','2018-Q2']).at(.98).time,'2018-Q2')
})
test('nonuniform Hermite preserves extrema, endpoints and direction',()=>{
  for(const series of [[1,5,1,9],[100,1,4,5],[1,1,1,1],[6,3,2,1]]){
    const [,a,b]=series
    const f=t=>shape(...series,20,1,10,t)
    assert.equal(f(0),a);assert.equal(f(1),b)
    for(let i=0;i<20;i++)assert.ok((b-a)*(f((i+1)/20)-f(i/20))>=0)
  }
})
test('geometry uses log income and area, with no fabricated coordinates at a gap',()=>{
  const track=trajectories({options:{xScale:'log'},data:[
    {time:2000,entity:'a',x:1,y:10,size:10},{time:2000,entity:'b',x:4,y:30,size:20},
    {time:2001,entity:'a',x:16,y:20,size:30},{time:2002,entity:'b',x:128,y:80,size:40}
  ]})
  const half=track.at(.25)
  const a=half.marks.find(d=>d.name==='a')
  assert.ok(Math.abs(Math.exp(a.x)-4)<1e-6)
  assert.equal(a.w,.5)
  assert.equal(track.at(.48).marks.length,1)
  assert.deepEqual(half,track.at(.25))
  assert.deepEqual(scale([398,467496],true).ticks,[250,1000,4000,16000,64000,256000])
})
test('world history has a data-backed, frame-synchronised 1918 chapter',()=>{
  const sample=samples.find(d=>d.demo==='scatter-trails')
  const {choices,summary}=recommend(sample.rows)
  const project=choices[0].project
  assert.equal(summary.rowCount,4708)
  assert.equal(summary.entityCount,193)
  const n=narrator(project)
  const i=timeline(project.data).times.indexOf('1918')
  assert.match(n.active(n.clock.progress(i)).description,/180 \/ 184/)
  assert.equal(n.active(1).time,'2024')
  assert.equal(narrator({...project,options:{narrate:false}}).active(.7),null)
  assert.ok(new TextEncoder().encode(JSON.stringify(project)).length<780000)
})
