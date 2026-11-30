const dark = new THREE.MeshStandardMaterial({ color: '#2b2b2f' });
const metal = new THREE.MeshStandardMaterial({ color: '#9a9ea5', metalness: 0.6, roughness: 0.4 });
const fabric = new THREE.MeshStandardMaterial({ color: '#3d5a80' });

// star base: 5 legs + 5 casters
const base = new THREE.Group();
base.name = 'base';
for (let i = 0; i < 5; i++) {
  const g = new THREE.Group();
  g.rotation.y = (i * 2 * Math.PI) / 5;
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.05), dark);
  leg.position.set(0.16, 0.09, 0);
  g.add(leg);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 12), metal);
  stem.position.set(0.30, 0.06, 0);
  g.add(stem);
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 16), dark);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(0.30, 0.03, 0);
  g.add(wheel);
  base.add(g);
}
const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 20), dark);
hub.position.set(0, 0.09, 0);
base.add(hub);
scene.add(base);

const lift = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 16), metal);
lift.name = 'lift';
lift.position.set(0, 0.275, 0);
scene.add(lift);

const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.48), fabric);
seat.name = 'seat';
seat.position.set(0, 0.485, 0);
scene.add(seat);

const back = new THREE.Group();
back.name = 'back';
back.position.set(0, 0.52, -0.22);
back.rotation.x = -0.17;
const panel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.05), fabric);
panel.position.set(0, 0.34, 0);
back.add(panel);
const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.035), dark);
spine.position.set(0, 0.08, 0);
back.add(spine);
scene.add(back);

for (const s of [-1, 1]) {
  const arm = new THREE.Group();
  arm.name = s < 0 ? 'arm_l' : 'arm_r';
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 12), metal);
  post.position.set(s * 0.24, 0.6, 0);
  arm.add(post);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.3), dark);
  pad.position.set(s * 0.24, 0.685, 0.02);
  arm.add(pad);
  scene.add(arm);
}
