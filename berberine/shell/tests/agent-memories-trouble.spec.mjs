import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { five, openDetail, tick, typed, WISH } from './agent-memories-fixture.mjs'

describe('agent_memory.panel: berberine cannot read what was saved', () => {
  it('says so in place of an empty list, and lets the user start a new list', async () => {
    const page = await openDetail({ damaged: true })
    expect(page.find('memory-unreadable').textContent).toBe('berberine cannot read what was saved here. You can start a new list.')
    expect(page.find('memory-example')).toBeNull()
    expect(page.find('memory-total')).toBeNull()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    await page.press(page.find('memory-save'))
    expect(page.find('memory-unreadable')).toBeNull()
    expect(page.texts()).toEqual([WISH])
    expect(page.find('memory-total').textContent).toBe('1 of 5')
  })

  it('does not offer a new list while the widget is off', async () => {
    const page = await openDetail({ damaged: true, status: { kind: 'turned-off' } })
    expect(page.find('memory-unreadable').textContent).toBe('berberine cannot read what was saved here.')
    expect(page.find('memory-add')).toBeNull()
  })

  it('keeps the typed text of an edit, and does not say that the line was deleted', async () => {
    const page = await openDetail({ memories: ['one'] })
    await page.press(page.find('memory-edit', page.row('m0')))
    page.type('mine')
    page.broken.now = true
    await page.refresh()
    expect(typed(page.section())).toBe('mine')
    expect(page.find('memory-notice').textContent).toBe('Save starts a new list with this line.')
  })
})

describe('agent_memory.panel: berberine did not answer', () => {
  it('says that it is not known, and a second Save makes no second line when the first one was saved', async () => {
    const page = await openDetail({ memories: ['one'] })
    await page.press(page.find('memory-add'))
    page.type(WISH)
    page.lost.answer = true
    page.lost.reads = true
    await page.press(page.find('memory-save'))
    expect(page.find('memory-error').textContent).toBe('Something went wrong, so it is not known if this was saved. Look at the list before you save again. Reason: fetch failed')
    expect(typed(page.section())).toBe(WISH)
    page.lost.reads = false
    await page.press(page.find('memory-save'))
    expect(await page.stored()).toEqual(['one', WISH])
    expect(page.texts()).toEqual(['one', WISH])
    expect(page.find('memory-editor')).toBeNull()
  })

  it('reads the list again, shows the line that was saved, and Save then only closes the box', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    page.lost.answer = true
    await page.press(page.find('memory-save'))
    expect(page.texts()).toEqual([WISH])
    expect(page.find('memory-notice').textContent).toBe('This line is saved already.')
    await page.press(page.find('memory-save'))
    expect(await page.stored()).toEqual([WISH])
    expect(page.find('memory-editor')).toBeNull()
  })

  it('saves on the second Save when the first one did not arrive', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    page.refuse.next = { message: 'fetch failed' }
    await page.press(page.find('memory-save'))
    expect(page.find('memory-error').textContent).toContain('it is not known if this was saved')
    await page.press(page.find('memory-save'))
    expect(await page.stored()).toEqual([WISH])
  })

  it('gives the reason when berberine answers with an error, and saves on the second Save', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    page.refuse.next = { message: 'the disk is full' }
    await page.press(page.find('memory-save'))
    expect(page.find('memory-error').textContent).toMatch(/^Something went wrong, .* Reason: the disk is full$/u)
    expect(typed(page.section())).toBe(WISH)
    await page.press(page.find('memory-save'))
    expect(await page.stored()).toEqual([WISH])
  })

  it('shows after a lost answer of an edit that the text is saved', async () => {
    const page = await openDetail({ memories: ['one'] })
    await page.press(page.find('memory-edit', page.row('m0')))
    page.type('eins')
    page.lost.answer = true
    await page.press(page.find('memory-save'))
    expect(page.find('memory-notice').textContent).toBe('This line is saved already.')
  })
})

describe('agent_memory.panel: each control', () => {
  it('lets a user with 5 lines change each one', async () => {
    const page = await openDetail({ memories: five })
    for (const id of ['m0', 'm1', 'm2', 'm3', 'm4']) {
      await page.press(page.find('memory-edit', page.row(id)))
      page.type(`new ${id}`)
      await page.press(page.find('memory-save', page.row(id)))
    }
    expect(await page.stored()).toEqual(['new m0', 'new m1', 'new m2', 'new m3', 'new m4'])
  })

  it('sends one write for a Save and an Enter while the first one runs', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    let go
    page.slow.write = new Promise((done) => { go = done })
    await page.press(page.find('memory-save'))
    for (const held of [{ metaKey: true }, { ctrlKey: true }]) {
      act(() => { page.section().querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...held, bubbles: true, cancelable: true })) })
    }
    await page.press(page.find('memory-save'))
    expect(page.calls).toHaveLength(1)
    go()
    await tick()
    await tick()
    expect(await page.stored()).toEqual([WISH])
  })

  it('names the line in each delete button, before and while it asks', async () => {
    const page = await openDetail({ memories: ['one', 'two'] })
    const bin = () => page.find('confirm-button', page.row('m1'))
    expect(bin().getAttribute('aria-label')).toBe('Delete: two')
    await page.press(bin())
    expect(bin().getAttribute('aria-label')).toBe('Delete? two')
  })

  it('takes a line that is gone already away, with no error', async () => {
    const page = await openDetail({ memories: ['one', 'two'] })
    await page.unseen({ op: 'remove', id: 'm0' })
    let go
    page.slow.read = new Promise((done) => { go = done })
    await page.remove('m0')
    expect(page.find('memory-error')).toBeNull()
    go()
    await tick()
    await tick()
    expect(page.texts()).toEqual(['two'])
    expect(page.find('memory-error')).toBeNull()
    expect(document.activeElement).toBe(page.find('memory-edit', page.row('m1')))
  })

  it('reads the widget again after a refusal, so that the list is right', async () => {
    const page = await openDetail({ memories: five.slice(0, 4) })
    await page.press(page.find('memory-add'))
    page.type(WISH)
    await page.unseen({ op: 'add', text: 'five' })
    await page.press(page.find('memory-save'))
    expect(page.texts()).toEqual(five)
    expect(page.find('memory-blocked').textContent).toBe('All 5 are in use. Change or delete one to add another.')
    expect(typed(page.section())).toBe(WISH)
  })
})

describe('agent_memory.panel: the focus', () => {
  const focused = () => document.activeElement

  it('goes after a delete to the next line, then to the last line, then to Add', async () => {
    const page = await openDetail({ memories: ['one', 'two', 'three'] })
    await page.remove('m1')
    expect(focused()).toBe(page.find('memory-edit', page.row('m2')))
    await page.remove('m2')
    expect(focused()).toBe(page.find('memory-edit', page.row('m0')))
    await page.remove('m0')
    expect(focused()).toBe(page.find('memory-add'))
  })

  it('goes to Add after the fourth add, and to the new line after the fifth', async () => {
    const page = await openDetail({ memories: five.slice(0, 3) })
    for (const text of ['four', 'five']) {
      await page.press(page.find('memory-add'))
      expect(focused()).toBe(page.section().querySelector('textarea'))
      page.type(text)
      await page.press(page.find('memory-save'))
      if (text === 'four') expect(focused()).toBe(page.find('memory-add'))
    }
    expect(focused()).toBe([...page.section().querySelectorAll('[data-brne=memory-edit]')][4])
  })

  it('goes back to the line after a change', async () => {
    const page = await openDetail({ memories: ['one', 'two'] })
    await page.press(page.find('memory-edit', page.row('m0')))
    page.type('eins')
    await page.press(page.find('memory-save'))
    expect(focused()).toBe(page.find('memory-edit', page.row('m0')))
  })
})
