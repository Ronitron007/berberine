import { readFileSync } from 'node:fs'
import { verify } from '../page/verify'
import { normalize } from '../src/scene'
const n = normalize(JSON.parse(readFileSync('/Users/abhaygodara/Documents/Berberine-Widgets/visualizer-3d/scenes/v12.json', 'utf8')))
if (!n.ok) throw new Error(n.error)
console.log(n.scene.objects.length, 'parts', n.scene.drives?.length, 'drives', n.scene.timeline?.length, 'chapters')
try { verify(n.scene); console.log('verify ok') } catch (e) { console.log(String((e as Error).message).split('\n').slice(0, 14).join('\n')) }
