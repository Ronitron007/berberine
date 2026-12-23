/**
 * The slot `scene` (`scene_slot.interface`): the drawings of a slot, in the language of threejs-lang. `ctx.slot` checks each
 * drawing with the catalog of the shell, which has no Figure, so this file holds the same changes with the parser of
 * threejs-lang. A partial drawing says that more text follows. Each function is pure, and a refusal throws.
 */
import { createParser, mergeStatements } from './vendor/lang.js'
import { GUIDE, ROOT, SCHEMA } from './vendor/catalog.js'

export type Phase = 'partial' | 'stopped' | 'done'
export interface SceneDrawing { name: string, text: string, before: Record<string, number | boolean | string | number[]>, validated: boolean, validationErrors: string[], phase: Phase }
export interface SceneView { drawings: SceneDrawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

export const MAX_DRAWINGS = 6
export const EMPTY: SceneView = { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } }

const parser = createParser(SCHEMA, ROOT)

/** The variables of a program that it does not define and that are no port. A text in quotes holds none. */
function strangers(text: string, ports: string[]): string[] {
  const code = text.replace(/"(?:[^"\\]|\\.)*(?:"|$)/g, '""')
  const own = new Set([...code.matchAll(/^\s*\$([A-Za-z_]\w*)\s*=/gm)].map((one) => one[1]))
  return [...new Set([...code.matchAll(/\$([A-Za-z_]\w*)/g)].map((one) => one[1] ?? ''))].filter((id) => !own.has(id) && !ports.includes(id))
}

/** The errors of a whole program. An empty list means that it can show. */
export function check(text: string, ports: string[]): string[] {
  const { root, meta, queryStatements, mutationStatements } = parser.parse(text)
  const errors = meta.errors.filter((one) => one.severity !== 'warning').map((one) => `${one.code}: ${one.message}`)
  if (meta.incomplete) errors.push('the text is not complete: a bracket, a quote, or a call is not closed. Send partial: true when more text follows')
  if (meta.unresolved.length > 0) errors.push(`these names are used but never defined: ${meta.unresolved.join(', ')}`)
  if (queryStatements.length + mutationStatements.length > 0) errors.push('Query and Mutation do not work in the slot "scene"')
  const unknown = strangers(text, ports)
  if (unknown.length > 0) errors.push(`these variables are not defined, and they are no port: ${unknown.map((id) => `$${id}`).join(', ')}. The ports are: ${ports.map((id) => `$${id}`).join(', ')}`)
  if (errors.length === 0 && (root === null || !/^\s*root\s*=/m.test(text))) errors.push('the text has no root statement. Start with: root = Stack([fig])')
  return errors
}

function named(view: SceneView, name: string): SceneDrawing {
  const found = view.drawings.find((one) => one.name === name)
  if (found === undefined) throw new Error(`there is no drawing "${name}". The drawings are: ${view.drawings.map((one) => one.name).join(', ') || 'none'}. Nothing changed.`)
  return found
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
  const next: SceneDrawing = { name, text, before: {}, validated: true, validationErrors: [], phase: partial ? 'partial' : 'done' }
  const drawings = old ? view.drawings.map((one) => (one === old ? next : one)) : [...view.drawings, next].slice(-MAX_DRAWINGS)
  return { ...view, drawings, open: name, rev: view.rev + 1 }
}

export function edit(view: SceneView, change: string, rev: number | undefined, partial: boolean, ports: string[]): SceneView {
  if (rev !== undefined && rev !== view.rev) throw new Error(`the slot changed after rev ${String(rev)}: it is at rev ${String(view.rev)}, with "${view.open}" open. Nothing changed. Call get, and send the edit again.`)
  const now = named(view, view.open)
  if (partial) refuseStopped(now)
  const text = mergeStatements(now.text, change)
  if (text === now.text) throw new Error('the change replaced nothing. Nothing changed.')
  return draw(view, now.name, text, partial, ports)
}

export function open(view: SceneView, name: string): SceneView {
  named(view, name)
  return { ...view, open: name, rev: view.rev + 1 }
}

export function drop(view: SceneView, name: string): SceneView {
  named(view, name)
  const drawings = view.drawings.filter((one) => one.name !== name)
  return { ...view, drawings, open: view.open === name ? drawings.at(-1)?.name ?? '' : view.open, rev: view.rev + 1 }
}

/** End the open partial drawing. It keeps the parts that it has. */
export function stop(view: SceneView): SceneView {
  if (view.drawings.find((one) => one.name === view.open)?.phase !== 'partial') throw new Error('the open drawing is not partial. Nothing changed.')
  return { ...view, drawings: view.drawings.map((one) => (one.name === view.open ? { ...one, phase: 'stopped' } : one)), rev: view.rev + 1 }
}

/** What the page found at `rev`. A rev that is not the rev of the slot changes nothing. */
export const seen = (view: SceneView, rev: number, errors: string[]): SceneView => (view.rev === rev ? { ...view, seen: { rev, errors } } : view)

export const guide = (ports: string[]): string => `Draw in this slot with draw, edit, open, and drop, and the argument slot: "scene".
- To stream, send draw with partial: true and the whole text so far, or edit with partial: true and the next statements. End with a call without partial. A part shows as soon as its statement is complete.
- When a call says that the user stopped the drawing, send no more partial text.
- These ports are variables of the scene: ${ports.map((id) => `$${id}`).join(', ')}. Do not define them. A control in the slot "main" moves them.
- Query, Mutation, and Photo do not work here.

${GUIDE}`
