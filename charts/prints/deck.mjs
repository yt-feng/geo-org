// Editable SVG templates, in slide order. All strings flow through the shared text renderer.
const PI = Math.PI;
const turn = 2 * PI;
const center = (g, label, x, y, size, color, width, weight = 500) =>
  g.text(label, x, y, size, color, 'middle', weight, width);
const end = (g, label, x, y, width, color = g.ink, size = 19) =>
  g.text(label, x, y, size, color, 'end', 550, width);
const point = (x, y, r, a) => [x + r * Math.sin(a), y - r * Math.cos(a)];
const path = points => 'M' + points.map(p => p.join(',')).join(' L');
function ratio(g, input) {
  const n = g.num(input);
  g.check(n >= 0 && n <= 1, '比例请填 0 至 1 的小数或 0% 至 100% 的百分数。');
  return n;
}
function nonnegative(g, input) {
  const n = g.num(input);
  g.check(n >= 0, '此图的数值不能为负。');
  return n;
}
function values(g) {
  return g.rows.map(row => row.slice(1).map(v => nonnegative(g, v)));
}
function legend(g, labels, colors = g.c) {
  const step = 1050 / labels.length;
  labels.forEach((label, i) => {
    g.circle(24 + i * step, 17, 7, colors[i]);
    g.text(label, 41 + i * step, 17, 18, g.ink, 'start', 550, step - 38);
  });
}
function dial(g, cx, cy, radius, step) {
  for (let i = 0; i <= step; i++) {
    const a = PI * (i / step - 0.5);
    g.line(...point(cx, cy, radius + 5, a), ...point(cx, cy, radius + 14, a), g.muted, 1.5);
    const [x, y] = point(cx, cy, radius + 42, a);
    center(g, g.pct(i / step), x, y, 17, g.muted, 68);
  }
}

const gauge = {
  id: 'gauge', name: '分段仪表盘', title: '年度目标完成进度',
  hint: '一行：指标名、完成率（如 70% 或 0.7）。每格为 20 个百分点。', max: 1,
  rows: [['指标', '完成率'], ['年度签约额', '70%']],
  draw(g) {
    const [label, value] = g.rows[0];
    const p = ratio(g, value), cx = 540, cy = 383, r = 310;
    dial(g, cx, cy, r, 5);
    const angle = t => PI * (t - 0.5);
    for (let i = 0; i < 5; i++) {
      const lo = angle(i / 5) + 0.007, hi = angle((i + 1) / 5) - 0.007;
      const color = [g.c[3], g.c[2], g.c[1], g.c[4], g.c[0]][i];
      g.arc(cx, cy, r - 67, r, lo, hi, color);
      g.arc(cx, cy, r - 80, r - 73, lo, hi, color);
    }
    const a = angle(p);
    g.path(path([point(cx, cy, 11, a - PI/2), point(cx, cy, r - 23, a),
      point(cx, cy, 11, a + PI/2)]) + 'Z', g.ink, g.bg, 2);
    g.circle(cx, cy, 17, g.ink, g.bg, 3);
    g.circle(cx, cy, 5, g.bg);
    end(g, label, 501, 450, 425, g.muted, 26);
    g.line(536, 424, 536, 484, g.grid, 2);
    g.text(g.pct(p), 569, 450, 61, g.ink, 'start', 700, 420);
  }
};

const tracks = {
  id: 'tracks', name: '同心半圆进度图', title: '各产品线季度交付进度',
  hint: '每行一个项目及其完成率（如 20% 或 0.2），由外向内排列。', max: 7,
  rows: [['产品线', '进度'], ['协作', '90%'], ['支付', '85%'], ['分析', '75%'],
    ['存储', '70%'], ['搜索', '50%'], ['内容', '35%'], ['安全', '20%']],
  draw(g) {
    const cx = 410, cy = 427, outer = 348;
    dial(g, cx, cy, outer, 10);
    const step = Math.min(65, 275 / g.rows.length), dy = Math.min(80, 410 / g.rows.length);
    g.rows.forEach(([label, raw], i) => {
      const p = ratio(g, raw), r = outer - step * i, inner = r - step * 0.82;
      const y = 253 + dy * (i - (g.rows.length - 1) / 2);
      g.arc(cx, cy, inner, r, -PI/2, PI/2, g.grid);
      if (p > 0) g.arc(cx, cy, inner, r, -PI/2, PI * (p - .5), g.c[i]);
      g.circle(844, y, 8, g.c[i]);
      g.text(label, 864, y, 19, g.ink, 'start', 550, 116);
      end(g, g.pct(p), 1070, y, 82, g.c[i], 23);
    });
  }
};

const overlay = {
  id: 'overlay', name: '重叠条形图', title: '四个季度的分区订单量',
  hint: '首列分类，后接 2–5 列非负数；同一组的条形共用零点，依次向下错开。',
  cols: 3, maxCols: 6, max: 8,
  rows: [['地区', '一季度', '二季度', '三季度', '四季度'], ['华东', 93, 87, 115, 132],
    ['华南', 71, 92, 85, 110], ['华北', 75, 67, 83, 95], ['西南', 49, 55, 67, 74]],
  draw(g) {
    const data = values(g), top = Math.max(...data.flat()) || 1;
    legend(g, g.head.slice(1));
    const step = 400 / data.length;
    for (let i = 0; i <= 4; i++) {
      const x = 170 + i * 213;
      g.line(x, 52, x, 455);
      center(g, g.f(i * top / 4), x, 483, 17, g.muted, 106);
    }
    data.forEach((row, i) => {
      const cy = 54 + step * (i + .5), bar = Math.min(33, step * .78 / (1 + .59 * (row.length - 1)));
      end(g, g.rows[i][0], 147, cy, 140);
      row.forEach((v, j) => {
        const y = cy + bar * (.59 * (j - (row.length - 1) / 2) - .5);
        if (v > 0) g.rect(170, y, 852 * v / top, bar, g.c[j], 1);
        else g.line(170, y, 170, y + bar, g.c[j], 2);
      });
    });
  }
};

const radar = {
  id: 'radar', name: '填色雷达图', title: '研发与产品团队的能力画像',
  hint: '首列维度，后接两列同量纲非负分数；外圈取全部分数的最大值。', min: 3, max: 10,
  rows: [['能力', '研发', '产品'], ['需求洞察', 64, 96], ['数据分析', 84, 75],
    ['创新能力', 95, 78], ['协作效率', 72, 90], ['质量控制', 93, 66], ['项目管理', 68, 88]],
  draw(g) {
    const data = values(g), top = Math.max(...data.flat()) || 1;
    const at = (i, r) => point(316, 255, r, turn * i / data.length);
    const colors = [g.c[0], g.c[1]];
    for (let level = 1; level <= 5; level++) {
      g.path(path(data.map((_, i) => at(i, level * 36))) + 'Z', 'none', g.grid, 1.5);
    }
    data.forEach((row, i) => {
      g.line(316, 255, ...at(i, 180));
      const [x, y] = at(i, 214);
      const anchor = x < 240 ? 'end' : x > 392 ? 'start' : 'middle';
      g.text(g.rows[i][0], x, y, 18, g.ink, anchor, 500, 98);
    });
    colors.forEach((color, j) => {
      const pts = data.map((row, i) => at(i, row[j] * 180 / top));
      g.path(path(pts) + 'Z', color + '32', color, 3);
      pts.forEach(([x,y]) => g.circle(x, y, 5.5, color, g.bg, 2));
    });
    g.text(g.head[0], 674, 55, 17, g.muted, 'start', 550, 141);
    colors.forEach((color, j) => end(g, g.head[j + 1], 933 + 128*j, 55, 114, color, 19));
    const dy = Math.min(66, 390 / data.length);
    data.forEach((row, i) => {
      const y = 75 + dy * i;
      g.line(674, y, 1060, y);
      g.text(g.rows[i][0], 674, y + dy * .5, 19, g.ink, 'start', 500, 142);
      row.forEach((v,j) => end(g, g.f(v), 933 + 128*j, y + dy * .5, 116, colors[j], 22));
    });
  }
};

const funnelRate = {
  id: 'funnelRate', name: '漏斗与环比折线', title: '从到访到签约，各环节人数如何变化？',
  hint: '按流程输入阶段和人数，折线显示相对上一行的增减幅；上一步为 0 时留空。', min: 2, max: 9,
  rows: [['阶段', '人数'], ['到访', 640], ['咨询', 480], ['报名', 266], ['到场', 142],
    ['试用（含转介）', 170], ['回访', 82], ['签约', 29]],
  draw(g) {
    const data = g.rows.map(row => nonnegative(g, row[1]));
    const rates = data.map((v, i) => data[i - 1] ? v / data[i - 1] - 1 : null);
    const peak = Math.max(...data) || 1, dy = 429 / data.length;
    const extent = Math.max(.1, ...rates.map(r => Math.abs(r)));
    const x = rate => 837 + 118 * (rate / extent);
    const y = i => 56 + (i + .5) * dy;
    g.text(g.head[0], 6, 26, 18, g.muted, 'start', 500, 150);
    center(g, g.head[1], 336, 26, 18, g.muted, 323);
    center(g, '较上一环节', 837, 26, 18, g.muted, 290);
    g.line(x(0), 44, x(0), 488, g.grid, 2, '5 5');
    data.forEach((v, i) => {
      const width = 344 * v / peak;
      g.text(g.rows[i][0], 6, y(i), 18, g.ink, 'start', 500, 151);
      if (width) g.rect(336 - width / 2, y(i) - .4*dy, width, .8*dy, g.c[0], 3);
      end(g, g.f(v), 601, y(i), 88);
      if (rates[i] != null && rates[i - 1] != null) {
        g.line(x(rates[i - 1]), y(i - 1), x(rates[i]), y(i), g.c[1], 3);
      }
    });
    rates.forEach((rate, i) => {
      if (rate == null) return;
      const sign = rate >= 0 ? 1 : -1;
      g.circle(x(rate), y(i), 7, g.c[1], g.bg, 2);
      g.text((rate > 0 ? '+' : '') + g.pct(rate), x(rate) + 14 * sign, y(i),
        19, g.ink, sign === 1 ? 'start' : 'end', 600, 100);
    });
  }
};

// Clip each silhouette in user space so fractions also survive vector export.
function person(g, cx, cy, h, fraction, color) {
  const body = [
    [-.19, .5], [-.19, .08], [-.27, .08], [-.27, -.16], [-.23, -.21], [-.17, -.23],
    [.17, -.23], [.23, -.21], [.27, -.16], [.27, .08], [.19, .08], [.19, .5],
    [.035, .5], [.035, .10], [-.035, .10], [-.035, .5]
  ];
  const head = Array.from({length: 24}, (_, i) => point(0, -.38, .116, turn * i / 24));
  const boundary = .54 * (fraction - .5);
  for (const shape of [body, head]) {
    const draw = (points, fill) => {
      if (points.length) g.path(path(points.map(([x, y]) => [cx + x * h, cy + y * h])) + 'Z', fill);
    };
    if (fraction < 1) draw(shape, g.grid);
    if (fraction === 1) draw(shape, color);
    else if (fraction > 0) {
      const clipped = [];
      shape.forEach(([x, y], i) => {
        const [a,b] = shape[(i + shape.length - 1) % shape.length];
        if ((a <= boundary) !== (x <= boundary)) clipped.push([boundary, b + (boundary - a) * (y - b) / (x - a)]);
        if (x <= boundary) clipped.push([x,y]);
      });
      draw(clipped, color);
    }
  }
}

function drawPeople(g, isRatio) {
  const dy = Math.min(214, 484 / g.rows.length);
  g.rows.forEach(([label, raw], i) => {
    const units = isRatio ? 10 * ratio(g, raw) : nonnegative(g, raw);
    g.check(units <= 10, '图标数量请填写 0 至 10 之间的数字，可含小数。');
    const y = 250 + (i - (g.rows.length - 1) / 2) * dy, h = Math.min(dy * .65, 98);
    const color = g.c[i];
    end(g, label, 167, y, 161, g.ink, 22);
    for (let j = 0; j < 10; j++) person(g, 230 + 69*j, y, h, Math.max(0, Math.min(1, units - j)), color);
    end(g, isRatio ? g.pct(units / 10) : g.f(units), 1060, y, 161, color, 49);
    if (i < g.rows.length - 1) g.line(12, y + dy/2, 1063, y + dy/2);
  });
}
const people = {
  id: 'people', name: '人物比例图', title: '不同年级的社团参与率',
  hint: '每行输入分组和比例（如 60% 或 0.6），每个人形代表 10 个百分点。', max: 6,
  rows: [['年级', '参与率'], ['大一', '60%'], ['大二', '80%']],
  draw(g) { drawPeople(g, true); }
};
const units = {
  id: 'units', name: '十人图标计数', title: '每十位用户中，有几位愿意推荐？',
  hint: '每行输入分组及 0–10 的人数，支持小数；每个图标代表 1 人。', max: 6,
  rows: [['地区', '平均人数'], ['东区', 8.4], ['南区', 6.4], ['北区', 7.2]],
  draw(g) { drawPeople(g, false); }
};

function tiles(g, callback) {
  const n = g.rows.length, cols = n <= 4 ? n : Math.ceil(n / 2);
  const w = 1080 / cols, h = n <= 4 ? 500 : 250;
  g.rows.forEach((row, i) => callback(row, (i % cols + .5) * w, (Math.floor(i / cols) + .5) * h, w, h, i));
}

const rings = {
  id: 'rings', name: '分组同心圆', title: '三个区域的服务指标达成率',
  hint: '首列分组，后接 2–5 列比例（如 75% 或 0.75），从外圈到内圈排列。', cols: 3, maxCols: 6, max: 4,
  rows: [['区域', '响应', '解决', '留存', '续约'], ['华东', '94%', '79%', '72%', '62%'],
    ['华北', '80%', '75%', '71%', '65%'], ['华南', '87%', '85%', '77%', '73%']],
  draw(g) {
    legend(g, g.head.slice(1));
    tiles(g, ([label, ...fields], cx, cy, w) => {
      const r = Math.min(148, w/2 - 18), band = r * .75 / fields.length;
      const y = cy - 41;
      center(g, label, cx, y, 21, g.ink, r * .55, 650);
      fields.forEach((raw, j) => {
        const p = ratio(g,raw), outer = r - j * band;
        const inner = outer - .81 * band;
        g.arc(cx, y, inner, outer, 0, turn, g.grid);
        if (p) g.arc(cx, y, inner, outer, 0, turn*p, g.c[j]);
        const step = Math.min(28, 134 / fields.length), baseline = 361 + (j + .5)*step;
        g.circle(cx - 100, baseline, 5.5, g.c[j]);
        g.text(g.head[j + 1], cx - 86, baseline, 17, g.ink, 'start', 500, 111);
        end(g, g.pct(p), cx + 108, baseline, 76, g.c[j], 19);
      });
    });
  }
};

const target = {
  id: 'target', name: '目标与实际象形条', title: '各渠道新增用户与目标对比',
  hint: '分组、目标值、实际值。灰条为目标，彩条和人形标出实际值；超额时延伸到目标线外。', max: 7,
  rows: [['渠道', '计划', '实际'], ['自然搜索', 1250, 1090], ['线下活动', 840, 710],
    ['用户推荐', 920, 1080], ['合作伙伴', 760, 490]],
  draw(g) {
    legend(g, [g.head[0], g.head[1], g.head[2]], [g.ink, g.muted, g.c[0]]);
    const data = values(g), peak = Math.max(...data.flat()) || 1;
    const dy = 447 / data.length, h = Math.min(54, dy * .61);
    const x = n => 176 + 638*n/peak;
    data.forEach(([plan, actual], i) => {
      const y = 49 + (i+.5)*dy;
      end(g, g.rows[i][0], 148, y, 142);
      if (plan) g.rect(x(0), y - h*.37, x(plan)-x(0), h*.74, g.grid, 3);
      if (actual) g.rect(x(0), y - h*.19, x(actual)-x(0), h*.38, g.c[0], 1);
      g.line(x(plan), y-h*.49, x(plan), y+h*.49, g.muted, 2);
      person(g, x(actual) + h*.31, y, h, 1, g.c[0]);
      end(g, g.f(actual), 950, y, 100, g.c[0], 23);
      g.text('/  ' + g.f(plan), 961, y, 19, g.muted, 'start', 500, 113);
    });
  }
};

const pieGrid = {
  id: 'pieGrid', name: '分区饼图与指标', title: '各区域订单构成与准时交付率',
  hint: '分组、独立指标比例（如 90% 或 0.9）、2–5 列构成值；每个饼按本行构成值之和计算。', max: 6, cols: 4, maxCols: 7,
  rows: [['地区', '准时交付', '直营', '经销', '合作', '线上'], ['华东', '92%', 56, 21, 12, 11],
    ['华北', '87%', 35, 42, 10, 13], ['西南', '79%', 24, 18, 23, 35],
    ['华中', '85%', 41, 12, 26, 21], ['东北', '90%', 39, 33, 15, 13], ['华南', '94%', 30, 15, 11, 44]],
  draw(g) {
    legend(g, g.head.slice(2));
    const cols = Math.min(3, Math.ceil(g.rows.length / (g.rows.length > 3 ? 2 : 1)));
    const w = 1080 / cols, h = g.rows.length > 3 ? 222 : 444;
    g.rows.forEach(([label, raw, ...parts], i) => {
      const data = parts.map(v => nonnegative(g, v)), sum = data.reduce((a,b) => a+b);
      g.check(sum > 0, '各组的构成值之和必须大于 0。');
      const r = Math.min(126, w * .23), cx = w*(i % cols + .28), cy = 50 + h*(Math.floor(i/cols)+.5);
      let a = 0;
      data.forEach((v,j) => {
        const b = a + turn*v/sum;
        if (v > 0) g.arc(cx, cy, 0, r, a, b, g.c[j]);
        a = b;
      });
      if (data.filter(Boolean).length > 1) {
        a = 0;
        for (const v of data) {
          if (v) g.line(cx, cy, ...point(cx, cy, r, a), g.bg, 2);
          a += turn*v/sum;
        }
      }
      const x = cx + r + 21, width = w*.72 - r - 34;
      g.text(label, x, cy - 45, 22, g.ink, 'start', 650, width);
      g.text(g.pct(ratio(g,raw)), x, cy, 39, g.ink, 'start', 700, width);
      g.text(g.head[1], x, cy + 43, 17, g.muted, 'start', 450, width);
    });
  }
};

// Share the same axes between signed intervals, benchmark lines and XY series.
function extent(list) {
  const lo = Math.min(...list), hi = Math.max(...list);
  const pad = (hi - lo || Math.abs(lo) || 1) * .1;
  const min = lo - pad, max = hi + pad;
  // Choose readable 1/2/5-style labels while keeping six evenly spaced ticks.
  const unit = 10 ** Math.floor(Math.log10((max - min) / 5));
  for (const multiple of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12.5]) {
    const step = unit * multiple;
    const start = Math.floor(min / step) * step;
    if (step && start + step * 5 >= max) return [start, start + step * 5];
  }
  return [min, max];
}
function axes(g, data, n, right = 1040, left = 110) {
  const [lo, hi] = extent(data);
  const y = v => 438 - 360 * ((v - lo) / (hi - lo));
  const step = (right - left) / n;
  const x = i => left + step * (i + .5);
  for (let tick = 0; tick <= 5; tick++) {
    const v = lo + (hi - lo) * tick / 5;
    g.line(left, y(v), right, y(v), g.grid, 1.4);
    end(g, g.f(Math.abs(v) < (hi - lo) * 1e-12 ? 0 : v), left - 12, y(v), left - 18, g.muted, 16);
  }
  if (n) g.rows.forEach(([label], i) => center(g, label, x(i), 471, 17, g.muted, step - 6));
  return {x, y, step};
}
function trace(g, points, color) {
  if (points.length > 1) g.path(path(points), 'none', color, 3.5);
  for (const [x,y] of points) g.circle(x, y, 6, color, g.bg, 2);
}

const rangeLine = {
  id: 'rangeLine', name: '区间柱与折线', title: '各月配送时长分布与中位数（小时）',
  hint: '首列分类，再填下限、上限、折线值；可在折线值前加内下限和内上限，形成双层区间。', cols: 4, maxCols: 6, max: 14,
  rows: [['月份', '最短', '最长', '下四分位', '上四分位', '中位数'], ['1月', 13, 47, 22, 32, 29],
    ['2月', 17, 55, 23, 37, 31], ['3月', 18, 43, 20, 35, 27], ['4月', 11, 38, 15, 29, 24],
    ['5月', 12, 33, 18, 25, 21], ['6月', 10, 36, 15, 25, 18], ['7月', 9, 31, 12, 23, 16]],
  draw(g) {
    const nested = g.head.length === 6;
    g.check(nested || g.head.length === 4, '单层区间用 4 列，双层区间用 6 列。');
    const data = g.rows.map(row => row.slice(1).map(v => g.num(v)));
    const labels = [g.head[1] + ' — ' + g.head[2]];
    if (nested) labels.push(g.head[3] + ' — ' + g.head[4]);
    legend(g, [...labels, g.head.at(-1)], nested ? [g.c[4], g.c[0], g.c[1]] : [g.c[4], g.c[1]]);
    const {x, y, step} = axes(g, data.flat(), data.length);
    data.forEach(([lo,hi,a,b], i) => {
      g.check(hi >= lo && (!nested || lo <= a && a <= b && b <= hi), '下限不能高于上限，内区间应落在外区间之内。');
      const w = Math.min(69, step * .55);
      g.rect(x(i) - w/2, y(hi), w, Math.max(2, y(lo) - y(hi)), g.c[4], 2);
      if (nested) g.rect(x(i) - w*.32, y(b), w*.64, Math.max(2, y(a) - y(b)), g.c[0], 2);
    });
    trace(g, data.map((row, i) => [x(i), y(row.at(-1))]), g.c[1]);
  }
};

const meanLine = {
  id: 'meanLine', name: '双折线与均值', title: '两家门店的每周订单量',
  hint: '首列时间，后两列为同单位数值。虚线是两列全部观测值的算术平均数。', min: 2, max: 14,
  rows: [['周次', '湖滨店', '滨江店'], ['第1周', 340, 245], ['第2周', 390, 290],
    ['第3周', 368, 331], ['第4周', 400, 373], ['第5周', 352, 396], ['第6周', 370, 420], ['第7周', 411, 453]],
  draw(g) {
    const data = g.rows.map(row => row.slice(1).map(v => g.num(v)));
    const mean = data.flat().reduce((a,b) => a+b) / (2*data.length);
    legend(g, [g.head[1], g.head[2], '共同均值  ' + g.f(mean)], [g.c[0], g.c[1], g.muted]);
    const {x,y} = axes(g, data.flat(), data.length, 955);
    g.line(110, y(mean), 955, y(mean), g.muted, 2, '8 6');
    g.text(g.f(mean), 966, y(mean), 20, g.muted, 'start', 600, 110);
    for (let j = 0; j < 2; j++) trace(g, data.map((row, i) => [x(i), y(row[j])]), g.c[j]);
  }
};

const donuts = {
  id: 'donuts', name: '系列进度环', title: '各项目的里程碑完成率',
  hint: '每行输入项目名和完成率（如 85% 或 0.85），圆心显示实际进度。', max: 8,
  rows: [['项目', '进度'], ['方案设计', '95%'], ['样品试制', '78%'], ['用户测试', '61%'], ['产线准备', '36%']],
  draw(g) {
    tiles(g, ([label, raw], cx, cy, w, h, i) => {
      const p = ratio(g,raw), r = Math.min(167, w * .405, h * .365), y = cy - 23;
      g.arc(cx, y, r*.8, r, 0, turn, g.grid);
      if (p) g.arc(cx, y, r*.8, r, 0, p*turn, g.c[i]);
      center(g, g.pct(p), cx, y, r * .39, g.ink, r * 1.46, 700);
      center(g, label, cx, y + r + 34, 22, g.ink, w - 22, 550);
    });
  }
};

const scatter = {
  id: 'scatter', name: '分类连线散点图', title: '不同客群的访问次数与平均停留时长',
  hint: '首列系列，随后是 X 值和 Y 值；同组按输入顺序连线，Y 值填 NA 可断开。最多 6 组。', min: 2, max: 120,
  rows: [['客群', '访问次数', '平均分钟'], ['新用户', 1, 1.7], ['新用户', 2, 2.1], ['新用户', 4, 2.8],
    ['新用户', 6, 3.2], ['偶尔访问', 1, 2.4], ['偶尔访问', 3, 3.3], ['偶尔访问', 5, 4.8],
    ['经常访问', 1, 3.5], ['经常访问', 2, 4.6], ['经常访问', 4, 5.4], ['经常访问', 7, 6.1],
    ['会员', 2, 5.3], ['会员', 3, 6.2], ['会员', 6, 7.1], ['会员', 8, 8.4]],
  draw(g) {
    const groups = new Map(), xs = [], ys = [];
    for (const [label, rawX, rawY] of g.rows) {
      if (!groups.has(label)) groups.set(label, []);
      const bucket = groups.get(label), x = g.num(rawX);
      xs.push(x);
      if (/^(?:NA|#?N\/A)$/i.test(rawY)) bucket.push(null);
      else {
        const y = g.num(rawY);
        ys.push(y);
        bucket.push([x, y]);
      }
    }
    g.check(groups.size <= 6, '最多支持 6 个系列。');
    g.check(ys.length && [...groups.values()].every(bucket => bucket.some(Boolean)), '每个系列至少需要一个有效的坐标点。');
    legend(g, [...groups.keys()]);
    const {y} = axes(g, ys, 0, 1030);
    const [lo,hi] = extent(xs);
    const x = v => 110 + (v - lo) / (hi - lo) * 920;
    for (let i = 0; i <= 5; i++) {
      const v = lo + (hi - lo) * i / 5;
      center(g, g.f(Math.abs(v) < (hi - lo) * 1e-12 ? 0 : v), x(v), 457, 16, g.muted, 95);
    }
    g.text(g.head[2], 8, 51, 16, g.muted, 'start', 550, 250);
    center(g, g.head[1], 570, 487, 17, g.muted, 460);
    [...groups.values()].forEach((bucket, i) => {
      let points = [];
      for (const pair of [...bucket, null]) {
        if (pair) points.push([x(pair[0]), y(pair[1])]);
        else {
          trace(g, points, g.c[i]);
          points = [];
        }
      }
    });
  }
};

export const deck = [gauge, tracks, overlay, radar, funnelRate, people, units, rings, target, pieGrid,
  rangeLine, meanLine, donuts, scatter];
