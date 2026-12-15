/**
 * The widget `canvas3d`: a 3D scene that agents draw on with actions, and that the operator orbits with the mouse.
 * The host half keeps the scene: a flat map of plain JSON elements (sphere, box, capsule, cylinder, cone, torus, plane,
 * text) and the camera. Each call is complete here, also while the window is hidden. The page only renders the answer
 * of `get` with three.js and @react-three/fiber (kit extras), and keeps the orbit of the operator local.
 * Units: 1 unit is about 1 metre. y is up. The ground is the plane y = 0.
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const SLUG = 'canvas3d'
const MAX_ELEMENTS = 64
const LIMIT = 1000

type Vec3 = [number, number, number]
interface Camera { position: Vec3, target: Vec3 }
type El = z.infer<typeof Element>
interface State {
  elements: Record<string, El>
  /** The ids in draw order. */
  order: string[]
  nextId: number
  camera: Camera
  /** Bumps on each write. */
  rev: number
  /** Bumps on each camera action, so the page moves its view to the stored camera. */
  cameraRev: number
}

const DEFAULT_CAMERA: Camera = { position: [6, 4.5, 8], target: [0, 1, 0] }
const initialState: State = { elements: {}, order: [], nextId: 1, camera: DEFAULT_CAMERA, rev: 0, cameraRev: 0 }

// The CSS named colors, as three.js Color.setStyle knows them.
const CSS_NAMES = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood '
  + 'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey '
  + 'darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey '
  + 'darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite '
  + 'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon '
  + 'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue '
  + 'lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid '
  + 'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin '
  + 'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff '
  + 'peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver '
  + 'skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow '
  + 'yellowgreen').split(' '))

const coord = z.number().min(-LIMIT).max(LIMIT)
const len = z.number().positive().max(200)
const vec3 = z.tuple([coord, coord, coord])
const Color = z.string().trim().toLowerCase().refine((v) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(v) || CSS_NAMES.has(v), { message: 'give a hex value (#rgb or #rrggbb) or a CSS color name' })
const Id = z.string().regex(/^[A-Za-z0-9_.-]{1,40}$/, 'letters, digits, _ . -, at most 40 characters')

/** The fields of each placed element. rotation: euler degrees [x, y, z], applied in XYZ order. */
const placed = { id: Id, position: vec3.default([0, 0, 0]), rotation: vec3.default([0, 0, 0]), color: Color.default('#d8d2c8') }

const Element = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sphere'), ...placed, radius: len.default(0.5) }).strict(),
  z.object({ type: z.literal('box'), ...placed, size: z.tuple([len, len, len]).default([1, 1, 1]), corner: z.number().min(0).max(100).default(0.08) }).strict(),
  z.object({ type: z.literal('capsule'), id: Id, a: vec3, b: vec3, radius: len.default(0.2), color: placed.color }).strict(),
  z.object({ type: z.literal('cylinder'), ...placed, radius: len.default(0.5), radiusTop: z.number().min(0).max(200).optional(), height: len.default(1) }).strict(),
  z.object({ type: z.literal('cone'), ...placed, radius: len.default(0.5), height: len.default(1) }).strict(),
  z.object({ type: z.literal('torus'), ...placed, radius: len.default(0.6), tube: len.default(0.2) }).strict(),
  z.object({ type: z.literal('plane'), ...placed, size: z.tuple([len, len]).default([4, 4]) }).strict(),
  z.object({ type: z.literal('text'), id: Id, position: vec3, text: z.string().min(1).max(200), color: Color.default('#1d1d1d'), fontSize: z.number().min(8).max(48).default(13) }).strict(),
])
const TYPES = ['sphere', 'box', 'capsule', 'cylinder', 'cone', 'torus', 'plane', 'text'] as const

/** The input of `add`: an element whose id is optional. */
const Input = z.looseObject({ type: z.enum(TYPES), id: Id.optional() })
/** The input of `update`: the id and the fields to change. The type does not change. */
const Change = z.looseObject({ id: Id }).refine((c) => !('type' in c), { message: 'the type of an element does not change; remove it and add it again' })

/** Parse one element, and name it in the error. */
function parse(raw: unknown, what: string): El {
  const parsed = Element.safeParse(raw)
  if (parsed.success) {
    const el = parsed.data
    if (el.type === 'torus' && el.tube >= el.radius) throw new Error(`${what}: tube must be smaller than radius`)
    if (el.type === 'box' && el.corner > Math.min(...el.size) / 2) throw new Error(`${what}: corner must be at most half of the smallest side`)
    return el
  }
  throw new Error(`${what}: ${z.prettifyError(parsed.error)}`)
}

const r2 = (n: number): number => Math.round(n * 100) / 100
const v = (p: Vec3): string => p.map(r2).join(',')
function line(e: El): string {
  switch (e.type) {
    case 'capsule': return `${e.id} capsule a=${v(e.a)} b=${v(e.b)} r=${r2(e.radius)} ${e.color}`
    case 'text': return `${e.id} text at=${v(e.position)} "${e.text}"`
    default: {
      const dims = e.type === 'box' ? `size=${v(e.size)}` : e.type === 'plane' ? `size=${e.size.map(r2).join('x')}`
        : e.type === 'torus' ? `r=${r2(e.radius)} tube=${r2(e.tube)}` : e.type === 'sphere' ? `r=${r2(e.radius)}` : `r=${r2(e.radius)} h=${r2(e.height)}`
      const rot = e.rotation.some((x) => x !== 0) ? ` rot=${v(e.rotation)}` : ''
      return `${e.id} ${e.type} at=${v(e.position)} ${dims}${rot} ${e.color}`
    }
  }
}

const GUIDE = `canvas3d: a 3D scene. 1 unit is about 1 metre. y is up, x is right, z is toward the default camera.
The ground is the plane y = 0 and catches shadows: put objects on it (a sphere of radius 0.5 sits at y = 0.5).
Keep a scene inside about -10..10 on x and z, and 0..10 on y. At most ${String(MAX_ELEMENTS)} elements.
add {elements:[...]}: each element has type, id? (else el1, el2, ...), color? (hex or CSS name).
  Placed types also take position:[x,y,z] (the centre, default [0,0,0]) and rotation:[x,y,z] in degrees (XYZ order).
  {type:"sphere", radius}            {type:"box", size:[w,h,d], corner? (rounded edge radius, default 0.08)}
  {type:"cylinder", radius, height, radiusTop?}   {type:"cone", radius, height} (tip up)
  {type:"torus", radius, tube} (ring in the x-y plane; rotation [90,0,0] lays it flat)
  {type:"plane", size:[w,d]} (flat, horizontal)
  {type:"capsule", a:[x,y,z], b:[x,y,z], radius} (a limb from a to b; no position or rotation)
  {type:"text", position:[x,y,z], text, fontSize? (px, default 13)} (a label that faces the screen)
update {changes:[{id, ...fields}]}: change any field except type, for example {id:"head", position:[0,1.8,0], color:"tomato"}.
remove {ids:[...]}, clear {}.
camera {position?:[x,y,z], target?:[x,y,z]}: the view that the page shows and that "Reset view" returns to.
Queries: get (all elements, the camera, rev), tree (one line per element), guide (this text).
Tips: build a figure from overlapping spheres and capsules (they read as one smooth form); give related parts one color
family; label key parts with text a little above them; aim the camera at the middle of the scene.
Example, a snowman: [{type:"sphere",id:"base",position:[0,0.6,0],radius:0.6,color:"white"},
  {type:"sphere",id:"body",position:[0,1.4,0],radius:0.42,color:"white"},{type:"sphere",id:"head",position:[0,2,0],radius:0.28,color:"white"},
  {type:"cone",id:"nose",position:[0,2,0.36],rotation:[90,0,0],radius:0.05,height:0.25,color:"orange"},
  {type:"text",id:"t",position:[0,2.6,0],text:"Snowman"}], then camera {position:[3,2.5,4], target:[0,1.2,0]}.`

const answer = (s: State) => ({ count: s.order.length, elements: s.order.map((id) => s.elements[id]!), camera: s.camera, rev: s.rev, cameraRev: s.cameraRev })

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

const PROGRAM = `root = Card([Scene(s)])
s = Query("get", {}, {count: 0, elements: [], camera: null, rev: 0, cameraRev: 0})
`

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'Canvas 3D',
    catalog: 'canvas3d@1',
    window: { layer: 'normal', width: 720, height: 540, resizable: true },
    program: PROGRAM,
    initialState,
    actions: [
      {
        name: 'add', kind: 'mutation', args: z.object({ elements: z.array(Input).min(1).max(MAX_ELEMENTS) }),
        handler: async ({ elements }, w) => {
          const st = w.state
          if (st.order.length + elements.length > MAX_ELEMENTS) throw new Error(`the scene holds at most ${String(MAX_ELEMENTS)} elements; it has ${String(st.order.length)}. Remove some first`)
          const next = { ...st.elements }
          const order = [...st.order]
          let nextId = st.nextId
          const ids: string[] = []
          elements.forEach((input, index) => {
            let id = input.id
            if (id === undefined) { do id = `el${String(nextId++)}`; while (id in next) }
            else if (id in next) throw new Error(`element ${String(index)}: the id ${id} exists; use update, or another id`)
            next[id] = parse({ ...input, id }, `element ${String(index)} (${id})`)
            order.push(id)
            ids.push(id)
          })
          const s = await w.update((cur) => ({ ...cur, elements: next, order, nextId, rev: cur.rev + 1 }))
          return { added: ids, count: s.order.length, rev: s.rev }
        },
      },
      {
        name: 'update', kind: 'mutation', args: z.object({ changes: z.array(Change).min(1).max(MAX_ELEMENTS) }),
        handler: async ({ changes }, w) => {
          const next = { ...w.state.elements }
          for (const c of changes) {
            const cur = next[c.id]
            if (cur === undefined) throw new Error(`update: unknown id ${c.id}`)
            next[c.id] = parse({ ...cur, ...c }, `update ${c.id}`)
          }
          const s = await w.update((st) => ({ ...st, elements: next, rev: st.rev + 1 }))
          return { updated: changes.map((c) => c.id), rev: s.rev }
        },
      },
      {
        name: 'remove', kind: 'mutation', args: z.object({ ids: z.array(z.string()).min(1) }),
        handler: async ({ ids }, w) => {
          const gone = ids.filter((id) => id in w.state.elements)
          const next = { ...w.state.elements }
          for (const id of gone) delete next[id]
          const s = await w.update((st) => ({ ...st, elements: next, order: st.order.filter((id) => id in next), rev: st.rev + 1 }))
          return { removed: gone, unknown: ids.filter((id) => !gone.includes(id)), count: s.order.length, rev: s.rev }
        },
      },
      {
        name: 'clear', kind: 'mutation',
        handler: async (_args, w) => {
          const s = await w.update((st) => ({ ...st, elements: {}, order: [], nextId: 1, rev: st.rev + 1 }))
          return { count: 0, rev: s.rev }
        },
      },
      {
        name: 'camera', kind: 'mutation', args: z.object({ position: vec3.optional(), target: vec3.optional() }).strict(),
        handler: async ({ position, target }, w) => {
          const camera: Camera = { position: position ?? w.state.camera.position, target: target ?? w.state.camera.target }
          if (camera.position.every((x, i) => Math.abs(x - camera.target[i]!) < 1e-6)) throw new Error('camera: position and target must differ')
          const s = await w.update((st) => ({ ...st, camera, rev: st.rev + 1, cameraRev: st.cameraRev + 1 }))
          return { camera: s.camera, rev: s.rev }
        },
      },
      { name: 'get', kind: 'query', handler: (_args, w) => answer(w.state) },
      { name: 'tree', kind: 'query', handler: (_args, w) => ({ count: w.state.order.length, camera: w.state.camera, lines: w.state.order.map((id) => line(w.state.elements[id]!)) }) },
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE, types: TYPES, maxElements: MAX_ELEMENTS }) },
    ],
  })
}
