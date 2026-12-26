import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {libraryMarkup,bindLibrary} from '../monitor/library.js';

const project = {
  name:'山屿', questions:['通勤怎么选？','出差怎么选？','还有其他候选吗？'],
  platforms:['qianwen','deepseek'], source:'private-provider-label'
};

function pack(rows, extra={}) {
  const html = libraryMarkup({project, rows, ...extra});
  const match = html.match(/^<template data-geo-library>([^<>]*)<\/template>$/);
  assert.ok(match,'library markup must contain only inert, escaped JSON');
  return JSON.parse(match[1]);
}

test('one inert text node preserves the original answer, even on a second HTML parse',()=>{
  const malicious = '</template><script>alert("bad")</script><img src=x onerror=alert(1)> &lt;a&gt; \u2028 \u2029';
  const row = {query:malicious,answer:'  '+malicious+'\n正文\n ',order:[malicious],
    refs:[{title:malicious,snippet:malicious,url:'javascript:alert(1)'}],
    provider:'not-public',sourceId:123,remote:'secret-id',session:'secret-session'};
  const html = libraryMarkup({project,rows:[row]});
  assert.doesNotMatch(html,/<script|<img|&lt;|javascript:|private-provider-label|not-public|secret-id|secret-session|sourceId/);
  const encoded = pack([row]), first = encoded.rows[0];
  assert.equal(first.answer,row.answer);
  assert.equal(first.refs[0].title,malicious);
  assert.equal(first.refs[0].snippet,malicious);
  assert.equal(encoded.questions[first.q],malicious.trim());
  assert.equal(first.refs[0].url,undefined);
});

test('boolean observations take priority and a missing rank stays missing',()=>{
  const rows = [
    {kind:'import',mentioned:false,answer:'山屿。',order:['山屿'],disagrees:true},
    {kind:'import',mentioned:true,summary:'摘要',rank:null},
    {kind:'import',mentioned:true,rank:3},
    {kind:'import',mentioned:null,rank:0},
    {kind:'import',mentioned:null,summary:'未标记的摘要'},
    {kind:'import',mentioned:null,answer:'原文',order:[]},
    {kind:'manual',status:'succeeded',answer:'山屿。',order:['其他品牌','山屿']},
    {kind:'manual',status:'succeeded',answer:'空白品牌。',order:[]},
    {kind:'manual',status:'failed',answer:'',order:[]},
    {kind:'import',mentioned:true,basis:'text',answer:'山屿。',order:['山屿']}
  ];
  const payload = pack(rows);
  assert.deepEqual(payload.rows.map(r=>r.state),['no','mentions','mentions','gaps','gaps','unknown','mentions','no','gaps','mentions']);
  assert.deepEqual(payload.rows.map(r=>r.rank),[null,null,3,null,null,null,null,null,null,null]);
  assert.equal(payload.rows[0].disagrees,true);
  assert.equal(payload.rows[1].summary,'摘要');
  assert.equal(payload.rows[1].answer,'');
  assert.equal(payload.rows[1].basis,'official');
  assert.equal(payload.rows[9].basis,'text');
});

test('question links retain project numbering and direct links address the original row index',()=>{
  const rows = [
    {query:'出差怎么选？',platform:'deepseek',day:'2026-02-20',layer:'L1'},
    {query:'通勤怎么选？',platform:'qianwen',day:'2026-02-18',layer:'L2'},
    {query:'自定义问法',platform:'custom',day:'2026-02-19',layer:'L3'}
  ];
  const packed = pack(rows);
  assert.deepEqual(packed.questions,[...project.questions,rows[2].query]);
  assert.deepEqual(packed.rows.map(r=>[r.q,r.p,r.d]),[[1,1,'2026-02-20'],[0,0,'2026-02-18'],[3,2,'2026-02-19']]);
  assert.deepEqual(packed.channels,['千问','DeepSeek','custom']);
  const scoped = pack([rows[0]],{platforms:['deepseek']});
  assert.deepEqual(scoped.platforms,['deepseek']);
  assert.equal(scoped.rows[0].q,1);
  assert.equal(pack([]).rows.length,0);
});

test('source order, repeats and three citation states survive, unsafe or signed URLs do not',()=>{
  const link = 'https://example.test/a?x=1&y=2';
  const refs = [
    {url:link,cited:true,rank:3}, {url:link,cited:false}, {domain:'example.test',cited:null},
    ...['file:///x','data:text/html,abc','//example.test/','https://user:pass@example.test/',
      'https://example.test/?token=hidden','https://example.test/?X-Amz-Signature=hidden',
      'https://example.test/#access_token=hidden','https://example.test/#path?accessToken=hidden',
      'http://bad host.test/'].map(url=>({url,title:'保留题名'}))
  ];
  const result = pack([{refs}]).rows[0].refs;
  assert.equal(result.length,refs.length);
  assert.deepEqual(result.slice(0,3).map(r=>r.cited),[true,false,undefined]);
  assert.deepEqual(result.slice(0,2).map(r=>r.url),[link,link]);
  assert.equal(result[0].rank,3);
  assert.ok(result.slice(3).every(r=>!r.url && r.title==='保留题名'));
});

test('offline binder serializes independently and does not decode or create a modal until requested',()=>{
  const source = bindLibrary.toString();
  assert.doesNotMatch(source,/<\/script|fetch\(|import\(|onclick=|new Function/i);
  const offline = runInNewContext('('+source+')');
  const listeners = [];
  const article = {
    ownerDocument:{defaultView:{}},
    addEventListener(type,fn){assert.equal(type,'click');listeners.push(fn);},
    querySelector(){throw Error('eager parse');}
  };
  offline(article);
  bindLibrary(article);
  assert.equal(listeners.length,1);
  listeners[0]({target:{closest:()=>null}});
});
