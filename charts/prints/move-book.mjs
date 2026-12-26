// Comparison films. All positions are evaluated from the playhead, never from a previous frame.
const TAU = Math.PI * 2
const sum = list => list.reduce((a, b) => a + b, 0)
const peak = list => list.indexOf(Math.max(...list))
const phase = (g, a, b) => g.series ? 1 : g.ease((g.t-a)/(b-a))
const show = (g, col) => g.rows.some(r => /[%％]$/.test(r[col])) ? v => g.pct(v) : v => g.f(v)
const sign = (v, fmt) => (v > 0 ? '+' : '') + fmt(v).replace(/%$/, ' 个百分点')
const points = pairs => 'M' + pairs.map(p => p.join(',')).join(' L')
const at = (a, i, mix) => mix(a[Math.floor(i)], a[Math.ceil(i)], i % 1)
const where = (g, n) => {
  const p=(n-1)*(g.series ? 1 : g.t*.78+.22*g.ease(g.t))
  return Math.abs(p-Math.round(p))<1e-8?Math.round(p):p
}
const frame = (g, n) => g.series ? n-1 : g.t*(n-1)
const period = (g, pos) => {
  const i=Math.floor(pos)
  return pos%1 ? g.rows[i][0]+' → '+g.rows[i+1][0] : g.rows[i][0]
}
function dataset(g) {
  const cols = g.head.slice(1).map((_, j) => g.rows.map(r => g.num(r[j+1])))
  const percent = g.rows.some(r => r.slice(1).some(v => /[%％]$/.test(v)))
  return {cols, fmt: percent ? v=>g.pct(v) : v=>g.f(v), n:g.rows.length, names:g.head.slice(1)}
}

function domain(values, zero = true, continuous = false) {
  let a = Math.min(...values), b = Math.max(...values)
  if (zero) { a=Math.min(a,0); b=Math.max(b,0) }
  if (a === b) {
    const pad=Math.abs(b)*.12 || 1
    if(!zero) a-=pad
    b+=pad
  }
  if(continuous) {
    const ticks=Array.from({length:5},(_,i)=>a+(b-a)*i/4)
    return {pos:v=>(v-a)/(b-a),ticks}
  }
  const s=(b-a)/5, base=10**Math.floor(Math.log10(s))
  const step=([1,2,2.5,5,10].find(x=>x*base>=s) || 10)*base
  const lo=Math.floor(a/step), hi=Math.ceil(b/step)
  if(!(hi>lo && hi-lo<12)) return {pos:v=>(v-a)/(b-a), ticks:[a,b]}
  return {
    pos:v=>(v/step-lo)/(hi-lo),
    ticks:Array.from({length:hi-lo+1},(_,i)=>(lo+i)*step)
  }
}
function axes(g, vals, fmt, right, zero=false, top=60, base=485) {
  const scale=domain(vals,zero,g.series)
  const y=v=>base-scale.pos(v)*(base-top)
  for(const v of scale.ticks) {
    g.line(104,y(v),right,y(v),v===0?g.muted:g.grid,v===0?1.7:1)
    g.text(fmt(v),90,y(v),19,g.muted,'end',500,88)
  }
  if(zero && !scale.ticks.includes(0))g.line(104,y(0),right,y(0),g.muted,1.7)
  return y
}
function periods(g,x,dx,active=-1) {
  const skip=Math.ceil(82/dx)
  g.rows.forEach(([label],i)=>{
    const last=g.rows.length-1
    if(i && i!==last && (i%skip || last-i<skip))return
    const w=Math.min(skip*dx-6,2*x(i)-4,2*(1080-x(i))-4)
    g.text(label,x(i),534,20,i===active?g.ink:g.muted,'middle',i===active?700:500,w)
  })
}
function marker(g,x,y,c,r=7) {
  g.circle(x,y,r*2.45,c+'24')
  g.circle(x,y,r,c,g.bg,2.5)
}
function timeline(g, a, pos, x, y, color, weight) {
  const end=at(a,pos,g.mix)
  const history=a.slice(0,Math.floor(pos)+1).map((v,i)=>[x(i),y(v)])
  if(pos%1)history.push([x(pos),y(end)])
  if(history.length>1)g.path(points(history),'none',color,weight)
  marker(g,x(pos),y(end),color,weight+2)
}
// Distribute endpoint labels independently of the moving line heads.
function direct(g, labels, x) {
  labels.sort((a,b)=>a.y-b.y)
  let edge=58
  for(const d of labels) { d.py=Math.max(edge,d.y);edge=d.py+46 }
  edge=481
  for(const d of labels.reverse()) {
    const py=Math.min(edge,d.py)
    edge=py-46
    const link=829
    g.path(points([[x+11,d.y],[Math.min(x+55,link),d.y],[link,py],[link+9,py]]),'none',d.color+'9b',1.7)
    g.text(d.label,847,py,21,d.color,'start',650,113)
    g.text(d.value,1078,py,23,g.ink,'end',700,110)
  }
}
function lines(g, highlight=false) {
  const {cols,fmt,n,names}=dataset(g)
  const pos=where(g,n), k=Math.floor(pos)
  const dx=690/(n-1), x=i=>104+dx*i
  const y=axes(g,cols.flat(),fmt,794)
  const now=cols.map(a=>at(a,pos,g.mix))
  const leader=highlight?0:peak(now)
  const previous=peak(cols.map(a=>a[Math.max(0,k-1)]))
  const labels=[]
  periods(g,x,dx,k)
  g.text(g.head[0],104,18,20,g.muted,'start',500,360)
  if(!g.series)g.text(period(g,pos),794,18,22,g.ink,'end',700,306)
  g.line(x(pos),47,x(pos),496,g.muted+'a0',1.6,'5 5')
  if(highlight) {
    // The extreme peer values form a moving reference band; never extrapolate beyond the playhead.
    const peers=cols.slice(1)
    const a=Array.from({length:k+1},(_,i)=>i)
    if(pos%1)a.push(pos)
    const side=(i,fn)=>[x(i),y(fn(...peers.map(s=>at(s,i,g.mix))))]
    if(peers.length>1 && a.length>1)g.path(points([...a.map(i=>side(i,Math.max)), ...a.reverse().map(i=>side(i,Math.min))])+' Z',g.muted+'20')
    const yy=y(Math.max(...now.slice(1)))
    g.line(x(pos),yy,x(pos),y(now[0]),g.c[0],3)
  }
  for(let j=cols.length-1;j>=0;j--){
    const a=cols[j], color=highlight&&j!==0?g.muted:g.c[j]
    timeline(g,a,pos,x,y,color,highlight&&j!==0?2.4:4.5)
    labels.push({y:y(now[j]),color,label:names[j],value:fmt(now[j])})
  }
  direct(g,labels,x(pos))
  const diff=now[0]-Math.max(...now.slice(1))
  const note=highlight ? '相对对照组最高值 '+sign(diff,fmt) :
    cols.length===1 ? '较起点 '+sign(now[0]-cols[0][0],fmt) :
      previous!==leader && now[leader]>now[previous] && !g.series ? '超过 '+names[previous] : '当前最高值'
  g.focus(names[leader],fmt(now[leader]),(g.series?'':period(g,pos)+' · ')+note)
}

function connected(g) {
  const {cols:[a],fmt,n,names}=dataset(g)
  const pos=where(g,n), k=Math.floor(pos), now=at(a,pos,g.mix)
  const dx=900/(n-1), x=i=>104+dx*i
  const y=axes(g,a,fmt,1004,true,80,458)
  const hue=v=>v<0?g.c[1]:g.c[0]
  periods(g,x,dx,k)
  g.text(names[0],104,22,22,g.ink,'start',600,570)
  const zero=y(0)
  let crosses=0,last=0
  function segment(i,v,j,w) {
    const color=hue(v||w)
    const d=points([[x(i),y(v)],[x(j),y(w)]])
    g.path(d+' L'+x(j)+','+zero+' L'+x(i)+','+zero+' Z',color+'2e')
    g.path(d,'none',color,5)
  }
  for(let i=0;i<pos;i++) {
    const j=Math.min(i+1,pos),v=a[i],w=at(a,j,g.mix)
    if((v>0&&w<0)||(v<0&&w>0)) {
      const m=i+(j-i)*v/(v-w)
      segment(i,v,m,0);segment(m,0,j,w)
      g.circle(x(m),zero,4,g.ink)
    } else segment(i,v,j,w)
    if(v!==0)last=Math.sign(v)
    if(last&&w!==0&&last!==Math.sign(w))crosses++
  }
  for(let i=0;i<=k;i++) {
    const v=a[i]
    if(n<18 || i===0)g.circle(x(i),y(v),5,hue(v),g.bg,2)
    if(n<=12)g.text(fmt(v),x(i),y(v)+(v<0?25:-25),19,g.ink,'middle',600,Math.min(dx-5,120))
  }
  marker(g,x(pos),y(now),hue(now))
  g.text('穿越零线 '+crosses+' 次',1004,22,20,g.muted,'end',500,315)
  g.focus(period(g,pos),fmt(now),names[0]+' · '+(now<0?'负值':now>0?'正值':'零值'))
}

function panels(g) {
  const {cols,fmt,n,names}=dataset(g)
  const {pos:scale,ticks}=domain(cols.flat(),false,g.series)
  const pos=where(g,n)
  const count=cols.length>4?3:2
  const w=1080/count, h=cols.length>count?279:555
  const vals=cols.map(a=>at(a,pos,g.mix)), lead=peak(vals)
  cols.forEach((a,j)=>{
    const color=g.c[j], l=(j%count)*w+16, top=Math.floor(j/count)*h, r=l+w-106
    const x=i=>g.mix(l,r,i/(n-1)), y=v=>top+h-49-(h-111)*scale(v)
    g.text(names[j],l,top+21,23,j===lead?color:g.ink,'start',650,w-158)
    g.text(fmt(vals[j]),l+w-23,top+21,25,color,'end',700,123)
    ticks.forEach((v,i)=>{
      g.line(l,y(v),r,y(v),v===0?g.muted:g.grid)
      if(i===0||i===ticks.length-1)g.text(fmt(v),r+9,y(v),17,g.muted,'start',450,70)
    })
    g.line(x(pos),top+55,x(pos),top+h-43,color+'99',1.5,'4 4')
    // Keep the first observation as a fixed benchmark while the current one moves.
    g.line(l,y(a[0]),x(pos),y(a[0]),color+'83',1.5,'6 5')
    timeline(g,a,pos,x,y,color,4)
    g.text(g.rows[0][0],l,top+h-22,18,g.muted,'start',500,(r-l)*.45)
    g.text(g.rows.at(-1)[0],r,top+h-22,18,g.muted,'end',500,(r-l)*.45)
  })
  g.focus(names[lead],fmt(vals[lead]),period(g,pos)+' · 较起点 '+sign(vals[lead]-cols[lead][0],fmt))
}

function legend(g,names,which=-1) {
  const pitch=Math.min(240,965/names.length)
  names.forEach((label,j)=>{
    g.circle(112+j*pitch,22,7,g.c[j])
    g.text(label,129+j*pitch,22,20,which<0||j===which?g.ink:g.muted,'start',550,pitch-36)
  })
}
function columns(g) {
  const {cols,fmt,n,names}=dataset(g)
  const dx=966/n, x=i=>104+(i+.5)*dx
  const width=Math.min(dx*.78,102*cols.length), w=width/cols.length
  const y=axes(g,cols.flat(),fmt,1070,true,99,460)
  const cursor=frame(g,cols.length)
  const cur=Math.round(cursor)
  const follow=cols.length>1 && !g.series
  const column=cols[cur],hi=peak(column)
  const row=cols.length===1?Math.round(frame(g,n)):hi
  const single=n===1&&cols.length===1
  const stripe=cols.length===1?frame(g,n):hi
  legend(g,names,follow?cur:-1)
  periods(g,x,dx,row)
  if(!follow)g.rect(x(stripe)-width*.5-10,65,width+20,423,g.ink+'09',4)
  for(let i=0;i<n;i++) {
    cols.forEach((col,j)=>{
      const v=col[i], left=x(i)-width/2+w*j, gap=Math.min(w*.12,5)
      const weight=g.series?1:1-g.ease(Math.abs(follow?j-cursor:i-stripe))
      const p=g.series?1:.18+.82*phase(g,0,single ? .95 : .56+.37*(i/n))
      const tip=y(v*p)
      g.rect(left+gap/2,Math.min(y(v),y(0)),w-gap,Math.abs(y(v)-y(0)),g.c[j]+'26')
      g.alpha(.42+.58*weight,()=>{
        g.rect(left+gap/2,Math.min(tip,y(0)),w-gap,Math.abs(tip-y(0)),g.c[j])
        if(w>=48)g.text(fmt(v),left+w/2,y(v)+(v<0?20:-20),19,g.ink,'middle',600,w-4)
      })
    })
    // Trace the actual change inside each cluster, on a consistent zero-based scale.
    if(follow && cols.length>1) {
      const px=j=>x(i)-width/2+(j+.5)*w
      const rise=.18+.82*phase(g,0,.56+.37*(i/n))
      const values=cols.map(a=>a[i]*rise)
      const line=values.slice(0,Math.floor(cursor)+1).map((v,j)=>[px(j),y(v)])
      if(cursor%1)line.push([px(cursor),y(at(values,cursor,g.mix))])
      if(line.length>1)g.path(points(line),'none',g.ink+'a0',1.8)
      g.circle(px(cursor),y(at(values,cursor,g.mix)),5,g.ink,g.bg,1.5)
    }
  }
  g.focus(g.rows[row][0],fmt(column[row]),names[cur]+(follow?' · 当前列最高值':''))
}
function stack(g) {
  const {cols,fmt,n,names}=dataset(g)
  const totals=g.rows.map((_,i)=>sum(cols.map(a=>a[i])))
  const dx=966/n,x=i=>104+(i+.5)*dx
  const width=Math.min(129,dx*.72)
  const y=axes(g,totals,fmt,1070,true,94,474)
  const cursor=frame(g,cols.length)
  const j=Math.round(cursor),probe=peak(cols[j])
  const align=g.series?0:phase(g,.02,.26)*(1-phase(g,.76,1))
  const base=phase(g,0,.25)
  legend(g,names,g.series?-1:j)
  periods(g,x,dx,probe)
  const spans=[]
  totals.forEach((total,i)=>{
    let start=0
    const levels=[]
    cols.forEach((col,k)=>{
      const h=col[i]
      const selected=g.series?1:1-g.ease(Math.abs(cursor-k))
      levels.push([y(start+h),y(start)])
      g.alpha((.62+.38*base)*(1-align*.59*(1-selected)),()=>{
        g.rect(x(i)-width/2,y(start+h),width,y(start)-y(start+h),g.c[k])
      })
      if(total>0 && y(start)-y(start+h)>43 && selected>.65 && align>.12) {
        g.alpha(align,()=>{
          const cy=(y(start+h)+y(start))*.5, box=Math.min(99,width-5)
          g.rect(x(i)-box/2,cy-16,box,32,g.bg+'e0',3)
          g.text(g.pct(col[i]/total),x(i),cy,18,g.ink,'middle',700,box-5)
        })
      }
      start+=h
    })
    spans.push(levels)
    if(!g.series) {
      const level=at(levels.map(([a,b])=>(a+b)/2),cursor,g.mix)
      g.alpha(.85*align,()=>{
        g.line(x(i)+width/2+4,level,x(i)+width/2+12,level,g.ink,2)
        g.circle(x(i)+width/2+4,level,3,g.ink)
      })
    }
    g.text(fmt(start),x(i),y(start)-21,20,g.ink,'middle',650,dx-8)
  })
  // Ribbons join the selected stratum between groups without changing the totals.
  for(let i=1;i<n;i++)cols.forEach((_,k)=>{
    const weight=g.series?1:1-g.ease(Math.abs(cursor-k))
    const [a,b]=spans[i-1][k], [c,d]=spans[i][k]
    const left=x(i-1)+width/2, right=x(i)-width/2
    g.alpha(.09+.29*weight,()=>g.path(points([[left,a],[right,c],[right,d],[left,b]])+' Z',g.c[k]))
  })
  const total=totals[probe]
  g.focus(names[j],fmt(cols[j][probe]),g.rows[probe][0]+(total>0?' · 占合计 '+g.pct(cols[j][probe]/total):' · 合计 0'))
}

function bars(g) {
  const {cols:[a],fmt,n,names}=dataset(g)
  const {pos}=domain(a,true,g.series)
  const x=v=>288+665*pos(v)
  const h=484/n,height=Math.min(52,h*.61)
  const y=i=>55+(i+.5)*h
  const max=peak(a.map(Math.abs))
  const cursor=g.series?max:frame(g,n)
  const i=Math.round(cursor)
  const mean=sum(a)/n
  const scan=phase(g,.35,.94)
  g.text(g.head[0],3,20,20,g.muted,'start',500,158)
  g.text(names[0],188,20,20,g.muted,'start',500,458)
  g.text('均值  '+fmt(mean),1074,20,21,g.ink,'end',650,347)
  g.line(0,45,1080,45)
  g.rect(0,y(cursor)-h*.47,1080,h*.94,g.ink+'09')
  g.line(x(0),54,x(0),542,g.muted,1.4)
  a.forEach((v,j)=>{
    const color=v<0?g.c[1]:g.c[0]
    const t=g.series?1:.15+.85*phase(g,.56*j/n,.43+.54*j/n)
    const tip=x(v*t), fill=g.series?1:.55+.45*(1-g.ease(Math.abs(cursor-j)))
    g.rect(Math.min(x(0),x(v)),y(j)-height/2,Math.abs(x(v)-x(0)),height,color+'26',1)
    g.alpha(fill,()=>g.rect(Math.min(x(0),tip),y(j)-height/2,Math.abs(tip-x(0)),height,color,1))
    g.text(g.rows[j][0],3,y(j),21,g.ink,'start',j===i?700:500,157)
    g.text(fmt(v),x(v)+(v<0?-12:12),y(j),21,g.ink,v<0?'end':'start',650,108)
  })
  g.line(x(mean),54,x(mean),54+487*scan,g.ink+'b0',2,'5 5')
  marker(g,x(a[i]*(g.series?1:.15+.85*phase(g,.56*i/n,.43+.54*i/n))),y(i),a[i]<0?g.c[1]:g.c[0],6)
  g.focus(g.rows[i][0],fmt(a[i]),'与均值之差 '+sign(a[i]-mean,fmt))
}

function table(g) {
  const {cols,n,names}=dataset(g)
  const w=888/cols.length,h=470/n
  const focusCol=frame(g,cols.length)
  const j=Math.round(focusCol)
  const fmt=show(g,j+1)
  const leader=peak(cols[j])
  const probe=cols.length===1&&!g.series?frame(g,n):leader
  const idx=Math.round(probe)
  const y=i=>64+(i+.5)*h
  g.rect(184+w*focusCol,0,w,540,g.ink+'09',4)
  g.rect(0,y(probe)-.46*h,1076,.92*h,g.c[j]+'12')
  g.text(g.head[0],2,27,21,g.muted,'start',600,165)
  g.line(0,59,1076,59,g.muted,1.3)
  g.rows.forEach(([label],i)=>{
    g.text(label,2,y(i),21,g.ink,'start',i===idx?700:500,161)
    g.line(0,y(i)+h*.5,1076,y(i)+h*.5)
  })
  cols.forEach((a,k)=>{
    const {pos}=domain(a,true,g.series)
    const left=193+w*k, width=w-121, right=left+w-21
    const x=v=>left+width*pos(v)
    const format=show(g,k+1)
    const hBar=Math.min(26,h*.46)
    const wt=1-g.ease(Math.abs(k-focusCol))
    g.text(names[k],right,27,21,k===j?g.c[k]:g.muted,'end',600,w-24)
    const mid=sum(a)/n
    a.forEach((v,i)=>{
      const t=g.series?1:.22+.78*phase(g,.41*k/cols.length+.2*i/n,.49+.41*k/cols.length+.1*i/n)
      const tip=x(v*t)
      g.rect(left,y(i)-hBar/2,width,hBar,g.grid,1)
      g.alpha(.5+.5*wt,()=>g.rect(Math.min(tip,x(0)),y(i)-hBar/2,Math.abs(tip-x(0)),hBar,v<0?g.c[1]:g.c[k]))
      g.line(x(0),y(i)-hBar/2-3,x(0),y(i)+hBar/2+3,g.muted)
      g.text(format(v),right,y(i),20,g.ink,'end',i===idx?700:500,91)
    })
    const line=g.series?1:g.ease((g.t*cols.length-k)/.9)
    g.line(x(mid),64,x(mid),64+line*467,g.ink+'8a',1.5,'5 5')
  })
  g.focus(g.rows[idx][0],fmt(cols[j][idx]),names[j]+' · 列均值 '+fmt(sum(cols[j])/n))
}

function fractions(items) {
  const total=sum(items.map(r=>r.v))
  let a=0
  return items.map(d=>{
    const share=d.v/total, span=TAU*share,start=a
    a+=span
    return {...d, share, start, end:a, mid:start+span/2}
  })
}
function polar(cx,cy,r,u){return [cx+r*Math.sin(u),cy-r*Math.cos(u)]}
function pie(g) {
  const items=fractions(g.rows.map(([name,value],i)=>({name,v:g.num(value),color:g.c[i]})))
  const cursor=g.series?peak(items.map(d=>d.v)):frame(g,items.length)
  const i=Math.round(cursor),active=items[i]
  const cx=540,cy=280,r=205
  const core=84*(g.series?1:1-phase(g,.79,1))
  items.forEach((d,j)=>{
    const wt=1-g.ease(Math.abs(cursor-j))
    const offset=wt*13
    const [x,y]=polar(cx,cy,offset,d.mid)
    g.alpha(.55+.45*wt,()=>g.arc(x,y,core,r,d.start,d.end,d.color))
    if(wt>0)g.alpha(wt,()=>g.arc(x,y,r+6,r+10,d.start,d.end,d.color))
    d.edge=polar(x,y,r+2,d.mid)
  })
  if(core>63)g.alpha(g.clamp((core-63)/20),()=>{
    g.text(active.name,cx,cy-19,21,g.ink,'middle',550,126)
    g.text(g.pct(active.share),cx,cy+17,30,active.color,'middle',700,137)
  })
  for(const side of [-1,1]) {
    const labels=items.filter(d=>(Math.sin(d.mid)<0?-1:1)===side)
    labels.sort((a,b)=>a.edge[1]-b.edge[1])
    let edge=37
    for(const d of labels) {d.y=Math.max(edge,d.edge[1]);edge=d.y+64}
    edge=523
    for(const d of labels.reverse()) {
      const x=cx+293*side, y=Math.min(edge,d.y)
      const align=side===1?'start':'end'
      edge=y-64
      g.path(points([d.edge,[x-46*side,y],[x-12*side,y]]),'none',d.color,1.8)
      g.text(d.name,x,y-14,20,g.ink,align,500,238)
      g.text(g.pct(d.share),x,y+13,24,d===active?d.color:g.ink,align,650,238)
    }
  }
  const format=show(g,1)
  g.focus(active.name,g.pct(active.share),format(active.v)+' / '+format(sum(items.map(d=>d.v))))
}
function splitPie(g) {
  const groups=new Map()
  for(const [parent,name,v] of g.rows){
    if(!groups.has(parent))groups.set(parent,[])
    groups.get(parent).push({name,v:g.num(v)})
  }
  const [key,children]=[...groups].find(([,a])=>a.length>1)
  const main=fractions([key,...[...groups.keys()].filter(k=>k!==key)]
    .map((name,i)=>({name,v:sum(groups.get(name).map(d=>d.v)),color:g.c[i]})))
  const detail=fractions(children.map((d,i)=>({...d,color:g.c[4+i]})))
  const unfold=phase(g,.18,.59)
  const cx=g.mix(540,267,unfold), cy=211, r=156
  const cx2=g.mix(cx+110,815,unfold), r2=130*unfold
  const rotation=Math.PI/2-main[0].mid
  const start=rotation+.38*(1-phase(g,0,.24))
  const cursor=g.series?peak(detail.map(d=>d.v)):g.clamp((g.t-.48)/.52)*(detail.length-1)
  const i=Math.round(cursor),active=detail[i]
  const angle=Math.min(Math.PI*.5,main[0].mid)
  if(unfold>0) {
    for(const dir of [-1,1]) {
      g.line(cx+Math.cos(angle)*r,cy+dir*Math.sin(angle)*r,cx2,cy+dir*r2,g.muted,1.7,'6 6')
    }
  }
  for(const d of main)g.arc(cx,cy,0,r,d.start+start,d.end+start,d.color)
  g.arc(cx,cy,r+6,r+10,start,start+main[0].end,g.c[0])
  if(r2>0)detail.forEach((d,j)=>{
    const wt=1-g.ease(Math.abs(j-cursor))
    const [x,y]=polar(cx2,cy,wt*11*unfold,d.mid)
    g.alpha(unfold*(.68+.32*wt),()=>g.arc(x,y,0,r2,d.start,d.end,d.color))
  })
  function keyTable(list,x,title) {
    g.text(title,x,21,23,g.ink,'middle',600,474)
    list.forEach((d,j)=>{
      const y=400+39*j
      g.circle(x-202,y,7,d.color)
      g.text(d.name,x-181,y,20,g.ink,'start',550,258)
      g.text(g.pct(d.share),x+205,y,22,d===active?d.color:g.ink,'end',700,115)
    })
  }
  keyTable(main,cx,'整体构成')
  g.alpha(phase(g,.42,.65),()=>keyTable(detail,815,key+'内部构成'))
  if(!g.series&&g.t<.48)g.focus(key,g.pct(main[0].share),'占整体的比例')
  else g.focus(active.name,g.pct(active.share),'占'+key+'的比例 · 占整体 '+g.pct(active.share*main[0].share))
}
function venn(g) {
  // The diagram encodes logical intersections, not set cardinalities.
  const together=phase(g,.05,.72)
  const cursor=g.series?2:g.clamp(g.t/.74)*2
  const end=phase(g,.70,1)
  const layout=[
    [540,177,540,124],
    [g.mix(178,422,together),g.mix(357,381,together),g.mix(178,344,together),398],
    [g.mix(902,658,together),g.mix(357,381,together),g.mix(902,736,together),398]
  ]
  layout.forEach(([x,y],j)=>{
    const wt=(1-g.ease(Math.abs(cursor-j)))*(1-end)
    g.circle(x,y,166,g.c[j]+'25',g.c[j],2.5)
    g.alpha(wt,()=>g.arc(x,y,171,175,-Math.PI*.25+g.t*TAU,Math.PI+g.t*TAU,g.c[j]))
  })
  layout.forEach(([,,x,y],j)=>{
    g.text(g.rows[j][0],x,y-17,29,g.ink,'middle',700,186)
    g.text(g.rows[j][1],x,y+20,20,g.muted,'middle',550,186)
  })
  if(end>0) {
    g.circle(540,312,17*end,g.ink+'30')
    g.circle(540,312,7*end,g.ink)
  }
  const j=Math.round(cursor)
  if(end>.2)g.focus('共同部分','交集',g.rows.map(r=>r[0]).join(' · '))
  else g.focus(g.head[0],g.rows[j][0],g.rows[j][1])
}

const films={trend:lines,highlight:g=>lines(g,true),connected,columns,stack,bars,table,
  smallMultiple:panels,pie,splitPie,venn}
export function book(g) {
  films[g.id](g)
}
