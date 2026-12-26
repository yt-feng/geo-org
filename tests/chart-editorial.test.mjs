import test from 'node:test'
import assert from 'node:assert/strict'
import {recommend} from '../charts/recommend.mjs'
import {samples} from '../charts/samples.mjs'
import {validate} from '../charts/project.mjs'
import {raceStory,clearPosition} from '../charts/race.mjs'
import {raceClock} from '../charts/race-clock.mjs'

test('wait for the numbers to separate before announcing a new leader',()=>{
  const clock=raceClock(recommend(samples[0].rows).choices[0].project)
  for(const [seconds,ready] of [[11.2,false],[11.33,true]]){
    const {rows}=clock.at(seconds/16)
    assert.equal(clearPosition(rows,rows.find(d=>d.entity==='凌澜'),Math.round),ready)
  }
})

test('vehicle films infer units, anchor to a single entrant and restore edited focus',()=>{
  const races=recommend(samples[0].rows).choices.filter(d=>d.id.endsWith('-bars'))
  assert.equal(races.length,2)
  for(const {project} of races){
    const {hero,facts}=raceStory(validate(project))
    assert.equal(hero,'凌澜')
    assert.equal(project.options.marker,'car')
    assert.equal(project.options.unit,'万辆')
    assert.deepEqual(facts.slice(-3).map(d=>d.rank),[1,2,1])
    assert.equal(facts.at(-1).value-facts.at(-1).runner.value,39)
    const edit=name=>validate({...project,options:{...project.options,focusEntity:name}})
    assert.equal(raceStory(edit('曜川')).hero,'曜川')
    assert.throws(()=>edit('第三方'),/重点|突出/)
  }
})
test('ordinary data never inherit demo identities, markers or rankings',()=>{
  const project=recommend([['年份','产品','收入'],[2024,'甲',4],[2024,'乙',8],
    [2025,'甲',10],[2025,'乙',3]]).choices.find(d=>d.id==='ranked-bars').project
  assert.equal(project.options.marker,undefined)
  assert.equal(raceStory(project).hero,'甲')
  assert.deepEqual(raceStory(project).facts.map(d=>d.rank),[2,1])
})
