/**
 * The scene of canvas3d: the elements of the query `get`, drawn with three.js through @react-three/fiber and drei.
 * It renders on demand (`frameloop="demand"`), and not at all while the page is hidden. The orbit of the operator is
 * local: "Reset view" and each `camera` action of an agent move the view to the stored camera. With reduced motion,
 * the view jumps and the orbit has no damping.
 */
import { defineComponent } from '@openuidev/react-lang'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { usePageVisible } from '@berberine/widget-kit'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei'
import { Quaternion, Vector3 } from 'three'

type Vec3 = [number, number, number]
interface Base { id: string, color: string }
interface Placed extends Base { position: Vec3, rotation: Vec3 }
type El =
  | (Placed & { type: 'sphere', radius: number })
  | (Placed & { type: 'box', size: Vec3, corner: number })
  | (Base & { type: 'capsule', a: Vec3, b: Vec3, radius: number })
  | (Placed & { type: 'cylinder', radius: number, radiusTop?: number, height: number })
  | (Placed & { type: 'cone', radius: number, height: number })
  | (Placed & { type: 'torus', radius: number, tube: number })
  | (Placed & { type: 'plane', size: [number, number] })
  | (Base & { type: 'text', position: Vec3, text: string, fontSize: number })
interface Cam { position: Vec3, target: Vec3 }
interface Answer { elements: El[], camera: Cam | null, cameraRev: number }

/** The part of the drei OrbitControls (three-stdlib) that the rig uses. */
interface Controls {
  target: Vector3
  update: () => void
  addEventListener: (type: 'start', listener: () => void) => void
  removeEventListener: (type: 'start', listener: () => void) => void
}

const DEFAULT_CAMERA: Cam = { position: [6, 4.5, 8], target: [0, 1, 0] }
const DEG = Math.PI / 180
const UP = new Vector3(0, 1, 0)

const motionQuery = (): MediaQueryList | undefined => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined)
function subscribeMotion(change: () => void): () => void {
  const q = motionQuery()
  q?.addEventListener('change', change)
  return () => { q?.removeEventListener('change', change) }
}
const useReducedMotion = (): boolean => useSyncExternalStore(subscribeMotion, () => motionQuery()?.matches === true, () => false)

const rot = (r: Vec3): Vec3 => [r[0] * DEG, r[1] * DEG, r[2] * DEG]

function Material({ color }: { color: string }) {
  return <meshStandardMaterial color={color} roughness={0.55} metalness={0.04} />
}

function Shape({ el }: { el: El }) {
  switch (el.type) {
    case 'text':
      return null
    case 'capsule': {
      const a = new Vector3(...el.a)
      const b = new Vector3(...el.b)
      const dir = b.clone().sub(a)
      const length = dir.length()
      const q = length > 1e-6 ? new Quaternion().setFromUnitVectors(UP, dir.normalize()) : new Quaternion()
      const mid = a.add(b).multiplyScalar(0.5)
      return (
        <mesh position={mid} quaternion={q} castShadow receiveShadow>
          <capsuleGeometry args={[el.radius, length, 12, 32]} />
          <Material color={el.color} />
        </mesh>
      )
    }
    case 'box':
      if (el.corner < 0.001) {
        return (
          <mesh position={el.position} rotation={rot(el.rotation)} castShadow receiveShadow>
            <boxGeometry args={el.size} />
            <Material color={el.color} />
          </mesh>
        )
      }
      return (
        <RoundedBox args={el.size} radius={el.corner} smoothness={4} position={el.position} rotation={rot(el.rotation)} castShadow receiveShadow>
          <Material color={el.color} />
        </RoundedBox>
      )
    case 'plane':
      return (
        <group position={el.position} rotation={rot(el.rotation)}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={el.size} />
            <Material color={el.color} />
          </mesh>
        </group>
      )
    default:
      return (
        <mesh position={el.position} rotation={rot(el.rotation)} castShadow receiveShadow>
          {el.type === 'sphere' && <sphereGeometry args={[el.radius, 48, 32]} />}
          {el.type === 'cylinder' && <cylinderGeometry args={[el.radiusTop ?? el.radius, el.radius, el.height, 48]} />}
          {el.type === 'cone' && <coneGeometry args={[el.radius, el.height, 48]} />}
          {el.type === 'torus' && <torusGeometry args={[el.radius, el.tube, 32, 96]} />}
          <Material color={el.color} />
        </mesh>
      )
  }
}

type Label = Extract<El, { type: 'text' }>

/**
 * Puts each text label over its 3D point: on each rendered frame it projects the point with the camera and moves the
 * span of the label. A point behind the camera hides its label.
 */
function LabelProjector({ labels, spans }: { labels: Label[], spans: RefObject<Map<string, HTMLSpanElement>> }) {
  const point = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const label of labels) {
      const span = spans.current.get(label.id)
      if (span === undefined) continue
      point.set(...label.position).project(camera)
      const behind = point.z > 1 || point.z < -1
      span.style.visibility = behind ? 'hidden' : 'visible'
      span.style.transform = `translate(${String((point.x + 1) / 2 * size.width)}px, ${String((1 - point.y) / 2 * size.height)}px) translate(-50%, -50%)`
    }
  })
  return null
}

/**
 * Moves the view to `goal` when `goalKey` changes: at once with reduced motion or at the first mount, else with an
 * ease of about 0.4 s. A drag of the operator stops the ease.
 */
function ViewRig({ goal, goalKey, reduced, visible }: { goal: Cam, goalKey: string, reduced: boolean, visible: boolean }) {
  const controls = useThree((s) => s.controls) as unknown as Controls | null
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const easing = useRef<{ pos: Vector3, target: Vector3 } | null>(null)
  const first = useRef(true)

  useEffect(() => {
    if (controls === null) return
    const pos = new Vector3(...goal.position)
    const target = new Vector3(...goal.target)
    if (reduced || first.current) {
      first.current = false
      easing.current = null
      camera.position.copy(pos)
      controls.target.copy(target)
      controls.update()
    } else easing.current = { pos, target }
    invalidate()
    // goal is read through goalKey, so a new answer with the same camera does not move the view.
  }, [controls, goalKey])

  useEffect(() => {
    if (controls === null) return undefined
    const stop = (): void => { easing.current = null }
    controls.addEventListener('start', stop)
    return () => { controls.removeEventListener('start', stop) }
  }, [controls])

  useEffect(() => { if (visible) invalidate() }, [visible, invalidate])

  useFrame((_state, delta) => {
    const e = easing.current
    if (e === null || controls === null) return
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 9)
    camera.position.lerp(e.pos, k)
    controls.target.lerp(e.target, k)
    controls.update()
    if (camera.position.distanceTo(e.pos) < 1e-3 && controls.target.distanceTo(e.target) < 1e-3) {
      camera.position.copy(e.pos)
      controls.target.copy(e.target)
      controls.update()
      easing.current = null
    }
    invalidate()
  })
  return null
}

function SceneView({ answer }: { answer: Answer }) {
  const visible = usePageVisible()
  const reduced = useReducedMotion()
  const [resets, setResets] = useState(0)
  const goal = answer.camera ?? DEFAULT_CAMERA
  const empty = answer.elements.length === 0
  const labels = answer.elements.filter((el): el is Label => el.type === 'text')
  const spans = useRef(new Map<string, HTMLSpanElement>())

  return (
    <div className="c3d-root" data-brne="canvas3d-scene">
      <Canvas
        frameloop={visible ? 'demand' : 'never'}
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ position: goal.position, fov: 45, near: 0.05, far: 500 }}
        gl={{ antialias: true, alpha: true }}
      >
        <hemisphereLight args={['#f6f2ea', '#7d7466', 1.1]} />
        <directionalLight
          position={[6, 11, 7]}
          intensity={2.1}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-14}
          shadow-camera-right={14}
          shadow-camera-top={14}
          shadow-camera-bottom={-14}
          shadow-camera-far={40}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-radius={6}
        />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
          <circleGeometry args={[30, 96]} />
          <meshStandardMaterial color="#ebe6dc" roughness={0.95} metalness={0} />
        </mesh>
        <ContactShadows position={[0, 0.001, 0]} scale={24} resolution={512} blur={2.4} far={4} opacity={0.38} />
        {answer.elements.map((el) => <Shape key={el.id} el={el} />)}
        <OrbitControls makeDefault enableDamping={!reduced} dampingFactor={0.12} minDistance={0.5} maxDistance={200} maxPolarAngle={Math.PI * 0.495} />
        <LabelProjector labels={labels} spans={spans} />
        <ViewRig goal={goal} goalKey={`${String(answer.cameraRev)}:${String(resets)}`} reduced={reduced} visible={visible} />
      </Canvas>
      <div className="c3d-labels" aria-hidden={labels.length === 0}>
        {labels.map((label) => (
          <span
            key={label.id}
            ref={(span) => { if (span !== null) spans.current.set(label.id, span); return () => { spans.current.delete(label.id) } }}
            className="c3d-label"
            style={{ color: label.color, fontSize: label.fontSize, visibility: 'hidden' }}
          >
            {label.text}
          </span>
        ))}
      </div>
      <button type="button" className="c3d-reset" onClick={() => { setResets((n) => n + 1) }}>Reset view</button>
      <p className="c3d-hint">Drag to orbit · right-drag to pan · wheel to zoom</p>
      {empty && <p className="c3d-empty">Empty scene. An agent draws here with the action add.</p>}
    </div>
  )
}

const Scene = defineComponent({
  name: 'Scene',
  description: 'The 3D scene of canvas3d. answer: the answer of the query get.',
  props: z.object({ answer: z.any() }),
  component: ({ props }) => {
    const answer = props.answer as Answer | null | undefined
    if (answer === null || answer === undefined || !Array.isArray(answer.elements)) return <p className="text-xs text-muted-foreground">Loading the scene.</p>
    return <SceneView answer={answer} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Scene, slots: ['Card.children'] }] },
})
