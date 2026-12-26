// Only values leave this layer. No HTML, formulas, macros, or external links are executed.
const FILE_LIMIT = 5 * 1024 * 1024
const XML_LIMIT = 12 * 1024 * 1024
const ROWS = 50_000, COLUMNS = 256, CELLS = 500_000
const fail = message => { throw new Error(message) }
const isBlank = value => value == null || String(value).trim() === ''
function checkSize(bytes) {
  if (bytes > FILE_LIMIT) fail('文件或粘贴内容超过 5 MB，请分表导入。')
}
function checkTable(rows, width, cells) {
  if (rows > ROWS || width > COLUMNS || cells > CELLS)
    fail('表格过大，请控制在 5 万行、256 列、50 万个单元格以内。')
}

function decode(bytes, allowGB = false) {
  const codec = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
    : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8'
  for (const name of allowGB ? [codec, 'gb18030'] : [codec]) {
    try { return new TextDecoder(name, {fatal: true}).decode(bytes) } catch { /* next encoding */ }
  }
  fail('无法识别文本编码，请另存为 UTF-8 格式的 CSV 文件。')
}

function delimiter(text) {
  const separators = ['\t', ',', ';', '，', '；']
  let counts = new Map(), quoted = false, score = 0, best = ',', lines = 0
  // Prefer a separator whose field count is stable across records.
  const frequency = new Map()
  for (let i = 0; i <= text.length && lines < 24; i++) {
    const ch = text[i]
    if (ch === '"') quoted = !quoted
    if (quoted) continue
    if (separators.includes(ch)) counts.set(ch, (counts.get(ch) || 0) + 1)
    if (i === text.length || ch === '\r' || ch === '\n') {
      for (const sep of separators) {
        if (!counts.get(sep)) continue
        const key = sep + counts.get(sep)
        const weight = (frequency.get(key) || 0) + 1
        frequency.set(key, weight)
        if (weight > score) { best = sep; score = weight }
      }
      if (counts.size) lines++
      counts = new Map()
    }
  }
  return best
}

function delimited(text) {
  const sep = delimiter(text), rows = []
  let row = [], cell = '', quoted = false, closed = false, count = 0
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i+1] === '"') { cell += '"'; i++ }
      else if (ch === '"') { quoted = false; closed = true }
      else if (ch === undefined) fail('第 ' + (rows.length + 1) + ' 行有未闭合的双引号。')
      else cell += ch
    } else if (ch === '"' && !closed && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (ch === sep || ch === '\n' || ch === '\r' || ch === undefined) {
      row.push(closed ? cell : cell.trim())
      checkTable(rows.length, row.length, ++count)
      cell = ''
      closed = false
      if (ch === sep) continue
      if (row.some(v => !isBlank(v))) {
        if (rows.length && row.length !== rows[0].length)
          fail('第 ' + (rows.length + 1) + ' 行有 ' + row.length + ' 列，表头有 ' + rows[0].length + ' 列。请检查分隔符和引号。')
        rows.push(row)
        checkTable(rows.length, row.length, count)
      }
      row = []
      if (ch === '\r' && text[i+1] === '\n') i++
    } else if (!closed) cell += ch
    else if (!/\s/.test(ch)) fail('第 ' + (rows.length + 1) + ' 行的引号后缺少分隔符。')
  }
  if (rows.length < 2) fail('请提供表头和至少一行数据。')
  return rows
}

function records(text) {
  let rows
  try { rows = JSON.parse(text) } catch { fail('JSON 语法错误，请检查引号、逗号和括号。') }
  if (!Array.isArray(rows)) rows = rows?.rows ?? rows?.data
  if (!Array.isArray(rows) || !rows.length) fail('请导入非空 JSON 对象数组。')
  const matrix = Array.isArray(rows[0]), names = new Set()
  let total = 0
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) !== matrix)
      fail('JSON 中每行应为相同类型的对象或数组。')
    if (matrix && row.length !== rows[0].length) fail('JSON 二维数组的每行列数应相同。')
    for (const [key, value] of Object.entries(row)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) fail('请重命名 JSON 中的保留字段。')
      if (value != null && typeof value === 'object') fail('JSON 含嵌套数据，请先展开为简单的行和列。')
      names.add(key)
      checkTable(rows.length, names.size, ++total)
    }
  }
  checkTable(rows.length, names.size, rows.length * names.size)
  if (!names.size || (matrix && rows.length < 2)) fail('没有可分析的数据行。')
  return rows
}

export function parseText(text) {
  if (typeof text !== 'string') fail('请输入表格文本。')
  checkSize(text.length)
  checkSize(new TextEncoder().encode(text).byteLength)
  text = text.replace(/^\uFEFF/, '')
  if (!text.trim()) fail('表格为空，请重新选择数据。')
  if (text.includes('\0')) fail('无法识别文件，请选择 CSV、TSV、JSON 或 XLSX。')
  return /^\s*[\[{]/.test(text) ? records(text) : delimited(text)
}

export async function readFile(file) {
  if (!file || typeof file.arrayBuffer !== 'function') fail('请选择一个数据文件。')
  checkSize(file.size)
  if (/\.xls$/i.test(file.name)) fail('请将旧版 .xls 另存为 .xlsx 或 CSV。')
  let bytes
  try { bytes = new Uint8Array(await file.arrayBuffer()) } catch { fail('无法读取文件，请重新选择。') }
  checkSize(bytes.length)
  if (/\.xlsx$/i.test(file.name) || (bytes[0] === 80 && bytes[1] === 75 && bytes[2] === 3))
    return workbook(bytes)
  return parseText(decode(bytes, true))
}

// Read only the ZIP members referenced by the workbook. Never inflate unused files.
function archive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = at => view.getUint16(at, true), u32 = at => view.getUint32(at, true)
  const corrupt = () => fail('XLSX 文件已损坏或加密，请另存为普通 .xlsx 或 CSV。')
  let end = bytes.length - 22
  while (end >= Math.max(0, bytes.length - 65557) && u32(end) !== 0x06054b50) end--
  if (end < 0 || u32(end) !== 0x06054b50 || u32(end+4) || u16(end+10) > 2048) corrupt()
  const entries = new Map()
  let p = u32(end+16), budget = 24 * 1024 * 1024
  for (let i = 0; i < u16(end+10); i++) {
    if (p+46 > end || u32(p) !== 0x02014b50 || (u16(p+8) & 1)) corrupt()
    const length = u16(p+28)
    const name = decode(bytes.subarray(p+46, p+46+length))
    if (entries.has(name)) corrupt()
    entries.set(name, p)
    p += 46 + length + u16(p+30) + u16(p+32)
  }
  const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
    return n
  })
  return async function xml(name, optional = false) {
    if (!entries.has(name)) {
      if (optional) return null
      return corrupt()
    }
    const header = entries.get(name), local = u32(header+42)
    if (local+30 > end || u32(local) !== 0x04034b50) corrupt()
    const start = local + 30 + u16(local+26) + u16(local+28)
    const packed = u32(header+20), size = u32(header+24), mode = u16(header+10)
    if (start + packed > end || (mode !== 8 && mode !== 0)) corrupt()
    if (size > XML_LIMIT || (budget -= size) < 0)
      fail('Excel 解压后内容过大，请仅保留所需数据或转为 CSV。')
    const data = bytes.subarray(start, start+packed)
    let raw = data
    if (mode === 8) {
      let codec
      try { codec = new DecompressionStream('deflate-raw') }
      catch { fail('当前浏览器不支持 Excel 解压，请更新浏览器或改用 CSV。') }
      const reader = new Blob([data]).stream().pipeThrough(codec).getReader()
      raw = new Uint8Array(size)
      let offset = 0
      try {
        for (;;) {
          const {done, value} = await reader.read()
          if (done) break
          raw.set(value, offset)
          offset += value.length
        }
      } catch { await reader.cancel().catch(() => {}); corrupt() }
      if (offset !== size) corrupt()
    }
    if (raw.length !== size) corrupt()
    let crc = 0xffffffff
    for (const b of raw) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255]
    if (((~crc) >>> 0) !== u32(header+16)) corrupt()
    const source = decode(raw)
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) corrupt()
    const doc = new DOMParser().parseFromString(source, 'application/xml')
    if (first(doc,'parsererror')) corrupt()
    return doc
  }
}

const all = (node, tag) => node ? node.getElementsByTagNameNS('*', tag) : []
const first = (node, tag) => all(node, tag)[0]
const attr = (node, name) => node?.getAttribute(name)
const richText = node => Array.from(all(node, 't'), el => el.textContent).join('')
const ridNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
function formats(styles) {
  const custom = new Map()
  for (const fmt of all(styles, 'numFmt')) custom.set(+attr(fmt,'numFmtId'), attr(fmt,'formatCode') || '')
  return Array.from(all(first(styles, 'cellXfs'), 'xf'), xf => {
    const id = +attr(xf,'numFmtId')
    const fmt = (custom.get(id) || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g,'').toLowerCase()
    if (id === 9 || id === 10 || fmt.includes('%')) return 'percent'
    const date = (id >= 14 && id <= 17) || (id >= 27 && id <= 36) || id === 22 ||
      (id >= 50 && id <= 58) || /[yd]/.test(fmt)
    const time = (id >= 18 && id <= 22) || (id >= 45 && id <= 47) || /[hs]/.test(fmt)
    return date ? (time ? 'datetime' : 'date') : time ? 'time' : 'number'
  })
}

function excelNumber(raw, fmt, use1904) {
  const n = Number(raw)
  if (!Number.isFinite(n)) return raw
  if (fmt === 'percent') return Number((n * 100).toPrecision(13)) + '%'
  if (!fmt || fmt === 'number') return n
  // Excel 1900 workbooks count a fictitious leap day after 28 February.
  const epoch = use1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,n < 60 ? 31 : 30)
  const date = new Date(epoch + Math.round(n * 86400) * 1000)
  if (!Number.isFinite(date.getTime())) return raw
  const iso = date.toISOString()
  return fmt === 'date' ? iso.slice(0,10) : fmt === 'time' ? iso.slice(11,19) : iso.slice(0,19)
}

function sheetRows(sheet, strings, styles, use1904) {
  const rows = []
  let width = 0, count = 0
  for (const rowEl of all(first(sheet,'sheetData'), 'row')) {
    const row = []
    for (const cell of all(rowEl, 'c')) {
      const ref = attr(cell,'r')?.match(/^[A-Z]+/)?.[0]
      const col = ref ? [...ref].reduce((v, c) => v*26 + c.charCodeAt(0)-64, 0)-1 : row.length
      const type = attr(cell,'t')
      const value = first(cell,'v')?.textContent ?? ''
      if (!value && first(cell,'f')) fail('部分 Excel 公式缺少计算结果，请重新计算并保存或粘贴为值。')
      if (!value && type !== 'inlineStr') continue
      checkTable(rows.length+1, col+1, ++count)
      if (type === 's') row[col] = strings[+value] ?? fail('Excel 字符串索引损坏，请重新导出。')
      else if (type === 'inlineStr') row[col] = richText(first(cell,'is'))
      else if (type === 'b') row[col] = value === '1' ? 'TRUE' : 'FALSE'
      else if (type === 'e') fail('Excel 单元格 ' + (attr(cell,'r') || '') + ' 存在错误值，请先修正。')
      else if (type) row[col] = type === 'n' ? excelNumber(value,styles[+attr(cell,'s')],use1904) : value
      else row[col] = excelNumber(value,styles[+attr(cell,'s')],use1904)
    }
    if (row.some(v => !isBlank(v))) {
      rows.push(row)
      width = Math.max(width, row.length)
      checkTable(rows.length, width, rows.length * width)
    }
  }
  return rows.map(row => Array.from({length: width}, (_, i) => row[i] ?? ''))
}

async function workbook(bytes) {
  const xml = archive(bytes)
  const book = await xml('xl/workbook.xml')
  const relationships = await xml('xl/_rels/workbook.xml.rels')
  const use1904 = /^(1|true)$/i.test(attr(first(book,'workbookPr'),'date1904'))
  const byId = new Map(), byType = new Map()
  for (const rel of all(relationships, 'Relationship')) {
    if (attr(rel,'TargetMode') === 'External') continue
    const type = attr(rel,'Type')?.split('/').pop()
    const target = attr(rel,'Target')
    if (!target || !['worksheet','styles','sharedStrings'].includes(type)) continue
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//,'')
    if (type === 'worksheet') byId.set(attr(rel,'Id'), path)
    else byType.set(type, path)
  }
  const strings = Array.from(all(await xml(byType.get('sharedStrings') || 'xl/sharedStrings.xml', true), 'si'), richText)
  const styles = formats(await xml(byType.get('styles') || 'xl/styles.xml', true))
  for (const sheet of all(book, 'sheet')) {
    if (['hidden','veryHidden'].includes(attr(sheet,'state'))) continue
    const path = byId.get(sheet.getAttributeNS(ridNS, 'id') || attr(sheet,'r:id'))
    if (!path) continue
    const rows = sheetRows(await xml(path), strings, styles, use1904)
    if (rows.length >= 2) return rows
  }
  fail('没有可用的 Excel 工作表。请确认可见工作表中包含表头和数据。')
}
