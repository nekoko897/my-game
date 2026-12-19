import { createStage } from './town-stage.js';
import { createTown, tileToWorld, worldToTile, TILE } from './town.js';
import { createNpcs } from './town-npcs.js';
import { createPlayer } from './player.js';


const canvas = document.createElement('canvas');
const stage = createStage(canvas, true);
const { renderer, scene, camera, postfx } = stage;
document.body.appendChild(canvas);
const world = await createTown(scene);
const player = createPlayer(scene, world, world.speed * TILE);
const spawn = tileToWorld(37.5, 31.5);
player.object.position.set(spawn.x, 0, spawn.z);
const characterName = document.getElementById('character-name');
player.object.addEventListener('characterchange', () => {
  characterName.textContent = player.character.name;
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
stage.followTarget.copy(player.object.position);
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
  stage.size(width, height, Math.min(window.devicePixelRatio || 1, 2));
  npcs.resize(width, height);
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
  stage.follow(dt, world, player.object.position);
  npcs.update(timestamp);
  stage.render(dt);
}
requestAnimationFrame(animate);
