import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orderRule } from './smoke-on-top.mjs'

test('the order rule names the window that covers another one, or is not on the screen', () => {
  const names = ['the dock', 'the pinned widget', 'the window of the other app']
  assert.equal(orderRule([0, 2, 5], names), undefined)
  assert.equal(orderRule([3, 2, 5], names), 'the pinned widget covers the dock')
  assert.equal(orderRule([0, 6, 5], names), 'the window of the other app covers the pinned widget')
  assert.equal(orderRule([-1, 2, 5], names), 'the dock is not on the screen')
})
