import { expect, it } from 'vitest'
import { omittedPart } from '../../../scripts/berberine-omitted-parts.mjs'

it.each([
  ['@deepseek-ai/libreoffice-kit', 'LibreOffice'],
  ['@deepseek-ai/libreoffice-kit/package.json', 'LibreOffice'],
  ['@deepseek-ai/libreoffice-kit-darwin-arm64/bin/dsoffice', 'LibreOffice'],
  ['outer/node_modules/@deepseek-ai/libreoffice-kit-wasm/assets/soffice.data', 'LibreOffice'],
  ['@deepseek-ai\\libreoffice-kit-win32-x64\\bin\\dsoffice.exe', 'LibreOffice'],
  ['sherpa-onnx-darwin-arm64/libonnxruntime.dylib', 'local speech engine'],
  ['sherpa-onnx-node/package.json', 'local speech engine'],
  ['@deepseek-ai/dsh/docs', 'repository docs'],
  ['@deepseek-ai/dsh/docs/brand/inspiration/r0.png', 'repository docs'],
])('leaves %s out of the app', (path, part) => {
  expect(omittedPart(path)).toBe(part)
})

it.each([
  '@deepseek-ai/dsh/lib/bin.js',
  '@deepseek-ai/dsh/src/bin.ts',
  '@deepseek-ai/dsh-office-kit/lib/index.js',
  '@deepseek-ai/dsh-timeline/docs/preview.png',
  '@berberine/mcp/lib/index.js',
  'typescript/lib/lib.es5.d.ts',
  'example/docs/readme.md',
])('keeps %s', (path) => {
  expect(omittedPart(path)).toBeUndefined()
})
