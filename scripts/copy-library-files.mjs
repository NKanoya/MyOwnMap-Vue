import { copyFileSync } from 'node:fs'

// Keep the published type declarations and optional CSS export available.
copyFileSync(new URL('../src/types.d.ts', import.meta.url), new URL('../dist/types.d.ts', import.meta.url))
copyFileSync(new URL('../src/styles.css', import.meta.url), new URL('../dist/index.css', import.meta.url))
