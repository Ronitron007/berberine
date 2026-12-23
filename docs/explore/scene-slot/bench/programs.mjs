/**
 * The two objects of the comparison (`scene_slot.comparison`), each as the text that a model sends: a scene of the 3D
 * Visualizer (JSON) and a program of threejs-lang. Both texts come from one part list, so the parts have the same boxes.
 * WORK is the npm folder of build-vendor.mjs. VIZ is the source folder of the visualizer.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const VIZ = resolve(process.env.VIZ ?? join(homedir(), 'berberine-widgets/visualizer-3d-v2'))
const THREE = createRequire(join(resolve(process.env.WORK), 'x.js'))('three')
const DEG = Math.PI / 180
const r = (n) => +n.toFixed(3) + 0

const TABLE = [
  { id: 'top', shape: 'rounded box', position: [0, 0.74, 0], size: [1.4, 0.06, 0.8], color: '#a0703f', material: 'wood' },
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => ({ id: `leg${i + 1}`, shape: 'cylinder', position: [x * 0.6, 0.355, z * 0.32], size: [0.06, 0.71, 0.06], color: '#8b5a3c', material: 'wood' })),
]

/** The V12 engine of the visualizer, with no motion and no labels: threejs-lang has no timeline, and the labels are HTML. */
const v12 = () => JSON.parse(readFileSync(join(VIZ, 'scenes/v12.json'), 'utf8')).objects.map((part) => Object.fromEntries(
  ['id', 'shape', 'position', 'size', 'rotation', 'parent', 'color', 'material'].filter((key) => part[key] != null).map((key) => [key, part[key]])))

/** The place of each part in the world: the viewer turns with the order ZYX, nests a child, and lifts a part off the floor. */
function placed(parts) {
  const done = new Map()
  const place = (part) => {
    if (done.has(part.id)) return done.get(part.id)
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(part.rotation ?? [0, 0, 0]).map((n) => n * DEG), 'ZYX'))
    const own = new THREE.Matrix4().compose(new THREE.Vector3(...part.position), turn, new THREE.Vector3(1, 1, 1))
    if (part.parent) own.premultiply(place(parts.find((one) => one.id === part.parent)))
    else {
      const solid = part.shape === 'cylinder' ? new THREE.CylinderGeometry(part.size[0] / 2, part.size[0] / 2, part.size[1], 40) : new THREE.BoxGeometry(...part.size)
      const low = new THREE.Box3().setFromObject(new THREE.Mesh(solid.applyMatrix4(own))).min.y
      if (low < 0) own.premultiply(new THREE.Matrix4().makeTranslation(0, -low, 0))
    }
    done.set(part.id, own)
    return own
  }
  return parts.map((part) => ({ ...part, world: place(part) }))
}

const MATERIAL = { metal: () => 'steel', ceramic: () => 'ceramic', iron: (color) => `paint:${color}`, wood: (color) => `paint:${color}` }

function lang(title, parts) {
  const lines = placed(parts).map(({ id, shape, size, color, material, world }) => {
    const at = new THREE.Vector3(), turn = new THREE.Quaternion()
    world.decompose(at, turn, new THREE.Vector3())
    const angles = new THREE.Euler().setFromQuaternion(turn, 'XYZ').toArray().slice(0, 3).map((n) => r(n / DEG))
    const options = []
    if (shape === 'rounded box') options.push(`bevel: ${r(Math.min(...size) * 0.15)}`)
    if (angles.some((n) => Math.abs(n) > 0.01)) options.push(`rotate: [${angles.join(', ')}]`)
    if (shape === 'cylinder' && size[0] !== size[2]) throw new Error(`${id} is not round`)
    const solid = shape === 'cylinder' ? `Cyl(${r(size[0] / 2)}, ${size[1]}` : `Box([${size.join(', ')}]`
    return `${id} = ${solid}, [${at.toArray().map(r).join(', ')}], "${MATERIAL[material](color)}"${options.length ? `, {${options.join(', ')}}` : ''})`
  })
  return `root = Stack([fig])\nfig = Figure("${title}", [${parts.map((part) => part.id).join(', ')}])\n${lines.join('\n')}`
}

const both = (title, parts) => ({ title, count: parts.length, visualizer: JSON.stringify({ title, notes: '', objects: parts, links: [] }), lang: lang(title, parts) })
export const programs = { table: both('Table', TABLE), v12: both('V12 engine', v12()) }
