import { describe, expect, it } from 'vitest'
import { check, draw, drop, edit, EMPTY, guide, hiddenControls, MAX_DRAWINGS, open, stop, type SceneView } from '../widget/seed/scene-slot/src/scene.ts'

const program = (part: string) => `$open = false\nroot = Stack([Text("Hi"), ${part}])`

const PORTS = ['explode', 'spin']

describe('3D scene: check', () => {
  it.each([
    ['Photo("a.png")', 'Photo'],
    ['Button("Why?", @ToAssistant("Why?"))', '@ToAssistant'],
    ['Button("Read", Action([@Set($open, true), @OpenUrl("https://example.com")]))', '@OpenUrl'],
    ['Button("Copy", @Set($open, true), "primary", @CopyToClipboard("a"))', '@CopyToClipboard'],
    ['Figure("Part", [Box([1, 1, 1], [0, 0, 0], "steel", {}, @ToAssistant("Why?"))])', '@ToAssistant'],
    ['$open ? Button("Why?") : Text("No")', 'a Button with no action'],
  ])('refuses %s', (part, name) => {
    expect(check(program(part), [])).toEqual([expect.stringContaining(name)])
    expect(guide([]).split('\n').find((line) => line.includes('do not work here'))).toContain(name)
  })

  it.each([
    ['a definition', '$explode = 0\nroot = Stack([Text("Hi")])'],
    ['a Slider', 'root = Stack([Slider("pull", 0, 1, 0.01, $explode, "Pull apart")])'],
    ['@Set', 'root = Stack([Button("Open", @Set($explode, 1))])'],
    ['@Reset in an Action', 'root = Stack([Button("Close", Action([@Reset($explode)]))])'],
  ])('refuses %s that moves a port, and names the way out', (_what, text) => {
    expect(check(text, PORTS)).toEqual([expect.stringContaining('only read $explode: put the control in the slot "main"')])
  })

  it('takes a drawing that reads a port, also next to a control of its own', () => {
    const lamp = 'Figure("Lamp", [Group([Box([1, 1, 1])], [0, 0, 0], {explode: $explode + $apart})], {spin: $spin})'
    expect(check(`$apart = 0\nroot = Stack([${lamp}, Slider("apart", 0, 1, 0.01, $apart, "Pull apart"), Button("Same", @Set($apart, $explode))])`, PORTS)).toEqual([])
  })

  it('shows only examples in the guide that pass', () => {
    const examples = guide(PORTS).split('\n\n').filter((block) => block.startsWith('Pattern')).map((block) => block.slice(block.indexOf('\n') + 1))
    expect(examples).toHaveLength(3)
    expect(examples.map((text) => check(text, PORTS))).toEqual([[], [], []])
  })

  it('takes a Button that sets a variable, and the same names as words', () => {
    expect(check(program('Button("Open", @Set($open, true)), Text("Photo( and @OpenUrl(")'), [])).toEqual([])
  })
})

const scene = (words: string) => `root = Stack([title])\ntitle = Text("${words}")`
const drawAll = (names: string[]): SceneView => names.reduce((view, name) => draw(view, name, scene(name), false, PORTS), EMPTY)
const textOf = (view: SceneView, name: string) => view.drawings.find((one) => one.name === name)?.text
const change = (words: string) => ({ change: `title = Text("${words}")`, partial: false })

describe('3D scene: a full slot', () => {
  const names = Array.from({ length: MAX_DRAWINGS }, (_, at) => `Drawing ${String(at)}`)
  const full = drawAll(names)

  it.each([false, true])('refuses a new name and names each drawing (partial %s)', (partial) => {
    expect(() => draw(full, 'Bridge', scene('Bridge'), partial, PORTS)).toThrow(/slot is full.*"Drawing 0".*"Drawing 5".*Ask the user which one can go/)
    expect(full.drawings.map((one) => one.name)).toEqual(names)
  })

  it('still replaces a drawing under its name, and takes a new one after a drop', () => {
    expect(textOf(draw(full, 'Drawing 0', scene('New'), false, PORTS), 'Drawing 0')).toBe(scene('New'))
    const next = draw(drop(full, 'Drawing 2'), 'Bridge', scene('Bridge'), false, PORTS)
    expect(next.drawings.map((one) => one.name)).toEqual([...names.filter((name) => name !== 'Drawing 2'), 'Bridge'])
  })
})

describe('3D scene: an edit after the user opened another drawing', () => {
  const both = drawAll(['Table', 'Bridge'])
  const looking = open(both, 'Table')

  it('changes the drawing of the name, and shows it', () => {
    const next = edit(looking, { ...change('Cables'), rev: both.rev, name: 'Bridge' }, PORTS)
    expect(next.open).toBe('Bridge')
    expect(textOf(next, 'Bridge')).toContain('Cables')
    expect(textOf(next, 'Table')).toBe(scene('Table'))
  })

  it('refuses a rev with no name, which can come from the other slot, and says how to go on', () => {
    expect(() => edit(looking, { ...change('Cables'), rev: 3 }, PORTS)).toThrow(/after rev 3.*"Table" open.*the same rev and with name.*"Bridge" has rev 3/)
    expect(() => edit(both, { ...change('Cables'), rev: 2 }, PORTS)).toThrow(/"Table" has rev 2/)
    expect(() => edit(both, { ...change('Cables'), rev: 2, name: 'Bridge' }, PORTS)).toThrow(/"Bridge" changed after rev 2/)
  })

  it('refuses to end a drawing that the user stopped, with a rev from before the stop', () => {
    const part = draw(EMPTY, 'Bridge', scene('Part'), true, PORTS)
    const stopped = stop(part)
    expect(() => edit(stopped, { ...change('Whole'), rev: part.rev, name: 'Bridge' }, PORTS)).toThrow(/changed after rev 2/)
    expect(() => edit(stopped, { ...change('More'), partial: true, rev: part.rev, name: 'Bridge' }, PORTS)).toThrow(/the user stopped/)
  })

  it('refuses a rev from before a change of that drawing, and a rev that names no drawing', () => {
    const newer = draw(looking, 'Bridge', scene('Newer'), false, PORTS)
    expect(() => edit(newer, { ...change('Cables'), rev: both.rev, name: 'Bridge' }, PORTS)).toThrow(/"Bridge" changed after rev 3, at rev 5/)
    expect(() => edit(newer, { ...change('Cables'), rev: both.rev }, PORTS)).toThrow(/after rev 3.*rev 5.*Call get/)
  })

  it('takes a drawing from before this version, which has no rev, only at the rev of the slot', () => {
    const old: SceneView = { ...both, drawings: both.drawings.map(({ rev: _rev, ...one }) => one) }
    expect(textOf(edit(old, { ...change('Cables'), rev: both.rev }, PORTS), 'Bridge')).toContain('Cables')
    expect(() => edit(open(old, 'Table'), { ...change('Cables'), rev: both.rev, name: 'Bridge' }, PORTS)).toThrow(/changed after rev 3/)
  })
})

describe('3D scene: a control that moves nothing', () => {
  const controls = 'root = Card([Fader("explode"), Look("Fast", {spin: 5})])'
  it('names each port that the open drawing does not read', () => {
    const lamp = 'root = Stack([Figure("Lamp", [Box([1, 1, 1])], {spin: $spin})])'
    expect(hiddenControls(controls, EMPTY, PORTS)).toEqual(PORTS)
    expect(hiddenControls(controls, draw(EMPTY, 'Lamp', lamp, false, PORTS), PORTS)).toEqual(['explode'])
    expect(hiddenControls('root = Card([Fader("spin")])', draw(EMPTY, 'Lamp', lamp, false, PORTS), PORTS)).toEqual([])
    expect(hiddenControls('', EMPTY, PORTS)).toEqual([])
  })
  it('does not take the name of a port in a text as a read', () => {
    expect(hiddenControls('root = Card([Fader("spin")])', drawAll(['$spin']), PORTS)).toEqual(['spin'])
  })
})
