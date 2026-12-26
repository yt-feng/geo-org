import assert from 'node:assert/strict'
import test from 'node:test'
import {spawnSync} from 'node:child_process'
import {crc32, deflateRawSync} from 'node:zlib'
import {parseText, readFile} from '../charts/import.mjs'

test('quoted CSV, pasted Excel, semicolons, decimal commas and Unicode', () => {
  assert.deepEqual(parseText('\ufeff名称,金额\r\n"上海,中国","1,200"\r\n"多行\n""示例""",50\n'),
    [['名称','金额'],['上海,中国','1,200'],['多行\n"示例"','50']])
  assert.deepEqual(parseText('year\tcompany\tvisits\n1999\tA, B\t21\n'),
    [['year','company','visits'],['1999','A, B','21']])
  assert.deepEqual(parseText('year;growth\n2000;1,2\n2001;2,3'),
    [['year','growth'],['2000','1,2'],['2001','2,3']])
  assert.deepEqual(parseText('地区，人数\n广东，32'), [['地区','人数'],['广东','32']])
  assert.deepEqual(parseText('metric\n20\n25'), [['metric'],['20'],['25']])
})

test('UTF-16 BOM and GB18030 files', async () => {
  const values = [['年份','值'],['2024','20']]
  assert.deepEqual(await readFile(new File([Buffer.from('\ufeff年份\t值\n2024\t20','utf16le')], 'x.tsv')), values)
  assert.deepEqual(await readFile(new File([Buffer.from('c4eab7dd2cd6b50a323032342c3230','hex')], 'x.csv')), values)
})

test('object JSON and delimited errors give actionable messages', async () => {
  assert.deepEqual(parseText(' [ {"x": 0, "y": null} ]'), [{x:0,y:null}])
  assert.deepEqual(parseText('{"data":[["a"],[1]]}'), [['a'],[1]])
  assert.throws(() => parseText('[{"x":{"y":1}}]'), /嵌套/)
  assert.throws(() => parseText('a,b\n1,2,3'), /分隔符/)
  assert.throws(() => parseText('a,b\n"1,2'), /双引号/)
  assert.throws(() => parseText('a,b\n'), /数据/)
  assert.throws(() => parseText('a,'.repeat(257)), /过大/)
  await assert.rejects(readFile({size:6*1024*1024, arrayBuffer(){}}), /5 MB/)
  await assert.rejects(readFile(new File(['bad'], 'bad.xlsx')), /损坏/)
  await assert.rejects(readFile(new File([], 'old.xls')), /另存/)
})

// Build tiny in-memory ZIPs with valid deflate streams, CRCs, central directory and offsets.
function zip(entries) {
  const data = [], directory = []
  let offset = 0
  for (const [filename, text] of Object.entries(entries)) {
    const name = Buffer.from(filename), raw = Buffer.from(text), dataBytes = deflateRawSync(raw)
    const local = Buffer.alloc(30), dir = Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(8,8)
    local.writeUInt32LE(crc32(raw),14)
    local.writeUInt32LE(dataBytes.length,18)
    local.writeUInt32LE(raw.length,22)
    local.writeUInt16LE(name.length,26)
    dir.writeUInt32LE(0x02014b50)
    local.copy(dir,6,4,30)
    dir.writeUInt32LE(offset,42)
    data.push(local,name,dataBytes)
    directory.push(dir,name)
    offset += local.length + name.length + dataBytes.length
  }
  const end = Buffer.alloc(22), central = Buffer.concat(directory)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(directory.length/2,8)
  end.writeUInt16LE(directory.length/2,10)
  end.writeUInt32LE(central.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...data,central,end])
}

// Node has no DOMParser. Use ElementTree on stdin for just the DOM methods exercised by the importer.
class TestParser {
  parseFromString(source) {
    const result = spawnSync('python3', ['-c',
      'import json, sys, xml.etree.ElementTree as ET\n' +
      'def node(el): return [el.tag,el.attrib,el.text,[node(c) for c in el]]\n' +
      'print(json.dumps(node(ET.fromstring(sys.stdin.read()))))'
    ], {input:source, encoding:'utf8'})
    assert.equal(result.status,0, result.stderr)
    function build([name,attrs,text,nodes]) {
      const children = nodes.map(build)
      return {name:name.split('}').pop(), textContent:text || '',
        getAttribute:key => attrs[key] ?? null,
        getAttributeNS:(ns,key) => attrs['{'+ns+'}'+key] ?? null,
        getElementsByTagNameNS(ns,tag) {
          return children.flatMap(c => [...(c.name === tag ? [c] : []),...c.getElementsByTagNameNS(ns,tag)])
        }}
    }
    return build(['#document',{},'', [JSON.parse(result.stdout)]])
  }
}

test('XLSX skips blank and hidden sheets, decodes sparse, styled, rich text and cached cells', async t => {
  if (!globalThis.DOMParser) {
    globalThis.DOMParser = TestParser
    t.after(() => { delete globalThis.DOMParser })
  }
  const entries = {
    'xl/workbook.xml': '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet r:id="r0" state="hidden"/><sheet r:id="r1"/><sheet r:id="r2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Type="rel/worksheet" Id="r0" Target="ignored.xml"/><Relationship Type="rel/worksheet" Id="r1" Target="worksheets/empty.xml"/><Relationship Type="rel/worksheet" Id="r2" Target="/xl/worksheets/data.xml"/></Relationships>',
    'xl/worksheets/empty.xml': '<worksheet><sheetData/></worksheet>',
    'xl/sharedStrings.xml': '<sst><si><r><t>日</t></r><r><t>期</t></r></si></sst>',
    'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="yyyy/mm/dd"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="9"/></cellXfs></styleSheet>',
    'xl/worksheets/data.xml': '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>名</t></is></c><c r="C1" t="str"><v>增长</v></c></row><row><c r="A2" s="1"><v>45292</v></c><c r="C2" s="2" t="n"><f>1/8</f><v>0.125</v></c></row></sheetData></worksheet>'
  }
  const file = bytes => new File([bytes], 'sheet.xlsx')
  assert.deepEqual(await readFile(file(zip(entries))), [['日期','名','增长'],['2024-01-01','','12.5%']])
  const corrupt = zip(entries)
  corrupt.writeUInt32LE(20 * 1024 * 1024, corrupt.readUInt32LE(corrupt.length - 6) + 24)
  await assert.rejects(readFile(file(corrupt)), /解压后/)
})
