import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { islands, bridges, landscape } from './town-isles.js';
import { createHall } from './town-buildings.js';
import * as T from 'three';

export const TILE = 4 / 3;
// 重複出現的小物只保留一份幾何與材質。
const card = new T.PlaneGeometry();
const normals = card.attributes.normal;
for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0);

const blade = new T.ConeGeometry(.055, .34, 3, 1, true);
const bud = new T.OctahedronGeometry(.075);
const vine = new T.ConeGeometry(1, 1, 4, 1, true);
const blockGeometry = new T.BoxGeometry();
const leafMaterial = surface(null, { color: 0x91ac46 });
const instanceMaterial = surface(null);
const tau = Math.PI * 2;
export function tileToWorld(x, y) {
  return { x: (x - 37.5) * TILE, z: (y - 28) * TILE };
}

export function worldToTile(x, z, out = {}) {
  out.x = x / TILE + 37.5;
  out.y = z / TILE + 28;
  return out;
}

function inside(rect, x, y) {
  return x >= rect[0] && y >= rect[1] && x <= rect[2] && y <= rect[3];
}

function geometry(vertices, uv, faces, colors) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (colors) g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

function mesh(parent, g, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(g, material);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function surface(map, options) {
  return new T.MeshStandardMaterial({ map, roughness: 1, ...options });
}

// 各方向取陸地格四角的外包絡，再以相鄰方向的平滑曲線連接孤立樹根。
export function buildIsland(scene, rows, rect, maps) {
  const [left, top, right, bottom] = rect;
  const origin = tileToWorld((left + right + 1) / 2, (top + bottom + 1) / 2);
  const corners = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (rows[y][x] === '~') continue;
      for (let k = 0; k < 4; k++) {
        const p = tileToWorld(x + k % 2, y + (k >> 1));
        const dx = p.x - origin.x;
        const dz = p.z - origin.z;
        corners.push([Math.atan2(dz, dx), Math.hypot(dx, dz)]);
      }
    }
  }
  const n = 112;
  const radii = [];
  for (let i = 0; i < n; i++) {
    const a = tau * i / n;
    let radius = 0;
    for (const [angle, distance] of corners) {
      radius = Math.max(radius, distance - 105 * (1 - Math.cos(angle - a)));
    }
    radii.push(radius + 0.46 + 0.13 * Math.sin(17 * a));
  }
  const edge = radii.map((r, i) => (r * 2 + radii[(i + 1) % n] + radii[(i + n - 1) % n]) / 4);
  const vertices = [0, 0, 0];
  const uv = [0, 0];
  const colors = [1, 1, 1];
  const faces = [];
  for (let j = 1; j <= 14; j++) {
    for (let i = 0; i < n; i++) {
      const a = i * tau / n;
      const r = edge[i] * j / 14;
      const x = r * Math.cos(a);
      const z = r * Math.sin(a);
      const b = (0.83 + 0.14 * Math.sin(x * 0.51 + z * 0.23) + 0.11 * Math.cos(z * 0.85)) * (j === 14 ? 0.46 : 1);
      colors.push(b, b, b);
      vertices.push(x, 0, z);
      uv.push(x / 8, -z / 8);
      const k = (j - 1) * n + 1 + i;
      const next = i === n - 1 ? k + 1 - n : k + 1;
      if (j === 1) faces.push(0, next, k);
      else faces.push(k - n, next, k, k - n, next - n, next);
    }
  }
  const ground = mesh(scene, geometry(vertices, uv, faces, colors), surface(maps.grass, { vertexColors: true }), origin.x, 0, origin.z);

  const vines = new T.InstancedMesh(vine, instanceMaterial, n * 4);
  const twig = new T.Object3D();
  const green = new T.Color();
  let leaves = 0;
  const wall = [];
  const coords = [];
  const triangles = [];
  const shades = [];
  let length = 0;
  for (let i = 0; i <= n; i++) {
    const a = i * tau / n;
    const radius = edge[i % n];
    if (i < n && Math.sin(13 * a) + Math.random() > .32) {
      for (let k = 0; k < 4; k++) {
        const angle = a + k * .008;
        const h = .12 + Math.random() ** 2 * .82;
        twig.position.set(origin.x + (radius + .15) * Math.cos(angle), .12 - h / 2, origin.z + (radius + .15) * Math.sin(angle));
        const col = twig.position.x / TILE + 37.5;
        const row = twig.position.z / TILE + 28;
        if (bridges.some(([x,y,u,v]) => col > x-.6 && col < u+1.6 && row > y-.6 && row < v+1.6)) continue;
        if (col > 35.7 && col < 39.3 && row > 13) continue;
        if (row > 6.7 && row < 10.3 || row > 26.7 && row < 30.3) continue;
        if (row > 9 && row < 14.3 && col > 28.7 && col < 46.3) continue;
        twig.rotation.set(0, angle, Math.PI + .18 * Math.sin(i + k));
        twig.scale.set(.039, h, .043);
        twig.updateMatrix();
        vines.setColorAt(leaves, green.set(k % 2 ? 0x71762e : 0x515b25));
        vines.setMatrixAt(leaves++, twig.matrix);
      }
    }
    if (i) length += Math.hypot(radius - edge[i - 1], radius * tau / n);
    for (let j = 0; j <= 10; j++) {
      const depth = j * (0.96 + 0.11 * Math.cos(7 * a));
      const r = radius - depth * depth * 0.047 + (j ? 0.35 * Math.sin(a * 31 + j) + 0.23 * Math.cos(a * 52) : 0);
      wall.push(r * Math.cos(a), -depth, r * Math.sin(a));
      coords.push(length / 7, -depth / 7);
      const b = j === 0 ? 0.48 : 1 - j * 0.042;
      const warm = .5 - .35 * Math.cos(a) - .32 * Math.sin(a);
      shades.push(b * (1.16 + .23 * warm), b * (1.19 + .08 * warm), b * (1.48 - .37 * warm));
      const k = i * 11 + j;
      if (i && j) triangles.push(k - 12, k - 1, k, k - 12, k, k - 11);
    }
  }
  vines.count = leaves;
  scene.add(vines);
  mesh(scene, geometry(wall, coords, triangles, shades), surface(maps.cliff, { vertexColors: true }), origin.x, 0, origin.z);
  return ground;
}

function paving(parent, map, width, depth, height, z = 0) {
  const g = new T.PlaneGeometry(width, depth);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * width / 6, uv.getY(i) * depth / 6);
  }
  g.rotateX(-Math.PI / 2);
  mesh(parent, g, surface(map), 0, height, z);
}

function bridge(scene, rect, maps) {
  const [x, y, endX, endY, axis, start, stop] = rect;
  const horizontal = axis === 'x';
  const length = (horizontal ? endX - x + 1 : endY - y + 1) * TILE;
  const p = tileToWorld((x + endX + 1) / 2, (y + endY + 1) / 2);
  const group = new T.Group();
  group.position.set(p.x, 0, p.z);
  if (horizontal) group.rotation.y = Math.PI / 2;
  scene.add(group);
  paving(group, maps.stone, 4, length, 0.022);
  // 依起訖格線計算橋拱跨度，以及拱心相對橋面中心的偏移量。
  const span = (stop - start) * TILE;
  const offset = (start + stop - (horizontal ? x + endX : y + endY) - 1) * TILE / 2;
  const v = [];
  const uv = [];
  const indices = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 16 - 1;
    const z = t / 2;
    const h = 0.54 + 0.72 * t * t;
    v.push(0, 0.021, z, 0, -h, z);
    uv.push(z * 1.4, 0, z * 1.4, -h / 5);
    const k = i * 2;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const arch = new T.InstancedMesh(geometry(v, uv, indices), surface(maps.stone, { side: T.DoubleSide }), 2);
  arch.receiveShadow = true;
  group.add(arch);

  const count = Math.ceil(span / 2.4);
  const rails = new T.InstancedMesh(blockGeometry, surface(maps.marble, { color: 0xffe2b9, emissive: 0x61462e }), 2 * (3 * (count + 1) + 2));
  const part = new T.Object3D();
  let index = 0;
  function block(x, y, z, w, h, d) {
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.updateMatrix();
    rails.setMatrixAt(index++, part.matrix);
  }
  for (const sign of [-1, 1]) {
    const side = sign * 2.23;
    arch.setMatrixAt(sign < 0 ? 0 : 1, new T.Matrix4().makeScale(1, 1, span).setPosition(side, 0, offset));
    block(side, 0, offset, 0.46, 0.32, span);
    block(side, 0.75, offset, 0.25, 0.24, span);
    for (let i = 0; i <= count; i++) {
      const z = offset + (span - 0.48) * (i / count - 0.5);
      block(side, 0.54, z, 0.38, 1.2, 0.38);
      block(side, 1.18, z, 0.48, 0.16, 0.48);
      block(side, 1.32, z, 0.32, 0.14, 0.32);
    }
  }
  rails.castShadow = true;
  rails.receiveShadow = true;
  group.add(rails);
}

// 橋面、拱壁和欄杆各共用一批，將局部座標轉到世界座標。
function buildBridges(scene, maps) {
  const root = new T.Group();
  for (const rect of bridges) bridge(root, rect, maps);
  root.updateMatrixWorld();
  for (let i = 0; i < 3; i++) {
    const parts = root.children.map(group => group.children[i]);
    const first = parts[0];
    if (!first.isInstancedMesh) {
      mesh(scene, mergeGeometries(parts.map(p => p.geometry.applyMatrix4(p.matrixWorld))), first.material);
      continue;
    }
    const batch = new T.InstancedMesh(first.geometry, first.material, parts.reduce((n,p) => n+p.count,0));
    const matrix = new T.Matrix4();
    let index = 0;
    for (const part of parts) {
      for (let j = 0; j < part.count; j++) {
        part.getMatrixAt(j,matrix);
        batch.setMatrixAt(index++,matrix.premultiply(part.matrixWorld));
      }
    }
    batch.receiveShadow = true;
    batch.castShadow = first.castShadow;
    scene.add(batch);
  }
}

function plaza(scene, maps) {
  paving(scene, maps.stone, 4, 24, 0.012);
  const road = new T.Group();
  road.position.z = TILE / 2;
  road.rotation.y = Math.PI / 2;
  scene.add(road);
  paving(road, maps.stone, 4, 34, 0.014);
  const platform = mesh(scene, new T.CylinderGeometry(11.98, 12, 0.06, 128), surface(maps.stone, { color: 0x705347 }), 0, 0.01);
  platform.scale.z = 13 / 18;
  const disk = new T.CircleGeometry(12, 128).rotateX(-Math.PI / 2);
  maps.plaza.repeat.setScalar(0.986);
  maps.plaza.offset.setScalar(0.007);
  mesh(scene, disk, surface(maps.plaza), 0, 0.05).scale.z = 13 / 18;
  // 先在圓形平面內旋轉，再由父節點壓縮深度。
  const oval = new T.Group();
  oval.position.set(0, 0.062, tileToWorld(37.5, 27.8).z);
  oval.scale.z = 13 / 18;
  scene.add(oval);
  const material = surface(maps.portal, {
    emissiveMap: maps.portal, emissive: 0xffffff, transparent: true, depthWrite: false
  });
  const portal = mesh(oval, new T.PlaneGeometry(5 * TILE, 5 * TILE).rotateX(-Math.PI / 2), material);
  portal.receiveShadow = false;
  return portal;
}

function props(scene, rows, maps, data, batches) {
  const [l,t,r,b] = data.rect;

  const names = new Map();
  for (const x of [31, 44]) {
    names.set(x + 24 * 100, 'lantern');
    names.set(x + 33 * 100, 'lantern');
  }
  for (const x of [29, 46]) names.set(x + 2500, 'statue');
  for (const x of [25, 50]) {
    names.set(x + 2500, 'bush');
    names.set(x + 3100, 'bush');
  }
  const glow = new T.SpriteMaterial({
    map: maps.halo, color: new T.Color(1.45, .6, .09), blending: T.AdditiveBlending, depthWrite: false
  });
  names.set(1030, 'flag');
  names.set(1045, 'flag');
  names.set(1133, 'stone-lion');
  names.set(1142, 'stone-lion');
  const west = ['tree-pine2', 'cherry-a', 'pine'];
  const east = ['tree-green', 'pine', 'tree-pine2'];
  for (const [name, cells] of Object.entries(data.objects || {})) {
    for (const [x,y] of cells) names.set(x + y * 100, name);
  }
  let left = 0;
  let right = 0;
  let trees = 0;
  const island = data === islands[1];
  for (let y = t; y <= b; y++) {
    for (let x = l; x <= r; x++) {
      if (data.footprint && inside(data.footprint,x,y)) continue;
      if (data.annex && inside(data.annex.footprint,x,y)) continue;
      let fixed = names.get(x + y * 100);
      if (!fixed && rows[y][x] !== 'B') continue;
      if (data.trees && !fixed) fixed = data.trees[trees++ % data.trees.length];
      if (data.objects && !fixed) fixed = 'tree-green';
      if (island && !fixed) fixed = x < 31 ? west[left++ % 3] : east[right++ % 3];
      const name = fixed || (trees++ % 2 ? 'cherry-b' : 'cherry-a');
      const map = maps[name];
      const scale = name === 'fence' ? TILE / map.image.width : (fixed ? 1 : 1 + Math.random() / 4) / 24;
      const hedge = name === 'hedge';
      const height = hedge ? 1.25 : map.image.height * scale;
      const p = tileToWorld(x + 0.5, y + 0.5);
      const foot = data.paths ? .025 : island ? .046 : Math.hypot(p.x / 12, p.z / 8.667) <= 1 ? 0.05 : 0;
      const matrix = new T.Matrix4().makeScale(hedge ? 2.6 : map.image.width * scale, height, 1);
      if (hedge) p.x += ([61,68].includes(x) ? -1 : 1) * (1.3 - TILE / 2);
      if (name === 'lantern-pole') p.x += x < 65 ? .65 : -.65;
      matrix.setPosition(p.x, height / 2 + foot, p.z);
      if (!batches.has(map)) batches.set(map, []);
      batches.get(map).push(matrix);
      if (name === 'lantern-pole') {
        glow.color.setRGB(1,.08,.035);
        glow.opacity = .65;
        const light = new T.Sprite(glow);
        light.position.set(p.x, height*.76, p.z+.09);
        light.scale.setScalar(2.7);
        scene.add(light);
      }
      if (name === 'lantern') {
        const light = new T.Sprite(glow);
        light.position.set(p.x, height / 2 + foot + .13, p.z + .06);
        light.scale.setScalar(2.4);
        scene.add(light);
      }
    }
  }
}

// 全城立牌合併到同一張記憶體圖集，陰影沿用相同的透明裁切。
function plant(scene, batches) {
  const canvas = document.createElement('canvas');
  canvas.width = [...batches.keys()].reduce((n,m) => n+m.image.width+2,0);
  canvas.height = Math.max(...[...batches.keys()].map(m => m.image.height))+2;
  const ctx = canvas.getContext('2d');
  const parts = [];
  let offset = 1;
  for (const [map, matrices] of batches) {
    const { width, height } = map.image;
    ctx.drawImage(map.image,offset,1);
    const plane = card.clone();
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i,(offset+uv.getX(i)*width)/canvas.width,1-(1+(1-uv.getY(i))*height)/canvas.height);
    }
    for (const matrix of matrices) parts.push(plane.clone().applyMatrix4(matrix));
    offset += width+2;
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = map.magFilter = T.NearestFilter;
  const batch = new T.Mesh(mergeGeometries(parts),surface(map,{ alphaTest: .5, side: T.DoubleSide }));
  batch.castShadow = true;
  scene.add(batch);
}

function meadow(scene, rows, data, npcs) {
  const [l,t,r,b] = data.rect;
  const area = (r-l+1)*(b-t+1);
  const count = Math.floor(area * .61);
  const grass = new T.InstancedMesh(blade, leafMaterial, count * 3);
  const flowers = new T.InstancedMesh(bud, instanceMaterial, count * 2);
  const part = new T.Object3D();
  const color = new T.Color();
  let blades = 0;
  let buds = 0;
  for (let i = 0; i < count; i++) {
    const x = l + Math.random() * (r-l+1);
    const y = t + Math.random() * (b-t+1);
    if (npcs.some(n => Math.hypot(x - n.x, y - n.y) < 1.2)) continue;
    if (!'.oO'.includes(rows[Math.floor(y)][Math.floor(x)])) continue;
    if (bridges.some(([a,b,c,d]) => x>a-.45 && x<c+1.45 && y>b-.45 && y<d+1.45)) continue;
    if (data.paths?.some(([a,b,w,h,oval]) => {
      const u = Math.abs(x-a)/(w/2+.34);
      const v = Math.abs(y-b)/(h/2+.34);
      return oval ? u*u+v*v < 1 : Math.max(u,v)<1;
    })) continue;
    if (data === islands[1] && x>28.6 && x<46.4 && y>6.8) continue;
    if (data === islands[0] && (Math.abs(x-37.5)<2 || Math.abs(y-28.5)<2 || Math.hypot((x-37.5)/9,(y-28)/6.5)<1.04)) continue;
    const p = tileToWorld(x, y);
    part.scale.setScalar(1);
    part.rotation.set(0, 0, 0);
    for (let j = -1; j <= 1; j++) {
      part.position.set(p.x + j * 0.1, 0.14, p.z);
      part.rotation.z = -j * 0.6;
      part.updateMatrix();
      grass.setMatrixAt(blades++, part.matrix);
    }
    if (Math.random() < 0.45) {
      part.position.set(p.x, 0.33, p.z);
      part.updateMatrix();
      flowers.setColorAt(buds, color.set(i % 2 ? 0xffce47 : 0xfff5df));
      flowers.setMatrixAt(buds++, part.matrix);
    }
    // 共用花朵網格，以比例和色彩區分落瓣與碎石。
    const pebble = Math.random() < 0.22;
    part.position.set(p.x + 0.2, 0.015, p.z);
    part.rotation.set(0, Math.random() * tau, 0);
    if (pebble) part.scale.set(2.3, 1.3, 1.7);
    else part.scale.set(1.4, 0.22, 0.7);
    part.updateMatrix();
    flowers.setColorAt(buds, color.set(pebble ? 0xa08d77 : data.objects?.bamboo?.some(([a,b]) => Math.hypot(a+.5-x,b+.5-y)<4) ? 0xbbba53 : 0xffa5bf));
    flowers.setMatrixAt(buds++, part.matrix);
  }
  grass.count = blades;
  flowers.count = buds;
  scene.add(grass, flowers);
}

function distantIslands(scene, maps) {
  const tree = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    map: maps['tree-pine2'], alphaTest: .45, color: 0x999989
  }), 55);
  const roof = new T.MeshBasicMaterial({ color: 0x785445 });
  const cliffs = [];
  const caps = [];
  const silhouettes = [];
  const mist = new T.Color(0xffe6cc);
  const part = new T.Object3D();
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 23;
    const y = -14 - i % 2 * 3;
    const z = -71 - i % 2 * 9;
    const radius = 7 + i % 3;
    const cliff = new T.CylinderGeometry(radius, radius * .23, 13, 24, 4, true);
    const pos = cliff.attributes.position;
    const colors = [];
    for (let j = 0; j < pos.count; j++) {
      const a = j % 25 * tau / 24;
      const depth = Math.floor(j / 25) / 4;
      const r = 1 + .14 * Math.sin(5 * a + i) + .09 * Math.cos(9 * a) + depth * .25 * Math.cos(11 * a + depth * 5);
      pos.setXYZ(j, pos.getX(j) * r, pos.getY(j) + depth * Math.sin(9 * a), pos.getZ(j) * r);
      const c = new T.Color(0x827064).multiplyScalar(0.85 + 0.18 * Math.sin(7 * a));
      c.lerp(mist, depth);
      colors.push(c.r, c.g, c.b, 1 - depth ** 2);
    }
    cliff.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
    const cap = new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    const ring = cap.attributes.position;
    ring.setY(0, .85);
    for (let j = 0; j <= 24; j++) ring.setXYZ(j + 1, pos.getX(j), 0, pos.getZ(j));
    cliffs.push(cliff.translate(x,y-6.5,z));
    caps.push(cap.translate(x,y,z));
    if (i === 1 || i === 3) {
      silhouettes.push(new T.BoxGeometry(4,3,3).translate(x,y+1.8,z));
      const hip = new T.CylinderGeometry(.55, 2.9, 2, 4).rotateY(Math.PI / 4);
      silhouettes.push(hip.scale(1.55,1,1).translate(x,y+4.2,z));
    }
    for (let j = 0; j < 11; j++) {
      const h = 2 + Math.random() * 4;
      part.position.set(x + Math.sin(j * 4) * radius * 0.7, y + h / 2 + 0.5, z + Math.cos(j * 3) * 3);
      part.scale.set(h * tree.material.map.image.width / tree.material.map.image.height, h, 1);
      part.updateMatrix();
      tree.setMatrixAt(i * 11 + j, part.matrix);
    }
  }
  mesh(scene,mergeGeometries(cliffs),new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  mesh(scene,mergeGeometries(caps),new T.MeshBasicMaterial({ color: 0x849556 }));
  mesh(scene,mergeGeometries(silhouettes),roof);
  scene.add(tree);
}

function atmosphere(scene, maps) {
  distantIslands(scene, maps);
  // 以視線俯角銜接雲底、天際與天空。
  const gradient = new T.ShaderMaterial({
    side: T.DoubleSide, depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = (modelMatrix * vec4(position, 1.)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      void main() {
        vec3 dir = normalize(ray);
        float sun = smoothstep(-.95,-.19,dir.y - .36 * dir.x);
        gl_FragColor = vec4(mix(vec3(1.12,.57,.46),vec3(3.1,1.86,.58),sun),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  scene.background.set(0xffdf94);
  mesh(scene, new T.PlaneGeometry(520, 520).rotateX(-Math.PI / 2), gradient, 0, -22).renderOrder = -10;
  const layers = [];
  const dummy = new T.Object3D();
  for (let i = 0; i < 3; i++) {
    const map = maps[i === 1 ? 'cloud-a' : 'cloud-b'];
    const material = new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        cloud: { value: map },
        opacity: { value: 0.83 + i * 0.05 },
        shade: { value: new T.Color([0x90859e, 0xab97ac, 0xc1aaba][i]) },
        crest: { value: [new T.Color(1.45,.93,.51), new T.Color(2.05,1.36,.59), new T.Color(2.85,1.85,.78)][i] }
      },
      vertexShader: `
        varying vec2 coord;
        void main() {
          coord = uv;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D cloud;
        uniform vec3 shade, crest;
        uniform float opacity;
        varying vec2 coord;
        void main() {
          vec4 texel = texture2D(cloud, coord);
          float edge = min(coord.x, 1. - coord.x);
          float light = smoothstep(.48, .96, texel.g) * smoothstep(.12, .63, coord.y);
          gl_FragColor = vec4(mix(shade, crest, light), opacity * texel.a * smoothstep(0., .14, edge));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const layer = new T.InstancedMesh(new T.PlaneGeometry(1, 1), material, 240);
    let count = 0;
    for (let row = 0; row < 15; row++) {
      for (let col = 0; col < 16; col++) {
        if (Math.random() < i * 0.14) continue;
        const width = (22 - 3 * i) * (0.8 + Math.random() * 0.4);
        const height = width * map.image.height / map.image.width;
        const x = (col - 7.5) * 14 + Math.random() * 7;
        const z = row * 9 - 88 + Math.random() * 6;
        // 北方雲帶隨遠島下沉，讓岩壁下半部隱入雲中。
        const top = -3.3 - (2 - i) * 4 - Math.random() * 2 - Math.max(0, -z - 25) * 0.34;
        dummy.position.set(x, top - height / 2, z);
        dummy.rotation.x = -0.48;
        dummy.scale.set(width, height, 1);
        dummy.updateMatrix();
        layer.setMatrixAt(count++, dummy.matrix);
      }
    }
    layer.count = count;
    layer.renderOrder = i - 5;
    scene.add(layer);
    layers.push(layer);
  }
  return layers;
}

function sunbeams(scene) {
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true, blending: T.AdditiveBlending, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform float time;
      void main() {
        float u = coord.x - .43 * (1. - coord.y);
        float glow = 0.;
        for (int i = 0; i < 5; i++) {
          float k = float(i);
          float delta = (u + .09 - .124*k - .021*sin(k*4.)) / (.019 + .015*cos(k*3.) + .018*(1.-coord.y));
          glow += exp(-delta*delta) * (.76 + .24*sin(.48*time+k));
        }
        gl_FragColor = vec4(vec3(1.,.73,.33), .016*glow*coord.y*coord.y);
      }`
  });
  const rays = mesh(scene, new T.PlaneGeometry(2, 2), material);
  rays.frustumCulled = false;
  rays.renderOrder = 4;
  return time;
}

function particles(scene, petals, halo) {
  const g = new T.BufferGeometry();
  const positions = new Float32Array(3 * (petals ? 160 : 110));
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = Math.random() * 104 - 52;
    positions[i + 1] = Math.random() * 9;
    positions[i + 2] = Math.random() * 74 - 36;
  }
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  const m = new T.PointsMaterial({
    map: halo, size: petals ? 0.49 : 0.65, transparent: true, depthWrite: false,
    color: petals ? new T.Color(2, 0.46, 0.69) : new T.Color(3, 1.7, 0.36),
    blending: petals ? T.NormalBlending : T.AdditiveBlending
  });
  scene.add(new T.Points(g, m));
  return function drift(dt, time) {
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] += dt * (0.41 + 0.56 * Math.sin(i + time));
      if (positions[i] > 52) positions[i] -= 104;
      positions[i + 1] += dt * (petals ? -0.78 : 0.27);
      if (positions[i + 1] < 0) positions[i + 1] += 9;
      if (positions[i + 1] > 9) positions[i + 1] -= 9;
    }
    g.attributes.position.needsUpdate = true;
  };
}
async function textures() {
  const maps = {};
  const loader = new T.TextureLoader();
  const repeat = ['roof-purple','ridge-purple','roof-indigo','ridge-indigo','tower-red','roof-teal', 'ridge-teal', 'tower-white', 'water', 'dirt', 'roof-gold', 'wall-side', 'ridge-gold', 'eave', 'platform', 'beast', 'grass', 'cliff', 'stone', 'marble'];
  const cards = ['maple','ginkgo','finial', 'lotus', ...new Set(islands.flatMap(data => Object.keys(data.objects || {}))), 'tree-pine2', 'pine', 'tree-green', 'flag', 'burner', 'stone-lion', 'bush', 'lantern', 'statue', 'cherry-a', 'cherry-b'];
  const names = new Set([...repeat, ...cards, 'door-dark', 'bay-white', 'bay-shop', 'bay-red', 'door-red', 'steps', 'plaza', 'portal', 'cloud-a', 'cloud-b']);
  await Promise.all([...names].map(async name => {
    const url = new URL('./art/town/' + name + '.png', import.meta.url);
    const map = await loader.loadAsync(url.href);
    map.colorSpace = T.SRGBColorSpace;
    if (repeat.includes(name)) map.wrapS = map.wrapT = T.RepeatWrapping;
    if (cards.includes(name)) {
      map.minFilter = map.magFilter = T.NearestFilter;
      map.generateMipmaps = false;
    } else {
      map.anisotropy = 8;
      map.minFilter = T.LinearMipmapLinearFilter;
    }
    maps[name] = map;
  }));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.22, '#ffffff74');
  glow.addColorStop(.55, '#ffffff20');
  glow.addColorStop(.85, '#ffffff03');
  glow.addColorStop(1, '#ffffff00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  maps.halo = new T.CanvasTexture(canvas);
  return maps;
}

export async function createTown(scene) {
  const response = await fetch(new URL('./town-data.json', import.meta.url));
  const { rows, speed, r, portals, npcs = [] } = await response.json();
  const maps = await textures();
  const buildings = [];
  const batches = new Map();
  const isles = islands.map(data => {
    const group = new T.Group();
    group.name = data.name;
    scene.add(group);
    const ground = buildIsland(group, rows, data.rect, maps);
    const animate = data.paths && landscape(group, data, rows, maps, tileToWorld, TILE, ground);
    props(group, rows, maps, data, batches);
    meadow(group, rows, data, npcs);
    for (const entry of [data,data.annex]) {
      if (!entry?.building) continue;
      const [l,t,r,b] = entry.footprint;
      const spec = entry.building;
      const hue = spec.hue || (spec.tower || spec.pavilion ? 'teal' : 'gold');
      const building = createHall({
        ...spec, maps, ...tileToWorld((l+r+1)/2,(t+b+1)/2),
        width: (r-l+1)*TILE, depth: (b-t+1)*TILE,
        wall: maps[spec.wall], door: maps[spec.door],
        roof: maps['roof-'+hue], ridgeMap: maps['ridge-'+hue]
      });
      building.name = entry.name;
      building.camera = entry === data ? data.camera : null;
      building.column = (l+r+1)/2;
      buildings.push(building);
      group.add(building.group);
    }
    group.userData.animate = animate;
    return group;
  });
  const hall = buildings[0];
  // 保留原本的建築索引，依遠近交錯繪製各自的深度與外觀。
  buildings.slice().sort((a, b) => a.group.position.z - b.group.position.z)
    .forEach((building, i) => building.setOrder(5 + i * 2));
  const north = isles[1];
  const court = tileToWorld(37.5, 12);
  const rim = surface(maps.marble, { color: 0xffe2b9, emissive: 0x61462e });
  mesh(north, new T.BoxGeometry(17 * TILE, .12, 4 * TILE), rim, 0, -.023, court.z);
  paving(north, maps.stone, 17 * TILE - .26, 4 * TILE - .26, .044, court.z);
  paving(north, maps.stone, 4, .3, .039, court.z + 2 * TILE - .14);
  const incense = tileToWorld(37.5, 13.2);
  const burner = mesh(north, new T.PlaneGeometry(1.44, 1.44), surface(maps.burner, { alphaTest: .5 }), incense.x, .77, incense.z);
  burner.castShadow = true;

  buildBridges(scene, maps);
  plant(scene,batches);
  const portal = plaza(isles[0], maps);
  const gates = portals.filter(p => p.to).map(p => makeGate(scene, maps, p));
  const bounds = isles.map(group => new T.Box3().setFromObject(group).expandByScalar(3));
  const frustum = new T.Frustum();
  const projection = new T.Matrix4();
  const rayTime = sunbeams(scene);
  const layers = atmosphere(scene, maps);
  const petals = particles(scene, true, maps.halo);
  const sparks = particles(scene, false, maps.halo);
  const tile = {};
  function open(x, y) {
    x = Math.floor(x);
    y = Math.floor(y);
    const cell = rows[y]?.[x];
    if (!cell || cell === '~' || cell === 'B') return false;
    for (let i = 0; i < islands.length; i++) {
      if (inside(islands[i].rect, x, y)) return true;
    }
    for (let i = 0; i < bridges.length; i++) {
      if (inside(bridges[i], x, y)) return true;
    }
    return false;
  }
  function canWalk(x, z) {
    worldToTile(x, z, tile);
    const y = tile.y;
    const u = tile.x;
    return open(u - r, y - r) && open(u + r, y - r)
      && open(u - r, y + r) && open(u + r, y + r);
  }
  let time = 0;
  function update(dt, player, camera, goal) {
    for (let i = 0; i < gates.length; i++) gates[i](time, goal);
    time += dt;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (let i = 0; i < isles.length; i++) {
      const group = isles[i];
      group.visible = frustum.intersectsBox(bounds[i]);
      if (group.visible) group.userData.animate?.(time);
    }
    for (let i = 0; i < buildings.length; i++) buildings[i].update(dt, player);
    rayTime.value = time;
    portal.rotation.y = time * 0.17;
    portal.material.emissiveIntensity = 1.42 + 0.45 * Math.sin(time * 1.6);
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.x = 8 * Math.sin(time * 0.03 + i * 2);
    }
    petals(dt, time);
    sparks(dt, time);
  }
  return { npcs, hall, isles, buildings, rows, speed, canWalk, getHeight: () => 0, shadowHeight: 0.075, characterBrightness: 0.84, update };
}

function makeGate(scene, maps, portal) {
  const { x, z } = tileToWorld(portal.x, portal.y);
  const material = new T.MeshBasicMaterial({
    map: maps.portal, transparent: true, depthWrite: false, blending: T.AdditiveBlending
  });
  // 保留原圖明暗紋理，讓目的地色彩不受原色影響。
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 rune = texture2D(map, vMapUv);
      diffuseColor *= vec4(vec3(max(max(rune.r, rune.g), rune.b)), rune.a);
    `);
  };
  const disc = new T.Mesh(new T.PlaneGeometry(3 * TILE, 3 * TILE).rotateX(-Math.PI / 2), material);
  disc.position.set(x, .105, z);
  const geometry = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(24 * 3), 3);
  for (let i = 0; i < points.count; i++) {
    const r = .4 + Math.random() * 1.1;
    points.setXYZ(i, r * Math.sin(i * 2.4), 0, r * Math.cos(i * 2.4));
  }
  geometry.setAttribute('position', points);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 3);
  const sparks = new T.Points(geometry, new T.PointsMaterial({
    map: maps.halo, size: .54, transparent: true, depthWrite: false, blending: T.AdditiveBlending
  }));
  sparks.position.copy(disc.position);
  scene.add(disc, sparks);
  return function animate(time, goal) {
    const active = goal && Math.abs(goal.x - portal.x) < .6 && Math.abs(goal.y - portal.y) < .6;
    if (active) material.color.setRGB(6, 2.6, .18);
    else material.color.setRGB(.04, 1.3, 2);
    sparks.material.color.copy(material.color);
    disc.rotation.y = time * .25;
    for (let i = 0; i < points.count; i++) points.setY(i, (i * .71 + time * .65) % 2);
    points.needsUpdate = true;
  };
}
