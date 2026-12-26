// Keep deliberate mappings and specialist recommendations, augment ordinary tables.
import {recommend} from './recommend.mjs'
import {editions,editionReport,filmProject,filmReason,prepare} from './prints/edition.mjs'
import {matrix} from './prints/ink.mjs'
const specialist=new Set(['sector-swarm','single-swarm','connected-scatter','activity-swarm','geo-bubbles',
  'population-pyramid','rate-paths','spread-area','curve-trails','flow-network','force-clusters'])
export const examples=[...editions].map(([demo,t])=>({
  demo,rows:t.rows,title:t.title,name:t.name,source:'示例数据',duration:14
}))
export function recommendVideo(input,overrides={},preferred){
  const result=recommend(input,overrides)
  if(Object.keys(overrides).length)return result
  const movies=editionReport(input)
  const selected=editions.get(preferred)
  if(selected){
    const data=matrix(input)
    prepare(selected,data)
    const project=filmProject(selected,data,{source:'',title:data[0].slice(1,4).join('、').slice(0,64)})
    movies.unshift({id:preferred,project,title:selected.name,reason:filmReason(selected)})
  }
  if(!movies.length)return result
  const atlas=result.choices
  const top=atlas[0]?.id,kind=movies[0].id
  const explicit=/^film-(priority|pareto|radar|treemap|splitPie|profile|matrix|mirror|pyramid|funnel(Rate)?|waterfall|gauge|tracks|people|dual|target|rangeLine|venn|rings|pieGrid)$/.test(kind)
  const specialized=specialist.has(top)||top==='scatter-trails'&&result.summary.timeCount>1
  const keep=top&&!selected&&(preferred||!explicit&&(specialized||result.summary.timeCount>1))
  const list=keep?[...atlas,...movies]:[...movies,...atlas]
  result.choices=list.filter((v,i)=>list.findIndex(w=>w.id===v.id)===i)
  if(!keep){
    const main=movies[0]
    const {frames}=prepare(editions.get(main.id),main.project.data)
    result.summary.timeCount=frames.length>1?frames.length:0
    result.summary.entityCount=0
    result.warnings=[]
  }
  return result
}
