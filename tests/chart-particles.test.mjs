import test from 'node:test'
import assert from 'node:assert/strict'
import {activityLog,activityField,peopleSample} from '../charts/particles.mjs'

const event=(time,entity,group)=>({time,entity,group,value:1})

test('events retain previous activities, distinguish late arrivals and track elapsed time',()=>{
  const log=activityLog([
    event('08:30','A','候车'), event('08:00','A','在家'),
    event('08:00','B','在家'), event('18:00','B','候车'),
    event('09:00','C','在家')
  ])
  assert.deepEqual(log.at(.049).totals,[0,2])
  assert.deepEqual(log.at(.05).totals,[1,1])
  assert.equal(log.at(.05).time,'08:30')
  assert.deepEqual(log.at(.50).totals,[1,2])
  assert.equal(log.at(.50).time,'13:00')
  assert.deepEqual(log.at(1).totals,[2,1])
  const field=activityField(log,890,677)
  const before=field.at(0),after=field.at(.1)
  assert.equal(before.groups[2],-1)
  assert.deepEqual([...after.groups],[0,1,1])
})

test('a seek reproduces position, velocity history and every color exactly',()=>{
  const log=activityLog([
    event('08:00:00','A','甲'),event('08:00:00','B','乙'),
    event('08:00:04','A','乙'),event('08:00:04','B','甲'),
    event('08:00:40','B','乙')
  ])
  const layout=()=>activityField(log,1582,677)
  const field=layout()
  const first=field.at(0)
  const moving=field.at(.11)
  assert.equal(moving.time,'08:00:04')
  assert.notEqual(first.x[0],moving.x[0])
  assert.deepEqual([...moving.groups],[1,0])
  const settled=field.at(1,1)
  assert.deepEqual(field.at(.11),moving)
  assert.deepEqual(layout().at(.11),moving)
  assert.ok(Math.abs(settled.x[1]-field.cells[1].x)<field.r*2)
  assert.ok(Math.hypot(settled.x[0]-settled.x[1],settled.y[0]-settled.y[1])>=field.r*1.99)
})

test('group counts follow identity even when multiple events fall in a physics step',()=>{
  const data=[event('00:00','A','睡觉'),event('00:00','B','睡觉'),
    event('00:01','A','出行'),event('00:02','A','上课'),
    event('00:03','B','出行'),event('10:00','B','上课')]
  const field=activityField(activityLog(data),890,1308)
  for(const minute of [0,1,2,3,400,600]){
    const frame=field.at(minute/600)
    const byColor=frame.totals.map((_,g)=>[...frame.groups].filter(c=>c===g).length)
    assert.deepEqual(frame.totals,byColor)
    assert.equal(frame.groups[0],Math.min(minute,2))
  }
})

test('fictional day fits the project limit without duplicating identities or dropping people',()=>{
  const rows=peopleSample.rows.slice(1)
  assert.ok(rows.length<=4800)
  assert.equal(new Set(rows.map(([t,id])=>t+id)).size,rows.length)
  const log=activityLog(rows.map(row=>event(...row)))
  assert.equal(log.people.length,1000)
  assert.equal(log.groups.length,6)
  assert.equal(log.at(0).time,'00:00')
  assert.equal(log.at(1).time,'23:59')
  assert.ok(log.entries.every(e=>e.totals.reduce((s,v)=>s+v,0)===1000))
  assert.ok(log.at(0).totals[log.groups.indexOf('睡眠')]>=800)
  assert.ok(log.at(.50).totals[log.groups.indexOf('工作')]>=400)
})
