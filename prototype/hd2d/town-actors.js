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
  const batches = {};

  // 每格縮至顯示尺寸，只保留透明度，整張約 243 KiB。
  function readBodyAlpha(image, columns = 18) {
    try {
      const canvas = new OffscreenCanvas(columns * 48, 4 * 72);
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
    const alpha = slot.actionCol != null ? slot.batch.attackAlpha : slot.batch.bodyAlpha;
    if (!alpha) return Math.abs(dx) <= .6;
    const px = (slot.actionCol ?? slot.col) * 48 + Math.min(47, Math.floor((dx + 1) * 24));
    const py = slot.row * 72 + Math.min(71, Math.floor((3 - y) * 24));
    return alpha[py * (slot.actionCol != null ? 6 : 18) * 48 + px] >= 128;
  }

  // 同性別共用圖集，離場由場景統一釋放。
  function prepareBodies(batch, image) {
    let { bodies } = batch;
    if (bodies?.material.map.image === image) return;
    batch.bodyAlpha = readBodyAlpha(image);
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
    batch.bodies = bodies;
    bodies.count = 0;
    layers.push(bodies);
    scene.add(bodies);
  }

  // 場景離開時由 town-embed 統一回收，兩層護甲共用貼圖。
  const layers = [];
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const root = new T.Matrix4(), part = new T.Matrix4(), tint = new T.Color();
  let cape, shoulder, blade, halo, sparks, moving, ranked;
  const passes = [];
  // 本體與光效共用欄數，換圖時同步更新，保留原有實例緩衝區。
  const weaponCols = { value: 10 };
  const white = new T.Color();

  // 光暈、兩道光焰、星芒與滑光共用一批，粒子另用一批。
  function effects(dot) {
    const n = dot ? 30 : 320;
    const geo = new T.PlaneGeometry(1, 1);
    if (!dot) {
      geo.translate(0, 44 / 160, 0);
      geo.setAttribute('bodyY', new T.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    }
    if (!dot) geo.setAttribute('body', new T.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    geo.setAttribute('frame', new T.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    const mat = new T.MeshBasicMaterial({ transparent: true, depthWrite: false });
    mat.customProgramCacheKey = () => dot ? 'spark' : 'halo';
    mat.onBeforeCompile = shader => {
      if (!dot) shader.uniforms.weaponCols = weaponCols;
      const vars = 'varying vec3 vEffect;\n' + (dot ? '' : 'varying vec2 vBody;\n');
      shader.vertexShader = vars + (dot ? '' : 'uniform float weaponCols; attribute vec2 bodyY; attribute vec4 body;\n') + 'attribute vec4 frame;\n' + shader.vertexShader
        .replace('#include <project_vertex>', `
          #include <project_vertex>
          gl_Position.z -= frame.w * .000001 * gl_Position.w;
          vEffect = vec3(uv, frame.z);
          ${dot ? '' : `
            vMapUv = (frame.xy + clamp(uv, .003125, .996875)) / vec2(weaponCols, 16.);
            vBody = body.xy + mat2(body.zw, bodyY) * position.xy;
            vEffect.xy = frame.yw;
          `}
        `);
      shader.fragmentShader = vars + shader.fragmentShader.replace('#include <map_fragment>', dot ? `
        diffuseColor.a *= 1. - smoothstep(.32, .5, length(vEffect.xy - .5));
      ` : `
        vec4 pixel = texture2D(map, vMapUv);
        // 滑光只取遮罩，顏色由各武器的實例色提供。
        if (vEffect.x < 9.5) {
          float band = min(pixel.a / vEffect.z, 1.);
          diffuseColor.a *= .20 * band * band;
        } else {
          pixel.rgb /= max(pixel.a, .001);
          // 在轉入線性空間前略增色差，補償半透明疊色造成的褪色。
          float peak = max(max(pixel.r, pixel.g), pixel.b);
          pixel.rgb = clamp(mix(vec3(peak), pixel.rgb, 1.14), 0., 1.);
          diffuseColor *= sRGBTransferEOTF(pixel);
          diffuseColor.a *= vEffect.z;
        }
        // 線性後製目標上，以暗底疊亮色的亮度曲線近似畫布混色。直接輸出 sRGB 時略過。
        if ((vEffect.x < 9.5 || (vEffect.y > 0. && vEffect.x > 10.5 && vEffect.x < 14.5))
            && linearToOutputTexel(vec4(.25)).r < .3) {
          diffuseColor.a *= .4 + .6 * diffuseColor.a;
        }
        // 以角色局部座標近似肩臂與衣襬，邊緣柔化。
        vec2 d = (vBody - vec2(0., 33.)) / vec2(17., 29.);
        diffuseColor.a *= mix(.55, 1., smoothstep(.72, 1.15, dot(d, d)));
      `);
    };
    const mesh = new T.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    mesh.renderOrder = dot ? 3 : 2;
    mesh.count = 0;
    layers.push(mesh);
    scene.add(mesh);
    return mesh;
  }

  function layer(cols, rows, sword = false) {
    const geo = new T.PlaneGeometry(1, 1);
    if (sword) geo.translate(0, 44 / 128, 0);
    const armor = cols === 3 && rows === 2;
    geo.setAttribute('frame', new T.InstancedBufferAttribute(new Float32Array(256), 4));
    // 武器圖已畫好明暗，避免角色增亮、環境光與鏡面反射再次提亮。
    const mat = sword ? new T.MeshBasicMaterial({ alphaTest: .45, toneMapped: false })
      : new T.MeshStandardMaterial({ alphaTest: .45, color: material.color });
    mat.customProgramCacheKey = () => 'gear' + cols;
    // 攻擊圖與投影必須取同一格，深度材質只需套用圖集座標。
    const frameUV = shader => {
      // 格子右緣與下一格左緣共用座標，武器格號由實例直接提供。
      if (sword) {
        shader.uniforms.weaponCols = weaponCols;
        shader.vertexShader = 'uniform float weaponCols; flat out float vWeapon;\n' + shader.vertexShader;
        shader.fragmentShader = 'uniform float weaponCols; flat in float vWeapon;\n' + shader.fragmentShader;
      }
      shader.vertexShader = 'attribute vec4 frame;\n' + shader.vertexShader
        .replace('#include <uv_vertex>', `
          #include <uv_vertex>
          ${sword ? 'vWeapon = frame.x;' : ''}
          vec2 marginUV = ${sword ? 'vec2(0.)' : '.5 / vec2(144.,216.)'};
          if (frame.z < 0.) vMapUv.x = 1. - vMapUv.x;
          vMapUv = (frame.xy + clamp(vMapUv, marginUV, 1. - marginUV)) / vec2(${sword ? 'weaponCols' : cols + '.'}, ${rows}.);
        `);
    };
    mat.onBeforeCompile = shader => {
      frameUV(shader);
      shader.vertexShader = shader.vertexShader
        // 與站立身體同樣朝上受光，略過實例的揮劍旋轉與身體傾斜。
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.);')
        .replace('#include <project_vertex>', `
          #include <project_vertex>
          // 只偏移深度，斜視時仍共用腳底與握點。
          gl_Position.z -= frame.w * .000001 * gl_Position.w;
        `);
      if (sword) {
        // 正面揮擊時，沿視線把地下部分拉回地面，保留原有層距與前景遮擋。
        // 透視深度差與世界高度除以裁剪座標 w 成正比，逐像素截斷才不會拉動握點。
        shader.vertexShader = 'varying float vFloorDelta;\n' + shader.vertexShader
          .replace('#include <project_vertex>', `
            #include <project_vertex>
            float worldY = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).y;
            // 主城中央廣場石面高於草地，取廣場高度以涵蓋鋪面。
            const float floorY = .05;
            vFloorDelta = frame.z > 1. ? -.5 * projectionMatrix[3][2] * (worldY - floorY) / (cameraPosition.y - floorY) : 0.;
          `);
        shader.fragmentShader = 'varying float vFloorDelta;\n' + shader.fragmentShader
          .replace('#include <alphatest_fragment>', `
            #include <alphatest_fragment>
            gl_FragDepth = gl_FragCoord.z + min(vFloorDelta, 0.) * gl_FragCoord.w;
          `);
      }
      // 護甲依照二維染色公式，在轉入線性空間前套用灰階曲線與實例顏色。
      if (armor) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '');
      // 預乘後取樣，再還原顏色以免透明邊緣發黑。
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        ${sword ? `
          // 由實際圖高取得新舊格寬，為較粗的取樣層保留半像素。
          vec2 dims = vec2(textureSize(map, 0));
          vec2 px = vMapUv * dims;
          // 所有武器略取較清晰的層級，保留外框與刃面紋路。
          float lod = clamp(log2(max(length(dFdx(px)), length(dFdy(px)))) - .55, 0., 4.);
          vec2 pad = .5 * exp2(ceil(lod)) / dims;
          float edge = vWeapon / weaponCols;
          vec2 safeUV = clamp(vMapUv, vec2(edge, 0.) + pad, vec2(edge + 1. / weaponCols, 1.) - pad);
          vec4 gearPixel = textureLod(map, safeUV, lod);
        ` : 'vec4 gearPixel = texture2D(map, vMapUv);'}
        gearPixel.rgb /= max(gearPixel.a, .001);
        ${armor ? `
          #ifdef USE_COLOR
            gearPixel.rgb = vColor.rgb * pow(gearPixel.rgb, vec3(.74));
          #endif
        ` : ''}
        diffuseColor *= sRGBTransferEOTF(gearPixel);
        ${sword ? `
          // 線性後製仍會經過全畫面色調映射，僅補回暗部，保留純黑外框。
          if (linearToOutputTexel(vec4(.25)).r < .3) {
            vec3 c = diffuseColor.rgb;
            float peak = max(max(c.r, c.g), c.b);
            diffuseColor.rgb *= 1. + .55 * (1. - smoothstep(.04, .28, peak));
          }
        ` : ''}
      `);
    };
    const mesh = new T.InstancedMesh(geo, mat, 64);
    if (cols === 6 && rows === 4) {
      // 陰影通道會依可見材質重設深度材質的面向。
      mat.shadowSide = T.DoubleSide;
      mesh.castShadow = true;
      mesh.customDepthMaterial = new T.MeshDepthMaterial({
        alphaTest: mat.alphaTest, side: T.DoubleSide, depthPacking: T.RGBADepthPacking
      });
      mesh.customDepthMaterial.onBeforeCompile = frameUV;
    }
    mesh.frustumCulled = false;
    mesh.count = 0;
    layers.push(mesh);
    scene.add(mesh);
    return mesh;
  }

  function bind(mesh, image, size) {
    const old = mesh.material.map;
    if (old?.image === image) return;
    old?.dispose();
    const map = new T.Texture(image);
    map.minFilter = map.magFilter = T.LinearFilter;
    map.generateMipmaps = !!size;
    if (size) map.minFilter = T.LinearMipmapLinearFilter;
    map.premultiplyAlpha = true;
    map.needsUpdate = true;
    mesh.material.map = map;
    if (mesh.customDepthMaterial) mesh.customDepthMaterial.map = map;
  }

  function place(mesh, col, row, flip, depth, dx, dy, width, height, angle = 0, bodyScale = 0, twist = 0) {
    const index = mesh.count++;
    mesh.geometry.attributes.frame.setXYZW(index, col, row, flip, depth);
    part.makeRotationZ(angle).scale(point.set(width, height, 1)).setPosition(dx, dy, 0);
    // 光焰先繞握點旋轉，再沿武器的兩軸縮放。
    if (twist) {
      const e = part.elements, c = Math.cos(twist), s = Math.sin(twist);
      const a = e[0], b = e[1];
      e[0] = a*c + e[4]*s;
      e[1] = b*c + e[5]*s;
      e[4] = e[4]*c - a*s;
      e[5] = e[5]*c - b*s;
    }
    if (mesh === halo) {
      // 圖集倒序，最下十列為滑光，其餘實例保留圖集原色。
      mesh.setColorAt(index, row < 10 ? tint : white);
      const { body, bodyY } = mesh.geometry.attributes;
      bodyY.setXY(index, bodyScale ? part.elements[4] / bodyScale : 0, bodyScale ? part.elements[5] / bodyScale : 0);
      if (bodyScale) body.setXYZW(index, dx / bodyScale, dy / bodyScale,
        part.elements[0] / bodyScale, part.elements[1] / bodyScale);
      else body.setXYZW(index, 0, -72, 0, 0);
    }
    mesh.setMatrixAt(index, part.premultiply(root));
  }

  function legacyFit(kind) {
    const baseKind = kind.split(':', 1)[0];
    const skin = baseKind.length === 7 ? baseKind[0] + baseKind[6] : '';
    const width = skin === 'm6' ? 1.15 : skin === 'f2' ? .93 : 1;
    const offset = skin === 'm6' ? -1 : skin === 'f2' ? 3 : 0;
    return { width, offset };
  }

  function dress(actor, looks, dir, col, state) {
    if (!looks?.gearParts || !looks.gearPose) return;
    const { kind, armor, weapon } = looks.gearParts(actor.lk, !!actor.hd25, actor.gv);
    if (!armor && !weapon) return;
    // 女角背面的長髮蓋住裝備，背劍在肩甲與披風前方。
    const hair = dir === 'u' && kind.startsWith('hd25f');
    const back = looks.gearPose(kind, dir, col, null);
    const scale = actor.height / 72;
    if (armor) {
      cape ||= layer(3, 2);
      shoulder ||= layer(3, 2);
      bind(cape, armor.image);
      shoulder.material.map = cape.material.map;
      // 與二維肩甲的造型修正一致，起伏取自背劍錨點。
      const { width, offset } = looks.gearFit?.(kind) ?? legacyFit(kind);
      const bob = back.y - looks.gearPose(kind, dir, 0, null).y;
      const column = dir === 'u' ? 2 : dir === 'd' ? 0 : 1;
      const flip = dir === 'r' ? -1 : 1;
      const y = (35 - offset - bob) * scale;
      tint.set(armor.tint).convertLinearToSRGB();
      cape.setColorAt(cape.count, tint);
      shoulder.setColorAt(shoulder.count, tint);
      place(cape, column, 1, flip, hair ? -3 : dir === 'u' ? 1 : -2, 0, y, 48 * width * scale, actor.height);
      place(shoulder, column, 0, flip, hair ? -2 : dir === 'u' ? 2 : 1, 0, y, 48 * width * scale, actor.height);
    }
    if (weapon) {
      weaponCols.value = weapon.cols === 13 ? 13 : 10;
      blade ||= layer(weaponCols.value, 1, true);
      bind(blade, weapon.image, weapon.size || 128);
      // 主城沒有手鞭，揮擊期間背鞭與光暈仍共用背負姿勢。
      const armed = !actor.cast && actor.swing?.armed;
      const pose = weapon.cell !== 6 && armed
        ? looks.gearPose(kind, dir, reduced?.matches ? 0 : col,
          reduced?.matches ? .5 : actor.swing.progress, weapon.cell) : back;
      const u = scale * pose.scale;
      const depth = pose.front && !(hair && pose === back) ? 3 : -1;
      const x = pose.x * scale, y = -pose.y * scale, angle = -pose.rot;
      const cell = pose.cell ?? weapon.cell;
      const sx = pose.width ?? 1, sy = pose.height ?? 1;
      const { glow, aura, star, flow, q } = weapon;
      // 翻面欄位的正值皆不翻面，僅用 2 標記正面手持揮擊。
      const frontSwing = dir === 'd' && pose !== back;
      place(blade, cell, 0, frontSwing ? 2 : 1, depth, x, y, 128 * u * sx, 128 * u * sy, angle);
      if (!glow || !u) return;
      halo ||= effects(false);
      bind(halo, glow.image);
      const { time, me, players } = state;
      const animated = flow && (moving ??= looks.gearMotion());
      const w = 160 * u * sx, h = 160 * u * sy;
      const row = animated ? (aura ? 1 : 2) : glow.row;
      const bodyScale = depth > 0 && row > 0 ? scale : 0;
      place(halo, cell, 15 - row, 1, depth - .5, x, y, w, h, angle, bodyScale);
      if (!animated) return;
      if (aura) for (let pass = 0; pass < 2; pass++) {
        const key = q * 2 + pass;
        const sample = passes[key] ||= looks.auraSample(q, time, pass);
        const uniform = sx === sy;
        place(halo, cell, 15 - aura.row, sample.alpha, depth - .5, x, y, w * sample.scale, h * sample.scale,
          uniform ? angle - sample.rot : angle, bodyScale, uniform ? 0 : -sample.rot);
      }
      if (star) place(halo, cell, 15 - star.row, looks.starAlpha(time), depth - .5, x, y, w, h, angle);
      tint.set(weapon.accent).lerp(white, .14);
      // 滑光借用透明度欄位傳入 skillfx.js 烘製遮罩時的峰值。
      const flowPeak = cell === 2 || cell === 7 || cell === 9 ? .21 : .46;
      place(halo, cell, 15 - looks.flowFrame(time), flowPeak, depth + .5, x, y, w, h, angle);
      if (q !== 4) return;
      // 主城清單是陣列，排名介面以字串索引識別遠端玩家。
      if (!ranked) {
        looks.rankGear(players, 'self', me.x, me.y);
        ranked = true;
      }
      const name = actor === me ? 'self' : String(players.indexOf(actor));
      const c = Math.cos(angle) * u, s = Math.sin(angle) * u;
      looks.gearParticles(name, 'self', time, p => {
        sparks ||= effects(true);
        const d = 2 * p.r * u;
        sparks.setColorAt(sparks.count, tint.set(weapon.accent));
        place(sparks, 0, 0, 1, depth + .5, x + c*p.x*sx + s*p.y*sy, y + s*p.x*sx - c*p.y*sy, d*sx, d*sy, sx === sy ? 0 : angle);
      });
    }
  }

  function actionFrame(motion, cast) {
    if (cast?.hold) return 1;
    if (reduced?.matches) return 3;
    const ms = motion.progress * (cast ? 460 : 420);
    if (cast) return ms < 45 ? 0 : ms < 120 ? 1 : ms < 205 ? 2 : ms < 345 ? 3 : ms < 410 ? 4 : 5;
    return ms < 40 ? 0 : ms < 100 ? 1 : ms < 160 ? 2 : ms < 250 ? 3 : ms < 340 ? 4 : 5;
  }

  function update(dt, state, camera) {
    const { me, players, time } = state;
    moving = undefined;
    ranked = false;
    passes.fill(null);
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
    for (const mesh of layers) mesh.count = 0;
    let n = 0, dirty = false;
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
      const motion = actor.cast || actor.swing;
      const dir = motion?.dir || actor.f || 'd';
      const looks = actor.gv || motion ? (typeof Looks !== 'undefined' ? Looks : globalThis.Looks) : null;
      if (refresh || changed || (!hd && (actor.gv || motion || slot.geared) &&
          (slot.dir !== dir || slot.gv !== actor.gv))) {
        if (!hd && (actor.gv || motion || slot.geared)) {
          const now = performance.now();
          if (!slot.ready || Math.hypot(x - slot.lastX, z - slot.lastZ) > .25 * TILE / 32) slot.move = now;
          slot.lastX = x;
          slot.lastZ = z;
          slot.col = now - slot.move < 140 ? Math.floor(now / 125) % 4 : 4 + Math.floor(now / 500) % 2;
          slot.dir = dir;
          slot.gv = actor.gv;
        }
        slot.geared = !!(actor.gv || motion);
        ctx.save();
        ctx.beginPath();
        ctx.rect(slot.left, slot.top, w, h);
        ctx.clip();
        ctx.clearRect(slot.left, slot.top, w, h);
        drawActor(ctx, !hd && dir !== actor.f && motion ? { ...actor, f: dir } : actor, slot.left + w / 2, slot.top + foot, time);
        ctx.restore();
        slot.ready = true;
        slot.image = image;
        dirty = true;
      }
      if (!slot.ready) continue;
      slot.used = true;
      let spriteZ = z;
      slot.actionCol = null;
      slot.lean = slot.lift = 0;
      if (actor.gv || motion) root.makeTranslation(x, 0, z);
      if (hd) {
        const sex = hd.sex === 'f' ? 'f' : 'm';
        const batch = batches[sex] ||= {};
        slot.batch = batch;
        prepareBodies(batch, image);
        const bodies = batch.bodies;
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
        slot.row = rows[dir] ?? 0;
        slot.bottom = -3 * hd.foot / hd.ch;
        const attack = motion && ('attack' in hd ? hd.attack : sex === 'm' && looks?.attackSheet?.());
        if (attack) {
          const attacks = batch.attacks ||= layer(6, 4);
          if (attacks.material.map?.image !== attack) batch.attackAlpha = readBodyAlpha(attack, 6);
          bind(attacks, attack);
          slot.actionCol = actionFrame(motion, actor.cast);
          place(attacks, slot.actionCol, 3 - slot.row, 1, 0, 0, slot.bottom + 1.5, 2, 3);
        } else {
          bodies.geometry.attributes.cell.setXY(bodies.count, col, 3 - slot.row);
          bodies.setMatrixAt(bodies.count++, matrix.makeTranslation(x, slot.bottom + 1.5, z));
        }
        spriteZ += actor.f === 'l' || actor.f === 'r' ? -.01 : .01;
      } else if (motion && !reduced?.matches) {
        const drive = actor.cast?.hold ? motion.progress : Math.sin(Math.PI * motion.progress);
        slot.lean = (dir === 'l' ? -1 : dir === 'r' ? 1 : 0) * .11 * drive;
        slot.lift = (dir === 'u' ? 1 : dir === 'd' ? -1 : 0) * .09 * drive;
        root.elements[4] = slot.lean;
        root.elements[13] = slot.lift;
      }
      if (actor.gv) dress(actor, looks, dir, slot.col, state);
      slot.x = x;
      slot.z = z;
      cells.setXY(n, j % 8, 7 - Math.floor(j / 8));
      sprites.setMatrixAt(n, !hd && motion ? root : matrix.makeTranslation(x, 0, spriteZ));
      shadows.setMatrixAt(n, matrix.makeTranslation(x, world.shadowHeight, z));
      n++;
    }
    for (const mesh of layers) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      const attributes = mesh.geometry.attributes;
      (attributes.frame ?? attributes.cell).needsUpdate = true;
      if (attributes.body) attributes.body.needsUpdate = attributes.bodyY.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (dirty) texture.needsUpdate = true;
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
      if (!slot.image) {
        point.y -= slot.lift;
        point.x -= slot.lean * point.y;
      }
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
