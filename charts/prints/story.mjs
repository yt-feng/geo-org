// Choose observations before rendering. Seeking never depends on past frames.
import {num,f} from './ink.mjs'
import {dimensionsFor,prepare,editions} from './edition.mjs'
import {readings} from './readings.mjs'

const bound=x=>Math.max(0,Math.min(1,x))
const pctTypes=new Set(['people','donuts','tracks','gauge','rings'])
const cleanNumber=v=>/^(?:NA|#?N\/A)$/i.test(v)?null:num(v)
const isPair=id=>id==='priority'||id==='matrix'
function facts(id,head,frames){
  const keys=dimensionsFor(id),items=frames[0].rows,candidates=[]
  const quadrants=isPair(id)?frames.map(({rows})=>{
    const avg=j=>rows.reduce((s,r)=>s+num(r[j]),0)/rows.length
    const x=avg(1),y=avg(2)
    return rows.map(r=>({left:num(r[1])<x,above:num(r[2])>=y}))
  }):null
  for(let col=keys;col<head.length;col++){
    const values=frames.map(frame=>frame.rows.map(row=>cleanNumber(row[col])))
    const pool=values.flat().filter(Number.isFinite)
    if(!pool.length)continue
    const width=Math.max(...pool)-Math.min(...pool)
    if(!width)continue
    const percent=pctTypes.has(id)||(id==='pieGrid'&&col===1)||
      frames.some(frame=>frame.rows.some(r=>/[%％]$/.test(r[col])))
    const show=v=>percent?f(100*v)+'%':f(v)
    // Compare changes within one column only. Never add unlike measures.
    const leader=values.map(batch=>{
      if(batch.includes(null))return -1
      const high=Math.max(...batch)
      return batch.indexOf(high)===batch.lastIndexOf(high)?batch.indexOf(high):-1
    })
    for(let index=1;index<frames.length;index++){
      for(let row=0;row<items.length;row++){
        const a=values[index-1][row],b=values[index][row],z=values[index-2]?.[row]
        if(a===null||b===null||a===b)continue
        const previous=show(a),current=show(b)
        if(previous===current)continue
        let kind='change',verb=b>a?'上升':'下降',bonus=0
        if(quadrants&&col<=2){
          const before=quadrants[index-1][row],now=quadrants[index][row]
          const was=before.left&&before.above,active=now.left&&now.above
          const crossed=col===1?before.left!==now.left:before.above!==now.above
          if(was!==active&&crossed){
            kind='quadrant';bonus=active?1.6:1.4
            const mean=frames[index].rows.reduce((s,r)=>s+num(r[col]),0)/items.length
            verb=b===mean?'等于均值':b>mean?'高于均值':'低于均值'
          }
        }
        if(id==='target'&&col===2){
          const was=num(frames[index-1].rows[row][1]),now=num(frames[index].rows[row][1])
          if((a<was)!==(b<now)){
            kind='target';verb=b<now?'低于目标':'达到目标';bonus=1.3
          }
        }
        if(!bonus&&a*b<0){
          kind='cross';verb=b>0?'转正':'转负';bonus=1
        }else if(!bonus&&Number.isFinite(z)&&(a-z)*(b-a)<0&&show(z)!==previous){
          kind='turn';verb=b>a?'由降转升':'由升转降';bonus=.64
        }else if(!bonus&&leader[index]===row&&leader[index-1]!==row&&leader[index-1]>=0&&
          items.length>1&&b>a&&show(Math.max(...values[index].filter((_,k)=>k!==row)))!==current){
          kind='lead';verb='升至首位';bonus=.8
        }
        const name=items[row].slice(0,keys).join(' / '),metric=head[col]
        const delta=b-a
        const diff=(delta>0?'+':'−')+f(Math.abs(delta)*(percent?100:1))+(percent?' 个百分点':'')
        const description=name+' · '+metric+verb+'　'+previous+' → '+current
        const detail=frames[index-1].time+' 为 '+previous+'，变化 '+diff
        const weight=isPair(id)&&col===3 ? .45 : 1
        candidates.push({index,row,col,name,metric,kind,verb,description,current,previous,detail,
          score:weight*(bonus+Math.abs(delta)/width),time:frames[index].time})
      }
    }
  }
  return candidates
}

// Reserve a closing observation, then reward coverage across subjects and
// periods. Limit the number of holds by available reading time.
function choose(candidates,last,duration){
  const selected=[],limit=Math.min(6,Math.max(1,Math.floor(duration/3)))
  const gap=Math.max(1,Math.ceil(last*1.25/duration))
  for(let k=0;k<limit;k++){
    let best,high=-Infinity
    for(const item of candidates){
      if(selected.some(d=>Math.abs(d.index-item.index)<gap))continue
      let score=item.score
      if(k===0&&item.index===last)score+=3
      if(selected.some(d=>d.row===item.row))score*=.74
      if(selected.some(d=>d.kind===item.kind))score-=.16
      if(score>high){best=item;high=score}
    }
    if(!best)break
    selected.push(best)
  }
  return selected.sort((a,b)=>a.index-b.index)
}

export function editionStory(project,setup){
  const template=editions.get(project.templateId)
  const {head,frames}=setup||prepare(template,project.data)
  const id=template.id,last=frames.length-1
  const duration=project.duration||14
  const enabled=project.options?.narrate!==false
  if(!last){
    const list=enabled?readings(id,head,frames[0].rows).map(({t,label},index)=>({
      index,kind:'stage',time:'',description:label,p:.025+.91*t
    })):[]
    return {list,series:false,at:p=>({t:p>=.935?1:bound((p-.025)/.91)})}
  }
  const beats=enabled?choose(facts(id,head,frames),last,duration):[]
  const hold=Math.min(1.52/duration,.38/(beats.length||1))
  const run=.91-hold*beats.length
  const list=beats.map((d,k)=>{
    const start=.025+run*d.index/last+k*hold
    return {...d,start,end:start+hold,p:start+.5*hold}
  })

  function at(p){
    let elapsed=p-.025
    for(const event of list){
      if(p<event.start){
        return {t:bound(elapsed/run),focus:event.row,next:event}
      }
      if(p<=event.end||event.index===last){
        const fade=Math.min(.16/duration,hold*.20)
        const alpha=bound(Math.min(p-event.start,event.index===last?1:event.end-p)/fade)
        return {t:event.index/last,event,alpha,focus:event.row}
      }
      elapsed-=hold
    }
    return {t:bound(elapsed/run)}
  }
  return {list,series:true,at}
}
