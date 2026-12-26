import {land} from './land.mjs'
import {timeline, compact} from './events.mjs'

// Both charts share a single time cursor, but never infer a zero from an
// absent observation. Preserve the last observed value until the next date.
function cursor(frames, u) {
  const t = Math.max(0, Math.min(1, u)) * (frames.length - 1)
  const i = Math.floor(t + 1e-9)
  return [frames[i], frames[Math.min(frames.length - 1, i + 1)], Math.max(0, t - i)]
}
const mix = (a,b,t) => a == null || b == null || !t ? a : a + t * (b-a)
const distinct = xs => [...new Set(xs)]
const fmt = n => n >= 1e8 ? compact(n / 1e8) + '亿' : n >= 1e4 ? compact(n / 1e4) + '万' : compact(n)
function nice(max) {
  if(!max) return 1
  const power = 10 ** Math.floor(Math.log10(max))
  return ([1,1.5,2,2.5,3,4,5,6,8,10].find(n => n*power >= max) || 10) * power
}

// Static normalised data, independent of frame size. The same city's centre
// and the same size's area must stay fixed, even while the leader changes.
export function geoSeries({data, options = {}}) {
  const {rows} = timeline(data)
  const threshold = Math.max(0, options.threshold ?? 0)
  const frames = rows.map(group => new Map(group.map(row=>[row.entity,row.size])))
  const places = new Map()
  for(const {entity,x,y,size} of data) {
    const previous = places.get(entity)
    if(!previous || size>previous.peak) places.set(entity,{entity,x,y,peak:size})
  }
  const cities = [...places.values()].sort((a,b)=>b.peak-a.peak)
  const maximum = cities[0].peak || 1
  const focus = options.focusEntity || cities[0].entity
  function at(u) {
    const [from,to,t] = cursor(frames,u)
    const visible = []
    for(const city of cities) {
      const v = mix(from.get(city.entity),to.get(city.entity),t)
      if(v>0 && v>=threshold) visible.push({...city, size:v, radius:Math.sqrt(v / maximum)})
    }
    return visible.sort((a,b)=>b.size-a.size)
  }
  return {cities,threshold,maximum,focus,at}
}

// Equidistant cylindrical map. Choose the longitude seam in the largest
// unoccupied interval when a short arc straddles the date line.
export function geoViewport(cities, left, top, width, height, padding) {
  const lon=cities.map(c=>c.x).sort((a,b)=>a-b), lat=cities.map(c=>c.y)
  let lo=lon[0], hi=lon.at(-1)
  for(let k=1;k<lon.length;k++) {
    if(360-(lon[k]-lon[k-1])<hi-lo) {lo=lon[k]; hi=lon[k-1]+360}
  }
  if(hi-lo>245){lo=-180;hi=180}
  const midX=(lo+hi)/2, midY=(Math.min(...lat)+Math.max(...lat))/2
  const cos=Math.max(.35,Math.cos(midY*Math.PI/180))
  const scale=Math.min((width-padding*2)/(Math.max(12,hi-lo)*cos),
    (height-padding*2)/Math.max(8,Math.max(...lat)-Math.min(...lat)))
  const sx=scale*cos, sy=scale
  const X=x=>left+width/2+(x-midX)*sx
  const Y=y=>top+height/2-(y-midY)*sy
  // Project only once per layout. Split polygons are repeated on either
  // side of the seam, never joined across an ocean.
  const paths=[]
  for(const ring of land) {
    const offsets = hi>180 ? [0,360] : [0]
    for(const offset of offsets){
      const xy=[]
      let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity
      for(let i=0;i<ring.length;i+=2){
        const x=X(ring[i]/100+offset), y=Y(ring[i+1]/100)
        xmin=Math.min(xmin,x);ymin=Math.min(ymin,y)
        xmax=Math.max(xmax,x);ymax=Math.max(ymax,y)
        xy.push(x,y)
      }
      if(xmax>=left && xmin<=left+width && ymax>=top && ymin<=top+height)paths.push(xy)
    }
  }
  return {project:({x,y})=>[X(x<lo?x+360:x),Y(y)],paths}
}

function mapLayout(model,left,top,width,height,radius) {
  const view = geoViewport(model.cities,left,top,width,height,radius+16)
  const points=new Map(), boxes=[], labels=new Map()
  const ordered=model.cities.slice().sort((a,b)=>Number(b.entity===model.focus)-Number(a.entity===model.focus))
  for(const city of ordered){
    const [x,y]=view.project(city)
    const r=radius*Math.sqrt(city.peak/model.maximum)
    points.set(city.entity,{x,y,r})
    if(city.peak>=model.threshold)boxes.push([x-r-3,y-r-3,x+r+3,y+r+3])
  }
  // Place the most important labels against the largest possible circles for
  // the full film. Smaller bubbles never cause a label to jump to a new side.
  for(const city of ordered){
    if(labels.size>=6)break
    if(city.peak<model.threshold || !city.peak)continue
    const {x,y,r}=points.get(city.entity)
    const half=Math.min(75,Array.from(city.entity).length*12)
    for(const [dx,dy] of [[0,-1],[1,0],[-1,0],[0,1],[1,1],[-1,-1],[1,-1],[-1,1]]){
      const cx=x+dx*(r+half+10),cy=y+dy*(r+22)
      const x1=cx-half,x2=cx+half,y1=cy-15,y2=cy+15
      if(x1<left || y1<top || x2>left+width || y2>top+height)continue
      if(boxes.some(([a,b,c,d])=>x2>a && x1<c && y2>b && y1<d))continue
      boxes.push([x1-5,y1-6,x2+5,y2+6])
      labels.set(city.entity,{cx,cy,half})
      break
    }
  }
  return {paths:view.paths,points,labels}
}

function geography(project) {
  const model=geoSeries(project)
  const {focus,maximum,threshold}=model
  let layout,key
  return (ctx,p,s)=>{
    const {L,T,B,W,H,wide,tall,grid,palette,accent,soft,ink,text,line,rect}=s
    const visible=model.at(s.u)
    const radius=wide?39:33
    const width=wide?W*.705:W
    const top=T+(tall?148:94),height=wide?B-top-18:tall?Math.min(625,H*.48):H-201
    if(key!==W+':'+H){
      key=W+':'+H
      layout=mapLayout(model,L,top,width,height,radius)
    }
    const {paths,points,labels}=layout
    const color=name=>name===focus?accent:palette[0]
    const cy=T+(tall?72:42)
    text('面积 · '+(project.options?.sizeLabel||'规模'),L,cy,25,soft,'left',400,width*.23)
    const reference=nice(maximum)
    for(let i=0;i<3;i++){
      const value=reference*[.1,.5,1][i]
      const r=radius*Math.sqrt(value/maximum)
      const x=L+width*(.25+.222*i)+r
      ctx.beginPath();ctx.arc(x,cy,r,0,2*Math.PI)
      ctx.strokeStyle=soft;ctx.lineWidth=1.5;ctx.stroke()
      text(fmt(value),x+r+9,cy,25,ink,'left',400,width*.222-2*r-14)
    }
    ctx.save()
    ctx.beginPath();ctx.rect(L,top,width,height);ctx.clip()
    ctx.fillStyle=grid;ctx.beginPath()
    for(const path of paths){
      ctx.moveTo(path[0],path[1])
      for(let k=2;k<path.length;k+=2)ctx.lineTo(path[k],path[k+1])
      ctx.closePath()
    }
    ctx.fill('evenodd')
    for(const d of visible){
      const {x,y}=points.get(d.entity)
      ctx.beginPath();ctx.arc(x,y,d.radius*radius,0,2*Math.PI)
      ctx.fillStyle=color(d.entity)
      ctx.globalAlpha=d.entity===focus ? .95 : .77
      ctx.fill();ctx.globalAlpha=1
      ctx.strokeStyle=color(d.entity);ctx.lineWidth=1.5;ctx.stroke()
    }
    for(const d of visible){
      const tag=labels.get(d.entity)
      if(tag)text(d.entity,tag.cx,tag.cy,23,d.entity===focus?accent:ink,'center',700,tag.half*2)
    }
    ctx.restore()
    const detail=wide||tall
    const x=wide?L+width+50:L, right=L+W, y=wide?T+26:top+height+(tall?61:17)
    const available=right-x
    text((threshold>0?'≥ '+fmt(threshold)+' · ':'')+visible.length+' 个地点',x,y,24,soft,'left',400,available*.66)
    if(!wide)text('Natural Earth',right,y,20,soft,'right',400,available*.29)
    else text('Natural Earth',right,B-16,20,soft,'right')
    const count=detail?6:3
    const dy=(B-y-(wide?55:12))/count
    for(const [i,d] of visible.slice(0,count).entries()){
      const px=detail?x:x+i*available/count, py=detail?y+dy*(i+.62):B-30
      const length=detail?available:available/count-20
      if(detail)line(px,py-dy*.46,right,py-dy*.46,grid)
      rect(px,py-6,12,12,color(d.entity))
      text(d.entity,px+22,py,detail?29:25,ink,'left',400,length*.5-23)
      text(fmt(d.size),px+length,py,detail?32:27,color(d.entity),'right',700,length*.48)
    }
  }
}

function lowerAge(label) {
  const s=label.trim()
  if(/^(?:[<≤]|under|less than|未满)|以下$/.test(s.toLowerCase()))return -1
  const match=s.match(/[0-9]+/)
  return match?Number(match[0]):Infinity
}
function genderOrder(name) {
  if(/^(?:男|男性|男生|men|males?|m)$/i.test(name))return -1
  if(/^(?:女|女性|女生|women|females?|f)$/i.test(name))return 1
  return 0
}

export function pyramidSeries({data}) {
  const {rows}=timeline(data)
  // Age bands remain fixed even as cohorts move up the pyramid.
  const bands=distinct(data.map(d=>d.entity)).sort((a,b)=>lowerAge(a)-lowerAge(b))
  const sides=distinct(data.map(d=>d.group)).sort((a,b)=>genderOrder(a)-genderOrder(b))
  const max=nice(Math.max(...data.map(d=>d.value)))
  const frames=rows.map(group=>{
    const bySide=new Map(sides.map(g=>[g,new Map()]))
    for(const d of group)bySide.get(d.group).set(d.entity,d.value)
    return sides.map(side=>bands.map(age=>bySide.get(side).get(age)))
  })
  function at(u){
    const [from,to,t]=cursor(frames,u)
    const values=from.map((col,j)=>col.map((v,i)=>mix(v,to[j][i],t)))
    const totals=values.map(col=>col.includes(undefined)?null:col.reduce((sum,v)=>sum+v,0))
    const total=totals.includes(null)?null:totals[0]+totals[1]
    return {values,totals,total}
  }
  return {at,bands,sides,max}
}

function pyramid(project){
  const {at,bands,sides,max}=pyramidSeries(project)
  return (ctx,p,s)=>{
    const {L,R,T,B,W,tall,ink,grid,soft,palette,text,rect,line}=s
    const {values,totals,total}=at(s.u)
    const middle=(L+R)/2
    const pad=s.wide?83:64
    const span=W*.5-pad
    const top=T+(tall?181:118),bottom=B-(tall?92:59)
    const step=(bottom-top)/bands.length
    const thickness=Math.min(tall?81:52,step*.79)
    const colors=[palette[0],palette[1]]
    const digits=v=>v==null?'未报齐':fmt(v)
    const unit=project.options?.unit
    const smallY=T+(tall?28:17),bigY=T+(tall?92:58)
    text('合计'+(unit?' · '+unit:''),middle,smallY,25,soft,'center',400,W*.38)
    text(digits(total),middle,bigY,tall?54:41,ink,'center',700,W*.4)
    const every=Math.max(1,Math.ceil(22/step))
    for(let i=0;i<bands.length;i++){
      const y=bottom-step*(i+.5)
      if(i%every===0)text(bands[i],middle,y,Math.min(step*every*.81,28),soft,'center',400,pad*2-18)
    }
    for(let j=0;j<2;j++){
      const sign=j===0?-1:1
      const x=middle+sign*pad
      const edge=j===0?L:R
      const align=j===0?'left':'right'
      text(sides[j],edge,smallY,26,colors[j],align,700,W*.26)
      text(digits(totals[j]),edge,bigY,tall?44:35,colors[j],align,700,W*.27)
      const intervals=s.wide?4:2
      for(let k=0;k<=intervals;k++){
        const px=x+sign*span*k/intervals
        line(px,top,px,bottom,grid,k===0?2:1)
        text(fmt(max*k/intervals),px,bottom+(tall?48:28),23,soft,k===intervals?align:'center',400,span*.61/intervals)
      }
      for(const [i,value] of values[j].entries()){
        const y=bottom-step*(i+.5)
        if(value==null){
          text('—',x+sign*18,y,Math.min(step,22),soft,'center')
          continue
        }
        const width=span*value/max
        rect(j===0?x-width:x,y-thickness/2,width,thickness,colors[j])
      }
    }
    if(total==null)return '破折号表示缺失，该期不合计'
    // Only assert a largest age band at a real observation, not midway through
    // an interpolation. The global header already supplies the current date.
    if(total===0 || s.u!==1)return
    const sums=bands.map((_,i)=>values[0][i]+values[1][i])
    const n=Math.max(...sums),i=sums.indexOf(n)
    if(sums.lastIndexOf(n)===i)return bands[i]+' 人数最多，占 '+(100*n/total).toFixed(1)+'%'
  }
}

export function places(project) {
  return project.templateId==='geo-bubbles'?geography(project):pyramid(project)
}

// City centres rounded to 0.01 degree from Natural Earth 1:110m populated places:
// https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_populated_places_simple.geojson
// Synthetic values only. The two endpoint sizes below are millions of people.
const sites=[
  ['纽约',-74,40.72,8,13],['伦敦',-.12,51.50,7,11],['墨西哥城',-99.13,19.44,2,16],
  ['利马',-77.05,-12.05,.8,8],['圣保罗',-46.63,-23.56,2,15],['芝加哥',-87.64,41.85,3,6],
  ['洛杉矶',-118.23,34.05,1,9],['布宜诺斯艾利斯',-58.43,-34.61,3,8],['巴黎',2.35,48.86,5,7],
  ['拉各斯',3.39,6.45,.4,22],['约翰内斯堡',28.03,-26.17,.2,7],['开罗',31.25,30.05,2,14],
  ['内罗毕',36.81,-1.28,.2,5],['金沙萨',15.31,-4.33,.1,12],['伊斯坦布尔',28.97,41.02,.9,8],
  ['莫斯科',37.61,55.75,2,8],['孟买',72.88,19.07,2,24],['曼谷',100.51,13.75,1,8],
  ['雅加达',106.83,-6.17,.6,19],['东京',139.75,35.69,6,15],['上海',121.43,31.22,3,18],
  ['马尼拉',120.98,14.61,1,8],['悉尼',151.21,-33.87,.9,6],['首尔',127,37.57,1,9]
]
const cities=[['年份','城市','经度','纬度','人口']]
const people=[['年份','年龄段','性别','人数']]
for(let i=0;i<=10;i++){
  for(const [name,x,y,start,end] of sites){
    const n=start*(end/start)**(i/10)
    cities.push([1950+i*10,name,x,y,Math.round(n*1e6)])
  }
  for(let band=0;band<17;band++){
    const age=band*5, name=age===80?'80+':age+'–'+(age+4)
    for(const group of ['男','女']){
      const female=group==='女'
      const survival=1/(1+Math.exp((age-55-i*2.6-(female?4:0))/9))
      const cohort=.62*Math.exp(-((band-.86*i-1)**2)/7)
      const base=.62+.3*Math.exp(-band*.11)-.025*i
      const count=1e6*(base+cohort)*survival*(female ? .99 : 1.01)
      people.push([1950+i*5,name,group,Math.round(count)])
    }
  }
}
export const placeSamples=[
  {name:'城市人口地图',title:'大城市的增长集中在哪里？',subtitle:'24 座城市 · 圆面积代表人口',
    source:'模拟人口 · 城市中心坐标按 0.01° 取整',rows:cities},
  {name:'人口金字塔',title:'一代人如何改变年龄结构？',subtitle:'每五年一个截面 · 最高年龄档为 80 岁及以上',
    source:'模拟人口 · 按年龄与性别分组',rows:people}
]
