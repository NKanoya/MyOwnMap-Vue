import { copyFile, cp, mkdir, mkdtemp, lstat, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import sharp from 'sharp'

const help = `Generate a static image pyramid.

Usage: npm run tiles -- --input <image> --output <new-directory>

Options:
  --tile-size <pixels>     Tile side length, 1–4096 (default 512)
  --format <webp|png>      Lossless output format (default webp)
  --kernel <nearest|lanczos3>
                          Resize filter (default nearest, for pixel maps)
  --preview-size <pixels>  Maximum preview side, 1–4096 (default 384)
  --help                  Show this help

The output directory must not exist. No source files are modified.
`

function positiveInteger(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > 4096) {
    throw new Error(`${name} must be an integer between 1 and 4096`)
  }
}

async function requireNewDirectory(output) {
  try {
    await lstat(output)
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  throw new Error(`Output already exists: ${output}. Choose a new directory.`)
}

const encode = (image, format) => format === 'png'
  ? image.png({ compressionLevel: 9 })
  : image.webp({ lossless: true })

/**
 * Coordinates use the EXIF-oriented original, top-left origin, +y down.
 * Each level is resized as a whole before extraction to avoid tile seams.
 */
export async function generateTiles({
  input, output, tileSize = 512, format = 'webp', kernel = 'nearest', previewSize = 384,
} = {}) {
  if (!input || !output) throw new Error('Both --input and --output are required')
  positiveInteger(tileSize, 'tileSize')
  positiveInteger(previewSize, 'previewSize')
  if (!['webp', 'png'].includes(format)) throw new Error('format must be webp or png')
  if (!['nearest', 'lanczos3'].includes(kernel)) throw new Error('kernel must be nearest or lanczos3')
  const destination = path.resolve(output)
  await requireNewDirectory(destination)
  const source = path.resolve(input)
  const metadata = await sharp(source).metadata()
  if (metadata.pages > 1) throw new Error('Animated and multi-page images are not supported')
  const rotated = [5, 6, 7, 8].includes(metadata.orientation)
  const width = rotated ? metadata.height : metadata.width
  const height = rotated ? metadata.width : metadata.height
  if (!width || !height) throw new Error('Cannot determine image dimensions')
  const maxZoom = Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / tileSize)))
  const levels = Array.from({ length: maxZoom + 1 }, (_, z) => {
    const downsample = 2 ** (maxZoom - z)
    const w = Math.ceil(width / downsample)
    const h = Math.ceil(height / downsample)
    return {
      z, width: w, height: h, downsample,
      scaleX: w / width, scaleY: h / height,
      columns: Math.ceil(w / tileSize), rows: Math.ceil(h / tileSize),
    }
  })
  const manifest = {
    version: 1, width, height, tileSize, minZoom: 0, maxZoom, format, kernel,
    overlap: 0, preview: `./preview.${format}`,
    url: `./tiles/{z}/{x}/{y}.${format}`, levels,
  }
  await mkdir(path.dirname(destination), { recursive: true })
  const staging = await mkdtemp(path.join(path.dirname(destination), '.map-tiles-'))
  let ownsDestination = false
  let completed = false
  try {
    // One level buffer at a time; tiles are encoded sequentially to bound memory.
    for (const level of levels) {
      const { data, info } = await sharp(source).rotate().toColourspace('srgb').ensureAlpha()
        .resize(level.width, level.height, { fit: 'fill', kernel })
        .raw().toBuffer({ resolveWithObject: true })
      for (let x = 0; x < level.columns; x++) {
        const directory = path.join(staging, 'tiles', String(level.z), String(x))
        await mkdir(directory, { recursive: true })
        for (let y = 0; y < level.rows; y++) {
          const tile = await encode(sharp(data, { raw: {
            width: info.width, height: info.height, channels: info.channels,
          } }).extract({
            left: x * tileSize, top: y * tileSize,
            width: Math.min(tileSize, level.width - x * tileSize),
            height: Math.min(tileSize, level.height - y * tileSize),
          }), format).toBuffer()
          await writeFile(path.join(directory, `${y}.${format}`), tile)
        }
      }
    }
    const preview = await encode(sharp(source).rotate().resize({
      width: previewSize, height: previewSize, fit: 'inside', withoutEnlargement: true, kernel,
    }), format).toBuffer()
    await writeFile(path.join(staging, `preview.${format}`), preview)
    await writeFile(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    // Claim a new directory exclusively. Copying also works on Windows
    // filesystems that disallow renaming populated directory trees.
    await mkdir(destination)
    ownsDestination = true
    await cp(path.join(staging, 'tiles'), path.join(destination, 'tiles'), {
      recursive: true, force: false, errorOnExist: true,
    })
    await copyFile(path.join(staging, `preview.${format}`), path.join(destination, `preview.${format}`))
    // The manifest is the completion marker. Consumers never see a complete
    // manifest that references files still being written.
    await copyFile(path.join(staging, 'manifest.json'), path.join(destination, 'manifest.json'))
    completed = true
    return manifest
  } finally {
    if (ownsDestination && !completed) {
      await rm(destination, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    }
    // Only remove the unique temporary directory created by this invocation.
    await rm(staging, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string' }, output: { type: 'string' },
    'tile-size': { type: 'string' }, format: { type: 'string' }, kernel: { type: 'string' },
    'preview-size': { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) return console.log(help)
  const manifest = await generateTiles({
    input: values.input, output: values.output, format: values.format, kernel: values.kernel,
    tileSize: values['tile-size'] === undefined ? undefined : Number(values['tile-size']),
    previewSize: values['preview-size'] === undefined ? undefined : Number(values['preview-size']),
  })
  const count = manifest.levels.reduce((sum, l) => sum + l.columns * l.rows, 0)
  console.log(`Generated ${count} tiles in ${manifest.levels.length} levels (${manifest.width} × ${manifest.height})\n${path.resolve(values.output, 'manifest.json')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(`Tile generation failed: ${error.message}`)
    process.exitCode = 1
  })
}
