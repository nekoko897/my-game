import * as THREE from 'three';
import { createTown, tileToWorld, worldToTile, TILE } from './town.js';
import { createNpcs } from './town-npcs.js';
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
scene.fog = new THREE.Fog(0xffd4ac, 61, 140);

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 260);
camera.position.set(0, 22, 34);
camera.lookAt(0, 1.5, 0);

const hemisphereLight = new THREE.HemisphereLight(0xd4e5ff, 0x998895, 1.18);
scene.add(hemisphereLight);

const sunLight = new THREE.DirectionalLight(0xffcd91, 3.97);
sunLight.position.set(-23, 22, 16.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -26;
sunLight.shadow.camera.right = 26;
sunLight.shadow.camera.top = 26;
sunLight.shadow.camera.bottom = -26;
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 135;
sunLight.shadow.camera.updateProjectionMatrix();
// 以光源的水平與垂直軸計算陰影貼圖的像素位置。
const lightOffset = sunLight.position.clone().multiplyScalar(2);
const shadowRight = new THREE.Vector3().crossVectors(sunLight.up, lightOffset).normalize();
const shadowUp = new THREE.Vector3().crossVectors(lightOffset, shadowRight).normalize();
const shadowStep = 52 / sunLight.shadow.mapSize.x;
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
// 將天空和雲頂的亮度留在柔光門檻下，避免亮色向屋脊擴散。
const postfx = createPostFX(renderer, scene, camera, {
  blur: 0.004, focusRange: 8, band: 0.54, strength: 0.075, warmth: 0.002,
  radius: 0.16, threshold: 2.25, saturation: 1.09, darkness: 0.18
});
const calls = document.createElement('div');
document.querySelector('#hd2d-fx summary').after(calls);
let lastCalls = -1;
let lastTriangles = -1;
scene.onAfterRender = () => {
  const count = renderer.info.render.calls;
  const triangles = renderer.info.render.triangles;
  if (lastCalls === count && lastTriangles === triangles) return;
  lastTriangles = triangles;
  lastCalls = count;
  calls.textContent = '繪製呼叫數：' + count + '　三角形 ' + triangles;
};
postfx.setFocus(player.object);
const cameraOffset = camera.position.clone();
const cameraLookOffset = new THREE.Vector3(0, 1.5, 0);
const followTarget = player.object.position.clone();
const viewTile = {};
const lookPoint = new THREE.Vector3();
scene.add(sunLight.target);

const keys = new Set();
const npcs = createNpcs(scene, world, player.object.position, camera, canvas);
window.__hd2d = { npcs, player, world, hall: world.hall, buildings: world.buildings, isles: world.isles, camera, scene, renderer, keys, postfx, tileToWorld, worldToTile };
const movementKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const controls = 'input, select, textarea';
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
  npcs.resize(width, height);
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
  worldToTile(followTarget.x, followTarget.z, viewTile);
  const smooth = THREE.MathUtils.smoothstep;
  const square = (1 - smooth(Math.abs(viewTile.x - 37.5), 5, 13))
    * smooth(viewTile.y, 18, 25) * (1 - smooth(viewTile.y, 32, 39));
  let framing = square;
  let zoom = .12 * square;
  lookPoint.copy(followTarget).add(cameraLookOffset);
  lookPoint.y += 2 * square;
  lookPoint.z -= 9.5 * square;
  for (let i = 0; i < world.buildings.length; i++) {
    const building = world.buildings[i];
    const c = building.camera;
    if (!c) continue;
    const horizontal = smooth(c[0] - Math.abs(viewTile.x - building.column), 0, 5);
    const weight = horizontal * smooth(viewTile.y, c[1], c[2]) * (1 - smooth(viewTile.y, c[3], c[4]));
    framing = Math.min(1, framing + weight);
    zoom += weight * c[5];
    lookPoint.y += weight * c[6];
    lookPoint.z -= weight * c[7];
  }
  camera.position.copy(lookPoint).addScaledVector(cameraOffset, 1 + zoom);
  camera.position.addScaledVector(cameraLookOffset, -1 - zoom);
  camera.lookAt(lookPoint);

  // 陰影中心對齊陰影貼圖的像素，避免移動時閃爍。
  const target = sunLight.target.position;
  target.set(followTarget.x, 0, followTarget.z - 6);
  const u = target.dot(shadowRight);
  const v = target.dot(shadowUp);
  target.addScaledVector(shadowRight, Math.round(u / shadowStep) * shadowStep - u);
  target.addScaledVector(shadowUp, Math.round(v / shadowStep) * shadowStep - v);
  sunLight.position.copy(lightOffset).add(target);
  world.update(dt, player.object.position, camera);
  camera.updateMatrixWorld();
  npcs.update(timestamp);
  const settings = postfx.settings;
  const band = settings.band;
  const range = settings.focusRange;
  settings.band += (1.55 - band) * framing;
  settings.focusRange += 10 * framing;
  postfx.render(dt);
  settings.band = band;
  settings.focusRange = range;
}
requestAnimationFrame(animate);
