import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monitorRequest} from '../monitor/transport.js';

test('the workspace travels on a simple credentialed history GET, with its cursor preserved',async()=>{
  const send=async(url,options)=>{
    assert.equal(url.origin,'https://monitor-api.eco-geo.org');
    assert.equal(url.searchParams.get('workspace'),'abc+42');
    assert.equal(url.searchParams.get('before'),'320');
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'include');
    assert.equal(options.cache,'no-store');
    assert.deepEqual(options.headers,{});
    return Response.json({tasks:[]});
  };
  const {data}=await monitorRequest('/projects/one/tasks?compact=1&before=320',undefined,'abc+42',send);
  assert.deepEqual(data,{tasks:[]});
});
test('only workspace startup and project read recover once from transient errors',async()=>{
  for(const path of ['/auth/me?projects=1','/projects/one/tasks?compact=1']){
    let calls=0;
    const {data}=await monitorRequest(path,undefined,'abc',async()=>{
      if(++calls===1){
        if(path.startsWith('/auth'))throw Error('disconnected');
        return new Response(null,{status:503});
      }
      return Response.json({ok:true});
    });
    assert.equal(data.ok,true);
    assert.equal(calls,2);
  }
  let total=0;
  await assert.rejects(monitorRequest('/auth/me?projects=1',undefined,null,async()=>{total++;throw Error('offline');}),/连接暂不可用/);
  assert.equal(total,2);
});
test('no resubmission of writes, login or collection, and no retries on permission errors',async()=>{
  for(const [path,body,status] of [['/auth/login',{},503],['/projects/one/run',{},502],['/projects/one/tasks?a=1',undefined,409],['/auth/me?projects=1',undefined,401],['/platforms',undefined,503]]){
    const calls=[];
    const {response}=await monitorRequest(path,body,'abc',async(url,options)=>{
      calls.push(options);return Response.json({error:'unavailable'},{status});
    });
    assert.equal(response.status,status);
    assert.equal(calls.length,1);
    if(body){
      assert.equal(calls[0].method,'POST');
      assert.equal(calls[0].headers['X-Workspace-Id'],'abc');
    }
  }
});
