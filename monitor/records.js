// One user, workspace, project and date span at a time. No persistent storage.
export function recordReader(api,clock=Date.now) {
  let saved;
  function clear(){saved=undefined;}
  async function read({id,user,workspace,from,to,archive},progress=()=>{}){
    const key=JSON.stringify([user,workspace,id,from,to]);
    if(saved?.key===key && clock()<saved.expires){
      saved.progress=progress;
      progress(saved.count);
      return saved.pending;
    }
    const entry=saved={key,expires:Infinity,progress,count:0};
    const pending=(async()=>{
      const rows=[];
      const url='/projects/'+encodeURIComponent(id)+'/tasks?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to)+'&compact=1';
      let cursor=null;
      do{
        const page=await api(url+(cursor?'&before='+cursor:''));
        if(saved!==entry)return [];
        if(page.before && cursor && Number(page.before)>=Number(cursor))throw Error('读取历史记录时页码重复，请刷新。');
        rows.push(...page.tasks);
        cursor=page.before;
        entry.count=rows.length;
        entry.progress(entry.count);
      }while(cursor);
      const large=rows.filter(r=>r.large);
      const hydrate=async()=>{
        while(large.length && saved===entry){
          const row=large.pop(),{task,raw}=await api('/tasks/'+encodeURIComponent(row.id));
          const answer=raw?.answer||raw?.raw_result?.rawContent||task?.answer;
          const refs=raw?.raw_result?.references||raw?.refs||task?.refs;
          if(answer||refs){row.answer=answer||row.answer;row.refs=refs||row.refs;row.large=0;}
        }
      };
      await Promise.all(Array.from({length:Math.min(3,large.length)},hydrate));
      entry.expires=clock()+(archive?300000:30000);
      return saved===entry?rows:[];
    })();
    entry.pending=pending;
    try{return await pending;}catch(error){if(saved===entry)clear();throw error;}
  }
  return {read,clear};
}
