/** Database-only archive. No provider token, run, task, charge or scheduler is involved. */
import {check, now, validate} from './engine.mjs';
import {catalog} from '../monitor/platforms.js';
import {ARCHIVE_ROWS,readPage} from './pages.mjs';

const visible = /[^\s\p{Cf}\p{Cc}]/u;
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const columns = `COUNT(*) AS total,
  SUM(answer!='') AS full, SUM(answer='' AND summary!='') AS summary,
  SUM(answer='' AND summary='') AS missing, MIN(day) AS first_day, MAX(day) AS last_day`;
const stats = row => ({total:row.total, full:row.full, summary:row.summary, missing:row.missing,
  from:row.first_day, to:row.last_day});
const validDay = day => typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;

function normalizeSnapshot(value, project) {
  check(object(value) && validDay(value.from) && validDay(value.to) && value.from<=value.to,
    '请检查历史汇总日期');
  const count = n => {
    check(Number.isSafeInteger(n) && n>=0,'汇总数量须为非负整数');
    return n;
  };
  const percent = text => {
    check(typeof text==='string' && /^(?:<1|100(?:\.0{1,6})?|\d{1,2}(?:\.\d{1,6})?)%$/.test(text),
      '汇总占比须为 0% 到 100%');
    return text;
  };
  const label = (text,optional=false) => {
    check(typeof text==='string' && (optional || visible.test(text)) && text.length<=(optional?1000:256) &&
      !/[<>\p{Cc}\p{Cf}]/u.test(text),'汇总字段仅支持纯文本');
    return text.trim();
  };
  check(Array.isArray(value.brands) && value.brands.length>0 && value.brands.length<=41 &&
    Array.isArray(value.domains) && value.domains.length<=100 &&
    Array.isArray(value.questionSources) && value.questionSources.length===project.questions.length,
    '请检查汇总品牌、来源和问题数量');
  const brands = value.brands.map(brand=>{
    check(object(brand),'请检查汇总品牌');
    return {name:label(brand.name),rate:percent(brand.rate),first:percent(brand.first),top3:percent(brand.top3)};
  });
  const domains = value.domains.map(domain=>{
    check(object(domain),'请检查汇总来源');
    return {name:label(domain.name),n:count(domain.n)};
  });
  return {from:value.from,to:value.to,answers:count(value.answers),brands,positive:percent(value.positive),
    refs:count(value.refs),domains,questionSources:value.questionSources.map(text=>label(text,true))};
}

async function projectId(ws, source) {
  const bytes = new TextEncoder().encode(JSON.stringify([ws,source]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'import-' + Array.from(digest, x => x.toString(16).padStart(2,'0')).join('');
}

function normalize(row, project) {
  check(object(row),'历史记录须为对象');
  const {day,platform} = row;
  const query = typeof row.query === 'string' && row.query.trim();
  check(validDay(day),'请检查历史日期');
  check(project.platforms.includes(platform) && project.questions.includes(query),'平台或问题不属于当前历史项目');
  const sourceId = row.sourceId === '' ? null : row.sourceId ?? null;
  check(sourceId === null || Number.isSafeInteger(sourceId) ||
    (typeof sourceId === 'string' && visible.test(sourceId) && sourceId.length <= 256),'来源记录号无效');
  const rank = row.rank === '' || row.rank === 0 ? null : row.rank ?? null;
  check(rank === null || (Number.isSafeInteger(rank) && rank > 0),'排名须为正整数或留空');
  const mentioned = row.mentioned ?? null;
  check(mentioned === null || typeof mentioned === 'boolean','提及标记须为布尔值或留空');
  const answer = row.answer ?? '', summary = row.summary ?? '', refs = row.refs ?? [];
  check(typeof answer === 'string' && typeof summary === 'string','原文和摘要须为字符串');
  check(Array.isArray(refs) && refs.every(r => object(r) &&
    (r.cited == null || typeof r.cited === 'boolean') &&
    ['title','url','source','snippet','domain'].every(k => r[k] == null || typeof r[k] === 'string')),
    '请检查来源记录及引用标记');
  return {day,platform,query,sourceId:sourceId == null ? null : JSON.stringify(sourceId),
    mentioned:mentioned == null ? null : Number(mentioned),rank,refs:JSON.stringify(refs),
    answer:visible.test(answer) ? answer : '',summary:visible.test(summary) ? summary : ''};
}

export async function importHistory(db, user, input) {
  check(user.role === 'owner','仅站点所有者可导入历史',403);
  const source = typeof input.source === 'string' && input.source.trim();
  check(source && visible.test(source) && source.length <= 256,'请填写固定的历史来源标识');
  check(object(input.project),'请填写项目配置');
  check(Array.isArray(input.rows) && input.rows.length >= 1 && input.rows.length <= 20,'每批可导入 1 至 20 条历史记录');
  const project = validate({priority:2,thinking:false,...input.project,frequency:'once'});
  const rows = input.rows.map(row => normalize(row, project));
  const snapshot = input.snapshot===undefined ? null : normalizeSnapshot(input.snapshot,project);
  const ws = user.workspace_id, id = await projectId(ws,source), time = now();
  const config = JSON.stringify({...project, imported:true, source});
  const batch = [db.prepare(`INSERT INTO projects(id,workspace,config,revision,notice,created)
    VALUES(?,?,?,1,'历史导入项目，仅供查阅，不会启动采集。',?) ON CONFLICT(id) DO NOTHING`)
    .bind(id,ws,config,time)];

  // Match immutable project settings in the write transaction, even on concurrent first imports.
  // The calendar day, platform and exact question identify one observation for this source.
  for (const r of rows) {
    batch.push(db.prepare(`INSERT INTO imported_answers
       (id,project,day,platform,query,answer,summary,refs,source_id,mentioned,rank,actor,imported_at)
       SELECT 'i'||lower(hex(randomblob(16))),id,?,?,?,?,?,?,?,?,?,?,? FROM projects
       WHERE id=? AND workspace=? AND config=?
       ON CONFLICT(project,day,platform,query) DO NOTHING`)
      .bind(r.day,r.platform,r.query,r.answer,r.summary,r.refs,r.sourceId,r.mentioned,r.rank,user.id,time,id,ws,config));
    // Fill gaps without replacing known historical conclusions (including mentioned=false).
    // A full answer may include a longer list of references than the original excerpt.
    const hasAnswer=Number(!!r.answer), hasSummary=Number(!!r.summary), hasRefs=Number(r.refs!=='[]');
    batch.push(db.prepare(`UPDATE imported_answers SET
       answer=COALESCE(NULLIF(answer,''),?), summary=COALESCE(NULLIF(summary,''),?),
       refs=CASE WHEN refs='[]' OR (answer='' AND ?=1 AND ?=1) THEN ? ELSE refs END,
       source_id=COALESCE(source_id,?), mentioned=COALESCE(mentioned,?), rank=COALESCE(rank,?),
       actor=?, imported_at=?
       WHERE project=? AND day=? AND platform=? AND query=?
       AND ((answer='' AND ?=1) OR (answer='' AND summary='' AND ?=1) OR (refs='[]' AND ?=1)
         OR (source_id IS NULL AND ? IS NOT NULL) OR (mentioned IS NULL AND ? IS NOT NULL)
         OR (rank IS NULL AND ? IS NOT NULL))
       AND EXISTS(SELECT 1 FROM projects WHERE id=? AND workspace=? AND config=?)`)
      .bind(r.answer,r.summary,hasAnswer,hasRefs,r.refs,r.sourceId,r.mentioned,r.rank,user.id,time,
        id,r.day,r.platform,r.query,hasAnswer,hasSummary,hasRefs,r.sourceId,r.mentioned,r.rank,id,ws,config));
  }
  if (snapshot) {
    batch.push(db.prepare(`INSERT INTO imported_snapshots(project,snapshot)
       SELECT id,? FROM projects WHERE id=? AND workspace=? AND config=?
       ON CONFLICT(project) DO UPDATE SET snapshot=excluded.snapshot
       WHERE imported_snapshots.snapshot!=excluded.snapshot`)
      .bind(JSON.stringify(snapshot),id,ws,config));
  }
  const result = await db.batch(batch);
  const totals = await db.prepare(`SELECT ${columns} FROM imported_answers a JOIN projects p ON p.id=a.project
    WHERE p.id=? AND p.workspace=? AND p.config=?`).bind(id,ws,config).first();
  check(totals.total > 0,'同一来源已有不同配置，请使用原项目配置或另选来源标识',409);
  let inserted = 0, upgraded = 0;
  for (let i = 1; i <= rows.length*2; i += 2) {
    inserted += result[i].meta.changes;
    upgraded += result[i+1].meta.changes;
  }
  return {id,revision:1,inserted,upgraded,skipped:rows.length-inserted-upgraded,...stats(totals)};
}

export async function attachHistoryStats(db, workspace, projects) {
  if (!projects.some(p => p.imported)) return;
  const {results} = await db.prepare(`SELECT totals.*,s.snapshot FROM (
    SELECT project,${columns} FROM imported_answers a
    JOIN projects p ON p.id=a.project WHERE p.workspace=? GROUP BY project
  ) totals LEFT JOIN imported_snapshots s ON s.project=totals.project`).bind(workspace).all();
  const byId = new Map(results.map(row => [row.project,row]));
  for (const p of projects) if (p.imported) {
    const row = byId.get(p.id);
    if (!row) continue;
    p.importStats = stats(row);
    if (row.snapshot) p.snapshot = JSON.parse(row.snapshot);
  }
}

function observation(row, preview) {
  const {seq,id,project,day,query,platform,summary,rank} = row;
  const contentKind = row.answer ? 'full' : summary ? 'summary' : 'missing';
  const full = contentKind === 'full';
  const large = preview && (row.answer.length > 50000 || row.refs.length > 60000);
  return {seq,id,project,day,query,platform,summary,rank,kind:'import',contentKind,
    sourceId:row.source_id == null ? null : JSON.parse(row.source_id),
    mentioned:row.mentioned == null ? null : !!row.mentioned,
    answer:large ? row.answer.slice(0,50000).replace(/[\uD800-\uDBFF]$/,'') : row.answer,
    refs:large && row.refs.length > 60000 ? [] : JSON.parse(row.refs),large:Number(large),
    status:full ? 'succeeded' : contentKind, due:0, credits:0, unit:0, remote:null, submitted:null,
    created:Date.parse(day+'T00:00:00+08:00')/1000, finished:null,
    region:catalog.find(item=>item.platform===platform)?.region || '',
    note:full ? '历史导入 · 回答原文' : summary ? '历史导入 · 仅摘要，无原文' : '历史导入 · 未提供原文或摘要'};
}

export async function historyPage(db, project, before, from, to, compact=false) {
  let page = await readPage(db,project,before,from,to,compact,true);
  const tasks = page.rows.map(row=>observation(row,true));
  // Reuse this request's authorization for one more bounded read. Stop early
  // on byte-limited pages or large previews that need individual hydration.
  if (compact && page.before!==null && tasks.length===ARCHIVE_ROWS && !tasks.some(t=>t.large)) {
    page = await readPage(db,project,page.before,from,to,compact,true);
    tasks.push(...page.rows.map(row=>observation(row,true)));
  }
  return {tasks,before:page.before};
}

export async function historyDetail(db, workspace, id) {
  const row = await db.prepare(`SELECT a.*,p.config FROM imported_answers a
    JOIN projects p ON a.project=p.id WHERE a.id=? AND p.workspace=?`).bind(id,workspace).first();
  check(row,'找不到该历史记录',404);
  const task = observation(row,false);
  const {day,platform,query,answer,summary,sourceId,mentioned,rank,refs,kind,contentKind} = task;
  return {task,raw:{source:JSON.parse(row.config).source,kind,contentKind,day,platform,query,
    answer,summary,sourceId,mentioned,rank,refs,raw_result:{references:refs}}};
}
