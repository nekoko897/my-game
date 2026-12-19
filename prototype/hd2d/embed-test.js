const mod = await import(new URL('./town-embed.js', import.meta.url));
const canvas = document.querySelector('canvas');
const heroes = await Promise.all(['m', 'f'].map(async id => {
  const image = new Image();
  image.src = new URL('./art/hero-' + id + '.png', import.meta.url).href;
  await image.decode();
  return image;
}));

function drawActor(ctx, actor, cx, footY, time) {
  const frame = actor.moving ? Math.floor(time / 125) % 4 : 4 + Math.floor(time / 500) % 2;
  ctx.drawImage(heroes[actor.sex ?? 0], frame * 48, (actor.row ?? 0) * 72, 48, 72, cx - 24, footY - 72, 48, 72);
}

const actorSize = { w: 48, h: 72, foot: 72, unitsPerPixel: 1 / 24 };
const view = await mod.createTownView({ canvas, actorSize, drawActor, quality: 'high' });
const me = { id: 'me', x: 37.5, y: 31.5, row: 0, moving: false };
const players = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1, sex: i % 2, moving: true, row: 0, x: 0, y: 0, phase: i * Math.PI / 10
}));
const state = { me, players, nearNpc: null, marker: null, goalPortal: null, time: 0 };
window.__embed = { view, state, mod, setInset: view.setInset };

function resize() {
  view.setSize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
}
resize();
window.addEventListener('resize', resize);
const keys = new Set();
window.addEventListener('keydown', event => {
  if (!event.code.startsWith('Arrow')) return;
  event.preventDefault();
  keys.add(event.code);
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

function facing(x, y) {
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 1 : 2;
  return y > 0 ? 0 : 3;
}

function animate(time) {
  const dt = Math.min(.05, (time - state.time) / 1000);
  state.time = time;
  const dx = keys.has('ArrowRight') - keys.has('ArrowLeft');
  const dy = keys.has('ArrowDown') - keys.has('ArrowUp');
  me.moving = !!(dx || dy);
  if (me.moving) {
    const step = dt * 4 / Math.hypot(dx, dy);
    me.x += dx * step;
    me.y += dy * step;
    me.row = facing(dx, dy);
  }
  for (let i = 0; i < state.players.length; i++) {
    const actor = state.players[i];
    if (actor.phase === undefined) continue;
    const angle = actor.phase + time * .00055;
    const radius = 3 + actor.sex * 2;
    actor.x = 37.5 + Math.cos(angle) * radius;
    actor.y = 28 + Math.sin(angle) * radius;
    actor.row = facing(-Math.sin(angle), Math.cos(angle));
  }
  view.update(dt, state);
  if (!view.lost) requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
