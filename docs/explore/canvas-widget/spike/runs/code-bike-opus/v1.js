// Adult city bicycle. Length along X, front wheel at +X. Drive side (right) is +Z.
const frameMat = new THREE.MeshStandardMaterial({ color: '#2a5d8f', metalness: 0.3, roughness: 0.5 });
const black = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.8 });
const steel = new THREE.MeshStandardMaterial({ color: '#b8b8b8', metalness: 0.8, roughness: 0.3 });
const brown = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.7 });
const fenderMat = new THREE.MeshStandardMaterial({ color: '#d8d8d0', metalness: 0.4, roughness: 0.4 });

function tube(a, b, r, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}

// Key points (metres)
const R_TIRE = 0.342;               // outer tyre radius (700x35c)
const rearAxle = [-0.525, R_TIRE, 0];
const frontAxle = [0.525, R_TIRE, 0];
const bb = [-0.075, 0.27, 0];
const seatCluster = [-0.236, 0.796, 0];
const headTop = [0.355, 0.875, 0];
const headBot = [0.395, 0.735, 0];

// Wheels
function wheel(name, axle) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...axle);
  const tire = new THREE.Mesh(new THREE.TorusGeometry(R_TIRE - 0.018, 0.018, 12, 64), black);
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.008, 8, 64), steel);
  rim.scale.z = 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 16), steel);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 32; i++) {
    const ang = (i / 32) * Math.PI * 2;
    const side = i % 2 ? 0.04 : -0.04;
    g.add(tube([0, 0, side], [0.305 * Math.cos(ang), 0.305 * Math.sin(ang), 0], 0.0012, steel));
  }
  scene.add(g);
  return g;
}
wheel('rear_wheel', rearAxle);
wheel('front_wheel', frontAxle);

// Frame
const frame = new THREE.Group();
frame.name = 'frame';
frame.add(tube(bb, seatCluster, 0.016, frameMat));          // seat tube
frame.add(tube(seatCluster, headTop, 0.016, frameMat));     // top tube
frame.add(tube(bb, headBot, 0.019, frameMat));              // down tube
frame.add(tube(headBot, headTop, 0.022, frameMat));         // head tube
for (const s of [-1, 1]) {
  frame.add(tube([bb[0] - 0.02, bb[1], 0.035 * s], [rearAxle[0], rearAxle[1], 0.06 * s], 0.009, frameMat)); // chainstays
  frame.add(tube([seatCluster[0] + 0.005, seatCluster[1] - 0.03, 0.02 * s], [rearAxle[0], rearAxle[1], 0.06 * s], 0.008, frameMat)); // seat stays
}
const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 16), frameMat);
shell.rotation.x = Math.PI / 2;
shell.position.set(...bb);
frame.add(shell);
scene.add(frame);

// Fork
const fork = new THREE.Group();
fork.name = 'fork';
const crown = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.12), frameMat);
crown.position.set(headBot[0] + 0.004, headBot[1] - 0.012, 0);
fork.add(crown);
for (const s of [-1, 1]) {
  fork.add(tube([headBot[0] + 0.004, headBot[1] - 0.02, 0.05 * s], [frontAxle[0], frontAxle[1], 0.05 * s], 0.011, frameMat));
}
scene.add(fork);

// Seatpost + saddle (seat tube direction extended)
const stDir = new THREE.Vector3(seatCluster[0] - bb[0], seatCluster[1] - bb[1], 0).normalize();
const postTop = [seatCluster[0] + stDir.x * 0.15, seatCluster[1] + stDir.y * 0.15, 0];
const seatpost = tube([seatCluster[0] - stDir.x * 0.05, seatCluster[1] - stDir.y * 0.05, 0], postTop, 0.0135, steel);
seatpost.name = 'seatpost';
scene.add(seatpost);
const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.06, 0.17), brown);
saddle.name = 'saddle';
saddle.position.set(postTop[0] + 0.01, postTop[1] + 0.03, 0);
scene.add(saddle);

// Stem + handlebar (upright city style, swept back)
const steerTop = [headTop[0] - 0.02, headTop[1] + 0.08, 0];
const cockpit = new THREE.Group();
cockpit.name = 'handlebar';
cockpit.add(tube(headTop, steerTop, 0.013, steel));
cockpit.add(tube([steerTop[0], steerTop[1], -0.12], [steerTop[0], steerTop[1], 0.12], 0.011, steel));
for (const s of [-1, 1]) {
  cockpit.add(tube([steerTop[0], steerTop[1], 0.12 * s], [steerTop[0] - 0.12, steerTop[1] + 0.02, 0.29 * s], 0.011, steel));
  cockpit.add(tube([steerTop[0] - 0.12, steerTop[1] + 0.02, 0.29 * s], [steerTop[0] - 0.2, steerTop[1] + 0.02, 0.29 * s], 0.017, brown));
}
scene.add(cockpit);

// Drivetrain: chainring, cranks, pedals, rear cog, chain
const drive = new THREE.Group();
drive.name = 'drivetrain';
const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.005, 40), steel);
ring.rotation.x = Math.PI / 2;
ring.position.set(bb[0], bb[1], 0.06);
drive.add(ring);
const cog = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.005, 24), steel);
cog.rotation.x = Math.PI / 2;
cog.position.set(rearAxle[0], rearAxle[1], 0.045);
drive.add(cog);
drive.add(tube([bb[0], bb[1] + 0.1, 0.06], [rearAxle[0], rearAxle[1] + 0.04, 0.05], 0.004, black));
drive.add(tube([bb[0], bb[1] - 0.1, 0.06], [rearAxle[0], rearAxle[1] - 0.04, 0.05], 0.004, black));
const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 12), steel);
axle.rotation.x = Math.PI / 2;
axle.position.set(...bb);
drive.add(axle);
// crank arms horizontal: right forward, left back
drive.add(tube([bb[0], bb[1], 0.075], [bb[0] + 0.17, bb[1], 0.075], 0.01, steel));
drive.add(tube([bb[0], bb[1], -0.075], [bb[0] - 0.17, bb[1], -0.075], 0.01, steel));
for (const [x, z] of [[bb[0] + 0.17, 0.12], [bb[0] - 0.17, -0.12]]) {
  const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.08), black);
  pedal.position.set(x, bb[1], z);
  drive.add(pedal);
}
scene.add(drive);

// Fenders: partial tori above each wheel
function fender(name, axle, start, arc) {
  const f = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.012, 6, 48, arc), fenderMat);
  f.name = name;
  f.position.set(...axle);
  f.rotation.z = start;
  f.scale.z = 2;
  scene.add(f);
}
fender('front_fender', frontAxle, (20 * Math.PI) / 180, (150 * Math.PI) / 180);
fender('rear_fender', rearAxle, (5 * Math.PI) / 180, (170 * Math.PI) / 180);

// Kickstand: from left chainstay behind the BB down to the ground
const kick = tube([bb[0] - 0.06, bb[1] - 0.005, -0.04], [bb[0] - 0.2, 0.006, -0.14], 0.009, steel);
kick.name = 'kickstand';
scene.add(kick);
