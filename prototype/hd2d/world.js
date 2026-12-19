import * as THREE from 'three';

const WORLD_SIZE = 128;
const HALF_SIZE = WORLD_SIZE / 2;
const SEGMENTS = 128;
const TEXTURE_SIZE = 2048;
const PIXELS_PER_UNIT = TEXTURE_SIZE / WORLD_SIZE;
const bounds = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const random = makeRandom(728194);

function smoothNoise(x, z, scale, seed) {
  const gx = x / scale;
  const gz = z / scale;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const hash = (a, b) => {
    const value = Math.sin((a + seed * 17.1) * 127.1 + (b - seed * 9.2) * 311.7) * 43758.5453;
    return (value - Math.floor(value)) * 2 - 1;
  };
  const a = THREE.MathUtils.lerp(hash(ix, iz), hash(ix + 1, iz), ux);
  const b = THREE.MathUtils.lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), ux);
  return THREE.MathUtils.lerp(a, b, uz);
}

function roadCenterX(z) {
  return Math.sin((z + 1) * 0.105) * 2.25 + Math.sin(z * 0.22) * 0.55;
}

function roadHalfWidth(z) {
  return 1.03 + Math.sin(z * 0.17) * 0.11;
}

function terrainHeight(x, z) {
  const distance = Math.hypot(x, z);
  const hillBlend = THREE.MathUtils.smoothstep(distance, 19, 53);
  const hill = hillBlend * (1.15 + Math.max(0, smoothNoise(x, z, 14, 4)) * 1.45);
  const gentle = smoothNoise(x, z, 10, 11) * 0.24 + smoothNoise(x, z, 3.5, 23) * 0.07;
  const frontFade = 1 - THREE.MathUtils.smoothstep(z, 8, 18);
  return gentle + hill * frontFade;
}

function textureColor(r, g, b) {
  return [r, g, b];
}

function makeGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  const image = context.createImageData(TEXTURE_SIZE, TEXTURE_SIZE);
  const grass = [
    textureColor(91, 130, 69),
    textureColor(99, 139, 73),
    textureColor(108, 146, 78),
    textureColor(116, 151, 82),
    textureColor(124, 157, 87)
  ];
  const dirt = [
    textureColor(139, 99, 66),
    textureColor(151, 108, 72),
    textureColor(161, 117, 78),
    textureColor(170, 126, 87)
  ];
  for (let py = 0; py < TEXTURE_SIZE; py += 1) {
    const z = py / PIXELS_PER_UNIT - HALF_SIZE;
    for (let px = 0; px < TEXTURE_SIZE; px += 1) {
      const x = px / PIXELS_PER_UNIT - HALF_SIZE;
      const broad = smoothNoise(x, z, 6, 3);
      const fine = smoothNoise(x, z, 1.2, 8);
      const variation = broad * 0.78 + fine * 0.3 + (random() - 0.5) * 0.12;
      const shade = THREE.MathUtils.clamp(Math.floor((variation + 1.15) / 0.46), 0, 4);
      let color = grass[shade];
      const roadDistance = Math.abs(x - roadCenterX(z));
      const edgeNoise = smoothNoise(x * 0.75, z, 2.2, 19) * 0.35;
      const width = roadHalfWidth(z) + edgeNoise;
      if (roadDistance < width) {
        const roadNoise = smoothNoise(x, z, 1.4, 42) * 0.6 + smoothNoise(x, z, 0.34, 51) * 0.2;
        const dirtIndex = THREE.MathUtils.clamp(Math.floor((roadNoise + 0.85) * 2.15), 0, 3);
        color = dirt[dirtIndex];
        if (roadDistance > width - 0.18) {
          color = dirt[0];
        }
        if (roadDistance > width - 0.32 && random() < 0.18) {
          color = grass[1];
        }
      } else if (roadDistance < width + 0.16 && random() < 0.28) {
        color = [67, 105, 55];
      }
      if (random() < 0.0012) {
        color = roadDistance < width ? [184, 149, 111] : grass[Math.min(4, shade + 1)];
      }
      const offset = (py * TEXTURE_SIZE + px) * 4;
      image.data[offset] = color[0];
      image.data[offset + 1] = color[1];
      image.data[offset + 2] = color[2];
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  context.fillStyle = 'rgba(157, 182, 91, 0.72)';
  for (let i = 0; i < 8200; i += 1) {
    const px = Math.floor(random() * TEXTURE_SIZE);
    const py = Math.floor(random() * TEXTURE_SIZE);
    const x = px / PIXELS_PER_UNIT - HALF_SIZE;
    const z = py / PIXELS_PER_UNIT - HALF_SIZE;
    if (Math.abs(x - roadCenterX(z)) < roadHalfWidth(z) + 0.08) {
      continue;
    }
    context.fillStyle = random() < 0.5 ? 'rgba(157, 182, 91, 0.75)' : 'rgba(63, 105, 55, 0.7)';
    context.fillRect(px, py, 1, 2 + Math.floor(random() * 3));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  return texture;
}

function createLeafTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 80;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  const palettes = kind === 0
    ? ['#355b38', '#477642', '#68964c', '#91b65b']
    : ['#294e3e', '#3d7550', '#60965b', '#8daf63'];
  const clumps = [[39, 45, 18], [25, 37, 13], [51, 34, 14], [37, 27, 14], [20, 49, 11], [56, 49, 12], [31, 57, 13], [48, 59, 11], [40, 39, 16], [24, 28, 10]];
  for (let i = 0; kind === 0 && i < clumps.length; i += 1) {
    const [x, y, radius] = clumps[i];
    context.fillStyle = palettes[0];
    context.beginPath();
    context.arc(x + 3, y + 3, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = palettes[3];
    context.beginPath();
    context.arc(x - 3, y - 4, radius * 0.7, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = palettes[2];
    context.beginPath();
    context.arc(x - 1, y - 1, radius * 0.78, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = palettes[1];
    context.beginPath();
    context.arc(x + 2, y + 2, radius * 0.61, 0, Math.PI * 2);
    context.fill();
  }
  if (kind === 1) {
    const widths = [11, 17, 24, 30, 36];
    for (let layer = widths.length - 1; layer >= 0; layer -= 1) {
      const w = widths[layer];
      const y = 3 + 14 * layer;
      for (let row = 0; row < 17; row += 1) {
        const half = Math.round(w * (0.35 + 0.65 * row / 16));
        const left = 40 - half;
        context.fillStyle = palettes[row >= 14 ? 0 : 1];
        context.fillRect(left, y + row, half * 2, 1);
        if (row < 14) {
          context.fillStyle = palettes[2];
          context.fillRect(left, y + row, Math.round(half * 2 / 3), 1);
          if (row < 6 - layer) {
            context.fillStyle = palettes[3];
            context.fillRect(left, y + row, 2, 1);
          }
        }
      }
      for (let x = 40 - w; x + 4 <= 40 + w; x += 5) {
        context.fillRect(x, y + 17, 4, 1);
        context.fillRect(x + 1, y + 18, 2, 1 + (x + layer) % 2);
      }
    }
  }
  return makePixelTexture(canvas);
}

function makePixelTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function setUpNormals(geometry) {
  const normals = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < geometry.attributes.position.count; i += 1) {
    normals[i * 3 + 1] = 1;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}

function createBillboardMaterial(texture, side = THREE.FrontSide) {
  return new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.5,
    transparent: false,
    roughness: 1,
    side
  });
}

function reachesBounds(x, z, radius) {
  const dx = x - THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX);
  const dz = z - THREE.MathUtils.clamp(z, bounds.minZ, bounds.maxZ);
  return Math.hypot(dx, dz) <= radius + 0.35;
}

function addTree(scene, x, z, height, width, type, colliders) {
  const groundY = terrainHeight(x, z);
  const crownHeight = height * 0.75;
  const trunkHeight = height * 0.48;
  const trunkRadius = 0.28 + (height - 4.5) * 0.045;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(trunkRadius * 0.75, trunkRadius, trunkHeight, 7),
    new THREE.MeshStandardMaterial({ color: 0x67432e, roughness: 1, flatShading: true })
  );
  trunk.position.set(x, groundY + trunkHeight / 2, z);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  scene.add(trunk);
  const texture = type === 0 ? broadLeafTexture : pineLeafTexture;
  const material = createBillboardMaterial(texture, THREE.FrontSide);
  const planes = 3;
  for (let i = 0; i < planes; i += 1) {
    const geometry = new THREE.PlaneGeometry(width, crownHeight);
    setUpNormals(geometry);
    const plane = new THREE.Mesh(geometry, material);
    plane.position.set(x, groundY + height * 0.22 + crownHeight / 2, z);
    plane.rotation.y = (Math.PI / planes) * i;
    plane.castShadow = true;
    plane.receiveShadow = false;
    scene.add(plane);
    const reverse = plane.clone();
    reverse.rotation.y += Math.PI;
    scene.add(reverse);
  }
  const r = trunkRadius + 0.18;
  if (reachesBounds(x, z, r)) {
    colliders.push({ x, z, r });
  }
}

const broadLeafTexture = createLeafTexture(0);
const pineLeafTexture = createLeafTexture(1);

function createGrassTexture(flower) {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 16;
  const context = canvas.getContext('2d');
  const textureRandom = makeRandom(flower ? 3209 : 3208);
  const bladeCount = flower ? 7 : 9;
  const colors = ['#315b3d', '#477a48', '#63964e', '#8ab65a'];
  for (let i = 0; i < bladeCount; i += 1) {
    const x = 11 + Math.round((i - (bladeCount - 1) / 2) * 1.7);
    const top = 3 + Math.floor(textureRandom() * 5);
    const bend = i < bladeCount / 2 ? -1 : 1;
    context.fillStyle = colors[i % colors.length];
    context.fillRect(x + bend, top, 1, 12 - top);
    context.fillRect(x, top + 2, 1, 10 - top);
  }
  if (flower) {
    const petals = ['#f5e8b4', '#f4c94c', '#e49bac'];
    const flowers = [{ x: 5, y: 5 }, { x: 12, y: 2 }, { x: 19, y: 6 }];
    for (let i = 0; i < flowers.length; i += 1) {
      const { x, y } = flowers[i];
      context.fillStyle = '#477a48';
      context.fillRect(x, y + 2, 1, 11 - y);
      context.fillStyle = petals[i];
      context.fillRect(x - 1, y, 3, 2);
    }
  }
  return makePixelTexture(canvas);
}

function createGrassInstances(scene, colliders) {
  const count = 600;
  const flowerCount = 100;
  const normalTexture = createGrassTexture(false);
  const flowerTexture = createGrassTexture(true);
  const material = createBillboardMaterial(normalTexture);
  const flowerMaterial = createBillboardMaterial(flowerTexture);
  const geometry = new THREE.PlaneGeometry(0.94, 0.81);
  setUpNormals(geometry);
  const secondGrassPlane = new THREE.PlaneGeometry(0.94, 0.81);
  secondGrassPlane.rotateY(Math.PI / 2);
  setUpNormals(secondGrassPlane);
  const grassGeometry = new THREE.BufferGeometry();
  grassGeometry.copy(geometry);
  const flowerGeometry = grassGeometry.clone();
  const positions = [];
  const uvs = [];
  const normals = [];
  const indices = [];
  for (const source of [geometry, secondGrassPlane]) {
    const offset = positions.length / 3;
    positions.push(...source.attributes.position.array);
    uvs.push(...source.attributes.uv.array);
    normals.push(...source.attributes.normal.array);
    for (let i = 0; i < source.index.array.length; i += 3) {
      const a = source.index.array[i] + offset;
      const b = source.index.array[i + 1] + offset;
      const c = source.index.array[i + 2] + offset;
      indices.push(a, b, c, a, c, b);
    }
  }
  grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  grassGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  grassGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  grassGeometry.setIndex(indices);
  flowerGeometry.copy(grassGeometry);
  const grass = new THREE.InstancedMesh(geometry, material, count);
  const flowers = new THREE.InstancedMesh(flowerGeometry, flowerMaterial, flowerCount);
  grass.castShadow = false;
  flowers.castShadow = false;
  const dummy = new THREE.Object3D();
  let placed = 0;
  let flowerPlaced = 0;
  let attempts = 0;
  while ((placed < count || flowerPlaced < flowerCount) && attempts < 6000) {
    attempts += 1;
    const x = random() * 40 - 20;
    const z = random() * 44 - 20;
    if (Math.abs(x - roadCenterX(z)) < roadHalfWidth(z) + 0.2) {
      continue;
    }
    let blocked = false;
    for (const collider of colliders) {
      if (Math.hypot(x - collider.x, z - collider.z) < collider.r + 0.65) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      continue;
    }
    const isFlower = flowerPlaced < flowerCount && (placed >= count || (placed + flowerPlaced) % 5 === 0);
    const h = 0.35 + random() * 0.35;
    dummy.position.set(x, terrainHeight(x, z) + h / 2, z);
    dummy.rotation.set(0, (random() * 1.2) - 0.6, 0);
    dummy.scale.set(0.75 + random() * 0.7, h / 0.62, 1);
    dummy.updateMatrix();
    if (isFlower) {
      flowers.setMatrixAt(flowerPlaced, dummy.matrix);
      flowerPlaced += 1;
    } else if (placed < count) {
      grass.setMatrixAt(placed, dummy.matrix);
      placed += 1;
    }
  }
  if (placed < count || flowerPlaced < flowerCount) {
    console.warn(`花草放置達嘗試上限，草 ${placed}/${count}，花 ${flowerPlaced}/${flowerCount}。`);
  }
  grass.count = placed;
  flowers.count = flowerPlaced;
  grass.instanceMatrix.needsUpdate = true;
  flowers.instanceMatrix.needsUpdate = true;
  scene.add(grass);
  scene.add(flowers);
}

function createRocks(scene, colliders) {
  const specs = [
    { x: -4.4, z: -4.8, s: 0.72 },
    { x: 4.8, z: -7.2, s: 0.86 },
    { x: -5.7, z: -11, s: 0.66 },
    { x: 8.5, z: 1.8, s: 0.52 },
    { x: -9.2, z: 2.6, s: 0.58 },
    { x: 12.5, z: -16, s: 0.82 },
    { x: -14, z: -18, s: 0.74 },
    { x: 2.9, z: -24, s: 0.6 }
  ];
  const material = new THREE.MeshStandardMaterial({ color: 0x8f887c, roughness: 1, flatShading: true });
  for (const spec of specs) {
    const radius = spec.s * 0.55;
    const geometry = new THREE.IcosahedronGeometry(radius, 0);
    const rock = new THREE.Mesh(geometry, material);
    rock.scale.set(1.25, 0.72 + random() * 0.35, 0.92);
    rock.position.set(spec.x, terrainHeight(spec.x, spec.z) + radius * 0.42, spec.z);
    rock.rotation.set(random() * 0.35, random() * Math.PI, random() * 0.3);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
    const r = radius * 0.85;
    if (spec.s >= 0.68 && reachesBounds(spec.x, spec.z, r)) {
      colliders.push({ x: spec.x, z: spec.z, r });
    }
  }
}

function createTrees(scene, colliders) {
  const heroTrees = [
    [-12.5, -4, 5.1, 3.9, 0],
    [-8.7, -8.6, 5.8, 4.2, 1],
    [-13.5, -13.5, 6.4, 4.7, 0],
    [-6.2, -15, 5.0, 3.8, 0],
    [7.7, -4.8, 5.2, 4.0, 1],
    [12.7, -7.8, 6.3, 4.8, 0],
    [8.5, -11.5, 5.6, 4.0, 0],
    [14.2, -14.5, 6.7, 4.9, 1],
    [11.3, 2.8, 5.0, 3.8, 0],
    [-11.8, 3.5, 5.3, 4.1, 1],
    [-9.8, -12, 4.7, 3.6, 0]
  ];
  for (const [x, z, height, width, type] of heroTrees) {
    if (Math.abs(x - roadCenterX(z)) >= 2.5) {
      addTree(scene, x, z, height, width, type, colliders);
    }
  }
  let added = 0;
  let attempts = 0;
  while (added < 32 && attempts < 1500) {
    attempts += 1;
    const x = random() * 70 - 35;
    const z = -18 - random() * 22;
    if (Math.abs(x - roadCenterX(z)) < 3.1) {
      continue;
    }
    const height = 4.3 + random() * 2.4;
    const width = 3.4 + random() * 1.5;
    addTree(scene, x, z, height, width, random() < 0.28 ? 1 : 0, colliders);
    added += 1;
  }
}

function createWorld(scene) {
  const positions = new Float32Array((SEGMENTS + 1) * (SEGMENTS + 1) * 3);
  const uvs = new Float32Array((SEGMENTS + 1) * (SEGMENTS + 1) * 2);
  const indices = [];
  for (let iz = 0; iz <= SEGMENTS; iz += 1) {
    const z = HALF_SIZE - (iz / SEGMENTS) * WORLD_SIZE;
    for (let ix = 0; ix <= SEGMENTS; ix += 1) {
      const x = -HALF_SIZE + (ix / SEGMENTS) * WORLD_SIZE;
      const index = iz * (SEGMENTS + 1) + ix;
      positions[index * 3] = x;
      positions[index * 3 + 1] = terrainHeight(x, z);
      positions[index * 3 + 2] = z;
      uvs[index * 2] = ix / SEGMENTS;
      uvs[index * 2 + 1] = iz / SEGMENTS;
      if (ix < SEGMENTS && iz < SEGMENTS) {
        const a = index;
        const b = index + 1;
        const c = index + SEGMENTS + 1;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const originIndex = Math.round(HALF_SIZE / WORLD_SIZE * SEGMENTS) * (SEGMENTS + 1) + Math.round(HALF_SIZE / WORLD_SIZE * SEGMENTS);
  console.assert(geometry.attributes.normal.getY(originIndex) > 0.99, '地形原點法線應朝上');
  const ground = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 1, metalness: 0 })
  );
  ground.receiveShadow = true;
  scene.add(ground);

  const colliders = [];
  createTrees(scene, colliders);
  createRocks(scene, colliders);
  createGrassInstances(scene, colliders);

  function getHeight(x, z) {
    const clampedX = THREE.MathUtils.clamp(x, -HALF_SIZE, HALF_SIZE);
    const clampedZ = THREE.MathUtils.clamp(z, -HALF_SIZE, HALF_SIZE);
    const gx = ((clampedX + HALF_SIZE) / WORLD_SIZE) * SEGMENTS;
    const gz = ((HALF_SIZE - clampedZ) / WORLD_SIZE) * SEGMENTS;
    const ix = Math.min(SEGMENTS - 1, Math.floor(gx));
    const iz = Math.min(SEGMENTS - 1, Math.floor(gz));
    const fx = gx - ix;
    const fz = gz - iz;
    const a = positions[(iz * (SEGMENTS + 1) + ix) * 3 + 1];
    const b = positions[(iz * (SEGMENTS + 1) + ix + 1) * 3 + 1];
    const c = positions[((iz + 1) * (SEGMENTS + 1) + ix) * 3 + 1];
    const d = positions[((iz + 1) * (SEGMENTS + 1) + ix + 1) * 3 + 1];
    if (fx + fz <= 1) {
      return a + fx * (b - a) + fz * (c - a);
    }
    return d + (1 - fx) * (c - d) + (1 - fz) * (b - d);
  }

  return { getHeight, colliders, bounds };
}

export { createWorld };
