import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function createHall(options) {
  const { x, z, width, depth, height, bays, doorWidth, maps, roof, wall, rise, overhang } = options;
  const group = new T.Group();
  group.position.set(x, 0, z);
  const batches = new Map();
  const solid = new T.MeshStandardMaterial({ vertexColors: true });
  function add(key, geometry, tint) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (tint !== undefined) {
      const c = new T.Color(tint);
      const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
      g.setAttribute('color', colors);
    }
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(g);
  }
  function scaleUV(g, u, v = 1, offset = 0) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v + offset);
    return g;
  }
  const { tower, pavilion, door = maps['door-red'] } = options;
  const teal = tower || pavilion;
  const compact = teal || wall === maps['bay-shop'];
  const span = width / 2 + overhang;
  const front = depth / 2;
  let floor = .5;
  function tier(level, width, depth, height, rise, overhang) {
    const peak = level === 2;
    const half = width / 2;
    const front = depth / 2;
    const top = floor + height;
    const span = half + overhang;
    const run = peak ? span : front + overhang;
    const ridge = peak ? 0 : span - run;
    const trim = tower ? .38 : compact ? .62 : 1;
    const base = top + trim + .18;
    const curl = compact ? .55 : 1.05;
    if (pavilion) {
      for (const sign of [-1, 1]) {
        for (const side of [-1, 1]) {
          add(solid, new T.CylinderGeometry(.15, .19, height, 12).translate(sign * (half - .22), floor + height / 2, side * (front - .22)), 0xbc2916);
        }
        for (const y of [.32, .86]) {
          add(solid, new T.BoxGeometry(.14, .13, depth - .44).translate(sign * (half - .22), floor + y, 0), 0x803721);
          add(solid, new T.BoxGeometry(half - 1, .13, .14).translate(sign * (half + .56) / 2, floor + y, front - .22), 0x803721);
        }
      }
    } else if (!level) {
      const bay = (width - doorWidth) / (2 * bays);
      add(door, new T.PlaneGeometry(doorWidth, height).translate(0, 0.5 + height / 2, front));
      for (const sign of [-1, 1]) {
        for (let i = 0; i <= bays; i++) {
          const px = sign * (doorWidth / 2 + i * bay);
          if (i < bays) add(wall, new T.PlaneGeometry(bay, height).translate(px + sign * bay / 2, 0.5 + height / 2, front));
          add(solid, new T.CylinderGeometry(.12, .14, height, 8).translate(px, .5 + height / 2, front + .06), 0xca3018);
          add(solid, new T.CylinderGeometry(.155, .22, .31, 8).translate(px, .655, front + .06), 0xe6a139);
          add(solid, new T.CylinderGeometry(.18, .18, .07, 8).translate(px, .84, front + .06), 0xffcc5a);
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const w = i % 2 ? depth : width;
      const d = i % 2 ? half : front;
      const angle = i * Math.PI / 2;
      if (level) {
        const repeat = Math.max(1, Math.round(w * .9 / height));
        add(maps['tower-white'], scaleUV(new T.PlaneGeometry(w, height), repeat).translate(0, floor + height / 2, d).rotateY(angle));
      } else if (i && !pavilion) add(maps['wall-side'], scaleUV(new T.PlaneGeometry(w, height), w / 4).translate(0, .5 + height / 2, d).rotateY(angle));
      add(maps.eave, scaleUV(new T.PlaneGeometry(w + .6, trim), (w + .6) / 8).translate(0, top + trim / 2, d + .3).rotateY(angle));
      if (!level) add(maps.platform, scaleUV(new T.PlaneGeometry(w + .4, .5), (w + .4) / 8, .25, .75).translate(0, .25, d + .2).rotateY(angle));
    }
    if (!level) add(maps.marble, new T.BoxGeometry(width + .44, .09, depth + .44).translate(0, .455, 0));
    add(solid, new T.PlaneGeometry(width + .6, depth + .6).rotateX(Math.PI / 2).translate(0, top, 0), 0x581f12);
    if (!level) for (let i = 0; i < 3; i++) {
      add(maps.steps, scaleUV(new T.BoxGeometry(doorWidth, .16, .42), 1, 1 / 6, (5 - i) / 6).translate(0, .42 - i * .16, front + .41 + i * .42));
    }

    // 橫向依實際距離取樣，縱向累加坡長，四面共用角點與戧脊軌跡。
    const segments = compact ? 10 : 16;
    const curve = t => base + rise * (.29 * t + .71 * t * t);
    const lift = t => curl * (1 - t) ** 4;
    const axis = new T.Vector3(1, 0, 0);
    function beam(a, b, size) {
      const dir = b.clone().sub(a);
      const length = dir.length();
      const mid = a.clone().lerp(b, .5);
      const g = scaleUV(new T.BoxGeometry(length + .08, size, size * .83), length / (size * 5.33));
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis, dir.normalize()));
      add(teal ? maps['ridge-teal'] : maps['ridge-gold'], g.translate(mid.x, mid.y, mid.z));
    }
    if (ridge) beam(new T.Vector3(-ridge, curve(1) + .18, 0), new T.Vector3(ridge, curve(1) + .18, 0), compact ? .34 : .58);
    function beast(px, py, pz, size) {
      const g = new T.PlaneGeometry(size, size * 1.25);
      if (px < 0) scaleUV(g, -1);
      add(maps.beast, g.translate(px, py + size * .55, pz));
    }
    if (peak) add(maps.finial, new T.PlaneGeometry(.64, 1.44).translate(0, curve(1) + .66, 0));
    if (!compact) for (const sign of [-1, 1]) beast(sign * ridge, curve(1) + .4, 0, 1.22);
    for (let side = 0; side < 4; side++) {
      const angle = side * Math.PI / 2;
      const end = side % 2;
      const cols = compact ? 24 : end ? 24 : 64;
      const positions = [];
      const coords = [];
      const indices = [];
      const stride = cols + 1;
      let distance = 0;
      let previous;
      for (let j = 0; j <= segments; j++) {
        const t = j / segments;
        const radius = run * (1 - t);
        const extent = radius + (end ? 0 : ridge);
        const outward = radius + (end ? ridge : 0);
        if (j) distance += Math.hypot(run / segments, curve(t) - curve(t - 1 / segments));
        for (let i = 0; i <= cols; i++) {
          const u = extent * (2 * i / cols - 1);
          const h = curve(t) + curl * Math.max(0, 1 - t - (extent - Math.abs(u)) / run) ** 4;
          positions.push(u, h, outward);
          coords.push(u * 24 / 128, distance * 24 / 128);
          const k = j * stride + i;
          if (i && j) {
            indices.push(k - stride - 1, k - stride, k - 1);
            if ((!peak && !end) || j < segments) indices.push(k - stride, k, k - 1);
          }
        }
        const point = new T.Vector3(extent, curve(t) + lift(t) + .1, outward).applyAxisAngle(new T.Vector3(0, 1, 0), angle);
        if (previous) beam(previous, point, compact ? .22 : .32);
        else if (!compact) beast(point.x, point.y + .1, point.z, .78);
        previous = point;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(coords, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      add(roof, g.rotateY(angle));
      const underside = indices.map((_, i) => indices[i - i % 3 + 2 - i % 3]);
      const edge = positions.slice(0, stride * 3);
      const shell = positions.map((v, i) => i % 3 === 1 ? v - .26 : v);
      const start = shell.length / 3;
      shell.push(...edge);
      for (let i = 1; i <= cols; i++) underside.push(i - 1, i, start + i, i - 1, start + i, start + i - 1);
      const bottom = new T.BufferGeometry();
      bottom.setAttribute('position', new T.Float32BufferAttribute(shell, 3));
      bottom.setAttribute('uv', new T.Float32BufferAttribute([...coords, ...coords.slice(0, stride * 2)], 2));
      bottom.setIndex(underside);
      bottom.computeVertexNormals();
      add(solid, bottom.rotateY(angle), 0x682714);
    }
    floor = base + .12;
  }
  tier(0, width, depth, height, rise, overhang);
  if (tower) {
    tier(1, 7.2, 2.5, 2.3, 1.22, 1.1);
    tier(2, 5.2, 2.35, 2.1, 2.36, .96);
  }

  // 先寫入最近表面的深度，再只混合該層。獸飾另以透明遮罩寫深度。
  const depths = [];
  const materials = [];
  function prepass(g, map = null) {
    const m = new T.MeshBasicMaterial({ map, alphaTest: map ? .5 : 0, transparent: true, colorWrite: false });
    const obj = new T.Mesh(g, m);
    // 共用合併後的深度網格投影，避免每種牆面各畫一次。
    obj.castShadow = true;
    obj.renderOrder = 5;
    group.add(obj);
  }
  for (const [key, parts] of batches) {
    const g = mergeGeometries(parts);
    const m = key === solid ? solid : new T.MeshStandardMaterial({ map: key });
    if (key === maps.marble) {
      m.color.setHex(0xffe2b9);
      m.emissive.setHex(0x61462e);
    }
    m.fog = false;
    const windows = key === wall || key === maps['tower-white'];
    if (windows || key === door) {
      m.emissiveMap = key;
      m.emissive.setRGB(.38, .28, .23);
    }
    if (windows) {
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          float windowLight = smoothstep(.4,.7,diffuseColor.g) * smoothstep(.36,.42,vMapUv.y) * (1.-smoothstep(.77,.81,vMapUv.y));
          totalEmissiveRadiance += opacity * windowLight * vec3(.21,.11,.025);
        `);
      };
    }
    if (m.map) {
      const compile = m.onBeforeCompile;
      m.onBeforeCompile = shader => {
        compile.call(m, shader);
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          diffuseColor.rgb = mix(vec3(.24,.15,.09), diffuseColor.rgb, .24 + .76 * opacity);
        `);
      };
      m.customProgramCacheKey = () => windows ? 'windows' : 'facade';
    }
    if (key === maps.beast || key === maps.finial) {
      // 輪廓已由深度遮罩裁切，淡化時保留獸飾與寶頂。
      m.alphaTest = .01;
      prepass(g, key);
    } else {
      const depthGeometry = new T.BufferGeometry();
      depthGeometry.setAttribute('position', g.attributes.position);
      depths.push(depthGeometry);
    }
    m.transparent = true;
    m.depthFunc = T.EqualDepth;
    m.depthWrite = false;
    materials.push(m);
    const obj = new T.Mesh(g, m);
    obj.renderOrder = 6;
    obj.receiveShadow = true;
    group.add(obj);
  }
  prepass(mergeGeometries(depths));
  const hall = { group, opacity: 1, update };
  function update(dt, player) {
    const hidden = player.z < z - front && player.z > z - 30 && Math.abs(player.x - x) <= span;
    hall.opacity = T.MathUtils.damp(hall.opacity, hidden ? .22 : 1, 9, dt);
    for (let i = 0; i < materials.length; i++) {
      materials[i].opacity = hall.opacity;
      materials[i].emissiveIntensity = hall.opacity;
    }
  }
  return hall;
}
