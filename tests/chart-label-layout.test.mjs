import test from 'node:test'
import assert from 'node:assert/strict'
import {planLabels} from '../charts/prints/label-layout.mjs'
import {excel} from '../charts/prints/move-excel.mjs'
import {editions,prepare,interpolate} from '../charts/prints/edition.mjs'
import {num,f} from '../charts/prints/ink.mjs'
import {serviceHistory} from '../charts/prints/service-history.mjs'

const plot = {l:92,r:1072,t:57,b:488}
function checkBoxes(labels,dots) {
  for (const [i,{cx,cy,w,opacity}] of labels.entries()) {
    assert.ok(opacity>.9)
    assert.ok(cx-w/2>=plot.l && cx+w/2<=plot.r && cy-14>=plot.t && cy+14<=plot.b)
    for (const b of labels.slice(i+1)) {
      assert.ok(Math.abs(cx-b.cx)>(w+b.w)/2 || Math.abs(cy-b.cy)>28)
    }
    for (const d of dots) {
      assert.ok(Math.hypot(Math.max(0,Math.abs(cx-d.x)-w/2),Math.max(0,Math.abs(cy-d.y)-14))>d.r)
    }
  }
}

test('coincident marks keep exact data positions while their labels occupy separate lanes',()=>{
  const dots=Array.from({length:16},(_,i)=>({name:'服务类别'+i,x:582,y:270,r:46}))
  const original=structuredClone(dots)
  const labels=planLabels([dots],plot)(dots)
  assert.equal(labels.length,16)
  assert.deepEqual(dots,original)
  checkBoxes(labels,dots)
})

test('five-year sample: marks cross and exchange sizes without label flips or hidden labels',()=>{
  const t=editions.get('film-priority')
  const {frames}=prepare(t,serviceHistory.rows)
  const project=rows=>rows.map(([name,x,y,v])=>({
    name,x:153+858*(x-58)/39,y:427-309*(y-55)/40,r:46*Math.sqrt(v/37)
  }))
  const layout=planLabels(frames.map(frame=>project(frame.rows)),plot)
  const history=new Map()
  for(let k=0;k<=80;k++) {
    const dots=project(interpolate(t,frames,k/80).rows)
    const labels=layout(dots,k%dots.length)
    checkBoxes(labels,dots)
    for(const {cx,cy,d} of labels){
      const before=history.get(d.name)
      if(before){
        // A fixed offset clipped to the plot can move no faster than its own mark.
        assert.ok(Math.abs(cx-before.cx)<=Math.abs(d.x-before.x)+1e-8)
        assert.ok(Math.abs(cy-before.cy)<=Math.abs(d.y-before.y)+1e-8)
      }
      history.set(d.name,{cx,cy,x:d.x,y:d.y})
    }
  }
})

test('chapter ring, trail and value follow the same subject across quadrants and random seeks',()=>{
  for (const id of ['matrix','priority']) {
    const template=editions.get('film-'+id)
    const data=serviceHistory.rows.map(r=>id==='matrix'?r.slice(0,-1):r)
    const {head,frames}=prepare(template,data)
    const inspect=(t,storyFocus)=>{
      const rows=interpolate(template,frames,t).rows
      const result={circles:[],lines:[],labels:[]}
      excel({
        t,id,series:true,storyFocus,head,frames,rows,num,f,
        bounds:[null,[58,97],[55,95],[12,37]],
        bg:'bg',ink:'ink',muted:'muted',grid:'grid',c:['a','b','c','d','e'],
        mix:(x,y,t)=>x+(y-x)*t,ease:x=>Math.max(0,Math.min(1,x)),
        alpha:(a,fn)=>{if(a>0)fn()},rect:()=>{},
        circle:(...args)=>result.circles.push(args),line:(...args)=>result.lines.push(args),
        text:(...args)=>result.labels.push(args),focus:(...args)=>{result.focus=args}
      })
      return result
    }
    const first=inspect(.25,0), last=inspect(1,0)
    assert.deepEqual(inspect(.25,0),first)
    assert.deepEqual(first.focus.slice(0,2),['配送','95'])
    assert.deepEqual(last.focus.slice(0,2),['配送','92'])
    assert.deepEqual(inspect(1,1).focus.slice(0,2),['售后','94'])
    for(const sample of [first,last]){
      const ring=sample.circles.find(c=>c[5]===2.5&&c[3]==='none')
      assert.equal(ring[4],'a')
      const trail=sample.lines.find(l=>l[5]===4&&l[4]==='a')
      assert.deepEqual(ring.slice(0,2),trail.slice(0,2))
      assert.equal(sample.labels.find(l=>l[0]==='配送')[4],'ink')
    }
  }
})
