// Run after creating production assets. No customer data or external requests.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {jsPDF} from 'jspdf';
import {reportBook} from '../monitor/book.js';
import {preparePdf,downloadPdf} from '../monitor/pdf.js';
const root=process.env.MONITOR_TEST_DIR||'_site/monitor';
const read=(file,format)=>readFileSync(root+'/'+file,format);
test('the production shell fetches a single versioned script and stylesheet',()=>{
  const page=read('index.html','utf8');
  const local=Array.from(page.matchAll(/(?:src|href)="\/monitor\/([^"]+\.(?:js|css))"/g),m=>m[1]);
  assert.equal(local.length,2);
  for(const path of local){
    assert.match(path,/^compiled\/\w+-[\w-]+\.(js|css)$/);
    const source=read(path,'utf8');
    assert.ok(source.length>10000);
    assert.doesNotMatch(source,/max[ _-]?aeo/i);
  }
  assert.doesNotMatch(page,/modulepreload|\.ttf/);
});
test('shared font preload, vector download, and full font fallback for uncommon names',async()=>{
  const calls=[],saved=[];
  const original=globalThis.fetch;
  const Engine=function(opts){
    const doc=new jsPDF(opts);
    doc.save=name=>saved.push([name,doc.getNumberOfPages(),doc.output().includes('/FontFile2')]);
    return doc;
  };
  globalThis.jspdf={jsPDF:Engine};
  globalThis.fetch=async url=>{
    assert.ok(url.pathname.startsWith('/monitor/pdf-assets/'));
    const path=url.pathname.slice('/monitor/'.length);
    calls.push(path);
    return new Response(read(path));
  };
  try{
    const book=name=>reportBook({project:{name,questions:['早餐怎么选？'],platforms:['doubao'],category:'早餐',competitors:[]},tasks:[]});
    preparePdf();
    await downloadPdf(book('试验品牌'));
    await downloadPdf(book('试验品牌'));
    assert.deepEqual(calls,['pdf-assets/report-sc-v1.ttf']);
    await downloadPdf(book('試驗品牌'));
    assert.deepEqual(calls,['pdf-assets/report-sc-v1.ttf','pdf-assets/NotoSansSC.ttf']);
    assert.equal(saved.length,3);
    assert.ok(saved.every(([name,pages,embedded])=>name.includes('eco-geo.org')&&pages>=8&&embedded));
    await downloadPdf(book('试验品牌'),()=>false);
    assert.equal(saved.length,3);
  }finally{globalThis.fetch=original;delete globalThis.jspdf;}
});
