import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const started = performance.now();
const box = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1));
box.position.set(0, 0.05, 0);
const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 40));
post.position.set(0.3, 0.4, 0.3);
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 40, 20));
ball.position.set(0.3, 0.83, 0.3);
for (const mesh of [box, post, ball]) mesh.updateMatrixWorld(true);

const tree = new MeshBVH(post.geometry);
const toPost = (other) => new THREE.Matrix4().copy(post.matrixWorld).invert().multiply(other.matrixWorld);
const h1 = { point: new THREE.Vector3() }, h2 = { point: new THREE.Vector3() };
const hit = tree.closestPointToGeometry(ball.geometry, toPost(ball), h1, h2);
console.log(JSON.stringify({
  node: process.version,
  three: THREE.REVISION,
  post_hits_box: tree.intersectsGeometry(box.geometry, toPost(box)),
  post_hits_ball: tree.intersectsGeometry(ball.geometry, toPost(ball)),
  post_to_ball_gap: Math.round(hit.distance * 10000) / 10000,
  precise_box_of_post: new THREE.Box3().setFromObject(post, true).min.toArray().map((n) => Math.round(n * 1000) / 1000),
  ms: Math.round(performance.now() - started),
}));
