import * as T from 'three';

// 格範圍含首尾，鏡頭依序為橫向半徑、起訖列、拉遠比例、抬高量、北移量。
export const islands = [
  { name: '中央廣場', rect: [24, 18, 51, 37] },
  {
    name: '大殿', rect: [24, 0, 50, 15], footprint: [31, 7, 43, 9],
    building: { height: 5.5, bays: 2, doorWidth: 4, rise: 5, overhang: 1.6, wall: 'bay-red' },
    camera: [11, 9, 13, 18, 25, .2, 4.25, 3.3]
  },
  {
    name: '藏經閣', rect: [1, 1, 19, 15], footprint: [8, 9, 14, 10],
    building: { tower: true, height: 4.8, bays: 1, doorWidth: 3.49, rise: 1.4, overhang: 1.2, wall: 'bay-white', door: 'door-dark' },
    camera: [11, 8, 11, 16, 23, .27, 6, 3],
    objects: { stele: [[6,13],[16,13]], bamboo: [[3,5],[18,5]] },
    paths: [[11.5,13,9,4],[10.5,15.5,3,1.5]]
  },
  {
    name: '市集', rect: [1, 21, 17, 35], footprint: [5, 24, 13, 26],
    building: { height: 4.2, bays: 2, doorWidth: 2.8, rise: 3.6, overhang: 1.3, wall: 'bay-shop' },
    camera: [10, 24, 27, 31, 36, .06, 2, 1],
    objects: {
      'stall-blue': [[5,30]], 'stall-red': [[13,30],[9,32]], cart: [[15,25]],
      barrel: [[3,28],[15,31]], crates: [[4,32]]
    },
    paths: [[9.5,29,14,9.5,'oval'],[16,28.5,4,3],[10.5,34,3,4]]
  },
  {
    name: '靈寵園', rect: [1, 40, 19, 54], footprint: [14, 45, 18, 46],
    building: { pavilion: true, height: 3.6, doorWidth: 2, rise: 2.6, overhang: 1.1 },
    camera: [8, 44, 47, 50, 54, .02, 1, .6],
    objects: {
      fence: [[3,52],[4,52],[5,52],[6,52],[7,52]],
      willow: [[19,42],[3,44],[19,52],[12,53]], rock: [[12,45],[3,47]]
    },
    pond: [4,45,12,49],
    paths: [[10.5,42,3,4.5],[19,47.5,4,3],[13.5,50.5,8,3.2,'oval']]
  }
];

// 第五欄指定未完成橋的延伸正負方向，第六欄可指定橫向。
export const bridges = [
  [36,14,38,20], [36,36,38,41,1], [18,27,25,29], [49,27,59,29,1],
  [20,7,24,9], [49,7,53,9,1], [9,16,11,20], [9,36,11,39], [20,46,22,48,1,'x']
];

export function landscape(group, data, rows, maps, tile, unit, ground) {
  const { pond, paths } = data;
  const stone = new T.MeshStandardMaterial({ map: maps.stone });
  for (const [x,y,w,h,oval] of paths) {
    const p = tile(x,y);
    const shape = oval ? new T.CircleGeometry(.5, 80) : new T.PlaneGeometry();
    shape.rotateX(-Math.PI / 2);
    const uv = shape.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * h / 4);
    }
    const material = pond ? new T.MeshStandardMaterial({ map: maps.dirt, transparent: true, depthWrite: false }) : stone;
    if (pond) {
      material.onBeforeCompile = shader => {
        shader.vertexShader = 'varying vec2 pathCoord;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          pathCoord = position.xz * 2.;
        `);
        shader.fragmentShader = 'varying vec2 pathCoord;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
          diffuseColor.a *= 1.-smoothstep(.78,1.,${oval ? 'length(pathCoord)' : 'max(abs(pathCoord.x),abs(pathCoord.y))'});
          #include <opaque_fragment>
        `);
      };
      material.customProgramCacheKey = () => oval || 'dirt';
    }
    const path = new T.Mesh(shape, material);
    path.scale.set(w * unit, 1, h * unit);
    path.position.set(p.x, oval ? .045 : .027 + y * .0001, p.z);
    path.receiveShadow = true;
    group.add(path);
    if (oval && !pond) {
      const rim = new T.Mesh(shape, new T.MeshStandardMaterial({ map: maps.stone, color: 0x725142 }));
      rim.scale.set(w * unit + .44, 1, h * unit + .44);
      rim.position.set(p.x, .02, p.z);
      group.add(rim);
    }
  }
  if (!pond) return;
  const [left,top,right,bottom] = pond;
  const wet = (x,y) => x >= left && x <= right && y >= top && y <= bottom && rows[y][x] === '~';
  const edges = [];
  const holes = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (!wet(x,y)) continue;
      holes.push(`all(equal(cell, vec2(${x}., ${y}.)))`);
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        if (wet(x+dx,y+dy)) continue;
        for (const t of [-.25,.25]) edges.push(tile(x+.5+dx*.5+dy*t,y+.5+dy*.5+dx*t));
      }
    }
  }
  // 依格座標裁去草地，讓池水與岸石保有實際高低差。
  ground.material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 grid;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      grid = (modelMatrix * vec4(position,1.)).xz / ${unit} + vec2(37.5,28.);
    `);
    shader.fragmentShader = 'varying vec2 grid;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 cell = floor(grid);
      if (${holes.join(' || ')}) discard;
      #include <map_fragment>
    `);
  };
  const stones = new T.InstancedMesh(new T.DodecahedronGeometry(1), stone, edges.length);
  const part = new T.Object3D();
  edges.forEach((p,i) => {
    part.position.set(p.x,-.12,p.z);
    part.rotation.y = i * 2.4;
    part.scale.set(.49 + Math.random()*.14,.45 + Math.random()*.14,.49);
    part.updateMatrix();
    stones.setMatrixAt(i,part.matrix);
    stones.setColorAt(i,new T.Color().setScalar(.42 + Math.random()*.48));
  });
  stones.receiveShadow = true;
  group.add(stones);
  const time = { value: 0 };
  const water = new T.MeshStandardMaterial({ map: maps.water });
  water.onBeforeCompile = shader => {
    shader.uniforms.clockTime = time;
    shader.fragmentShader = 'uniform float clockTime;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 a = texture2D(map,vMapUv*2.+clockTime*vec2(.014,.005)).rgb;
      vec3 b = texture2D(map,vMapUv*3.2-clockTime*vec2(.007,.019)).rgb;
      diffuseColor.rgb *= mix(a,b,.39) + vec3(.06,.09,.13)*(.3+.7*vMapUv.y);
    `);
  };
  const pool = new T.Mesh(new T.PlaneGeometry((right-left+1)*unit,(bottom-top+1)*unit).rotateX(-Math.PI/2), water);
  const p = tile((left+right+1)/2,(top+bottom+1)/2);
  pool.position.set(p.x,-.3,p.z);
  pool.receiveShadow = true;
  group.add(pool);
  const flowers = [[5,47],[6,46],[7,48],[8,47],[9,46],[10,48],[11,47]];
  const lotus = new T.InstancedMesh(new T.PlaneGeometry(1.44,.9), new T.MeshStandardMaterial({ map: maps.lotus, alphaTest: .45 }), flowers.length);
  flowers.forEach(([x,y],i) => {
    const q = tile(x+.5,y+.5);
    const scale = .86+.14*Math.sin(i*4);
    part.position.set(q.x,-.3 + .39*scale,q.z);
    part.rotation.set(-.52,0,0);
    part.scale.setScalar(scale);
    part.updateMatrix();
    lotus.setMatrixAt(i,part.matrix);
  });
  group.add(lotus);
  return elapsed => {
    time.value = elapsed;
    lotus.position.y = .034*Math.sin(elapsed*1.45);
  };
}
