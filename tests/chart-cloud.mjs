import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { recommend } from '../charts/recommend.mjs'
import { createRenderer } from '../charts/draw.mjs'
import { samples } from '../charts/samples.mjs'

for (const face of ['400Regular', '700Bold']) {
  const file = join(process.cwd(), 'node_modules/@expo-google-fonts/noto-sans-sc', face,
    'NotoSansSC_' + face + '.ttf')
  assert.ok(GlobalFonts.registerFromPath(file, 'Noto Sans CJK SC'), 'Could not register ' + file)
}

const formats = [['1:1', 1080, 1080], ['16:9', 1920, 1080], ['9:16', 1080, 1920]]
const sheet = createCanvas(1200, 1800)
const gallery = sheet.getContext('2d')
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
  return createHash('sha256').update(pixels).digest('hex')
}

function checkChoice(project, tile) {
  types.add(project.templateId)
  for (const [aspect, width, height] of formats) {
    const draw = createRenderer({...project, aspect, theme: 'midnight'})
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d', {alpha: false})
    const hashes = new Set()
    const label = [project.title, project.templateId, aspect].join(' / ')
    for (const progress of [.12, .6615, .94]) {
      ctx.save()
      draw(ctx, progress)
      ctx.restore()
      hashes.add(checkFrame(canvas, label + ' @ ' + progress))
      if (tile != null && aspect === '1:1' && progress === .6615) {
        gallery.drawImage(canvas, (tile % 2) * 600, Math.floor(tile/2) * 600, 600, 600)
        tiles++
      }
    }
    if (new Set(project.data.map(row => row.time)).size > 1)
      assert.ok(hashes.size > 1, label + ' stayed static')
  }
}

assert.equal(samples.length, 6)
for (const [i, {title, subtitle, source, rows}] of samples.entries()) {
  const {choices} = recommend(rows)
  assert.ok(choices.length, title)
  for (const [j, {project}] of choices.entries()) {
    checkChoice({...project, title, subtitle, source}, j === 0 ? i : null)
  }
  console.log(title, choices.map(choice => choice.id).join(', '))
}

// The public gallery contains no grouping field. Exercise membership changes too.
const grouped = recommend([['时刻','姓名','活动','数值'],
  ['06:00','甲','睡眠',2], ['06:00','乙','睡眠',3], ['06:00','丙','工作',4],
  ['08:00','甲','通勤',2], ['08:00','乙','工作',3], ['08:00','丙','工作',4]])
const clusters = grouped.choices.find(choice => choice.id === 'force-clusters')
assert.ok(clusters, 'Expected group membership recommendation')
checkChoice(clusters.project)
assert.equal(tiles, 6)
assert.equal(types.size, 10)
await mkdir('.artifacts', {recursive: true})
await writeFile('.artifacts/chart-preview.png', sheet.toBuffer('image/png'))
console.log('Checked %d frames across %d chart types.', frames, types.size)
