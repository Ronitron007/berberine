const black = new THREE.MeshStandardMaterial({ color: '#222222' });
const metal = new THREE.MeshStandardMaterial({ color: '#aaaaaa', metalness: 0.6, roughness: 0.4 });
const fabric = new THREE.MeshStandardMaterial({ color: '#2b3f66' });

// Five-star base: hub + 5 arms
const base = new THREE.Group();
base.name = 'base';
const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 24), black);
hub.position.set(0, 0.08, 0);
base.add(hub);
for (let i = 0; i < 5; i++) {
  const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.03, 0.05), black);
  arm.position.set(Math.cos(a) * 0.155, 0.085, Math.sin(a) * 0.155);
  arm.rotation.y = -a;
  base.add(arm);
}
scene.add(base);

// Casters
const casters = new THREE.Group();
casters.name = 'casters';
for (let i = 0; i < 5; i++) {
  const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
  const cx = Math.cos(a) * 0.28, cz = Math.sin(a) * 0.28;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 12), metal);
  stem.position.set(cx, 0.06, cz);
  casters.add(stem);
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 20), black);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(cx, 0.025, cz);
  casters.add(wheel);
}
scene.add(casters);

// Gas lift
const gasLift = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.31, 20), metal);
gasLift.name = 'gas_lift';
gasLift.position.set(0, 0.11 + 0.155, 0);
scene.add(gasLift);

// Mechanism plate under seat
const mech = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.2), black);
mech.name = 'mechanism';
mech.position.set(0, 0.41, 0);
scene.add(mech);

// Seat
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), fabric);
seat.name = 'seat';
seat.position.set(0, 0.46, 0.02);
scene.add(seat);

// Back support bar
const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.02), black);
spine.name = 'back_bar';
spine.position.set(0, 0.54, -0.23);
scene.add(spine);

// Backrest, tilted back about its bottom edge
const backrest = new THREE.Group();
backrest.name = 'backrest';
const panel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.05), fabric);
panel.position.set(0, 0.25, 0);
backrest.add(panel);
backrest.position.set(0, 0.58, -0.235);
backrest.rotation.x = -0.15;
scene.add(backrest);

// Armrests
for (const side of [-1, 1]) {
  const arm = new THREE.Group();
  arm.name = side < 0 ? 'armrest_left' : 'armrest_right';
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.04), black);
  post.position.set(side * 0.265, 0.56, 0);
  arm.add(post);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.26), black);
  pad.position.set(side * 0.265, 0.675, 0.0);
  arm.add(pad);
  scene.add(arm);
}
