import assert from 'node:assert/strict'
import { test } from 'node:test'
import { capturePageRetry } from './smoke-capture.mjs'

const vizError = () => Object.assign(new Error('UnknownVizError'), { name: 'UnknownVizError' })

function stub(failures) {
  const image = { tag: 'image' }
  const source = {
    calls: 0,
    async capturePage() {
      source.calls += 1
      if (source.calls <= failures) throw vizError()
      return image
    },
  }
  return { source, image }
}

/** Rebuild the helper from its source text, as tools/smoke-desktop.mjs injects it into Electron main. */
function rebuilt() {
  return new Function(`${capturePageRetry.toString()}\nreturn capturePageRetry`)()
}

test('two UnknownVizError rejections, then the image', async () => {
  const { source, image } = stub(2)
  assert.equal(await capturePageRetry(source, 10, 1), image)
  assert.equal(source.calls, 3)
})

test('a capture that always rejects gives the error of the last attempt', async () => {
  const errors = []
  const source = {
    async capturePage() {
      const error = vizError()
      errors.push(error)
      throw error
    },
  }
  await assert.rejects(capturePageRetry(source, 4, 1), (error) => error === errors.at(-1))
  assert.equal(errors.length, 4)
})

test('the helper rebuilt from its source text retries', async () => {
  const { source, image } = stub(2)
  assert.equal(await rebuilt()(source, 10, 1), image)
  assert.equal(source.calls, 3)
})

test('with the defaults, a capture that always rejects is tried 10 times, 200 ms apart', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const settle = () => new Promise(setImmediate)
  const { source } = stub(Infinity)
  let outcome = 'pending'
  capturePageRetry(source).then(() => { outcome = 'resolved' }, (error) => { outcome = error })
  await settle()
  assert.equal(source.calls, 1)
  for (let tries = 2; tries <= 10; tries += 1) {
    t.mock.timers.tick(199)
    await settle()
    assert.equal(source.calls, tries - 1, `try ${tries} waits the full 200 ms`)
    t.mock.timers.tick(1)
    await settle()
    assert.equal(source.calls, tries, `try ${tries} runs 200 ms after try ${tries - 1}`)
  }
  assert.equal(outcome?.name, 'UnknownVizError', `after try 10 the helper gives UnknownVizError, got ${outcome}`)
  t.mock.timers.tick(200)
  await settle()
  assert.equal(source.calls, 10)
})
