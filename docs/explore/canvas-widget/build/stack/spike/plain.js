import * as THREE from 'three';
const r=new THREE.WebGLRenderer({preserveDrawingBuffer:true}); const s=new THREE.Scene(); s.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial())); s.add(new THREE.DirectionalLight()); r.render(s,new THREE.PerspectiveCamera()); console.log(r.domElement.toDataURL());
