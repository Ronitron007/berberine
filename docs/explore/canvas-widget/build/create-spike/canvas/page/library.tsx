/**
 * The canvas component: 3D parts with three.js (single or quad view), 2D items with SVG.
 * The user moves the camera with OrbitControls of three (3D) and with drag and wheel (2D). When the user stops,
 * the page stores the camera with the action `view` (debounced 300 ms), so an agent reads it with `get`.
 * It measures the 3D scene with three-mesh-bvh and stores the report through the mutation `report`.
 */
import { defineComponent } from '@openuidev/react-lang'
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { z } from 'zod'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { widgetLibrary } from '@deepwidgets/shell/library'
import { ToolsContext, type CallTool } from './tools.ts'
import { geometryOf, measure, placeMatrix, type Placed, type Vec3 } from './three3d.ts'

interface Item { id: string, kind: string, stroke?: string, fill?: string, strokeWidth?: number, [k: string]: unknown }
interface View {
  layout: 'single' | 'quad', labels: boolean, focus: string[], azimuth: number, elevation: number
  target?: Vec3, distance?: number, ortho?: { target: Vec3, zoom: number }, board?: { x: number, y: number, zoom: number }
}
interface Scene { mode: '2d' | '3d', units: 'm' | 'cm' | 'mm', parts: Placed[], width: number, height: number, items: Item[], view: View, selected: string[], key: string, reportKey: string }

/** The key whose report is being written, so the data frame of our own write does not start a second measure. */
let inFlight: string | null = null
let glSent = false
/** Diagnostics for the spike: what the controls did. Read with window.__canvas in devtools. */
const diag = { controlChanges: 0, viewWrites: 0, applied: 0, lastPanel: '', board: { x: 0, y: 0, zoom: 1 } }
;(window as unknown as { __canvas: typeof diag }).__canvas = diag

const r4 = (n: number) => Math.round(n * 1e4) / 1e4
const v3 = (v: THREE.Vector3): Vec3 => [r4(v.x), r4(v.y), r4(v.z)]
/** The camera fields of a view, normalized, to tell an outside change from the echo of our own write. */
const camKey = (v: View) => JSON.stringify([v.layout, v.focus, r4(v.azimuth), r4(v.elevation), v.target ?? null, v.distance === undefined ? null : r4(v.distance), v.ortho ?? null])

function debounce(fn: () => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined
  const run = () => { clearTimeout(t); t = setTimeout(fn, ms) }
  run.cancel = () => clearTimeout(t)
  return run
}

const PRESETS: Record<string, [number, number]> = { ISO: [45, 35.264], Front: [0, 0], Right: [90, 0], Top: [0, 89] }

function Toolbar({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', left: 4, bottom: 4, display: 'flex', gap: 4, flexWrap: 'wrap', zIndex: 2 }} data-dw="canvas-toolbar">{children}</div>
}
function Btn({ label, onClick, on }: { label: string, onClick: () => void, on?: boolean }) {
  return <button type="button" onClick={onClick} data-btn={label} style={{ fontSize: 11, padding: '2px 6px', border: '1px solid #a1a1aa', borderRadius: 4, background: on === true ? '#dbeafe' : '#fff', cursor: 'pointer' }}>{label}</button>
}

interface World {
  group: THREE.Group, renderer: THREE.WebGLRenderer, root: THREE.Scene
  persp: THREE.PerspectiveCamera, orbit: OrbitControls
  orthos: { name: 'front' | 'top' | 'right', cam: THREE.OrthographicCamera, controls: OrbitControls, dir: THREE.Vector3 }[]
  apply: (view: View, reframe: boolean) => void
  store: () => void
}

function ThreeView({ scene, call }: { scene: Scene, call: CallTool | null }) {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef(scene)
  sceneRef.current = scene
  const [glError, setGlError] = useState<string | null>(null)
  const [labels, setLabels] = useState<{ id: string, x: number, y: number }[]>([])
  const world = useRef<World | null>(null)
  const lastCam = useRef<string>('')

  // One renderer and one set of controls for the life of the component.
  useEffect(() => {
    const el = host.current
    if (el === null) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setGlError(message)
      if (!glSent && call !== null) { glSent = true; call({ name: 'report', arguments: { gl: { renderer: `none: ${message}`, version: '', frames: 0, width: 0, height: 0 } } }).catch(() => {}) }
      return
    }
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.setScissorTest(true)
    renderer.domElement.style.display = 'block'
    el.appendChild(renderer.domElement)
    const root = new THREE.Scene()
    root.background = new THREE.Color('#f4f4f5')
    root.add(new THREE.HemisphereLight('#ffffff', '#888888', 2.2))
    const sun = new THREE.DirectionalLight('#ffffff', 1.6); sun.position.set(3, 5, 4); root.add(sun)
    root.add(new THREE.GridHelper(4, 40, '#a1a1aa', '#d4d4d8'))
    const group = new THREE.Group(); root.add(group)
    const gl = renderer.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const rendererName = String(info === null ? gl.getParameter(gl.RENDERER) : gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
    const version = String(gl.getParameter(gl.VERSION))

    const persp = new THREE.PerspectiveCamera(40, 1, 0.001, 1000)
    const orbit = new OrbitControls(persp, renderer.domElement)
    orbit.enableDamping = false
    orbit.screenSpacePanning = true
    // OrbitControls pans with the right button, and with shift or ctrl/meta + left drag; the wheel and pinch zoom.
    const mkOrtho = (name: 'front' | 'top' | 'right', dir: THREE.Vector3) => {
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000)
      if (name === 'top') cam.up.set(0, 0, -1)
      const controls = new OrbitControls(cam, renderer.domElement)
      controls.enableRotate = false
      controls.screenSpacePanning = true
      controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
      controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }
      controls.enabled = false
      return { name, cam, controls, dir }
    }
    const orthos = [mkOrtho('front', new THREE.Vector3(0, 0, 1)), mkOrtho('top', new THREE.Vector3(0, 1, 0)), mkOrtho('right', new THREE.Vector3(1, 0, 0))]
    let orthoRadius = 1

    /** The panel rects in CSS px, top-left origin: ISO top right, FRONT bottom left, TOP bottom right, RIGHT top left. */
    const panels = (w: number, h: number) => {
      const hw = Math.floor(w / 2), hh = Math.floor(h / 2)
      return { iso: { x: hw, y: 0, w: w - hw, h: hh }, front: { x: 0, y: hh, w: hw, h: h - hh }, top: { x: hw, y: hh, w: w - hw, h: h - hh }, right: { x: 0, y: 0, w: hw, h: hh } }
    }
    /** Turn on only the controls of the panel under the pointer (quad), or the orbit (single). */
    const pick = (event: PointerEvent | WheelEvent) => {
      const s = sceneRef.current
      if (s.view.layout === 'single') { orbit.enabled = true; for (const o of orthos) o.controls.enabled = false; diag.lastPanel = 'single'; return }
      if ('buttons' in event && event.buttons !== 0 && event.type === 'pointermove') return
      const rect = renderer.domElement.getBoundingClientRect()
      const x = event.clientX - rect.left, y = event.clientY - rect.top
      const p = panels(rect.width, rect.height)
      const inside = (r: { x: number, y: number, w: number, h: number }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h
      const name = inside(p.iso) ? 'iso' : inside(p.front) ? 'front' : inside(p.top) ? 'top' : 'right'
      orbit.enabled = name === 'iso'
      for (const o of orthos) o.controls.enabled = o.name === name
      diag.lastPanel = name
    }
    // Capture phase on the parent runs before the listeners of OrbitControls on the canvas.
    el.addEventListener('pointerdown', pick, true)
    el.addEventListener('pointermove', pick, true)
    el.addEventListener('wheel', pick, { capture: true, passive: true })

    const frameBox = (view: View) => {
      const box = new THREE.Box3()
      for (const child of group.children) if (view.focus.length === 0 || view.focus.some((f) => child.name === f || child.name.startsWith(`${f}.`))) box.expandByObject(child)
      if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5))
      return { center: box.getCenter(new THREE.Vector3()), radius: Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-3) }
    }
    /** Put the cameras where the view says. reframe: ignore the stored target and distance. */
    const apply = (view: View, reframe: boolean) => {
      const { center, radius } = frameBox(view)
      const target = !reframe && view.target !== undefined ? new THREE.Vector3(...view.target) : center
      const dist = !reframe && view.distance !== undefined ? view.distance : radius / Math.sin((persp.fov / 2) * Math.PI / 180) * 1.1
      const az = view.azimuth * Math.PI / 180, el2 = view.elevation * Math.PI / 180
      orbit.target.copy(target)
      persp.position.copy(target).addScaledVector(new THREE.Vector3(Math.sin(az) * Math.cos(el2), Math.sin(el2), Math.cos(az) * Math.cos(el2)), dist)
      persp.lookAt(target)
      orbit.update()
      orthoRadius = radius * 1.2
      const ot = !reframe && view.ortho !== undefined ? new THREE.Vector3(...view.ortho.target) : center
      const zoom = !reframe && view.ortho !== undefined ? view.ortho.zoom : 1
      for (const o of orthos) {
        o.controls.target.copy(ot)
        o.cam.position.copy(ot).addScaledVector(o.dir, radius * 4)
        o.cam.zoom = zoom
        o.cam.lookAt(ot)
        o.cam.updateProjectionMatrix()
        o.controls.update()
      }
      diag.applied++
    }
    /** The camera of the page as view args. */
    const cameraArgs = () => {
      const offset = persp.position.clone().sub(orbit.target)
      const distance = offset.length()
      const o = orthos.find((x) => x.controls.enabled) ?? orthos[0]!
      return {
        target: v3(orbit.target), distance: r4(distance),
        azimuth: r4(Math.atan2(offset.x, offset.z) * 180 / Math.PI), elevation: r4(Math.asin(Math.max(-1, Math.min(1, offset.y / distance))) * 180 / Math.PI),
        ortho: { target: v3(o.controls.target), zoom: r4(o.cam.zoom) },
      }
    }
    const store = () => {
      if (call === null) return
      const args = cameraArgs()
      const s = sceneRef.current
      lastCam.current = camKey({ ...s.view, ...args })
      diag.viewWrites++
      call({ name: 'view', arguments: args }).catch(() => {})
    }
    const storeLater = debounce(store, 300)
    const onChange = () => { diag.controlChanges++ }
    orbit.addEventListener('change', onChange)
    orbit.addEventListener('end', storeLater)
    for (const o of orthos) {
      // The three ortho panels share one target and zoom: a pan in FRONT moves x and y, in TOP x and z.
      o.controls.addEventListener('change', () => {
        diag.controlChanges++
        for (const other of orthos) if (other !== o) {
          other.controls.target.copy(o.controls.target)
          other.cam.position.copy(o.controls.target).addScaledVector(other.dir, orthoRadius * 4)
          other.cam.zoom = o.cam.zoom
          other.cam.lookAt(o.controls.target)
          other.cam.updateProjectionMatrix()
        }
      })
      o.controls.addEventListener('end', storeLater)
    }
    // OrbitControls fires no 'end' for the wheel: store after the wheel stops.
    el.addEventListener('wheel', () => { storeLater() }, { passive: true })
    world.current = { group, renderer, root, persp, orbit, orthos, apply, store }

    let frames = 0
    let raf = 0
    const draw = () => {
      const s = sceneRef.current
      const w = el.clientWidth, h = el.clientHeight
      if (w === 0 || h === 0) { raf = requestAnimationFrame(draw); return }
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = `${String(w)}px`; renderer.domElement.style.height = `${String(h)}px`
      const views: { cam: THREE.Camera, x: number, y: number, w: number, h: number }[] = []
      if (s.view.layout === 'single') {
        persp.aspect = w / h; persp.updateProjectionMatrix()
        views.push({ cam: persp, x: 0, y: 0, w, h })
      } else {
        const p = panels(w, h)
        persp.aspect = p.iso.w / p.iso.h; persp.updateProjectionMatrix()
        const gl2 = (r: { x: number, y: number, w: number, h: number }) => ({ x: r.x, y: h - r.y - r.h, w: r.w, h: r.h })
        for (const o of orthos) {
          const r = p[o.name], a = r.w / r.h
          o.cam.left = -orthoRadius * a; o.cam.right = orthoRadius * a; o.cam.top = orthoRadius; o.cam.bottom = -orthoRadius
          o.cam.updateProjectionMatrix()
          views.push({ cam: o.cam, ...gl2(r) })
        }
        views.push({ cam: persp, ...gl2(p.iso) })
      }
      for (const v of views) { renderer.setViewport(v.x, v.y, v.w, v.h); renderer.setScissor(v.x, v.y, v.w, v.h); renderer.render(root, v.cam) }
      frames++
      if (s.view.labels && frames % 10 === 0) {
        const main = views[views.length - 1]!
        setLabels(group.children.map((child) => {
          const q = new THREE.Box3().setFromObject(child).getCenter(new THREE.Vector3()).project(main.cam)
          return { id: child.name, x: main.x + (q.x + 1) / 2 * main.w, y: h - (main.y + (q.y + 1) / 2 * main.h) }
        }))
      }
      if (!glSent && frames >= 60 && call !== null) {
        glSent = true
        call({ name: 'report', arguments: { gl: { renderer: rendererName, version, frames, width: w, height: h } } }).catch(() => {})
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    // A click (no drag) selects the part under the pointer, in the single view.
    let down: { x: number, y: number } | null = null
    const onDown = (event: PointerEvent) => { down = { x: event.clientX, y: event.clientY } }
    const onUp = (event: PointerEvent) => {
      const s = sceneRef.current
      if (down === null || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4 || s.view.layout !== 'single' || call === null || event.button !== 0) { down = null; return }
      down = null
      const rect = renderer.domElement.getBoundingClientRect()
      const ray = new THREE.Raycaster()
      ray.setFromCamera(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1), persp)
      const hit = ray.intersectObjects(group.children, false)[0]
      call({ name: 'select', arguments: { ids: hit === undefined ? [] : [hit.object.name] } }).catch(() => {})
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)
    return () => {
      cancelAnimationFrame(raf); storeLater.cancel()
      el.removeEventListener('pointerdown', pick, true); el.removeEventListener('pointermove', pick, true); el.removeEventListener('wheel', pick, true)
      orbit.dispose(); for (const o of orthos) o.controls.dispose()
      renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('pointerup', onUp)
      renderer.dispose(); renderer.domElement.remove(); world.current = null
    }
  }, [call])

  // Rebuild the meshes when the parts or the selection change.
  useEffect(() => {
    const w = world.current
    if (w === null) return
    for (const child of [...w.group.children]) { w.group.remove(child); const m = child as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose() }
    for (const p of scene.parts) {
      const opacity = p.opacity ?? 1
      const material = new THREE.MeshStandardMaterial({ color: p.color ?? '#9ca3af', transparent: opacity < 1, opacity, emissive: scene.selected.includes(p.id) ? '#2563eb' : '#000000', emissiveIntensity: 0.6 })
      const mesh = new THREE.Mesh(geometryOf(p), material)
      mesh.name = p.id
      mesh.matrixAutoUpdate = false
      mesh.matrix.copy(placeMatrix(p))
      mesh.matrixWorldNeedsUpdate = true
      w.group.add(mesh)
    }
    w.group.updateMatrixWorld(true)
  }, [scene.key, scene.selected.join(','), glError])

  // Apply the view when it changed from outside (an agent, a preset, the first load), not on the echo of our own write.
  const key = camKey(scene.view)
  const partsKey = scene.key
  useEffect(() => {
    const w = world.current
    if (w === null || key === lastCam.current) return
    lastCam.current = key
    w.apply(scene.view, scene.view.target === undefined)
  }, [key, partsKey])

  const preset = (name: string) => {
    const w = world.current
    if (w === null) return
    const [azimuth, elevation] = PRESETS[name]!
    w.apply({ ...scene.view, azimuth, elevation, distance: undefined, target: w.orbit.target.toArray() as Vec3 }, false)
    w.store()
  }
  const reset = () => {
    if (call === null) return
    lastCam.current = ''
    call({ name: 'view', arguments: { reset: true } }).catch(() => {})
  }
  const layout = (l: 'single' | 'quad') => { if (call !== null) call({ name: 'view', arguments: { layout: l } }).catch(() => {}) }

  return (
    <div ref={host} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'none' }} data-dw="canvas-3d">
      {glError === null ? null : <p className="text-xs text-destructive">WebGL is not available: {glError}</p>}
      {scene.view.labels ? labels.map((l) => <span key={l.id} style={{ position: 'absolute', left: l.x, top: l.y, fontSize: 10, pointerEvents: 'none', background: '#fffc', padding: '0 2px' }}>{l.id}</span>) : null}
      <Toolbar>
        <Btn label="Reset view" onClick={reset} />
        {Object.keys(PRESETS).map((name) => <Btn key={name} label={name} onClick={() => preset(name)} />)}
        <Btn label="Single" on={scene.view.layout === 'single'} onClick={() => layout('single')} />
        <Btn label="Quad" on={scene.view.layout === 'quad'} onClick={() => layout('quad')} />
      </Toolbar>
    </div>
  )
}

function smoothPath(points: [number, number][], closed: boolean): string {
  if (points.length < 3) return `M${points.map((p) => p.join(' ')).join(' L')}`
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2].join(' ')
  const pts = closed ? [...points, points[0]!, points[1]!] : points
  let d = closed ? `M${mid(pts[0]!, pts[1]!)}` : `M${pts[0]!.join(' ')}`
  for (let i = 1; i < pts.length - 1; i++) d += ` Q${pts[i]!.join(' ')} ${mid(pts[i]!, pts[i + 1]!)}`
  if (!closed) d += ` L${pts[pts.length - 1]!.join(' ')}`
  return d
}

function TwoView({ scene, call }: { scene: Scene, call: CallTool | null }) {
  const svg = useRef<SVGSVGElement>(null)
  // The board viewport: x, y of the top left corner in board units, and the zoom (1 = the whole board).
  const [board, setBoard] = useState(scene.view.board ?? { x: 0, y: 0, zoom: 1 })
  const boardRef = useRef(board)
  boardRef.current = board
  const sent = useRef('')
  const storeLater = useRef(debounce(() => {}, 300))
  useEffect(() => {
    storeLater.current = debounce(() => {
      if (call === null) return
      const b = boardRef.current
      const args = { board: { x: r4(b.x), y: r4(b.y), zoom: r4(b.zoom) } }
      sent.current = JSON.stringify(args.board)
      diag.viewWrites++
      call({ name: 'view', arguments: args }).catch(() => {})
    }, 300)
    return () => storeLater.current.cancel()
  }, [call])
  // An outside change of view.board (an agent, Reset) moves the viewport.
  const outside = JSON.stringify(scene.view.board ?? { x: 0, y: 0, zoom: 1 })
  useEffect(() => { if (outside !== sent.current) { sent.current = outside; setBoard(JSON.parse(outside) as typeof board) } }, [outside])
  diag.board = board
  const vw = scene.width / board.zoom, vh = scene.height / board.zoom

  useEffect(() => {
    const el = svg.current
    if (el === null) return
    const toBoard = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect(), b = boardRef.current
      // preserveAspectRatio xMidYMid meet: one scale, centered.
      const sw = scene.width / b.zoom, sh = scene.height / b.zoom
      const k = Math.min(rect.width / sw, rect.height / sh)
      const ox = (rect.width - sw * k) / 2, oy = (rect.height - sh * k) / 2
      return { x: b.x + (clientX - rect.left - ox) / k, y: b.y + (clientY - rect.top - oy) / k, k }
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const b = boardRef.current
      const at = toBoard(event.clientX, event.clientY)
      // A trackpad pinch arrives as a wheel event with ctrlKey.
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002))
      const zoom = Math.min(50, Math.max(0.1, b.zoom * factor))
      const s = b.zoom / zoom
      setBoard({ zoom, x: at.x - (at.x - b.x) * s, y: at.y - (at.y - b.y) * s })
      storeLater.current()
    }
    let drag: { x: number, y: number, bx: number, by: number, k: number, moved: boolean } | null = null
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const at = toBoard(event.clientX, event.clientY)
      drag = { x: event.clientX, y: event.clientY, bx: boardRef.current.x, by: boardRef.current.y, k: at.k, moved: false }
      el.setPointerCapture(event.pointerId)
    }
    const onMove = (event: PointerEvent) => {
      if (drag === null) return
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y
      if (Math.hypot(dx, dy) > 3) drag.moved = true
      if (drag.moved) setBoard((b) => ({ ...b, x: drag!.bx - dx / drag!.k, y: drag!.by - dy / drag!.k }))
    }
    const onUp = (event: PointerEvent) => {
      if (drag === null) return
      const moved = drag.moved
      drag = null
      el.releasePointerCapture(event.pointerId)
      if (moved) storeLater.current()
      else {
        const id = (event.target as Element).closest('[data-id]')?.getAttribute('data-id') ?? null
        if (call !== null) call({ name: 'select', arguments: { ids: id === null ? [] : [id] } }).catch(() => {})
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    return () => { el.removeEventListener('wheel', onWheel); el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp) }
  }, [call, scene.width, scene.height])

  const reset = () => { if (call !== null) { sent.current = ''; call({ name: 'view', arguments: { reset: true } }).catch(() => {}) } }
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <svg ref={svg} viewBox={`${String(board.x)} ${String(board.y)} ${String(vw)} ${String(vh)}`} style={{ width: '100%', height: '100%', background: '#fff', touchAction: 'none', cursor: 'grab', display: 'block' }} data-dw="canvas-2d">
        <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="context-stroke" /></marker></defs>
        <rect x={0} y={0} width={scene.width} height={scene.height} fill="none" stroke="#e4e4e7" strokeDasharray="4 4" />
        {scene.items.map((it) => <g key={it.id} data-id={it.id}>{(() => {
          const sel = scene.selected.includes(it.id)
          const common = { stroke: sel ? '#2563eb' : (it.stroke ?? '#111827'), fill: it.fill ?? 'none', strokeWidth: it.strokeWidth ?? 2 }
          const n = (k: string) => Number(it[k] ?? 0)
          const pt = (k: string) => (it[k] as [number, number] | undefined) ?? [0, 0]
          switch (it.kind) {
            case 'rect': return <rect {...common} x={n('x')} y={n('y')} width={n('w')} height={n('h')} rx={n('radius')} />
            case 'ellipse': return <ellipse {...common} cx={n('cx')} cy={n('cy')} rx={n('rx')} ry={n('ry')} />
            case 'line': return <line {...common} x1={pt('from')[0]} y1={pt('from')[1]} x2={pt('to')[0]} y2={pt('to')[1]} />
            case 'arrow': return <line {...common} x1={pt('from')[0]} y1={pt('from')[1]} x2={pt('to')[0]} y2={pt('to')[1]} markerEnd="url(#arrow)" />
            case 'path': {
              const points = (it.points as [number, number][] | undefined) ?? []
              const closed = it.closed === true
              const d = it.smooth === true ? smoothPath(points, closed) : `M${points.map((p) => p.join(' ')).join(' L')}${closed ? ' Z' : ''}`
              return <path {...common} d={d} />
            }
            case 'text': return <text {...common} x={n('x')} y={n('y')} fontSize={Number(it.size ?? 16)} fill={it.fill ?? it.stroke ?? '#111827'} stroke="none">{String(it.text ?? '')}</text>
            default: return null
          }
        })()}</g>)}
      </svg>
      <Toolbar><Btn label="Reset view" onClick={reset} /></Toolbar>
    </div>
  )
}

const CanvasView = defineComponent({
  name: 'CanvasView',
  description: 'The canvas. scene: the answer of the query scene.',
  props: z.object({ scene: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const scene = props.scene as Scene | null | undefined
    // Measure the 3D scene when the stored report is for another key.
    useEffect(() => {
      if (scene === null || scene === undefined || scene.key === '' || scene.key === scene.reportKey || inFlight === scene.key || call === null) return
      inFlight = scene.key
      const done = () => { inFlight = null }
      try {
        const report = measure(scene.parts, scene.units)
        call({ name: 'report', arguments: { key: scene.key, report } }).then(done, done)
      } catch (error) {
        call({ name: 'report', arguments: { key: scene.key, report: { error: error instanceof Error ? error.message : String(error) } } }).then(done, done)
      }
    }, [scene?.key, scene?.reportKey, call])
    if (scene === null || scene === undefined || !Array.isArray(scene.parts)) return <p className="text-xs text-muted-foreground">Loading the canvas.</p>
    return (
      <div style={{ height: 'calc(100vh - 24px)', minHeight: 120 }} data-dw="canvas" data-mode={scene.mode}>
        {scene.mode === '3d' ? <ThreeView scene={scene} call={call} /> : <TwoView scene={scene} call={call} />}
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: CanvasView, slots: ['Card.children'] }] },
})
