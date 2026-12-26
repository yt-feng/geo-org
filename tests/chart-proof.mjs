// PR-only editorial review assets. No local video or browser process is needed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { createRenderer } from '../charts/draw.mjs'
import { recommend } from '../charts/recommend.mjs'
import { parseText } from '../charts/import.mjs'
import { validate } from '../charts/project.mjs'
import { samples } from '../charts/samples.mjs'

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Render proofs only on GitHub Actions')
const atlas = process.env.PROOF_SET === 'atlas'
const out = atlas ? '.artifacts/atlas-proof' : '.artifacts/race-proof'
const ffmpeg = join(process.cwd(), 'node_modules/@ffmpeg-installer/linux-x64/ffmpeg')
await chmod(ffmpeg, 0o755)
await mkdir(out, {recursive: true})
for (const face of ['400Regular', '700Bold']) {
  const font = join('node_modules/@expo-google-fonts/noto-sans-sc', face, 'NotoSansSC_' + face + '.ttf')
  assert.ok(GlobalFonts.registerFromPath(font, 'Noto Sans CJK SC'), font)
}

const films = atlas && process.env.ONLY_SCATTER==='1' ? ['scatter-trails'] : atlas ? [
  'sector-swarm', 'single-swarm', 'scatter-trails', 'connected-scatter', 'activity-swarm',
  'rate-paths', 'curve-trails', 'spread-area', 'geo-bubbles', 'population-pyramid',
  'force-clusters'
] : ['ranked-bars', 'vertical-bars']
const durations = {'sector-swarm': 16, 'activity-swarm': 22, 'force-clusters': 28}

function csvFile(rows) {
  const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"'
  return '\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n'
}

async function buildProject(id) {
  const sample = atlas ? samples.find(s => s.demo === id) : samples[0]
  assert.ok(sample, 'Missing sample ' + id)
  const {title, subtitle, source, rows} = sample
  const {choices} = recommend(rows)
  const choice = atlas ? choices[0] : choices.find(c => c.id === id)
  assert.equal(choice?.id, id, 'Unexpected recommendation for ' + id)
  const project = {...choice.project, title, subtitle, source, aspect: '1:1'}
  if (!atlas) return {...project, fps: 60}

  project.fps = 30
  project.duration = sample.duration ?? durations[id] ?? 12
  const csv = csvFile(rows)
  const saved = JSON.stringify(project, null, 2) + '\n'
  const restored = validate(JSON.parse(saved))
  // Exercise the actual text importer before shipping a replaceable source table.
  const first = recommend(parseText(csv)).choices[0]
  assert.equal(first?.id, id, 'Changed recommendation on CSV re-import for ' + id)
  assert.deepEqual(validate(first.project).data, restored.data, 'CSV data mismatch for ' + id)
  await writeFile(join(out, id + '.json'), saved)
  await writeFile(join(out, id + '.csv'), csv)
  return restored
}

function surface(project, aspect, width, height) {
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d', {alpha: false})
  const draw = createRenderer({...project, aspect})
  function paint(p) {
    ctx.save()
    draw(ctx, p)
    ctx.restore()
    return canvas
  }
  return paint
}

async function clusterStrip(name, panels, columns = 3) {
  const side = 540, gap = 12, caption = 40
  const canvas = createCanvas(gap + columns * (side + gap),
    gap + Math.ceil(panels.length / columns) * (side + caption + gap))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#242931'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#edf2f7'
  ctx.font = '400 20px "Noto Sans CJK SC"'
  for (const [index, {paint, progress, label}] of panels.entries()) {
    const x = gap + (index % columns) * (side + gap)
    const y = gap + Math.floor(index / columns) * (side + caption + gap)
    // The renderer reuses a canvas. Copy this frame before seeking again.
    ctx.drawImage(paint(progress), x, y, side, side)
    ctx.fillText(label, x + 5, y + side + 28)
  }
  await writeFile(join(out, 'force-clusters-' + name + '.png'), canvas.toBuffer('image/png'))
}

async function clusterProofs(project, square) {
  const last = project.duration * project.fps - 1
  const timeline = [0, .04, .15, .36, .6, .78, .9, 1].map(p => {
    const frame = Math.round(last * p)
    return {paint: square, progress: frame / last, label: '#' + frame + '   ' + (frame / project.fps).toFixed(2) + ' s'}
  })
  await clusterStrip('timeline', timeline, 4)

  // One dominant bubble, adjacent tiny bubbles, a singleton group and
  // two movers. The same values appear in each palette and both periods.
  const stores = [
    ['云松', 2280, '一组', '一组'], ['东湖', 640, '一组', '三组'],
    ['南山', 12, '一组', '一组'], ['柳溪', 45, '一组', '一组'],
    ['月桥', 380, '二组', '一组'], ['石塘', 270, '二组', '二组'],
    ['花港', 7, '二组', '二组'], ['清河', 85, '三组', '三组']
  ]
  const period = (time, field) => stores.map(row => ({time, entity: row[0], value: row[1], group: row[field]}))
  const before = period('2023', 2), after = period('2024', 3)
  const fixture = {
    templateId: 'force-clusters', title: '各组门店的订单量', subtitle: '每个气泡代表一家门店',
    source: '模拟数据', duration: 8, options: {sizeLabel: '订单量', sizeScale: 'area', clusterStat: 'sum'}
  }
  const make = (data, theme) => surface(validate({...fixture, theme, data}), '1:1', 1080, 1080)
  await clusterStrip('themes', ['midnight', 'forest', 'paper'].map(theme => ({
    paint: make(before, theme), progress: 1, label: theme
  })))
  const move = make([...before, ...after], 'midnight')
  await clusterStrip('switch', [.12, .5, 1].map(progress => ({
    paint: move, progress, label: '跨组迁移   ' + progress * 100 + '%'
  })))
}

async function encode(project, paint, file) {
  const count = Math.round(project.duration * project.fps)
  const proc = spawn(ffmpeg, [
    '-nostdin', '-v', 'error', '-n', '-progress', 'pipe:1', '-nostats',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1080x1080', '-r', String(project.fps),
    '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file,
  ], {stdio: ['pipe', 'pipe', 'inherit']})
  let progress = ''
  proc.stdout.setEncoding('utf8').on('data', data => { progress += data })
  const closed = new Promise((resolve, reject) => {
    proc.once('error', reject)
    proc.stdin.on('error', reject)
    proc.once('close', code => code === 0 ? resolve() : reject(Error('ffmpeg exit ' + code)))
  })
  async function stream() {
    for (let frame = 0; frame < count; ++frame) {
      // The canvas owns this pixel buffer. Wait until the pipe has consumed it.
      const pixels = paint(frame / (count - 1)).data()
      assert.equal(pixels.length, 1080 * 1080 * 4)
      await new Promise((resolve, reject) => {
        proc.stdin.write(pixels, err => err ? reject(err) : resolve())
      })
    }
    proc.stdin.end()
  }
  try {
    await Promise.all([closed, stream()])
  } catch (err) {
    proc.stdin.destroy()
    proc.kill()
    throw err
  }
  const frames = [...progress.matchAll(/^frame=\s*(\d+)/gm)].at(-1)
  assert.equal(Number(frames?.[1]), count, 'Wrong encoded frame count')
  assert.ok((await stat(file)).size > 0)
  console.log(file, count, 'frames,', project.fps, 'fps,', project.duration, 'seconds')
}

for (let start = 0; start < films.length; start += 5) {
  const group = films.slice(start, start + 5)
  const gallery = createCanvas(1732, 12 + 516 * group.length)
  const sheet = gallery.getContext('2d')
  sheet.fillStyle = '#414348'
  sheet.fillRect(0, 0, gallery.width, gallery.height)
  for (const [row, id] of group.entries()) {
    const project = await buildProject(id)
    const square = surface(project, '1:1', 1080, 1080)
    const posterAt = id === 'activity-swarm' ? .346 : .732
    const poster = square(posterAt)
    await writeFile(join(out, id + '.png'), poster.toBuffer('image/png'))
    const y = 12 + row * 516
    sheet.drawImage(poster, 12, y, 504, 504)
    sheet.drawImage(surface(project, '16:9', 1920, 1080)(posterAt), 528, y, 896, 504)
    sheet.drawImage(surface(project, '9:16', 1080, 1920)(posterAt), 1436, y, 283.5, 504)
    if (id === 'force-clusters') await clusterProofs(project, square)
    await encode(project, square, join(out, id + '.mp4'))
  }
  const suffix = atlas ? '-' + (start / 5 + 1) : ''
  await writeFile(join(out, 'aspect-review' + suffix + '.png'), gallery.toBuffer('image/png'))
}
