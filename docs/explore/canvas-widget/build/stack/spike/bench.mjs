import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
const a = new THREE.TorusKnotGeometry(1,0.3,200,10); // ~4000 tris
const b = new THREE.SphereGeometry(1,64,32);          // ~4000 tris
console.log('tris', a.index.count/3, b.index.count/3);
let t=performance.now(); const ba=new MeshBVH(a); const bb=new MeshBVH(b); console.log('build2 ms',(performance.now()-t).toFixed(2));
b.boundsTree=bb;
const m=new THREE.Matrix4();
for (const off of [0.5, 3, 10]) {
  m.makeTranslation(off,0,0);
  t=performance.now(); let r; for(let i=0;i<100;i++) r=ba.intersectsGeometry(b,m); const ti=(performance.now()-t)/100;
  t=performance.now(); let c; for(let i=0;i<100;i++) c=ba.closestPointToGeometry(b,m,{},{}); const tc=(performance.now()-t)/100;
  console.log('off',off,'hit',r,'ms',ti.toFixed(3),'dist',c&&c.distance.toFixed(3),'ms',tc.toFixed(3));
}
