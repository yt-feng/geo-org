// Evidence shared by the two candidate generators. As in Draco / CompassQL,
// separate conditions that invalidate an encoding from preferences among valid
// encodings. These are editorial rules, not learned probabilities.
import {metric,period,recommend,SENSITIVE} from './recommend.mjs'
import {editionReport,editions,filmProject,filmReason,prepare} from './prints/edition.mjs'

const share=/份额|占比|比重|构成|share|portion/i
const rate=/率|同比|环比|增速|rate|ratio|conversion|growth|yield|ctr|cvr/i
const target=/目标|预算|计划|target|budget|plan/i
const stage=/阶段|步骤|环节|漏斗|stage|step/i
const wholeCharts=new Set(['film-pie','film-stack','donut-race','stacked-area'])
const sameAxis=new Set(['film-columns','film-mirror','film-trend','film-smallMultiple','film-overlay',
  'film-stack','film-target','film-radar','film-highlight','film-meanLine'])
const timeline=new Set(['film-trend','film-smallMultiple','film-highlight','film-meanLine','film-connected'])
const hierarchy=new Set(['film-treemap','film-sunburst','film-splitPie'])
const special=new Set(['sector-swarm','single-swarm','connected-scatter','activity-swarm','geo-bubbles',
  'population-pyramid','rate-paths','spread-area','curve-trails','flow-network','force-clusters'])
const nUnique=values=>new Set(values).size
const short=(name='')=>name.length>14?name.slice(0,13)+'…':name
const labels=cols=>cols.slice(0,2).map(short).join('、')+(cols.length>2?'等':'')

function measure(name,cells){
  const pc=cells.filter(v=>/[%％]$/.test(String(v).trim())).length
  const percent=pc>0||/[%％]/.test(name)||rate.test(name)
  const unit=percent?'%':name.match(/[（(\[]([^）)\]]+)[）)\]]/)?.[1]||
    (/收入|营收|金额|成本|销售额|income|revenue|cost/i.test(name)?'金额':
     /销量|产量|件数|数量|订单数|volume|quantity|units/i.test(name)?'数量':
     /人口|人数|population|users|visitors/i.test(name)?'人数':'')
  return {unit,percent,mixed:pc>0&&pc<cells.length,share:share.test(name),rate:rate.test(name)}
}

// Reuse the atlas interpretation of time. Film layouts consume positional
// matrices, so order dates and resolve target/actual before validating them.
function profile([,...rows],{mapping:m,columns:head}){
  const ti=head.indexOf(m.time)
  const col=i=>rows.map(r=>r[i])
  const dates=ti<0?[]:col(ti).map(period)
  const dated=dates.length>0&&dates.every(Boolean)
  const count=ti<0?0:nUnique(dated?dates:col(ti))
  const order=head.map((_,i)=>i).filter(i=>i!==ti)
  // "指标" is often a text key, though the atlas normally treats it as a measure.
  const subject=m.entity?head.indexOf(m.entity):order.find(i=>!m.series.includes(head[i])&&
    col(i).every(v=>metric(v)===null)&&nUnique(col(i))<rows.length)
  const panel=ti>=0&&count<rows.length&&subject!=null
  const key=panel?subject:ti<0?order[0]:ti
  if(key!==ti)order.splice(order.indexOf(key),1)
  const metrics=order.map(i=>measure(head[i],col(i)))
  const names=order.map(i=>head[i])
  const mixed=nUnique(metrics.map(d=>d.unit).filter(Boolean))>1||
    metrics.some(d=>d.percent)&&metrics.some(d=>!d.percent)
  const timeWide=ti>=0&&!panel&&count===rows.length&&order.length>1&&
    order.every(i=>col(i).every(v=>metric(v)!==null))
  const swap=order.length===2&&target.test(names[1])&&!target.test(names[0])&&/实际|actual|realized/i.test(names[0])
  if(swap)order.reverse()
  const indices=[...(panel?[ti]:[]),key,...order]
  const sorted=rows.map((r,i)=>({r,date:dates[i]}))
  if(dated)sorted.sort((a,b)=>a.date.localeCompare(b.date))
  const project=r=>indices.map(i=>r[i])
  const data=[project(head),...sorted.map(({r})=>project(r))]
  const duplicate=panel?nUnique(rows.map((r,i)=>JSON.stringify([dated?dates[i]:r[ti],r[key]])))<rows.length:
    dated&&count<rows.length
  const nested=head.length===3&&ti<0&&col(1).some(v=>metric(v)===null)&&
    nUnique(col(0))<rows.length&&nUnique(rows.map(r=>JSON.stringify(r.slice(0,2))))===rows.length
  const hierarchyTime=/^(季度|quarter)$/i.test(head[0])&&/^(月份?|month)$/i.test(head[1])
  return {data,names,metrics,mixed,timeWide,swap,panel,count,duplicate,nested:nested||hierarchyTime,
    horizontal:ti<0&&m.series.length>1,temporal:ti>=0&&!panel,
    repeated:ti<0&&nUnique(col(0))<rows.length,
    incomplete:panel&&count*nUnique(col(key))!==rows.length,
    invalid:dates.some(Boolean)&&!dated}
}

function addCandidate(movies,id,data){
  if(movies.some(v=>v.id===id))return
  const t=editions.get(id)
  try{prepare(t,data)}catch{return}
  const title=data[0].slice(1,4).join('、').slice(0,64)
  movies.push({id,project:filmProject(t,data,{source:'',title}),title:t.name,reason:filmReason(t)})
}

function candidates(f){
  if(f.invalid||f.duplicate||f.incomplete||f.metrics.some(d=>d.mixed))return []
  const movies=editionReport(f.data)
  if(f.timeWide&&f.mixed&&f.names.length===2)addCandidate(movies,'film-dual',f.data)
  return movies
}

export function rankVideo(data,report,preferred){
  const {columns:head}=report
  let {mapping:m,summary,choices:atlas}=report
  // Matrix-based movies include every input field. Do not reintroduce
  // identifiers excluded by the atlas or reinterpret network edges as a tree.
  if(head.some(s=>SENSITIVE.test(s))||m.source&&m.target||head.length<2||head.length>8||data.length>5000)
    return atlas
  const f=profile(data,report)
  const movies=candidates(f)
  const {metrics,names,temporal,timeWide,panel,count,mixed}=f
  // Long series can exceed the dual chart's 12-period limit. Use independent
  // spatial axes, never truncate the series or invent an age distribution.
  if(!preferred&&mixed&&timeWide&&names.length===2&&!movies.some(c=>c.id==='film-dual')){
    const fallback=recommend(data,{time:m.time,entity:'',x:names[0],y:names[1]})
    if(fallback.choices.some(c=>c.id==='connected-scatter')){
      Object.assign(report,fallback)
      atlas=fallback.choices
      m=fallback.mapping
      summary=fallback.summary
    }
  }
  const standalone=metrics.some(x=>x.rate&&!x.share)
  const complete=atlas.some(c=>c.id==='donut-race'||c.id==='stacked-area'&&c.project.options.normalize)
  const flow=stage.test(head[0])
  const proportion=metrics.some(d=>d.percent||d.share)
  function allowed(id){
    if(wholeCharts.has(id)&&(flow||standalone||metrics.some(d=>d.mixed)||proportion&&!complete))return false
    if(mixed&&sameAxis.has(id))return false
    if(mixed&&timeWide&&m.series.length&&['ranked-bars','line-story','area-overlap','vertical-bars','donut-race','stacked-area'].includes(id))return false
    if(!id.startsWith('film-'))return true
    if(hierarchy.has(id))return f.nested&&!standalone
    if(id==='film-pyramid')return !temporal&&/年龄|岁|age/i.test(f.data[0][panel?1:0])
    if(id==='film-matrix')return names.some(h=>/象限|竞争力|吸引力|重要性|满意度/.test(h))
    if(id==='film-priority')return /难度|difficulty/i.test(names[2])
    if(id==='film-mirror')return !temporal
    if(id==='film-profile')return /左端|右端/.test(head.join(' '))
    if(id==='film-radar')return !temporal&&head.some(h=>/维度|能力|评分/.test(h))
    if(id==='film-rings')return !temporal&&!f.repeated
    if(id==='film-dual')return timeWide&&mixed
    if(id==='film-scatter')return !temporal&&(f.repeated||names.some(h=>/^(x|y|横轴|纵轴)$/i.test(h)))
    if(id==='film-target')return f.swap||target.test(names[0])
    if(id==='film-pie')return !temporal&&!f.repeated
    if(id==='film-waterfall')return !temporal&&/期初|起始|opening/i.test(f.data[1][0])
    if(timeline.has(id))return temporal
    if(f.repeated||f.horizontal)return false
    if(!m.entity&&!m.time&&head.length===2&&metric(f.data[1][0])!==null)return false
    return true
  }
  function weight(id){
    if(id===preferred)return 200
    if(!allowed(id))return -1
    if(preferred&&!editions.has(preferred)&&id===atlas[0]?.id)return 190
    if(id===atlas[0]?.id&&(special.has(id)||id==='scatter-trails'&&(m.size||/^x$/i.test(m.x)||/^y$/i.test(m.y))))return 100
    if(id==='connected-scatter'&&timeWide&&mixed)return 99
    if(id==='film-table'&&mixed)return 87
    if(id==='film-connected')return f.data.slice(1).some(r=>metric(r[1])<0)&&f.data.slice(1).some(r=>metric(r[1])>0)?93:50
    if(id==='film-smallMultiple'&&timeWide&&names.length>=4&&count>=6)return 93
    if(id==='film-trend'&&timeWide&&!m.series.length)return 94
    if(!id.startsWith('film-'))return summary.timeCount>1||complete?90:60
    if(['film-columns','film-bars','film-table','film-trend','film-smallMultiple','film-overlay','film-pie'].includes(id))
      return panel||temporal||f.horizontal?50:70
    return 110
  }
  function explain(c){
    const key=labels(names)
    if(c.id==='film-dual'&&mixed)return count+' 期，左轴读'+short(names[0])+'，右轴读'+short(names[1])+'。'
    if(c.id==='film-table'&&mixed)return key+'单位不同，逐列独立比较。'
    if(c.id==='film-smallMultiple')return count+' 期、'+names.length+' 条序列，共用刻度，分开看走势。'
    if(c.id==='film-target')return (panel?count+' 期 · ':'')+'比较'+key+'，灰条为目标，彩条为实际。'
    if(c.id==='film-priority')return (panel?count+' 期 · ':'')+labels(names.slice(0,2))+'定位，面积表示'+short(names[2])+'。'
    if(c.id==='film-bars')return (panel?count+' 期 · ':'')+short(names[0])+'共用零线，直接比较'+short(f.data[0][panel?1:0])+'间的差距。'
    if(c.id==='film-connected')return key+' · '+c.reason
    if(c.id==='film-columns')return key+' · '+c.reason
    if(c.id==='scatter-trails'&&m.x&&m.y)return short(m.x)+' × '+short(m.y)+'，'+c.reason
    if(c.id==='connected-scatter'&&m.x&&m.y)return short(m.x)+' × '+short(m.y)+'，'+c.reason
    if(c.id==='line-story'&&m.series.length&&!f.horizontal)return labels(m.series)+' · '+c.reason
    if(c.id==='line-story'&&f.horizontal)return '按列读取'+short(head[0])+'的时间序列。'+c.reason
    if(['line-story','ranked-bars','vertical-bars','donut-race'].includes(c.id)&&m.value)return short(m.value)+' · '+c.reason
    return c.reason
  }
  return [...atlas,...movies].map(c=>({c,w:weight(c.id)})).filter(d=>d.w>=0)
    .sort((a,b)=>b.w-a.w).map(({c})=>({...c,reason:explain(c)}))
}
