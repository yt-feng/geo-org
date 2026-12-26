import {timeline,compact} from './events.mjs'

function axis(values,log=false){
  const scale=log?Math.log10:v=>v
  const lo=scale(Math.min(...values)),hi=scale(Math.max(...values)),span=hi-lo||1
  const a=lo===hi?lo-span/2:lo,b=lo===hi?hi+span/2:hi
  const unit=10**Math.floor(Math.log10(span/5))
  const step=unit*([1,2,2.5,5,10].find(x=>x*unit>=span/5)||10)
  let ticks=Array.from({length:7},(_,i)=>(i+Math.ceil(a/step))*step).filter(v=>v<=b)
  if(log)ticks=(span>1.5?Array.from({length:Math.ceil(span)+1},(_,i)=>Math.ceil(a)+i)
    .filter(v=>v<=b).filter((v,i)=>i%Math.ceil(span/6)===0):ticks).map(v=>10**v)
  return {ticks,ratio:v=>(scale(v)-a)/(b-a)}
}
export function points(project){
  const {data,templateId,options:o={}}=project
  const connected=templateId==='connected-scatter'
  const log=o.xScale==='log', sized=!connected&&data.every(d=>d.size!=null)
  const x=axis(data.map(d=>d.x),log),y=axis(data.map(d=>d.y))
  const {rows,times}=timeline(data),last=times.length-1
  const frames=rows.map(ds=>new Map(ds.map(d=>[d.entity,d])))
  const groups=[...new Set(data.map(d=>d.group).filter(Boolean))]
  const names=[...new Set(data.map(d=>d.entity))]
  const legend=groups.length>0&&groups.length<=7&&!connected
  const colors=new Map((legend?groups:names).map((n,i)=>[n,i]))
  const peak=Math.max(...data.map(d=>d.size||0))||1
  const focus=o.focusEntity
  return (ctx,p,s)=>{
    const {L,R,T,B,W,ink,grid,accent,soft,palette,bg,text,line,u}=s
    const cursor=u*last,i=Math.floor(cursor+1e-9),j=Math.min(i+1,last),t=Math.max(0,cursor-i)
    const maxRadius=sized?47:13
    const left=L+98,right=R-20,top=T+89,bottom=B-60
    const X=v=>left+maxRadius+(right-left-2*maxRadius)*x.ratio(v)
    const Y=v=>bottom-maxRadius-(bottom-top-2*maxRadius)*y.ratio(v)
    function dot(a,b,r,c,edge=c,weight=2){
      ctx.beginPath();ctx.arc(a,b,r,0,2*Math.PI);ctx.fillStyle=c;ctx.fill()
      ctx.strokeStyle=edge;ctx.lineWidth=weight;ctx.stroke()
    }
    text(o.yLabel||'Y',L,T+18,24,ink,'left',600,W*.49)
    text((o.xLabel||'X')+(log?' · 对数轴':''),R,T+18,24,ink,'right',600,W*.49)
    if(legend)groups.forEach((g,k)=>{
      const step=Math.min(W*(sized ? .65 : 1)/groups.length,174)
      dot(L+9+k*step,T+61,8,palette[k])
      text(g,L+28+k*step,T+61,21,soft,'left',500,step-34)
    })
    if(sized){
      const v=10**Math.floor(Math.log10(peak*.17)),r=maxRadius*Math.sqrt(v/peak)
      dot(R-W*.27,T+60,r,bg,soft,1.5)
      text(compact(v)+' · '+(o.sizeLabel||'规模'),R,T+60,21,soft,'right',500,W*.235)
    }
    for(const v of x.ticks){
      line(X(v),top,X(v),bottom,grid,1.4)
      text(compact(v),X(v),bottom+34,22,soft,'center',400,(right-left)/6)
    }
    for(const v of y.ticks){
      line(left,Y(v),right,Y(v),grid,1.4)
      text(compact(v),left-14,Y(v),23,soft,'right',400,84)
    }
    if(o.threshold!=null&&Y(o.threshold)>=top&&Y(o.threshold)<=bottom)
      line(left,Y(o.threshold),right,Y(o.threshold),accent,2,[9,7])
    const live=[]
    for(const name of names){
      const a=frames[i].get(name),b=frames[j].get(name)
      if(!a&&!b)continue
      const d=a||b,e=b||a,fade=(!last?Math.min(1,p*3):a&&b?1:a?1-t:t)
      if(fade<=0)continue
      const px=X(d.x)+(X(e.x)-X(d.x))*t,py=Y(d.y)+(Y(e.y)-Y(d.y))*t
      const r=sized?maxRadius*Math.sqrt((d.size+(e.size-d.size)*t)/peak):connected?10:13
      const c=name===focus?accent:palette[(colors.get(legend?d.group:name)||0)%palette.length]
      const dim=focus&&name!==focus
      ctx.globalAlpha=fade*(dim?.28:1)
      if(a&&(connected||name===focus||names.length<=12)){
        let prev=[px,py]
        for(let k=i;k>=0;k--){
          const v=frames[k].get(name)
          if(!v)break
          const q=[X(v.x),Y(v.y)]
          line(...prev,...q,c+(connected?'cf':'70'),connected?4:2.5)
          if(connected)dot(...q,k?4:7,bg,c,2.5)
          prev=q
        }
      }
      if(r>0)live.push({name,px,py,r,c,fade,dim})
    }
    live.sort((a,b)=>b.r-a.r)
    for(const {px,py,r,c,fade,dim,name} of live){
      ctx.globalAlpha=fade*(dim?.42:1)
      dot(px,py,r,c+(sized?'ba':'ff'),connected?bg:c,2.5)
      if(name===focus)dot(px,py,r+6,'transparent',accent,2)
    }
    const labels=[]
    for(const d of live.sort((a,b)=>Number(b.name===focus)-Number(a.name===focus))){
      const {name,px,py,r,fade}=d
      if(labels.length>=7||fade<.6||(focus&&name!==focus&&names.length>6))continue
      const x=Math.max(left+58,Math.min(right-58,px))
      const y=[py-r-22,py+r+22].find(q=>q>=top&&q<bottom-9&&
        !labels.some(g=>Math.abs(g.x-x)<135&&Math.abs(g.y-q)<31)&&
        !live.some(g=>g!==d&&Math.abs(g.px-x)<55+g.r&&Math.abs(g.py-q)<12+g.r))
      if(y==null)continue
      ctx.globalAlpha=fade
      text(name,x,y,23,name===focus?accent:ink,'center',600,128)
      labels.push({x,y})
    }
    ctx.globalAlpha=1
    return connected?'空心点为历史观测，实心点为当前坐标':sized?'气泡面积表示'+(o.sizeLabel||'规模'):'每个点代表一个对象'
  }
}
