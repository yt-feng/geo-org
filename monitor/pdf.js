// Client-side vector PDF. Prepare the common font only for an open report.
// No prompts, article text or account information leave the browser.
const ink='#173A37',teal='#14695D',muted='#4C6761',warm='#B15121',rule='#D3E2DB',tint='#EFF6F2';
const two=n=>String(n).padStart(2,'0');
const asset=name=>new URL('/monitor/pdf-assets/'+name,import.meta.url);
class NeedsFullFont extends Error {}
let engine;
const fonts=new Map();
function loadEngine(){
  if(globalThis.jspdf?.jsPDF)return Promise.resolve(globalThis.jspdf.jsPDF);
  return engine??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=asset('jspdf.umd.min.js').href;
    script.onload=()=>globalThis.jspdf?.jsPDF?resolve(globalThis.jspdf.jsPDF):reject(Error('PDF 引擎未就绪'));
    script.onerror=()=>reject(Error('PDF 引擎未加载，请重试'));
    document.head.append(script);
  }).catch(error=>{engine=null;throw error;});
}
function loadFont(name){
  if(!fonts.has(name))fonts.set(name,fetch(asset(name)).then(async res=>{
    if(!res.ok)throw Error('下载中文字体失败，请重试');
    const bytes=new Uint8Array(await res.arrayBuffer());
    if(bytes.length<1000||bytes[0]||bytes[1]!==1)throw Error('中文字体未就绪，请重试');
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return binary;
  }).catch(error=>{fonts.delete(name);throw error;}));
  return fonts.get(name);
}
const compactFont='report-sc-v1.ttf';
const fullFont='NotoSansSC.ttf';
export function preparePdf(){
  const conn=navigator.connection;
  if(conn?.saveData||/2g/.test(conn?.effectiveType))return;
  // Speculation never blocks online reading. A click shares in-flight loads.
  Promise.all([loadEngine(),loadFont(compactFont)]).catch(()=>{});
}
export async function downloadPdf(book,isCurrent=()=>true){
  const [Engine,compact]=await Promise.all([loadEngine(),loadFont(compactFont).catch(()=>null)]);
  if(!isCurrent())return;
  let doc;
  if(compact){
    try{doc=makePdf(book,Engine,compact,true);}
    catch(e){if(!(e instanceof NeedsFullFont))throw e;}
  }
  if(!doc){
    const font=await loadFont(fullFont);
    if(!isCurrent())return;
    doc=makePdf(book,Engine,font);
  }
  const file=[book.name,'eco-geo.org',book.from,book.to].filter(Boolean).join('-').replace(/[^\p{N}\p{L}.-]+/gu,'_').slice(0,136);
  doc.save(file+'.pdf');
}

export function makePdf(book,Engine,font,compact=false){
  const doc=new Engine({unit:'pt',format:'a4',compress:true,putOnlyUsedFonts:true,precision:3});
  doc.addFileToVFS('NotoSansSC.ttf',font);
  doc.addFont('NotoSansSC.ttf','NotoSansSC','normal');
  doc.setFont('NotoSansSC','normal');
  const face=doc.getFont().metadata;
  if(!face?.characterToGlyph?.(0x4e2d))throw Error('中文字体暂时不可用，请重试');
  doc.setProperties({title:book.name+' · 品牌诊断报告',author:'eco-geo.org',subject:book.meta,creator:'eco-geo.org'});
  const left=39,right=556,width=right-left,bottom=777;
  const widths=new Map();
  function clean(v){
    return String(v??'').replace('点题号可打开回答。','').replace('点日期和平台可查看上下文。','').replace('点题号查看该题全部回答与来源','问题清单与主要来源').replace('查看原答','日期与平台').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\u200B-\u200D\uFE0F]/g,'').replace(/\s+/g,' ').trim();
  }
  function glyph(c){
    if(!widths.has(c)){
      const valid=face.characterToGlyph(c.codePointAt(0));
      if(!valid&&compact&&c.length===1)throw new NeedsFullFont();
      const char=valid&&c.length===1?c:'□';
      widths.set(c,{char,w:doc.getStringUnitWidth(char)});
    }
    return widths.get(c);
  }
  function wrap(value,max,size){
    const result=[];
    let line='',used=0;
    for(const c of clean(value)){
      const {char,w}=glyph(c);
      if(used+w*size>max-1&&line){
        result.push(line.trimEnd());line='';used=0;
        if(char===' ')continue;
      }
      line+=char;used+=w*size;
    }
    result.push(line.trimEnd());
    return result;
  }
  const short=(v,max,size)=>{
    const lines=wrap(v,max,size);return lines.length<2?lines[0]:lines[0].slice(0,-1)+'…';
  };
  let draw,y,k,seq=0,chapter;
  function line(l,t,r,b,c=rule,w=.65){if(draw)doc.setDrawColor(c).setLineWidth(w).line(l,t,r,b);}
  function rect(x,t,w,h,c){if(draw&&w>0&&h>0)doc.setFillColor(c).rect(x,t,w,h,'F');}
  function txt(s,x,top,size,c=ink,bold=false,align='left'){
    if(!s||!draw)return;
    doc.setFontSize(size).setTextColor(c).setDrawColor(c).setLineWidth(bold?size*.019:0);
    doc.text(s,x,top+size,{align,renderingMode:bold?'fillThenStroke':'fill'});
  }
  function start(continued=false){
    if(draw&&seq++)doc.addPage();
    y=37;
    rect(left,y+2,5,14,teal);
    txt('eco-geo.org',left+11,y-2,14,teal,true);
    txt(short(book.name,230,9),left+109,y+2,9,muted);
    txt(two(chapter.index)+'   /   '+chapter.label+(continued?' · 续':''),right,y+1,10,teal,true,'right');
    line(left,65,right,65);line(left,794,right,794);
    txt(short(book.meta,414,8.3),left,805,8.3,muted);
    txt('eco-geo.org    /    '+two(seq),right,804,8.5,teal,true,'right');
    y=81;
  }
  function room(h){if(draw&&y+h>bottom&&y>82)start(true);}
  function paragraph(value,size,color,bold=false,gap=8){
    const f=size*k,lh=f*1.55,lines=wrap(value,width,f);
    room(lh*Math.min(2,lines.length)+gap);
    for(const text of lines){room(lh);txt(text,left,y,f,color,bold);y+=lh;}
    y+=gap*k;
  }
  function cards(items){
    const col=width/items.length;
    const vals=items.map(([v,l,n])=>[wrap(v,col-13,18*k),wrap(l,col-13,9*k),wrap(n,col-13,8.5*k)]);
    const area=(i,line)=>Math.max(...vals.map(t=>t[i].length))*line*k;
    const h0=area(0,22),h1=area(1,14),h2=area(2,12),h=h0+h1+h2+27*k;
    room(h+8*k);line(left,y,right,y);
    vals.forEach(([v,l,n],i)=>{
      const x=left+col*i+4;
      v.forEach((s,j)=>txt(s,x,y+(9+22*j)*k,18*k,i?teal:warm,true));
      l.forEach((s,j)=>txt(s,x,y+h0+(13+14*j)*k,9*k,ink,true));
      n.forEach((s,j)=>txt(s,x,y+h0+h1+(16+12*j)*k,8.5*k,muted));
    });y+=h;line(left,y,right,y);y+=9*k;
  }
  function grid(b){
    const cw=b.heads.map((_,i)=>width*(b.widths[i]?b.widths[i]/100:1/b.heads.length));
    const f=(b.heads.length>8?8.2:9.45)*k;
    const lh=f*1.45,pad=5.8*k;
    const split=row=>row.map((cell,i)=>wrap(cell?.label??cell,cw[i]-2*pad,f));
    const head=split(b.heads),height=cells=>2*pad+Math.max(...cells.map(c=>c.length))*lh;
    function paint(cells,header,own,odd){
      const h=height(cells);let x=left;
      rect(left,y,width,h,header?tint:own?'#FDF0DE':odd?'#F8FAF9':'#FFFFFF');
      cells.forEach((lines,i)=>{
        const hit=b.style==='matrix'&&!header&&i>0&&i<cells.length-1&&parseInt(lines[0],10)>0;
        if(hit)rect(x+1,y+1,cw[i]-2,h-2,'#D5EDE2');
        if(!header&&b.style==='bars'&&i===1)rect(x,y+h-3,(cw[i]-3)*Math.min(100,parseFloat(lines[0])||0)/100,2,own?warm:teal);
        const t=y+(h-lines.length*lh)/2;
        lines.forEach((s,j)=>txt(s,x+pad,t+lh*j,f,header?teal:own?warm:hit?teal:ink,header||hit||i===0||own));
        x+=cw[i];
      });
      y+=h;line(left,y,right,y,rule,.35);
    }
    if(!b.rows.length)return;
    room(height(head)+Math.min(170,height(split(b.rows[0]))));
    paint(head,true);
    for(const [index,row] of b.rows.entries()){
      let cells=split(row);
      while(cells.some(c=>c.length)){
        const maxLines=Math.floor((bottom-81-height(head)-2*pad)/lh);
        const next=cells.map(c=>c.slice(0,maxLines));
        if(draw&&y+height(next)>bottom){start(true);paint(head,true);}
        paint(next,false,row[0]===book.name,index%2);
        cells=cells.map(c=>c.slice(maxLines));
      }
    }
    y+=10*k;
  }
  function dots(){
    const by=book.story.byQuestion;
    const w=width-95,platform=new Map(book.story.platforms.map((p,i)=>[p,i]));
    const max=Math.max(1,...by.map(q=>q.n)),dx=Math.min(9,w/max);
    for(const q of by){
      room(14*k);
      txt('Q'+two(q.index),left+3,y,8.7*k,q.yes?warm:muted,true);
      const records=[...q.rows].sort((a,b)=>a.day.localeCompare(b.day)||platform.get(a.platform)-platform.get(b.platform));
      if(records.length>140){
        rect(left+39,y+2,w,6*k,'#E8EFEB');
        rect(left+39,y+2,w*q.known/q.n,6*k,'#91B8AA');
        rect(left+39,y+2,w*q.yes/q.n,6*k,warm);
      }else if(draw)records.forEach((r,i)=>{
        doc.setLineWidth(.5).setDrawColor('#94AFA8').setFillColor(r.mentioned?'#DC6429':'#8FB7AC');
        doc.circle(left+39+i*dx,y+5*k,Math.min(2.5,dx*.4),r.mentioned==null?'S':'F');
      });
      txt(q.yes+' / '+q.known,right-2,y,8.7*k,q.yes?warm:muted,false,'right');
      y+=14*k;
    }
    y+=6*k;
  }
  function layout(){
    start();
    if(chapter.index===1){
      paragraph(book.meta,9.5,warm,true,9);
      paragraph(book.name+' · 品牌诊断报告',17,teal,true,5);
    }
    paragraph(chapter.heading,chapter.index===1?23:19.8,ink,true,7);
    paragraph(chapter.lead,11.3,muted,false,13);
    for(const b of chapter.blocks){
      if(b.kind==='title'){room(90*k);y+=5*k;paragraph(b.text,12.4,ink,true,7);}
      if(b.kind==='note')paragraph(b.text,9.1,muted,false,9);
      if(b.kind==='table')grid(b);
      if(b.kind==='kpis')cards(b.items);
      if(b.kind==='dots')dots();
      if(b.kind==='box'){
        const text=wrap(b.text,width-30,10*k),heading=wrap(b.label,width-30,11*k);
        const h=(25+heading.length*17+text.length*16)*k;
        if(h>bottom-84){paragraph(b.label,11,teal,true);paragraph(b.text,10,ink);continue;}
        room(h);rect(left,y,width,h,tint);rect(left,y,2.5,h,teal);
        let t=y+9*k;
        for(const s of heading){txt(s,left+14,t,11*k,teal,true);t+=17*k;}
        for(const s of text){txt(s,left+14,t+3*k,10*k);t+=16*k;}
        y+=h+10*k;
      }
    }
  }
  for(chapter of book.pages){
    draw=false;k=1;layout();
    while(y>bottom && k>.81){k-=.04;layout();}
    if(y>bottom)k=.96;
    draw=true;layout();
  }
  return doc;
}
