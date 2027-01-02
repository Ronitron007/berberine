import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const order = []
const animations = []
let stage
let go

beforeAll(async () => {
  document.body.innerHTML = '<div data-flip="place"><div data-flip="card"><img data-flip="front"><img data-flip="back"></div></div>'
  HTMLImageElement.prototype.decode = async function () { order.push(`decode ${this.dataset.flip}`) }
  Element.prototype.animate = vi.fn((frames, options) => {
    const made = { frames, options, pause: () => { order.push('pause') }, play: () => { order.push('play') }, cancel: () => { order.push('cancel') } }
    animations.push(made)
    return made
  })
  window.berberineFlip = { onStage: (listener) => { stage = listener }, onGo: (listener) => { go = listener }, drawn: () => { order.push('drawn') } }
  await import('../src/back/flip.ts')
})
beforeEach(() => { order.length = 0; animations.length = 0 })

const STAGE = { to: 'back', ms: 420, front: 'data:image/png;base64,AA', back: 'data:image/png;base64,BB', place: { x: 5, y: 9, width: 320, height: 300 }, perspective: 1284 }

describe('window_manager.back: the page that turns', () => {
  it('draws both pictures at rest first, and turns only at go', async () => {
    stage(STAGE)
    await vi.waitFor(() => { expect(order.at(-1)).toBe('drawn') })
    expect(order).toEqual(['pause', 'decode front', 'decode back', 'drawn'])
    expect(animations[0].frames.transform).toEqual(['rotateY(0deg)', 'rotateY(180deg)'])
    expect(document.querySelector('[data-flip=place]').style).toMatchObject({ left: '5px', top: '9px', width: '320px', height: '300px', perspective: '1284px' })
    go()
    expect(order.at(-1)).toBe('play')
  })

  it('ends the turn before, and turns the other way to the front', async () => {
    stage({ ...STAGE, to: 'front' })
    await vi.waitFor(() => { expect(order.at(-1)).toBe('drawn') })
    expect(order[0]).toBe('cancel')
    expect(animations[0].frames.transform).toEqual(['rotateY(180deg)', 'rotateY(0deg)'])
  })

  it('drops a stage that it cannot read', () => {
    stage({ ...STAGE, to: 'side' })
    expect(order).toEqual([])
  })
})
