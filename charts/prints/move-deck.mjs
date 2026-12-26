// Data films for the slide-derived formats. All geometry is a function of the
// playhead and current observations. No frame-to-frame state, random jitter or
// synthetic dates. Multi-period projects receive interpolated observations.
const pi = Math.PI, tau = pi * 2
const at = (x, y, r, a) => [x + r * Math.sin(a), y - r * Math.cos(a)]
const poly = pts => 'M' + pts.map(([x,y]) => x + ',' + y).join('L') + 'Z'
const mid = (g, label, x, y, size, color, width, weight=600) =>
  g.text(label, x, y, size, color, 'middle', weight, width)
const right = (g, label, x, y, size, color, width, weight=600) =>
  g.text(label, x, y, size, color, 'end', weight, width)
const nums = g => g.rows.map(row => row.slice(1).map(v => g.num(v)))
const sum = values => values.reduce((a,b) => a+b, 0)
const pct = (g, n) => g.pct(Math.round(n*1e4)/1e4)
const delta = (g, n) => (n>0?'+':'') + g.f(n)
const biggest = xs => xs.indexOf(Math.max(...xs))
const angle = f => pi * (f-.5)
const stage = (g,a,b) => g.ease((g.t-a)/(b-a))
const near = (g,x,i) => 1-g.ease(Math.abs(x-i))
const index = (x,n) => Math.min(n-1, Math.max(0,Math.round(x)))
function arc(g, x, y, inner, outer, a, b, color) {
  if (b-a>1e-7) g.arc(x,y,inner,outer,a,b,color)
}
function beacon(g,x,y,color,scale=1) {
  g.alpha(.16,()=>g.circle(x,y,18*scale,color))
  g.circle(x,y,8*scale,color,g.bg,2.5)
}
function keys(g,labels,colors=g.c,cur=null) {
  const step = 1060/labels.length
  labels.forEach((name,i)=>{
    const active=cur===null?1:near(g,cur,i)
    const x=12+step*i
    g.circle(x+8,22,6+2*active,colors[i])
    g.text(name,x+26,22,22,active>.5?g.ink:g.muted,'start',600,step-40)
  })
  if(cur!==null)g.line(12+cur*step,45,12+cur*step+step*.72,45,colors[index(cur,labels.length)],3)
}
function dial(g,x,y,r,n){
  for(let i=0;i<=50;i++){
    const a=angle(i/50),major=i%(50/n)===0
    g.line(...at(x,y,r+5,a),...at(x,y,r+(major?18:11),a),major?g.muted:g.grid,major?2:1.5)
    if(major)mid(g,i*2+'%',...at(x,y,r+43,a),19,g.muted,72)
  }
}

// Calibrate the five equal bands, measure the filled portion, then compare
// the residual against it. The needle remains fixed once it reaches the datum.
function gauge(g){
  const [label,v]=g.rows[0], p=g.num(v), x=540,y=415,r=348
  const sweep=g.series?1:stage(g,0,.63)
  const measured=p*sweep
  const gap=g.series?1:stage(g,.48,.96)
  const colors=[g.c[4],g.c[2],g.c[0],g.c[5],g.c[3]]
  dial(g,x,y,r,5)
  for(let i=0;i<5;i++){
    const a=angle(i/5)+.008,b=angle((i+1)/5)-.008
    arc(g,x,y,r-81,r,a,b,g.grid)
    arc(g,x,y,r-81,r,a,Math.min(b,angle(measured)),colors[i])
    arc(g,x,y,r-96,r-88,a,b,colors[i])
  }
  // Measure remaining capacity in the second act, including a fully open
  // or fully closed dial. The outer ruler always represents the whole.
  arc(g,x,y,r-125,r-113,angle(0),angle(gap*p),g.c[0])
  arc(g,x,y,r-125,r-113,angle(1-gap*(1-p)),angle(1),g.c[1])
  const a=angle(measured)
  g.line(...at(x,y,r-102,angle(p)),...at(x,y,r,angle(p)),g.ink,3)
  g.path(poly([at(x,y,12,a-pi/2),at(x,y,r-31,a),at(x,y,12,a+pi/2)]),g.ink,g.bg,2)
  g.circle(x,y,18,g.ink,g.bg,3); g.circle(x,y,6,g.bg)
  mid(g,label,225,481,26,g.muted,345)
  mid(g,pct(g,measured),540,489,64,g.ink,245,700)
  g.alpha(g.series?1:stage(g,.55,.8),()=>{
    mid(g,'剩余 '+pct(g,1-p),852,481,28,g.c[1],310)
  })
  g.focus(gap>.5?'距目标':g.head[1],pct(g,gap>.5?1-p:p),label+' · 每段 20 个百分点')
}

// A common moving ruler cuts across every concentric track. At the end it
// settles on the actual arithmetic mean, not an arbitrary target.
function tracks(g){
  const data=g.rows.map(r=>g.num(r[1])), n=data.length, mean=sum(data)/n
  const x=398,y=432,r=340,step=Math.min(75,285/n),dy=Math.min(74,457/n)
  const mark=g.series?mean:g.mix(stage(g,0,.69),mean,stage(g,.7,.95))
  const count=data.filter(v=>v>=mark).length
  dial(g,x,y,r,10)
  data.forEach((v,i)=>{
    const outer=r-step*i,inner=outer-step*.77,color=g.c[i]
    const active=g.ease((v-mark+.05)/.05)
    const yy=261+(i-(n-1)/2)*dy
    arc(g,x,y,inner,outer,-pi/2,pi/2,g.grid)
    g.alpha(.55+active*.45,()=>{
      arc(g,x,y,inner,outer,-pi/2,angle(v),color)
      g.circle(799,yy,7,color)
      g.text(g.rows[i][0],818,yy,22,g.ink,'start',550,128)
      right(g,pct(g,v),1074,yy,25,color,119)
    })
    g.circle(...at(x,y,(inner+outer)/2,angle(v)),6,color,g.bg,2)
  })
  g.line(...at(x,y,r-step*n-8,angle(mark)),...at(x,y,r+4,angle(mark)),g.ink,3)
  mid(g,(g.t>=.95||g.series?'平均进度  ':'对比线  ')+pct(g,mark),x,507,32,g.ink,545)
  g.focus('达到对比线',count+' / '+n,'进度不低于 '+pct(g,mark)+' 的项目')
}

// Trace the columns in order; the moving front bar connects two successive
// observations. Expand the whole stack for a simultaneous comparison.
function overlay(g){
  const data=nums(g),m=g.head.length-1,max=Math.max(...data.flat())||1
  const scan=g.series?m-1:g.clamp(g.t/.8)*(m-1)
  const k=index(scan,m),blend=g.series?1:stage(g,.72,.98)
  const dy=432/data.length
  const current=data.map(row=>g.mix(row[Math.floor(scan)],row[Math.ceil(scan)],g.ease(scan%1)))
  keys(g,g.head.slice(1),g.c,blend===1?null:scan)
  for(let tick=0;tick<=4;tick++){
    const x=166+191*tick
    g.line(x,67,x,508,g.grid,1.6)
    mid(g,g.f(tick*max/4),x,535,19,g.muted,141)
  }
  data.forEach((row,i)=>{
    const cy=70+dy*(i+.5),bar=Math.min(dy*.78/(1+.63*(m-1)),32)
    right(g,g.rows[i][0],149,cy,22,g.ink,144)
    row.forEach((v,j)=>{
      const y=cy+bar*(.63*(j-(m-1)/2)-.5)
      const opacity=j<=scan ? .33 : .09
      g.alpha(g.mix(opacity,1,blend),()=>{
        if(v)g.rect(166,y,764*v/max,bar,g.c[j],1)
        else g.line(166,y,166,y+bar,g.c[j],2)
      })
    })
    const y=cy+bar*.63*(scan-(m-1)/2),p=764*current[i]/max
    g.alpha(1-blend,()=>{
      if(p)g.rect(166,y-bar/2,p,bar,g.c[k],2)
      g.circle(166+p,y,5.5,g.ink,g.bg,1.5)
    })
    right(g,g.f(current[i]),1074,cy,23,g.ink,125)
  })
  const lead=biggest(current)
  const when=scan%1?g.head[1+Math.floor(scan)]+' → '+g.head[1+Math.ceil(scan)]:g.head[k+1]
  g.focus(g.rows[lead][0],g.f(current[lead]),when+' · 当前最高值')
}

function radar(g){
  const data=nums(g),n=data.length,peak=Math.max(...data.flat())||1
  const gaps=data.map(([a,b])=>Math.abs(a-b)),big=biggest(gaps)
  const spin=g.series?big:g.mix(g.clamp(g.t/.8)*n,big+n,stage(g,.8,.98))
  const k=Math.round(spin)%n,step=tau/n,dy=Math.min(72,471/n)
  const xy=(i,f=1)=>at(320,280,206*f,i*step)
  for(let j=1;j<=5;j++)g.path(poly(data.map((_,i)=>xy(i,j/5))),'none',g.grid,1.7)
  data.forEach((row,i)=>{
    g.line(320,280,...xy(i),g.grid,2)
    const [x,y]=xy(i,1.2),anchor=x<245?'end':x>395?'start':'middle'
    g.text(g.rows[i][0],x,y,20,i===k?g.ink:g.muted,anchor,600,anchor==='middle'?152:Math.min(130,x-4,636-x))
  })
  arc(g,320,280,0,209,step*spin-.15,step*spin+.15,g.c[2]+'22')
  g.line(320,280,...xy(spin),g.muted,2.4)
  const cols=[932,1071]
  g.text(g.head[0],650,37,19,g.muted,'start',550,134)
  for(let j=0;j<2;j++){
    const points=data.map((r,i)=>xy(i,r[j]/peak))
    g.path(poly(points),g.c[j]+'30',g.c[j],4)
    points.forEach(([x,y],i)=>g.circle(x,y,i===k?9:5,g.c[j],g.bg,2))
    right(g,g.head[j+1],cols[j],37,22,g.c[j],128)
  }
  data.forEach((row,i)=>{
    const y=64+dy*(i+.5)
    const d=Math.abs(spin-i-Math.round((spin-i)/n)*n)
    g.alpha(.15*(1-g.ease(d)),()=>g.rect(642,y-dy*.47,437,dy*.94,g.c[2],3))
    g.line(650,y-dy/2,1072,y-dy/2,g.grid,1)
    g.text(g.rows[i][0],650,y,21,i===k?g.ink:g.muted,'start',550,134)
    row.forEach((v,j)=>right(g,g.f(v),cols[j],y,23,g.c[j],128))
  })
  // After one orbit trace the longest gap directly between its endpoints.
  const measured=g.series?1:stage(g,.8,.99)
  if(measured){
    const lo=Math.min(...data[big]),end=lo+gaps[big]*measured
    g.line(...xy(big,lo/peak),...xy(big,end/peak),g.c[3],6)
    beacon(g,...xy(big,end/peak),g.c[3],.9)
  }
  g.focus(g.rows[k][0],g.f(gaps[k]),(g.series||g.t>.98?'最大差值':'两组差值')+' · '+g.f(data[k][0])+' / '+g.f(data[k][1]))
}

function funnelRate(g){
  const data=g.rows.map(r=>g.num(r[1])),n=data.length,max=Math.max(...data)||1
  const rates=data.map((v,i)=>data[i-1]?v/data[i-1]-1:null)
  const extent=Math.max(.1,...rates.map(v=>Math.abs(v)))
  const tick=g.series?n-1:g.t*(n-1)
  const dy=491/n,x=r=>836+110*r/extent,y=i=>53+(i+.5)*dy
  const half=v=>160*v/max
  g.text(g.head[0],6,23,20,g.muted,'start',550,156)
  mid(g,g.head[1],334,23,20,g.muted,300)
  mid(g,'相对上一环节',836,23,20,g.muted,310)
  g.line(x(0),50,x(0),550,g.muted,1.5,'6 6')
  data.forEach((v,i)=>{
    const w=half(v), color=rates[i]>0?g.c[3]:g.c[0]
    const active=near(g,tick,i),visible=g.series?1:g.ease(tick-i+1)
    const cy=y(i)
    g.text(g.rows[i][0],6,cy,21,active>.4||g.series?g.ink:g.muted,'start',600,154)
    if(i){
      const a=half(data[i-1]),b=g.mix(a,w,visible),h=y(i-1)+dy*.29
      g.alpha(.22,()=>g.path(poly([[334-a,h],[334+a,h],[334+b,h+dy*.42*visible],[334-b,h+dy*.42*visible]]),color))
    }
    g.alpha(.17+visible*.83,()=>{
      if(w)g.rect(334-w,cy-dy*.29,w*2,dy*.58,color,2)
      right(g,g.f(v),606,cy,22,g.ink,105)
    })
    const r=rates[i],prev=rates[i-1]
    if(r==null){
      mid(g,'—',836,cy,19,g.muted,68)
      return
    }
    if(prev!=null&&visible){
      g.line(x(prev),y(i-1),x(g.mix(prev,r,visible)),y(i-1+visible),g.c[1],3.5)
    }
    g.alpha(.19+visible*.81,()=>{
      const side=r>=0?1:-1
      g.circle(x(r),cy,6+active*3,g.c[1],g.bg,2)
      g.text((r>0?'+':'')+pct(g,r),x(r)+side*14,cy,20,g.ink,side===1?'start':'end',600,113)
    })
  })
  if(!g.series)g.line(174,y(tick)+dy*.33,494,y(tick)+dy*.33,g.ink,2)
  const k=index(tick,n)
  g.focus(g.rows[k][0],g.f(data[k]),k===0?'起始环节':rates[k]===null?'上一环节为零，环比无定义':'较上一环节 '+(rates[k]>0?'+':'')+pct(g,rates[k]))
}

// A cut through a glyph corresponds to a fractional person. The outline and
// filled portion use exactly the same path and clipping rectangle.
function person(g,x,y,h,fraction,color){
  const draw=fill=>{
    g.circle(x,y-h*.381,h*.114,fill)
    const pts=[[-.17,-.221],[.17,-.221],[.25,-.17],[.27,-.12],[.27,.091],[.189,.091],
      [.189,.493],[.026,.493],[.026,.10],[-.026,.10],[-.026,.493],[-.189,.493],
      [-.189,.091],[-.27,.091],[-.27,-.12],[-.25,-.17]]
    g.path(poly(pts.map(([u,v])=>[x+h*u,y+h*v])),fill)
  }
  if(fraction<1)draw(g.grid)
  if(fraction<=0)return
  if(fraction>=1)return draw(color)
  const c=g.ctx
  c.save()
  c.beginPath()
  c.rect(x-.27*h,y-.51*h,.54*h*fraction,1.02*h)
  c.clip()
  draw(color)
  c.restore()
}

function people(g,isRatio){
  const data=g.rows.map(r=>g.num(r[1])*(isRatio?10:1)),n=data.length
  const mean=sum(data)/n, step=67,dy=Math.min(220,459/n)
  const label=v=>isRatio?pct(g,v/10):g.f(v)
  const collective=g.series||!isRatio?0:stage(g,.5,.88)
  const mark=g.series?mean:isRatio?g.mix(10*stage(g,0,.52),mean,stage(g,.51,.89)):
    g.mix(10*g.clamp(g.t/.75),mean,stage(g,.75,.98))
  const x=j=>188+j*step
  mid(g,isRatio?'每个图标代表 10%':'每个图标代表 1 人',520,21,21,g.muted,535)
  const h=Math.min(90,dy*.68)
  for(let i=0;i<n;i++){
    const units=data[i],cy=282+dy*(i-(n-1)/2)
    const emphasis=g.ease(1-Math.abs(mark-units)/1.4)
    const alpha=1-.2*collective*g.ease((mean-units)/.8)
    g.alpha(alpha,()=>{
      right(g,g.rows[i][0],164,cy,24,g.ink,160)
      for(let j=0;j<10;j++){
        const wave=g.series?0:g.ease(1-Math.abs(j+.5-mark))
        // Translate the fraction of a person into the same fraction of a
        // strip. The aligned strip exposes differences smaller than 1 in 10.
        const amount=g.clamp(units-j)
        const lift=collective*h*.19, scale=1-.3*collective
        person(g,x(j+.5),cy-h*.08*wave-lift,h*(1+.09*wave)*scale,amount,g.c[i])
        if(collective){
          const barY=cy+h*.30,barH=Math.max(1,h*.12*collective)
          g.rect(x(j),barY,step-2,barH,g.grid)
          if(amount)g.rect(x(j),barY,(step-2)*amount,barH,g.c[i])
        }
      }
      right(g,label(units),1068,cy,39+4*emphasis,g.c[i],177,700)
    })
  }
  const tick=x(mark)
  g.line(tick,59,tick,511,g.muted,2,'6 7')
  g.circle(tick,59,5,g.ink)
  mid(g,(g.series||g.t>.98?'平均值  ':'对比线  ')+label(mark),tick,537,21,g.ink,267)
  const k=biggest(data)
  const hit=data.filter(v=>v>=mark).length
  if(g.series||g.t>.94)g.focus(g.rows[k][0],label(data[k]),'最高值 · 各组平均 '+label(mean))
  else g.focus('达到对比线',hit+' / '+n,'不低于 '+label(mark)+' 的分组数')
}

// The active ring expands while others compress by the same amount. Its angular
// fraction is invariant. This affords close comparisons across several groups.
function rings(g){
  const data=nums(g), n=data.length, m=data[0].length,w=1080/n
  const cur=g.t*(m-1)
  const k=index(cur,m),r=Math.min(161,w*.46), cy=243
  const weights=data[0].map((_,j)=>1+1.12*near(g,cur,j)),norm=sum(weights)
  keys(g,g.head.slice(1),g.c,cur)
  const step=Math.min(36,142/m)
  data.forEach((row,i)=>{
    const cx=(i+.5)*w
    let outer=r
    mid(g,g.rows[i][0],cx,cy,21,g.ink,r*.61)
    row.forEach((v,j)=>{
      const band=.73*r*weights[j]/norm
      const inner=outer-.84*band,bright=near(g,cur,j)
      arc(g,cx,cy,inner,outer,0,tau,g.grid)
      g.alpha(.42+.58*bright,()=>arc(g,cx,cy,inner,outer,0,tau*v,g.c[j]))
      if(bright>.01)g.alpha(bright,()=>beacon(g,...at(cx,cy,(outer+inner)/2,tau*v),g.c[j],.9))
      const yy=410+step*(j+.5)
      g.circle(cx-110,yy,5+2*bright,g.c[j])
      g.text(g.head[j+1],cx-96,yy,19,bright>.5?g.ink:g.muted,'start',550,111)
      right(g,pct(g,v),cx+114,yy,21+2*bright,g.c[j],95)
      outer-=band
    })
  })
  const lead=biggest(data.map(row=>row[k]))
  g.focus(g.rows[lead][0],pct(g,data[lead][k]),g.head[k+1]+' · 该项最高值')
}

// Rebase every bar to a common target line without changing any actuals.
// With a zero denominator the chart stays in native units instead.
function target(g){
  const data=nums(g),n=data.length,dy=463/n,bar=Math.min(56,dy*.63)
  const peak=Math.max(...data.flat())||1
  const comparable=data.every(([p,a])=>p>0&&Number.isFinite(a/p))
  const limit=comparable?Math.max(1,...data.map(([p,a])=>a/p)):1
  const rebase=comparable&&!g.series?stage(g,.36,.91):0
  const scan=(n-1)*g.clamp(g.t/.89)
  const gap=data.map(([p,a])=>a-p),leader=biggest(gap)
  const k=g.series||g.t>.87?leader:index(scan,n)
  keys(g,[g.head[1],g.head[2],rebase===1?'按目标对齐':'实际 − 目标'],[g.muted,g.c[0],g.c[3]])
  data.forEach(([plan,actual],i)=>{
    const cy=54+dy*(i+.5)
    const size=v=>g.mix(v/peak,comparable?v/plan/limit:0,rebase)*603
    const px=173+size(plan),ax=173+size(actual)
    const c=actual>=plan?g.c[0]:g.c[1]
    const hot=near(g,scan,i)
    const progress=g.series?1:g.clamp(g.t/.39)
    const front=173+(ax-173)*progress
    right(g,g.rows[i][0],148,cy,23,g.ink,145)
    if(plan)g.rect(173,cy-bar*.35,size(plan),bar*.7,g.grid,2)
    g.alpha(.46+.54*(g.series?1:Math.max(hot,rebase)),()=>{
      if(front>173)g.rect(173,cy-bar*.16,front-173,bar*.32,g.c[0],2)
      if(gap[i])g.rect(Math.min(ax,px),cy+bar*.24,Math.abs(ax-px)*(g.series?1:stage(g,.38,.87)),bar*.11,c)
    })
    g.line(px,cy-bar*.55,px,cy+bar*.55,g.muted,2.5)
    person(g,front+bar*.33,cy,bar,1,g.c[0])
    right(g,g.f(actual)+' / '+g.f(plan),947,cy,21,g.ink,130)
    right(g,delta(g,gap[i]),1071,cy,22,c,111)
  })
  if(rebase>0){
    const x=173+603/limit
    g.alpha(rebase,()=>g.line(x,54,x,521,g.muted,1.7,'6 7'))
    g.alpha(rebase,()=>mid(g,'100%',x,540,20,g.ink,92))
  }
  const [p,a]=data[k]
  g.focus(g.rows[k][0],p?pct(g,a/p):'—',p?'目标达成率 · 差额 '+delta(g,gap[k]):'目标为零 · 实际 '+g.f(a))
}

function pieGrid(g){
  const values=nums(g), n=values.length, m=values[0].length-1
  const shares=values.map(([, ...parts])=>parts.map(v=>v/sum(parts)))
  const cols=n<=3?n:Math.ceil(n/2), w=1080/cols,h=n>3?243:486
  const cur=g.t*(m-1)
  const k=index(cur,m)
  keys(g,g.head.slice(2),g.c,cur)
  shares.forEach((parts,i)=>{
    const r=Math.min(146,w*.222,h*.39),cx=w*(i%cols+.272),cy=60+h*(Math.floor(i/cols)+.5)
    // Rotate each pie to a common reference ray. Between observations,
    // preserve wedge angles, clockwise order and relative area exactly.
    const j0=Math.floor(cur), rotation=g.series?0:sum(parts.slice(0,j0))+parts[j0]*g.ease(cur-j0)
    let a=-tau*rotation
    g.line(cx,cy-r-17,cx,cy-r-3,g.muted,2)
    parts.forEach((p,j)=>{
      const b=a+tau*p, strength=near(g,cur,j)
      const [x,y]=at(cx,cy,r*.105*strength,(a+b)/2)
      const pad=Math.min(.009,(b-a)*.06)
      g.alpha(.46+.54*strength,()=>arc(g,x,y,0,r,a+pad,b-pad,g.c[j]))
      a=b
    })
    const x=cx+r+23, space=w*.728-r-28
    g.text(g.rows[i][0],x,cy-72,24,g.ink,'start',650,space)
    g.text(g.head[1],x,cy-27,18,g.muted,'start',500,space)
    g.text(pct(g,values[i][0]),x,cy+8,35,g.ink,'start',700,space)
    g.text(g.head[k+2]+' '+pct(g,parts[k]),x,cy+64,19,g.c[k],'start',600,space)
  })
  const lead=biggest(shares.map(row=>row[k]))
  g.focus(g.rows[lead][0],pct(g,shares[lead][k]),g.head[k+2]+'在该组中的占比')
}

function donuts(g){
  const data=g.rows.map(r=>g.num(r[1])),n=data.length,mean=sum(data)/n
  const cols=n<=4?n:Math.ceil(n/2),w=1080/cols,h=n<=4?502:251
  const cur=g.series?biggest(data):g.t*(n-1), k=index(cur,n)
  const compare=g.series?mean:g.mix(g.clamp(g.t/.71),mean,stage(g,.71,.98))
  mid(g,(g.series||g.t>.98?'各组平均  ':'共同刻度  ')+pct(g,compare),540,24,22,g.muted,420)
  data.forEach((v,i)=>{
    const cx=w*(i%cols+.5),cy=52+h*(Math.floor(i/cols)+.5)-20
    const active=near(g,cur,i),r=Math.min(w*.388,h*.362,171)
    const color=g.c[i]
    arc(g,cx,cy,r*.792,r,0,tau,g.grid)
    arc(g,cx,cy,r*.792,r,0,v*tau,color)
    arc(g,cx,cy,r*.695,r*.735,tau*Math.min(v,compare),tau*Math.max(v,compare),v>=compare?g.c[0]:g.c[1])
    g.line(...at(cx,cy,r*.678,tau*compare),...at(cx,cy,r*1.059,tau*compare),g.ink,3)
    mid(g,pct(g,v),cx,cy,Math.min(49,r*.378),g.ink,r*1.26,700)
    mid(g,g.rows[i][0],cx,cy+r+34,23,active>.5?color:g.ink,w-26)
  })
  const gap=(data[k]-mean)*100
  g.focus(g.rows[k][0],pct(g,data[k]),'相对平均值 '+delta(g,Math.round(gap*100)/100)+' 个百分点')
}


// Continuous XY traces. Keep the final bounds for the whole passage across
// each single table; signed intervals never grow out of a fictional zero.
function domain(values){
  const lo=Math.min(...values),hi=Math.max(...values)
  const pad=(hi-lo||Math.abs(lo)||1)*.115
  const unit=10**Math.floor(Math.log10((hi-lo+2*pad)/5))
  for(const factor of [1,1.25,1.5,2,2.5,3,4,5,6,8,10,12.5]){
    const step=unit*factor,start=Math.floor((lo-pad)/step)*step
    if(step&&start+5*step>=hi+pad)return [start,start+5*step]
  }
  return [lo-pad,hi+pad]
}
function plane(g,ys,xs=null){
  const [lo,hi]=domain(ys),n=g.rows.length
  const rightX=xs?1023:1062,y0=xs?469:485,y1=xs?88:78
  const y=v=>y0-(y0-y1)*(v-lo)/(hi-lo)
  const clean=(v,w)=>g.f(Math.abs(v)<w*1e-12?0:v)
  for(let j=0;j<=5;j++){
    const v=lo+(hi-lo)*j/5
    g.line(105,y(v),rightX,y(v),v===0?g.muted:g.grid,1.6)
    right(g,clean(v,hi-lo),94,y(v),19,g.muted,88)
  }
  if(xs){
    const [a,b]=domain(xs)
    const x=v=>105+(rightX-105)*(v-a)/(b-a)
    for(let j=0;j<=5;j++){
      const v=a+(b-a)*j/5
      mid(g,clean(v,b-a),x(v),503,18,g.muted,109)
    }
    g.text(g.head[2],8,58,18,g.muted,'start',500,360)
    mid(g,g.head[1],552,544,20,g.muted,480)
    return {x,y}
  }
  const step=(rightX-105)/n,x=i=>105+(i+.5)*step
  g.rows.forEach((r,i)=>mid(g,r[0],x(i),526,19,g.muted,step-4))
  return {x,y,step}
}
function trace(g,points,progress,color){
  const tick=progress*(points.length-1)
  let head=null
  points.forEach((pt,i)=>{
    if(!pt)return
    const start=points[i-1],u=g.clamp(tick-i+1)
    if(start){
      g.alpha(.2,()=>g.line(...start,...pt,color,3))
      if(u>0){
        head=[g.mix(start[0],pt[0],u),g.mix(start[1],pt[1],u)]
        g.line(...start,...head,color,4)
      }
    }
    if(i<=tick){
      head=pt
      g.circle(...pt,5.8,color,g.bg,2)
    }else g.alpha(.28,()=>g.circle(...pt,4,color))
  })
  if(head)beacon(g,...head,color,.98)
}

function rangeLine(g){
  const data=nums(g),nested=g.head.length===6,n=data.length
  const legend=[g.head[1]+' — '+g.head[2]]
  if(nested)legend.push(g.head[3]+' — '+g.head[4])
  keys(g,[...legend,g.head.at(-1)],nested?[g.c[4],g.c[0],g.c[1]]:[g.c[4],g.c[1]])
  const {x,y,step}=plane(g,data.flat()),widest=biggest(data.map(([a,b])=>b-a))
  const travel=g.series?1:g.clamp(g.t/.79),tick=travel*(n-1)
  const pointer=g.series?widest:g.mix(tick,widest,stage(g,.8,.97))
  const k=index(pointer,n)
  data.forEach(([lo,hi,a,b],i)=>{
    const w=Math.min(84,step*.6)
    const active=near(g,pointer,i)
    const spread=g.series?1:n===1 ? .18+.82*stage(g,0,.89):.18+.82*g.ease(tick-i+1)
    function span(l,u,width,color){
      const center=(l+u)/2
      const top=y(g.mix(center,u,spread)),bottom=y(g.mix(center,l,spread))
      g.rect(x(i)-width/2,top,width,Math.max(2,bottom-top),color,2)
    }
    g.alpha(.27+.4*spread+.33*active,()=>{
      span(lo,hi,w,g.c[4])
      if(nested)span(a,b,w*.56,g.c[0])
    })
    g.alpha(active,()=>{
      for(const v of [lo,hi])g.line(x(i)-w*.61,y(v),x(i)+w*.61,y(v),g.ink,2)
    })
  })
  g.line(x(pointer),78,x(pointer),485,g.muted,1.7,'6 7')
  trace(g,data.map((r,i)=>[x(i),y(r.at(-1))]),travel,g.c[1])
  const [lo,hi]=data[k]
  const tag=g.series||g.t>=.97?'最宽区间':'区间'
  g.focus(g.rows[k][0],g.f(data[k].at(-1)),g.head.at(-1)+' · '+tag+' '+g.f(lo)+' 至 '+g.f(hi))
}

function meanLine(g){
  const data=nums(g),mean=sum(data.flat())/(2*data.length),n=data.length
  const {x,y}=plane(g,data.flat())
  keys(g,[g.head[1],g.head[2],'共同均值 '+g.f(mean)],[g.c[0],g.c[1],g.muted])
  const t=g.series?1:g.t,u=t*(n-1)
  const tick=Math.abs(u-Math.round(u))<1e-8?Math.round(u):u,i=Math.floor(tick),j=Math.ceil(tick)
  const cur=data[i].map((v,s)=>g.mix(v,data[j][s],tick-i))
  g.line(105,y(mean),1062,y(mean),g.muted,2,'8 8')
  // Split the area exactly where the lead changes sign; each side takes
  // the colour of its own leader, including the fractional last segment.
  for(let u=0;u<Math.ceil(tick);u++){
    const a=data[u],b=u+1<=tick?data[u+1]:cur
    const left=x(u),end=x(Math.min(u+1,tick))
    const d=a[0]-a[1],e=b[0]-b[1]
    const p=[left,y(a[0])],q=[left,y(a[1])],r=[end,y(b[0])],s=[end,y(b[1])]
    const fill=v=>g.c[v>0?0:1]+'23'
    if(d*e<0){
      const cross=[g.mix(left,end,d/(d-e)),y(g.mix(a[0],b[0],d/(d-e)))]
      g.path(poly([p,q,cross]),fill(d))
      g.path(poly([r,s,cross]),fill(e))
      g.circle(...cross,6,g.c[3],g.bg,1.5)
    }else g.path(poly([p,q,s,r]),fill(d||e))
  }
  g.line(x(tick),78,x(tick),485,g.muted,1.8,'5 7')
  for(let s=0;s<2;s++)trace(g,data.map((r,k)=>[x(k),y(r[s])]),t,g.c[s])
  const a=data[i]
  g.focus(g.rows[i][0],g.f(Math.abs(a[0]-a[1])),(a[0]===a[1]?'持平':g.head[a[0]>a[1]?1:2]+' 领先')+' · '+g.f(a[0])+' / '+g.f(a[1]))
}

function scatter(g){
  const groups=new Map(),xs=[],ys=[]
  for(const [label,a,b] of g.rows){
    const x=g.num(a)
    if(!groups.has(label))groups.set(label,[])
    xs.push(x)
    if(/^(?:NA|#?N\/A)$/i.test(b))groups.get(label).push(null)
    else{
      const y=g.num(b)
      ys.push(y)
      groups.get(label).push([x,y])
    }
  }
  const {x,y}=plane(g,ys,xs)
  const entries=[...groups],n=entries.length
  const travel=g.series?1:g.clamp(g.t/.8)
  const leader=biggest(entries.map(([,list])=>Math.max(...list.filter(Boolean).map(p=>p[1]))))
  const scan=g.series?leader:g.mix(g.clamp(g.t/.8)*(n-1),leader,stage(g,.8,.96))
  const k=index(scan,n)
  keys(g,[...groups.keys()],g.c,scan)
  let selected
  entries.forEach(([,list],i)=>{
    const data=list.map(pair=>pair?[x(pair[0]),y(pair[1])]:null)
    const emphasis=near(g,scan,i)
    if(i===k){
      selected=travel===1?list.filter(Boolean).reduce((best,p)=>p[1]>best[1]?p:best):
        list.slice(0,1+Math.floor(travel*(list.length-1))).filter(Boolean).at(-1)
      if(selected){
        const [u,v]=selected
        const measure=g.series?1:stage(g,.8,.985)
        g.line(g.mix(x(u)-24,105,measure),y(v),x(u),y(v),g.muted,1.7,'5 6')
        g.line(x(u),y(v),x(u),g.mix(y(v)+24,469,measure),g.muted,1.7,'5 6')
        beacon(g,x(u),y(v),g.c[i],1.08)
      }
    }
    g.alpha(.46+.54*emphasis,()=>trace(g,data,travel,g.c[i]))
  })
  if(selected)g.focus(entries[k][0],g.f(selected[1]),g.head[1]+' '+g.f(selected[0])+' · '+g.head[2]+(travel===1?'最高值':''))
  else g.focus(entries[k][0],'—','缺失观测不连线')
}

const films={gauge,tracks,overlay,radar,funnelRate,people:g=>people(g,true),
  units:g=>people(g,false),rings,target,pieGrid,rangeLine,meanLine,donuts,scatter}
export function deck(g){
  films[g.id](g)
}
