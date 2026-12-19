import * as T from 'three';
import { TILE, tileToWorld } from './town.js';

const lines = {
  character: '先穩住呼吸，再引靈氣走遍周身。',
  market: '今日新到一批靈草，客官瞧瞧？',
  techniques: '借閱心法前，請先登記玉簡編號。',
  world: '飛鶴快出發啦，有信要捎嗎？',
  realm: '霧散時跟著我的燈走，便是秘境入口。',
  auction: '下一件珍品，乃千年寒玉！',
  pets: '小靈狐怕生，先讓牠聞聞你的手。',
  sect: '入我宗門，當以守護同門為念。',
  boss: '塔中魔氣未散，莫近封印。',
  cave: '洞府已打掃妥當，聚靈陣也修好了。'
};
const columns = Object.keys(lines);

// 彩色與深度通道共用同一組欄、列座標。
function atlas(shader) {
  shader.vertexShader = 'attribute vec2 npcCell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
    #include <uv_vertex>
    vMapUv = (vMapUv + npcCell) / vec2(10.,2.);
  `);
}

function makeSprites(scene, world, actors, cells, texture) {
  texture.colorSpace = T.SRGBColorSpace;
  texture.magFilter = T.NearestFilter;
  texture.minFilter = T.NearestFilter;
  texture.generateMipmaps = false;
  const plane = new T.PlaneGeometry(2, 3);
  plane.setAttribute('npcCell', cells);
  for (let i = 0; i < 4; i++) plane.attributes.normal.setXYZ(i, 0, 1, 0);
  const options = { map: texture, alphaTest: .5, side: T.DoubleSide };
  const material = new T.MeshStandardMaterial(options);
  material.color.setScalar(world.characterBrightness);
  material.onBeforeCompile = atlas;
  const sprites = new T.InstancedMesh(plane, material, actors.length);
  sprites.castShadow = true;
  sprites.customDepthMaterial = new T.MeshDepthMaterial({ ...options, depthPacking: T.RGBADepthPacking });
  sprites.customDepthMaterial.onBeforeCompile = atlas;

  const disc = new T.CircleGeometry(.38, 24).scale(1, .55, 1).rotateX(-Math.PI / 2);
  const shade = new T.MeshBasicMaterial({
    color: 0x182014, transparent: true, opacity: .16, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1
  });
  const shadows = new T.InstancedMesh(disc, shade, actors.length);
  const matrix = new T.Matrix4();
  actors.forEach(({ x, z }, i) => {
    sprites.setMatrixAt(i, matrix.makeTranslation(x, 1.5, z));
    shadows.setMatrixAt(i, matrix.makeTranslation(x, world.shadowHeight, z));
  });
  const glow = new T.MeshBasicMaterial({ color: 0xffbb38, transparent: true, depthWrite: false });
  glow.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float radius = length(vUv - .5);
      diffuseColor.a = .86 * exp(-pow(abs(radius - .34) * 18., 2.)) + .2 * (1. - smoothstep(.22,.5,radius));
      #include <opaque_fragment>
    `);
  };
  glow.defines = { USE_UV: '' };
  const ring = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glow);
  ring.visible = false;
  ring.renderOrder = 2;
  shadows.renderOrder = 1;
  scene.add(sprites, shadows, ring);
  return ring;
}

// 將視線移至建築的局部座標，先排除包圍盒外的建築。
function makeOcclusionTest(buildings, camera) {
  const ray = new T.Ray();
  const a = new T.Vector3();
  const b = new T.Vector3();
  const c = new T.Vector3();
  const hit = new T.Vector3();
  return function blocked(x, y, z) {
    ray.direction.set(x, y, z).sub(camera.position);
    const limit = ray.direction.lengthSq();
    ray.direction.normalize();
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building.opacity < .98) continue;
      ray.origin.copy(camera.position).sub(building.group.position);
      const geometry = building.geometry;
      if (!ray.intersectBox(geometry.boundingBox, hit) || hit.distanceToSquared(ray.origin) >= limit) continue;
      const vertices = geometry.attributes.position;
      for (let j = 0; j < vertices.count; j += 3) {
        a.fromBufferAttribute(vertices, j);
        b.fromBufferAttribute(vertices, j + 1);
        c.fromBufferAttribute(vertices, j + 2);
        if (ray.intersectTriangle(a, b, c, true, hit) && hit.distanceToSquared(ray.origin) < limit) return true;
      }
    }
    return false;
  };
}

export function createNpcModel(scene, world) {
  const list = world.npcs.filter(n => columns.includes(n.id)).map(({ id, name, x, y }) => ({ id, name, x, y, frame: 0 }));
  const cells = new T.InstancedBufferAttribute(new Float32Array(list.length * 2), 2);
  const actors = list.map((data, i) => {
    const column = columns.indexOf(data.id);
    cells.setXY(i, column, 1);
    return { ...tileToWorld(data.x, data.y), data, column, label: null, height: (data.id === 'world' ? 54 : 67) / 24,
      visible: false, left: -1, top: -1, distance: Infinity };
  });
  const ready = new T.TextureLoader().loadAsync(new URL('./art/npcs.png', import.meta.url).href).then(texture => {
    const buffer = new OffscreenCanvas(480, 144);
    const ctx = buffer.getContext('2d');
    ctx.drawImage(texture.image, 0, 0);
    const pixels = ctx.getImageData(0, 0, 480, 144).data;
    const ring = makeSprites(scene, world, actors, cells, texture);
    return { pixels, ring };
  });
  function animate(time, reduced, ring, id) {
    let next = null;
    for (let i = 0; i < actors.length; i++) {
      const actor = actors[i];
      const frame = reduced ? 0 : Math.floor((time + actor.column * 137) / 500) % 2;
      if (frame !== actor.data.frame) {
        actor.data.frame = frame;
        cells.setY(i, 1 - frame);
        cells.needsUpdate = true;
      }
      if (actor.data.id === id) next = actor;
    }
    ring.visible = !!next;
    if (next) ring.position.set(next.x, world.shadowHeight + .005, next.z);
  }
  return { list, actors, ready, animate };
}

export function createNpcs(scene, world, player, camera, canvas) {
  const labels = document.getElementById('npc-labels');
  const open = document.getElementById('npc-open');
  const dialog = document.getElementById('npc-dialog');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const blocked = makeOcclusionTest(world.buildings, camera);
  const model = createNpcModel(scene, world);
  const { list, actors } = model;
  for (const actor of actors) {
    actor.label = document.createElement('span');
    actor.label.textContent = actor.data.name;
    labels.appendChild(actor.label);
  }
  let near = null;
  let talk = null;
  let width = 0;
  let height = 0;
  let ring;
  let pixels;
  function failed(error) {
    console.warn('城中人物圖集載入失敗', error);
  }
  model.ready.then(result => {
    pixels = result.pixels;
    ring = result.ring;
  }).catch(failed);

  function prompt() {
    open.hidden = !near || !!talk;
    if (near) open.textContent = '與「' + near.data.name + '」交談（E）';
  }
  function speak(actor) {
    if (!actor || talk || actor.distance >= 1.8) return;
    talk = actor;
    document.getElementById('npc-name').textContent = actor.data.name;
    document.getElementById('npc-line').textContent = lines[actor.data.id];
    dialog.hidden = false;
    prompt();
  }
  function interact() {
    speak(near);
  }
  function close() {
    talk = null;
    dialog.hidden = true;
    prompt();
  }
  open.addEventListener('click', interact);
  document.getElementById('npc-close').addEventListener('click', close);
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'KeyE') interact();
    if (event.key === 'Escape' && talk) close();
  });
  const pointer = new T.Vector2();
  const caster = new T.Raycaster();
  canvas.addEventListener('click', event => {
    if (!near || talk) return;
    pointer.set(event.clientX * 2 / width - 1, 1 - event.clientY * 2 / height);
    caster.setFromCamera(pointer, camera);
    const ray = caster.ray;
    for (const actor of actors) {
      if (actor.distance >= 1.8) continue;
      const t = (actor.z - ray.origin.z) / ray.direction.z;
      const x = Math.floor((ray.origin.x + t * ray.direction.x - actor.x + 1) * 24);
      const y = Math.floor((3 - ray.origin.y - t * ray.direction.y) * 24);
      if (x < 0 || x >= 48 || y < 0 || y >= 72) continue;
      const index = (actor.data.frame * 72 + y) * 480 + actor.column * 48 + x;
      if (pixels[index * 4 + 3] >= 128 && !blocked(actor.x + x / 24 - 1, 3 - y / 24, actor.z)) speak(actor);
    }
  });

  const point = new T.Vector3();
  function update(time) {
    if (!ring) return;
    let next = null;
    for (let i = 0; i < actors.length; i++) {
      const actor = actors[i];
      const x = actor.x;
      const z = actor.z;
      actor.distance = Math.hypot(player.x - x, player.z - z) / TILE;
      if (actor.distance < 1.8 && (!next || actor.distance < next.distance)) next = actor;
      point.set(x, actor.height, z).project(camera);
      const visible = actor.distance <= 16 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1
        && !(blocked(x, actor.height - .2, z) && blocked(x, actor.height * .5, z) && blocked(x, .15, z));
      if (visible !== actor.visible) {
        actor.visible = visible;
        actor.label.style.opacity = visible ? '1' : '0';
      }
      if (!visible) continue;
      const left = Math.round(T.MathUtils.clamp((1 + point.x) * width / 2, 48, width - 48));
      const top = Math.round(T.MathUtils.clamp((1 - point.y) * height / 2 - 27, 2, height - 24));
      if (actor.left === left && actor.top === top) continue;
      actor.left = left;
      actor.top = top;
      actor.label.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0) translateX(-50%)';
    }
    if (near !== next) {
      near?.label.classList.remove('near');
      near = next;
      near?.label.classList.add('near');

      prompt();
    }
    model.animate(time, reduced.matches, ring, near?.data.id);
    if (talk && talk.distance > 3.5) close();
  }
  function resize(w, h) {
    width = w;
    height = h;
  }
  return {
    list, interact, update, resize,
    get near() { return near?.data.id ?? null; },
    get talk() { return talk?.data.id ?? null; }
  };
}
