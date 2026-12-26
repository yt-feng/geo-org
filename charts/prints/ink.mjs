// Standalone SVG output. The studio, PNG download and hosted proofs share one drawing.
export const palettes={
  paper:{name:'松石',bg:'#ffffff',ink:'#132e32',muted:'#52696b',grid:'#dce5e4',
    c:['#08796f','#e57a41','#3d71ad','#9568a5','#75b1a7','#d1a338','#bb5264','#7991a0']},
  blue:{name:'靛蓝',bg:'#fcfcff',ink:'#182848',muted:'#50607c',grid:'#dae1ed',
    c:['#3659af','#dc674c','#1d908d','#9561a4','#83b1dc','#d39f32','#bf4871','#667895']},
  night:{name:'夜色',bg:'#112536',ink:'#f8f9f4',muted:'#b5c7d5',grid:'#395366',
    c:['#5ed4bd','#ff9a69','#79afff','#c397e7','#9fd8ef','#f4cc6e','#fa8caa','#809db0']}
}
export function check(ok,msg){if(!ok)throw Error(msg)}
export function num(value){
  const s=String(value??'').trim().replaceAll('，',',').replaceAll('％','%').replace(/^−/,'-')
  const n=Number(s.replaceAll(',','').replace(/%$/,''))/(s.endsWith('%')?100:1)
  check(/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(s)
    &&Number.isFinite(n)&&Math.abs(n)<=1e30,'请填写有效数字，可用千分位或百分号：'+(s.slice(0,28)||'空白格'))
  return n
}
const normal=new Intl.NumberFormat('en-US',{maximumSignificantDigits:4})
export function f(v){
  check(Number.isFinite(+v),'数值超出范围，请检查分母和单位。')
  return +v===0?'0':Math.abs(+v)>=1e10||Math.abs(+v)<.0001?Number(v).toExponential(2):normal.format(+v)
}
function esc(v){
  return String(v).replace(/[\u0000-\u001f\ufffe\uffff]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&apos;")
}
function point(n){
  check(Number.isFinite(+n),'无法计算位置，请检查数据范围。')
  return Math.round(n*1000)/1000
}
function fit(value,size,width){
  const chars=Array.from(String(value))
  const units=chars.map(c=>/[il. :,'|!]/.test(c)?.33:/[MW@#%]/.test(c)?.95:/[\x20-\x7e]/.test(c)?.64:1.04)
  let total=units.reduce((a,b)=>a+b,0)
  if(total*size<=width)return [value,size]
  size=Math.min(size,Math.max(13,Math.ceil(.76*size),Math.floor(width/total)))
  if(total*size<=width)return [value,size]
  while(chars.length&&(total+1)*size>width){chars.pop();total-=units.pop()}
  return [chars.join('')+'…',size]
}
export function matrix(data){
  if(Array.isArray(data[0]))return data
  const keys=[...new Set(data.flatMap(row=>Object.keys(row)))]
  return [keys,...data.map(row=>keys.map(k=>Object.hasOwn(row,k)?row[k]:''))]
}
export function limits(t){
  return {lo:t.min??1,hi:t.max??16,left:t.cols??t.rows[0].length,right:t.maxCols??t.rows[0].length}
}
export function render(t,data=t.rows,options={}){
  const {lo,hi,left,right}=limits(t)
  const [first,...rest]=data
  const range=(a,b)=>a===b?String(a):a+'–'+b
  check(rest.length>=lo&&rest.length<=hi,'这张图需要 '+range(lo,hi)+' 行数据（不含表头），当前 '+rest.length+' 行。')
  check(first.length>=left&&first.length<=right,'需要 '+range(left,right)+' 列，当前 '+first.length+' 列。'+t.hint)
  const [head,...rows]=data.map((r,i)=>{
    check(r.length===first.length,'第 '+(i+1)+' 行列数与表头不符。')
    return r.map((v,j)=>{
      const s=String(v??'').trim()
      check(s.length>0&&s.length<=240,'第 '+(i+1)+' 行、第 '+(j+1)+' 列'+(s?'文字过长。':'为空，请补齐数据。'))
      return s
    })
  })
  check(new Set(head).size===head.length,'请使用不同的列名。')
  const palette=palettes[options.theme]??palettes.paper
  const {ink,bg,muted,grid}=palette
  const out=[]
  function line(x,y,u,v,color=grid,width=1,dash=''){
    out.push('<line x1="'+point(x)+'" y1="'+point(y)+'" x2="'+point(u)+'" y2="'+point(v)+'" stroke="'+esc(color)+'" stroke-width="'+point(width)+'"'+(dash?' stroke-dasharray="'+esc(dash)+'"':'')+'/>')
  }
  function rect(x,y,w,h,fill,rx=0){
    if(!w||!h){point(w);point(h);return}
    out.push('<rect x="'+point(x+Math.min(0,w))+'" y="'+point(y+Math.min(0,h))+'" width="'+point(Math.abs(w))+'" height="'+point(Math.abs(h))+'" rx="'+point(rx)+'" fill="'+esc(fill)+'"/>')
  }
  function circle(x,y,r,fill,stroke='none',width=1){
    out.push('<circle cx="'+point(x)+'" cy="'+point(y)+'" r="'+point(Math.max(0,r))+'" fill="'+esc(fill)+'" stroke="'+esc(stroke)+'" stroke-width="'+point(width)+'"/>')
  }
  function path(d,fill='none',stroke='none',width=1){
    check(!/NaN|Infinity|undefined/.test(d),'路径中有无效数字。')
    out.push('<path d="'+esc(d)+'" fill="'+esc(fill)+'" stroke="'+esc(stroke)+'" stroke-width="'+point(width)+'" stroke-linejoin="round" stroke-linecap="round"/>')
  }
  function arc(x,y,inner,outer,a,b,fill){
    const span=Math.min(2*Math.PI,Math.abs(b-a))
    if(span<1e-7||outer<=0)return
    const dir=b>a?1:0
    b=a+(dir?span:-span)
    const pt=(r,t)=>point(x+r*Math.sin(t))+' '+point(y-r*Math.cos(t))
    const side=(r,u,v,s)=>'A'+point(r)+' '+point(r)+' 0 0 '+s+' '+pt(r,(u+v)/2)+' A'+point(r)+' '+point(r)+' 0 0 '+s+' '+pt(r,v)
    path('M'+pt(outer,a)+side(outer,a,b,dir)+' L'+pt(inner,b)+(inner>0?side(inner,b,a,1-dir):'')+'Z',fill)
  }
  function text(value,x,y,size=20,color=ink,anchor='start',weight=400,width=1080){
    const [str,font]=fit(value,size,width)
    out.push('<text x="'+point(x)+'" y="'+point(y)+'" font-size="'+point(font)+'" fill="'+esc(color)+'" text-anchor="'+esc(anchor)+'" font-weight="'+point(weight)+'" dominant-baseline="central">'+esc(str)+'</text>')
  }
  const title=options.title??t.title
  out.push('<svg xmlns="http://www.w3.org/2000/svg" role="img" width="1200" height="720" viewBox="0 0 1200 720" font-family="PingFang SC, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>'+esc(title)+'</title>')
  rect(0,0,1200,720,bg)
  text(title,60,55,36,ink,'start',700,1060)
  line(60,100,1140,100,grid,2)
  line(60,100,136,100,palette.c[0],4)
  out.push('<g transform="translate(60 130)">')
  t.draw({...palette,w:1080,h:500,head,rows,num,f,pct:v=>f(v*100)+'%',check,text,line,rect,circle,path,arc})
  out.push('</g>')
  line(60,660,1140,660,grid,1.5)
  text(options.source??'示例数据',60,688,18,muted,'start',400,1080)
  return out.join('')+'</svg>'
}
