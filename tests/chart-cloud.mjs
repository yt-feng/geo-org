import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { recommend } from '../charts/recommend.mjs'
import { createRenderer } from '../charts/draw.mjs'
import { atlasTemplates as templates, validate } from '../charts/project.mjs'
import { samples } from '../charts/samples.mjs'

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Generate the multi-format gallery on a GitHub-hosted runner')
for (const face of ['400Regular', '700Bold']) {
  const file = join(process.cwd(), 'node_modules/@expo-google-fonts/noto-sans-sc', face,
    'NotoSansSC_' + face + '.ttf')
  assert.ok(GlobalFonts.registerFromPath(file, 'Noto Sans CJK SC'), 'Could not register ' + file)
}

const formats = [['1:1', 1080, 1080], ['16:9', 1920, 1080], ['9:16', 1080, 1920]]
  .map(([aspect, width, height])=>[aspect, createCanvas(width,height)])
// Cover every sample and every eligible format, including alternatives that
// don't come first in a recommendation list. Keep one poster per template.
const columns = 3, side = 520, gap = 8
const sheet = createCanvas(columns*(side+gap)+gap, Math.ceil(templates.size/columns)*(side+gap)+gap)
const gallery = sheet.getContext('2d')
gallery.fillStyle = '#414348'
gallery.fillRect(0,0,sheet.width,sheet.height)
const types = new Set()
let frames = 0, tiles = 0

function checkFrame(canvas, label) {
  const pixels = canvas.data()
  assert.equal(pixels.length, canvas.width * canvas.height * 4, label)
  // Check the chart area separately so title and date alone cannot pass.
  let ink = 0
  for (let y = Math.floor(canvas.height * .22); y < canvas.height * .83; y += 4) {
    for (let x = 0; x < canvas.width; x += 4) {
      const i = (y * canvas.width + x) * 4
      if (pixels[i+3] && Math.max(pixels[i], pixels[i+1], pixels[i+2]) >= 86) ink++
    }
  }
  assert.ok(ink > 30, label + ' has no visible chart marks')
  frames++
  return createHash('sha256').update(pixels.subarray(
    Math.floor(canvas.height*.24)*canvas.width*4,
    Math.floor(canvas.height*.81)*canvas.width*4
  )).digest('hex')
}

function checkChoice(project, poster) {
  const tile = poster ? tiles : null
  types.add(project.templateId)
  for (const [aspect, canvas] of formats) {
    const draw = createRenderer({...project, aspect, theme: 'midnight'})
    const ctx = canvas.getContext('2d', {alpha: false})
    const hashes = new Set()
    const label = [project.title, project.templateId, aspect].join(' / ')
    for (const progress of [.12, .732, .94]) {
      ctx.clearRect(0,0,canvas.width,canvas.height)
      ctx.save()
      draw(ctx, progress)
      ctx.restore()
      hashes.add(checkFrame(canvas, label + ' @ ' + progress))
      if (tile != null && aspect === '1:1' && progress === .732) {
        gallery.drawImage(canvas, gap+(tile%columns)*(side+gap), gap+Math.floor(tile/columns)*(side+gap), side, side)
        tiles++
      }
    }
    if (new Set(project.data.map(row => row.time)).size > 1)
      assert.ok(hashes.size > 1, label + ' stayed static')
  }
}

assert.ok(samples.length>=15,'Expected the full public sample library')
assert.ok(templates.size>=18,'Expected the chart atlas template registry')
const demos = new Set(samples.map(sample=>sample.demo))
for (const {demo, title, subtitle, source, rows} of samples) {
  const {choices} = recommend(rows)
  assert.ok(choices.length, title)
  for (const {project} of choices) {
    // Prefer the dedicated demo (e.g. the business-cycle path over the
    // alternate connected-scatter view of the commuting sample).
    const id = project.templateId
    const poster = demos.has(id) ? demo===id : !types.has(id)
    const metadata = choices[0].id===id || demo===id ? {title,subtitle,source} : {source}
    checkChoice(validate({...project,...metadata}),poster)
  }
  console.log(title, choices.map(choice => choice.id).join(', '))
}

// Weighted group membership is separate from the unit-weight activity swarm.
const grouped = recommend([['时刻','姓名','活动','数值'],
  ['06:00','甲','睡眠',2], ['06:00','乙','睡眠',3], ['06:00','丙','工作',4],
  ['08:00','甲','通勤',2], ['08:00','乙','工作',3], ['08:00','丙','工作',4]])
const clusters = grouped.choices.find(choice => choice.id === 'force-clusters')
assert.ok(clusters, 'Expected group membership recommendation')
checkChoice(validate(clusters.project),!types.has(clusters.id))
assert.deepEqual(types,templates)
assert.equal(tiles,templates.size)
await mkdir('.artifacts', {recursive: true})
await writeFile('.artifacts/chart-preview.png', sheet.toBuffer('image/png'))
console.log('Checked %d frames across %d chart types, %d samples.', frames, types.size, samples.length)
