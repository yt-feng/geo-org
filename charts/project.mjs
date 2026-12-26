const templates = new Set([
  "ranked-bars", "vertical-bars", "line-story", "donut-race", "stacked-area",
  "area-overlap", "scatter-trails", "curve-trails", "force-clusters", "flow-network",
]);
const object = x => !!x && typeof x === "object" && !Array.isArray(x);
const string = (x, n = 256) => typeof x === "string" && x.length <= n;
const label = x => string(x) && x.trim() !== "";
const number = x => Number.isFinite(x) && Math.abs(x) <= 1e100;

export class Invalid extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const optionChecks = {
  focusEntity: label, unit: v => string(v,32), marker: v => v === "car" || v === "none",
  normalize: v => typeof v === "boolean",
  ordered: v => typeof v === "boolean",
  topN: v => Number.isInteger(v) && v >= 1 && v <= 10,
  xLabel: string, yLabel: string, valueSuffix: string, valuePrefix: string,
  historyCount: v => Number.isInteger(v) && v >= 1 && v <= 10,
  mode: v => v === "yield", sizeScale: v => v === "area",
  xScale: v => v === "linear" || v === "log",
};

export function validate(project) {
  const check = (condition, message = "项目字段或数据不符合图表要求。") => {
    if (!condition) throw new Invalid(400, message);
  };
  check(object(project) && templates.has(project.templateId), "图表类型无效。");
  const { version = 1, templateId, title, subtitle = "", source = "", duration, fps = 30,
    aspect = "1:1", theme = "midnight", options = {}, data } = project;
  check(version === 1 && string(title) && string(subtitle, 512) && string(source, 512));
  check(number(duration) && duration >= 4 && duration <= 45 && fps === 30, "请设置 4 至 45 秒、30 fps。");
  check(["midnight", "paper", "forest"].includes(theme) && ["1:1", "9:16", "16:9"].includes(aspect));
  check(object(options) && Object.entries(options).every(([k, v]) => Object.hasOwn(optionChecks, k) && optionChecks[k](v)),
    "图表设置无效，请重新选择推荐方案。");
  check(Array.isArray(data) && data.length, "请先导入数据。");
  if (data.length > 5000) throw new Invalid(413, "绘图数据最多 5000 条。");

  const seen = new Set(), entities = new Set(), groups = new Set();
  const periods = new Map();
  const network = templateId === "flow-network";
  const scatter = templateId === "scatter-trails" || templateId === "curve-trails";
  const unsigned = ["vertical-bars", "stacked-area", "area-overlap", "donut-race", "force-clusters"].includes(templateId);
  const rows = data.map(row => {
    check(object(row));
    if (network) {
      const { source, target, weight } = row;
      check(label(source) && label(target) && number(weight) && weight >= 0);
      seen.add(JSON.stringify([source, target]));
      entities.add(source);
      groups.add(target);
      return { source, target, weight };
    }
    const { time, entity, group, x, y, size, value } = row;
    check(label(entity) && (time === undefined || label(time) || number(time)));
    check(group === undefined || label(group));
    entities.add(entity);
    if (group) groups.add(group);
    const t = String(time ?? "");
    seen.add(JSON.stringify([t, templateId === "curve-trails" ? x : entity]));
    periods.set(t, (periods.get(t) ?? 0) + 1);
    if (scatter) {
      check(number(x) && number(y) && (size === undefined || (number(size) && size >= 0)));
      check(options.xScale !== "log" || x > 0);
      return { time, entity, group, x, y, size };
    }
    check(number(value) && (!unsigned || value >= 0));
    if (templateId === "force-clusters") check(label(group));
    return { time, entity, group, value };
  });
  check(seen.size === rows.length, "同一时点的对象或期限、同一流向不能重复。");
  if(options.focusEntity)check(entities.has(options.focusEntity), "请重新选择要突出的对象。");
  if (network) check(entities.size <= 8 && groups.size <= 8 && rows.some(r => r.weight > 0));
  if (templateId === "force-clusters") check(groups.size <= 12);
  if (templateId === "curve-trails") check([...periods.values()].every(n => n >= 2));
  if (["line-story", "area-overlap", "stacked-area", "donut-race"].includes(templateId)) check(entities.size <= 10);
  if (["donut-race", "stacked-area"].includes(templateId)) {
    const positive = new Set(rows.filter(r => r.value > 0).map(r => String(r.time ?? "")));
    check(positive.size === periods.size && [...periods.values()].every(n => n === entities.size));
  }
  return { version, templateId, title, subtitle, source, duration, fps, aspect, theme, options, data: rows };
}
