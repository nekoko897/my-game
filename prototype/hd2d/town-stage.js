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


  function size(width, height, ratio) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    postfx.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function quality(low) {
    const shadow = sunLight.shadow;
    const pixels = low ? 1024 : 2048;
    if (shadow.mapSize.x !== pixels) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(pixels, pixels);
      shadowStep = 52 / pixels;
    }
    postfx.settings.enabled = !low;
    scene.traverse(object => {
      if (!object.isPoints) return;
      const count = object.geometry.attributes.position.count;
      object.geometry.setDrawRange(0, low ? Math.floor(count / 2) : count);
    });
  }

  let framing = 0;
  function follow(dt, world, position, snap, goal) {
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
    camera.position.copy(lookPoint).addScaledVector(cameraOffset, 1 + zoom);
    camera.position.addScaledVector(cameraLookOffset, -1 - zoom);
    camera.lookAt(lookPoint);

    // 陰影中心對齊陰影貼圖的像素，避免移動時閃爍。
    const target = sunLight.target.position;
    target.set(followTarget.x, 0, followTarget.z - 6);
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
  return { renderer, scene, camera, postfx, size, quality, follow, render, followTarget, sunLight };
}
