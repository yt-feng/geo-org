import {excel} from './move-excel.mjs'
import {deck} from './move-deck.mjs'
import {book} from './move-book.mjs'
import {excel as sheetTypes} from './excel.mjs'
import {book as storyTypes} from './book.mjs'
import {num,f} from './ink.mjs'

export function editionArtist(id){
  return sheetTypes.some(t=>t.id===id)?excel:storyTypes.some(t=>t.id===id)?book:deck
}

// Read the same callout as the film at each selected pose. No canvas, fonts,
// encoding or animation loop; the artist owns all totals, ties and denominators.
const noop=()=>{}
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>{const t=clamp(x);return t*t*(3-2*t)}
const pen={
  w:1080,h:560,series:false,clamp,ease,mix:(a,b,t)=>a+(b-a)*t,
  num,f,pct:v=>f(v*100)+'%',c:Array(8).fill('#000000'),
  ink:'#000000',bg:'#000000',muted:'#000000',grid:'#000000',
  text:noop,rect:noop,line:noop,path:noop,circle:noop,arc:noop,
  alpha:(a,fn)=>{if(a>0)fn()},
  ctx:{save:noop,beginPath:noop,rect:noop,clip:noop,restore:noop}
}
const brief=s=>{
  const chars=Array.from(s)
  return chars.length>14?chars.slice(0,13).join('')+'…':s
}

// The book time-series playhead is a blend of linear and smoothstep motion.
// Invert it to land on a recorded observation, not an animated in-between.
function lineClock(ratio){
  let lo=0,hi=1
  for(let i=0;i<40;i++){
    const x=(lo+hi)/2
    if(.78*x+.22*ease(x)<ratio)lo=x
    else hi=x
  }
  return hi
}
const cut=(t,label)=>({t,label})
function lineStops(id,head,rows){
  const last=rows.length-1
  const values=rows.map(r=>r.slice(1).map(num))
  const lead=a=>a.indexOf(Math.max(...a))
  const note=(i,tag)=>{
    const a=values[i]
    const j=id==='highlight'?0:lead(a)
    const desc=id==='meanLine'?(a[0]===a[1]?'两组持平':brief(head[j+1])+' 领先 '+f(Math.abs(a[0]-a[1]))):
      brief(head[j+1])+' '+rows[i][j+1]
    const t=i===0||i===last||id==='meanLine'?i/last:lineClock(i/last)
    const when=(rows.filter(r=>r[0]===rows[i][0]).length>1?'第 '+(i+1)+' 项 ':'')+brief(rows[i][0])
    return cut(t,tag+' · '+when+' '+desc)
  }
  const stops=[note(0,'起点')]
  let event
  for(let i=1;i<last;i++){
    const a=values[i-1],b=values[i],j=lead(b)
    const cross=id==='connected'&&a[0]*b[0]<0
    const unique=v=>v.filter(x=>x===Math.max(...v)).length===1
    const pass=id!=='highlight'&&j!==lead(a)&&unique(a)&&unique(b)
    const size=id==='highlight'?Math.abs(a[0]-b[0]):Math.max(...a.map((v,k)=>Math.abs(v-b[k])))
    const tag=cross?(b[0]>0?'转正':'转负'):pass?'领先者变化':'途中'
    const priority=cross||pass?1:0
    if(!event||priority>event.priority||(priority===event.priority&&size>event.size))
      event={i,tag,size,priority}
  }
  if(event?.size>0)stops.push(note(event.i,event.tag))
  stops.push(note(last,'终点'))
  return stops
}

// Times here are normalized artist positions, *not* wall-clock fractions.
// Static comparisons visit the chart's own stages, never imaginary periods.
export function readings(id,head,rows){
  const artist=editionArtist(id)
  function at(t,caption){
    let label
    const focus=(name,value,detail)=>{label=caption(brief(name),value,detail)}
    artist({...pen,id,head,rows,t,focus,frames:[{time:'',rows}]})
    return cut(t,label)
  }
  const first=brief(head[1]),last=brief(head.at(-1))
  const end=caption=>at(1,caption)
  const pair=(name,v)=>name+' '+v
  const leader=col=>(name,v)=>col+' · '+name+' '+v
  switch(id){
    case 'trend': case 'highlight': case 'connected': case 'smallMultiple': case 'meanLine':
      return lineStops(id,head,rows)
    case 'mirror':
      return [cut(.18,'共用标尺对比两侧'),cut(.62,'按绝对差额排序'),end((n,v)=>'最大差额 · '+n+' '+v)]
    case 'waterfall':{
      const changes=rows.slice(1).map(r=>Math.abs(num(r[1])))
      const i=changes.indexOf(Math.max(...changes))+1
      return [at(0,pair),at(.91*(i+.05)/rows.length,(n,v)=>n+'后累计 '+v),end(pair)]
    }
    case 'funnel':
      return [cut(.12,'逐步查看留存'),at(.72,(n,v)=>n+' · 总体转化率 '+v),end((n,v)=>v==='0'?'各步人数相同':'单步减少最多 · '+n+' 减少 '+v)]
    case 'profile':
      return [cut(.15,'以 4 分为中点'),cut(.65,'逐项对照两端特征'),end((n,v)=>'离中点最远 · '+n+' '+v)]
    case 'dual':
      return [at(0,leader(last)),cut(.5,'对照左右轴 · '+first+'与'+last),end(leader(last))]
    case 'priority': case 'matrix':
      return [cut(.25,'比较横轴 · '+first),at(.65,(n,v,d)=>d+' · '+v),end((n,v)=>'选中分区 · '+n+' '+last+' '+v)]
    case 'pareto':
      return [cut(.29,'按贡献降序排列'),cut(.68,'追踪累计占比'),end((n,v)=>n+'累计占 '+v)]
    case 'pyramid':
      return [cut(.17,'从下至上对照两组'),end((n,v)=>'合计最多 · '+n+' '+v)]
    case 'treemap': case 'sunburst':
      return [cut(.06,'比较各大类'),cut(.5,'展开子项占比'),end((n,v)=>'最大子项 · '+n+' 占整体 '+v)]
    case 'gauge':
      return [cut(.26,'每格 20 个百分点'),at(.66,pair),end(pair)]
    case 'tracks':
      return [cut(.345,'对比进度与 50% 刻度'),end((n,v)=>'不低于平均进度 · '+v+' 项')]
    case 'overlay':
      return [at(0,leader(first)),cut(.47,'同一零点逐列比较'),end(leader(last))]
    case 'radar':
      return [cut(.24,'沿各轴比较两组评分'),end((n,v)=>'最大差值 · '+n+' '+v)]
    case 'funnelRate':
      return [at(0,(n,v)=>'起始环节 · '+n+' '+v),end((n,v,d)=>n+' '+v+' · '+d)]
    case 'people': case 'units':
      return [cut(.18,id==='people'?'每个图标代表 10%':'每个图标代表 1 人'),end((n,v,d)=>n+' '+v+' · '+d)]
    case 'rings': case 'pieGrid':
      return [at(0,leader(brief(head[id==='pieGrid'?2:1]))),end(leader(last))]
    case 'target':
      return [cut(.32,'比较实际与目标'),cut(.69,'对照各项差额'),end((n,v,d)=>n+' · '+(v==='—'?d:'达成率 '+v+' · '+d.split(' · ').at(-1)))]
    case 'rangeLine':
      return [cut(.26,'沿折线查看各组区间'),end((n,v,d)=>'最宽区间 · '+n+' '+d.split(' · 最宽区间 ').at(-1))]
    case 'donuts':
      return [cut(.355,'对照 50% 刻度'),end((n,v,d)=>n+' '+v+' · '+d)]
    case 'scatter':
      return [cut(.3,'沿各组观测点追踪坐标'),end((n,v)=>last+'最高 · '+n+' '+v)]
    case 'columns': case 'table':
      return [cut(.2,id==='table'?'按列比较各项数值':'沿零线对照柱高'),end(leader(last))]
    case 'stack':
      return [cut(.14,'查看各组合计'),cut(.5,'沿色带比较构成'),end((n,v,d)=>n+' '+v+' · '+d)]
    case 'bars':
      return [cut(.24,'对照零线两侧'),end((n,v,d)=>n+' '+v+' · '+d)]
    case 'pie':
      return [at(0,(n,v)=>n+' 占 '+v),cut(.65,'比较各扇区占比'),end((n,v)=>'整体构成 · '+n+' 占 '+v)]
    case 'splitPie':
      return [at(.15,(n,v)=>n+' 占整体 '+v),cut(.6,'展开子项'),end((n,v,d)=>n+' '+v+' · '+d)]
    case 'venn':
      return [cut(.08,brief(rows[0][0])+' · '+brief(rows[0][1])),cut(.52,'对照三个概念'),cut(1,'查看共同部分')]
    default:return []
  }
}
