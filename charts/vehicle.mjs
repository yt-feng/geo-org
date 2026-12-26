// Six original miniature silhouettes drawn in their own 180 × 80 design space.
// Anchor is the midpoint of the tyres on the ground, facing the direction of travel.
const shapes=[
  [25,32,68,111,146,22,0], // fastback
  [18,19,49,113,143,24,3], // wagon
  [31,30,78,105,146,24,0], // coupe
  [17,22,54,119,147,25,5], // crossover
  [26,28,68,105,140,24,1], // sport saloon
  [16,14,42,118,142,26,7]  // off-roader
]
const finishes=[
  ['#f4faff','#b4cbda','#688397'],['#d2f3ff','#639eca','#294b75'],
  ['#ffcbbf','#e46751','#7b2c2a'],['#bbf3ee','#4abcd0','#196270'],
  ['#fff8c1','#ffbf34','#aa5c0b'],['#eeeaff','#999ad2','#595979']
]
export function vehicle(c,index,x,y,width,highlight){
  const [rear,roof,start,end,hood,wheel,arch]=shapes[index%6]
  const [gloss,base,shade]=finishes[highlight?4:[0,1,2,3,0,5][index%6]]
  c.save();c.translate(x-width/2,y-width*78/180);c.scale(width/180,width/180)
  function gradient(a,b,stops){
    const g=c.createLinearGradient(0,a,0,b)
    stops.forEach(([t,col])=>g.addColorStop(t,col));return g
  }
  function polygon(col,...p){
    c.fillStyle=col;c.beginPath()
    for(let k=0;k<p.length;k+=2)c.lineTo(p[k],p[k+1])
    c.closePath();c.fill()
  }
  function disc(cx,r,col){
    c.fillStyle=col;c.beginPath();c.arc(cx,63,r,0,Math.PI*2);c.fill()
  }
  const rim=wheel*.575, lower=64-arch*.6, nose=40-arch
  c.beginPath();c.moveTo(6,lower-6)
  c.lineTo(5,39-arch);c.lineTo(rear,36-arch)
  c.bezierCurveTo(rear+10,33-arch,start-17,roof+1,start,roof)
  c.quadraticCurveTo((start+end)/2,roof-2,end,roof+1)
  c.quadraticCurveTo(end+10,roof+1,hood,36-arch)
  c.bezierCurveTo(159,37-arch,171,nose+1,174,46)
  c.lineTo(176,lower-3);c.lineTo(160,lower+2)
  c.lineTo(17,lower+2);c.closePath()
  c.fillStyle=gradient(roof,lower,[[0,gloss],[.25,base],[.5,gloss],[.59,base],[.9,shade],[1,base]])
  c.fill();c.strokeStyle=gloss;c.lineWidth=1.2;c.stroke()
  const glass=gradient(roof,38,[[0,'#b7cdd4'],[.48,'#30465a'],[1,'#101a27']])
  const divider=(start+end)/2
  polygon(glass,rear+13,36-arch,start-3,roof+4,divider-4,roof+4,divider-5,36-arch)
  polygon(glass,divider,roof+4,end-1,roof+4,hood-8,36-arch,divider-1,36-arch)
  polygon('#d6eff848',start,roof+4,start+12,roof+4,start+3,36-arch,start-10,36-arch)
  polygon('#e1f5ff47',end-15,roof+4,end-6,roof+4,end-13,36-arch,end-24,36-arch)
  polygon('#131b22',9,lower-1,167,lower-1,152,68,19,68)
  polygon(gloss,42,57,114,54,127,56,52,59)
  polygon('#f44942',5,nose,26,nose+1,21,nose+6,6,nose+6)
  polygon('#f4ffff',148,nose+2,171,nose+4,173,nose+9,155,nose+7)
  polygon('#0d1d25',163,55,175,53,174,60,159,61)
  for(const dx of [divider-15,divider+9]){c.fillStyle=shade;c.fillRect(dx,42-arch,8,2)}
  for(const cx of [36,142]){
    disc(cx,rim+2,'#151b23');disc(cx,rim,'#303743');disc(cx,rim-1.4,'#0c1018')
    disc(cx,rim*.68,'#a8bdc7');disc(cx,rim*.55,'#394658')
    c.strokeStyle='#dbe6eb';c.lineWidth=1.4
    for(let i=0;i<5;i++){
      const theta=i*Math.PI*.4
      c.beginPath();c.moveTo(cx,63)
      c.lineTo(cx+rim*.6*Math.sin(theta),63+rim*.6*Math.cos(theta));c.stroke()
    }
    disc(cx,2,'#ecf5fa')
  }
  c.restore()
}
