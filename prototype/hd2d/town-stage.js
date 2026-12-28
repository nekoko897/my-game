import * as THREE from 'three';
import { worldToTile } from './town.js';
import { createPostFX } from './postfx.js';

export function createStage(canvas, panel = false) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, canvas });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;


  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffdfbc);
  scene.fog = new THREE.Fog(0xffd4ac, 61, 140);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 260);
  camera.position.set(0, 22, 34);
  camera.lookAt(0, 1.5, 0);

  const hemisphereLight = new THREE.HemisphereLight(0xd4e5ff, 0x998895, 1.18);
  scene.add(hemisphereLight);

  const sunLight = new THREE.DirectionalLight(0xffcd91, 3.97);
  sunLight.position.set(-23, 22, 16.5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -26;
  sunLight.shadow.camera.right = 26;
  sunLight.shadow.camera.top = 26;
  sunLight.shadow.camera.bottom = -26;
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 135;
  sunLight.shadow.camera.updateProjectionMatrix();
  // 以光源的水平與垂直軸計算陰影貼圖的像素位置。
  const lightOffset = sunLight.position.clone().multiplyScalar(2);
  const shadowRight = new THREE.Vector3().crossVectors(sunLight.up, lightOffset).normalize();
  const shadowUp = new THREE.Vector3().crossVectors(lightOffset, shadowRight).normalize();
  let shadowStep = 52 / sunLight.shadow.mapSize.x;
  sunLight.shadow.bias = -0.0002;
  scene.add(sunLight);

  // 將天空和雲頂的亮度留在柔光門檻下，避免亮色向屋脊擴散。
  const postfx = createPostFX(renderer, scene, camera, {
    blur: 0.004, focusRange: 8, band: 0.54, strength: 0.075, warmth: 0.002,
    radius: 0.16, threshold: 2.25, saturation: 1.09, darkness: 0.18
  }, panel);
  const cameraOffset = camera.position.clone();
  const cameraLookOffset = new THREE.Vector3(0, 1.5, 0);
  const followTarget = new THREE.Vector3();
  const viewTile = {};
  const lookPoint = new THREE.Vector3();
  scene.add(sunLight.target);


  let cssHeight = 1;
  const projected = new THREE.Vector3();

  function size(width, height, ratio) {
    cssHeight = height;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    postfx.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function quality(low, medium = false, lite = false) {
    const shadow = sunLight.shadow;
    const pixels = low ? 1024 : lite ? 1536 : 2048;
    if (shadow.mapSize.x !== pixels) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(pixels, pixels);
      shadowStep = 2 * shadow.camera.right / pixels;
    }
    Object.assign(postfx.settings, {
      enabled: !low, dof: !low && !medium, tilt: !low && !medium,
      bloom: !low && !lite, vignette: !low
    });
    scene.traverse(object => {
      if (!object.isPoints) return;
      const count = object.geometry.attributes.position.count;
      object.geometry.setDrawRange(0, low ? Math.floor(count / 2) : count);
    });
  }

  let scale = 1;
  let sky;
  function setZoom(z) {
    if (!Number.isFinite(z)) return;
    const next = 1 / Math.min(1.8, Math.max(.75, z));
    if (scale === next) return;
    scale = next;
    // 城鎮沒有硬性鏡頭邊界。擴大雲海底板與遠裁切面，避免廣角畫面露出底板邊緣。
    const spread = Math.max(1, scale);
    if (!sky) {
      for (let i = 0; i < scene.children.length; i++) {
        const child = scene.children[i];
        if (child.material?.isShaderMaterial && child.geometry?.parameters?.width === 520 &&
            child.position.y === -22) {
          sky = child;
          break;
        }
      }
    }
    if (sky) sky.scale.set(spread, spread, 1);
    camera.far = 260 * spread;
    camera.updateProjectionMatrix();
    const shadow = sunLight.shadow;
    const extent = 26 * Math.max(1, scale);
    shadow.camera.left = shadow.camera.bottom = -extent;
    shadow.camera.right = shadow.camera.top = extent;
    shadow.camera.updateProjectionMatrix();
    shadowStep = 2 * extent / shadow.mapSize.x;
  }

  const sight = new THREE.Vector3();
  const baseDistance = cameraOffset.distanceTo(cameraLookOffset);
  let framing = 0;
  function follow(dt, world, position, snap, goal, inset, actorHeight) {
    if (snap) followTarget.copy(position);
    followTarget.lerp(position, 1 - Math.exp(-6 * dt));
    worldToTile(followTarget.x, followTarget.z, viewTile);
    const smooth = THREE.MathUtils.smoothstep;
    const square = (1 - smooth(Math.abs(viewTile.x - 37.5), 5, 13))
      * smooth(viewTile.y, 18, 25) * (1 - smooth(viewTile.y, 32, 39));
    framing = square;
    let zoom = .12 * square;
    lookPoint.copy(followTarget).add(cameraLookOffset);
    lookPoint.y += 2 * square;
    lookPoint.z -= 9.5 * square;
    for (let i = 0; i < world.buildings.length; i++) {
      const building = world.buildings[i];
      const c = building.camera;
      if (!c) continue;
      const horizontal = smooth(c[0] - Math.abs(viewTile.x - building.column), 0, 5);
      const weight = horizontal * smooth(viewTile.y, c[1], c[2]) * (1 - smooth(viewTile.y, c[3], c[4]));
      framing = Math.min(1, framing + weight);
      zoom += weight * c[5];
      lookPoint.y += weight * c[6];
      lookPoint.z -= weight * c[7];
    }
    // 只有嵌入模式會依介面遮住的比例減少鏡頭往北看的幅度。
    if (inset !== undefined) {
      const covered = Math.min(1, inset / cssHeight);
      const portrait = 1 - smooth(camera.aspect, .5, 1);
      const north = Math.max(0, 1 - 1.45 * covered);
      lookPoint.z = THREE.MathUtils.lerp(followTarget.z, lookPoint.z, north);
      lookPoint.y = THREE.MathUtils.lerp(followTarget.y + cameraLookOffset.y, lookPoint.y, north);
      // 直向畫面拉遠以保留左右視野，廣場則盡量保留大殿屋簷。
      zoom += Math.max(.42 * portrait * (1 + zoom), .29 * framing * Math.min(1, covered * 5));
      // 橫向手機展開聊天欄時再拉遠，替頭頂和名字留空間。
      zoom += .25 * smooth(covered, .5, .63) * (1 + zoom);
    }
    // 以腳底為縮放中心，保留原構圖及跟隨時的畫面偏移。
    const distance = (1 + zoom) * scale;
    if (scale !== 1) lookPoint.lerp(position, 1 - scale);
    camera.position.copy(lookPoint).addScaledVector(cameraOffset, distance);
    camera.position.addScaledVector(cameraLookOffset, -distance);
    let retreat = 0;
    if (scale < 1) {
      // 靠近高塔時沿腳底視線退到屋頂外，注視點同步平移以維持俯角與距離。
      sight.subVectors(camera.position, position);
      for (let i = 0; i < world.buildings.length; i++) {
        const building = world.buildings[i];
        const origin = building.group.position;
        const box = building.geometry.boundingBox;
        const x = camera.position.x - origin.x;
        const z = camera.position.z - origin.z;
        if (x < box.min.x - .2 || x > box.max.x + .2 ||
            z < box.min.z - .2 || z > box.max.z + .2) continue;
        retreat = Math.max(retreat, (origin.y + box.max.y + .2 - camera.position.y) / sight.y);
      }
      camera.position.addScaledVector(sight, retreat);
      lookPoint.addScaledVector(sight, retreat);
    }
    // 霧帶隨視距平移，保留原本的霧帶寬度。
    const fogOffset = baseDistance * (1 + zoom) * (scale - 1 + scale * retreat);
    scene.fog.near = 61 + fogOffset;
    scene.fog.far = 140 + fogOffset;
    camera.lookAt(lookPoint);
    if (inset !== undefined) {
      // 先清除上一幀的偏移，再依腳底與頭頂的位置限制畫面上移量。
      if (camera.view?.enabled) camera.clearViewOffset();
      camera.updateMatrixWorld();
      const feet = (1 - projected.copy(position).project(camera).y) * cssHeight / 2;
      projected.copy(position);
      projected.y += actorHeight;
      const head = (1 - projected.project(camera).y) * cssHeight / 2;
      const shift = Math.min(Math.max(0, feet - (cssHeight - inset - 36)), Math.max(0, head));
      if (shift > 0) {
        const width = camera.aspect * cssHeight;
        camera.setViewOffset(width, cssHeight, 0, shift, width, cssHeight);
      }
    }

    // 陰影中心對齊陰影貼圖的像素，避免移動時閃爍。
    const target = sunLight.target.position;
    target.set(followTarget.x, 0, followTarget.z - 6 * Math.max(1, scale));
    const u = target.dot(shadowRight);
    const v = target.dot(shadowUp);
    target.addScaledVector(shadowRight, Math.round(u / shadowStep) * shadowStep - u);
    target.addScaledVector(shadowUp, Math.round(v / shadowStep) * shadowStep - v);
    sunLight.position.copy(lightOffset).add(target);
    world.update(dt, position, camera, goal);
    camera.updateMatrixWorld();
  }

  function render(dt) {
    const settings = postfx.settings;
    const band = settings.band;
    const range = settings.focusRange;
    settings.band += (1.55 - band) * framing;
    settings.focusRange += 10 * framing;
    postfx.render(dt);
    settings.band = band;
    settings.focusRange = range;
  }
  return { renderer, scene, camera, postfx, size, quality, setZoom, follow, render, followTarget, sunLight };
}
