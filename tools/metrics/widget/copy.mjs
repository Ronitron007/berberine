#!/usr/bin/env node
import { copyFile, cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const SCRIPTS = join(HERE, '..')
const TEMPLATE_PAGE = join(HERE, '..', '..', '..', 'berberine', 'mcp', 'widget', 'template', 'page')
const FIXED_FILES = ['index.html', 'main.tsx']

export async function copyWidget(folder) {
  await mkdir(join(folder, 'metrics'), { recursive: true })
  await cp(join(HERE, 'src'), join(folder, 'src'), { recursive: true })
  await cp(join(HERE, 'page'), join(folder, 'page'), { recursive: true })
  for (const name of FIXED_FILES) await copyFile(join(TEMPLATE_PAGE, name), join(folder, 'page', name))
  await writeFile(join(folder, 'page', 'styles.css'), `${await readFile(join(TEMPLATE_PAGE, 'styles.css'), 'utf8')}\n${await readFile(join(HERE, 'page', 'numbers.css'), 'utf8')}`)
  const scripts = (await readdir(SCRIPTS)).filter((name) => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
  for (const name of scripts) await copyFile(join(SCRIPTS, name), join(folder, 'metrics', name))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = resolve(process.argv[2] ?? join(homedir(), 'berberine-widgets', 'numbers'))
  await copyWidget(folder)
  console.log(folder)
}
