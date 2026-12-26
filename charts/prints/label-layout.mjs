// Bounded label candidates (D3FC) scored over time instead of per frame.
// See https://github.com/d3fc/d3fc/tree/master/packages/d3fc-label-layout
// and the conflict-interval model in https://arxiv.org/abs/1609.06327.
// Only the annotation moves; the mark's area and data coordinates are fixed.
const halfHeight = 14
const clamp = (x,a,b) => Math.max(a,Math.min(x,b))
const width = name => Math.min(156,14+Array.from(name).reduce((w,c)=>w+(c.charCodeAt(0)<128?13:21),0))

function position(d,anchor,plot) {
  const {dx,dy,w} = anchor
  const cx = clamp(d.x+dx,plot.l+w/2+2,plot.r-w/2-2)
  const cy = clamp(d.y+dy,plot.t+halfHeight+2,plot.b-halfHeight-2)
  return {cx,cy,w}
}

// Signed separation from the nearest disk or already reserved box. The
// guard band lets the text fade *before* a collision, without on/off flicker.
function clearance({cx,cy,w},dots,boxes) {
  let gap = Infinity
  for (const d of dots) {
    const dx = Math.max(0,Math.abs(cx-d.x)-w/2)
    const dy = Math.max(0,Math.abs(cy-d.y)-halfHeight)
    gap = Math.min(gap,Math.sqrt(dx*dx+dy*dy)-d.r-3)
    if (gap <= 0) return 0
  }
  for (const box of boxes) {
    gap = Math.min(gap,Math.max(Math.abs(cx-box.cx)-(w+box.w)/2,Math.abs(cy-box.cy)-2*halfHeight)-2)
    if (gap <= 0) return 0
  }
  return Math.min(1,gap/8)
}

function candidates(r,w) {
  const list = []
  for (let k=0;k<6;k++) {
    for (const side of [1,-1]) {
      const dx = side*(r+w/2+12)
      list.push({dx,dy:k*40,w})
      if (k) list.push({dx,dy:-k*40,w})
      list.push({dx:0,dy:side*(r+halfHeight+12+k*40),w})
      if (!k) list.push({dx:dx+side*32,dy:0,w})
      if (!k) for (const sign of [1,-1]) {
        const bend=(r+12)*.71
        list.push({dx:side*(w/2+bend),dy:sign*(halfHeight+bend),w})
        list.push({dx:side*(w/2+bend),dy:sign*(halfHeight+bend+33),w})
        list.push({dx:side*(w/2+bend+33),dy:sign*(halfHeight+bend),w})
      }
      // Secondary lanes for coincident observations or long category names.
      if(k<4) for(const sign of (k?[1,-1]:[1])){
        list.push({dx:dx+side*(w+16),dy:sign*k*40,w})
      }
    }
  }
  return list
}

function obscured(box,d,dots) {
  const dx=box.cx-d.x, dy=box.cy-d.y
  return dots.some(other=>{
    if (d===other) return false
    const t=clamp(((other.x-d.x)*dx+(other.y-d.y)*dy)/(dx*dx+dy*dy||1),0,1)
    return (other.x-d.x-t*dx)**2+(other.y-d.y-t*dy)**2<(other.r+3)**2
  })
}

// Intersections are often *between* observations. Sample the space swept
// by each point, capping lookahead work on long tables. Actual visibility
// is still checked continuously at the exact playhead, not rounded to samples.
function samples(history) {
  const count = Math.min(80,8*(history.length-1))
  if (!count) return history
  return Array.from({length:count+1},(_,k)=>{
    const cursor = k*(history.length-1)/count
    const a = Math.floor(cursor), t = cursor-a
    if (!t) return history[a]
    return history[a].map(({x,y,r},i)=>{
      const b = history[a+1][i]
      return {x:x+(b.x-x)*t,y:y+(b.y-y)*t,r:Math.sqrt(r*r+(b.r*b.r-r*r)*t)}
    })
  })
}

function reserve(path,order,options,plot) {
  const occupied = path.map(()=>[])
  const anchors = []
  let total = 0
  for (const i of order) {
    let best, cost = Infinity
    for (const anchor of options[i]) {
      // Prefer short leaders. A small detour beats disappearing at a crossing.
      let penalty = (anchor.dx**2+anchor.dy**2)*path.length/320000
      if (penalty>=cost) continue
      for (const [j,frame] of path.entries()) {
        const box = position(frame[i],anchor,plot)
        penalty += 1-clearance(box,frame,occupied[j])
        if (penalty<cost && obscured(box,frame[i],frame)) penalty+=.25
        if (penalty>=cost) break
      }
      if (penalty<cost) {best=anchor;cost=penalty}
    }
    path.forEach((frame,j)=>occupied[j].push(position(frame[i],best,plot)))
    anchors[i] = best
    total += cost
  }
  return {anchors,total}
}

export function planLabels(history,plot) {
  const path = samples(history)
  const options = history[0].map(({name},i)=>candidates(Math.max(...history.map(frame=>frame[i].r)),width(name)))
  // Try both identity orders once, never reorder when two bubbles trade sizes.
  const order = [...options.keys()]
  const a = reserve(path,order,options,plot)
  const b = reserve(path,order.reverse(),options,plot)
  const {anchors} = a.total<=b.total?a:b
  const sequence = a.total<=b.total?[...options.keys()]:order
  return (dots,focus)=>{
    const boxes = []
    // Resolve a transient text/text conflict in favour of the active subject.
    const priority = dots[focus]?[focus,...sequence.filter(i=>i!==focus)]:sequence
    for (const i of priority) {
      const d = dots[i]
      const box = position(d,anchors[i],plot)
      const t = clearance(box,dots,boxes)
      boxes.push({...box,d,opacity:t*t*(3-2*t)})
    }
    return boxes
  }
}
