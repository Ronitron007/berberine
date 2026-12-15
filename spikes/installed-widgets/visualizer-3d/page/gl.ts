/**
 * The three.js viewer. three.js lives in page/vendor, because a widget page may import only its own files and a short
 * list of packages.
 *
 * Every part fills a box: `position` is its center and `size` its full extent before the rotation. The unit shapes
 * fill -0.5..0.5 on each axis, so the scale of a mesh is its size.
 */
import * as THREE from './vendor/three.module.js'
import { OrbitControls } from './vendor/OrbitControls.js'
import { RoomEnvironment } from './vendor/RoomEnvironment.js'
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js'
import { buildProfile, fillProfile, profileShape, revolve, STRETCH, type ProfileShape } from './profiles'
import { addAnchors, centerOf, turn, type Anchor } from './anchors'
import { driveOffset, entriesOf, euler, indexOf, loadDrives, loadTimeline, parentAt, spinAngle, valueAt, vessels, type Part, type RigDrive, type Value } from './rig'

export type V3 = [number, number, number]
/** box, sphere, cylinder, cone, capsule, torus, plane, or a profile shape of profiles.ts */
export type Shape = string
export interface SceneObj { id?: string | null; shape: Shape; position: V3; size: V3; rotation: V3 | null; pivot?: Anchor | null; parent?: string | null; fill?: number | null; color: string; material?: string | null; motion?: string | null; step?: number | null; label: string | null; spin: V3 | null }
export interface SceneLink { from: V3; to: V3; color: string; arrow: boolean; width: number | null; label: string | null }
export interface SceneData { title: string; notes: string; background: string | null; objects: SceneObj[]; links: SceneLink[]; steps?: string[] | null; precaution?: string | null; timeline?: TimelineEntry[] | null; drives?: RigDrive[] | null }
export interface TimelineAction { part: string; prop: string; from: Value | null; to: Value; ease: string }
export interface TimelineEntry { t0: number; t1: number; caption: string | null; precaution: string | null; actions: TimelineAction[] }
export interface Tag { text: string; at: V3; obj?: THREE.Object3D; hidden?: boolean }
/**
 * The level of a liquid. A liquid in a container shape swaps the geometry of its fill mesh: the liquid rises from the
 * container floor. A liquid of a plain shape scales on Y with its bottom held. `shown` is the level on screen, in steps of 1/200.
 */
interface Fill { mesh: THREE.Mesh | null; shape: ProfileShape | null; shown: number }
interface Anim extends Part { fill: Fill | null; tag?: Tag; mats: THREE.MeshPhysicalMaterial[]; obj: THREE.Object3D; pos: THREE.Vector3; rot: V3; spin: V3 | null; motion: string | null; step: number; i: number; h: number; born: number; box: THREE.Box3 }

const DEFAULT_BG = '#efe9df'
/** The length of the loop of a scene that moves with no timeline. */
const LOOP_SECONDS = 12
/** The color of the outlines and the creases: a dark ink, as in a printed manual. */
const INK = '#2c2e33'
/** Materials with no outline: a clear or a liquid part reads better without one. */
const NO_INK = new Set(['glass', 'liquid'])
const NOOP = () => {}

/** The outline colors of a part under the pointer and of the part the user picked. */
const HOVER = '#d6a83c'
const PICKED = '#b04838'

/** The silhouette of a part: its back faces pushed out along the normals by `px` screen pixels, in one color. */
function hullMaterial(color = INK, px = 1.4) {
  return new THREE.ShaderMaterial({
    uniforms: { px: { value: px }, res: { value: new THREE.Vector2(1, 1) }, ink: { value: new THREE.Color(color) } },
    vertexShader: `uniform float px; uniform vec2 res;
      void main() {
        vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vec2 d = (projectionMatrix * vec4(n, 0.0)).xy;
        if (length(d) > 1e-6) c.xy += normalize(d) * px * 2.0 / res * c.w;
        gl_Position = c;
      }`,
    fragmentShader: `uniform vec3 ink; void main() { gl_FragColor = vec4(ink, 1.0); }`,
    side: THREE.BackSide,
  })
}
const GLASSY = new Set(['conical flask', 'watch glass', 'pipette', 'thermometer'])

/** The look of a part: physical settings for each material name. Unknown names get plastic. */
const LOOKS: Record<string, Record<string, unknown>> = {
  glass: { color: '#ffffff', transmission: 0.92, thickness: 0.004, ior: 1.5, roughness: 0.05, metalness: 0 },
  // three.js glass shows only opaque parts behind it, so a liquid is opaque with a glossy coat.
  liquid: { roughness: 0.15, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 },
  metal: { metalness: 1, roughness: 0.3 },
  iron: { metalness: 0.85, roughness: 0.5 },
  wood: { roughness: 0.7, metalness: 0 },
  plastic: { roughness: 0.45, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4 },
  ceramic: { roughness: 0.25, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2 },
  rubber: { roughness: 0.85, metalness: 0 },
  matte: { roughness: 0.9, metalness: 0 },
}
const DEG = Math.PI / 180
const UP = new THREE.Vector3(0, 1, 0)


export class Viewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.05, 1000)
  private controls: OrbitControls
  private root = new THREE.Group()
  private sun = new THREE.DirectionalLight(0xfff8f0, 2.4)
  private rim = new THREE.DirectionalLight(0xffeedd, 1.1)
  private ground: THREE.Mesh
  private stage: THREE.Mesh
  /** True after the user drags or zooms during play: the push-in stops, so the user keeps control. */
  private userMoved = false
  private shared = new Map<string, THREE.BoxGeometry>()
  private owned: THREE.BufferGeometry[] = []
  /** Fill geometry by shape and level step. */
  private fills = new Map<string, THREE.BufferGeometry | null>()
  private materials = new Map<string, THREE.MeshStandardMaterial>()
  private anims: Anim[] = []
  private flows: { dots: THREE.Object3D[]; a: THREE.Vector3; b: THREE.Vector3 }[] = []
  private center = new THREE.Vector3()
  private t0 = -1
  private ownedMats: THREE.MeshPhysicalMaterial[] = []
  private hull = hullMaterial()
  private ink = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.85 })
  /** The outline of a part in each state: plain, under the pointer, picked. */
  private looks = {
    plain: { hull: this.hull, line: this.ink },
    hover: { hull: hullMaterial(HOVER, 2.6), line: new THREE.LineBasicMaterial({ color: HOVER }) },
    picked: { hull: hullMaterial(PICKED, 3), line: new THREE.LineBasicMaterial({ color: PICKED }) },
  }
  private hot = { hover: -1, picked: -1 }
  private ray = new THREE.Raycaster()
  /** The crease lines of each geometry, made once. */
  private edges = new Map<unknown, THREE.EdgesGeometry>()
  /** The time of the last drag or zoom, in ms. The idle sway starts 1.2 s after it. */
  private touched = 0
  private sway = 0
  /** Timeline time in seconds, set by the page. */
  clock = 0
  /** True while the timeline plays: the camera holds still and makes a slow 4% push-in. */
  playing = false
  duration = 0
  /** True for a scene that moves with no timeline: its clock runs a loop of LOOP_SECONDS. */
  loop = false
  entries: TimelineEntry[] = []
  private home = { pos: new THREE.Vector3(8, 6, 8), target: new THREE.Vector3(0, 1, 0) }
  private size = { w: 1, h: 1 }
  private bounds = new THREE.Box3()
  tags: Tag[] = []
  animated = false
  /** the view changed since the last draw */
  dirty = true

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.9
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.scene.environmentIntensity = 0.6
    this.scene.add(new THREE.HemisphereLight(0xdfebfa, 0x8a7f72, 0.65), this.rim, this.rim.target)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.02
    this.scene.add(this.sun, this.sun.target, this.root)

    const plane = new THREE.PlaneGeometry(1, 1)
    plane.rotateX(-Math.PI / 2)
    this.ground = new THREE.Mesh(plane, new THREE.ShadowMaterial({ opacity: 0.22 }))
    this.ground.receiveShadow = true
    this.scene.add(this.ground)
    // A low round dais under the model, a little darker than the background, with its top at y = 0.
    const disc = new THREE.CylinderGeometry(1, 1.02, 1, 96)
    disc.translate(0, -0.5, 0)
    this.stage = new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ color: 0xe2dacd, roughness: 0.95, metalness: 0 }))
    this.stage.position.y = -0.0005
    this.stage.receiveShadow = true
    this.scene.add(this.stage)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.autoRotateSpeed = 1.5
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.controls.addEventListener('start', () => { this.userMoved = true; this.touched = performance.now() })
    this.controls.addEventListener('end', () => { this.touched = performance.now() })
  }

  private geo(key: string) {
    const hit = this.shared.get(key)
    if (hit) return hit
    const g = key === 'box' ? new THREE.BoxGeometry(1, 1, 1)
      : key === 'sphere' ? new THREE.SphereGeometry(0.5, 40, 24)
      : key === 'cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 40)
      : key === 'cone' ? new THREE.ConeGeometry(0.5, 1, 40)
      : this.torus(Number(key.slice(6)))
    this.shared.set(key, g)
    return g
  }

  /** A ring flat in the XZ plane with outer diameter 1 and a tube of thickness k. */
  private torus(k: number) {
    const g = new THREE.TorusGeometry(0.5 - k / 2, k / 2, 20, 64)
    g.rotateX(Math.PI / 2)
    return g
  }

  /** key: a color, or "color|material". */
  private mat(key: string) {
    const hit = this.materials.get(key)
    if (hit) return hit
    const [color, name] = key.split('|')
    const look = LOOKS[name ?? 'plastic'] ?? LOOKS.plastic
    const tint = new THREE.Color(color)
    const m = new THREE.MeshPhysicalMaterial({ color: tint, side: THREE.DoubleSide, ...look })
    if (name === 'glass') { m.attenuationColor = tint; m.attenuationDistance = 0.5 }
    if (name === 'glass' || name === 'liquid') m.envMapIntensity = 1
    // A liquid glows a little in its own color, so it reads clearly through glass.
    if (name === 'liquid') { m.emissive = tint.clone(); m.emissiveIntensity = 0.35 }
    this.materials.set(key, m)
    return m
  }

  private mesh(geometry: unknown, color: string, parent: THREE.Object3D = this.root) {
    const m = new THREE.Mesh(geometry, this.mat(color))
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    if (!NO_INK.has(color.split('|')[1] ?? '')) this.inkOn(m, parent === this.root)
    return m
  }

  /**
   * Ink lines on a part: its creases always, and its silhouette when it is a closed solid. An open profile shape gets no
   * silhouette, because its inner faces would show as ink. The lines take no clicks and cast no shadow.
   */
  private inkOn(m: THREE.Mesh, closed: boolean) {
    const g = m.geometry as THREE.BufferGeometry
    let e = this.edges.get(g)
    if (!e) { e = new THREE.EdgesGeometry(g, 30); this.edges.set(g, e) }
    const lines = new THREE.LineSegments(e, this.ink)
    lines.raycast = NOOP
    lines.userData.ink = true
    m.add(lines)
    if (!closed) return
    const hull = new THREE.Mesh(g, this.hull)
    hull.raycast = NOOP
    hull.userData.ink = true
    m.add(hull)
  }

  /** A profile shape, centered on its own box and scaled uniformly so its largest side is the largest side given. */
  private profiled(name: Parameters<typeof buildProfile>[0], size: V3, color: string) {
    const g = new THREE.Group()
    const pieces = buildProfile(name)
    for (const p of pieces) {
      this.owned.push(p.geometry)
      const m = this.mesh(p.geometry, color, g)
      m.position.set(p.at[0], p.at[1], p.at[2])
    }
    const box = new THREE.Box3().setFromObject(g)
    // A liquid in the shape of a container fills that container: it keeps the container's box, so it sits inside it.
    const fill = color.endsWith('|liquid') && fillProfile(name) ? this.fillGeometry(name, 120) : null
    let mesh: THREE.Mesh | null = null
    if (fill) {
      g.clear()
      mesh = this.mesh(fill, color, g)
    }
    const center = box.getCenter(new THREE.Vector3())
    const native = box.getSize(new THREE.Vector3())
    for (const child of g.children) child.position.sub(center)
    if (STRETCH.has(name)) {
      g.scale.set(size[0] / native.x, size[1] / native.y, size[2] / native.z)
    } else {
      const k = Math.max(...size) / Math.max(native.x, native.y, native.z, 1e-6)
      g.scale.set(k, k, k)
    }
    this.root.add(g)
    return { g, fill: mesh }
  }

  /** The liquid of a container shape filled to step/200 of its height, from its floor. */
  private fillGeometry(shape: ProfileShape, step: number): THREE.BufferGeometry | null {
    const key = `${shape}|${step}`
    if (this.fills.has(key)) return this.fills.get(key) ?? null
    const profile = fillProfile(shape, step / 200)
    const geometry = profile ? revolve(profile) : null
    if (geometry) this.owned.push(geometry)
    this.fills.set(key, geometry)
    return geometry
  }

  /** Show a liquid at level k from 0 to 1. Call it after the part has its scale and turn, in the frame of its parent. */
  private level(a: Anim, k: number) {
    const f = a.fill as Fill
    if (k <= 0) { a.obj.visible = false; return }
    if (f.mesh && f.shape) {
      const step = Math.max(1, Math.round(k * 200))
      const geometry = this.fillGeometry(f.shape, step)
      if (!geometry) { a.obj.visible = false; return }
      if (step !== f.shown) { f.mesh.geometry = geometry; f.shown = step }
      return
    }
    const full = a.obj.scale.y
    a.obj.scale.y = full * k
    a.obj.position.add(new THREE.Vector3(0, -(full - full * k) / 2, 0).applyQuaternion(a.obj.quaternion))
  }

  private clear() {
    this.root.clear()
    for (const g of this.shared.values()) g.dispose()
    for (const g of this.owned) g.dispose()
    for (const m of this.materials.values()) m.dispose()
    for (const e of this.edges.values()) e.dispose()
    this.edges.clear()
    this.shared.clear()
    this.owned = []
    this.fills.clear()
    this.materials.clear()
    this.anims = []
    this.hot = { hover: -1, picked: -1 }
    this.flows = []
    this.t0 = -1
    for (const m of this.ownedMats) m.dispose()
    this.ownedMats = []
    this.entries = []
    this.duration = 0
    this.loop = false
    this.clock = 0
    this.tags = []
  }

  setScene(s: SceneData) {
    this.clear()
    const bg = new THREE.Color(s.background ?? DEFAULT_BG)
    this.scene.background = bg
    ;(this.stage.material as THREE.MeshStandardMaterial).color.copy(bg).multiplyScalar(0.92)

    const inner = vessels(s)
    for (const [i, o] of s.objects.entries()) {
      const [sx, sy, sz] = o.size
      let m: THREE.Object3D
      let fill: Fill | null = null
      const prof = profileShape(o.shape)
      const look = `${o.color}|${o.material ?? (prof && GLASSY.has(prof) ? 'glass' : 'plastic')}`
      if (prof) {
        const built = this.profiled(prof, o.size, look)
        m = built.g
        if (built.fill) fill = { mesh: built.fill, shape: prof, shown: 120 }
      } else if (o.shape === 'rounded box') {
        const g = new RoundedBoxGeometry(sx, sy, sz, 4, Math.min(sx, sy, sz) * 0.15)
        this.owned.push(g)
        m = this.mesh(g, look)
      } else if (o.shape === 'capsule') {
        const r = Math.min(sx, sz) / 2
        const g = new THREE.CapsuleGeometry(r, Math.max(sy - 2 * r, 0), 10, 32)
        this.owned.push(g)
        m = this.mesh(g, look)
        m.scale.set(sx / (2 * r), 1, sz / (2 * r))
      } else if (o.shape === 'torus') {
        const d = (sx + sz) / 2
        const k = Math.round(Math.min(0.95, Math.max(0.02, sy / d)) * 50) / 50
        m = this.mesh(this.geo(`torus:${k}`), look)
        m.scale.set(sx, d, sz)
      } else if (o.shape === 'plane') {
        m = this.mesh(this.geo('box'), look)
        m.scale.set(sx, Math.max(Math.min(sy, 0.02), 0.005), sz)
      } else {
        m = this.mesh(this.geo(o.shape), look)
        m.scale.set(sx, sy, sz)
      }
      if (!fill && o.material === 'liquid') fill = { mesh: null, shape: null, shown: 200 }
      m.userData.part = i
      addAnchors(m)
      const pivot = o.pivot ? m.getObjectByName(o.pivot) ?? null : null
      // A liquid in its container sits at the center of the container frame, with no turn of its own.
      const inside = inner.has(i)
      const place: V3 = inside ? [0, 0, 0] : o.position
      const rot: V3 = inside ? [0, 0, 0] : o.rotation ?? [0, 0, 0]
      m.position.set(place[0], place[1], place[2])
      turn(m, euler(rot), pivot)
      // No part sinks through the floor: lift a part whose bottom is below y = 0. A part with a parent follows its parent.
      const lift = o.parent || inside ? 0 : Math.max(0, -new THREE.Box3().setFromObject(m).min.y)
      m.position.y += lift
      // The base position is the place with no rotation: draw turns the part about its pivot again on each frame.
      // With no fill, a liquid in a container shape shows 60% and a liquid of a plain shape shows full.
      this.anims.push({ tracks: new Map(), base: { position: [place[0], place[1] + lift, place[2]], rotation: rot, scale: [1, 1, 1], opacity: 1, colour: o.color, text: o.label ?? '', visible: true, fill: o.fill ?? (fill?.shape ? 0.6 : 1), spin: o.spin ?? [0, 0, 0] }, fill, mats: [], obj: m, pivot, parent: null, holds: [], pos: m.position.clone(), scale: m.scale.clone(), rot, spin: o.spin, motion: o.motion ?? null, step: o.step ?? 0, i: this.anims.length, h: sy, born: -1, box: new THREE.Box3().setFromObject(m) })
      if (o.label) {
        const tag: Tag = { text: o.label, at: [o.position[0], o.position[1], o.position[2]], obj: m }
        this.tags.push(tag)
        ;(this.anims[this.anims.length - 1] as Anim).tag = tag
      }
    }

    s.objects.forEach((o, i) => {
      const a = this.anims[i] as Anim, v = inner.get(i), p = v !== undefined ? this.anims[v] : o.parent ? this.anims[indexOf(s.objects, o.parent)] : undefined
      if (p && p !== a) a.parent = p
    })
    this.compose((a) => a.parent)

    for (const l of s.links) {
      const a = new THREE.Vector3(...l.from), b = new THREE.Vector3(...l.to)
      const dv = b.clone().sub(a), L = dv.length(), d = dv.clone().normalize()
      const w = l.width ?? Math.max(0.04, Math.min(0.12, L * 0.02))
      const head = l.arrow ? Math.min(L * 0.4, w * 6) : 0
      const q = new THREE.Quaternion().setFromUnitVectors(UP, d)
      const rod = this.mesh(this.geo('cylinder'), l.color)
      rod.position.copy(a.clone().addScaledVector(d, (L - head) / 2))
      rod.quaternion.copy(q)
      rod.scale.set(w, L - head, w)
      if (l.arrow) {
        const tip = this.mesh(this.geo('cone'), l.color)
        tip.position.copy(b.clone().addScaledVector(d, -head / 2))
        tip.quaternion.copy(q)
        tip.scale.set(w * 3.5, head, w * 3.5)
      }
      if (l.arrow) {
        const dots = [0, 1, 2].map(() => {
          const dot = this.mesh(this.geo('sphere'), '#ffffff|matte')
          dot.scale.setScalar(w * 2.2)
          dot.castShadow = false
          return dot
        })
        this.flows.push({ dots, a, b: b.clone().addScaledVector(d, -head) })
      }
      if (l.label) {
        const mid = a.clone().addScaledVector(dv, 0.5)
        this.tags.push({ text: l.label, at: [mid.x, mid.y, mid.z] })
      }
    }

    const box = new THREE.Box3().setFromObject(this.root)
    if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1))
    this.bounds.copy(box)
    box.min.y = Math.min(box.min.y, 0)
    const center = box.getCenter(new THREE.Vector3())
    this.center.copy(center)
    const radius = Math.max(0.05, box.getSize(new THREE.Vector3()).length() / 2)
    // Fit the box corners to 88% of the frame, seen from the upper left at 30 degrees.
    const yaw = -40 * DEG, pitch = 30 * DEG
    const dir = new THREE.Vector3(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw))
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize()
    const up = dir.clone().cross(right)
    const tv = Math.tan((this.camera.fov * DEG) / 2) * 0.88
    const th = tv * Math.max(0.2, this.camera.aspect)
    let dist = radius * 0.5
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const p = new THREE.Vector3(x, y, z).sub(center)
      dist = Math.max(dist, Math.abs(p.dot(right)) / th + p.dot(dir), Math.abs(p.dot(up)) / tv + p.dot(dir))
    }
    this.home = {
      target: center.clone(),
      pos: center.clone().add(dir.clone().multiplyScalar(dist)),
    }
    // Leave 8% of the frame height free above the model: project the box corners and move the view by the gap.
    this.camera.position.copy(this.home.pos)
    this.camera.lookAt(this.home.target)
    this.camera.updateMatrixWorld()
    let top = -Infinity
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      top = Math.max(top, new THREE.Vector3(x, y, z).project(this.camera).y)
    }
    const lift = up.clone().multiplyScalar((top - 0.84) * dist * Math.tan((this.camera.fov * DEG) / 2))
    this.home.pos.add(lift)
    this.home.target.add(lift)
    this.camera.near = dist / 200
    this.camera.far = dist * 20 + radius * 4
    this.camera.updateProjectionMatrix()
    this.controls.minDistance = radius * 0.15
    this.controls.maxDistance = radius * 12

    this.sun.position.copy(center).add(new THREE.Vector3(-0.35, 1.5, 0.3).multiplyScalar(radius * 3))
    this.rim.position.copy(center).add(new THREE.Vector3(0.8, 0.6, -0.9).multiplyScalar(radius * 3))
    this.rim.target.position.copy(center)
    this.sun.target.position.copy(center)
    const sc = this.sun.shadow.camera
    sc.left = -radius * 1.6; sc.right = radius * 1.6; sc.top = radius * 1.6; sc.bottom = -radius * 1.6
    sc.near = radius * 0.05; sc.far = radius * 8
    sc.updateProjectionMatrix()

    this.ground.scale.set(radius * 8, 1, radius * 8)
    this.stage.scale.set(radius * 0.85, radius * 0.035, radius * 0.85)
    this.stage.position.x = center.x
    this.stage.position.z = center.z

    this.loadTimeline(s)
    this.animated = this.anims.length > 0 || this.flows.length > 0
    this.reset()
  }

  reset() {
    this.userMoved = false
    this.camera.position.copy(this.home.pos)
    this.controls.target.copy(this.home.target)
    this.controls.update()
    this.dirty = true
  }

  setTurn(on: boolean) { this.controls.autoRotate = on }

  /** Move the camera one frame: the damping after a drag, and the turn. */
  update() {
    // During play the camera makes a slow 4% push-in, until the user drags or zooms. Then the user has the camera.
    if (this.playing && !this.userMoved) {
      const k = this.duration > 0 ? Math.min(1, this.clock / this.duration) : 1
      this.camera.position.lerpVectors(this.home.pos, this.home.target, 0.04 * k)
      this.controls.target.copy(this.home.target)
      this.dirty = true
    }
    // When nothing moves the model, the camera sways a little from side to side, so the depth stays easy to read.
    const now = performance.now()
    if (!this.controls.autoRotate && !this.playing && now - this.touched > 1200 && this.anims.length > 0) {
      const angle = Math.sin(now * 0.0008) * 0.035
      const offset = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(UP, angle - this.sway)
      this.camera.position.copy(this.controls.target).add(offset)
      this.sway = angle
      this.dirty = true
    }
    if (this.controls.update()) this.dirty = true
  }

  /** The timeline of the scene, or one made from its steps. A part with an opacity or colour action gets its own materials. */
  private loadTimeline(s: SceneData) {
    const entries = entriesOf(s)
    this.entries = entries
    loadDrives(s, this.anims)
    loadTimeline(s, this.anims, entries)
    // Every movement reads the clock, so a scene that moves with no timeline gets a loop and a slider too.
    const moves = this.anims.some((a) => a.spin !== null || a.motion !== null || (a.drives?.length ?? 0) > 0)
    this.loop = entries.length === 0 && moves
    this.duration = entries.length > 0 ? entries.reduce((m, e) => Math.max(m, e.t1), 0) + (s.timeline ? 0 : 1) : this.loop ? LOOP_SECONDS : 0
    for (const e of entries) for (const act of e.actions) {
      const a = this.anims[indexOf(s.objects, act.part)]
      if (!a || (act.prop !== 'opacity' && act.prop !== 'colour') || a.mats.length > 0) continue
      a.obj.traverse((child: THREE.Object3D) => {
        const mesh = child as THREE.Mesh
        if (!mesh.isMesh || mesh.userData.ink) return
        mesh.material = mesh.material.clone()
        a.mats.push(mesh.material)
        this.ownedMats.push(mesh.material)
      })
    }
  }

  /**
   * Move each part with a parent from the frame of that parent into the world: parents first. The pose of each part
   * must hold its pose in the frame of its parent before the call. A loop of parents stops at the part that closes it.
   */
  private compose(parentOf: (a: Anim) => Anim | null) {
    const done = new Set<Anim>()
    const place = (a: Anim) => {
      if (done.has(a)) return
      done.add(a)
      const p = parentOf(a)
      if (!p) return
      place(p)
      a.obj.position.applyQuaternion(p.obj.quaternion).add(p.obj.position)
      a.obj.quaternion.premultiply(p.obj.quaternion)
    }
    for (const a of this.anims) place(a)
  }

  /** The index of the timeline entry on screen at time c, or -1 before the first. */
  entryAt(c: number) {
    let idx = -1
    this.entries.forEach((e, i) => { if (e.t0 <= c) idx = i })
    return idx
  }

  resize(w: number, h: number, dpr: number) {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) }
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(this.size.w, this.size.h, false)
    this.camera.aspect = this.size.w / this.size.h
    this.camera.updateProjectionMatrix()
    for (const l of Object.values(this.looks)) l.hull.uniforms.res.value.set(this.size.w, this.size.h)
    this.dirty = true
  }

  /** The index of the part under a point of the canvas, in CSS pixels, or -1 for none. Outlines and hidden parts take no hit. */
  pick(x: number, y: number): number {
    this.ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera)
    for (const hit of this.ray.intersectObject(this.root, true)) {
      let o: THREE.Object3D | null = hit.object, part = -1, shown = true
      while (o && o !== this.root) {
        if (!o.visible) shown = false
        if (part < 0 && typeof o.userData.part === 'number') part = o.userData.part
        o = o.parent
      }
      if (shown && part >= 0) return part
    }
    return -1
  }

  /** Draw the outline of the part under the pointer and of the picked part in their colors. -1 is none. */
  setHot(hover: number, picked: number) {
    if (hover === this.hot.hover && picked === this.hot.picked) return
    const old = [this.hot.hover, this.hot.picked]
    this.hot = { hover, picked }
    for (const i of new Set([...old, hover, picked])) {
      const a = this.anims[i]
      if (!a) continue
      const look = i === picked ? this.looks.picked : i === hover ? this.looks.hover : this.looks.plain
      a.obj.traverse((c: THREE.Object3D) => {
        if (!c.userData.ink) return
        c.material = (c as THREE.Mesh).isMesh ? look.hull : look.line
      })
    }
    this.dirty = true
  }

  /** Screen position in CSS pixels and depth from -1 (near) to 1 (far), or null when the point is behind the camera. */
  project(p: V3): { x: number; y: number; depth: number } | null {
    const v = new THREE.Vector3(p[0], p[1], p[2]).project(this.camera)
    if (v.z > 1) return null
    return { x: (v.x * 0.5 + 0.5) * this.size.w, y: (0.5 - v.y * 0.5) * this.size.h, depth: v.z }
  }

  /** The left and right screen edges of the whole model, in CSS pixels. */
  span(): { minX: number; maxX: number } | undefined {
    if (this.bounds.isEmpty()) return undefined
    let minX = Infinity, maxX = -Infinity
    for (const x of [this.bounds.min.x, this.bounds.max.x]) for (const y of [this.bounds.min.y, this.bounds.max.y]) for (const z of [this.bounds.min.z, this.bounds.max.z]) {
      const p = this.project([x, y, z])
      if (!p) continue
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
    }
    return Number.isFinite(minX) ? { minX, maxX } : undefined
  }

  draw(t: number) {
    if (this.t0 < 0) this.t0 = t
    const T = t - this.t0
    const c = this.clock
    // motion reads the clock too, so a scrub moves it. A scene with no slider has no motion to read.
    const wave = (period: number) => Math.sin((2 * Math.PI * c) / period)
    for (const a of this.anims) {
      // A hidden part still gets its pose: a part that it holds needs it.
      a.obj.visible = valueAt(a, 'visible', c) === true
      // A scene without a timeline grows its parts in one by one when it opens.
      if (a.born < 0) a.born = this.entries.length > 0 ? -1e9 : T + a.i * 0.06
      const k = Math.min(1, Math.max(0, (T - a.born) / 0.5))
      const sc = valueAt(a, 'scale', c) as V3
      let s = 1 - (1 - k) ** 3
      const rr = valueAt(a, 'rotation', c) as V3
      const spun = spinAngle(a, c)
      const r: V3 = [rr[0] + spun[0], rr[1] + spun[1], rr[2] + spun[2]]
      const pp = valueAt(a, 'position', c) as V3
      a.obj.position.set(pp[0], pp[1], pp[2])
      if (a.mats.length > 0) {
        const op = valueAt(a, 'opacity', c) as number, col = valueAt(a, 'colour', c) as string
        for (const m of a.mats) { m.transparent = op < 1; m.opacity = op; m.color.set(col) }
        if (op <= 0.001) a.obj.visible = false
      }
      if (a.tag) a.tag.text = String(valueAt(a, 'text', c))
      if (a.motion === 'bob') a.obj.position.y += wave(2) * a.h * 0.15
      if (a.motion === 'sway') r[2] += wave(2.5) * 10
      if (a.motion === 'pulse') s *= 1 + wave(1.5) * 0.08
      if (a.motion === 'orbit') {
        const ang = (2 * Math.PI * c) / 8, dx = pp[0] - this.center.x, dz = pp[2] - this.center.z
        a.obj.position.x = this.center.x + dx * Math.cos(ang) - dz * Math.sin(ang)
        a.obj.position.z = this.center.z + dx * Math.sin(ang) + dz * Math.cos(ang)
      }
      a.obj.scale.copy(a.scale).multiplyScalar(Math.max(s, 1e-4))
      a.obj.scale.x *= Math.max(sc[0], 1e-4); a.obj.scale.y *= Math.max(sc[1], 1e-4); a.obj.scale.z *= Math.max(sc[2], 1e-4)
      // The same pose as localPose in rig.ts: the turn and the drive turn about the pivot, then the drive move.
      const q = new THREE.Quaternion().setFromEuler(euler(r))
      const off = driveOffset(a, c)
      if (off) q.premultiply(off.q)
      a.obj.quaternion.copy(q)
      if (a.pivot) a.obj.position.copy(centerOf(a.obj.position, q, a.pivot.position.clone().multiply(a.obj.scale)))
      if (off) a.obj.position.add(off.pos)
      if (a.fill) this.level(a, Math.max(0, Math.min(1, Number(valueAt(a, 'fill', c)))))
    }
    this.compose((a) => parentAt(a, c))
    for (const f of this.flows) f.dots.forEach((dot, j) => dot.position.lerpVectors(f.a, f.b, (T * 0.5 + j / 3) % 1))
    for (const tag of this.tags) {
      if (!tag.obj) continue
      tag.hidden = !tag.obj.visible
      tag.at = [tag.obj.position.x, tag.obj.position.y, tag.obj.position.z]
    }
    this.renderer.render(this.scene, this.camera)
    this.dirty = false
  }

  dispose() {
    this.controls.dispose()
    this.clear()
    this.ground.geometry.dispose()
    this.stage.geometry.dispose()
    this.stage.material.dispose()
    this.ground.material.dispose()
    for (const l of Object.values(this.looks)) { l.hull.dispose(); l.line.dispose() }
    this.renderer.dispose()
  }
}
