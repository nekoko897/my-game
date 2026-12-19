import { createHall } from './town-buildings.js';
import * as T from 'three';

export const TILE = 4 / 3;
const tau = Math.PI * 2;
const center = [24, 18, 51, 37];
const north = [24, 0, 50, 15];
const bridges = [[36, 14, 38, 20], [36, 36, 38, 41], [15, 27, 25, 29], [49, 27, 59, 29], [22, 7, 25, 9], [49, 7, 53, 9]];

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
  const n = 192;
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
  for (let j = 1; j <= 24; j++) {
    for (let i = 0; i < n; i++) {
      const a = i * tau / n;
      const r = edge[i] * j / 24;
      const x = r * Math.cos(a);
      const z = r * Math.sin(a);
      const b = (0.83 + 0.14 * Math.sin(x * 0.51 + z * 0.23) + 0.11 * Math.cos(z * 0.85)) * (j === 24 ? 0.46 : 1);
      colors.push(b, b, b);
      vertices.push(x, 0, z);
      uv.push(x / 8, -z / 8);
      const k = (j - 1) * n + 1 + i;
      const next = i === n - 1 ? k + 1 - n : k + 1;
      if (j === 1) faces.push(0, next, k);
      else faces.push(k - n, next, k, k - n, next - n, next);
    }
  }
  mesh(scene, geometry(vertices, uv, faces, colors), surface(maps.grass, { vertexColors: true }), origin.x, 0, origin.z);

  const vines = new T.InstancedMesh(new T.ConeGeometry(1, 1, 5), surface(null), n * 4);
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
  const [x, y, endX, endY] = rect;
  const horizontal = endX > x + 2;
  const extension = rect === bridges[0] ? 0 : 3 * TILE;
  const length = extension + (horizontal ? endX - x + 1 : endY - y + 1) * TILE;
  const p = tileToWorld((x + endX + 1) / 2, (y + endY + 1) / 2);
  const group = new T.Group();
  group.position.set(p.x, 0, p.z);
  const end = horizontal ? Math.sign(p.x) : Math.sign(p.z);
  if (horizontal) group.position.x += end * extension / 2;
  else group.position.z += end * extension / 2;
  if (horizontal) group.rotation.y = Math.PI / 2;
  scene.add(group);
  paving(group, maps.stone, 4, length, 0.022);
  const v = [];
  const uv = [];
  const indices = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 16 - 1;
    const z = length * t / 2;
    const h = 0.65 + 4 * (1 - Math.sqrt(1 - t * t));
    v.push(0, 0.021, z, 0, -h, z);
    uv.push(z / 5, 0, z / 5, -h / 5);
    const k = i * 2;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const arch = geometry(v, uv, indices);
  const stone = surface(maps.stone, { side: T.DoubleSide });
  const count = Math.ceil(length / 2.4);
  const rails = new T.InstancedMesh(new T.BoxGeometry(), surface(maps.marble, { color: 0xffe2b9, emissive: 0x61462e }), 2 * (3 * (count + 1) + 2));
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
    mesh(group, arch, stone, side).rotation.y = sign < 0 ? Math.PI : 0;
    block(side, 0, 0, 0.46, 0.32, length);
    block(side, 0.75, 0, 0.25, 0.24, length);
    for (let i = 0; i <= count; i++) {
      const z = (length - 0.46) * (i / count - 0.5);
      block(side, 0.54, z, 0.38, 1.2, 0.38);
      block(side, 1.18, z, 0.48, 0.16, 0.48);
      block(side, 1.32, z, 0.32, 0.14, 0.32);
    }
  }
  rails.castShadow = true;
  rails.receiveShadow = true;
  group.add(rails);
  if (!extension) return;
  // 延伸段只供顯示，以世界座標讓拱壁、橋面和所有實例同步淡出。
  const limit = Math.abs(horizontal ? group.position.x : group.position.z) + length / 2;
  const axis = horizontal ? 'x' : 'z';
  function fade(shader) {
    shader.vertexShader = 'varying float remaining;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 localPoint = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        localPoint = instanceMatrix * localPoint;
      #endif
      remaining = ${limit.toFixed(4)} - abs((modelMatrix * localPoint).${axis});
    `);
    shader.fragmentShader = 'varying float remaining;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      diffuseColor.a *= smoothstep(0., 5.3333, remaining);
      #include <opaque_fragment>
    `);
  }
  for (const material of [group.children[0].material, stone, rails.material]) {
    material.transparent = true;
    material.onBeforeCompile = fade;
    material.customProgramCacheKey = () => axis + limit;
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

function props(scene, rows, maps) {
  const batches = new Map();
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
  let left = 0;
  let right = 0;
  let trees = 0;
  for (let y = 0; y <= 37; y++) {
    const island = y <= 15;
    for (let x = 24; x <= 51; x++) {
      if (island && (x > 50 || (y <= 9 && x >= 31 && x <= 43))) continue;
      if (rows[y][x] !== 'B') continue;
      let fixed = names.get(x + y * 100);
      if (island && !fixed) fixed = x < 31 ? west[left++ % 3] : east[right++ % 3];
      const name = fixed || (trees++ % 2 ? 'cherry-b' : 'cherry-a');
      const map = maps[name];
      const scale = (fixed ? 1 : 1 + Math.random() / 4) / 24;
      const height = map.image.height * scale;
      const p = tileToWorld(x + 0.5, y + 0.5);
      const foot = island ? .046 : Math.hypot(p.x / 12, p.z / 8.667) <= 1 ? 0.05 : 0;
      const matrix = new T.Matrix4().makeScale(map.image.width * scale, height, 1);
      matrix.setPosition(p.x, height / 2 + foot, p.z);
      if (!batches.has(map)) batches.set(map, []);
      batches.get(map).push(matrix);
      if (name === 'lantern') {
        const light = new T.Sprite(glow);
        light.position.set(p.x, height / 2 + foot + .13, p.z + .06);
        light.scale.setScalar(2.4);
        scene.add(light);
      }
    }
  }
  const card = new T.PlaneGeometry();
  const normals = card.attributes.normal;
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0);
  for (const [map, matrices] of batches) {
    const batch = new T.InstancedMesh(card, surface(map, { alphaTest: .5, side: T.DoubleSide }), matrices.length);
    matrices.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
    batch.castShadow = true;
    scene.add(batch);
  }
}

function meadow(scene, rows) {
  const grass = new T.InstancedMesh(new T.ConeGeometry(0.055, 0.34, 4), surface(null, { color: 0x91ac46 }), 3000);
  const flowers = new T.InstancedMesh(new T.IcosahedronGeometry(0.075), surface(null), 2000);
  const part = new T.Object3D();
  const color = new T.Color();
  let blades = 0;
  let buds = 0;
  for (let i = 0; i < 980; i++) {
    const x = i < 750 ? 24 + Math.random() * 28 : 29 + Math.random() * 17;
    const y = i < 750 ? 18 + Math.random() * 20 : 2 + Math.random() * 4.7;
    if (!'.oO'.includes(rows[Math.floor(y)][Math.floor(x)])) continue;
    if (y > 7 && (Math.abs(x - 37.5) < 2 || Math.abs(y - 28.5) < 2)) continue;
    if (Math.hypot((x - 37.5) / 9, (y - 28) / 6.5) < 1.04) continue;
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
    flowers.setColorAt(buds, color.set(pebble ? 0xa08d77 : 0xffa5bf));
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
    mesh(scene, cliff, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), x, y - 6.5, z);
    const cap = new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    const ring = cap.attributes.position;
    ring.setY(0, .85);
    for (let j = 0; j <= 24; j++) ring.setXYZ(j + 1, pos.getX(j), 0, pos.getZ(j));
    mesh(scene, cap, new T.MeshBasicMaterial({ color: 0x849556 }), x, y, z);
    if (i === 1 || i === 3) {
      mesh(scene, new T.BoxGeometry(4, 3, 3), roof, x, y + 1.8, z);
      const hip = new T.CylinderGeometry(.55, 2.9, 2, 4).rotateY(Math.PI / 4);
      mesh(scene, hip, roof, x, y + 4.2, z).scale.x = 1.55;
    }
    for (let j = 0; j < 11; j++) {
      const h = 2 + Math.random() * 4;
      part.position.set(x + Math.sin(j * 4) * radius * 0.7, y + h / 2 + 0.5, z + Math.cos(j * 3) * 3);
      part.scale.set(h * tree.material.map.image.width / tree.material.map.image.height, h, 1);
      part.updateMatrix();
      tree.setMatrixAt(i * 11 + j, part.matrix);
    }
  }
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
        gl_FragColor = vec4(vec3(1.,.73,.33), .065*glow*coord.y*coord.y);
      }`
  });
  const rays = mesh(scene, new T.PlaneGeometry(2, 2), material);
  rays.frustumCulled = false;
  rays.renderOrder = 20;
  return time;
}

function particles(scene, petals, halo) {
  const g = new T.BufferGeometry();
  const positions = new Float32Array(3 * (petals ? 160 : 110));
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = Math.random() * 68 - 34;
    positions[i + 1] = Math.random() * 9;
    positions[i + 2] = Math.random() * 46 - 23;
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
      if (positions[i] > 34) positions[i] -= 68;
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
  const repeat = ['roof-gold', 'wall-side', 'ridge-gold', 'eave', 'platform', 'beast', 'grass', 'cliff', 'stone', 'marble'];
  const cards = ['tree-pine2', 'pine', 'tree-green', 'flag', 'burner', 'stone-lion', 'bush', 'lantern', 'statue', 'cherry-a', 'cherry-b'];
  const names = [...repeat, ...cards, 'bay-red', 'door-red', 'steps', 'plaza', 'portal', 'cloud-a', 'cloud-b'];
  await Promise.all(names.map(async name => {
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
  const { rows, speed, r } = await response.json();
  const maps = await textures();
  buildIsland(scene, rows, center, maps);
  buildIsland(scene, rows, north, maps);
  const court = tileToWorld(37.5, 12);
  const rim = surface(maps.marble, { color: 0xffe2b9, emissive: 0x61462e });
  mesh(scene, new T.BoxGeometry(17 * TILE, .12, 4 * TILE), rim, 0, -.023, court.z);
  paving(scene, maps.stone, 17 * TILE - .26, 4 * TILE - .26, .044, court.z);
  paving(scene, maps.stone, 4, .3, .039, court.z + 2 * TILE - .14);
  const incense = tileToWorld(37.5, 13.2);
  const burner = mesh(scene, new T.PlaneGeometry(1.44, 1.44), surface(maps.burner, { alphaTest: .5 }), incense.x, .77, incense.z);
  burner.castShadow = true;
  const hall = createHall({
    ...tileToWorld(37.5, 8.5), width: 13 * TILE, depth: 3 * TILE, height: 5.5,
    bays: 2, doorWidth: 4, maps, roof: maps['roof-gold'], wall: maps['bay-red'], rise: 5, overhang: 1.6
  });
  scene.add(hall.group);
  for (const rect of bridges) bridge(scene, rect, maps);
  const portal = plaza(scene, maps);
  props(scene, rows, maps);
  meadow(scene, rows);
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
    if (inside(north, x, y) || inside(center, x, y)) return true;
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
  function update(dt, player) {
    hall.update(dt, player);
    time += dt;
    rayTime.value = time;
    portal.rotation.y = time * 0.17;
    portal.material.emissiveIntensity = 1.42 + 0.45 * Math.sin(time * 1.6);
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.x = 8 * Math.sin(time * 0.03 + i * 2);
    }
    petals(dt, time);
    sparks(dt, time);
  }
  return { hall, rows, speed, canWalk, getHeight: () => 0, shadowHeight: 0.075, characterBrightness: 0.84, update };
}
