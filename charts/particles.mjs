// An activity log is a list of changes, not independent observations per frame.
// The IDs stay internal: screen labels are activity totals, never people's names.
const clamp = x => Math.max(0, Math.min(1,x))
const pad = n => String(n).padStart(2,'0')
const hm = m => pad(Math.floor(m/60))+':'+pad(m%60)
const fixedSteps = 180
const settle = 16

function clockValue(t) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(t)
  return m ? +m[1]*3600 + +m[2]*60 + +(m[3]||0) : NaN
}

export function activityLog(data) {
  const unique = key => [...new Set(data.map(d=>String(d[key])))]
  const times=unique('time'), people=unique('entity'), groups=unique('group')
  const index = keys => new Map(keys.map((k,i)=>[k,i]))
  const ids=index(people), codes=index(groups)
  const clock=times.every(t=>Number.isFinite(clockValue(t)))
  if(clock) times.sort((a,b)=>clockValue(a)-clockValue(b))
  const seconds=clock&&times.some(t=>t.split(':').length===3)
  const ticks=clock?times.map(clockValue):times.map((_,i)=>i)
  const start=ticks[0], span=ticks.at(-1)-start
  const entries=times.map((time,i)=>({time,tick:ticks[i],changes:[]}))
  const stamps=index(times)
  for(const d of data){
    entries[stamps.get(String(d.time))].changes.push([ids.get(String(d.entity)),codes.get(String(d.group))])
  }
  // Store changed assignments once plus a small count vector per timestamp.
  const current=new Int16Array(people.length).fill(-1), counts=groups.map(()=>0)
  let peak=1
  for(const entry of entries){
    for(const [id,g] of entry.changes){
      if(current[id]!==-1)counts[current[id]]--
      current[id]=g
      counts[g]++
    }
    entry.totals=counts.slice()
    peak=Math.max(peak,...counts)
  }
  function at(u) {
    const tick=Math.floor(start+span*clamp(u)+1e-8)
    let lo=0,hi=entries.length
    while(hi-lo>1){
      const mid=(lo+hi)>>1
      if(entries[mid].tick<=tick)lo=mid
      else hi=mid
    }
    const entry=entries[lo]
    const time=clock?hm(Math.floor(tick/60))+(seconds?':'+pad(tick%60):''):entry.time
    return {time,index:lo,totals:entry.totals}
  }
  return {entries,people,groups,peak,at}
}

function field(log,W,H){
  const n=log.groups.length
  let cols=1,space=-1
  for(let c=1;c<=n;c++){
    const h=H/Math.ceil(n/c),w=W/c
    const available=Math.min(w*.94,h-Math.min(54,h*.24))
    if(available>space){space=available;cols=c}
  }
  const w=W/cols,h=H/Math.ceil(n/cols)
  const font=Math.min(28,w*.135,h*.116)
  const cells=log.groups.map((name,k)=>{
    const row=Math.floor(k/cols),count=Math.min(cols,n-row*cols)
    return {name,x:W/2+w*(k%cols+.5-count/2),y:h*(row+.5)+font*.79,labelY:h*row+font*.89}
  })
  const r=Math.min(13,space*.392/(Math.sqrt(log.peak)+1))
  return {cells,r,font,labelWidth:w*.94}
}

// A group owns spiral attractors, not permanent rows of points. Departures free
// one slot and only the last occupant changes target. Others keep their anchors.
export function activityField(log,W,H){
  const layout=field(log,W,H),{r,cells}=layout
  const N=log.people.length
  const members=cells.map(()=>[]), slot=new Int16Array(N)
  const groups=new Int16Array(N).fill(-1)
  const vectors=()=>new Float32Array(N)
  const x=vectors(),y=vectors(),vx=vectors(),vy=vectors(),goalX=vectors(),goalY=vectors()
  const distance=r*2.13, spacing=distance*.576
  function target(id,g,i) {
    slot[id]=i
    const a=2.39996323*i+g*1.37
    const radius=spacing*Math.sqrt(i)
    goalX[id]=cells[g].x+radius*Math.cos(a)
    goalY[id]=cells[g].y+radius*Math.sin(a)
  }
  function move(id,g) {
    const from=groups[id]
    if(g===from)return
    if(from>=0){
      const list=members[from],last=list.pop()
      if(last!==id){
        list[slot[id]]=last
        target(last,from,slot[id])
      }
    }
    target(id,g,members[g].length)
    groups[id]=g
    members[g].push(id)
    if(from<0){
      x[id]=goalX[id];y[id]=goalY[id]
    }else{
      // Vary the curvature without jitter or random state.
      const side=Math.sin((id+1)*17.24)*.137
      vx[id]=(goalY[id]-y[id])*side
      vy[id]=(x[id]-goalX[id])*side
    }
  }
  // Uniform grid: consult just the adjacent buckets for short-range repulsion.
  const cols=Math.ceil(W/distance)+3
  const heads=new Int32Array(cols*(Math.ceil(H/distance)+3)), next=new Int32Array(N)
  function integrate(){
    heads.fill(-1)
    for(let i=0;i<N;i++){
      if(groups[i]<0)continue
      vx[i]=vx[i]*.47+(goalX[i]-x[i])*.103
      vy[i]=vy[i]*.47+(goalY[i]-y[i])*.103
      x[i]+=vx[i];y[i]+=vy[i]
      x[i]=Math.max(r,Math.min(W-r,x[i]))
      y[i]=Math.max(r,Math.min(H-r,y[i]))
      const bin=(1+Math.floor(y[i]/distance))*cols+1+Math.floor(x[i]/distance)
      for(let row=bin-cols;row<=bin+cols;row+=cols){
        for(let cell=row-1;cell<=row+1;cell++){
          for(let j=heads[cell];j>=0;j=next[j]){
            const dx=x[i]-x[j],dy=y[i]-y[j],s=dx*dx+dy*dy
            if(s>=distance*distance)continue
            const repulsion=.48*(distance/Math.sqrt(s||1)-1)
            const fx=s?dx*repulsion:r,fy=dy*repulsion
            x[i]+=fx;y[i]+=fy;x[j]-=fx;y[j]-=fy
          }
        }
      }
      next[i]=heads[bin];heads[bin]=i
    }
  }
  // Integrate only on first visit; a seek or a different export frame rate
  // samples the very same trajectory. Storage stays under 3 MB for 1,200 IDs.
  const cache=[]
  let event=0
  function ensure(step){
    while(cache.length<=step){
      const tick=cache.length
      const {index}=log.at(tick/fixedSteps)
      while(event<=index){
        for(const [id,g] of log.entries[event++].changes)move(id,g)
      }
      integrate()
      cache.push({x:x.slice(),y:y.slice(),groups:groups.slice(),index})
    }
  }
  function at(u,rest=0){
    const cursor=clamp(u)*fixedSteps+(u>=1?clamp(rest)*settle:0)
    const i=Math.floor(cursor),j=Math.ceil(cursor),t=cursor-i
    ensure(j)
    const a=cache[i],b=cache[j],obs=log.at(u)
    const state=a.groups.slice()
    // Counts and colors change at the exact event even between physics ticks.
    for(let k=a.index+1;k<=obs.index;k++){
      for(const [id,g] of log.entries[k].changes)state[id]=g
    }
    const px=a.x.slice(),py=a.y.slice()
    for(let id=0;id<N;id++){
      if(state[id]<0)continue
      const f=a.groups[id]<0?1:t
      px[id]+=(b.x[id]-px[id])*f
      py[id]+=(b.y[id]-py[id])*f
    }
    return {...obs,x:px,y:py,groups:state}
  }
  return {...layout,at}
}

export function particles(project){
  const log=activityLog(project.data)
  let simulation,width,height
  return (ctx,p,stage)=>{
    const {W,H,L,T,palette,ink,text,rect,bg}=stage
    if(!simulation||width!==W||height!==H){
      simulation=activityField(log,W,H)
      width=W;height=H
    }
    const {r,cells,labelWidth,font}=simulation
    const {time,groups,x,y,totals}=simulation.at(stage.u,(p-.90)/.064)
    stage.time=time
    let most=0,total=0
    const color=k=>palette[k%palette.length]
    // One fill per group, not one canvas fill call per person.
    for(const [g,cell] of cells.entries()){
      total+=totals[g]
      if(totals[g]>totals[most])most=g
      ctx.fillStyle=color(g)
      ctx.beginPath()
      for(let id=0;id<groups.length;id++){
        if(groups[id]!==g)continue
        const cx=x[id]+L,cy=y[id]+T
        ctx.moveTo(cx+r,cy)
        ctx.arc(cx,cy,r,0,2*Math.PI)
      }
      ctx.fill()
    }
    for(const [g,cell] of cells.entries()){
      const cx=L+cell.x,cy=T+cell.labelY
      const nameWidth=Math.min(labelWidth*.55,Array.from(cell.name).length*font)
      const digits=String(totals[g])
      const countWidth=Math.min(labelWidth*.35,digits.length*font*.66)
      const gap=font*.42
      const edge=cx+(nameWidth-countWidth-gap)/2
      const w=nameWidth+gap+countWidth+font*.4
      rect(cx-w/2,cy-font*.62,w,font*1.24,bg)
      text(cell.name,edge,cy,font,color(g),'right',700,nameWidth)
      text(digits,edge+gap,cy,font,ink,'left',700,countWidth)
    }
    return cells[most].name+'占比最高   '+totals[most]+' / '+total+'   ·   '+(100*totals[most]/total).toFixed(1)+'%'
  }
}

// A deterministic fictional day with 1,000 IDs and fewer than 4,800 changes.
// No full snapshots are expanded in the input, storage or exported project.
function fictionalDay(){
  const rows=[]
  for(let i=0;i<1000;i++){
    const id='P'+String(i+1).padStart(4,'0')
    const emit=(minute,activity)=>rows.push([hm(minute),id,activity])
    const shift=(i*73)%129-64
    const end=(i*151)%181-90
    const bed=1300+(i*19)%140
    if(i%10<5){
      emit(0,'睡眠')
      emit(456+shift,'通勤')
      emit(504+shift,'工作')
      emit(1050+end,'休闲')
      emit(bed,'睡眠')
    }else if(i%10===5){
      emit(0,'睡眠')
      emit(430+shift,'通勤')
      emit(465+shift,'学习')
      emit(962+end,'居家')
      emit(bed-57,'睡眠')
    }else if(i%10===6){
      emit(0,'工作')
      emit(372+shift,'睡眠')
      emit(870+end,'居家')
      emit(1250+end,'工作')
    }else{
      emit(0,'睡眠')
      emit(470+shift,'居家')
      emit(793+end,'休闲')
      emit(bed,'睡眠')
    }
  }
  rows.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)
  return [['时刻','个体ID','活动'],...rows]
}
export const peopleSample={
  name:'千人的一天',
  title:'一千人的一天，如何展开？',
  subtitle:'每个圆点代表一人，颜色表示当前活动',
  source:'模拟数据 · 1,000 人的活动变更记录',
  rows:fictionalDay()
}
