import * as THREE from 'three';

function createPlayer(scene, world) {
  const object = new THREE.Group();
  const x0 = 0;
  const z0 = 0;
  object.position.set(x0, world.getHeight(x0, z0), z0);
  scene.add(object);

  const geometry = new THREE.PlaneGeometry(2, 3);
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
  let footOffset = 0;
  loader.load('/img/characters/jianxiu.png', (loaded) => {
    texture = loaded;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.repeat.set(1 / 6, 1 / 4);
    texture.offset.set(column / 6, 1 - (row + 1) / 4);
    texture.needsUpdate = true;
    const image = loaded.image;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 48;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, 32, 48, 0, 0, 32, 48);
    const pixels = context.getImageData(0, 0, 32, 48).data;
    for (let y = 47; y >= 0; y -= 1) {
      let found = false;
      for (let x = 0; x < 32; x += 1) {
        if (pixels[(y * 32 + x) * 4 + 3] > 0) {
          found = true;
          break;
        }
      }
      if (found) {
        footOffset = (47 - y) / 16;
        break;
      }
    }
    const material = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, transparent: false, roughness: 1, side: THREE.DoubleSide });
    mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 1.5 - footOffset;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    object.add(mesh);
  }, undefined, (error) => console.error('角色圖片載入失敗：', error));

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 24), new THREE.MeshBasicMaterial({ color: 0x182014, transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  shadow.scale.y = 0.55;
  object.add(shadow);

  function update(dt, keys) {
    let dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    let dz = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
    const isMoving = dx !== 0 || dz !== 0;
    if (isMoving) {
      const length = Math.hypot(dx, dz);
      dx /= length;
      dz /= length;
      let nx = object.position.x + dx * 4.5 * dt;
      let nz = object.position.z + dz * 4.5 * dt;
      for (const collider of world.colliders) {
        const minDistance = collider.r + 0.35;
        const ox = nx - collider.x;
        const oz = nz - collider.z;
        const distance = Math.hypot(ox, oz);
        if (distance < minDistance) {
          const safeDistance = distance || 0.000001;
          nx = collider.x + ox / safeDistance * minDistance;
          nz = collider.z + oz / safeDistance * minDistance;
        }
      }
      nx = THREE.MathUtils.clamp(nx, world.bounds.minX, world.bounds.maxX);
      nz = THREE.MathUtils.clamp(nz, world.bounds.minZ, world.bounds.maxZ);
      object.position.set(nx, world.getHeight(nx, nz), nz);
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
    const rate = moving ? 8 : 2;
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
  return { object, update };
}

export { createPlayer };
