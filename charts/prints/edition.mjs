import {catalog,recommendPrint} from './catalog.mjs'
import {matrix,num,check,render,limits} from './ink.mjs'

export const editions=new Map(catalog.map(t=>['film-'+t.id,t]))
const timeName=/^(日期|年份|时间|年度|月份|时期|季度|年份标签|期次|期数|年|月|快照|time|month|period|quarter|year|date|snapshot)$/i
const dualKey=new Set(['treemap','sunburst','profile','splitPie','scatter'])
export const dimensionsFor=id=>dualKey.has(id)?2:1
const cues={
  mirror:'两侧同尺展开，逐项对比差距',waterfall:'逐笔追踪增减，核对期末合计',funnel:'沿流程核对各环节留存与转化',
  profile:'在相反特征间跟踪评分偏向',dual:'同步比较左右轴的两项指标',priority:'用两条均值线定位重点，面积表示难度',
  pareto:'按贡献排序，跟踪累计占比',pyramid:'逐年龄段对照两组人数',matrix:'沿均值分界逐项比较位置',
  treemap:'按面积比较大类和内部构成',sunburst:'从内圈类别追踪到外圈子项',gauge:'沿区间核对实际进度与目标差额',
  tracks:'按同一标尺对照多项进度',overlay:'用同一零点比较各组数值',radar:'逐轴比较轮廓差异',
  funnelRate:'比较相邻两步的增减幅度',people:'用十个图形拆解各组比例',units:'按每十人的口径直观对照',
  rings:'对比同一组的多项达成率',target:'追踪实际值与目标线的差额',pieGrid:'对照各组内部结构与独立指标',
  rangeLine:'沿时间对照波动区间和折线',meanLine:'跟踪两组走势与共同均值',donuts:'对照各项目的已完成与剩余占比',
  scatter:'按观测顺序追踪各组坐标变化',trend:'追踪各序列走势并比较最新值',columns:'依次比较各组柱高',
  bars:'从零线两侧比较正负与大小',stack:'分层累加并核对各组合计',pie:'按扇区拆解总量构成',
  splitPie:'从大类下钻到子项占比',smallMultiple:'在同一标尺上并行追踪变化',venn:'依次说明三个概念及交集',
  table:'逐项比较表中各列的相对大小',highlight:'突出主线并跟踪与对照组的差距',connected:'跟踪过零时点与正负方向'
}
export function filmProject(t,data=t.rows,config={}){
  return {version:1,templateId:'film-'+t.id,title:config.title??t.title,source:config.source??'示例数据',
    subtitle:config.subtitle??'',duration:config.duration??14,aspect:config.aspect??'1:1',
    theme:config.theme??'midnight',fps:30,options:{},data}
}
function clean(data){
  check(Array.isArray(data)&&data.length>1&&data.length<=5000,'请提供含表头的表格，最多 4999 行数据。')
  check(Array.isArray(data[0])&&data[0].length>=2&&data[0].length<=8,'请提供包含 2–8 列的表格。')
  check(new Set(data[0].map(v=>String(v).trim())).size===data[0].length,'请使用不同的列名。')
  return data.map((row,i)=>{
    check(Array.isArray(row)&&row.length===data[0].length,'第 '+(i+1)+' 行与表头列数不符。')
    return row.map((v,j)=>{
      check((typeof v==='string'||Number.isFinite(v))&&String(v).trim()&&String(v).length<=240,
        '请检查第 '+(i+1)+' 行第 '+(j+1)+' 列，不能留空。')
      return String(v).trim()
    })
  })
}
function groupByPeriod(data){
  const [head,...rows]=data
  const column=head.findIndex(h=>timeName.test(h))
  if(column<0||head.length<3)return
  const groups=new Map()
  const strip=row=>row.filter((_,j)=>j!==column)
  for(const row of rows){
    const key=row[column]
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(strip(row))
  }
  if(groups.size<2||groups.size>240)return
  const labels=strip(head)
  // Recurring quarter labels in a wide trend table are not snapshots.
  const numericKeys=rows.every(row=>{try{num(strip(row)[0]);return true}catch{return false}})
  if(numericKeys&&!/对象|门店|地区|品牌|公司|国家|实体|类别|年龄|代码|id|entity|name/i.test(labels[0]))return
  return {head:labels,groups:[...groups].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}))}
}
function snapshots(t,periods){
  const {groups,head}=periods
  const dimensions=dimensionsFor(t.id)
  const key=r=>JSON.stringify(r.slice(0,dimensions))
  const keys=groups[0][1].map(key)
  return groups.map(([time,items])=>{
    const byKey=new Map(items.map(r=>[key(r),r]))
    check(items.length===keys.length&&byKey.size===items.length&&keys.every(k=>byKey.has(k)),
      '每期需包含相同的对象，且同一期不能重复。')
    const rows=keys.map(k=>byKey.get(k))
    render(t,[head,...rows])
    return {time,rows}
  })
}

export function prepare(t,input){
  const data=clean(input)
  const periods=groupByPeriod(data)
  const {left,right}=limits(t)
  if(t.id!=='venn'&&periods&&periods.head.length>=left&&periods.head.length<=right&&
     (data[0].length>right||periods.groups.some(([,rows])=>rows.length>1))){
    const frames=snapshots(t,periods)
    return {data,head:periods.head,frames}
  }
  render(t,data)
  return {data,head:data[0],frames:[{time:'',rows:data.slice(1)}]}
}
export function interpolate(t,frames,progress){
  const at=progress*(frames.length-1),i=Math.floor(at)
  if(Math.abs(at-Math.round(at))<1e-9)return frames[Math.round(at)]
  const a=frames[i],b=frames[Math.min(i+1,frames.length-1)]
  if(a===b||at===i)return a
  const q=at-i,u=q*q*(3-2*q)
  const n=dimensionsFor(t.id)
  const rows=a.rows.map((row,k)=>row.map((v,j)=>{
    const next=b.rows[k][j]
    if(j<n||v===next)return v
    if(t.id==='scatter'&&[v,next].some(x=>/^(?:NA|#?N\/A)$/i.test(x)))return q<.5?v:next
    const x=num(v)*(1-u)+num(next)*u
    return /[%％]/.test(v+next)?String(100*x)+'%':String(x)
  }))
  return {rows,time:a.time+' → '+b.time}
}
export function suggestions(input,preferred){
  const data=clean(matrix(input)),p=groupByPeriod(data)
  const out=[]
  const seen=new Set()
  function add(t){
    if(!t||seen.has(t.id)||out.length>=5)return
    seen.add(t.id)
    let setup
    try{setup=prepare(t,data)}catch{return}
    const count=setup.frames.length,series=count>1
    const reason=(series?count+' 期连续变化 · ':'')+cues[t.id]
    const title=setup.head.slice(1,4).join('、').slice(0,64)
    out.push({id:'film-'+t.id,title:t.name,reason,
      project:filmProject(t,data,{title,source:'',duration:Math.min(36,Math.max(12,Math.ceil((series?count:setup.frames[0].rows.length)*1.45)))})})
  }
  if(preferred)add(editions.get('film-'+preferred))
  if(p&&(p.groups[0][1].length>1||data[0].length===3&&/进度|完成率|progress/i.test(p.head[1]))){
    for(const t of recommendPrint([p.head,...p.groups[0][1]]))add(t)
    if(out.length)return out
  }
  const head=data[0].join(' ')
  if(/大类|明细|明細/.test(head))add(editions.get('film-splitPie'))
  if(/准时|按时|合格率/.test(head))add(editions.get('film-pieGrid'))
  if(/十人|每十|每10/.test(head))add(editions.get('film-units'))
  if(data[0].length>=3&&data.slice(1).every(row=>row.slice(1).every(v=>/[%％]$/.test(v))))add(editions.get('film-rings'))
  for(const t of recommendPrint(data))add(t)
  return out
}
export function editionReport(input){
  const data=matrix(input)
  if(data.length>5000||data[0]?.length>8||data.length<2)return []
  try{return suggestions(data)}catch{return []}
}
export function filmReason(t){return cues[t.id]}
