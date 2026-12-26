// Editorial sequences. A snapshot is explored, never treated as an invented time series.
// Every pose is a function of the source rows and a normalized clock (including seeks).
import {planLabels} from './label-layout.mjs'

const sum = xs => xs.reduce((s, v) => s + v, 0)
const biggest = (xs, fn) => xs.reduce((a, b) => fn(a) >= fn(b) ? a : b)
const sign = (g, v) => (v > 0 ? '+' : '') + g.f(v)
const format = (g, col) => g.rows.some(r=>/[%％]$/.test(r[col])) ? v=>g.pct(v) : v=>g.f(v)
const at = (g, start, end) => g.series ? 1 : g.ease((g.t - start) / (end - start))
const near = (g, a, b) => g.ease(1 - Math.abs(a - b))
const right = (g, label, x, y, w, color = g.ink, size = 21, weight = 500) =>
  g.text(label, x, y, size, color, 'end', weight, w)
const mid = (g, label, x, y, w, color = g.ink, size = 21, weight = 500) =>
  g.text(label, x, y, size, color, 'middle', weight, w)
function key(g, x, label, color, width) {
  g.circle(x + 7, 22, 6, color)
  g.text(label, x + 24, 22, 21, color, 'start', 600, width - 25)
}
function halo(g, x, y, r, color, strength) {
  if (strength <= 0) return
  g.alpha(.16 * strength, () => g.circle(x, y, r + 10 * strength, color))
  g.alpha(.82 * strength, () => g.circle(x, y, r + 6 * strength, 'none', color, 1.8))
}
function numeric(g, labels = 1) {
  return g.rows.map(row => row.map((v, i) => i < labels ? v : g.num(v)))
}
function axis(values) {
  const min = Math.min(0, ...values), max = Math.max(0, ...values)
  const range = max - min || 1
  // Continuous rather than snapped extrema: an interpolated snapshot cannot jump a tick.
  const split = min === 0 ? 0 : max === 0 ? 4 : Math.max(1, Math.min(3, Math.round(-4 * min / range)))
  const levels = (n, end) => Array.from({length:n}, (_, i) => end * (i + 1) / n)
  return {y: v => 484 - 388 * ((v - min) / range), ticks: [...levels(split, min), 0, ...levels(4 - split, max || (min ? 0 : 1))]}
}
function grid(g, scale, end, fmt = g.f) {
  for (const v of scale.ticks) {
    const y = scale.y(v)
    if (v && Math.abs(y - scale.y(0)) < 25) continue
    g.line(92, y, end, y, v ? g.grid : g.muted, v ? 1.1 : 1.8)
    right(g, fmt(v), 80, y, 76, g.muted, 18)
  }
}

// Compare raw values, peel off the common part, then bring the largest gap into view.
// For an age distribution order is meaningful: scan cohorts, never rank them.
function paired(g, pyramid) {
  const rows = numeric(g).map(([name,a,b],index) => ({name,a,b,index,delta:Math.abs(b-a),both:a+b}))
  const ranked = pyramid ? rows : [...rows].sort((a,b) => b.delta-a.delta)
  const max = Math.max(...rows.flatMap(d => [d.a,d.b])) || 1
  const dy = 498 / rows.length, h = Math.min(pyramid ? 86 : 54, dy * (pyramid ? .91 : .62))
  const number = format(g,1)
  const percent = rows.some(d=>/[%％]$/.test(g.rows[d.index][1]))
  const size = Math.min(23, dy * .69)
  const order = pyramid ? 0 : at(g,.23,.59)
  const hero = pyramid ? biggest(rows,d=>d.both) : ranked[0]
  const scan = pyramid ? g.mix((1 - g.clamp(g.t / .72)) * (rows.length - 1), hero.index, at(g,.73,.94))
    : (rows.length-1) * (1 - at(g,.55,.94))
  const active = ranked[Math.round(scan)]
  const center = i => 54 + dy * (i + .5)
  key(g,8,g.head[1],g.c[0],365)
  right(g,g.head[2],1050,22,355,g.c[1],21,600)
  g.circle(1067,22,6,g.c[1])
  mid(g,pyramid ? g.head[0] : order<.01 ? '两侧共用标尺' : '按差额排序',540,22,265,g.muted,19)
  g.line(448,54,448,552,g.grid,1.6)
  g.line(632,54,632,552,g.grid,1.6)
  g.alpha(.08 * (pyramid ? 1 : order),()=>g.rect(0,center(scan)-dy*.49,1080,dy*.98,g.ink))
  const positions = ranked.map((d,i)=>center(g.mix(d.index,i,order)))
  ranked.forEach((d,i)=>{
    const y = positions[i]
    const light = near(g,i,scan)
    const reveal = pyramid ? g.clamp(scan - i + 1) : at(g,.08,.42)
    const common = 337 * Math.min(d.a,d.b) / max
    // Yield the lower-ranked label during a crossing; keep stationary rows legible.
    const space = Math.min(dy,...positions.slice(0,i).map(p=>Math.abs(p-y)))
    const label = g.ease((space-size*.8)/(dy-size*.8))
    g.alpha(label,()=>mid(g,d.name,540,y,165,light > .5 ? g.ink : g.muted,size,600))
    ;[d.a,d.b].forEach((v,j)=>{
      const base = j ? 632 : 448, dir = j ? 1 : -1, color = g.c[j]
      const width = 337 * v / max
      const left = j ? base : base-width
      const compare = 1 - reveal * (pyramid ? .63 : .72)
      g.alpha(.24+.18*light+.58*compare,()=>g.rect(left,y-h/2,width,h,color))
      if (!pyramid && width>common) {
        const excess = (width-common) * at(g,.05,.34)
        g.rect(j ? base+common : base-common-excess,y-h/2,excess,h,color)
        g.alpha(at(g,.08,.36),()=>g.line(base+dir*common,y-h/2,base+dir*common,y+h/2,g.bg,2))
      }
      if (pyramid) g.alpha(light,()=>g.rect(left,y-h/2,width,h,color))
      g.alpha(label,()=>g.text(number(v),base+dir*(width+10),y,size,g.ink,j?'start':'end',550,97))
    })
  })
  if (pyramid) {
    const total = sum(rows.map(d=>d.both))
    g.focus(active.name,number(active.both),total ? '占总人数 '+g.pct(active.both/total) : '两侧合计')
  } else {
    const d = g.t<.55 && !g.series ? hero : active
    g.focus(d.name,percent?g.f(d.delta*100)+' 个百分点':g.f(d.delta),d.a===d.b ? '两侧相同' : g.head[d.a>d.b?1:2]+' 更高 · 绝对差额')
  }
}

// The opening and running balance are separate quantities. A cursor walks across
// each contribution and the last bridge reconciles the two totals.
function waterfall(g) {
  const rows = numeric(g)
  let balance = 0
  const steps = rows.map(([name,v],i)=>{
    const start = balance
    balance += v
    return {name,v,start,end:balance,color:g.c[i===0?0:v<0?1:2]}
  })
  const n = steps.length
  steps.push({name:'期末合计',v:balance,start:0,end:balance,color:g.c[0]})
  const {y,ticks} = axis(steps.map(s=>s.end))
  const dx = 982/(n+1), w = Math.min(134,dx*.68)
  const x = i => 92 + (i+.5)*dx
  const u = g.series ? n : g.clamp(g.t/.91)*n
  const i = Math.min(n,Math.floor(u)), j = Math.min(i+1,n)
  const q = g.ease((u-i-.14)/.78)
  const running = g.mix(steps[i].end,steps[j].end,q)
  const px = g.mix(x(i),x(j),g.ease(u-i))
  key(g,94,'期初与期末',g.c[0],208)
  key(g,314,'增加',g.c[2],144)
  key(g,478,'减少',g.c[1],144)
  right(g,g.head[1],1070,22,432,g.muted,20)
  grid(g,{y,ticks},1075)
  steps.forEach(({name,v,start,end,color},k)=>{
    const amount = k <= i ? 1 : k===j ? q : 0
    const y1 = y(start), y2 = y(g.mix(start,end,amount))
    g.alpha(.12,()=>g.rect(x(k)-w/2,Math.min(y1,y(end)),w,Math.abs(y1-y(end)),color))
    if (k<n) {
      const reach = k<i ? 1 : k===i ? g.ease((u-i)/.34) : 0
      if (reach) g.line(x(k)+w/2,y(end),x(k)+w/2+(dx-w)*reach,y(end),g.muted,1.8,'5 4')
    }
    if (amount>0) {
      if (v) g.rect(x(k)-w/2,Math.min(y1,y2),w,Math.abs(y1-y2),color)
      else g.line(x(k)-w/2,y1,x(k)+w/2,y1,color,3)
      const value = v*amount
      g.alpha(g.clamp(amount*5),()=>mid(g,k>0&&k<n?sign(g,value):g.f(value),x(k),y2+(v<0?24:-24),dx-6,g.ink,21,650))
    }
    mid(g,name,x(k),540,dx-6,amount===1?g.ink:g.muted,20,500)
  })
  g.line(px,y(running),1075,y(running),g.c[0],1.8,'3 5')
  halo(g,px,y(running),5,g.c[0],1)
  g.circle(px,y(running),5,g.ink)
  const step = steps[q>.05?j:i]
  g.focus(step.name,g.f(running),i===n?'较期初 '+sign(g,balance-steps[0].end)+' · '+g.head[1]:'累计余额 · '+g.head[1])
}

// Funnel
// Trace the narrowing passage between successive steps. Resolve on the stage
// with the greatest absolute loss and expose the step and overall denominators.
function funnel(g) {
  const rows = numeric(g)
  const first = rows[0][1]
  const dy = 496 / rows.length
  const h = Math.min(104,dy*.56)
  const y = i => 56 + dy * (i+.5)
  const half = i => 220 * rows[i][1] / first
  const loss = i => i ? rows[i-1][1]-rows[i][1] : 0
  const leak = biggest(rows.slice(1).map((_,i)=>i+1),loss)
  const reveal = at(g,.76,.98)
  const cursor = g.mix((rows.length-1)*g.clamp(g.t/.70),leak,reveal)
  const selected = Math.round(cursor)
  const size = Math.min(24,dy*.52)
  const cx = 400
  const cols = [5,765,917,1074]
  ;[...g.head,'上步转化率','总体转化率'].forEach((name,j)=>{
    g.text(name,cols[j],24,19,g.muted,j?'end':'start',500,141)
  })
  g.line(4,49,1074,49)
  rows.forEach(([name,v],i)=>{
    const a = near(g,i,cursor), cy = y(i), w = half(i)
    const prev = i ? rows[i-1][1] : 0
    if (i) {
      const w0 = half(i-1), top = y(i-1)+h/2, bottom = cy-h/2
      const path = 'M'+(cx-w0)+' '+top+' H'+(cx+w0)+' L'+(cx+w)+' '+bottom+' H'+(cx-w)+'Z'
      g.alpha(.10+.17*a,()=>g.path(path,g.c[0]))
      if (i===leak && loss(leak)>0) {
        g.alpha(reveal*.52,()=>{
          for(const d of [-1,1]){
            g.path('M'+(cx+d*w0)+' '+top+' V'+bottom+' H'+(cx+d*w)+'Z',g.c[1])
          }
        })
      }
    }
    g.alpha(.18+.62*g.clamp(cursor-i+1)+.2*a,()=>g.rect(cx-w,cy-h/2,w*2,h,g.c[0]))
    if (i===leak && loss(leak)>0) g.alpha(reveal,()=>g.rect(cx-w,cy-h/2,w*2,h,g.c[1]))
    ;[name,g.f(v),prev?g.pct(v/prev):'—',g.pct(v/first)].forEach((label,j)=>{
      g.text(label,cols[j],cy,size,i===selected?g.ink:j===3?g.c[0]:g.muted,j?'end':'start',i===selected?700:500,j?138:153)
    })
  })
  const i = Math.floor(cursor), j = Math.ceil(cursor)
  const w = g.mix(half(i),half(j),cursor-i)
  const cy = y(cursor)
  for (const dir of [-1,1]) {
    const px = cx+dir*w
    g.line(px,cy,px+dir*13,cy,g.ink,2)
    g.circle(px,cy,4.5,g.ink)
  }
  const [name,v] = rows[selected]
  if(reveal>.6) g.focus(name,g.f(loss(leak)),'单步减少最多 · 剩余 '+g.pct(v/first))
  else g.focus(name,g.pct(v/first),g.f(v)+' / '+g.f(first)+' · 总体转化率')
}

// A vertical tracing point crosses the neutral axis; the closing comparison
// measures each response back to the same midpoint.
function profile(g) {
  const rows = numeric(g,2), n = rows.length
  const x = v => 190 + (v-1)*700/6
  const y = i => 54 + 498 * (i+.5)/n
  const scan = g.series ? n-1 : g.clamp(g.t/.76)*(n-1)
  const settle = at(g,.72,.97)
  const max = biggest(rows,d=>Math.abs(d[2]-4))
  const position = g.mix(scan,rows.indexOf(max),settle)
  for(let j=1;j<=7;j++){
    mid(g,j===4?'4 · 中立':String(j),x(j),23,112,g.muted,20)
    g.line(x(j),49,x(j),552,j===4?g.muted:g.grid,j===4?2:1)
  }
  rows.forEach(([left,rightName,v],i)=>{
    const hit = near(g,i,position)
    const py = y(i)
    const color = g.c[v<4?1:0]
    const extent = x(4+(v-4)*g.ease((scan-i+1)*1.15))
    g.line(x(1),py,x(7),py,g.grid)
    g.alpha(.12+.37*hit+.20*settle,()=>g.line(x(4),py,extent,py,color,10))
    right(g,left,145,py,141,v<4?color:g.muted,21,v<4?650:450)
    g.text(rightName,935,py,21,v>4?color:g.muted,'start',v>4?650:450,141)
    if(i) {
      const amount = g.clamp(scan-i+1)
      const old = x(rows[i-1][2])
      g.line(old,y(i-1),x(v),py,g.grid,2)
      if(amount) g.line(old,y(i-1),g.mix(old,x(v),amount),y(i-1+amount),g.c[0],3.5)
    }
  })
  rows.forEach(([,,v],i)=>{
    const color = g.c[v<4?1:0]
    const tx = x(v)+(v>=4?-47:47)
    g.circle(x(v),y(i),i<=scan?8:5,i<=scan?color:g.grid,g.bg,1.8)
    if (i<=scan) {
      g.rect(tx-31,y(i)-14,62,28,g.bg)
      mid(g,g.f(v),tx,y(i),58,g.ink,20,600)
    }
  })
  const i = Math.floor(position), j = Math.ceil(position)
  const px = g.mix(x(rows[i][2]),x(rows[j][2]),position-i)
  halo(g,px,y(position),10,g.c[0],1)
  g.circle(px,y(position),6,g.ink,g.bg,1.4)
  const [a,b,v] = rows[Math.round(position)]
  g.focus(a+' / '+b,g.f(v),v===4?'中立':'偏向'+(v>4?b:a)+' · 距中点 '+g.f(Math.abs(v-4)))
}

// The dual series keeps independent baselines; Pareto first reorders the
// categories, draws their cumulative contribution and isolates the 80% set.
function combo(g, pareto) {
  const rows = numeric(g).map(([name,v,p],index)=>({name,v,p,index}))
  const n = rows.length
  let threshold = n-1
  if(pareto){
    const total = sum(rows.map(d=>d.v))
    let amount = 0
    rows.sort((a,b)=>b.v-a.v).forEach((d,i)=>{
      amount += d.v
      d.p = i===n-1 ? 1 : Math.min(1, amount/total)
    })
    threshold = rows.findIndex(d=>d.p>=.8-1e-12)
  }
  const a = axis(rows.map(d=>d.v))
  const b = axis(pareto?[1]:rows.map(d=>d.p))
  const fmt = pareto ? v=>g.pct(v) : format(g,2)
  const barFmt = format(g,1)
  const dx = 896 / n
  const x = i => 92+dx*(i+.5)
  const width = Math.min(108,dx*.68)
  const order = pareto ? at(g,.03,.28) : 1
  const progress = g.series ? 1 : g.clamp((g.t-(pareto?.29:0))/(pareto?.51:.96))
  const u = progress*(n-1)
  const close = pareto ? at(g,.81,.98) : 0
  const scan = g.mix(u,threshold,close)
  const focus = Math.round(scan)
  const bar = g.c[0], stroke = g.c[1]
  key(g,94,g.head[1]+' · 左轴',bar,385)
  key(g,538,(pareto?'累计占比':g.head[2])+' · 右轴',stroke,450)
  grid(g,a,988,barFmt)
  for (const v of b.ticks) {
    if(v && Math.abs(b.y(v)-b.y(0))<25)continue
    g.text(fmt(v),1000,b.y(v),18,stroke,'start',500,76)
  }
  const visible = pareto ? at(g,.26,.32) : 1
  const positions = rows.map((d,i)=>x(g.mix(d.index,i,order)))
  const labelAlpha = positions.map((px,i)=>g.ease((Math.min(dx,...positions.slice(0,i).map(p=>Math.abs(p-px)))/dx-.7)/.3))
  g.alpha(.07*visible,()=>g.rect(x(scan)-dx*.49,69,dx*.98,429,g.ink))
  rows.forEach((d,i)=>{
    const px = x(g.mix(d.index,i,order)), py = a.y(d.v)
    const reveal = pareto ? 1-(i>threshold?.74*close:0) : g.clamp(u-i+1)
    g.alpha(.19+reveal*.73,()=>{
      const h = Math.abs(py-a.y(0))
      if(h)g.rect(px-width/2,Math.min(py,a.y(0)),width,h,bar)
      else g.line(px-width/2,py,px+width/2,py,bar,2)
    })
    g.alpha(labelAlpha[i],()=>mid(g,d.name,px,539,dx-6,i===focus?g.ink:g.muted,20,i===focus?700:500))
  })
  if(pareto) g.alpha(close*.88,()=>g.line(92,b.y(.8),988,b.y(.8),stroke,1.8,'5 5'))
  g.alpha(visible,()=>{
    for (let i=1;i<n&&i-1<u;i++){
      const s = g.clamp(u-i+1)
      const py = b.y(rows[i-1].p)
      const ex = x(i-1+s), ey = g.mix(py,b.y(rows[i].p),s)
      g.line(x(i-1),py,ex,ey,g.bg,7)
      g.line(x(i-1),py,ex,ey,stroke,3.5)
    }
    const i=Math.floor(scan),j=Math.ceil(scan)
    const y = g.mix(b.y(rows[i].p),b.y(rows[j].p),scan-i)
    halo(g,x(scan),y,9,stroke,1)
    g.circle(x(scan),y,7,stroke,g.bg,2)
  })
  rows.forEach((d,i)=>{
    const px=x(g.mix(d.index,i,order)), py=a.y(d.v), cy=b.y(d.p)
    let ay=py+(d.v<0?25:-25)
    if(Math.abs(ay-cy)<23)ay=cy+(d.v<0?-29:29)
    const ly=cy+(Math.abs(cy-26-ay)<27?26:-26)
    function label(str,y,color){
      const w = Math.min(dx-5,Math.max(43,String(str).length*12+12))
      g.rect(px-w/2,y-13,w,26,g.bg,3)
      mid(g,str,px,y,w-5,color,19,600)
    }
    g.alpha(labelAlpha[i],()=>label(barFmt(d.v),ay,g.ink))
    if(i<=u)g.alpha(visible,()=>{
      g.circle(px,cy,6,stroke,g.bg,2)
      label(fmt(d.p),ly,stroke)
    })
  })
  const d=rows[focus]
  if(pareto)g.focus('前 '+(focus+1)+' 项',fmt(d.p),'累计占比 · '+d.name+' '+barFmt(d.v))
  else g.focus(d.name,fmt(d.p),g.head[2]+' · '+g.head[1]+' '+barFmt(d.v))
}

// Quadrants
// Begin on the x distribution, separate by y, then measure area and isolate
// the low-x/high-y quadrant. The coordinates themselves are never jittered.
const labelPlans = new WeakMap()
function quadrants(g,sized) {
  const rows = numeric(g), n = rows.length
  const l=92, r=1072, t=57, b=488
  function scale(column,start,end){
    const values=rows.map(d=>d[column])
    const mean=sum(values)/n
    const domain=g.series?g.bounds[column]:values
    const lo=Math.min(...domain), hi=Math.max(...domain)
    const pos=v=>lo===hi ? (start+end)/2 : g.mix(start,end,(v-lo)/(hi-lo))
    return {mean,lo,hi,pos,split:pos(mean)}
  }
  const X=scale(1,l+61,r-61), Y=scale(2,b-61,t+61)
  const xFmt=format(g,1), yFmt=format(g,2), areaFmt=sized?format(g,3):null
  const maxSize=sized?Math.max(...(g.series?g.bounds[3]:rows.map(d=>d[3]))):1
  const size=v=>sized?46*Math.sqrt(v/maxSize):11
  const contour=at(g,.25,.52), area=at(g,.32,.55)
  const dots=rows.map(([name,a,z,v=1],i)=>{
    const rise=at(g,.015+.05*i/n,.28+.15*i/n)
    const q=(a<X.mean?1:0)+(z<Y.mean?2:0)
    const radius=size(v)
    // A changing quadrant is context, not a new identity.
    const col=g.c[g.series?i%g.c.length:q]
    return {name,a,z,v,q,col,x:X.pos(a),y:g.mix(Y.split,Y.pos(z),rise),r:g.mix(9,radius,area),radius}
  })
  // End on the most actionable group if one exists; visit each occupied group first.
  const order=[2,3,0,1].filter(q=>dots.some(d=>d.q===q))
  const subject=g.series?dots[g.storyFocus]:null
  const walk=g.series?(subject?order.indexOf(subject.q):order.length-1):g.clamp((g.t-.42)/.50)*(order.length-1)
  const selected=order[Math.round(walk)]
  const pool=dots.filter(d=>d.q===selected)
  const end=at(g,.84,1)
  const hero=subject||(sized ? biggest(pool,d=>-d.v) : biggest(pool,d=>d.z))
  const phase=at(g,.35,.55)
  g.text('↑ '+g.head[2],l,21,21,g.ink,'start',600,259)
  mid(g,'横轴均值 '+xFmt(X.mean)+'   /   纵轴均值 '+yFmt(Y.mean),544,21,376,g.muted,18)
  if (sized) g.alpha(area,()=>right(g,'圆面积 = '+g.head[3],r,21,303,g.muted,19))
  right(g,g.head[1]+' →',r,545,289,g.ink,21,600)
  for(const v of new Set([X.lo,X.hi]))mid(g,xFmt(v),X.pos(v),512,113,g.muted,19)
  for(const v of new Set([Y.lo,Y.hi]))right(g,yFmt(v),l-14,Y.pos(v),74,g.muted,19)
  g.line(l,b,r,b,g.grid,1.8)
  g.line(l,t,l,b,g.grid,1.8)
  for(const [i,q] of order.entries()) {
    const x0=q%2?l:X.split, x1=q%2?X.split:r
    const y0=q<2?t:Y.split, y1=q<2?Y.split:b
    const light=near(g,i,walk)*phase
    const tint=g.series?hero.col:g.c[q]
    g.alpha(.075*light,()=>g.rect(x0,y0,x1-x0,y1-y0,tint))
    g.alpha(.86*light,()=>g.line(x0,y1,x0+light*(x1-x0),y1,tint,2))
  }
  g.line(X.split,t,X.split,t+(b-t)*contour,g.muted,1.5,'5 6')
  g.line(l,Y.split,r,Y.split,g.muted,1.5,'5 6')
  // Trail only recorded observations that the playhead has actually passed.
  if(g.series){
    const cursor=g.t*(g.frames.length-1)
    const start=Math.max(0,Math.floor(cursor)-4)
    const trails=dots.map((d,i)=>({d,i})).sort((a,b)=>Number(a.d===hero)-Number(b.d===hero))
    for(const {d,i} of trails){
      let x=d.x,y=d.y
      const active=d===hero
      for(let j=Math.floor(cursor);j>=start;j--){
        const row=g.frames[j].rows[i]
        const u=X.pos(g.num(row[1])),v=Y.pos(g.num(row[2]))
        g.alpha((active?1:.44)*Math.max(0,1-(cursor-j)/5),()=>{
          if(active)g.line(x,y,u,v,g.bg,7)
          g.line(x,y,u,v,d.col,active?4:2)
          g.circle(u,v,active?5:3,active?g.bg:d.col,d.col,active?2.5:0)
        })
        x=u;y=v
      }
    }
  }
  // Key by immutable prepared data, never by the previous seek or frame index.
  if(!labelPlans.has(g.frames)){
    const history=g.frames.map(frame=>frame.rows.map(([name,x,y,v])=>({
      name,x:X.pos(g.num(x)),y:Y.pos(g.num(y)),r:sized?size(g.num(v)):11
    })))
    labelPlans.set(g.frames,planLabels(history,{l,r,t,b}))
  }
  const labels=labelPlans.get(g.frames)(dots,g.storyFocus)
  const reveal=at(g,.34,.45)
  for(const {cx,cy,d,opacity} of labels)g.alpha(reveal*opacity*.78,()=>{
    const distance=Math.hypot(cx-d.x,cy-d.y)
    const f=(d.r+(g.series&&d===hero?7:2))/distance
    g.line(g.mix(d.x,cx,f),g.mix(d.y,cy,f),cx,cy,d.col,d===hero?2:1.3)
  })
  const emphasized = d=>near(g,order.indexOf(d.q),walk)
  const sorted=[...dots].sort((a,b)=>b.radius-a.radius)
  for(const d of sorted) {
    const brightness=g.series?(d===hero ? .9 : .49):.9-.54*phase*(1-emphasized(d))
    const x=d.x, y=d.y
    g.alpha(brightness,()=>g.circle(x,y,d.r,d.col,g.bg,1.6))
    if(g.series)g.circle(x,y,d.r,'none',d.col,1.5)
    g.alpha(.67*contour,()=>g.line(x,b,x,b-6,d.col,2))
    if(!g.series&&d===hero&&end) {
      g.line(x,y,x,b,d.col,1,'3 4')
      g.line(l,y,x,y,d.col,1,'3 4')
    }
    if(!g.series)halo(g,x,y,d.r,d.col,phase*emphasized(d)*(d===hero?1:.44))
  }
  if(g.series){
    // Keep the focal ring visible even as a smaller bubble passes in front.
    g.circle(hero.x,hero.y,hero.r+6,'none',g.bg,5)
    g.circle(hero.x,hero.y,hero.r+6,'none',hero.col,2.5)
    g.circle(hero.x,hero.y,3,g.bg,hero.col,1.5)
  }
  for(const {cx,cy,w,d,opacity} of labels)g.alpha(reveal*opacity,()=>{
    const highlight=g.series?d===hero:d.q===selected
    g.rect(cx-w/2,cy-14,w,28,g.bg,3)
    mid(g,d.name,cx,cy,w-6,highlight?g.ink:g.muted,20,highlight?650:500)
  })
  const group='横轴'+(selected%2?'低于':'不低于')+'均值，纵轴'+(selected<2?'不低于':'低于')+'均值'
  if (phase<.4)g.focus('样本',n+' 项',g.head[1]+' × '+g.head[2])
  else if (end<.3)g.focus('分区内',pool.length+' 项',group)
  else if(subject)g.focus(hero.name,yFmt(hero.z),g.head[2]+' · '+g.head[1]+' '+xFmt(hero.a)+(sized?' · '+g.head[3]+' '+areaFmt(hero.v):''))
  else if(sized)g.focus(hero.name,areaFmt(hero.v),'本区'+g.head[3]+'最低 · '+g.head[2]+' '+yFmt(hero.z))
  else g.focus(hero.name,yFmt(hero.z),'本区'+g.head[2]+'最高 · '+g.head[1]+' '+xFmt(hero.a))
}

// Stable binary splits. Both the split index and orientation depend on the
// hierarchy, not the measures, so changing weights continuously resize cells.
function partition(nodes,box,vertical,draw) {
  if(nodes.length===1)return draw(nodes[0],box)
  const [x,y,w,h]=box, k=Math.ceil(nodes.length/2)
  const left=nodes.slice(0,k),right=nodes.slice(k)
  const a=sum(left.map(d=>d.v)), b=sum(right.map(d=>d.v))
  const p=a/(a+b)
  partition(left,vertical?[x,y,w*p,h]:[x,y,w,h*p],!vertical,draw)
  partition(right,vertical?[x+w*p,y,w*(1-p),h]:[x,y+h*p,w,h*(1-p)],!vertical,draw)
}
function hierarchy(g,radial) {
  const groups=new Map()
  for(const [name,item,v] of numeric(g,2)){
    if(!groups.has(name))groups.set(name,{name,v:0,c:g.c[groups.size],leaves:[]})
    const group=groups.get(name)
    group.v+=v
    group.leaves.push({name:item,v,group})
  }
  const parents=[...groups.values()]
  const children=parents.flatMap(d=>d.leaves)
  const total=sum(parents.map(d=>d.v))
  const top=biggest(children,d=>d.v)
  const unfold=at(g,.05,.4)
  const arc=2*Math.PI
  const u=g.series?children.indexOf(top):g.mix(g.clamp((g.t-.17)/.67)*(children.length-1),children.indexOf(top),at(g,.84,1))
  const active=children[Math.round(u)]
  const light=d=>near(g,u,d.index)
  let start=0
  parents.forEach(group=>{
    group.start=start
    group.leaves.forEach((d,j)=>{
      d.start=start
      d.index=children.indexOf(d)
      d.shade=.27+.39*(1-j/group.leaves.length)
      start+=d.v/total
      d.end=start
    })
    group.end=start
    group.light=Math.min(1,sum(group.leaves.map(light)))
  })
  if(radial){
    // The parent ring contracts, opening up a second concentric partition.
    const cx=287, cy=280
    const split=256-94*unfold
    const mark=(d,inner,outer,color,alpha)=>{
      const a=d.start*arc,b=d.end*arc,gap=Math.min((b-a)*.035,.007)
      g.alpha(alpha,()=>g.arc(cx,cy,inner,outer,a+gap,b-gap,color))
    }
    for(const p of parents){
      mark(p,90,split,p.c,.41+.56*p.light)
      const angle=arc*(p.start+p.end)/2, r=(split+90)/2
      const width=Math.min(split-97,2*r*Math.sin(Math.min((p.end-p.start)*Math.PI,Math.PI/2))-16)
      if(width>38)caption(g,p.name,cx+r*Math.sin(angle),cy-r*Math.cos(angle),width)
      for(const d of p.leaves){
        const amount=light(d),outer=256+12*amount*unfold
        if(unfold){
          mark(d,split+3,Math.max(split+3,outer),p.c,unfold*(d.shade+(1-d.shade)*amount))
        }
        const radius=(outer+split)/2,theta=arc*(d.start+d.end)/2
        const space=Math.min(outer-split-12,2*radius*Math.sin(Math.min(Math.PI/2,(d.end-d.start)*Math.PI))-15)
        if(space>37)g.alpha(unfold,()=>caption(g,d.name,cx+radius*Math.sin(theta),cy-radius*Math.cos(theta),space))
      }
    }
    mid(g,'合计',cx,cy-20,120,g.muted,19)
    mid(g,g.f(total),cx,cy+13,153,g.ink,28,700)
    const a=children[Math.floor(u)],b=children[Math.ceil(u)]
    const theta=g.mix((a.start+a.end)/2,(b.start+b.end)/2,u-Math.floor(u))*arc
    g.circle(cx+273*Math.sin(theta),cy-273*Math.cos(theta),5,g.ink)
  }else{
    partition(parents,[4,12,600,535],true,(p,box)=>{
      const [x,y,w,h]=box
      const gap=Math.min(w*.04,h*.04,3.5)
      const inner=[x+gap,y+gap,w-2*gap,h-2*gap]
      g.alpha((1-unfold)*.77,()=>g.rect(...inner,p.c))
      if (w>59&&h>53)g.alpha(1-unfold,()=>caption(g,p.name,x+w/2,y+h/2,w-18))
      const vertical = Math.ceil(Math.log2(parents.length)) % 2 === 0
      partition(p.leaves,inner,vertical,(d,[a,b,c,e])=>{
        const inset=Math.min(2,c*.07,e*.07)*unfold
        const emphasis=light(d)
        g.alpha(unfold*(d.shade+(1-d.shade)*emphasis),()=>g.rect(a+inset,b+inset,c-inset*2,e-inset*2,p.c))
        if(c>48&&e>41)g.alpha(unfold,()=>{
          caption(g,d.name,a+c/2,b+e/2-(e>=80?15:0),c-13)
          if(e>=80)caption(g,g.f(d.v),a+c/2,b+e/2+15,c-13)
        })
        if(emphasis>0)g.alpha(unfold*emphasis,()=>{
          const length=(2*c+2*e)*emphasis
          let walked=0
          for(const [u,v,dx,dy] of [[a,b,c,0],[a+c,b,0,e],[a+c,b+e,-c,0],[a,b+e,0,-e]]){
            const distance=Math.abs(dx)+Math.abs(dy)
            if(distance>0&&length>walked){
              const t=g.clamp((length-walked)/distance)
              g.line(u,v,u+dx*t,v+dy*t,g.ink,2.6)
            }
            walked+=distance
          }
        })
      })
    })
  }
  const left=radial?592:623
  const dy=Math.min(71,502/children.length)
  const center=i=>48+(i+.5)*dy
  const max=Math.max(...children.map(d=>d.v))
  g.text(g.head[0]+' / '+g.head[1],left+4,23,19,g.muted,'start',550,196)
  right(g,g.head[2],944,23,109,g.muted,19)
  right(g,'占比',1070,23,106,g.muted,19)
  g.alpha(.09,()=>g.rect(left,center(u)-dy*.48,1078-left,dy*.96,active.group.c))
  children.forEach(d=>{
    const py=center(d.index), first=d===d.group.leaves[0]
    const accent=light(d)
    const size=Math.min(22,dy*.62)
    if(first){
      g.line(left,py-dy/2,1078,py-dy/2,g.grid)
      g.text(d.group.name,left+5,py,size,d.group.c,'start',650,95)
    }
    g.text(d.name,left+113,py,size,accent>.5?g.ink:g.muted,'start',550,92)
    right(g,g.f(d.v),944,py,106,g.ink,size,600)
    right(g,g.pct(d.v/total),1070,py,111,d.group.c,size,600)
    const w=(1070-left)*d.v/max
    g.alpha(.18+.72*accent,()=>g.line(left+4,py+dy*.43,left+4+w,py+dy*.43,d.group.c,2.4))
  })
  g.focus(active.group.name+' / '+active.name,g.pct(active.v/total),'组内占比 '+g.pct(active.v/active.group.v)+' · 合计 '+g.f(total))
}

function caption(g,label,x,y,width) {
  const w=Math.max(30,Math.min(width,String(label).length*21+14))
  g.alpha(.88,()=>g.rect(x-w/2,y-13,w,26,g.bg,3))
  mid(g,label,x,y,w-6,g.ink,19,600)
}

export function excel(g) {
  switch(g.id){
    case 'mirror': return paired(g,false)
    case 'pyramid': return paired(g,true)
    case 'waterfall': return waterfall(g)
    case 'funnel': return funnel(g)
    case 'profile': return profile(g)
    case 'dual': return combo(g,false)
    case 'pareto': return combo(g,true)
    case 'priority': return quadrants(g,true)
    case 'matrix': return quadrants(g,false)
    case 'treemap': return hierarchy(g,false)
    case 'sunburst': return hierarchy(g,true)
    default: throw Error('未找到此图表的动态方案。')
  }
}
