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

function sankey(data) {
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

// Deterministic shelf packing. Each radius is proportional to sqrt(value),
// and the same scale is used across all periods and groups.
function pack(items, ratio) {
  items.sort((a,b) => b.r-a.r || a.order-b.order)
  const width = Math.max(items[0]?.r*2 || 0, Math.sqrt(items.reduce((n,d) => n+4*d.r*d.r,0)*ratio))
  const shelves = []
  let row, height = 0, widest = 0
  for (const item of items) {
    if (!row || row.w+2*item.r > width) {
      row = { w: 0, y: height+item.r, items: [] }
      shelves.push(row)
      height += item.r*2
    }
    row.items.push(item)
    item.x = row.w+item.r
    row.w += 2*item.r
    widest = Math.max(widest,row.w)
  }
  for (const shelf of shelves) {
    for (const item of shelf.items) {
      item.x -= shelf.w/2
      item.y = shelf.y-height/2
    }
  }
  return { width: widest, height }
}

function clusterLayout(periods, groups, width, height) {
  const n = groups.size
  const columns = Math.max(1,Math.min(n, Math.round(Math.sqrt(n*width/(height*1.12)))))
  const rows = Math.ceil(n/columns)
  const w = width/columns, h = height/rows
  const header = Math.min(78,h*.31)
  const innerW = w*.9, innerH = h-header-16
  const cells = [...groups.keys()].map((name,index) => {
    const row = Math.floor(index/columns)
    const inRow = Math.min(columns,n-row*columns)
    return { name, x: width/2 + ((index%columns)+.5-inRow/2)*w, y: row*h }
  })
  let scale = Infinity
  const order = new Map()
  const snapshots = periods.map(period => {
    const totals = Array(n).fill(0)
    const buckets = cells.map(() => [])
    const points = new Map()
    for (const d of period) {
      const g = groups.get(d.group)
      totals[g] += d.value
      if (!order.has(d.entity)) order.set(d.entity,order.size)
      if (!(d.value > 0)) continue
      const item = { g, name: d.entity, r: Math.sqrt(d.value), order: order.get(d.entity), value: d.value }
      buckets[g].push(item)
      points.set(item.name,item)
    }
    for (const items of buckets) {
      const packed = pack(items,innerW/innerH)
      if (packed.width && packed.height) scale = Math.min(scale,innerW/packed.width,innerH/packed.height)
    }
    return { totals,points }
  })
  for (const { points } of snapshots) {
    for (const d of points.values()) {
      d.x = cells[d.g].x + d.x*scale
      d.y = cells[d.g].y + header + innerH/2 + d.y*scale
      d.r *= scale*.94
    }
  }
  return { snapshots,cells,w,h,header }
}

function clusters(periods) {
  const groups = new Map()
  for (const period of periods) {
    for (const d of period) {
      if (!groups.has(d.group)) groups.set(d.group,groups.size)
    }
  }
  let cache, dimensions
  return (ctx,{ i,j,t,p,L,R,T,B,ink,muted,grid,palette,text,num,circle,box }) => {
    if (!groups.size) return
    const size = [R-L,B-T].join("/")
    if (size !== dimensions) {
      cache = clusterLayout(periods,groups,R-L,B-T)
      dimensions = size
    }
    const { snapshots,cells,w,h,header } = cache
    const a = snapshots[i], b = snapshots[j] ?? a
    const alpha = ctx.globalAlpha
    for (const [g,cell] of cells.entries()) {
      const cx = L+cell.x
      ctx.globalAlpha = alpha*.22
      box(cx-w/2+5,T+cell.y+4,w-10,h-10,grid,18)
      ctx.globalAlpha = alpha
      const font = Math.min(header*.40,26)
      text(cell.name,cx,T+cell.y+header*.37,font,palette[g%palette.length],"center",700,w-36)
      text(num(mix(a.totals[g],b.totals[g],t)),cx,T+cell.y+header*.81,font*.84,muted,"center",600,w-24)
    }
    const names = new Set([...a.points.keys(),...b.points.keys()])
    const dense = names.size > 110
    for (const name of names) {
      const first = a.points.get(name), last = b.points.get(name)
      const u = first || last, v = last || first
      const shift = Math.sin(Math.PI*t)*(u.g === v.g ? 0 : Math.min(w,h)*.07)*(u.order%2 ? 1 : -1)
      const x = L+mix(u.x,v.x,t), y = T+mix(u.y,v.y,t)+shift
      const value = mix(first?.value || 0,last?.value || 0,t)
      const entrance = periods.length === 1 ? smooth((p-(u.order%11)*.027)*2.35) : 1
      const radius = Math.sqrt(mix((first?.r || 0)**2,(last?.r || 0)**2,t))*entrance
      if (radius < .35) continue
      const color = palette[(t < .5 ? u.g : v.g)%palette.length]
      ctx.globalAlpha = alpha*(dense ? .82 : .35)
      circle(x,y,radius,color)
      if (dense) continue
      const gradient = ctx.createRadialGradient(x-radius*.35,y-radius*.38,0,x,y,radius)
      gradient.addColorStop(0,color)
      gradient.addColorStop(1,"transparent")
      ctx.globalAlpha = alpha*.38
      circle(x,y,radius,gradient)
      ctx.globalAlpha = alpha*.94
      ctx.beginPath()
      ctx.arc(x,y,radius,0,Math.PI*2)
      ctx.lineWidth = Math.min(2,radius*.1)
      ctx.strokeStyle = color
      ctx.stroke()
      if (radius > 22) {
        const font = Math.min(23,radius*.46)
        const both = radius > 34
        text(name,x,both ? y-font*.53 : y,font,ink,"center",600,radius*1.7)
        if (both) text(num(value),x,y+font*.68,font*.85,ink,"center",500,radius*1.56)
      }
    }
    ctx.globalAlpha = alpha
  }
}

export function prepareNetwork(project, periods) {
  return project.templateId === "flow-network" ? sankey(project.data) : clusters(periods)
}
