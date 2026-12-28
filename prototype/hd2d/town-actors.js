import * as T from 'three';
import { TILE } from './town.js';

function atlas(shader) {
  shader.vertexShader = 'attribute vec2 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
    #include <uv_vertex>
    vMapUv = (vMapUv + cell) / 8.;
  `);
}

const rows = { d: 0, l: 1, r: 2, u: 3 };

function atlas25(shader) {
  shader.vertexShader = 'attribute vec2 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
    #include <uv_vertex>
    // 線性取樣限制在格內像素中心。
    vec2 pixels = vec2(144., 216.);
    vMapUv = (cell + clamp(vMapUv, .5 / pixels, 1. - .5 / pixels)) / vec2(18., 4.);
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
  let bodies, bodyAlpha;

  // 每格縮至顯示尺寸，只保留透明度，整張約 243 KiB。
  function readBodyAlpha(image) {
    try {
      const canvas = new OffscreenCanvas(18 * 48, 4 * 72);
      const mask = canvas.getContext('2d');
      mask.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = mask.getImageData(0, 0, canvas.width, canvas.height).data;
      const alpha = new Uint8Array(canvas.width * canvas.height);
      for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
      return alpha;
    } catch {
      return null;
    }
  }

  function hitBody(slot, dx, y) {
    if (Math.abs(dx) > 1 || y < 0 || y > 3) return false;
    if (!bodyAlpha) return Math.abs(dx) <= .6;
    const px = slot.col * 48 + Math.min(47, Math.floor((dx + 1) * 24));
    const py = slot.row * 72 + Math.min(71, Math.floor((3 - y) * 24));
    return bodyAlpha[py * 18 * 48 + px] >= 128;
  }

  // 全員共用同一張雲逸圖集。停用時保留，離開主城由場景統一釋放。
  function prepareBodies(image) {
    if (bodies?.material.map.image === image) return;
    bodyAlpha = readBodyAlpha(image);
    const map = new T.Texture(image);
    map.colorSpace = T.SRGBColorSpace;
    map.minFilter = map.magFilter = T.LinearFilter;
    map.generateMipmaps = false;
    map.premultiplyAlpha = true;
    map.needsUpdate = true;
    if (bodies) {
      bodies.material.map.dispose();
      bodies.material.map = bodies.customDepthMaterial.map = map;
      return;
    }
    const geometry = new T.PlaneGeometry(2, 3);
    for (let i = 0; i < 4; i++) geometry.attributes.normal.setXYZ(i, 0, 1, 0);
    geometry.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(128), 2));
    const opts = { ...options, map };
    bodies = new T.InstancedMesh(geometry, new T.MeshStandardMaterial(opts), 64);
    bodies.material.color.copy(material.color);
    bodies.customDepthMaterial = new T.MeshDepthMaterial({ ...opts, depthPacking: T.RGBADepthPacking });
    bodies.material.onBeforeCompile = bodies.customDepthMaterial.onBeforeCompile = atlas25;
    bodies.castShadow = true;
    bodies.frustumCulled = false;
    scene.add(bodies);
  }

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
        slot.image = null;
        slot.ready = false;
      }
    }
    elapsed += dt;
    const refresh = elapsed >= 1 / 15;
    if (refresh) elapsed = 0;
    let n = 0, bodyCount = 0, dirty = false;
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
      const hd = actor.hd25;
      const image = hd?.image ?? null;
      const changed = image !== (slot.image ?? null);
      if (refresh || changed) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(slot.left, slot.top, w, h);
        ctx.clip();
        ctx.clearRect(slot.left, slot.top, w, h);
        drawActor(ctx, actor, slot.left + w / 2, slot.top + foot, time);
        ctx.restore();
        slot.ready = true;
        slot.image = image;
        dirty = true;
      }
      if (!slot.ready) continue;
      slot.used = true;
      let swordZ = z;
      if (hd) {
        prepareBodies(image);
        // 主城時間為毫秒，保留遠端玩家兩次位置廣播間的走路動作。
        if (changed) {
          slot.lastMove = -Infinity;
          slot.idleStart = time;
        } else if (dt > 0 && dt <= .25 &&
          Math.hypot(x - slot.x, z - slot.z) > (actor === me ? 0 : .6 * dt)) {
          if (time - slot.lastMove >= 180) slot.walkStart = time;
          slot.lastMove = time;
          slot.idleStart = time + 180;
        }
        const col = time - slot.lastMove < 180
          ? Math.floor((time - slot.walkStart) / hd.walkMs) % hd.walk
          : hd.walk + Math.floor((time - slot.idleStart) / hd.idleMs) % hd.idle;
        slot.col = col;
        slot.row = rows[actor.f] ?? 0;
        bodies.geometry.attributes.cell.setXY(bodyCount, col, 3 - slot.row);
        slot.bottom = -3 * hd.foot / hd.ch;
        bodies.setMatrixAt(bodyCount++, matrix.makeTranslation(x, slot.bottom + 1.5, z));
        swordZ += actor.f === 'l' || actor.f === 'r' ? -.01 : .01;
      }
      slot.x = x;
      slot.z = z;
      cells.setXY(n, j % 8, 7 - Math.floor(j / 8));
      sprites.setMatrixAt(n, matrix.makeTranslation(x, 0, swordZ));
      shadows.setMatrixAt(n, matrix.makeTranslation(x, world.shadowHeight, z));
      n++;
    }
    if (dirty) texture.needsUpdate = true;
    if (bodies) {
      bodies.visible = bodyCount > 0;
      bodies.count = bodyCount;
      if (bodyCount) {
        bodies.instanceMatrix.needsUpdate = true;
        bodies.geometry.attributes.cell.needsUpdate = true;
      }
    }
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
      const bodyHit = slot.image && hitBody(slot, point.x - slot.x, point.y - slot.bottom);
      if (!bodyHit && ctx.getImageData(slot.left + x, slot.top + y, 1, 1).data[3] < 128) continue;
      limit = t;
      out.player = slot.id;
      out.npc = null;
    }
  }
  return { update, pick };
}
