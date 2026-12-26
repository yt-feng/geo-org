import {excel} from './excel.mjs'
import {deck} from './deck.mjs'
import {book} from './book.mjs'
import {limits,render} from './ink.mjs'

const groups={
  '比较':['mirror','overlay','columns','bars','target','highlight','pyramid','profile','radar'],
  '变化':['waterfall','trend','connected','dual','rangeLine','meanLine','smallMultiple'],
  '构成':['treemap','sunburst','stack','pie','splitPie','pieGrid','rings'],
  '转化与进度':['funnel','funnelRate','gauge','tracks','donuts','people','units'],
  '关系与分布':['priority','matrix','pareto','scatter','table','venn']
}
export const catalog=[...excel,...deck,...book].map(t=>({
  ...t,group:Object.keys(groups).find(k=>groups[k].includes(t.id))
}))
const signals={
  waterfall:/变动|增减|贡献|增量|净增|delta|change/i,
  pyramid:/年龄|岁|age.group/i,
  target:/目标|预算|计划|target|budget/i,
  priority:/难度|重要性|满意度/,
  matrix:/象限|竞争力|吸引力|重要性|满意度/,
  profile:/左端|右端/,
  people:/参与率|支持率/,
  funnelRate:/步骤|阶段|环节|漏斗|stage|step/i,
  funnel:/步骤|阶段|环节|漏斗|stage|step/i,
  pareto:/原因|投诉|缺陷|故障|缺点|defect/i,
  treemap:/子类|大类|一级|二级|细类|子项|subcategory/i,
  tracks:/达成率|完成率|进度|progress/i,
  rangeLine:/下限|最高|最低|上限|四分位|中位数/,
  pie:/占比|份额|比重|share/i,
  radar:/维度|能力|评分/,
  scatter:/散点|横轴|纵轴|^x$|^y$/i,
  mirror:/去年|上年|同期|之前|之后|对照/,
  connected:/净流量|净流入|净流出/
}
export function recommendPrint(data,preferred){
  const head=data[0].map(String)
  const time=/^(年|月|季度|周期|期数|周次|年度)$|月份|日期|年份|时间|year|month|date|time/i.test(head[0])||data.slice(1).every(r=>/^(?:\d{4}(?:[-./年]\d{1,2})?|Q[1-4]|\d{1,2}月)$/.test(r[0]))
  const repeated=new Set(data.slice(1).map(row=>row[0])).size<data.length-1
  function score(t){
    const bonus=t.id===preferred?5:0
    if(t.id==='gauge'&&data.length===2&&signals.tracks.test(head[1]))return 130
    if(t.id==='waterfall'&&/期初|起始|opening/i.test(data[1]?.[0]))return 125
    if(t.id==='dual'&&head.length===3&&time&&(/率|%|比/.test(head[2])||head.slice(1).every(h=>/[（(]/.test(h))&&head[1].split(/[（(]/)[1]!==head[2].split(/[（(]/)[1]))return 115
    if(t.id==='scatter'&&repeated&&head.length===3)return 85+bonus
    if(t.id==='connected'&&!time)return bonus
    if(signals[t.id]&&head.some(s=>signals[t.id].test(s)))return 100+bonus
    if(time&&t.id==='trend')return 90+bonus
    return bonus+({bars:18,columns:16,table:14,trend:12,smallMultiple:10,treemap:9,scatter:8,stack:7}[t.id]??0)
  }
  const matches=[]
  for(const t of [...catalog].sort((a,b)=>score(b)-score(a))){
    const {lo,hi,left,right}=limits(t)
    if(data.length-1<lo||data.length-1>hi||head.length<left||head.length>right)continue
    try{render(t,data)}catch{continue}
    matches.push(t)
    if(matches.length===4)break
  }
  return matches
}
