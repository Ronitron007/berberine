import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { findComments } from './rules.mjs'
import { isChecked } from './scope.mjs'

const texts = (path, source) => findComments(path, source).map((comment) => comment.text)

describe('isChecked', () => {
  it('checks script and style files of berberine code', () => {
    for (const path of [
      'berberine/mcp/src/index.ts',
      'berberine/shell/src/App.tsx',
      'berberine/shell/page.css',
      'tools/smoke-desktop.mjs',
      'apps/desktop/src/berberine-dock.ts',
      'apps/desktop/tests/berberine-dock.spec.ts',
      'apps/desktop/scripts/berberine-icon.mjs',
      'apps/desktop/src/preload-widget-bar.ts',
    ]) {
      assert.equal(isChecked(path), true, path)
    }
  })

  it('skips DSH code, data files and other languages', () => {
    for (const path of [
      'apps/desktop/src/main.ts',
      'packages/util/home-paths/src/index.ts',
      'berberine/trim/cordis.patch.yml',
      'berberine/shell/src/fonts/BricolageGrotesque-OFL.txt',
      'berberine/mcp/package.json',
      'tools/verify-import.sh',
    ]) {
      assert.equal(isChecked(path), false, path)
    }
  })

  it('skips the generated tokens sheet, the types in the guide for agents, and the files that the install compares by hash', () => {
    for (const path of [
      'berberine/shell/src/berberine-tokens.css',
      'berberine/shell/src/skin/base.css',
      'berberine/mcp/widget/widget.d.ts',
      'berberine/mcp/widget/template/page/main.tsx',
      'berberine/mcp/widget/template/src/index.ts',
      'berberine/mcp/widget/seed/canvas/page/main.tsx',
      'berberine/mcp/widget/seed/canvas/page/styles.css',
      'berberine/mcp/widget/seed/scene-slot/page/vendor/scene.js',
      'berberine/mcp/widget/seed/scene-slot/src/vendor/lang.d.ts',
    ]) {
      assert.equal(isChecked(path), false, path)
    }
    assert.equal(isChecked('berberine/mcp/widget/seed/canvas/page/child.tsx'), true)
    assert.equal(isChecked('berberine/mcp/widget/seed/canvas/src/index.ts'), true)
    assert.equal(isChecked('berberine/shell/src/vendor/scene.js'), true)
  })
})

const KEPT = [
  '// @vitest-environment jsdom',
  '// @vitest-environment node',
  '/// <reference types="vite/client" />',
  '// @ts-check',
  '// @ts-expect-error a reason',
  '/* @ts-ignore */',
  '// oxlint-disable-next-line typescript/no-unnecessary-condition -- a reason',
  '/* oxlint-disable no-var */',
  '// eslint-enable no-var',
  '/* @vite-ignore */',
  '/* #__PURE__ */',
  '/*@__PURE__*/',
  '//# sourceMappingURL=index.js.map',
  '/*! banner */',
  '/** @license MIT */',
  '// ignore-error: a reason',
  '// name-check: old-name',
]

describe('findComments', () => {
  it('keeps each comment that a tool or a check reads', () => {
    for (const comment of KEPT) assert.deepEqual(texts('tools/a.mjs', `${comment}\nconst a = 1\n`), [], comment)
    assert.deepEqual(texts('berberine/x/a.css', '/* css-selector-gate: a reason */\n* { color: red }\n'), [])
  })

  it('removes a comment that only names a directive', () => {
    for (const comment of ['// plain', '// ignore-error:', '// see oxlint-disable', '/** The marker `name-check: old-name`. */', '// a berberine-trim: edit']) {
      assert.deepEqual(texts('tools/a.mjs', `const a = 1\n${comment}\n`), [comment])
    }
  })

  it('keeps the old lines below a berberine-trim marker, and removes a comment after them', () => {
    const source = '// before\n// berberine-trim: a reason; old lines:\n// const a = 1\n// const b = 2\nconst a = 2 // after\n// later\n'
    assert.deepEqual(texts('tools/a.mjs', source), ['// before', '// after', '// later'])
  })

  it('keeps the reason in an empty catch, which the slop gate reads', () => {
    const source = [
      'try { run() } catch { /* gone */ }',
      'try { run() } catch (error) {',
      '  // one',
      '  // two',
      '}',
      'run().catch(() => { /* gone */ })',
      'try { run() } catch { /* handled */ stop() }',
      'run().then(() => { /* nothing */ })',
    ].join('\n')
    assert.deepEqual(texts('tools/a.mjs', source), ['/* handled */', '/* nothing */'])
  })

  it('keeps doc comments in the folder of the component guide, and removes the other comments there', () => {
    const source = '/** A part. @program none: x */\nexport function Part() {\n  // inline\n  return null\n}\n'
    assert.deepEqual(texts('berberine/shell/src/ui/part.tsx', source), ['// inline'])
    assert.deepEqual(texts('berberine/shell/src/other.tsx', source), ['/** A part. @program none: x */', '// inline'])
  })
})
