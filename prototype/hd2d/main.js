import * as THREE from 'three';
import { createWorld } from './world.js';

const canvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8d6c7);
scene.fog = new THREE.Fog(0xc8d6c7, 38, 75);

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
camera.position.set(0, 12, 24);
camera.lookAt(0, 1.8, 0);

const hemisphereLight = new THREE.HemisphereLight(0xdcecff, 0x78805c, 1.25);
scene.add(hemisphereLight);

const sunLight = new THREE.DirectionalLight(0xffe0b2, 3.1);
sunLight.position.set(-8, 16, 7);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -20;
sunLight.shadow.camera.right = 20;
sunLight.shadow.camera.top = 20;
sunLight.shadow.camera.bottom = -20;
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 50;
sunLight.shadow.bias = -0.0002;
scene.add(sunLight);

const world = createWorld(scene);
// 後續由 player.js 的 createPlayer(scene, world) 建立角色。
// 後續由 postfx.js 的 createPostFX(renderer, scene, camera) 接管後製與焦點。

const keys = new Set();
const movementKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
window.addEventListener('keydown', (event) => {
  if (movementKeys.has(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});
window.addEventListener('blur', () => {
  keys.clear();
});

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
resize();

let previousTime = 0;
function animate(timestamp) {
  requestAnimationFrame(animate);
  const dt = previousTime === 0 ? 0 : Math.min((timestamp - previousTime) / 1000, 0.05);
  previousTime = timestamp;
  void dt;
  void keys;
  void world;
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
