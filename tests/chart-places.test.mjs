import assert from 'node:assert/strict'
import test from 'node:test'
import {land} from '../charts/land.mjs'
import {placeSamples, geoSeries, geoViewport, pyramidSeries} from '../charts/places.mjs'
import {recommend} from '../charts/recommend.mjs'
import {validate} from '../charts/project.mjs'

const place = (time,entity,size,x=5,y=30)=>({time,entity,size,x,y})
const age = (time,entity,group,value)=>({time,entity,group,value})

test('geographic and age samples use the same path as a user table',()=>{
  const expected=['geo-bubbles','population-pyramid']
  for(const [i,sample] of placeSamples.entries()){
    const {choices,warnings}=recommend(sample.rows)
    assert.deepEqual(warnings,[])
    const project=validate(choices[0].project)
    assert.equal(project.templateId,expected[i])
    assert.equal(project.data.length,sample.rows.length-1)
    assert.equal(new Set(project.data.map(d=>d.time)).size,11)
  }
})

test('map area is proportional to size, threshold includes equality, no missing-as-zero',()=>{
  const model=geoSeries({
    data:[place(0,'甲',3),place(0,'乙',16),place(0,'丙',6),
      place(1,'甲',5),place(1,'乙',8),place(1,'丁',5)],
    options:{threshold:4}
  })
  assert.deepEqual(model.at(0).map(d=>d.entity),['乙','丙'])
  const [large,constant,small]=model.at(.5)
  assert.equal(small.entity,'甲')
  assert.equal(small.size,4)
  assert.equal(constant.size,6)
  assert.ok(Math.abs(large.radius**2 / small.radius**2 - 3)<1e-8)
  assert.equal(model.at(1).length,3)
  assert.ok(!model.at(1).some(d=>d.entity==='丙'))
  assert.deepEqual(model.at(.5),[large,constant,small])
})

test('public-domain base map and bubble centres use a common fixed projection',()=>{
  assert.equal(land.length,128)
  for(const ring of land){
    assert.equal(ring.length%2,0)
    assert.ok(ring.every((x,i)=>Number.isInteger(x)&&Math.abs(x)<=(i%2?9000:18000)))
  }
  const {project}=recommend(placeSamples[0].rows).choices[0]
  const model=geoSeries(project)
  for(const [w,h] of [[890,476],[1100,560],[890,625]]){
    const {project:xy,paths}=geoViewport(model.cities,0,0,w,h,50)
    assert.ok(paths.length>50)
    const start=new Map(model.at(0).map(d=>[d.entity,xy(d)]))
    for(const row of model.at(1)){
      const [x,y]=xy(row)
      assert.deepEqual([x,y],start.get(row.entity))
      assert.ok(x>=49.99&&y>=49.99&&x<=w-49.99&&y<=h-49.99)
    }
    assert.ok(start.get('东京')[0]>start.get('纽约')[0])
    assert.ok(start.get('伦敦')[1]<start.get('悉尼')[1])
  }
  const edge=[{x:179,y:15},{x:-179,y:16}]
  const vp=geoViewport(edge,0,0,800,500,30)
  assert.ok(Math.abs(vp.project(edge[1])[0]-vp.project(edge[0])[0])<150)
})

test('age bands are sorted numerically, sides stay fixed, and totals interpolate',()=>{
  const model=pyramidSeries({data:[
    age(0,'80+','女',12),age(0,'80+','男',9),
    age(0,'10–19','女',41),age(0,'10–19','男',30),
    age(0,'0–9','男',18),age(0,'0–9','女',15),
    age(1,'0–9','男',10),age(1,'0–9','女',15),
    age(1,'10–19','男',10),age(1,'10–19','女',31),
    age(1,'80+','男',19),age(1,'80+','女',22)
  ]})
  assert.deepEqual(model.sides,['男','女'])
  assert.deepEqual(model.bands,['0–9','10–19','80+'])
  assert.deepEqual(model.at(.5).values,[[14,20,14],[15,36,17]])
  assert.deepEqual(model.at(.5).totals,[48,68])
  assert.equal(model.at(.5).total,116)
  assert.ok(model.max>=41)
})

test('incomplete age distribution never claims an observed grand total',()=>{
  const model=pyramidSeries({data:[
    age(0,'0–9','男',4),age(0,'0–9','女',0),age(0,'10+','男',7),
  ]})
  assert.deepEqual(model.at(0).totals,[11,null])
  assert.equal(model.at(0).total,null)
})
