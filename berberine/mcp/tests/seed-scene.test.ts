import { describe, expect, it } from 'vitest'
import { check, guide } from '../widget/seed/scene-slot/src/scene.ts'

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
