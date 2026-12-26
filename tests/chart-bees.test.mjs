import test from 'node:test'
import assert from 'node:assert/strict'
import {beeSample,swarmLayout} from '../charts/bees.mjs'
import {recommend} from '../charts/recommend.mjs'
import {validate} from '../charts/project.mjs'

const box={left:149,top:265,right:945,bottom:803}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' ≠ '+b)
function checkBounds(model,u){
  const dots=model.at(u)
  for(const [i,point] of dots.entries()){
    const {x,y,r,group,value}=point
    close(y,model.y(value))
    assert.ok(y-r>=box.top&&y+r<=box.bottom)
    assert.ok(Math.abs(x-model.center(group))+r<=model.band*.5)
    for(let j=0;j<i;j++){
      const neighbor=dots[j]
      if(group!==neighbor.group)continue
      const dy=y-neighbor.y,dx=x-neighbor.x
      assert.ok(dx*dx+dy*dy+1e-7>=(r+neighbor.r)**2,'bubbles intersected')
    }
  }
  return dots
}

test('sector and market views share the same observations, with seekable collision-free geometry',()=>{
  const {choices,summary}=recommend(beeSample.rows)
  assert.equal(summary.entityCount,126)
  assert.equal(summary.timeCount,13)
  assert.deepEqual(choices.slice(0,2).map(c=>c.id),['sector-swarm','single-swarm'])
  for(const {project} of choices.slice(0,2)){
    const model=swarmLayout(validate(project),box)
    assert.equal(model.groups.length,model.single?1:7)
    assert.ok(model.ticks.includes(0))
    assert.equal(project.options.valueSuffix,'%')
    const middle=checkBounds(model,.732)
    const first=checkBounds(model,0)
    checkBounds(model,1)
    assert.deepEqual(middle,model.at(.732))
    for(const [i,d] of first.entries())close((d.r/model.radius)**2,project.data[i].size/model.maxSize)
  }
})

test('equal baselines, crossings and changing sizes keep true prices and one area scale',()=>{
  const data=[[-3,1,3], [0,0,0], [3,-2,-3]].flatMap((values,time)=>
    values.map((value,i)=>({time,entity:String(i),value,size:1+i+time})))
  const model=swarmLayout({templateId:'single-swarm',data},box)
  const points=checkBounds(model,.5)
  assert.equal(new Set(points.map(d=>d.x)).size,3)
  for(const u of [.03,.21,.492,.51,.88]){
    const d=checkBounds(model,u)[0]
    close(d.value,-3+6*u)
    close((d.r/model.radius)**2,(1+2*u)/5)
  }
})

test('changing membership fades known values, never inserting false zeroes',()=>{
  const data=[{entity:'A',time:0,value:2},{entity:'B',time:1,value:-4}]
  const model=swarmLayout({templateId:'single-swarm',data},box)
  const middle=checkBounds(model,.5)
  assert.deepEqual(middle.map(d=>[d.value,d.opacity]),[[2,.5],[-4,.5]])
  assert.deepEqual(model.at(1).map(d=>d.entity),['B'])
  assert.equal(model.sized,false)
  assert.equal(middle[0].r,middle[1].r)
})

test('a 500-security panel fits eleven sectors even at a tied baseline',()=>{
  const data=Array.from({length:500},(_,i)=>({time:'2025',entity:String(i),group:String(i%11),value:0}))
  const model=swarmLayout({templateId:'sector-swarm',data},box)
  assert.equal(checkBounds(model,.73).length,500)
  assert.ok(model.radius>0)
})
