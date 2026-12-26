import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recordReader} from '../monitor/records.js';
const base={user:'u',workspace:'a',id:'project',from:'2026-01-01',to:'2026-01-05',archive:true};
test('overlapping reads share pages, views reuse them and refresh invalidates them',async()=>{
  let clock=0;
  const calls=[];
  const c=recordReader(async path=>{
    calls.push(path);
    assert.match(path,/compact=1/);
    return path.includes('before=3')?{tasks:[{seq:2}]}:{tasks:[{seq:3}],before:3};
  },()=>clock);
  const [a,b]=await Promise.all([c.read(base),c.read(base)]);
  assert.deepEqual(a.map(t=>t.seq),[3,2]);
  assert.equal(a,b);
  assert.equal(await c.read(base),a);assert.equal(calls.length,2);
  c.clear();await c.read(base);assert.equal(calls.length,4);
  clock+=301000;await c.read(base);assert.equal(calls.length,6);
  for(const key of ['user','workspace','id','from','to'])await c.read({...base,[key]:'different'});
  assert.equal(calls.length,16);
});
test('obsolete responses and failures do not contaminate the next scope',async()=>{
  let release,tries=0;
  const c=recordReader(async()=>{
    if(++tries===1)return await new Promise(resolve=>release=resolve);
    if(tries===2)throw Error('offline');
    return {tasks:[{seq:7}]};
  });
  const first=c.read(base);c.clear();
  await assert.rejects(c.read(base),/offline/);
  assert.deepEqual(await c.read(base),[{seq:7}]);
  release({tasks:[{seq:9}]});assert.deepEqual(await first,[]);
  assert.deepEqual(await c.read(base),[{seq:7}]);assert.equal(tries,3);
});
test('large entry hydration retains the full text and exact source order',async()=>{
  const c=recordReader(async path=>path.startsWith('/tasks/')?{raw:{answer:'原文',refs:[{title:'出处'}]}}:{tasks:[{large:1,id:'abc'}]});
  const [r]=await c.read(base);assert.equal(r.answer,'原文');assert.deepEqual(r.refs,[{title:'出处'}]);
});
import {routeFor,reportLink} from '../monitor/report-route.js';
test('report links restore date and channel inside a workspace, never select an inaccessible project',()=>{
  const s={id:'import-123',platform:'doubao',from:'2026-12-01',to:'2026-12-05'};
  const projects=[{...s,platforms:['doubao']}],url=reportLink(s);
  assert.deepEqual(routeFor(url,projects),s);
  assert.equal(routeFor(url,[]).unavailable,true);
  assert.deepEqual(routeFor('?report=import-123&from=bad&to=2026-02-29&platform=unknown',projects),{id:s.id,platform:''});
});
