import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const defaults = {
  enabled: true,
  dof: true,
  tilt: true,
  bloom: true,
  vignette: true,
  blur: 0.009,
  focusRange: 4,
  band: 0.35,
  strength: 0.1,
  radius: 0.6,
  threshold: 0.8,
  darkness: 0.25,
  saturation: 1.05,
  warmth: 0.012,
};

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const lensShader = `
  varying vec2 vUv;
  uniform sampler2D tDiffuse, depthMap;
  uniform vec2 resolution, clipPlanes, focus;
  uniform float focusRange, band, maxRadius;
  uniform bool dof, tilt;

  float radiusAt(vec2 p) {
    float amount = 0.0;
    if (dof) {
      // 透視深度為一時，分母仍是近裁切距離。
      float z = texture2D(depthMap, p).r;
      float distanceZ = clipPlanes.x * clipPlanes.y / mix(clipPlanes.y, clipPlanes.x, z);
      amount = smoothstep(0.0, 14.0, abs(distanceZ - focus.x) - focusRange);
    }
    if (tilt) {
      // 以胸口的投影高度為清晰帶中心。
      float offsetY = abs(p.y - focus.y) - band * 0.5;
      amount = max(amount, smoothstep(0.0, max(0.01, 0.5 - band * 0.5), offsetY));
    }
    return amount * maxRadius;
  }

  void main() {
    vec4 center = texture2D(tDiffuse, vUv);
    float radius = radiusAt(vUv);
    if (radius < 0.5) {
      gl_FragColor = center;
      return;
    }

    vec3 sum = center.rgb;
    float total = 1.0;
    vec2 dir = vec2(1.0, 0.0);
    // 黃金角螺旋取樣，顏色與深度對齊同一像素，避免跨輪廓插值。
    for (int i = 0; i < 32; ++i) {
      float r = radius * sqrt((float(i) + 0.5) / 32.0);
      vec2 p = vUv + floor(dir * r + 0.5) / resolution;
      float sourceRadius = radiusAt(p);
      // 只有模糊圓能覆蓋中心的樣本才參與混色。
      float weight = smoothstep(0.5, 1.0, sourceRadius)
                   * smoothstep(r - 0.5, r + 0.5, sourceRadius);
      sum += texture2D(tDiffuse, p).rgb * weight;
      total += weight;
      dir = mat2(-0.737369, 0.675490, -0.675490, -0.737369) * dir;
    }
    gl_FragColor = vec4(sum / total, center.a);
  }
`;

const finishShader = `
  varying vec2 vUv;
  uniform sampler2D tDiffuse;
  uniform float darkness, saturation, warmth;
  void main() {
    // 輸入已轉為螢幕色彩，只做輕微調色與暗角。
    vec4 color = texture2D(tDiffuse, vUv);
    float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 rgb = mix(vec3(luma), color.rgb, saturation);
    rgb *= vec3(1.0 + warmth, 1.0, 1.0 - warmth);
    vec2 edge = vUv * 2.0 - 1.0;
    rgb *= 1.0 - darkness * smoothstep(0.2, 2.0, dot(edge, edge));
    gl_FragColor = vec4(rgb, color.a);
  }
`;

export function createPostFX(renderer, scene, camera, overrides = {}, panel = true) {
  const preset = { ...defaults, ...overrides };
  const settings = { ...preset };
  const updatePanel = panel ? createPanel(settings, preset) : null;
  const point = new THREE.Vector3();
  let target = null;

  // 共用原場景的深度測試，保留樹葉與角色的透明裁切。
  const source = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: 4,
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const linear = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const display = linear.clone();
  const lens = new ShaderPass({
    vertexShader,
    fragmentShader: lensShader,
    uniforms: {
      tDiffuse: { value: null },
      depthMap: { value: null },
      resolution: { value: new THREE.Vector2() },
      clipPlanes: { value: new THREE.Vector2() },
      focus: { value: new THREE.Vector2(26, 0.5) },
      focusRange: { value: 0 },
      band: { value: 0 },
      maxRadius: { value: 0 },
      dof: { value: true },
      tilt: { value: true },
    },
  });
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), settings.strength,
    settings.radius, settings.threshold);
  const output = new OutputPass();
  const finish = new ShaderPass({
    vertexShader,
    fragmentShader: finishShader,
    uniforms: {
      tDiffuse: { value: null },
      darkness: { value: 0 },
      saturation: { value: 1 },
      warmth: { value: 0 },
    },
  });
  finish.renderToScreen = true;
  const u = lens.uniforms;
  u.depthMap.value = source.depthTexture;

  function setSize(w, h) {
    const ratio = renderer.getPixelRatio();
    const width = Math.max(1, Math.floor(w * ratio));
    const height = Math.max(1, Math.floor(h * ratio));
    // 三維渲染目標的 setSize 會在尺寸改變時釋放舊的顯示卡資源。
    source.setSize(width, height);
    linear.setSize(width, height);
    display.setSize(width, height);
    bloom.setSize(width, height);
    u.resolution.value.set(width, height);
  }

  function setFocus(object) {
    target = object;
  }

  function render(dt) {
    updatePanel?.();
    const s = settings;
    if (!s.enabled || !(s.dof || s.tilt || s.bloom || s.vignette)) {
      renderer.render(scene, camera);
      return;
    }

    renderer.setRenderTarget(source);
    renderer.render(scene, camera);
    const useLens = s.dof || s.tilt || s.bloom;
    if (useLens) {
      if (target) {
        target.getWorldPosition(point);
        point.y += 1;
        point.applyMatrix4(camera.matrixWorldInverse);
        const depth = Math.max(camera.near, -point.z);
        point.z = -depth;
        point.applyMatrix4(camera.projectionMatrix);
        u.focus.value.set(depth, point.y * 0.5 + 0.5);
      }
      u.clipPlanes.value.set(camera.near, camera.far);
      u.dof.value = s.dof;
      u.tilt.value = s.tilt;
      u.focusRange.value = s.focusRange;
      u.band.value = s.band;
      u.maxRadius.value = s.blur * source.height;
      lens.render(renderer, linear, source, dt);
    }

    // 柔光直接疊回線性顏色，最後只由 OutputPass 做一次色調映射。
    if (s.bloom && s.strength > 0) {
      bloom.strength = s.strength;
      bloom.radius = s.radius;
      bloom.threshold = s.threshold;
      bloom.render(renderer, display, linear, dt, false);
    }
    output.render(renderer, display, useLens ? linear : source, dt);
    finish.uniforms.darkness.value = s.vignette ? s.darkness : 0;
    finish.uniforms.saturation.value = s.saturation;
    finish.uniforms.warmth.value = s.warmth;
    finish.render(renderer, null, display, dt);
  }

  const size = renderer.getSize(new THREE.Vector2());
  setSize(size.x, size.y);
  function dispose() {
    for (const resource of [source, linear, display, lens, bloom, output, finish]) resource.dispose();
  }
  return { dispose, render, setSize, setFocus, settings };
}

function createPanel(settings, preset) {
  const panel = document.createElement('details');
  panel.open = true;
  panel.id = 'hd2d-fx';
  panel.innerHTML = `
    <style>
      #hd2d-fx {
        position: fixed;
        top: 12px;
        right: 12px;
        width: min(240px, 82vw);
        max-height: calc(100vh - 24px);
        overflow: auto;
        box-sizing: border-box;
        padding: 10px 14px;
        border: 1px solid #ffffff30;
        border-radius: 10px;
        background: #101a1ce0;
        color: #f4f1dd;
        font: 13px/1.7 sans-serif;
        font-variant-numeric: tabular-nums;
        accent-color: #efc780;
      }
      #hd2d-fx summary { cursor: pointer; font-weight: bold; }
      #hd2d-fx span, #hd2d-fx output { float: right; color: #efc780; }
      #hd2d-fx label { display: block; cursor: pointer; }
      #hd2d-fx section { display: grid; grid-template-columns: 1fr 1fr; }
      #hd2d-fx input { vertical-align: middle; cursor: pointer; }
      #hd2d-fx input[type=range] { display: block; width: 100%; margin: 0 0 6px; }
      #hd2d-fx button {
        width: 100%;
        margin-top: 6px;
        padding: 5px;
        border: 1px solid #ffffff36;
        border-radius: 5px;
        color: inherit;
        background: #ffffff12;
        cursor: pointer;
      }
    </style>
    <summary>畫面調整<span>— FPS</span></summary>
    <section></section>
    <button type="button">恢復預設</button>
  `;
  document.body.appendChild(panel);
  const fps = panel.querySelector('span');
  const switches = panel.querySelector('section');
  const reset = panel.querySelector('button');
  const refresh = [];

  function sync() {
    for (const update of refresh) {
      update();
    }
  }

  for (const [key, title] of [
    ['enabled', '後製效果（B）'],
    ['dof', '景深'],
    ['tilt', '移軸'],
    ['bloom', '柔光'],
    ['vignette', '暗角'],
  ]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    label.append(input, title);
    if (key === 'enabled') {
      panel.insertBefore(label, switches);
    } else {
      switches.appendChild(label);
    }
    input.addEventListener('change', () => {
      settings[key] = input.checked;
      input.blur();
    });
    refresh.push(() => {
      input.checked = settings[key];
    });
  }

  for (const [key, title, max, step, percent] of [
    ['blur', '模糊強度', 0.025, 0.001, true],
    ['focusRange', '清晰範圍', 12, 0.1],
    ['band', '移軸清晰帶寬度', 1, 0.01, true],
    ['strength', '柔光強度', 1, 0.01],
    ['threshold', '柔光門檻', 3, 0.01],
    ['darkness', '暗角強度', 1, 0.01],
  ]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const value = document.createElement('output');
    Object.assign(input, { type: 'range', min: 0, max, step });
    label.append(title, value, input);
    panel.insertBefore(label, reset);
    function update() {
      const current = settings[key];
      input.value = current;
      value.value = percent ? (current * 100).toFixed(1) + '%' : current.toFixed(2);
    }
    refresh.push(update);
    input.addEventListener('input', () => {
      settings[key] = input.valueAsNumber;
      update();
    });
    input.addEventListener('pointerup', () => input.blur());
  }

  reset.addEventListener('click', () => {
    Object.assign(settings, preset);
    sync();
    reset.blur();
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyB' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      settings.enabled = !settings.enabled;
      sync();
    }
  });
  sync();

  let start = performance.now();
  let frames = 0;
  return function updatePanel() {
    frames++;
    const now = performance.now();
    if (now - start >= 500) {
      fps.textContent = Math.round(frames * 1000 / (now - start)) + ' FPS';
      frames = 0;
      start = now;
      sync();
    }
  };
}
