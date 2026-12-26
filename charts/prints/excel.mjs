// Specialty charts. All coordinates are in the shared print artboard's plot area.
function data(g, labels = 1) {
  return g.rows.map((row, i) => row.map((v, j) => {
    if (j >= labels) return g.num(v)
    const name = String(v ?? '').trim()
    g.check(name, '第 ' + (i + 2) + ' 行缺少' + g.head[j])
    return name
  }))
}

function total(g, values) {
  const sum = values.reduce((a, b) => a + b, 0)
  g.check(Number.isFinite(sum), '合计过大，请先换算单位')
  return sum
}

function scale(g, values, top, bottom) {
  const lo = Math.min(0, ...values)
  const hi = Math.max(0, ...values)
  const raw = (hi - lo || 1) / 5
  const base = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find(n => n * base >= raw) * base
  const first = Math.floor(lo / step)
  const last = hi === lo ? 5 : Math.ceil(hi / step)
  g.check(step > 0 && Number.isFinite(last * step - first * step), '数值范围过大，请先换算单位')
  const pos = v => bottom - (bottom - top) * (v / step - first) / (last - first)
  return { pos, ticks: Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step) }
}

function yGrid(g, axis, left, right) {
  for (const v of axis.ticks) {
    const y = axis.pos(v)
    g.line(left, y, right, y, v ? g.grid : g.muted, v ? 1 : 1.4)
    g.text(g.f(v), left - 12, y, 16, g.muted, 'end', 400, left - 14)
  }
}

function key(g, x, name, color, width = 240) {
  g.circle(x + 6, 16, 6, color)
  g.text(name, x + 22, 16, 18, g.ink, 'start', 500, width - 22)
}

function paired(g, pyramid = false) {
  const rows = data(g)
  const max = Math.max(...rows.flatMap(([, a, b]) => [a, b]))
  g.check(rows.every(([, a, b]) => a >= 0 && b >= 0), '两侧数值都应为非负数，不需要给左列加负号')
  const dy = 445 / rows.length
  const h = Math.min(pyramid ? 64 : 42, dy * (pyramid ? .94 : .64))
  const size = Math.min(20, dy * .63)
  const colors = [g.c[0], g.c[1]]
  for (let i = 0; i < 2; i++) {
    const start = i ? 632 : 448
    key(g, i ? start : start - 260, g.head[i + 1], colors[i], 260)
    g.line(start, 43, start, 492, g.grid, 1.5)
  }
  rows.forEach(([label, a, b], i) => {
    const y = 44 + dy * (i + .5)
    g.text(label, 540, y, size, g.ink, 'middle', 500, 164)
    ;[a, b].forEach((v, j) => {
      const w = v / (max || 1) * 346
      const edge = j ? 632 + w : 448 - w
      g.rect(j ? 632 : edge, y - h / 2, w, h, colors[j])
      g.text(g.f(v), edge + (j ? 10 : -10), y, size, g.ink, j ? 'start' : 'end', 500, 90)
    })
  })
}

function waterfall(g) {
  const rows = data(g)
  const bars = []
  let balance = 0
  rows.forEach(([name, v], i) => {
    const end = total(g, [balance, v])
    bars.push({ name, v, start: balance, end, delta: i > 0 })
    balance = end
  })
  bars.push({ name: '期末合计', v: balance, start: 0, end: balance, delta: false })
  const axis = scale(g, bars.map(b => b.end), 66, 423)
  const dx = 984 / bars.length
  const w = Math.min(100, dx * .7)
  key(g, 98, '起点与合计', g.c[0])
  key(g, 295, '增加', g.c[2])
  key(g, 437, '减少', g.c[1])
  yGrid(g, axis, 90, 1078)
  bars.forEach(({ name, v, start, end, delta }, i) => {
    const x = 90 + dx * (i + .5)
    const y = axis.pos(end)
    const base = axis.pos(start)
    const color = delta ? g.c[v < 0 ? 1 : 2] : g.c[0]
    if (i < bars.length - 1) g.line(x + w / 2, y, x + dx - w / 2, y, g.muted, 1.4, '4 3')
    if (v) g.rect(x - w / 2, Math.min(y, base), w, Math.abs(y - base), color)
    else g.line(x - w / 2, y, x + w / 2, y, color, 2)
    g.text((delta && v > 0 ? '+' : '') + g.f(v), x, y + (v < 0 ? 18 : -17), 18, g.ink, 'middle', 600, dx - 4)
    g.text(name, x, 483, 18, g.ink, 'middle', 500, dx - 6)
  })
}

function funnel(g) {
  const rows = data(g)
  const first = rows[0][1]
  g.check(first > 0 && rows.every(([, v], i) => v >= 0 && (!i || v <= rows[i - 1][1])),
    '漏斗首项必须大于 0，各环节数量应非负且不超过上一步')
  const dy = 446 / rows.length
  const size = Math.min(20, dy * .55)
  const xs = [2, 755, 910, 1074]
  ;[...g.head, '上步转化率', '总体转化率'].forEach((label, i) => {
    g.text(label, xs[i], 24, 17, g.muted, i ? 'end' : 'start', 500, 142)
  })
  rows.forEach(([name, v], i) => {
    const prev = i ? rows[i - 1][1] : 0
    const top = 43 + i * dy
    const w = 445 * (v / first)
    const y = top + dy / 2
    g.line(2, top, 1074, top, g.grid)
    if (w) g.rect(394 - w / 2, top + 3, w, dy - 6, i === rows.length - 1 ? g.c[1] : g.c[0])
    ;[name, g.f(v), prev ? g.pct(v / prev) : '—', g.pct(v / first)].forEach((label, j) => {
      g.text(label, xs[j], y, size, j === 3 ? g.c[0] : g.ink, j ? 'end' : 'start', j === 3 ? 600 : 500, j ? 128 : 156)
    })
  })
}

function profile(g) {
  const rows = data(g, 2)
  g.check(rows.every(([, , v]) => v >= 1 && v <= 7), '评价分请使用 1 至 7 之间的数值，4 为中立')
  const x = score => 170 + (score - 1) * 740 / 6
  const step = 444 / rows.length
  const y = i => 45 + (i + .5) * step
  for (let i = 1; i <= 7; i++) {
    g.line(x(i), 40, x(i), 490, i === 4 ? g.muted : g.grid, i === 4 ? 1.5 : 1)
    g.text(i === 4 ? '4 · 中立' : String(i), x(i), 24, 17, g.muted, 'middle')
  }
  rows.forEach(([left, right], i) => {
    g.text(left, 132, y(i), 20, g.ink, 'end', 500, 130)
    g.text(right, 948, y(i), 20, g.ink, 'start', 500, 130)
    g.line(x(1), y(i), x(7), y(i))
  })
  g.path(rows.map(([, , v], i) => (i ? 'L' : 'M') + x(v) + ',' + y(i)).join(' '), 'none', g.c[0], 3)
  rows.forEach(([, , v], i) => {
    const px = x(v)
    const py = y(i)
    g.circle(px, py, 8, g.c[0], g.bg, 2)
    const cx = px + (v >= 4 ? 47 : -47)
    g.rect(cx - 31, py - 13, 62, 26, g.bg)
    g.text(g.f(v), cx, py, 17, g.ink, 'middle', 600, 58)
  })
}

// Bars and line use independent scales. Only the left scale draws gridlines.
function combo(g, pareto = false) {
  const rows = data(g)
  if (pareto) {
    const sum = total(g, rows.map(r => r[1]))
    g.check(sum > 0 && rows.every(r => r[1] >= 0), '各项须非负，合计须大于 0')
    let acc = 0
    rows.sort((a, b) => b[1] - a[1]).forEach((row, i) => {
      acc += row[1]
      row.push(i === rows.length - 1 ? 1 : Math.min(1, acc / sum))
    })
  }
  const left = scale(g, rows.map(r => r[1]), 83, 423)
  const right = scale(g, pareto ? [1] : rows.map(r => r[2]), 83, 423)
  const fmt = v => pareto ? g.pct(v) : g.f(v)
  const bar = g.c[0], line = g.c[1]
  key(g, 93, g.head[1] + ' · 左轴', bar, 390)
  g.line(543, 16, 581, 16, line, 3)
  g.circle(562, 16, 6, line)
  g.text((pareto ? '累计占比' : g.head[2]) + ' · 右轴', 595, 16, 18, g.ink, 'start', 500, 390)
  yGrid(g, left, 90, 990)
  right.ticks.forEach(v => g.text(fmt(v), 1002, right.pos(v), 16, line, 'start', 500, 76))
  const dx = 900 / rows.length
  const x = i => 90 + (i + .5) * dx
  const w = Math.min(97, dx * .7)
  const zero = left.pos(0)
  rows.forEach(([name, v], i) => {
    const y = left.pos(v)
    if (v) g.rect(x(i) - w / 2, Math.min(zero, y), w, Math.abs(zero - y), bar)
    g.text(name, x(i), 482, 17, g.ink, 'middle', 500, dx - 5)
  })
  const d = rows.map(([, , v], i) => (i ? 'L' : 'M') + x(i) + ',' + right.pos(v)).join(' ')
  g.path(d, 'none', g.bg, 6)
  g.path(d, 'none', line, 3)
  rows.forEach(([, v, p], i) => {
    const cy = right.pos(p)
    g.circle(x(i), cy, 6.5, line, g.bg, 2)
    const y = left.pos(v)
    const outside = y + (v < 0 ? 17 : -17)
    const barY = Math.abs(cy - outside) < 19 ? cy + (v < 0 ? -24 : 24) : outside
    const markerY = cy + (Math.abs(cy - 23 - barY) < 23 ? 23 : -23)
    function label(text, at, color) {
      const bw = Math.min(dx - 3, 88, Math.max(34, String(text).length * 10 + 10))
      g.rect(x(i) - bw / 2, at - 11, bw, 22, g.bg, 3)
      g.text(text, x(i), at, 16, color, 'middle', 600, bw - 3)
    }
    label(g.f(v), barY, g.ink)
    label(fmt(p), markerY, line)
  })
}

function quadrants(g, sized) {
  const rows = data(g)
  if (sized) g.check(rows.every(r => r[3] > 0), '气泡面积代表改进难度，难度必须大于 0')
  const maxSize = sized ? Math.max(...rows.map(r => r[3])) : 1
  const l = 90, r = 1068, t = 54, b = 437
  function encode(j, start, end) {
    const values = rows.map(row => row[j])
    const mean = total(g, values) / values.length
    const lo = Math.min(...values), hi = Math.max(...values)
    const span = hi - lo || Math.abs(lo) || 1
    g.check(Number.isFinite(span), '数值范围过大，请先换算单位')
    const center = lo + (hi - lo) / 2
    const pos = value => (start + end) / 2 + (value - center) / span * (end - start)
    return { mean, lo, hi, pos, split: pos(mean) }
  }
  const x = encode(1, l + 56, r - 56)
  const y = encode(2, b - 50, t + 50)
  g.text('↑ ' + g.head[2], l, 20, 18, g.ink, 'start', 600, 225)
  g.text(g.head[1] + ' →', r, 488, 18, g.ink, 'end', 600, 255)
  g.text('横轴均值  ' + g.f(x.mean) + '   /   纵轴均值  ' + g.f(y.mean), 340, 20, 17, g.muted, 'start', 400, 419)
  if (sized) g.text('圆面积 = ' + g.head[3], r, 20, 17, g.muted, 'end', 400, 283)
  g.line(l, b, r, b, g.muted)
  g.line(l, t, l, b, g.muted)
  g.line(x.split, t, x.split, b, g.muted, 1.4, '5 6')
  g.line(l, y.split, r, y.split, g.muted, 1.4, '5 6')
  for (const v of new Set([x.lo, x.hi])) {
    g.text(g.f(v), x.pos(v), b + 23, 17, g.muted, 'middle', 500, 110)
  }
  for (const v of new Set([y.lo, y.hi])) {
    g.text(g.f(v), l - 12, y.pos(v), 17, g.muted, 'end', 500, l - 15)
  }
  const dots = rows.map(([name, a, z, size = 1]) => ({
    name, x: x.pos(a), y: y.pos(z),
    radius: sized ? 40 * Math.sqrt(size / maxSize) : 8,
    color: g.c[(a < x.mean ? 1 : 0) + (z < y.mean ? 2 : 0)]
  })).sort((a, b) => b.radius - a.radius)

  // Never jitter data coordinates. Instead, look for open label boxes near each point.
  const boxes = []
  for (const { x: px, y: py, radius, color, name } of dots) {
    const w = Math.min(140, 12 + Array.from(name).reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? 12 : 18), 0))
    const h = 26
    const free = (cx, cy) => {
      if (cx - w / 2 < l || cx + w / 2 > r || cy < t + h / 2 || cy > b - h / 2) return false
      if (boxes.some(q => Math.abs(cx - q.cx) < (w + q.w) / 2 && Math.abs(cy - q.cy) < h)) return false
      return !dots.some(d => Math.hypot(Math.max(0, Math.abs(cx - d.x) - w / 2),
        Math.max(0, Math.abs(cy - d.y) - h / 2)) < d.radius + 2)
    }
    let best
    outer: for (let level = 0; level < 16; level++) {
      for (const sign of [1, -1]) {
        for (const side of [1, -1, 0]) {
          const cx = px + side * (radius + w / 2 + 7)
          const cy = py + sign * (level * h + (side ? 0 : radius + 18))
          if (free(cx, cy)) {
            best = { cx, cy, w, name }
            break outer
          }
        }
      }
    }
    if (!best) {
      let min = Infinity
      for (let cy = t + 14; cy <= b - 13; cy += h) {
        for (let cx = l + w / 2; cx <= r - w / 2; cx += w) {
          const dist = Math.hypot(cx - px, cy - py)
          if (dist < min && free(cx, cy)) {
            min = dist
            best = { cx, cy, w, name }
          }
        }
      }
    }
    g.check(best, '标签太密，请减少项目或缩短名称')
    boxes.push(best)
    if (Math.hypot(best.cx - px, best.cy - py) > radius + w / 2 + 8) g.line(px, py, best.cx, best.cy, color)
  }
  for (const dot of dots) g.circle(dot.x, dot.y, dot.radius, dot.color, g.bg, 1.6)
  for (const { name, cx, cy, w } of boxes) {
    g.rect(cx - w / 2, cy - 12, w, 24, g.bg, 3)
    g.text(name, cx, cy, 17, g.ink, 'middle', 500, w - 5)
  }
}

function shade(hex, t) {
  const rgb = hex.slice(1).match(/../g).map(ch => parseInt(ch, 16))
  const channels = rgb.map(v => Math.round(v + t * (255 - v)))
  const light = channels.map(v => v <= 10 ? v / 3294.6 : ((v / 255 + .055) / 1.055) ** 2.4)
  return {
    fill: 'rgb(' + channels.join(',') + ')',
    text: light[0] * .2126 + light[1] * .7152 + light[2] * .0722 > .2 ? '#102228' : '#ffffff'
  }
}

// Split near half the mass on the current longest side, first for groups then leaves.
function partition(nodes, box, draw) {
  if (nodes.length === 1) return draw(nodes[0], box)
  const [x, y, w, h] = box
  const sum = nodes.reduce((s, d) => s + d.v, 0)
  let before = nodes[0].v, i = 1
  while (i < nodes.length - 1 && before + nodes[i].v / 2 <= sum / 2) before += nodes[i++].v
  const f = before / sum
  partition(nodes.slice(0, i), w >= h ? [x, y, w * f, h] : [x, y, w, h * f], draw)
  partition(nodes.slice(i), w >= h ? [x + w * f, y, w * (1 - f), h] : [x, y + h * f, w, h * (1 - f)], draw)
}

function hierarchy(g, radial = false) {
  const rows = data(g, 2)
  const map = new Map()
  for (const [group, name, v] of rows) {
    g.check(v > 0, '层级图每项数值须大于 0')
    if (!map.has(group)) map.set(group, { name: group, leaves: [], v: 0 })
    const parent = map.get(group)
    g.check(!parent.leaves.some(d => d.name === name), '请先合并重复项：' + group + ' / ' + name)
    parent.leaves.push({ name, v })
    parent.v += v
  }
  const groups = [...map.values()]
  g.check(groups.length <= g.c.length, '一级分类最多支持 ' + g.c.length + ' 组')
  const sum = total(g, groups.map(d => d.v))
  const left = radial ? 562 : 638
  const cols = [left + 25, left + 135, 970, 1078]
  ;[...g.head, '占比'].forEach((name, i) => {
    g.text(name, cols[i], 17, 17, g.muted, i < 2 ? 'start' : 'end', 500, 102)
  })
  const dy = Math.min(66, 455 / rows.length)
  let row = 0
  groups.forEach(({ name, leaves }, i) => {
    const y = 40 + dy * row
    g.line(left, y, 1078, y)
    g.text(name, cols[0], y + dy / 2, 17, g.ink, 'start', 600, 99)
    leaves.forEach((d, j) => {
      const cy = 40 + dy * (row++ + .5)
      Object.assign(d, shade(g.c[i], .08 + .50 * (j + .5) / leaves.length))
      g.rect(left, cy - 8, 15, 16, d.fill)
      g.text(d.name, cols[1], cy, 17, g.ink, 'start', 500, 855 - cols[1])
      g.text(g.f(d.v), cols[2], cy, 17, g.ink, 'end', 600, 105)
      g.text(g.pct(d.v / sum), cols[3], cy, 17, g.muted, 'end', 400, 96)
    })
  })
  if (!radial) {
    partition(groups, [0, 0, 598, 500], (group, box) => {
      partition(group.leaves, box, ({ name, v, fill, text }, [x, y, w, h]) => {
        const gap = Math.min(2, w * .05, h * .05)
        g.rect(x + gap, y + gap, w - gap * 2, h - gap * 2, fill)
        if (w < 46 || h < 31) return
        const cx = x + w / 2, cy = y + h / 2
        g.text(name, cx, cy - (h >= 62 ? 14 : 0), 21, text, 'middle', 600, w - 10)
        if (h >= 62) g.text(g.f(v), cx, cy + 14, 18, text, 'middle', 500, w - 10)
      })
    })
    return
  }

  const cx = 256, cy = 250, turn = 2 * Math.PI
  let start = 0
  const sector = (item, r1, r2, a, b, size) => {
    const radius = (r1 + r2) / 2
    const gap = Math.min(1.5 / radius, (b - a) * .04)
    g.arc(cx, cy, r1, r2, a + gap, b - gap, item.fill)
    const space = Math.min((r2 - r1) / 2, radius * Math.sin(Math.min(Math.PI / 2, (b - a) / 2 - gap))) - 4
    if (space < 20) return
    const mid = (a + b) / 2
    g.text(item.name, cx + radius * Math.sin(mid), cy - radius * Math.cos(mid),
      size, item.text, 'middle', 600, Math.sqrt(space * space - 144) * 2)
  }
  groups.forEach((group, i) => {
    sector({ ...group, ...shade(g.c[i], 0) }, 71, 157, start, start + group.v / sum * turn, 19)
    for (const item of group.leaves) {
      const end = start + item.v / sum * turn
      sector(item, 160, 248, start, end, 17)
      start = end
    }
  })
  g.text('合计', cx, cy - 17, 17, g.muted, 'middle')
  g.text(g.f(sum), cx, cy + 13, 23, g.ink, 'middle', 600, 120)
}

const quarterly = [
  ['季度', '月份', '销量'],
  ['一季度', '1月', 75], ['一季度', '2月', 64], ['一季度', '3月', 86],
  ['二季度', '4月', 87], ['二季度', '5月', 103], ['二季度', '6月', 125],
  ['三季度', '7月', 131], ['三季度', '8月', 115], ['三季度', '9月', 99],
  ['四季度', '10月', 141], ['四季度', '11月', 162], ['四季度', '12月', 175]
]
const service = [
  ['指标', '满意度', '重要性', '改进难度'],
  ['配送时效', 68, 94, 9], ['售后响应', 71, 83, 4], ['支付体验', 93, 90, 6],
  ['商品质量', 84, 96, 8], ['门店指引', 63, 67, 2], ['包装设计', 88, 62, 3],
  ['会员权益', 76, 73, 5], ['商品选择', 82, 79, 3]
]

export const excel = [
  {
    id: 'mirror', name: '双向条形图', title: '两家门店的服务评分对比',
    hint: '指标、对象甲、对象乙。两列非负数共用标尺。', min: 2,
    rows: [['服务项目', '静安店', '滨江店'], ['到店便利', 94, 78], ['环境', 79, 92],
      ['产品选择', 88, 81], ['价格', 73, 85], ['员工服务', 90, 89], ['结账速度', 82, 96]],
    draw: g => paired(g)
  },
  {
    id: 'waterfall', name: '瀑布图', title: '新增订单抵消成本上升，季度利润增至 146 万元',
    hint: '项目、金额。首行为期初，其后填带正负号的变动，期末自动求和。', min: 2, max: 11,
    rows: [['利润项目', '万元'], ['期初利润', 120], ['新增订单', 48], ['提价', 22],
      ['原料涨价', -27], ['运费', -12], ['税费', -5]],
    draw: waterfall
  },
  {
    id: 'funnel', name: '漏斗图', title: '每 100 位访客中，有 9 位完成付款',
    hint: '环节、数量。按流程顺序填入递减或持平的数量，自动计算两种转化率。', min: 2, max: 12,
    rows: [['购买环节', '人数'], ['进入店铺', 12000], ['查看详情', 8900], ['加入购物车', 4200],
      ['提交订单', 2010], ['完成付款', 1080]],
    draw: funnel
  },
  {
    id: 'profile', name: '竖形折线图', title: '品牌印象更偏向创新、年轻与简洁',
    hint: '左端词、右端词、评价分。1 偏左，4 中立，7 偏右，可填小数。', min: 2, max: 12,
    rows: [['左端特征', '右端特征', '平均评分'], ['传统', '创新', 6.2], ['成熟', '年轻', 5.7],
      ['简洁', '繁复', 1.9], ['家庭', '个人', 4.9], ['低调', '张扬', 3.2], ['经典', '前卫', 5.1]],
    draw: profile
  },
  {
    id: 'dual', name: '双坐标柱线图', title: '销量回升，全年收入首次超过 5 亿元',
    hint: '时期、柱值（左轴）、线值（右轴）。把各自单位写在表头。', min: 2, max: 12,
    rows: [['年份', '销量（万件）', '收入（亿元）'], ['2019', 63, 2.2], ['2020', 82, 2.8],
      ['2021', 91, 3.2], ['2022', 86, 3.6], ['2023', 78, 3.5], ['2024', 95, 4.4], ['2025', 108, 5.3]],
    draw: g => combo(g)
  },
  {
    id: 'priority', name: '改进难度气泡图', title: '配送与售后均需改进，售后响应更容易入手',
    hint: '指标、满意度、重要性、改进难度。按均值分区，圆面积与正数难度成正比。', min: 2, rows: service,
    draw: g => quadrants(g, true)
  },
  {
    id: 'pareto', name: '帕累托图', title: '前三项原因占退货总量的 80%',
    hint: '原因、非负数量。自动按数量降序排列并计算累计占比。', min: 2, max: 12,
    rows: [['退货原因', '件数'], ['颜色不符', 23], ['尺寸不合', 84], ['质量问题', 53],
      ['物流破损', 17], ['发错货', 12], ['其他', 11]],
    draw: g => combo(g, true)
  },
  {
    id: 'pyramid', name: '人口金字塔', title: '30 至 39 岁是人数最多的年龄段',
    hint: '年龄段、左侧人数、右侧人数。年长在前，人数均填非负数。', min: 2, max: 20,
    rows: [['年龄段', '男性（人）', '女性（人）'], ['80 岁以上', 98, 151], ['70–79 岁', 270, 324],
      ['60–69 岁', 431, 477], ['50–59 岁', 562, 533], ['40–49 岁', 615, 645], ['30–39 岁', 824, 799],
      ['20–29 岁', 718, 672], ['10–19 岁', 583, 532], ['0–9 岁', 430, 411]],
    draw: g => paired(g, true)
  },
  {
    id: 'matrix', name: '四象限矩阵', title: '哪些服务最重要，满意度却低于平均水平？',
    hint: '指标、满意度、重要性。横纵轴分别以各列均值划分象限。', min: 2,
    rows: service.map(row => row.slice(0, 3)), draw: g => quadrants(g, false)
  },
  {
    id: 'treemap', name: '矩形树图', title: '四季度销量最高，12 月贡献最大',
    hint: '一级分类、子项、正数值。最多 8 组，色系表示分组，面积表示数值。',
    rows: quarterly, draw: g => hierarchy(g)
  },
  {
    id: 'sunburst', name: '旭日图', title: '从季度到月份，拆解全年销量',
    hint: '一级分类、子项、正数值。最多 8 组，内圈为分类，外圈为子项。',
    rows: quarterly.map(row => row.slice()), draw: g => hierarchy(g, true)
  }
]
