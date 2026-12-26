// Only initial, read-only workspace and history requests may be retried.
// A write with an uncertain outcome must never be replayed.
export async function monitorRequest(path,body,workspace,send=fetch){
  const read=body===undefined;
  const history=read && /^\/projects\/[^/]+\/tasks\?/.test(path);
  const bootstrap=read && path==='/auth/me?projects=1';
  const url=new URL('https://monitor-api.eco-geo.org'+path);
  const headers={};
  if(!read)headers['Content-Type']='application/json';
  if(workspace&&!path.startsWith('/auth/me')){
    // The server still matches the requested workspace to the signed-in
    // session. A simple GET saves an OPTIONS round trip on every cursor.
    if(history)url.searchParams.set('workspace',workspace);
    else headers['X-Workspace-Id']=workspace;
  }
  const options={headers,credentials:'include',cache:'no-store',method:read?'GET':'POST',body:JSON.stringify(body)};
  for(let attempt=0;;attempt++){
    const retry=!attempt&&(bootstrap||history);
    const controller=new AbortController();
    const timer=(bootstrap||history)?setTimeout(()=>controller.abort(),retry?(bootstrap?4500:12000):25000):null;
    try{
      const response=await send(url,{...options,signal:controller.signal});
      if(!retry||![502,503,504].includes(response.status)){
        const data=await response.json().catch(error=>{
          if(!(error instanceof SyntaxError))throw error;
          return {error:'服务暂时没有返回，请检查任务状态'};
        });
        return {response,data};
      }
      await response.body?.cancel();
    }catch{
      if(!retry)throw Error('连接暂不可用，请稍后刷新。');
    }finally{clearTimeout(timer);}
    await new Promise(resolve=>setTimeout(resolve,180));
  }
}
