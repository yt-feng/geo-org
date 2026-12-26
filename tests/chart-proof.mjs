// PR-only editorial review assets. No local video or browser process is needed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { createRenderer } from '../charts/draw.mjs'
import { recommend } from '../charts/recommend.mjs'
import { samples } from '../charts/samples.mjs'

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Render proofs only on GitHub Actions')
const out = '.artifacts/race-proof'
const ffmpeg = join(process.cwd(), 'node_modules/@ffmpeg-installer/linux-x64/ffmpeg')
await chmod(ffmpeg, 0o755)
await mkdir(out, {recursive: true})
for (const face of ['400Regular', '700Bold']) {
  const font = join('node_modules/@expo-google-fonts/noto-sans-sc', face, 'NotoSansSC_' + face + '.ttf')
  assert.ok(GlobalFonts.registerFromPath(font, 'Noto Sans CJK SC'), font)
}

const {title, subtitle, source, rows} = samples[0]
const {choices} = recommend(rows)
const posterAt = .732
const gallery = createCanvas(1732, 1044)
const sheet = gallery.getContext('2d')
sheet.fillStyle = '#414348'
sheet.fillRect(0, 0, gallery.width, gallery.height)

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

for (const [row, id] of ['ranked-bars', 'vertical-bars'].entries()) {
  const choice = choices.find(c => c.id === id)
  assert.ok(choice, 'Missing recommendation ' + id)
  const project = {...choice.project, title, subtitle, source, fps: 60}
  const square = surface(project, '1:1', 1080, 1080)
  const poster = square(posterAt)
  await writeFile(join(out, id + '.png'), poster.toBuffer('image/png'))
  const y = 12 + row * 516
  sheet.drawImage(poster, 12, y, 504, 504)
  sheet.drawImage(surface(project, '16:9', 1920, 1080)(posterAt), 528, y, 896, 504)
  sheet.drawImage(surface(project, '9:16', 1080, 1920)(posterAt), 1436, y, 283.5, 504)
  await encode(project, square, join(out, id + '.mp4'))
}
await writeFile(join(out, 'aspect-review.png'), gallery.toBuffer('image/png'))
