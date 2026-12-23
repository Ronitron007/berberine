/**
 * The page of the comparison (`scene_slot.comparison`). It holds one renderer, feeds it text as a model sends it, and takes
 * the time at the end of the first frame that shows a part and of the first frame that shows each part at full size.
 * A time ends after readPixels, so it holds the work of the GPU. bench/run.mjs bundles this file and opens it.
 */
import * as THREE from 'three'
import { createRenderer, threeLibrary } from 'threejs-lang'
import { Viewer } from 'viz/page/gl.ts'
import { extractJson, normalize } from 'viz/src/scene.ts'

type Kind = 'lang' | 'visualizer'
interface Count { shown: number, full: number }
interface Driver { feed(text: string, more: boolean): void, scene(): THREE.Scene | null, count(): Count, boxes(): number[][] }

let painted: { gl: WebGL2RenderingContext, scene: THREE.Scene } | null = null
THREE.Scene.prototype.onAfterRender = function (this: THREE.Scene, renderer: THREE.WebGLRenderer) {
  if (renderer.getRenderTarget() === null) painted = { gl: renderer.getContext() as WebGL2RenderingContext, scene: this }
} as never

const pixel = new Uint8Array(4)
const errors: string[] = []
const frames: number[] = []
let driver: Driver, timed = false, start = 0, wanted = 0, first = 0, whole = 0

/** Each frame of both renderers starts in requestAnimationFrame. After a frame that drew, wait for the GPU and look. */
const raf = window.requestAnimationFrame.bind(window)
window.requestAnimationFrame = (callback) => raf((time) => {
  const from = performance.now()
  painted = null
  callback(time)
  if (painted === null || driver === undefined || (painted as { scene: THREE.Scene }).scene !== driver.scene()) return
  const { gl } = painted as { gl: WebGL2RenderingContext }
  const { shown, full } = start === 0 || whole !== 0 ? { shown: 0, full: 0 } : driver.count()
  const one = first === 0 && shown > 0, all = whole === 0 && wanted > 0 && full === wanted
  if (one || all || timed) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  const now = performance.now()
  frames.push(now - from)
  if (one) first = now - start
  if (all) whole = now - start
})

const box = (thing: THREE.Object3D): number[] => { const b = new THREE.Box3().setFromObject(thing, true); return [...b.min.toArray(), ...b.max.toArray()] }

function lang(host: HTMLElement, animate: boolean): Driver {
  let seen: THREE.Scene | null = null
  const renderer = createRenderer(host, { library: threeLibrary, fontUrl: null, enterAnimation: animate, onError: (found) => { for (const one of found) errors.push(one.message) } })
  const add = THREE.Scene.prototype.add
  THREE.Scene.prototype.add = function (this: THREE.Scene, ...things: THREE.Object3D[]) { if (things.some((one) => one.name === 'figure-root')) seen = this; return add.apply(this, things) as never } as never
  const parts = () => seen?.getObjectByName('figure-root')?.children ?? []
  const solid = (part: THREE.Object3D) => { let found: THREE.Mesh | undefined; part.traverse((one) => { found ??= (one as THREE.Mesh).isMesh && (one as THREE.Mesh).geometry.attributes.position ? one as THREE.Mesh : undefined }); return found }
  return {
    feed: (text, more) => { renderer.update(text, more) },
    scene: () => seen,
    count: () => ({ shown: parts().filter((part) => solid(part) && part.scale.x > 0.01).length, full: parts().filter((part) => solid(part) && part.scale.x > 0.999).length }),
    boxes: () => parts().map((part) => box(solid(part) as THREE.Mesh)),
  }
}

function visualizer(host: HTMLElement, animate: boolean): Driver {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width:100%;height:100%;display:block'
  host.append(canvas)
  const viewer = new Viewer(canvas) as unknown as Viewer & { scene: THREE.Scene, t0: number, anims: { obj: THREE.Object3D, scale: THREE.Vector3, born: number }[] }
  viewer.resize(host.clientWidth, host.clientHeight, devicePixelRatio)
  // The loop of page/library.tsx, with no labels. The clock starts late, so a scene can also open as one that is old.
  const seconds = (time: number) => 1000 + time / 1000
  const frame = (time: number) => {
    viewer.update()
    if (viewer.dirty || viewer.animated) viewer.draw(seconds(time))
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  const at = (limit: number) => viewer.anims.filter((one) => one.obj.visible && one.obj.scale.x / one.scale.x > limit).length
  return {
    // The visualizer needs the whole answer. Until then it has nothing to draw.
    feed: (text, more) => {
      if (more) return
      const result = normalize(extractJson(text))
      if (!result.ok) throw new Error(result.error)
      viewer.setScene(result.scene)
      if (!animate) { viewer.t0 = 1; for (const one of viewer.anims) one.born = 0 }
    },
    scene: () => viewer.scene,
    count: () => ({ shown: at(0.01), full: at(0.999) }),
    boxes: () => viewer.anims.map((one) => box(one.obj)),
  }
}

const sleep = (ms: number) => new Promise((done) => { setTimeout(done, ms) })
const api = {
  gpu() { const gl = document.createElement('canvas').getContext('webgl2') as WebGL2RenderingContext; return gl.getParameter((gl.getExtension('WEBGL_debug_renderer_info') as WEBGL_debug_renderer_info).UNMASKED_RENDERER_WEBGL) as string },
  open(kind: Kind, animate: boolean) { driver = (kind === 'lang' ? lang : visualizer)(document.getElementById('host') as HTMLElement, animate) },
  /** Send the pieces at `rate` pieces in a second, or all at once with rate 0. `cut` is the part of the pieces that comes. */
  async send(pieces: string[], rate: number, parts: number, cut: number) {
    wanted = parts
    const last = Math.round(pieces.length * cut)
    start = performance.now()
    if (rate > 0) {
      for (let sent = 0; sent < last;) {
        await sleep(50)
        const next = Math.min(last, Math.floor(((performance.now() - start) / 1000) * rate))
        if (next > sent && next < last) driver.feed(pieces.slice(0, next).join(''), true)
        sent = next
      }
    }
    const text = performance.now() - start
    try { driver.feed(pieces.slice(0, last).join(''), false) } catch (error) { errors.push(String(error)) }
    return { text, build: performance.now() - start - text }
  },
  async settle(limit: number) { const end = performance.now() + limit; while (whole === 0 && performance.now() < end) await sleep(20); return { first, whole } },
  state: () => ({ ...driver.count(), errors: [...new Set(errors)], boxes: driver.boxes() }),
  /** Wait for the GPU in each frame from now on, so a frame time holds its work. */
  time() { timed = true },
  /** Give the times of the frames since the last call. */
  frames: () => frames.splice(0),
}
export type Bench = typeof api
;(window as unknown as { bench: Bench }).bench = api
