import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { parseText } from '../charts/import.mjs'
import { catalog } from '../charts/prints/catalog.mjs'
import { render } from '../charts/prints/ink.mjs'

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Build print proofs only on GitHub Actions')
assert.equal(process.env.PROOF_RUNNER, 'github-hosted', 'Use a hosted runner')
assert.ok(catalog.length >= 36, 'Expected the complete print catalog')
assert.equal(new Set(catalog.map(t => t.id)).size, catalog.length, 'Duplicate template ID')

const out = '.artifacts/print-proof'
for (const dir of ['png', 'svg', 'tsv']) await mkdir(join(out, dir), {recursive: true})

const plot = createCanvas(1200, 720)
const context = plot.getContext('2d')
async function example(template) {
  const { id, rows } = template
  assert.match(id, /^[a-z][a-z0-9-]*$/i)
  const cell = value => '"' + String(value).replaceAll('"', '""') + '"'
  const tsv = '\uFEFF' + rows.map(row => row.map(cell).join('\t')).join('\r\n') + '\r\n'
  const svg = render(template)
  assert.equal(render(template, parseText(tsv)), svg, id + ': TSV round trip changed the chart')
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/, id)
  await writeFile(join(out, 'tsv', id + '.tsv'), tsv)
  await writeFile(join(out, 'svg', id + '.svg'), svg)

  const png = join(out, 'png', id + '.png')
  execFileSync('rsvg-convert', ['--output', png], {input: svg})
  const image = await loadImage(png)
  assert.deepEqual([image.width, image.height], [1200, 720], id)
  context.clearRect(0, 0, plot.width, plot.height)
  context.drawImage(image, 0, 0)
  const pixels = plot.data()
  // Ignore title and footer; require actual marks in the chart body.
  let marks = 0
  for (let y = 130; y < 630; y += 3) {
    for (let x = 60; x < 1140; x += 3) {
      const offset = (y * plot.width + x) * 4
      const contrast = Math.max(Math.abs(pixels[offset] - pixels[0]),
        Math.abs(pixels[offset + 1] - pixels[1]), Math.abs(pixels[offset + 2] - pixels[2]))
      if (pixels[offset + 3] && contrast > 50) marks++
    }
  }
  assert.ok(marks > 100, id + ': blank chart body')
  return image
}

const width = 540, height = 324, gap = 12, caption = 36
for (let start = 0; start < catalog.length; start += 9) {
  const sheet = createCanvas(3 * (width + gap) + gap, 3 * (height + gap + caption) + gap)
  const ctx = sheet.getContext('2d')
  ctx.fillStyle = '#1c3034'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  ctx.fillStyle = '#f2f5f6'
  ctx.font = '400 18px "Noto Sans CJK SC"'
  for (const [i, template] of catalog.slice(start, start + 9).entries()) {
    const x = gap + (i % 3) * (width + gap)
    const y = gap + Math.floor(i / 3) * (height + gap + caption)
    console.log('Checking', template.id, template.name)
    const image = await example(template)
    ctx.drawImage(image, x, y, width, height)
    ctx.fillText((start + i + 1) + '   ' + template.name + '   /   ' + template.id, x, y + height + 25)
  }
  await writeFile(join(out, 'contact-' + (start / 9 + 1) + '.png'), sheet.toBuffer('image/png'))
}
console.log('Verified %d SVG, PNG and reimportable TSV examples', catalog.length)
