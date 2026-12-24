import { describe, expect, it } from 'vitest'
import { check, guide } from '../widget/seed/scene-slot/src/scene.ts'

const program = (part: string) => `$open = false\nroot = Stack([Text("Hi"), ${part}])`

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

  it('takes a Button that sets a variable, and the same names as words', () => {
    expect(check(program('Button("Open", @Set($open, true)), Text("Photo( and @OpenUrl(")'), [])).toEqual([])
  })
})
