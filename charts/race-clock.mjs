// A seekable clock shared by canvas previews and both cloud encoders.
// Ranks follow value crossings, not progress between two sorted arrays.
const clamp = x => Math.max(0, Math.min(1, x))
const smooth = x => x * x * (3 - 2 * x)
const interpolate = (a, b, t) => t === 1 ? b : a + (b - a) * t
const before = (delta, a, b) => delta > 0 || (delta === 0 && a.id < b.id)

// A clipped window must still reach its midpoint at the value crossing.
// For exact endpoint ties the first-seen entity owns that keyframe.
function swap(t, cross, radius) {
  if (cross <= 0) return smooth(clamp(t / radius))
  if (cross >= 1) return smooth(clamp((t - 1 + radius) / radius))
  const half = Math.min(radius, t <= cross ? cross : 1 - cross)
  return smooth(clamp(.5 + (t - cross) / (2 * half)))
}

export function raceClock({data, options = {}, duration = 16}) {
  const grouped = new Map(), ids = new Map()
  for (const row of data) {
    const time = String(row.time ?? '')
    if (!grouped.has(time)) grouped.set(time, [])
    grouped.get(time).push(row)
    if (!ids.has(row.entity)) ids.set(row.entity, ids.size)
  }
  const times = [...grouped.keys()], frames = [...grouped.values()], entities = [...ids.keys()]
  const n = Math.min(options.topN || 10, frames.reduce((max, rows) => Math.max(max, rows.length), 0))
  const maps = frames.map(rows => new Map(rows.map(({entity, value}) => [entity, value])))
  const leaders = frames.map(rows => rows.reduce((best, row) =>
    row.value > best.value || (row.value === best.value && ids.get(row.entity) < ids.get(best.entity))
      ? row : best).entity)
  const last = Math.max(0, times.length - 1)
  // Half a swap takes about 0.19 s; never stretch it over a whole data interval.
  const radius = Math.min(.23, .19 * Math.max(1, last) / (.84 * duration))

  function at(p) {
    const intro = smooth(clamp(p / .06)), outro = smooth(clamp((p - .90) / .10))
    const position = clamp((p - .06) / .84) * last
    // Preserve exact keyframes even after converting time to and from fractions.
    const cursor = Math.abs(position - Math.round(position)) < 1e-9 ? Math.round(position) : position
    const index = Math.floor(cursor), next = Math.min(last, index + 1), fraction = cursor - index
    // A restrained ease keeps the numbers moving through each observation.
    const t = interpolate(fraction, smooth(fraction), .12)
    const progress = last ? (index + t) / last : 0
    const stamp = times[Math.round(cursor)] ?? ''
    const previous = t === 0 ? index - 1 : index
    const previousLeader = leaders[previous] ?? null
    const rows = []
    let leader = null
    if (!n) return {rows, stamp, index, next, t, progress, intro, outro, leader, previousLeader}

    const a = maps[index], b = maps[next]
    const membership = smooth(clamp(.5 + (t - .5) / (2 * radius)))
    const moving = []
    for (const entity of new Set([...a.keys(), ...b.keys()])) {
      const start = a.get(entity), end = b.get(entity)
      // Missing observations are not zeros. Fade the known value in/out and
      // close the gap within the same narrow window as a normal overtake.
      const presence = start == null ? membership : end == null ? 1 - membership : 1
      if (!presence) continue
      const from = start ?? end, to = end ?? start
      moving.push({entity, id: ids.get(entity), from, to, value: interpolate(from, to, t), presence})
    }
    // Retain contenders immediately outside the cut and mid-interval leaders
    // even when they appear in neither endpoint's top N. Bound the amount of
    // pairwise work on large tables by the number of visible lanes.
    const compare = (a, b) => b.value - a.value || a.id - b.id
    moving.sort(compare)
    leader = moving.find(r => r.presence >= .5)?.entity ?? null
    if (options.ordered) moving.sort((a, b) => a.id - b.id)
    const candidates = new Set(moving.slice(0, n))
    const orderAt = u => [...moving].sort((a, b) =>
      interpolate(b.from, b.to, u) - interpolate(a.from, a.to, u) || a.id - b.id)
    if (!options.ordered && moving.length > n) {
      for (const order of [moving, orderAt(clamp(t - radius)), orderAt(clamp(t + radius))]) {
        for (const row of order.slice(0, n)) candidates.add(row)
        // A changing roster can have two full teams in the same lane.
        for (const enter of [true, false]) {
          const present = enter ? b : a
          for (const row of order.filter(r => present.has(r.entity)).slice(0, n)) candidates.add(row)
        }
      }
    }

    const ranked = []
    let congestion = 0
    for (const row of candidates) {
      let rank = 0
      for (const other of moving) {
        if (other === row) continue
        if (options.ordered) {
          if (other.id < row.id) rank += other.presence
        } else {
          const d0 = other.from - row.from, d1 = other.to - row.to
          const first = before(d0, other, row), final = before(d1, other, row)
          if (first === final) {
            if (first) rank += other.presence
          } else {
            const cross = d0 / (d0 - d1)
            const shift = swap(t, cross, radius)
            rank += other.presence * (first ? 1 - shift : shift)
          }
        }
        if (rank >= n) break
      }
      const lane = ranked.length
      // For three or more simultaneous crossings, a purely pairwise rank
      // would collapse the whole board into one lane (possibly below top-N).
      // Blend toward actual lanes under congestion; keep pair swaps intact.
      if (lane < n) congestion = Math.max(congestion, rank - lane)
      ranked.push({row, rank, lane})
    }
    const spread = smooth(clamp((congestion - .5) / .5))
    for (const item of ranked) {
      const {row, lane} = item
      const rank = interpolate(item.rank, lane, spread)
      const opacity = Math.min(row.presence, smooth(clamp(n - rank)))
      if (opacity > 0) rows.push({entity: row.entity, value: row.value, rank, opacity,
        prev: maps[previous]?.get(row.entity) ?? null})
    }
    rows.sort((a, b) => a.rank - b.rank || b.value - a.value || ids.get(a.entity) - ids.get(b.entity))
    return {rows, stamp, index, next, t, progress, intro, outro, leader, previousLeader}
  }
  return {times, n, entities, frames, at}
}
