import * as T from 'three';
import { createTown, TILE, worldToTile } from './town.js';
import { createStage } from './town-stage.js';
import { createNpcModel } from './town-npcs.js';
import { createActors } from './town-actors.js';

export async function createTownView({ canvas, actorSize, drawActor, quality = 'high' }) {
  if (!canvas.getContext('webgl2', { antialias: true })) throw new Error('無法使用 WebGL2');
  const stage = createStage(canvas);
  const { scene, camera, renderer, postfx } = stage;
  const stats = { fps: 0, calls: 0, triangles: 0 };
  const view = { setSize, setInset, setZoom: stage.setZoom, update, project, occluded, pick, stats, setQuality, dispose, lost: false };
  const focus = new T.Object3D();
  const point = new T.Vector3();
  const caster = new T.Raycaster();
  const pointer = new T.Vector2();
  const ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const marker = new T.Mesh(new T.RingGeometry(.45, .53, 48).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xffdf76, transparent: true, depthWrite: false }));
  scene.add(marker);
  postfx.setFocus(focus);
  renderer.info.autoReset = false;
  let width = 1;
  let height = 1;
  let ratio = 1;
  let low = false;
  let disposed = false;
  let lastX = Infinity;
  let lastY = Infinity;
  let inset = 0;
  let startInset = 0;
  let targetInset;
  let elapsed = 0;
  let world, actors, model, npc;
  canvas.addEventListener('webglcontextlost', onLost);
  try {
    world = await createTown(scene);
    model = createNpcModel(scene, world);
    npc = await model.ready;
    actors = createActors(scene, world, actorSize, drawActor);
    setQuality(quality);
    window.addEventListener('settingschange', onSettingsChange);
    return view;
  } catch (error) {
    dispose();
    throw error;
  }

  function onLost() {
    view.lost = true;
  }

  function setSize(w, h, dpr = 1) {
    width = w;
    height = h;
    ratio = dpr;
    if (disposed || view.lost || w <= 0 || h <= 0) return;
    stage.size(w, h, Math.min(low ? 1 : 2, dpr));
  }

  function setInset(bottomPx) {
    const next = Number.isFinite(bottomPx) ? Math.max(0, bottomPx) : 0;
    if (next === targetInset) return;
    if (targetInset === undefined) inset = next;
    startInset = inset;
    targetInset = next;
    elapsed = 0;
  }

  function setQuality(mode) {
    // 正式設定優先，避免舊版自動畫質覆蓋玩家的選擇。
    applyQuality(window.gameSettings ? window.gameSettings.get('gfx.quality') : mode);
  }

  function onSettingsChange({ detail }) {
    if (detail?.key === 'gfx.quality') applyQuality(detail.value);
  }

  function applyQuality(mode) {
    if (disposed || view.lost) return;
    low = mode === 'low';
    stage.quality(low, mode === 'medium');
    setSize(width, height, ratio);
  }

  function update(dt, state) {
    if (disposed || view.lost || width <= 0 || height <= 0) return;
    const { me, nearNpc, goalPortal, time } = state;
    const snap = (me.x - lastX) ** 2 + (me.y - lastY) ** 2 > 16;
    lastX = me.x;
    lastY = me.y;
    focus.position.set((me.x - 37.5) * TILE, 0, (me.y - 28) * TILE);
    if (targetInset !== undefined) {
      elapsed = snap ? .3 : Math.min(.3, elapsed + dt);
      const t = T.MathUtils.smoothstep(elapsed, 0, .3);
      inset = T.MathUtils.lerp(startInset, targetInset, t);
    }
    stage.follow(dt, world, focus.position, snap, goalPortal, inset, actorSize.foot * actorSize.unitsPerPixel);
    model.animate(time, false, npc.ring, nearNpc);
    actors.update(dt, state, camera);
    const target = state.marker;
    marker.visible = !!target;
    if (target) {
      marker.position.set((target.x - 37.5) * TILE, .11, (target.y - 28) * TILE);
      marker.material.opacity = 1 - target.a;
    }
    renderer.info.reset();
    try {
      stage.render(dt);
    } catch (error) {
      if (!renderer.getContext().isContextLost()) throw error;
      onLost();
      return;
    }
    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    if (dt > 0) stats.fps += (1 / dt - stats.fps) * (stats.fps ? .1 : 1);
  }

  function project(x, y, elevation, out) {
    point.set((x - 37.5) * TILE, elevation, (y - 28) * TILE).project(camera);
    out.x = (point.x + 1) * width / 2;
    out.y = (1 - point.y) * height / 2;
    out.visible = Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1;
    return out;
  }

  // 沿用城鎮人物的局部座標判斷，重用拾取射線與建築包圍盒。
  function occluded(x, y, elevation) {
    if (disposed || view.lost) return false;
    const ray = caster.ray;
    ray.direction.set((x - 37.5) * TILE, elevation, (y - 28) * TILE).sub(camera.position);
    const limit = ray.direction.lengthSq();
    ray.direction.normalize();
    for (let i = 0; i < world.buildings.length; i++) {
      const building = world.buildings[i];
      if (building.opacity <= .5) continue;
      ray.origin.copy(camera.position).sub(building.group.position);
      if (!ray.intersectBox(building.geometry.boundingBox, point)) continue;
      if (point.distanceToSquared(ray.origin) < limit) return true;
    }
    return false;
  }

  function pick(px, py, out) {
    if (disposed || view.lost || width <= 0 || height <= 0) return null;
    pointer.set(px * 2 / width - 1, 1 - py * 2 / height);
    caster.setFromCamera(pointer, camera);
    const ray = caster.ray;
    if (!ray.intersectPlane(ground, point)) return null;
    worldToTile(point.x, point.z, out);
    out.npc = null;
    out.player = null;
    let limit = Infinity;
    for (let i = 0; i < model.actors.length; i++) {
      const actor = model.actors[i];
      const t = (actor.z - ray.origin.z) / ray.direction.z;
      if (t < 0 || t >= limit) continue;
      ray.at(t, point);
      const x = Math.floor((point.x - actor.x + 1) * 24);
      const y = Math.floor((3 - point.y) * 24);
      if (x < 0 || x >= 48 || y < 0 || y >= 72) continue;
      const index = (actor.data.frame * 72 + y) * 480 + actor.column * 48 + x;
      if (npc.pixels[index * 4 + 3] < 128) continue;
      limit = t;
      out.npc = actor.data.id;
    }
    actors.pick(ray, limit, out);
    return out;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('settingschange', onSettingsChange);
    canvas.removeEventListener('webglcontextlost', onLost);
    const resources = new Set();
    function collect(material) {
      if (!material || resources.has(material)) return;
      resources.add(material);
      if (material.uniforms) {
        for (const uniform of Object.values(material.uniforms)) {
          if (uniform.value?.isTexture) resources.add(uniform.value);
        }
      }
      for (const value of Object.values(material)) {
        if (value?.isTexture) resources.add(value);
      }
    }
    scene.traverse(object => {
      if (object.isInstancedMesh) resources.add(object);
      if (object.geometry) resources.add(object.geometry);
      if (Array.isArray(object.material)) object.material.forEach(collect);
      else collect(object.material);
      collect(object.customDepthMaterial);
      object.shadow?.dispose();
    });
    for (const resource of resources) resource.dispose();
    scene.clear();
    postfx.dispose();
    renderer.dispose();
    world = actors = model = npc = null;
  }
}
