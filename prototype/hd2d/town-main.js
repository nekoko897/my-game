import * as THREE from 'three';
import { createTown, tileToWorld, worldToTile, TILE } from './town.js';
import { createPlayer } from './player.js';
import { createPostFX } from './postfx.js';

const canvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffdfbc);
scene.fog = new THREE.Fog(0xe8d6c8, 55, 130);

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 180);
camera.position.set(0, 22, 34);
camera.lookAt(0, 1.5, 0);

const hemisphereLight = new THREE.HemisphereLight(0xd4e5ff, 0x998895, 1.18);
scene.add(hemisphereLight);

const sunLight = new THREE.DirectionalLight(0xffcd91, 3.97);
sunLight.position.set(-21, 22, -19);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -20;
sunLight.shadow.camera.right = 20;
sunLight.shadow.camera.top = 20;
sunLight.shadow.camera.bottom = -20;
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 72;
sunLight.shadow.bias = -0.0002;
scene.add(sunLight);

const world = await createTown(scene);
const player = createPlayer(scene, world, world.speed * TILE);
const spawn = tileToWorld(37.5, 31.5);
player.object.position.set(spawn.x, 0, spawn.z);
const characterName = document.getElementById('character-name');
player.object.addEventListener('characterchange', () => {
  characterName.textContent = player.character.name;
});
const postfx = createPostFX(renderer, scene, camera, {
  blur: 0.004, focusRange: 8, band: 0.54, strength: 0.075, warmth: 0.002,
  radius: 0.16, threshold: 1.42, saturation: 1.09, darkness: 0.18
});
const calls = document.createElement('div');
document.querySelector('#hd2d-fx summary').after(calls);
let lastCalls = -1;
scene.onAfterRender = () => {
  const count = renderer.info.render.calls;
  if (lastCalls === count) return;
  lastCalls = count;
  calls.textContent = '繪製呼叫數：' + count;
};
postfx.setFocus(player.object);
const cameraOffset = camera.position.clone();
const cameraLookOffset = new THREE.Vector3(0, 1.5, 0);
const followTarget = player.object.position.clone();
const lookPoint = new THREE.Vector3();
const sunOffset = sunLight.position.clone();
const texel = 40 / sunLight.shadow.mapSize.x;
scene.add(sunLight.target);

const keys = new Set();
window.__hd2d = { player, world, camera, scene, renderer, keys, postfx, tileToWorld, worldToTile };
const movementKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const controls = 'input, select, textarea, button';
window.addEventListener('focusin', (event) => {
  if (event.target.matches(controls)) keys.clear();
});
window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyC' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
    player.toggleCharacter();
  }
  if (movementKeys.has(event.code)) {
    if (document.activeElement?.matches(controls)) return;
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

let canRender = false;
function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  canRender = width >= 1 && height >= 1;
  if (!canRender) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  postfx.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function watchPixelRatio() {
  const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  query.addEventListener('change', () => {
    watchPixelRatio();
    resize();
  }, { once: true });
}

watchPixelRatio();
window.addEventListener('resize', resize);
resize();

let previousTime = 0;
function animate(timestamp) {
  requestAnimationFrame(animate);
  if (!canRender) return;
  const dt = previousTime === 0 ? 0 : Math.min((timestamp - previousTime) / 1000, 0.05);
  previousTime = timestamp;
  player.update(dt, keys);
  followTarget.lerp(player.object.position, 1 - Math.exp(-6 * dt));
  camera.position.copy(followTarget).add(cameraOffset);
  camera.lookAt(lookPoint.copy(followTarget).add(cameraLookOffset));

  // 光源和目標共用同一個對齊點，保持光照方向固定。
  const aligned = sunLight.target.position;
  aligned.copy(followTarget).divideScalar(texel).round().multiplyScalar(texel);
  sunLight.position.copy(aligned).add(sunOffset);
  world.update(dt);
  postfx.render(dt);
}
requestAnimationFrame(animate);
