// Plot area coordinates are shared with the printable SVG editor.
const TAU = 2 * Math.PI;

function value(g, raw) {
  g.check(String(raw ?? '').trim() !== '', '请填写所有数值，缺失值不能按零处理。');
  return g.num(raw);
}

function number(g, v) {
  return v && Math.abs(v) < 0.01 ? String(+v.toPrecision(3)) : g.f(v);
}

function formatter(g, values) {
  const percent = values.some(v => /[%％]\s*$/.test(String(v)));
  if (percent) {
    g.check(values.every(v => /[%％]\s*$/.test(String(v)) || g.num(v) === 0),
      '同一坐标轴不能混用百分比与普通数值，请统一格式。');
  }
  return percent ? n => number(g, +(100 * n).toPrecision(12)) + '%' : n => number(g, n);
}

function matrix(g) {
  const rows = g.rows.map(row => row.slice(1).map(v => value(g, v)));
  const fmt = formatter(g, g.rows.flatMap(r => r.slice(1)));
  return {rows, fmt, names: g.head.slice(1)};
}

// Round outwards to a shared interval, including zero for bar charts.
function scale(g, values, zero = true) {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (zero) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  }
  if (lo === hi) {
    const margin = Math.abs(hi) * 0.15 || 1;
    if (!zero) lo -= margin;
    hi += margin;
  }
  const rough = (hi - lo) / 5;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find(n => n * base >= rough) * base;
  g.check(Number.isFinite(step) && step > 0, '数值范围过大或过小，请更换单位。');
  const a = Math.floor(lo / step), b = Math.ceil(hi / step);
  g.check(b > a && b - a < 15, '数值过于接近，请提高精度或改用相对差值。');
  const ticks = Array.from({length: b - a + 1}, (_, i) => +((a + i) * step).toPrecision(14));
  const t = v => (v / step - a) / (b - a);
  return {ticks, t};
}

function grid(g, values, fmt, left, right, top, bottom, zero) {
  const {ticks, t} = scale(g, values, zero);
  const y = v => bottom - t(v) * (bottom - top);
  for (const v of ticks) {
    g.line(left, y(v), right, y(v), v === 0 ? g.muted : g.grid, v === 0 ? 1.6 : 1);
    g.text(fmt(v), left - 14, y(v), 17, g.muted, 'end', 450, left - 16);
  }
  return y;
}

function periods(g, x, step, y = 478) {
  const n = g.rows.length;
  const skip = Math.max(1, Math.ceil(78 / step));
  g.rows.forEach(([label], i) => {
    if (i && i !== n - 1 && (i % skip || n - 1 - i < skip)) return;
    const width = Math.min(skip * step - 5, 2 * x(i), 2 * (g.w - x(i)));
    g.text(label, x(i), y, 18, g.muted, 'middle', 450, width);
  });
}

// Keep leader lines ordered when series finish close to one another.
function direct(g, labels, x) {
  labels.sort((a, b) => a.y - b.y);
  let edge = 24;
  for (const item of labels) {
    item.pos = Math.max(edge, item.y);
    edge = item.pos + 42;
  }
  edge = 444;
  for (const item of labels.reverse()) {
    item.pos = Math.min(edge, item.pos);
    edge = item.pos - 42;
    const {pos, y, color, name, value} = item;
    g.path('M' + (x + 8) + ' ' + y + ' L' + (x + 30) + ' ' + pos + ' h10', 'none', color, 1.8);
    g.text(name, x + 48, pos, 19, color, 'start', 600, 110);
    g.text(value, 1078, pos, 20, g.ink, 'end', 650, 94);
  }
}

function lines(g, highlight = false) {
  const {rows, fmt, names} = matrix(g);
  const step = 714 / (rows.length - 1);
  const x = i => 100 + step * i;
  const y = grid(g, rows.flat(), fmt, 100, 814, 28, 440, false);
  periods(g, x, step);
  const labels = [];
  for (let j = names.length - 1; j >= 0; j--) {
    const muted = highlight && j !== 0;
    const color = muted ? g.muted : g.c[j];
    const points = rows.map((r, i) => x(i) + ',' + y(r[j]));
    g.path('M' + points.join(' L'), 'none', color, muted ? 2.2 : (highlight ? 5 : 3.6));
    rows.forEach((r, i) => {
      if (i === rows.length - 1 || (!muted && rows.length <= 14)) {
        g.circle(x(i), y(r[j]), i === rows.length - 1 ? 6 : 4.6, color, g.bg, 1.8);
      }
    });
    const last = rows.at(-1)[j];
    labels.push({name: names[j], value: fmt(last), y: y(last), color});
  }
  direct(g, labels, 814);
}

function crossing(g) {
  const {rows, fmt, names} = matrix(g);
  const values = rows.flat();
  const step = 880 / (rows.length - 1);
  const x = i => 100 + step * i;
  const y = grid(g, values, fmt, 100, 980, 66, 422, true);
  periods(g, x, step, 472);
  g.text(names[0], 100, 17, 20, g.ink, 'start', 600, 820);
  function segment(x0, y0, x1, y1, color) {
    const p = 'M' + x0 + ',' + y0 + ' L' + x1 + ',' + y1;
    g.path(p + ' V' + y(0) + ' H' + x0 + ' Z', color + '1a');
    g.path(p, 'none', color, 4.2);
  }
  for (let i = 1; i < values.length; i++) {
    const a = values[i - 1], b = values[i];
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const mid = x(i - 1) + step * (a / (a - b));
      segment(x(i - 1), y(a), mid, y(0), a < 0 ? g.c[1] : g.c[0]);
      segment(mid, y(0), x(i), y(b), b < 0 ? g.c[1] : g.c[0]);
    } else {
      segment(x(i - 1), y(a), x(i), y(b), a < 0 || b < 0 ? g.c[1] : g.c[0]);
    }
  }
  values.forEach((v, i) => {
    const color = v < 0 ? g.c[1] : g.c[0];
    g.circle(x(i), y(v), 5.6, color, g.bg, 2);
    if (values.length < 12 || i === 0 || i === values.length - 1) {
      g.text(fmt(v), x(i), y(v) + (v < 0 ? 22 : -22), 17, g.ink, 'middle', 600, step - 6);
    }
  });
}

function columns(g, stacked = false) {
  const {rows, fmt, names} = matrix(g);
  const totals = rows.map(r => r.reduce((s, v) => s + v, 0));
  if (stacked) g.check(rows.flat().every(v => v >= 0), '堆叠柱图请使用非负数；含负值可选择簇状柱图。');
  const step = 970 / rows.length;
  const x = i => 100 + step * (i + 0.5);
  const width = Math.min(step * 0.74, stacked ? 108 : 88 * names.length);
  const y = grid(g, stacked ? totals : rows.flat(), fmt, 100, 1070, 74, 428, true);
  periods(g, x, step);
  const pitch = Math.min(220, 970 / names.length);
  names.forEach((name, j) => {
    g.rect(100 + pitch * j, 11, 15, 15, g.c[j], 2);
    g.text(name, 124 + pitch * j, 19, 18, g.ink, 'start', 550, pitch - 40);
  });
  rows.forEach((r, i) => {
    const w = stacked ? width : width / names.length;
    let sum = 0;
    r.forEach((v, j) => {
      const left = x(i) - width / 2 + (stacked ? 0 : w * j);
      const base = stacked ? sum : 0;
      const tip = y(base + v);
      const gap = stacked ? 0 : Math.min(w * 0.1, 4);
      g.rect(left + gap / 2, Math.min(tip, y(base)), w - gap, Math.abs(tip - y(base)), g.c[j]);
      sum += v;
      if (!stacked && w >= 44) {
        g.text(fmt(v), left + w / 2, tip + (v < 0 ? 17 : -17), 17, g.ink, 'middle', 550, w - 4);
      }
    });
    if (stacked) g.text(fmt(sum), x(i), y(sum) - 17, 18, g.ink, 'middle', 600, step - 6);
  });
}

function bars(g) {
  const {rows, fmt, names} = matrix(g);
  const {t} = scale(g, rows.flat());
  const x = v => 274 + 704 * t(v);
  const step = 440 / rows.length, height = Math.min(46, step * 0.6);
  g.text(g.head[0], 0, 16, 18, g.muted, 'start', 550, 156);
  g.text(names[0], 176, 16, 18, g.muted, 'start', 550, 860);
  g.line(0, 41, 1080, 41);
  g.line(x(0), 46, x(0), 490, g.muted, 1.3);
  rows.forEach(([v], i) => {
    const y = 48 + (i + 0.5) * step;
    const color = v < 0 ? g.c[1] : g.c[0];
    g.text(g.rows[i][0], 0, y, 19, g.ink, 'start', 500, 154);
    g.rect(Math.min(x(0), x(v)), y - height / 2, Math.abs(x(v) - x(0)), height, color);
    g.text(fmt(v), x(v) + (v < 0 ? -10 : 10), y, 19, g.ink, v < 0 ? 'end' : 'start', 650, 88);
  });
}

function shares(g, input) {
  const total = input.reduce((a, b) => a + b.value, 0);
  g.check(total > 0 && input.every(r => r.value >= 0), '饼图只接受非负值，且总和必须大于零。');
  return input.map(r => ({...r, share: r.value / total}));
}

function sectors(g, data, cx, cy, radius, start = 0) {
  let angle = start;
  const at = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  data.forEach(item => {
    const end = angle + TAU * item.share;
    item.mid = angle + Math.PI * item.share;
    g.arc(cx, cy, 0, radius, angle, end, item.color);
    angle = end;
  });
  if (data.filter(r => r.share > 0).length > 1) {
    for (const item of data) g.line(cx, cy, ...at(radius, item.mid - Math.PI * item.share), g.bg, 2);
  }
  return at;
}

function pie(g) {
  formatter(g, g.rows.map(r => r[1]));
  const data = shares(g, g.rows.map(([name, raw], i) => ({name, value: value(g, raw), color: g.c[i]})));
  g.check(data.every(d => d.value > 0), '直接标注的饼图请移除零值类别。');
  const at = sectors(g, data, 540, 250, 204);
  for (const side of [-1, 1]) {
    const labels = data.filter(d => (Math.sin(d.mid) < 0 ? -1 : 1) === side);
    labels.sort((a, b) => Math.cos(b.mid) - Math.cos(a.mid));
    let edge = 24;
    for (const d of labels) {
      d.y = Math.max(edge, at(226, d.mid)[1]);
      edge = d.y + 60;
    }
    edge = 476;
    for (const d of labels.reverse()) {
      const [x0, y0] = at(208, d.mid);
      const x = 540 + side * 268, y = Math.min(d.y, edge);
      const anchor = side === 1 ? 'start' : 'end';
      edge = y - 60;
      g.path('M' + x0 + ' ' + y0 + ' L' + (x - side * 35) + ' ' + y + ' H' + (x - side * 8), 'none', d.color, 1.6);
      g.text(d.name, x, y - 12, 19, g.ink, anchor, 500, 248);
      g.text(g.pct(d.share), x, y + 13, 22, g.ink, anchor, 700, 248);
    }
  }
}

function splitPie(g) {
  const groups = new Map();
  formatter(g, g.rows.map(r => r[2]));
  for (const [group, name, raw] of g.rows) {
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({name, value: value(g, raw)});
  }
  const expanded = [...groups].filter(([, items]) => items.length > 1);
  g.check(groups.size >= 2 && groups.size <= 4 && expanded.length === 1,
    '请输入 2–4 个大类，仅其中一个大类可重复出现，用于展开明细。');
  const [key, children] = expanded[0];
  g.check(children.length <= 4, '子饼最多展示四项明细。');
  const detail = shares(g, children.map((item, i) => ({...item, color: g.c[i + 4]})));
  const entries = [expanded[0], ...[...groups].filter(([name]) => name !== key)];
  const main = shares(g, entries.map(([name, items], i) => ({
    name, value: items.reduce((s, d) => s + d.value, 0), color: g.c[i],
  })));
  const theta = Math.min(main[0].share, 0.5) * Math.PI;
  const cx = 270, cy = 181;
  const x = cx + 145 * Math.cos(theta), dy = 145 * Math.sin(theta);
  for (const sign of [-1, 1]) g.line(x, cy + sign * dy, 795, cy + sign * 111, g.muted, 1.3, '5 5');
  sectors(g, main, cx, cy, 145, Math.PI * (0.5 - main[0].share));
  sectors(g, detail, 795, cy, 111);
  [main, detail].forEach((items, j) => {
    const center = j ? 795 : cx;
    g.text(j ? key + '内部构成' : '整体构成', center, 12, 20, g.ink, 'middle', 650, 460);
    items.forEach((d, i) => {
      const y = 367 + 35 * i;
      g.rect(center - 180, y - 7, 14, 14, d.color, 2);
      g.text(d.name, center - 150, y, 18, g.ink, 'start', 500, 228);
      g.text(g.pct(d.share), center + 180, y, 18, g.ink, 'end', 650, 96);
    });
  });
}

function smallMultiple(g) {
  const {rows, fmt, names} = matrix(g);
  const {ticks, t} = scale(g, rows.flat(), false);
  const cols = names.length > 4 ? 3 : 2;
  const w = 1080 / cols, h = names.length > cols ? 254 : 500;
  names.forEach((name, j) => {
    const left = (j % cols) * w + 10, top = Math.floor(j / cols) * h;
    const width = w - 110;
    const x = i => left + width * i / (rows.length - 1);
    const y = v => top + h - 51 - (h - 103) * t(v);
    const color = g.c[j];
    g.text(name, left, top + 16, 20, g.ink, 'start', 650, w - 134);
    g.text(fmt(rows.at(-1)[j]), left + w - 28, top + 16, 21, g.ink, 'end', 700, 96);
    ticks.forEach((v, i) => {
      g.line(left, y(v), left + width, y(v), v === 0 ? g.muted : g.grid);
      if (i === 0 || i === ticks.length - 1) g.text(fmt(v), left + width + 9, y(v), 15, g.muted, 'start', 450, 66);
    });
    g.path('M' + rows.map((r, i) => x(i) + ',' + y(r[j])).join(' L'), 'none', color, 3.4);
    g.circle(left + width, y(rows.at(-1)[j]), 5.2, color, g.bg, 1.4);
    g.text(g.rows[0][0], left, top + h - 24, 16, g.muted, 'start', 450, width * 0.48);
    g.text(g.rows.at(-1)[0], left + width, top + h - 24, 16, g.muted, 'end', 450, width * 0.48);
  });
}

function venn(g) {
  const points = [[540, 153, 540, 117], [425, 345, 380, 369], [655, 345, 700, 369]];
  points.forEach(([x, y], i) => g.circle(x, y, 149, g.c[i] + '1b', g.c[i], 2.5));
  points.forEach(([, , x, y], i) => {
    g.text(g.rows[i][0], x, y - 16, 25, g.ink, 'middle', 650, 177);
    g.text(g.rows[i][1], x, y + 18, 17, g.muted, 'middle', 450, 175);
  });
}

function table(g) {
  const n = g.head.length - 1;
  const w = 876 / n, h = 435 / g.rows.length;
  const values = Array.from({length: n}, (_, j) => g.rows.map(r => value(g, r[j + 1])));
  const formats = values.map((_, j) => formatter(g, g.rows.map(r => r[j + 1])));
  const scales = values.map(v => scale(g, v).t);
  g.text(g.head[0], 0, 20, 18, g.muted, 'start', 600, 186);
  g.head.slice(1).forEach((name, j) => {
    g.text(name, 196 + (j + 1) * w, 20, 18, g.muted, 'end', 600, w - 18);
  });
  g.line(0, 49, 1080, 49, g.ink, 1.8);
  g.rows.forEach(([name], i) => {
    const y = 49 + h * (i + 0.5);
    g.line(0, y + h / 2, 1080, y + h / 2);
    g.text(name, 0, y, 19, g.ink, 'start', 500, 186);
    values.forEach((column, j) => {
      const v = column[i], x = 204 + w * j, width = w - 107;
      const a = x + width * scales[j](0), b = x + width * scales[j](v);
      const height = Math.min(h * 0.4, 19);
      g.rect(x, y - height / 2, width, height, g.grid, 1);
      g.rect(Math.min(a, b), y - height / 2, Math.abs(b - a), height, v < 0 ? g.c[1] : g.c[0], 1);
      g.line(a, y - height / 2 - 3, a, y + height / 2 + 3, g.muted);
      g.text(formats[j](v), x + w - 8, y, 18, g.ink, 'end', 550, 95);
    });
  });
}

const quarters = [
  ['季度', '沿海', '内陆', '西南'],
  ['23 Q1', 84, 76, 52], ['Q2', 101, 81, 54], ['Q3', 104, 91, 68], ['Q4', 138, 106, 63],
  ['24 Q1', 120, 112, 81], ['Q2', 127, 119, 86], ['Q3', 142, 144, 104], ['Q4', 151, 165, 116],
];

export const book = [
  {
    id: 'trend', name: '多线折线图', title: '三地季度订单量（千笔）',
    hint: '首列为按时间排列的标签，后接 1–6 列同单位的数值。末端标注各系列的最新值。',
    min: 2, max: 60, cols: 2, maxCols: 7, rows: quarters, draw: g => lines(g),
  },
  {
    id: 'columns', name: '簇状柱图', title: '各渠道的季度获客成本（元 / 人）',
    hint: '首列为类别，后接 1–5 列同单位数值。只有一列数值时显示普通柱形图。',
    cols: 2, maxCols: 6, max: 12,
    rows: [
      ['渠道', '一季度', '二季度', '三季度'],
      ['搜索', 78, 91, 88], ['短视频', 72, 61, 50], ['直播', 50, 44, 56],
      ['线下门店', 97, 110, 114], ['老客推荐', 29, 32, 23],
    ],
    draw: g => columns(g),
  },
  {
    id: 'bars', name: '正负条形图', title: '各片区的月度净流入（人）',
    hint: '类别和带正负号的数值。按表格行序排列，零线两侧分别表示增减。',
    max: 13,
    rows: [
      ['片区', '净流入（人）'], ['科技园', 1640], ['江南', 1210], ['滨湖', 860],
      ['城北', 520], ['大学城', 240], ['西郊', -120], ['旧城', -470], ['港口', -890],
    ],
    draw: bars,
  },
  {
    id: 'stack', name: '堆叠柱图', title: '各类订阅贡献的年度收入（万元）',
    hint: '首列为类别，后接 2–6 列可相加的非负数值。柱顶显示合计，请勿另填总计列。',
    cols: 3, maxCols: 7, max: 12,
    rows: [
      ['年度', '个人', '团队', '企业'],
      ['2019', 53, 22, 8], ['2020', 66, 41, 14], ['2021', 89, 49, 30],
      ['2022', 94, 63, 57], ['2023', 102, 80, 93], ['2024', 117, 94, 134],
    ],
    draw: g => columns(g, true),
  },
  {
    id: 'pie', name: '直标饼图', title: '工作日的主要通勤方式',
    hint: '类别和正数。根据合计计算占比，自动将标签排列到扇区外侧。',
    min: 2, max: 8,
    rows: [['通勤方式', '受访人数'], ['地铁', 732], ['自驾', 428], ['公交', 366], ['骑行', 254], ['步行', 154], ['其他', 66]],
    draw: pie,
  },
  {
    id: 'splitPie', name: '子母饼图', title: '家庭消费支出与餐饮明细',
    hint: '大类、明细、金额。仅一个大类拆成 2–4 行，其他大类各一行。子饼显示该类内部占比。',
    min: 3, max: 7,
    rows: [
      ['大类', '明细', '支出'], ['餐饮', '生鲜采购', 1560], ['餐饮', '堂食', 810], ['餐饮', '外卖', 430],
      ['居住', '居住', 3900], ['出行', '出行', 950], ['其他', '其他', 1150],
    ],
    draw: splitPie,
  },
  {
    id: 'smallMultiple', name: '分面折线图', title: '各品类月度销售额（万元）',
    hint: '首列为按时间排列的标签，后接 2–6 列同单位数值。各面板共用刻度。',
    min: 2, max: 60, cols: 3, maxCols: 7,
    rows: [
      ['月份', '户外', '运动', '数码', '家居'],
      ['1 月', 18, 43, 66, 27], ['2 月', 23, 36, 59, 23], ['3 月', 35, 49, 61, 34],
      ['4 月', 42, 48, 65, 38], ['5 月', 48, 52, 56, 32], ['6 月', 62, 64, 72, 39],
      ['7 月', 53, 51, 53, 34], ['8 月', 46, 48, 59, 36], ['9 月', 41, 56, 60, 46],
      ['10 月', 44, 62, 68, 51], ['11 月', 35, 76, 83, 66], ['12 月', 22, 69, 74, 59],
    ],
    draw: smallMultiple,
  },
  {
    id: 'venn', name: '三圆关系图', title: '新产品立项要回答的三个问题',
    hint: '每行一个概念和一句简短说明，共三行。相交表示概念的共同部分，面积不代表数量。',
    min: 3, max: 3,
    rows: [['概念', '说明'], ['需求', '用户愿意使用吗'], ['技术', '团队能做出来吗'], ['商业', '收入能否覆盖成本']],
    draw: venn,
  },
  {
    id: 'table', name: '条形数据表', title: '门店客流、成交与复购表现',
    hint: '首列为名称，后接 1–4 项指标。各列独立缩放，同一列内比较条长。',
    cols: 2, maxCols: 5, max: 12,
    rows: [
      ['门店', '客流（人）', '成交额（万元）', '复购率', '客流同比'],
      ['滨江店', 10730, 98, '37%', '14.2%'], ['城中店', 9640, 118, '48%', '9.5%'],
      ['大学城店', 8250, 82, '45%', '8.4%'], ['市府店', 7410, 74, '38%', '-4.7%'],
      ['中央公园店', 6200, 65, '27%', '-2.2%'], ['西站店', 5870, 31, '23%', '4.8%'],
      ['江北店', 4720, 44, '41%', '7.4%'],
    ],
    draw: table,
  },
  {
    id: 'highlight', name: '重点对比折线图', title: '内陆订单的增长轨迹（千笔）',
    hint: '按时间排列；首个数值列为高亮主线，之后 1–5 列为同单位的对照组。',
    min: 2, max: 60, cols: 3, maxCols: 7,
    rows: quarters.map(([q, a, b, c]) => [q, b, a, c]),
    draw: g => lines(g, true),
  },
  {
    id: 'connected', name: '正负分段折线图', title: '月度经营现金净流量（万元）',
    hint: '按顺序填写时间和数值。跨越零线时分段变色，负值显示在零线下方。',
    min: 2, max: 48,
    rows: [
      ['月份', '现金净流量'], ['1 月', -72], ['2 月', -48], ['3 月', -54],
      ['4 月', -15], ['5 月', 16], ['6 月', 42], ['7 月', -12], ['8 月', 23],
      ['9 月', 57], ['10 月', 71],
    ],
    draw: crossing,
  },
];
