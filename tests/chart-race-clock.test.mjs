import test from 'node:test'
import assert from 'node:assert/strict'
import {raceClock} from '../charts/race-clock.mjs'
import {recommend} from '../charts/recommend.mjs'
import {samples} from '../charts/samples.mjs'

const time = f => .06 + .84 * f
const at = (clock, f) => clock.at(time(f))
const race = (periods, options = {}) => raceClock({options, duration: 6, data:
  periods.flatMap((row, time) => Object.entries(row).map(([entity, value]) => ({time, entity, value})))})
const row = (frame, name) => frame.rows.find(r => r.entity === name)
const close = (v, target) => assert.ok(Math.abs(v-target) < 1e-8, v+' != '+target)

test('matches the sample CSV exactly and holds the opening and closing boards', () => {
  const project = recommend(samples[0].rows).choices[0].project
  const clock = raceClock(project)
  assert.equal(clock.n, 6)
  assert.deepEqual(clock.entities, ['岚驰', '曜川', '星屿', '澄野', '凌澜', '逐岳'])
  assert.deepEqual(clock.at(0).rows, clock.at(.06).rows)
  assert.deepEqual(clock.at(.90).rows, clock.at(1).rows)
  assert.equal(clock.at(0).intro, 0)
  assert.equal(clock.at(.06).intro, 1)
  assert.equal(clock.at(.9).outro, 0)
  assert.equal(clock.at(1).outro, 1)
  clock.frames.forEach((frame, i) => {
    const point = at(clock, i/(clock.frames.length-1))
    assert.equal(point.index, i)
    assert.equal(point.next, Math.min(i+1, clock.frames.length-1))
    assert.equal(point.stamp, String(2015+i))
    assert.equal(point.t, 0)
    const sorted = [...frame].sort((a, b) => b.value-a.value)
    assert.equal(point.leader, sorted[0].entity)
    assert.deepEqual(point.rows.map(d => [d.rank,d.entity,d.value,d.opacity]),
      sorted.map((d,k) => [k,d.entity,d.value,1]))
  })
  assert.equal(clock.at(1).previousLeader, '曜川')
  assert.equal(row(clock.at(1),'凌澜').prev, 136)
})

test('swap at the actual crossing and settle quickly without stopping at each datum', () => {
  const clock = race([{A:8,B:0},{A:8,B:10},{A:8,B:20}])
  assert.equal(row(at(clock,.30), 'B').rank, 1)
  assert.equal(row(at(clock,.46), 'B').rank, 0)
  const before = at(clock, .4999), after = at(clock, .5001)
  assert.ok(row(after, 'B').value - row(before, 'B').value > .003)
  for (let k=0; k<1000; k++) {
    const frame = at(clock, k/1000)
    const a = row(frame, 'A'), b = row(frame, 'B')
    close(a.rank+b.rank, 1)
    assert.equal(frame.leader, b.value > a.value ? 'B' : 'A')
    assert.ok((a.rank-b.rank)*(a.value-b.value) <= 0)
  }
})

test('a mid-interval leader survives the top-N cutoff and seek order does not matter', () => {
  const clock = race([{A:10,B:0,C:7},{A:0,B:10,C:7}],{topN:1})
  const middle = at(clock,.5)
  assert.deepEqual(middle.rows,[{entity:'C',value:7,rank:0,opacity:1,prev:7}])
  assert.equal(clock.at(1).leader, 'B')
  assert.equal(clock.at(0).leader, 'A')
  assert.deepEqual(at(clock,.5), middle)
})

test('negative values, ties and incomplete panels preserve identity and do not invent zeroes', () => {
  const clock = race([{A:-1,B:-2,C:-5},{B:-1,A:-1,D:-4}])
  const middle = at(clock,.5)
  close(row(middle, 'C').opacity, .5)
  close(row(middle, 'D').opacity, .5)
  assert.equal(row(middle, 'C').value,-5)
  assert.equal(row(middle, 'D').value,-4)
  assert.equal(row(middle, 'D').prev,null)
  assert.deepEqual(clock.at(1).rows.map(d=>d.entity), ['A','B','D'])
  assert.equal(clock.at(1).leader,'A')
  assert.equal(clock.at(0).previousLeader,null)
})

test('preserves static histogram order and supports numeric timestamps', () => {
  const data = [{entity:'small',value:1},{entity:'large',value:20}]
  const clock = raceClock({data,options:{ordered:true}})
  assert.deepEqual(clock.frames, [data])
  assert.equal(clock.at(.6).stamp, '')
  assert.deepEqual(clock.at(0).rows.map(r=>r.entity), ['small','large'])
  assert.deepEqual(clock.at(1).rows, clock.at(0).rows)
  assert.deepEqual(race([{x:1},{x:2}]).times,['0','1'])
  assert.equal(raceClock({data:[]}).at(.6).rows.length,0)
})

test('default cutoff bounds the work for a large two-period table', () => {
  const data=Array.from({length:1200},(_,i)=>({time:i<600?20:10,entity:String(i%600),value:i%600}))
  const clock=raceClock({data})
  assert.equal(clock.n,10)
  assert.deepEqual(clock.times,['20','10'])
  assert.deepEqual(clock.at(.5).rows.map(r=>r.value),[599,598,597,596,595,594,593,592,591,590])
})

test('a simultaneous field reversal does not move every bar below the visible cutoff', () => {
  const data = Array.from({length:1200},(_,i) => ({
    time: i<600 ? 1 : 2, entity: String(i%600), value: i<600 ? i : 599-i%600
  }))
  const clock = raceClock({data})
  for (const p of [.495,.5,.505]) {
    const frame = at(clock,p)
    assert.equal(frame.rows.length,10)
    assert.equal(frame.leader, frame.rows[0].entity)
    assert.equal(frame.rows[0].rank,0)
  }
})
