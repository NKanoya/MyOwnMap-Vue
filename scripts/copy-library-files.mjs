import { copyFileSync } from 'node:fs'

for (const [source, target] of [['src/types.d.ts', 'dist/types.d.ts'], ['src/styles.css', 'dist/index.css']]) {
  copyFileSync(new URL(`../${source}`, import.meta.url), new URL(`../${target}`, import.meta.url))
}
