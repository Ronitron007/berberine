import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const { files } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function sourcesIn(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path).flatMap((name) => sourcesIn(join(path, name)))
}

it('ships each file that a shipped source imports, so a page builds in the packaged app', () => {
  const shipped = files.filter((entry) => entry.startsWith('src/')).flatMap((entry) => sourcesIn(join(root, entry)))
  const isShipped = new Set(shipped)
  const imports = shipped.filter((file) => /\.tsx?$/u.test(file)).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/gu)].map(([, to]) => ({ file, to: join(dirname(file), to) })))
  expect(imports.length).toBeGreaterThan(50)
  expect(imports.filter(({ to }) => !isShipped.has(to)).map(({ file, to }) => `${relative(root, file)} imports ${relative(root, to)}`)).toEqual([])
})
