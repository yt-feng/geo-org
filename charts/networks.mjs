// Layout is deterministic. Both preview and export can seek to any frame.
const clamp = x => Math.max(0, Math.min(1, x))
const mix = (a,b,t) => a + (b-a)*t
function smooth(x) {
  const t = clamp(x)
  return t*t*(3-2*t)
}

function sides(data) {
  const from = new Map(), to = new Map(), edges = []
  function node(list, name) {
    if (!list.has(name)) list.set(name, { name, weight: 0, links: [], order: list.size })
    return list.get(name)
  }
  for (const d of data) {
    const a = node(from, d.source), b = node(to, d.target)
    const w = Math.max(0, d.weight)
    a.weight += w
    b.weight += w
    a.links.push([b,w])
    b.links.push([a,w])
    if (w > 0) edges.push({ a, b, w })
  }
  const left = [...from.values()], right = [...to.values()]
  // Arrange connected nodes near their weighted neighbours on the other side.
  for (let pass = 0; pass < 3; pass++) {
    for (const list of [right,left]) {
      for (const n of list) n.center = n.weight
        ? n.links.reduce((sum,[target,w]) => sum + w*target.order,0) / n.weight
        : n.order
      list.sort((a,b) => a.center-b.center || a.order-b.order)
      list.forEach((n,index) => { n.order = index })
    }
  }
  edges.sort((a,b) => a.a.order-b.a.order || a.b.order-b.b.order)
  return { left, right, edges, total: left.reduce((n,d) => n+d.weight,0) }
}

export function sankey(data) {
  const { left, right, edges, total } = sides(data)
  return (ctx, { p, L,R,T,B, ink,muted,palette, text,num,circle,box }) => {
    if (!total) return
    const margin = Math.min(215, (R-L)*.202)
    const x1 = L+margin, x2 = R-margin, xm = (x1+x2)/2
    const count = Math.max(left.length, right.length)
    const heading = 52
    const h = B-T-heading
    const gap = Math.min(28, h/count*.15)
    const lineSize = Math.min(26, h/count*.295)
    const minSpace = lineSize*2.3
    const width = 13
    const labelWidth = margin-width-20
    // Use one pixels-per-unit scale for both ends. Reserve vertical space
    // for small-node labels without inflating the node and ribbon weights.
    const space = (list, scale) => list.reduce((n,d) => n+Math.max(minSpace,d.weight*scale),0) + gap*(list.length-1)
    let low = 0, high = .88*h/total
    for (let k=0;k<15;k++) {
      const mid = (low+high)/2
      if (Math.max(space(left,mid),space(right,mid)) > h) high=mid
      else low=mid
    }
    function position(list, offset) {
      let y = T+heading + (h-space(list,low))/2
      for (const d of list) {
        const size = d.weight*low
        const row = Math.max(minSpace, size)
        d.y = y + row/2
        d.cursor = d.y - size/2
        d.color = palette[(d.order+offset)%palette.length]
        y += row+gap
      }
    }
    position(left,0)
    position(right,Math.max(1,Math.floor(palette.length/2)))
    text("来源", x1-width-17, T+16, 20, muted, "right", 500, labelWidth)
    text("去向", x2+width+17, T+16, 20, muted, "left", 500, labelWidth)
    text("合计  "+num(total), xm, T+16, 24, ink, "center", 600, x2-x1-42)
    const alpha = ctx.globalAlpha
    const reveal = smooth(p/.53)
    const particles = []
    ctx.save()
    ctx.beginPath()
    ctx.rect(x1,T,x2-x1 > 0 ? reveal*(x2-x1) : 0,h+heading)
    ctx.clip()
    for (const [index,{a,b,w}] of edges.entries()) {
      const band = w*low
      const y1 = a.cursor, y2 = b.cursor
      a.cursor += band
      b.cursor += band
      const color = ctx.createLinearGradient(x1,0,x2,0)
      color.addColorStop(0,a.color)
      color.addColorStop(1,b.color)
      ctx.globalAlpha = alpha*.47
      ctx.beginPath()
      ctx.moveTo(x1,y1)
      ctx.bezierCurveTo(xm,y1,xm,y2,x2,y2)
      ctx.lineTo(x2,y2+band)
      ctx.bezierCurveTo(xm,y2+band,xm,y1+band,x1,y1+band)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
      // Follow the same cubic as the ribbon, with independent phases so
      // nearby routes don't emit packets simultaneously.
      const n = Math.min(5,1+Math.floor(band/28))
      for (let k=0;k<n;k++) {
        const u = (p*3+index*.618034+k/n)%1
        const x = mix(x1,x2,u*(1.5-1.5*u+u*u))
        const y = mix(y1,y2,smooth(u)) + band*(k+1)/(n+1)
        particles.push([x,y,Math.min(4.8,band*.28),smooth(Math.min(u,1-u)*12)])
      }
    }
    for (const [x,y,r,opacity] of particles) {
      if (r < .45) continue
      ctx.globalAlpha = alpha*opacity*.20
      circle(x,y,r*2.2,ink)
      ctx.globalAlpha = alpha*opacity*.94
      circle(x,y,r,ink)
    }
    ctx.restore()
    for (const list of [left,right]) {
      const first = list === left
      const x = first ? x1-width : x2
      const labelX = first ? x-17 : x+width+17
      const align = first ? "right" : "left"
      ctx.globalAlpha = alpha * (first ? 1 : .45+.55*smooth((p-.29)/.24))
      for (const d of list) {
        const height = d.weight*low
        if (height > 0) box(x,d.y-height/2,width,height,d.color,Math.min(height/2,3))
        text(d.name,labelX,d.y-lineSize*.59,lineSize,ink,align,600,labelWidth)
        text(num(d.weight),labelX,d.y+lineSize*.59,lineSize*.88,d.color,align,600,labelWidth)
      }
    }
    ctx.globalAlpha = alpha
  }
}
