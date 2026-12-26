import {test} from 'node:test'
import assert from 'node:assert/strict'
import {catalog,recommendPrint} from '../charts/prints/catalog.mjs'
import {matrix,num,render,palettes,limits} from '../charts/prints/ink.mjs'
import {parseText} from '../charts/import.mjs'
const byId=id=>catalog.find(t=>t.id===id)

test('print registry contains usable examples and safe standalone SVG',()=>{
  assert.equal(catalog.length,36)
  assert.equal(new Set(catalog.map(t=>t.id)).size,catalog.length)
  for(const t of catalog){
    assert.ok(t.group&&t.name&&t.title&&t.hint,t.id)
    const data=parseText(t.rows.map(r=>r.join('\t')).join('\n'))
    const svg=render(t,data)
    assert.match(svg,/^<svg .*width="1200" height="720"/)
    assert.doesNotMatch(svg,/NaN|Infinity|undefined|<script|<image|href=/)
    assert.ok(svg.endsWith('</svg>'))
    const extra=t.rows.map(row=>[...row,...Array(limits(t).right).fill('more')])
    assert.throws(()=>render(t,extra),/列/)
  }
})
test('production labels, controls and markup never become executable or external',()=>{
  const label='</text><image href="x"/>&'
  for(const theme of Object.keys(palettes)){
    const svg=render(byId('bars'),[['城市','净流入'],[label,'-12'],['乙',24]],{title:label,source:label,theme})
    assert.ok(svg.includes(palettes[theme].bg))
    assert.match(svg,/&lt;image/)
    assert.doesNotMatch(svg,/<image|<script|示例数据/)
  }
})
test('parse rates, thousands and malformed values consistently',()=>{
  assert.equal(num('−2,325'),-2325)
  assert.equal(num('32.5％'),.325)
  for(const text of ['','1..1','1,20','5%%','Infinity','0xff',null])assert.throws(()=>num(text))
  assert.throws(()=>render(byId('gauge'),[['项目','比例'],['在途','123%']]))
  assert.throws(()=>render(byId('funnel'),[['节点','单量'],['开始',5],['结束',17]]))
  assert.throws(()=>render(byId('waterfall'),[['项目','变动'],['甲',40],['乙','']]),/第 3 行/)
  assert.throws(()=>render(byId('bars'),[['值','值'],['甲',12],['乙',1]]),/不同/)
})
test('choose a compatible chart from real columns, with or without a demo selection',()=>{
  const selected=data=>recommendPrint(data,'pie')[0]?.id
  for(const id of ['waterfall','funnel','funnelRate','profile','dual','priority','matrix','pareto','trend','columns','pyramid','gauge','radar','treemap','rangeLine','venn'])
    assert.equal(selected(byId(id).rows),id,id)
  assert.equal(selected(matrix([{year:2025,units:2},{year:2026,units:7}])),'trend')
  assert.equal(selected([['项目','变动'],['期初','30'],['返还','-10']]),'waterfall')
  assert.equal(selected([['项目','变动'],['一期','not numeric']]),undefined)
})
