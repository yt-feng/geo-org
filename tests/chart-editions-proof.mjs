// One shard renders one third of the complete catalog. No browser, no external
// assets, no user records. Do not run this proof on contributors' machines.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { createRenderer } from '../charts/draw.mjs'
import { catalog } from '../charts/prints/catalog.mjs'
import { filmProject } from '../charts/prints/edition.mjs'
import { parseText } from '../charts/import.mjs'
import { validate } from '../charts/project.mjs'
import { serviceHistory } from '../charts/prints/service-history.mjs'
import { recommendVideo } from '../charts/films.mjs'

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Video proofs require GitHub Actions')
assert.equal(process.env.PROOF_RUNNER, 'github-hosted', 'Use a GitHub-hosted runner')
const shard = Number(process.env.EDITION_SHARD)
assert.ok([1, 2, 3].includes(shard))
assert.equal(catalog.length, 36)
assert.equal(new Set(catalog.map(t => t.id)).size, 36)
const offset = (shard - 1) * 12
const out = '.artifacts/editions-proof'
const ffmpeg = join(process.cwd(), 'node_modules/@ffmpeg-installer/linux-x64/ffmpeg')
await chmod(ffmpeg, 0o755)
for (const folder of ['mp4', 'json', 'tsv']) await mkdir(join(out, folder), {recursive:true})
for (const face of ['400Regular', '700Bold']) {
  const font = join('node_modules/@expo-google-fonts/noto-sans-sc', face, 'NotoSansSC_' + face + '.ttf')
  assert.ok(GlobalFonts.registerFromPath(font, 'Noto Sans CJK SC'), font)
}

// Only the plot is tested for movement, never the title, source, frame clock
// or changing caption. Coordinates are logical units at a canvas width of 1200.
const layouts = [
  ['1:1', 720, 720, [60, 260, 1080, 560]],
  ['16:9', 960, 540, [44, 127, 860, 446]],
  ['9:16', 540, 960, [60, 500, 1080, 560]]
]
function checkLayout(project, [aspect, width, height, rect]) {
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d', {alpha:false})
  const draw = createRenderer({...project, aspect})
  function paint(p) {
    ctx.save()
    draw(ctx, p)
    ctx.restore()
    return canvas
  }
  const crop = rect.map(v => Math.round(v * width / 1200))
  function sample(p) {
    paint(p)
    return ctx.getImageData(...crop).data
  }
  const middle = sample(.38), later = sample(.67), end = sample(.865)
  function changed(a,b) {
    let n = 0
    for (let i=0; i<a.length; i+=4) {
      if (Math.max(Math.abs(a[i]-b[i]), Math.abs(a[i+1]-b[i+1]), Math.abs(a[i+2]-b[i+2])) > 20) n++
    }
    return n
  }
  const counts = [changed(middle,later), changed(middle,end), changed(later,end)]
  const threshold = Math.ceil(crop[2]*crop[3]*.0005)
  const id = project.templateId + ' ' + aspect
  console.log(id, 'changed plot pixels', counts.join('/'))
  assert.ok(counts[1] >= threshold && counts[2] >= threshold, id + ': plot stalls after opening')
  assert.equal(changed(middle, sample(.38)), 0, id + ': seek did not reproduce the same frame')
  return paint
}

function sheet(cols,rows) {
  const side = 460, gap = 12, caption = 37
  const canvas = createCanvas(gap + cols*(side+gap), gap + rows*(side+gap+caption))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#212b37'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle = '#f2f6fa'
  ctx.font = '400 19px "Noto Sans CJK SC"'
  return {
    put(i, frame, title) {
      const x = gap + i%cols*(side+gap)
      const y = gap + Math.floor(i/cols)*(side+gap+caption)
      ctx.drawImage(frame,x,y,side,side)
      ctx.fillText(title,x+3,y+side+27)
    },
    save: name => writeFile(join(out,name+'-'+shard+'.png'),canvas.toBuffer('image/png'))
  }
}

const fps = 24
async function encode(file, count, frameAt) {
  const child = spawn(ffmpeg, [
    '-nostdin','-v','error','-n','-progress','pipe:1','-nostats',
    '-f','rawvideo','-pix_fmt','rgba','-s','720x720','-r',String(fps),'-i','pipe:0',
    '-an','-c:v','libx264','-preset','veryfast','-crf','16','-threads','2',
    '-pix_fmt','yuv420p','-movflags','+faststart',file
  ], {stdio:['pipe','pipe','inherit']})
  let progress = ''
  child.stdout.setEncoding('utf8').on('data',s=>{ progress += s })
  const done = new Promise((resolve,reject)=>{
    child.once('error',reject)
    child.stdin.on('error',reject)
    child.once('close',code=>code===0?resolve():reject(Error('ffmpeg exit '+code)))
  })
  async function feed() {
    for (let i=0;i<count;i++) {
      const pixels = frameAt(i).data()
      assert.equal(pixels.length, 720*720*4)
      // This view aliases the source canvas; do not repaint until the write completes.
      await new Promise((resolve,reject)=>child.stdin.write(pixels,e=>e?reject(e):resolve()))
    }
    child.stdin.end()
  }
  try {
    await Promise.all([done,feed()])
  } catch (error) {
    child.stdin.destroy()
    child.kill()
    throw error
  }
  assert.equal(Number([...progress.matchAll(/^frame=\s*(\d+)/gm)].at(-1)?.[1]),count,file)
  assert.ok((await stat(file)).size > 0,file)
  console.log(file,count,'frames')
}

const contact = sheet(3,4), motion = sheet(4,3)
const cuts = [0, 4, 9], times = [.08,.37,.65,.91]
const reel = []
for (const [i,t] of catalog.slice(offset,offset+12).entries()) {
  assert.match(t.id,/^[a-z][a-z0-9-]*$/i)
  const name = String(offset+i+1).padStart(2,'0') + '-' + t.id
  const project = validate(filmProject(t,t.rows,{duration:10}))
  // Leave projects at the production 30 fps; only this review copy is 24 fps.
  const tsv = '\uFEFF' + t.rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join('\t')).join('\r\n') + '\r\n'
  const json = JSON.stringify(project,null,2)+'\n'
  assert.deepEqual(validate({...project,data:parseText(tsv)}).data,validate(JSON.parse(json)).data)
  await writeFile(join(out,'json',name+'.json'),json)
  await writeFile(join(out,'tsv',name+'.tsv'),tsv)
  const [paint] = layouts.map(layout=>checkLayout(project,layout))
  const count = project.duration*fps
  contact.put(i,paint(.73),name.slice(0,2)+'   '+t.name+'   /   '+t.id)
  if(cuts.includes(i)) {
    times.forEach((p,j)=>{
      const frame = Math.round(p*(count-1))
      motion.put(cuts.indexOf(i)*4+j,paint(frame/(count-1)),t.name+'   '+(frame/fps).toFixed(2)+' s')
    })
  }
  await encode(join(out,'mp4',name+'.mp4'),count,frame=>paint(frame/(count-1)))
  reel.push(paint)
}
await contact.save('contact')
await motion.save('motion')
if(shard===1){
  const {rows,title,source,film}=serviceHistory
  const best=recommendVideo(rows).choices[0]
  assert.equal(best.id,film)
  const project=validate({...best.project,title,source,duration:16})
  const [paint]=layouts.map(layout=>checkLayout(project,layout))
  const {list}=createRenderer(project).story
  assert.equal(list.length,4)
  const keyframes=sheet(2,2)
  list.forEach(({p,description},i)=>keyframes.put(i,paint(p),description))
  await keyframes.save('chapters')
  // Match the paused, no-autoplay preview and the same manual chapter jumps.
  // This verifies the shared drawing path; browser interaction is checked separately.
  const stills=sheet(3,1)
  ;[list[2].p,list[1].p,list[3].p].forEach((p,i)=>stills.put(i,paint(p),['初始暂停','跳转 · 售后','跳转 · 选品'][i]))
  await stills.save('manual')
  for(const layout of layouts.slice(1)){
    const frame=checkLayout(project,layout)(list[2].p)
    await writeFile(join(out,'focus-'+layout[1]+'.png'),frame.toBuffer('image/png'))
  }
  await writeFile(join(out,'chapters.json'),JSON.stringify(list,null,2))
  const sequence=sheet(3,2)
  ;[0,.13,.30,.435,.61,1].forEach((p,i)=>sequence.put(i,paint(p),(p*16).toFixed(1)+' s'))
  await sequence.save('history')
  await writeFile(join(out,'history.json'),JSON.stringify(project,null,2))
  await encode(join(out,'history.mp4'),16*fps,i=>paint(i/(16*fps-1)))
}
const cutFrames = 30
await encode(join(out,'showreel-'+shard+'.mp4'),reel.length*cutFrames,frame=>{
  const paint = reel[Math.floor(frame/cutFrames)]
  return paint(.06+.88*(frame%cutFrames)/(cutFrames-1))
})
