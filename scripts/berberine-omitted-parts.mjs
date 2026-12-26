import { readFileSync } from 'node:fs'

const PACKAGE_START = '(?:^|(?:^|/)node_modules/)'
const PATH_END = '(?:/|$)'

export const OMITTED_PARTS = [
  { part: 'LibreOffice', pattern: new RegExp(`${PACKAGE_START}@deepseek-ai/libreoffice-kit(?:-[^/]+)?${PATH_END}`, 'u') },
  { part: 'local speech engine', pattern: new RegExp(`${PACKAGE_START}sherpa-onnx-[^/]+${PATH_END}`, 'u') },
  { part: 'repository docs', pattern: new RegExp(`${PACKAGE_START}@deepseek-ai/dsh/docs${PATH_END}`, 'u') },
]

export const OMITTED_PACKAGES = new Set(readFileSync(new URL('./berberine-omitted-packages.txt', import.meta.url), 'utf8').split(/\r?\n/u).filter(Boolean))

function omittedPackage(path) {
  return path.split(/(?:^|\/)node_modules\//u).map((part) => part.split('/').slice(0, part.startsWith('@') ? 2 : 1).join('/'))
    .find((name) => OMITTED_PACKAGES.has(name))
}

export function omittedPart(path) {
  const normalized = path.replaceAll('\\', '/')
  const part = OMITTED_PARTS.find(({ pattern }) => pattern.test(normalized))?.part
  if (part !== undefined) return part
  const name = omittedPackage(normalized)
  return name === undefined ? undefined : `unused package ${name}`
}
