import test from 'node:test'
import assert from 'node:assert/strict'
import {editions,prepare} from '../charts/prints/edition.mjs'
import {readings} from '../charts/prints/readings.mjs'

function stops(id,raw){
  const template=editions.get('film-'+id)
  const {head,frames}=prepare(template,raw??template.rows)
  assert.equal(frames.length,1)
  return readings(id,head,frames[0].rows)
}

test('each single-table film exposes two or three ordered, deterministic, labelled poses',()=>{
  assert.equal(editions.size,36)
  for(const {id} of editions.values()){
    const chapters=stops(id)
    assert.ok(chapters.length>=2&&chapters.length<=3,id)
    chapters.forEach(({label,t},i)=>{
      assert.ok(label.trim().length>0,id)
      assert.doesNotMatch(label,/NaN|undefined|Infinity/,id)
      assert.ok(t>=0&&t<=1&&(!i||t>chapters[i-1].t),id)
    })
    assert.deepEqual(stops(id),chapters,id)
  }
})

test('the intermediate waterfall stops at the largest change, not on a partially filled bar',()=>{
  const [open,change,end]=stops('waterfall',[['项目','万元'],['期初',10],['利息',1],['进货',-7],['尾款',2]])
  assert.equal(open.label,'期初 10')
  assert.equal(change.label,'进货后累计 4')
  assert.ok(change.t/.91*4>=2&&change.t/.91*4<=2.14)
  assert.equal(end.label,'期末合计 6')
})

test('comparisons report the artist’s actual denominator, respecting zeros and missing observations',()=>{
  assert.match(stops('bars',[['渠道','份额'],['甲','10%'],['乙','36%']]).at(-1).label,/36% · 与均值之差 \+13 个百分点/)
  assert.match(stops('splitPie').at(-1).label,/占餐饮的比例 · 占整体/)
  assert.match(stops('pareto').at(-1).label,/前 3 项累计占 80%/)
  assert.match(stops('funnelRate',[['阶段','人数'],['甲',0],['乙',12]]).at(-1).label,/无定义/)
  assert.match(stops('target',[['渠道','目标','实际'],['甲',0,4]]).at(-1).label,/目标为零 · 实际 4/)
  assert.match(stops('scatter',[['组','X','Y'],['甲',1,'NA'],['甲',2,33],['乙',1,2]]).at(-1).label,/甲 33/)
  assert.match(stops('rangeLine').at(-1).label,/最宽区间 · 2月 17 至 55/)
})

test('a line chapter seeks to a recorded change, undoing the non-linear playhead',()=>{
  const data=[['日期','净流量'],['周一',-23],['周二',10],['周三',11],['周四',10],['周五',9]]
  const {label,t}=stops('connected',data)[1]
  assert.match(label,/转正 · 周二 净流量 10/)
  assert.ok(Math.abs((.78*t+.22*t*t*(3-2*t))*4-1)<1e-10)
  assert.equal(stops('connected',data.slice(0,3)).length,2)
  const trend=[['日期','甲','乙'],['周一',8,9],['周二',23,19],['周三',41,21]]
  assert.match(stops('trend',trend)[1].label,/领先者变化 · 周二 甲 23/)
  trend[1][1]=9
  assert.doesNotMatch(stops('trend',trend)[1].label,/领先者变化/)
})
