import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import sharp from 'sharp'
import { generateTiles } from '../scripts/generate-tiles.mjs'

// libvips can cache read handles, preventing fixture cleanup on Windows.
sharp.cache({ files: 0 })

async function workspace(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'map-tiles-test-'))
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
  return directory
}

async function fixture(file, width, height) {
  const data = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      data.set([x % 256, y % 256, (x + y) % 256, x % 4 ? 255 : 128], i)
    }
  }
  await sharp(data, { raw: { width, height, channels: 4 } }).png().toFile(file)
  return data
}

for (const format of ['png', 'webp']) {
  test(`${format} tiles reconstruct every level of an odd, rectangular image`, async t => {
    const dir = await workspace(t)
    const input = path.join(dir, 'input.png')
    const original = await fixture(input, 73, 39)
    const output = path.join(dir, format)
    const manifest = await generateTiles({ input, output, tileSize: 16, format, previewSize: 20 })
    assert.deepEqual(manifest, JSON.parse(await readFile(path.join(output, 'manifest.json'))))
    assert.equal(manifest.maxZoom, 3)
    assert.deepEqual(manifest.levels.map(l => [l.width, l.height]), [[10, 5], [19, 10], [37, 20], [73, 39]])
    let count = 0
    for (const l of manifest.levels) {
      const reconstructed = Buffer.alloc(l.width * l.height * 4)
      assert.equal(l.scaleX, l.width / 73)
      assert.equal(l.scaleY, l.height / 39)
      for (let x = 0; x < l.columns; x++) {
        for (let y = 0; y < l.rows; y++) {
          const url = manifest.url.replace('{z}', l.z).replace('{x}', x).replace('{y}', y)
          const { data, info } = await sharp(path.join(output, url)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
          assert.equal(info.width, Math.min(16, l.width - x * 16))
          assert.equal(info.height, Math.min(16, l.height - y * 16))
          for (let row = 0; row < info.height; row++) {
            data.copy(reconstructed, ((y * 16 + row) * l.width + x * 16) * 4,
              row * info.width * 4, (row + 1) * info.width * 4)
          }
          count++
        }
      }
      const expected = await sharp(input).ensureAlpha().resize(l.width, l.height, { fit: 'fill', kernel: 'nearest' }).raw().toBuffer()
      assert.deepEqual(reconstructed, expected)
      if (l.z === manifest.maxZoom) assert.deepEqual(reconstructed, original)
    }
    assert.equal(count, 24)
    const preview = await sharp(path.join(output, manifest.preview)).metadata()
    assert.equal(preview.width, 20)
    assert.equal(preview.height, 11)
    assert.deepEqual(await readFile(input), await sharp(original, { raw: { width: 73, height: 39, channels: 4 } }).png().toBuffer())
    const second = path.join(dir, 'repeat')
    await generateTiles({ input, output: second, tileSize: 16, format, previewSize: 20 })
    for (const file of await readdir(output, { recursive: true, withFileTypes: true })) {
      if (file.isFile()) {
        const relative = path.relative(output, path.join(file.parentPath, file.name))
        assert.deepEqual(await readFile(path.join(output, relative)), await readFile(path.join(second, relative)))
      }
    }
  })
}

test('small images are not enlarged and EXIF rotation defines the coordinates', async t => {
  const dir = await workspace(t)
  const input = path.join(dir, 'rotated.jpg')
  await sharp({ create: { width: 12, height: 5, channels: 3, background: '#ff6600' } })
    .jpeg().withMetadata({ orientation: 6 }).toFile(input)
  const m = await generateTiles({ input, output: path.join(dir, 'out'), kernel: 'lanczos3' })
  assert.equal(m.width, 5)
  assert.equal(m.height, 12)
  assert.equal(m.maxZoom, 0)
  const tile = await sharp(path.join(dir, 'out/tiles/0/0/0.webp')).ensureAlpha().raw().toBuffer()
  assert.deepEqual(tile, await sharp(input).rotate().ensureAlpha().raw().toBuffer())
  const p = await sharp(path.join(dir, 'out', m.preview)).metadata()
  assert.deepEqual([p.width, p.height], [5, 12])
})

test('validation and corrupt inputs leave no partial output or overwritten files', async t => {
  const dir = await workspace(t)
  const input = path.join(dir, 'corrupt.png')
  await writeFile(input, 'invalid')
  const output = path.join(dir, 'output')
  for (const options of [{}, { tileSize: 0 }, { tileSize: 1.5 }, { tileSize: 4097 }, { previewSize: NaN },
    { format: 'jpeg' }, { kernel: 'bad' }]) {
    await assert.rejects(generateTiles({ input, output, ...options }))
    await assert.rejects(readFile(path.join(output, 'manifest.json')))
  }
  await writeFile(output, 'keep')
  await assert.rejects(generateTiles({ input, output }), /already exists/)
  assert.equal(await readFile(output, 'utf8'), 'keep')
  assert.deepEqual((await readdir(dir)).sort(), ['corrupt.png', 'output'])
})

test('CLI handles spaces, help and invalid arguments', async t => {
  const dir = await workspace(t)
  const input = path.join(dir, 'test image.png')
  const output = path.join(dir, 'map tiles')
  await fixture(input, 1, 1)
  const script = path.resolve('scripts/generate-tiles.mjs')
  const run = args => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' })
  assert.match(run(['--help']), /Usage:/)
  assert.match(run(['--input', input, '--output', output]), /Generated 1 tiles/)
  for (const args of [[], ['--unknown'], ['--input', input, '--output', output], ['--tile-size', 'abc']]) {
    assert.equal(spawnSync(process.execPath, [script, ...args]).status, 1)
  }
})

test('animated input is rejected before output creation', async t => {
  const dir = await workspace(t)
  const input = path.join(dir, 'animated.gif')
  const frames = Buffer.alloc(2 * 4 * 4, 255)
  frames.fill(0, 16)
  await sharp(frames, { raw: { width: 2, height: 4, channels: 4, pageHeight: 2 } }).gif().toFile(input)
  assert.equal((await sharp(input).metadata()).pages, 2)
  await assert.rejects(generateTiles({ input, output: path.join(dir, 'out') }), /multi-page/)
  assert.deepEqual(await readdir(dir), ['animated.gif'])
})

test('decoding failure after metadata leaves no temporary or final directory', async t => {
  const dir = await workspace(t)
  const input = path.join(dir, 'broken.png')
  await fixture(input, 50, 30)
  const png = await readFile(input)
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset)
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      png.fill(0, offset + 8, offset + 8 + length)
    }
    offset += length + 12
  }
  await writeFile(input, png)
  assert.equal((await sharp(input).metadata()).width, 50)
  await assert.rejects(generateTiles({ input, output: path.join(dir, 'out') }))
  assert.deepEqual(await readdir(dir), ['broken.png'])
})
