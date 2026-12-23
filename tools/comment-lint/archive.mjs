import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repoRoot, trackedPaths } from './git.mjs'
import { findComments } from './rules.mjs'
import { isChecked } from './scope.mjs'

const usage = 'Usage: node tools/comment-lint/archive.mjs <folder> <YYYY-MM-DD>'

const languageOf = (file) => (file.endsWith('.css') ? 'css' : file.endsWith('x') ? 'tsx' : /ts$/u.test(file) ? 'ts' : 'js')

const fenceFor = (text) => {
  const longest = Math.max(0, ...[...text.matchAll(/`+/gu)].map((match) => match[0].length))
  return '`'.repeat(Math.max(3, longest + 1))
}

const markdown = ({ commit, date, count, comments }) => {
  const files = Map.groupBy(comments, (comment) => comment.file)
  const css = comments.filter((comment) => comment.language === 'css').length
  const lines = [
    `# Removed code comments, ${date}`,
    '',
    `The comment linter (\`tools/comment-lint\`) found these comments at commit \`${commit.slice(0, 10)}\`, before their removal.`,
    `The same data is in \`${date}-removed-comments.json\`.`,
    '',
    `- Comments: ${count} (${count - css} in TypeScript and JavaScript files, ${css} in CSS files)`,
    '',
    `- Files: ${files.size}`,
    '',
    '- Not removed: see `tools/comment-lint/rules.mjs`.',
    '',
  ]
  for (const [file, found] of files) {
    lines.push(`## ${file}`, '')
    for (const { line, text, language } of found) {
      const fence = fenceFor(text)
      lines.push(`Line ${line}:`, '', `${fence}${language}`, text, fence, '')
    }
  }
  return lines.join('\n')
}

const main = ([folder, date = '', ...rest]) => {
  if (folder === undefined || !/^\d{4}-\d{2}-\d{2}$/u.test(date) || rest.length > 0) {
    process.stderr.write(`${usage}\n`)
    return 2
  }
  const root = repoRoot(process.cwd())
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  if (git('status', '--porcelain', '--untracked-files=no') !== '') {
    process.stderr.write('Commit your changes first: the archive names the commit that has the comments.\n')
    return 1
  }
  const comments = trackedPaths(root).filter((file) => isChecked(file) && existsSync(join(root, file))).flatMap((file) =>
    findComments(file, readFileSync(join(root, file), 'utf8')).map(({ line, text }) => ({ file, line, language: languageOf(file), text })))
  const record = { commit: git('rev-parse', 'HEAD'), date, count: comments.length, comments }
  const base = join(resolve(folder), `${date}-removed-comments`)
  mkdirSync(resolve(folder), { recursive: true })
  writeFileSync(`${base}.json`, `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
  writeFileSync(`${base}.md`, markdown(record), { flag: 'wx' })
  process.stdout.write(`comment-lint archive: ${comments.length} comments\n`)
  return 0
}

process.exitCode = main(process.argv.slice(2))
