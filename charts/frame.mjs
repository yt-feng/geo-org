import {timeline,fraction,narrator} from './events.mjs'
const schemes={
  midnight:['#040607','#fafbfa','#bdc9cc','#303b3f','#f6bd50','#37b8ba','#ff806b','#83acee','#e2bf64','#b190e6','#91c983','#e28bb7','#55badd','#e39765','#a6abad','#78dbb7','#d5ca9a'],
  forest:['#07251f','#fcfbf2','#bed6c9','#305049','#ffe188','#60d5b1','#ee9988','#79bde6','#edbe5e','#b89bf9','#94d783','#fa9dc1','#73cbdd','#efac67','#afbec2','#8bdbba','#d5ca9a'],
  paper:['#fbfaf5','#12222a','#435565','#d3d9d7','#a34708','#007677','#b53524','#26569c','#956300','#7c4799','#4f731a','#9e3361','#157393','#b55b27','#56656e','#176d52','#8c602a']
}
const family='"Noto Sans CJK SC","PingFang SC","Microsoft YaHei",Arial,sans-serif'
export function frame(project,render){
  const bubble=['scatter-trails','force-clusters'].includes(project.templateId)
  const [base,ink,soft,grid,accent,...palette]=schemes[project.theme]||schemes.midnight
  const bg=bubble&&(!project.theme||project.theme==='midnight')?'#000000':base
  const {times}=timeline(project.data), notes=narrator(project)
  return (ctx,p)=>{
    const {width,height}=ctx.canvas,scale=Math.min(width,height)/1000
    const w=width/scale,h=height/scale,wide=w>1150,tall=h>1150
    const L=w*.055,R=w-L,T=tall?252:181,B=h-(tall?217:142),W=R-L,H=B-T
    const u=fraction(p),index=Math.floor(u*(times.length-1)+1e-9)
    ctx.save();ctx.scale(scale,scale)
    function rect(x,y,a,b,c){ctx.fillStyle=c;ctx.fillRect(x,y,a,b)}
    function line(x1,y1,x2,y2,color=grid,width=1,dash=[]){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash)
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()
      if(dash.length)ctx.setLineDash([])
    }
    function text(str,x,y,size,color=ink,align='left',weight=400,max=W){
      if(str==null||max<=0)return
      let s=String(str)
      ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color
      ctx.font=weight+' '+size+'px '+family
      const len=ctx.measureText(s).width
      if(len>max){
        const fs=Math.max(size*.72,size*max/len)
        ctx.font=weight+' '+fs+'px '+family
        if(len*.72>max*1.10){
          const chars=Array.from(s)
          let a=0,b=chars.length
          while(a<b){
            const m=Math.ceil((a+b)/2)
            if(ctx.measureText(chars.slice(0,m).join('')+'…').width<=max)a=m
            else b=m-1
          }
          s=chars.slice(0,a).join('')+'…'
        }
      }
      ctx.fillText(s,x,y,max)
    }
    rect(0,0,w,h,bg)
    const stage={w,h,L,R,T,B,W,H,tall,wide,bg,ink,soft,grid,accent,palette,text,line,rect,u,time:times[index],notes}
    ctx.save()
    const caption=render(ctx,p,stage)
    ctx.restore()
    if(bubble){ctx.restore();return}
    text(project.title,L,tall?98:62,wide?60:53,ink,'left',700)
    text(project.subtitle,L,T-53,wide?31:28,soft,'left',400,W*(stage.time? .68:1))
    text(stage.time,R,T-56,stage.time?.length>7?39:49,ink,'right',700,W*.305)
    const note=project.options?.narrate===false?'':notes.at(index)||caption
    if(note)text(note,L,B+(tall?85:53),wide?32:28,accent,'left',700,W)
    text(project.source,L,h-(tall?62:40),23,soft,'left',400,W-162)
    text('Eco GEO',R,h-(tall?62:40),26,ink,'right',700,146)
    ctx.restore()
  }
}
