// Bound the database result before transferring it. Do not load hundreds of
// one-megabyte records into the Worker just to discard most of them there.
const PAGE_BYTES = 1750000;
const PAGE_ROWS = 150;
export const ARCHIVE_ROWS = 200;

function pageSQL(archive) {
  // These identifiers are fixed, never supplied by the request. json_quote
  // includes the second layer of escaping for references stored as JSON text.
  const table = archive ? 'imported_answers' : 'tasks';
  const fields = ['query','answer','refs','platform',...(archive ?
    ['source_id','summary'] : ['remote','note','code','region'])];
  const bytes = fields.map(key => 'length(CAST(json_quote('+key+') AS BLOB))').join('+');
  return `WITH candidates AS MATERIALIZED (
      SELECT seq, 1024+${bytes} AS bytes FROM ${table}
      WHERE project=? AND seq<? AND day BETWEEN ? AND ?
      ORDER BY seq DESC LIMIT ?
    ), measured AS (
      SELECT seq, count(*) OVER () AS available,
        sum(bytes) OVER (ORDER BY seq DESC) AS cumulative
      FROM candidates
    )
    SELECT t.*,m.available${archive ? '' : ',r.kind'}
    FROM measured m JOIN ${table} t ON t.seq=m.seq
    ${archive ? '' : 'JOIN runs r ON r.id=t.run'}
    WHERE m.cumulative<=? OR m.seq=(SELECT max(seq) FROM candidates)
    ORDER BY m.seq DESC LIMIT ?`;
}
const archiveSQL = pageSQL(true);
const taskSQL = pageSQL(false);

export async function readPage(db,project,before,from,to,compact,archive=false) {
  const limit = !compact ? 20 : archive ? ARCHIVE_ROWS : PAGE_ROWS;
  // One lookahead key avoids a final empty request in compact mode. The first
  // row is always admitted so an oversized item cannot strand the cursor.
  const {results} = await db.prepare(archive ? archiveSQL : taskSQL)
    .bind(project,before,from,to,limit+Number(compact),PAGE_BYTES,limit).all();
  const more = results.length && (results[0].available>results.length || (!compact && results.length===limit));
  const rows = results.map(({available,...row}) => row);
  return {rows,before:more ? rows.at(-1).seq : null};
}

export async function taskPage(db,project,before,from,to,compact) {
  const page = await readPage(db,project,before,from,to,compact);
  return {tasks:page.rows.map(t=>({...t,refs:JSON.parse(t.refs||'[]')})),before:page.before};
}
