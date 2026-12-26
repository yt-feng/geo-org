import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {jsPDF} from 'jspdf';
import {reportBook} from '../monitor/book.js';
import {makePdf} from '../monitor/pdf.js';
const font=readFileSync('node_modules/@expo-google-fonts/noto-sans-sc/400Regular/NotoSansSC_400Regular.ttf','latin1');
test('both deployments publish the lazy PDF resources after recreating the static site',()=>{
  const vercel=JSON.parse(readFileSync('vercel.json','utf8'));
  const pages=readFileSync('.github/workflows/pages.yml','utf8');
  for(const command of [vercel.buildCommand,pages]){
    const build=command.indexOf('scripts/build_site.py');
    const assets=command.indexOf('node monitor-tools/pdf_assets.mjs');
    const font=command.indexOf('monitor-tools/report_font.py');
    const bundle=command.indexOf('node monitor-tools/bundle.mjs');
    assert.ok(build>=0 && assets>build && font>assets && bundle>font);
  }
  const page=readFileSync('monitor/index.html','utf8');
  const preload=[...page.matchAll(/rel="modulepreload" href="\/monitor\/([^"]+)"/g)].map(m=>m[1]);
  const imports=[...readFileSync('monitor/app.js','utf8').matchAll(/from ['"]\.\/([^'"]+)['"]/g)].map(m=>m[1]);
  assert.deepEqual(preload.sort(),imports.sort());
  assert.doesNotMatch(page,/pdf-assets|jspdf|NotoSansSC/);
});
const project={name:'星云办公',category:'软件',platforms:['doubao','deepseek'],competitors:['协作品牌'],questions:['如何选择办公软件？','协作品牌能替代谁？','星云办公如何订阅？']};
test('download creates a searchable eight-chapter PDF with Chinese font and no external requests',()=>{
  const tasks=project.questions.map(query=>({query,day:'2026-01-02',platform:'doubao',kind:'manual',status:'succeeded',answer:'星云办公支持协作。'}));
  const book=reportBook({project,tasks});
  assert.equal(book.pages.length,8);
  const doc=makePdf(book,jsPDF,font);
  const b=Buffer.from(doc.output('arraybuffer')).toString('latin1');
  assert.match(b,/^%PDF-/);assert.match(b,/\/FontFile2/);assert.match(b,/\/ToUnicode/);
  assert.ok(doc.getNumberOfPages()>=8);assert.doesNotMatch(b,/NaN|Infinity|MaxAEO/i);
});
test('empty time spans and long question sets paginate without rendering invalid numbers',()=>{
  const q=Array.from({length:10},(_,i)=>'第'+i+'题'+('较长问题'.repeat(52)));
  const book=reportBook({project:{...project,questions:q},tasks:[]});
  const doc=makePdf(book,jsPDF,font);
  assert.ok(doc.getNumberOfPages()>8);assert.ok(doc.getNumberOfPages()<35);
  assert.doesNotMatch(doc.output(),/NaN|Infinity/);
});
