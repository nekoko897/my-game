import * as THREE from 'three';

// 降低角色材質亮度，避免淺色衣服在陽光與柔光下泛白。
const CHARACTER_BRIGHTNESS = 0.8;

const characters = [
  { id: 'm', name: '雲逸', url: new URL('./art/hero-m.png', import.meta.url).href },
  { id: 'f', name: '師妹', url: new URL('./art/hero-f.png', import.meta.url).href }
];

function createPlayer(scene, world, speed = 4.5) {
  const object = new THREE.Group();
  const x0 = 0;
  const z0 = 0;
  object.position.set(x0, world.getHeight(x0, z0), z0);
  scene.add(object);

  const width = 48 / 24;
  const height = 72 / 24;
  const geometry = new THREE.PlaneGeometry(width, height);
  const normals = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < geometry.attributes.position.count; i += 1) {
    normals[i * 3 + 1] = 1;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const loader = new THREE.TextureLoader();
  let mesh = null;
  let texture = null;
  let row = 0;
  let column = 4;
  let moving = false;
  let frameTime = 0;
  let facing = 0;
  const textures = new Map();
  const failed = new Set();
  let current = characters[0];
  let requested = current;

  function setCharacter(id) {
    const next = characters.find(character => character.id === id);
    if (!next || failed.has(id)) return;
    requested = next;
    const loaded = textures.get(id);
    if (!loaded) return;
    texture = loaded;
    texture.offset.set(column / 6, 1 - (row + 1) / 4);
    if (!mesh) {
      const material = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, transparent: false, roughness: 1, side: THREE.DoubleSide });
      material.color.setScalar(world.characterBrightness ?? CHARACTER_BRIGHTNESS);
      mesh = new THREE.Mesh(geometry, material);
      // 每格的最底列就是腳底。
      mesh.position.y = height / 2;
      mesh.castShadow = true;
      object.add(mesh);
    }
    // 投影深度材質會沿用這張貼圖和透明度門檻。
    mesh.material.map = texture;
    current = next;
    object.dispatchEvent({ type: 'characterchange' });
  }

  function toggleCharacter() {
    setCharacter(requested.id === 'm' ? 'f' : 'm');
  }

  for (const character of characters) {
    loader.load(character.url, (loaded) => {
      loaded.magFilter = THREE.NearestFilter;
      loaded.minFilter = THREE.NearestFilter;
      loaded.generateMipmaps = false;
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.repeat.set(1 / 6, 1 / 4);
      textures.set(character.id, loaded);
      if (requested === character) setCharacter(character.id);
    }, undefined, (error) => {
      console.error(character.name + '的角色圖片載入失敗：', error);
      failed.add(character.id);
      if (failed.size === characters.length) {
        window.dispatchEvent(new Event('characterloadfailed'));
        return;
      }
      if (requested === character) toggleCharacter();
    });
  }

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 24), new THREE.MeshBasicMaterial({ color: 0x182014, transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = world.shadowHeight ?? 0.025;
  shadow.scale.y = 0.55;
  object.add(shadow);

  function update(dt, keys) {
    if (failed.size === characters.length) return;
    let dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    let dz = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
    let isMoving = dx !== 0 || dz !== 0;
    if (isMoving) {
      const length = Math.hypot(dx, dz);
      dx /= length;
      dz /= length;
      let nx = object.position.x + dx * speed * dt;
      let nz = object.position.z + dz * speed * dt;
      if (world.canWalk) {
        const p = object.position;
        if (!world.canWalk(nx, p.z)) nx = p.x;
        if (!world.canWalk(nx, nz)) nz = p.z;
        isMoving = nx !== p.x || nz !== p.z;
        p.set(nx, world.getHeight(nx, nz), nz);
      } else {
        const { minX, maxX, minZ, maxZ } = world.bounds;
        for (let pass = 0; pass < 4; pass += 1) {
          let corrected = false;
          for (const collider of world.colliders) {
            const minDistance = collider.r + 0.35;
            const ox = nx - collider.x;
            const oz = nz - collider.z;
            const distance = Math.hypot(ox, oz);
            if (distance >= minDistance) continue;
            // 稍微推出圓周，避免浮點誤差讓滑動被判為穿透。
            const radius = minDistance + 1e-9;
            nx = collider.x + (distance ? ox / distance : 1) * radius;
            nz = collider.z + (distance ? oz / distance : 0) * radius;
            corrected = true;
          }
          const x = THREE.MathUtils.clamp(nx, minX, maxX);
          const z = THREE.MathUtils.clamp(nz, minZ, maxZ);
          if (!corrected && x === nx && z === nz) break;
          nx = x;
          nz = z;
        }
        const blocked = world.colliders.some(c => Math.hypot(nx - c.x, nz - c.z) < c.r + 0.35);
        if (!blocked) {
          object.position.set(nx, world.getHeight(nx, nz), nz);
        }
      }
      const horizontal = dx === 0 ? null : (dx < 0 ? 1 : 2);
      const vertical = dz === 0 ? null : (dz > 0 ? 0 : 3);
      if (facing !== horizontal && facing !== vertical) {
        facing = vertical ?? horizontal;
      }
    }
    if (moving !== isMoving) {
      column = isMoving ? 0 : 4;
      frameTime = 0;
      moving = isMoving;
    }
    frameTime += dt;
    const rate = moving ? 8 * speed / 4.5 : 2;
    const count = moving ? 4 : 2;
    if (frameTime >= 1 / rate) {
      column = (column + Math.floor(frameTime * rate)) % count + (moving ? 0 : 4);
      frameTime %= 1 / rate;
    }
    row = facing;
    if (texture) {
      texture.offset.set(column / 6, 1 - (row + 1) / 4);
    }
  }
  return {
    object,
    update,
    setCharacter,
    toggleCharacter,
    get character() {
      return { id: current.id, name: current.name };
    }
  };
}

export { createPlayer };
