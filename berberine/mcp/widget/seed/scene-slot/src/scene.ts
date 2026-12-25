import { z } from 'zod'
import { createParser, mergeStatements } from './vendor/lang.js'
import { GUIDE, ROOT, SCHEMA } from './vendor/catalog.js'

export type Phase = 'partial' | 'stopped' | 'done'
export interface SceneDrawing { name: string, text: string, before: Record<string, number | boolean | string | number[]>, validated: boolean, validationErrors: string[], phase: Phase, rev?: number, bare?: boolean }
export interface SceneView { drawings: SceneDrawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

export const EMPTY: SceneView = { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } }

const parser = createParser(SCHEMA, ROOT)

const propsOf = z.record(z.string(), z.unknown())
const part = z.union([
  z.object({ typeName: z.string(), props: propsOf }).transform(({ typeName, props }) => ({ name: typeName, props, args: [] })),
  z.object({ k: z.literal('Comp'), name: z.string(), mappedProps: propsOf.default({}), args: z.array(z.unknown()).default([]) }).transform(({ name, mappedProps, args }) => ({ name, props: mappedProps, args })),
])
const DEAD_STEPS = ['ToAssistant', 'OpenUrl', 'CopyToClipboard']

function deadParts(root: unknown): string[] {
  const found = new Set<string>()
  JSON.stringify(root, (_key, node: unknown) => {
    const { data } = part.safeParse(node)
    if (data?.name === 'Photo') found.add('Photo does not work here: leave it out')
    if (data !== undefined && DEAD_STEPS.includes(data.name)) found.add(`@${data.name} does nothing here: use @Set or @Reset, or leave it out`)
    if (data?.name === 'Button' && (data.props.action ?? null) === null) found.add('a Button with no action does nothing here: give it @Set or @Reset, or leave it out')
    return node
  })
  return [...found]
}

const codeOf = (text: string): string => text.replace(/"(?:[^"\\]|\\.)*(?:"|$)/g, '""')
const variablesIn = (code: string): string[] => [...code.matchAll(/\$([A-Za-z_]\w*)/g)].map((one) => one[1] ?? '')
const definedIn = (code: string): string[] => [...code.matchAll(/^\s*\$([A-Za-z_]\w*)\s*=(?!=)/gm)].map((one) => one[1] ?? '')

const variable = z.object({ k: z.literal('StateRef'), n: z.string() })
const CONTROLS = ['Slider', 'Toggle', 'Input', 'Select']

function movedPorts(root: unknown, own: string[], ports: string[]): string[] {
  const found = new Set(own)
  JSON.stringify(root, (_key, node: unknown) => {
    const { data } = part.safeParse(node)
    if (data === undefined) return node
    const targets = [...(CONTROLS.includes(data.name) ? [data.props.value] : []), ...(data.name === 'Set' ? data.args.slice(0, 1) : []), ...(data.name === 'Reset' ? data.args : [])]
    for (const target of targets) found.add(variable.safeParse(target).data?.n.slice(1) ?? '')
    return node
  })
  return ports.filter((id) => found.has(id))
}

function strangers(code: string, own: string[], ports: string[]): string[] {
  return [...new Set(variablesIn(code))].filter((id) => !own.includes(id) && !ports.includes(id))
}

export function check(text: string, ports: string[]): string[] {
  const { root, meta, queryStatements, mutationStatements } = parser.parse(text)
  const errors = meta.errors.filter((one) => one.severity !== 'warning').map((one) => `${one.code}: ${one.message}`)
  if (meta.incomplete) errors.push('the text is not complete: a bracket, a quote, or a call is not closed. Send partial: true when more text follows')
  if (meta.unresolved.length > 0) errors.push(`these names are used but never defined: ${meta.unresolved.join(', ')}`)
  if (queryStatements.length + mutationStatements.length > 0) errors.push('Query and Mutation do not work in the slot "scene"')
  errors.push(...deadParts(root))
  const code = codeOf(text)
  const own = definedIn(code)
  const moved = movedPorts(root, own, ports)
  if (moved.length > 0) errors.push(`the drawing can only read ${moved.map((id) => `$${id}`).join(', ')}: put the control in the slot "main", or give the variable of the drawing another name`)
  const unknown = strangers(code, own, ports)
  if (unknown.length > 0) errors.push(`these variables are not defined, and they are no port: ${unknown.map((id) => `$${id}`).join(', ')}. The ports are: ${ports.map((id) => `$${id}`).join(', ')}`)
  if (errors.length === 0 && (root === null || !/^\s*root\s*=/m.test(text))) errors.push('the text has no root statement. Start with: root = Stack([fig])')
  return errors
}

export function hiddenControls(controls: string, view: SceneView, ports: string[]): string[] {
  const read = variablesIn(codeOf(view.drawings.find((one) => one.name === view.open)?.text ?? ''))
  return ports.filter((id) => new RegExp(`"${id}"|\\b${id}\\s*:`).test(controls) && !read.includes(id))
}

const changed = (view: SceneView, change: Partial<SceneView>): SceneView => ({ ...view, ...change, rev: view.rev + 1 })

function named(view: SceneView, name: string): SceneDrawing {
  const names = view.drawings.map((one) => one.name)
  const found = view.drawings[names.indexOf(name)]
  if (found !== undefined) return found
  const others = names.length === 0 ? 'The slot is empty' : `The drawings are: ${names.join(', ')}`
  throw new Error(`there is no drawing "${name}". ${others}. Nothing changed.`)
}

function refuseStopped(drawing: SceneDrawing): void {
  if (drawing.phase === 'stopped') throw new Error(`the user stopped the drawing "${drawing.name}". Nothing changed. Send no more partial text for it.`)
}

export function draw(view: SceneView, name: string, text: string, partial: boolean, ports: string[]): SceneView {
  const old = view.drawings.find((one) => one.name === name)
  if (partial && old) refuseStopped(old)
  if (!partial) {
    const errors = check(text, ports)
    if (errors.length > 0) throw new Error(`the drawing "${name}" did not pass the check. Nothing changed. Fix these and send it again:\n- ${errors.join('\n- ')}`)
  }
  const next: SceneDrawing = { name, text, before: {}, validated: true, validationErrors: [], phase: partial ? 'partial' : 'done', rev: view.rev + 1, ...(old?.bare === true ? { bare: true } : {}) }
  const drawings = old ? view.drawings.map((one) => (one === old ? next : one)) : [...view.drawings, next]
  return changed(view, { drawings, open: name })
}

export interface Edit { change: string, rev?: number | undefined, name?: string | undefined, partial: boolean }

function moved(view: SceneView, rev: number): Error {
  const last = view.drawings.find((one) => one.rev === rev)
  const step = last === undefined ? 'Call get with the name of the drawing that you mean, read it, and send the edit again with that name and the new rev.' : `Send the edit again with the same rev and with name, the drawing that you mean. "${last.name}" has rev ${String(rev)}.`
  return new Error(`the slot changed after rev ${String(rev)}: it is at rev ${String(view.rev)}, with "${view.open}" open. Nothing changed. ${step}`)
}

function drawingOf(view: SceneView, { rev, name, partial }: Edit): SceneDrawing {
  if (name === undefined && rev !== undefined && rev !== view.rev) throw moved(view, rev)
  const drawing = named(view, name ?? view.open)
  if (partial) refuseStopped(drawing)
  const changedAt = drawing.rev ?? view.rev
  if (rev !== undefined && changedAt > rev) throw new Error(`the drawing "${drawing.name}" changed after rev ${String(rev)}, at rev ${String(changedAt)}. Nothing changed. Call get with name: "${drawing.name}", read it, and send the edit again with rev ${String(view.rev)}.`)
  return drawing
}

export function edit(view: SceneView, one: Edit, ports: string[]): SceneView {
  const now = drawingOf(view, one)
  const text = mergeStatements(now.text, one.change)
  if (text === now.text) throw new Error('the change replaced nothing. Nothing changed.')
  return draw(view, now.name, text, one.partial, ports)
}

export function open(view: SceneView, name: string): SceneView {
  named(view, name)
  return changed(view, { open: name })
}

export function drop(view: SceneView, name: string): SceneView {
  named(view, name)
  const drawings = view.drawings.filter((one) => one.name !== name)
  return changed(view, { drawings, open: view.open === name ? drawings.at(-1)?.name ?? '' : view.open })
}

export function putBack(view: SceneView, drawing: SceneDrawing, at: number): SceneView {
  return changed(view, { drawings: view.drawings.toSpliced(at, 0, drawing), open: drawing.name })
}

export function showControls(view: SceneView, name: string, shown: boolean): SceneView {
  const now = named(view, name)
  const { bare: _bare, ...rest } = now
  return { ...view, drawings: view.drawings.map((one) => (one === now ? { ...rest, ...(shown ? {} : { bare: true }) } : one)) }
}

export type ListedDrawing = Omit<SceneDrawing, 'text'> & { text?: string }
export type ListedView = Omit<SceneView, 'drawings'> & { drawings: ListedDrawing[] }

export function listed(view: SceneView, name?: string): ListedView {
  if (name !== undefined) named(view, name)
  return { ...view, drawings: view.drawings.map(({ text, ...one }) => (one.name === view.open || one.name === name ? { ...one, text } : one)) }
}

export function stop(view: SceneView): SceneView {
  const now = view.drawings.find((one) => one.name === view.open)
  if (now?.phase !== 'partial') throw new Error('the open drawing is not partial. Nothing changed.')
  const stopped: SceneDrawing = { ...now, phase: 'stopped', rev: view.rev + 1 }
  return changed(view, { drawings: view.drawings.map((one) => (one === now ? stopped : one)) })
}

export const seen = (view: SceneView, rev: number, errors: string[]): SceneView => (view.rev === rev ? { ...view, seen: { rev, errors } } : view)

const HEIGHT_WORDS = / \(options: \{height: \d+\} to \{height: \d+\}\)|height\?: number, |height: \d+, (?=tilt)/g

export const guide = (ports: string[]): string => `Draw in this slot with draw, edit, open, and drop, and the argument slot: "scene".
- To stream, send draw with partial: true and the whole text so far, or edit with partial: true and the next statements. End with a call without partial. A part shows as soon as its statement is complete.
- When a call says that the user stopped the drawing, send no more partial text.
- These ports are variables of the scene: ${ports.map((id) => `$${id}`).join(', ')}. The drawing can only read them, and a control in the slot "main" moves them. For a control inside the drawing, define a variable with another name. The window hides the control of a port that the open drawing does not read: hidden in the answer of draw and edit names it.
- The slot keeps each drawing, with no limit. Give a new thing a new name: a draw with an old name replaces that drawing. Drop a drawing only when the user asks for it.
- Give edit the name of the drawing and the rev of your last draw or edit in this slot: it works also when the user opened another drawing.
- Query, Mutation, Photo, @ToAssistant, @OpenUrl, @CopyToClipboard, the share of a Button, and a Button with no action do not work here, also where the text below names them: draw refuses them. In an action, use only @Set and @Reset.
- The window sets the height of a Figure: it fills the space that the Text and the controls leave, so leave options.height out. Two lines of Text and one row of controls fit in a small window, above or below the Figure.

${GUIDE.replace(HEIGHT_WORDS, '').replaceAll('$explode', '$apart').replace('Slider("explode"', 'Slider("apart"')}`
