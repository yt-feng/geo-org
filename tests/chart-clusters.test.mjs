import test from 'node:test'
import assert from 'node:assert/strict'
import {clusterLayout} from '../charts/cluster-layout.mjs'
import {recommend} from '../charts/recommend.mjs'
import {samples} from '../charts/samples.mjs'
import {validate} from '../charts/project.mjs'

const world=validate(recommend(samples.find(s=>s.demo==='force-clusters').rows).choices[0].project)

test('grouped population: one absolute area scale and a reproducible layout after seeking',()=>{
  const layout=clusterLayout(world,890,659)
  const first=layout.at(0),last=layout.at(1),frame=layout.at(.77)
  assert.equal(first.time,'1800')
  assert.equal(last.time,'2024')
  assert.equal(first.nodes.length,184)
  assert.equal(last.nodes.length,193)
  const years=[...new Set(world.data.map(d=>d.time))]
  for(const [i,year] of years.entries())
    assert.equal(layout.clock.at(layout.clock.progress(i)).time,year)
  assert.ok(layout.clock.progress(years.indexOf('1950'))<.5)
  const sum=a=>a.reduce((s,v)=>s+v,0)
  for(const view of [first,last,frame]){
    const unit=layout.scale**2/layout.area
    assert.ok(Math.abs(sum(view.nodes.map(d=>d.value))/sum(view.sums)-1)<1e-7)
    for(const [i,d] of view.nodes.entries()){
      assert.ok(Math.abs(d.r**2/d.value/unit-1)<1e-7)
      assert.ok(d.x>=d.r-1e-6&&d.x+d.r<=890+1e-6)
      assert.ok(d.y>=d.r-1e-6&&d.y+d.r<=659+1e-6)
      for(let j=0;j<i;j++){
        const b=view.nodes[j]
        assert.ok(d.r+b.r-Math.hypot(d.x-b.x,d.y-b.y)<1.5,d.name+' / '+b.name)
      }
    }
  }
  assert.deepEqual(layout.at(0),first)
  assert.deepEqual(layout.at(.77),frame)
  assert.equal(sum(last.sums),sum(world.data.filter(d=>+d.time===2024).map(d=>d.value)))
})

test('a migrant is drawn once; moving weight is conserved and new groups do not inherit a label',()=>{
  const data=[
    {time:'2020',entity:'甲',value:4,group:'北'},{time:'2020',entity:'乙',value:1,group:'南'},
    {time:'2021',entity:'甲',value:4,group:'南'},{time:'2021',entity:'乙',value:1,group:'南'}
  ]
  const layout=clusterLayout({data},890,659)
  const half=layout.at(.48)
  assert.equal(half.nodes.length,2)
  assert.deepEqual(layout.at(0).sums,[4,1])
  assert.deepEqual(layout.at(1).sums,[0,5])
  assert.ok(Math.abs(half.sums[0]-2)<1e-6)
  assert.ok(Math.abs(half.sums[1]-3)<1e-6)
  assert.equal(half.nodes[0].r/half.nodes[1].r,2)
})

test('zero groups and sparse labels are finite, invalid summary rules do not load',()=>{
  const data=[{entity:'one',group:'A',value:0},{entity:'two',group:'B',value:0}]
  const one=clusterLayout({data},890,659).at(.9)
  assert.deepEqual(one.sums,[0,0])
  assert.deepEqual(one.counts,[1,1])
  assert.deepEqual(one.nodes,[])
  assert.throws(()=>validate({...world,options:{clusterStat:'invalid'}}))
})
