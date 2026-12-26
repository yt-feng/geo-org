import {editions,prepare} from './prints/edition.mjs'
export const atlasTemplates = new Set([
  "sector-swarm", "single-swarm", "connected-scatter", "activity-swarm", "geo-bubbles",
  "population-pyramid", "rate-paths", "spread-area",
  "ranked-bars", "vertical-bars", "line-story", "donut-race", "stacked-area",
  "area-overlap", "scatter-trails", "curve-trails", "force-clusters", "flow-network",
]);
export const templates = new Set([...atlasTemplates,...editions.keys()])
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
  clusterStat: v => v === "sum" || v === "count",
  threshold: number, narrate: v => typeof v === "boolean", sizeLabel: string,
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
  if(editions.has(templateId)){
    check(Object.keys(options).every(key=>key==='narrate'))
    try{
      const clean=prepare(editions.get(templateId),data)
      return {version,templateId,title,subtitle,source,duration,fps,aspect,theme,options:{...options},data:clean.data}
    }catch(error){throw new Invalid(400,error.message)}
  }

  const seen = new Set(), entities = new Set(), groups = new Set();
  const periods = new Map();
  const network = templateId === "flow-network";
  const geo = templateId === "geo-bubbles", ages = templateId === "population-pyramid";
  const locations = new Map(), actuals = new Map();
  const scatter = ["scatter-trails","connected-scatter","curve-trails","rate-paths","geo-bubbles"].includes(templateId);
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
    seen.add(JSON.stringify([t, ["curve-trails","rate-paths"].includes(templateId) ? x : entity, ages ? group : null]));
    periods.set(t, (periods.get(t) ?? 0) + 1);
    if (scatter) {
      check(number(x) && number(y) && (size === undefined || (number(size) && size >= 0)));
      check(options.xScale !== "log" || x > 0);
      if (geo) {
        const coord = x + "," + y;
        check(Math.abs(x)<=180 && Math.abs(y)<=90 && number(size), "请核对经纬度及规模。");
        check(!locations.has(entity)||locations.get(entity)===coord, "同一地点的坐标需保持不变。");
        locations.set(entity,coord);
      }
      if (templateId === "rate-paths") {
        check(label(time) && Number.isFinite(Date.parse(time)) && Number.isFinite(new Date(x).getTime()) && x>=Date.parse(time),
          "目标日不能早于预测发布日。");
        if(row.actual!==undefined){
          check(number(row.actual)&&(!actuals.has(x)||actuals.get(x)===row.actual),"同一目标日的实际值不一致。");
          actuals.set(x,row.actual);
        }
        return {time,entity,x,y,actual:row.actual};
      }
      return { time, entity, group, x, y, size };
    }
    check(number(value) && (!unsigned || value >= 0));
    if (["force-clusters","sector-swarm","activity-swarm","population-pyramid"].includes(templateId)) check(label(group));
    if (ages) check(value>=0);
    if (templateId === "activity-swarm") check(value===1 && !!t);
    if (["sector-swarm","single-swarm"].includes(templateId)){
      check(size===undefined || (number(size) && size>=0));
      return {time,entity,group,value,size};
    }
    return { time, entity, group, value };
  });
  check(seen.size === rows.length, "同一时点的对象或期限、同一流向不能重复。");
  if(options.focusEntity)check(entities.has(options.focusEntity), "请重新选择要突出的对象。");
  if (network) check(entities.size <= 8 && groups.size <= 8 && rows.some(r => r.weight > 0));
  if (templateId === "force-clusters") check(groups.size <= 12);
  if (ages) check(groups.size===2 && entities.size<=52,"请保留两组、最多 52 个年龄档。");
  if (geo) check((options.threshold??0)>=0 && rows.some(d=>d.size>0),"地图需要正规模和非负门槛。");
  if (templateId==="activity-swarm") check(groups.size>=2 && groups.size<=12 && entities.size<=1200,"迁移图支持 2–12 组、至多 1200 个个体。");
  if (templateId==="sector-swarm") check(groups.size>=2 && groups.size<=12);
  if (["sector-swarm","single-swarm"].includes(templateId)) check(entities.size<=600 && rows.every(r=>(r.size==null)===(rows[0].size==null)), "蜂群最多 600 个对象，规模列需完整。");
  if (templateId==="spread-area") check(entities.size===1);
  if (templateId==="rate-paths") check([...periods.values()].every(n=>n>=2) && [...periods.keys()].every((s,i,a)=>!i||Date.parse(s)>Date.parse(a[i-1])),"每个发布日至少需两个预测点，按发布日排序。");
  if (templateId === "curve-trails") check([...periods.values()].every(n => n >= 2));
  if (["line-story", "area-overlap", "stacked-area", "donut-race"].includes(templateId)) check(entities.size <= 10);
  if (["donut-race", "stacked-area"].includes(templateId)) {
    const positive = new Set(rows.filter(r => r.value > 0).map(r => String(r.time ?? "")));
    check(positive.size === periods.size && [...periods.values()].every(n => n === entities.size));
  }
  return { version, templateId, title, subtitle, source, duration, fps, aspect, theme, options, data: rows };
}
