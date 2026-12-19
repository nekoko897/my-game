import * as T from 'three';
import { TILE } from './town.js';

function atlas(shader) {
  shader.vertexShader = 'attribute vec2 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
    #include <uv_vertex>
    vMapUv = (vMapUv + cell) / 8.;
  `);
}

export function createActors(scene, world, size, drawActor) {
  const { w, h, foot, unitsPerPixel: unit } = size;
  const sheet = new OffscreenCanvas(w * 8, h * 8);
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const texture = new T.CanvasTexture(sheet);
  texture.colorSpace = T.SRGBColorSpace;
  texture.magFilter = texture.minFilter = T.NearestFilter;
  texture.generateMipmaps = false;
  const plane = new T.PlaneGeometry(w * unit, h * unit);
  plane.translate(0, (foot - h / 2) * unit, 0);
  for (let i = 0; i < 4; i++) plane.attributes.normal.setXYZ(i, 0, 1, 0);
  const cells = new T.InstancedBufferAttribute(new Float32Array(128), 2);
  plane.setAttribute('cell', cells);
  const options = { map: texture, alphaTest: .5, side: T.DoubleSide };
  const material = new T.MeshStandardMaterial(options);
  material.color.setScalar(world.characterBrightness);
  material.onBeforeCompile = atlas;
  const sprites = new T.InstancedMesh(plane, material, 64);
  sprites.castShadow = true;
  sprites.customDepthMaterial = new T.MeshDepthMaterial({ ...options, depthPacking: T.RGBADepthPacking });
  sprites.customDepthMaterial.onBeforeCompile = atlas;
  const shadows = new T.InstancedMesh(
    new T.CircleGeometry(.38, 24).scale(1, .55, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x182014, transparent: true, opacity: .16, depthWrite: false }), 64);
  shadows.renderOrder = 1;
  sprites.frustumCulled = shadows.frustumCulled = false;
  scene.add(sprites, shadows);
  const slots = Array.from({ length: 64 }, (_, i) => ({
    id: null, left: i % 8 * w, top: Math.floor(i / 8) * h, x: 0, z: 0, used: false, ready: false
  }));
  const nearest = new Array(64);
  const distances = new Float64Array(64);
  const matrix = new T.Matrix4();
  const point = new T.Vector3();
  let elapsed = Infinity;

  function update(dt, state, camera) {
    const { me, players, time } = state;
    nearest[0] = me;
    let count = 1;
    // 固定長度插入排序，保留自己的位置，不更動前端清單。
    for (let i = 0; i < players.length; i++) {
      const actor = players[i];
      const d = (actor.x - me.x) ** 2 + (actor.y - me.y) ** 2;
      let j = count;
      while (j > 1 && d < distances[j - 1]) {
        if (j < 64) {
          distances[j] = distances[j - 1];
          nearest[j] = nearest[j - 1];
        }
        j--;
      }
      if (j === 64) continue;
      nearest[j] = actor;
      distances[j] = d;
      if (count < 64) count++;
    }
    nearest.fill(null, count);
    for (let i = 0; i < 64; i++) {
      const slot = slots[i];
      slot.used = false;
      if (slot.id === null) continue;
      let j = 0;
      while (j < count && nearest[j].id !== slot.id) j++;
      if (j === count) {
        slot.id = null;
        slot.ready = false;
      }
    }
    elapsed += dt;
    const refresh = elapsed >= 1 / 15;
    if (refresh) elapsed = 0;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const actor = nearest[i];
      const x = (actor.x - 37.5) * TILE;
      const z = (actor.y - 28) * TILE;
      point.set(x, foot * unit / 2, z).project(camera);
      if (Math.abs(point.x) > 1.3 || Math.abs(point.y) > 1.4 || Math.abs(point.z) > 1) continue;
      let j = 0;
      let free = -1;
      while (j < 64 && slots[j].id !== actor.id) {
        if (slots[j].id === null) free = j;
        j++;
      }
      if (j === 64) j = free;
      const slot = slots[j];
      slot.id = actor.id;
      if (refresh) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(slot.left, slot.top, w, h);
        ctx.clip();
        ctx.clearRect(slot.left, slot.top, w, h);
        drawActor(ctx, actor, slot.left + w / 2, slot.top + foot, time);
        ctx.restore();
        slot.ready = true;
      }
      if (!slot.ready) continue;
      slot.used = true;
      slot.x = x;
      slot.z = z;
      cells.setXY(n, j % 8, 7 - Math.floor(j / 8));
      sprites.setMatrixAt(n, matrix.makeTranslation(x, 0, z));
      shadows.setMatrixAt(n, matrix.makeTranslation(x, world.shadowHeight, z));
      n++;
    }
    if (refresh && n) texture.needsUpdate = true;
    sprites.count = shadows.count = n;
    sprites.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
    cells.needsUpdate = true;
  }

  function pick(ray, limit, out) {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot.used) continue;
      const t = (slot.z - ray.origin.z) / ray.direction.z;
      if (t < 0 || t >= limit) continue;
      ray.at(t, point);
      const x = Math.floor((point.x - slot.x) / unit + w / 2);
      const y = Math.floor(foot - point.y / unit);
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      if (ctx.getImageData(slot.left + x, slot.top + y, 1, 1).data[3] < 128) continue;
      limit = t;
      out.player = slot.id;
      out.npc = null;
    }
  }
  return { update, pick };
}
