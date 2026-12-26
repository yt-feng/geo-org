// Keep deliberate mappings and specialist recommendations, augment ordinary tables.
import {recommend} from './recommend.mjs'
import {editions,filmProject,filmReason,prepare} from './prints/edition.mjs'
import {matrix} from './prints/ink.mjs'
import {rankVideo} from './fit.mjs'
export const examples=[...editions].map(([demo,t])=>({
  demo,rows:t.rows,title:t.title,name:t.name,source:'示例数据',duration:14
}))
export function recommendVideo(input,overrides={},preferred){
  const result=recommend(input,overrides)
  if(Object.keys(overrides).length)return result
  const data=matrix(input)
  result.choices=rankVideo(data,result,preferred)
  const selected=editions.get(preferred)
  if(selected){
    const project=filmProject(selected,data,{source:'',title:data[0].slice(1,4).join('、').slice(0,64)})
    const reason=result.choices.find(c=>c.id===preferred)?.reason||filmReason(selected)
    result.choices=[{id:preferred,project,title:selected.name,reason},...result.choices.filter(c=>c.id!==preferred)]
  }
  const main=result.choices[0]
  if(editions.has(main?.id)){
    const {frames}=prepare(editions.get(main.id),main.project.data)
    const wide=main.project.data[0][0]===result.mapping.time&&!['film-treemap','film-sunburst'].includes(main.id)
    result.summary.timeCount=frames.length>1?frames.length:wide?frames[0].rows.length:0
    result.summary.entityCount=frames.length>1?frames[0].rows.length:wide?main.project.data[0].length-1:0
    result.warnings=result.warnings.filter(w=>/币种|百分号|完整构成/.test(w))
  }
  if(!main&&!result.warnings.length)result.warnings.push('没有可安全共用刻度的字段，请在「字段」中选定一列指标。')
  return result
}
