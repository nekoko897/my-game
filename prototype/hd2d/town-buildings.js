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
  const indigo = options.hue === 'indigo';
  const upper = maps[indigo ? 'tower-red' : 'tower-white'];
  const teal = tower || pavilion || options.hue === 'teal';
  const compact = teal || wall === maps['bay-shop'];
  const span = width / 2 + overhang;
  const front = depth / 2;
  let floor = .5;
  function tier(level, width, depth, height, rise, overhang) {
    const peak = level === (indigo ? 3 : 2);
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
        add(upper, scaleUV(new T.PlaneGeometry(w, height), repeat).translate(0, floor + height / 2, d).rotateY(angle));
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
    const segments = compact ? 6 : 9;
    const curve = t => base + rise * (.29 * t + .71 * t * t);
    const lift = t => curl * (1 - t) ** 4;
    const axis = new T.Vector3(1, 0, 0);
    function beam(a, b, size) {
      const dir = b.clone().sub(a);
      const length = dir.length();
      const mid = a.clone().lerp(b, .5);
      const g = scaleUV(new T.BoxGeometry(length + .08, size, size * .83), length / (size * 5.33));
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis, dir.normalize()));
      add(options.ridgeMap, g.translate(mid.x, mid.y, mid.z));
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
      const cols = compact ? 14 : end ? 16 : 32;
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
  if (indigo) {
    tier(1, 9.6, 2.6, 2.3, 1.3, 1.2);
    tier(2, 7.4, 2.5, 2.2, 1.2, 1.1);
    tier(3, 5.2, 2.35, 2.1, 2.2, .96);
  } else if (tower) {
    tier(1, 7.2, 2.5, 2.3, 1.22, 1.1);
    tier(2, 5.2, 2.35, 2.1, 2.36, .96);
  }

  // 每棟建築共用一張圖集，四周延伸紋理以保留重複鋪瓦的接縫。
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const parts = [];
  let index = 0;
  for (const [key, geometries] of batches) {
    const g = mergeGeometries(geometries);
    const x = index % 4 * 256 + 32;
    const y = Math.floor(index / 4) * 256 + 32;
    index++;
    if (key === solid) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x-32,y-32,256,256);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x-32,y-32,256,256);
      ctx.clip();
      for (const dx of [-192,0,192]) {
        for (const dy of [-192,0,192]) ctx.drawImage(key.image,x+dx,y+dy,192,192);
      }
      ctx.restore();
    }
    const kind = key === wall || key === upper ? 1 : key === door ? 2 :
      key === maps.marble ? 3 : key === options.ridgeMap ? 4 : key === maps.finial || key === maps.beast ? 5 : 0;
    const count = g.attributes.position.count;
    const region = new T.BufferAttribute(new Float32Array(count*3),3);
    for (let i = 0; i < count; i++) region.setXYZ(i,x/1024,1-(y+192)/1024,kind);
    g.setAttribute('region',region);
    if (key !== solid) g.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3).fill(1),3));
    parts.push(g);
  }
  const geometry = mergeGeometries(parts);
  const atlas = new T.CanvasTexture(canvas);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 4;
  const shadowWeight = { value: 1 };
  function sample(shader) {
    shader.vertexShader = 'attribute vec3 region; varying vec3 slot;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      slot = region;
    `);
    shader.fragmentShader = 'varying vec3 slot;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 coord = slot.xy + fract(vMapUv)*.1875;
      vec4 paint = textureGrad(map,coord,dFdx(vMapUv)*.1875,dFdy(vMapUv)*.1875);
      if (slot.z > 4.5 && paint.a < .5) discard;
      diffuseColor.rgb *= paint.rgb;
    `);
  }
  // 先寫入最近的表面，避免淡化時背牆和屋頂重複混色。
  const depthMaterial = new T.MeshBasicMaterial({ map: atlas, transparent: true, colorWrite: false });
  depthMaterial.onBeforeCompile = sample;
  const mask = new T.Mesh(geometry,depthMaterial);

  mask.castShadow = true;
  mask.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: atlas });
  mask.customDepthMaterial.onBeforeCompile = shader => {
    sample(shader);
    shader.uniforms.shadowWeight = shadowWeight;
    shader.fragmentShader = 'uniform float shadowWeight;\n' + shader.fragmentShader.replace('#include <alphatest_fragment>', `
      float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      if (noise > shadowWeight) discard;
    `);
  };
  group.add(mask);
  const material = new T.MeshStandardMaterial({
    map: atlas, vertexColors: true, transparent: true, fog: false, depthFunc: T.EqualDepth, depthWrite: false
  });
  material.customProgramCacheKey = () => indigo ? 'indigo' : 'hall';
  material.onBeforeCompile = shader => {
    sample(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (slot.z > .5 && slot.z < 2.5) {
        outgoingLight += opacity*paint.rgb*vec3(.38,.28,.23);
        if (slot.z < 1.5) {
          float glow = smoothstep(.4,.7,paint.g)*smoothstep(.36,.42,vMapUv.y)*(1.-smoothstep(.77,.81,vMapUv.y));
          outgoingLight += opacity*glow*${indigo ? 'vec3(.65,.085,.012)' : 'vec3(.21,.11,.025)'};
        }
      } else if (slot.z > 3.5) {
        float gold = dot(outgoingLight + paint.rgb, vec3(.45,.45,.1));
        outgoingLight = min(gold * 1.65, 1.) * vec3(1.22,.42,.064);
      } else if (slot.z > 2.5) {
        outgoingLight = outgoingLight*vec3(1.,.76,.49)+vec3(.118,.061,.027);
      }
      #include <opaque_fragment>
    `);
  };
  const facade = new T.Mesh(geometry,material);

  facade.receiveShadow = true;
  group.add(facade);
  function setOrder(order) {
    mask.renderOrder = order;
    facade.renderOrder = order + 1;
  }
  geometry.computeBoundingBox();
  const hall = { group, geometry, opacity: 1, update, setOrder };
  function update(dt, player) {
    const hidden = player.z < z - front && player.z > z - 30 && Math.abs(player.x - x) <= span;
    const near = 1 - T.MathUtils.smoothstep(z - front - player.z, 2, 6);
    const target = hidden ? .22 * near : 1;
    hall.opacity = T.MathUtils.damp(hall.opacity, target, 9, dt);
    if (target === 0 && hall.opacity < .001) hall.opacity = 0;
    mask.visible = hall.opacity > 0;
    facade.visible = mask.visible;
    material.opacity = hall.opacity;
    shadowWeight.value = hall.opacity < .22 ? .35 * hall.opacity / .22 : .35 + .65 * (hall.opacity-.22)/.78;
  }
  return hall;
}
