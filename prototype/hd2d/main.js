import * as THREE from 'three';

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
scene.fog = new THREE.Fog(0xc8d6c7, 32, 68);

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
camera.position.set(0, 12.6, 18);
camera.lookAt(0, 0, 0);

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

// 後續以 world.js 的 createWorld(scene) 取代此暫用世界。
const world = createPlaceholderWorld(scene);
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

function createPlaceholderWorld(targetScene) {
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x71945b, roughness: 0.92 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), grassMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  targetScene.add(ground);

  const blockMaterial = new THREE.MeshStandardMaterial({ color: 0xc18b62, roughness: 0.78 });
  const blockSpecs = [
    { x: -4.5, z: -2, height: 1.2, width: 2.4, depth: 2.2 },
    { x: 0.5, z: -3.5, height: 2.8, width: 2.2, depth: 2.4 },
    { x: 4.5, z: 1, height: 1.8, width: 2.6, depth: 2.2 }
  ];
  for (const spec of blockSpecs) {
    const block = new THREE.Mesh(new THREE.BoxGeometry(spec.width, spec.height, spec.depth), blockMaterial);
    block.position.set(spec.x, spec.height / 2, spec.z);
    block.castShadow = true;
    block.receiveShadow = true;
    targetScene.add(block);
  }

  return {
    getHeight: () => 0,
    colliders: blockSpecs.map((spec) => ({ x: spec.x, z: spec.z, r: Math.max(spec.width, spec.depth) / 2 })),
    bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }
  };
}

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
