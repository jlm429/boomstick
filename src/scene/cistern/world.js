// Authored geometry, rig performance and tracking shot from Rowan-Well-2.
// The R3F owner supplies the renderer, loaded assets and simulation time.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { cutIn, shot, hit, endTime, ground } from '../../game/cistern';
import { pelletOffsets } from '../../game/shooting';
import { createShotgunModel, MUZZLE_FLASH_SECONDS } from '../shotgunModel';
import { makeRig } from './rowan.js';
import { firstPerson } from './firstPerson';

export function buildWorld(renderer, scene, model, maps, monster) {
  const cam = new T.PerspectiveCamera(42, 1, 0.026, 74);
  scene.add(cam);
  scene.background = new T.Color(0x254568);
  scene.fog = new T.FogExp2(0x183e61, 0.084);
  const { sin, cos, PI, sqrt, abs, max, min, pow, exp } = Math,
    TAU = PI * 2,
    V = (...a) => new T.Vector3(...a),
    Y = V(0, 1, 0),
    Z = V(0, 0, 1);
  let seed = 3901;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const r = (a, b) => a + (b - a) * rand(),
    mix = (a, b, f) => a + (b - a) * f,
    cl = (x) => min(1, max(0, x)),
    smooth = (f) => cl(f) ** 2 * (3 - 2 * cl(f)),
    ease = (a, b, t) => smooth((t - a) / (b - a));
  function put(p, o, x = 0, y = 0, z = 0) {
    p.add(o);
    o.position.set(x, y, z);
    return o;
  }
  const group = (p, ...v) => put(p, new T.Group(), ...v);
  function tex(n, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    draw(c.getContext('2d'), n);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  function grain(wood = false) {
    return tex(512, (c, n) => {
      c.fillStyle = '#ddd';
      c.fillRect(0, 0, n, n);
      for (let k = 0; k < 18000; k++) {
        c.fillStyle = rand() < 0.55 ? '#20202026' : '#ffffff66';
        let w = pow(rand(), 8) * 20 + 0.4;
        c.fillRect(r(0, n), r(0, n), wood ? w * 6 : w, wood ? r(0.4, 2) : w * r(0.2, 1));
      }
    });
  }
  const stoneMap = grain(),
    woodMap = grain(true);
  const mat = (color, shininess = 9, specular = 0x141414, map = null) =>
    new T.MeshPhongMaterial({ color, shininess, specular, map });
  const solid = (color) => new T.MeshBasicMaterial({ color });
  const stone = maps('rock_face_03'),
    wall = maps('medieval_blocks_03'),
    floorMaps = maps('cobblestone_floor_001'),
    moss = maps('moss_wood'),
    timber = maps('weathered_peeling_timber'),
    rust = maps('rusty_metal_02');
  function pbr(
    [map, normalMap, arm],
    color = 0xffffff,
    roughness = 0.8,
    metalness = 0,
    strength = 0.92,
  ) {
    return new T.MeshStandardMaterial({
      map,
      normalMap,
      roughnessMap: arm,
      aoMap: arm,
      color,
      roughness,
      metalness,
      normalScale: new T.Vector2(strength, strength),
    });
  }
  const iron = pbr(rust, 0x897f75, 0.79, 0.28, 0.6),
    black = mat(0x0b0c0d),
    gold = mat(0xac7843, 52, 0xe9b581),
    steel = pbr(rust, 0x656c70, 0.46, 0.39, 0.22),
    wood = pbr(timber, 0xac8865, 0.87, 0, 0.72),
    ropeMat = mat(0xad7940, 10, 0x231912, woodMap),
    leather = pbr(timber, 0x60362a, 0.63, 0, 0.21),
    hide = mat(0x231e19, 19, 0x24201e, woodMap),
    red = pbr(rust, 0xcc3a1a, 0.72),
    tan = mat(0x655034);
  const oneBox = new T.BoxGeometry(),
    ball = new T.SphereGeometry(1, 16, 12),
    tubeG = new T.CylinderGeometry(1, 1, 1, 16);
  function mesh(p, geo, m, ...a) {
    const o = put(p, new T.Mesh(geo, m), ...a);
    o.castShadow = o.receiveShadow = true;
    return o;
  }
  function box(p, m, x, y, z, w, h, d, b = 0) {
    const o = mesh(p, b ? new RoundedBoxGeometry(w, h, d, 1, b) : oneBox, m, x, y, z);
    if (!b) o.scale.set(w, h, d);
    return o;
  }
  function orb(p, m, x, y, z, w, h = w, d = w) {
    const o = mesh(p, ball, m, x, y, z);
    o.scale.set(w, h, d);
    return o;
  }
  function cyl(p, m, x, y, z, w, h, b = w, n = 16) {
    const o = mesh(
      p,
      b === w && n === 16 ? tubeG : new T.CylinderGeometry(w, b, h, n),
      m,
      x,
      y,
      z,
    );
    if (o.geometry === tubeG) o.scale.set(w, h, w);
    return o;
  }
  function ring(p, m, x, y, z, rad, w, s = 32) {
    return mesh(p, new T.TorusGeometry(rad, w, 7, s), m, x, y, z);
  }
  function rod(o, a, b) {
    o.position.copy(a).lerp(b, 0.5);
    o.scale.y = b.distanceTo(a);
    o.quaternion.setFromUnitVectors(Y, V().subVectors(b, a).normalize());
    return o;
  }
  function bar(p, m, a, b, w) {
    return rod(cyl(p, m, 0, 0, 0, w, 1), V(...a), V(...b));
  }
  function line(p, m, path, w, n = 12) {
    return mesh(
      p,
      new T.TubeGeometry(new T.CatmullRomCurve3(path.map((a) => V(...a))), n, w, 7, false),
      m,
    );
  }
  function loft(p, m, rows, n = 16, shape = 0.73) {
    const verts = [],
      idx = [],
      f = (x) => Math.sign(x) * pow(abs(x), shape);
    rows.forEach(([y, w, d, z = 0, x = 0], i) => {
      for (let j = 0; j < n; j++) {
        const a = (j * TAU) / n;
        verts.push(x + w * f(sin(a)), y, z + d * f(cos(a)));
        let k = i * n + j,
          l = i * n + ((j + 1) % n);
        if (i) idx.push(k - n, l - n, k, k, l - n, l);
        if (j > 0 && j < n - 1) {
          if (!i) idx.push(0, j + 1, j);
          if (i === rows.length - 1) idx.push(i * n, k, k + 1);
        }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const uv = [];
    for (let i = 0; i < rows.length; i++)
      for (let j = 0; j < n; j++) uv.push(j / n, i / (rows.length - 1));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return mesh(p, g, m);
  }
  function merge(p, shadows = true) {
    p.updateWorldMatrix(true, true);
    const inv = p.matrixWorld.clone().invert(),
      sets = new Map();
    p.traverse((o) => {
      if (!o.isMesh) return;
      let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!sets.has(o.material)) sets.set(o.material, []);
      sets.get(o.material).push(geo);
    });
    p.clear();
    for (const [m, geos] of sets) {
      if (geos.some((g) => !g.attributes.uv)) geos.forEach((g) => g.deleteAttribute('uv'));
      let o = mesh(p, mergeGeometries(geos), m);
      o.castShadow = shadows;
    }
  }
  const hemp = tex(256, (c, n) => {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let a = ((x * 3) / n + y / n) * TAU,
          l = sin(a),
          groove = pow((1 - l) * 0.5, 6);
        let v =
          184 +
          22 * l -
          96 * groove +
          sin(17 * a) * 9 +
          sin(29 * a) * 6 +
          ((x * 37 + y * 41) % 31);
        c.fillStyle = 'rgb(' + v + ',' + 0.76 * v + ',' + 0.485 * v + ')';
        c.fillRect(x, y, 1, 1);
      }
  });
  const haloTex = tex(128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [t, a] of [
      [0, 1],
      [0.1, 0.65],
      [0.3, 0.24],
      [0.65, 0.06],
      [1, 0],
    ])
      g.addColorStop(t, 'rgba(255,255,255,' + a + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  function glow(p, color, x, y, z, w, h = w, opacity = 0.65) {
    const s = put(
      p,
      new T.Sprite(
        new T.SpriteMaterial({
          color,
          map: haloTex,
          opacity,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      ),
      x,
      y,
      z,
    );
    s.scale.set(w, h, 1);
    return s;
  }
  const lantern = (p, color, power, d, ...pos) =>
    put(p, new T.PointLight(color, power, d, 1.65), ...pos);
  const hero = group(scene);

  const rig = makeRig(model);
  hero.add(model);
  // Continue the saved room's deterministic sequence after the old actor.
  seed = 1720210112;
  const gun = group(hero);
  const heldGun = createShotgunModel();
  const muzzleGlow = glow(heldGun.flash, 0xffac4f, 0, 0, -0.14, 2.4);
  gun.add(heldGun.model);
  // The rig uses +Z forward and the arena weapon points down -Z.
  // Seat the stock in the palm with the trigger against Rowan's index finger.
  heldGun.model.rotation.y = PI;
  heldGun.model.scale.setScalar(0.205);
  heldGun.model.position.set(0, 0.062, -0.009);
  const fps = firstPerson(scene, cam);
  const well = group(scene),
    shaft = group(scene),
    hall = group(scene),
    W = -22;
  hall.position.y = W;
  const rocks = Array.from({ length: 6 }, (_, i) =>
    pbr(
      i === 0 ? moss : stone,
      new T.Color(0xc5c3b6).multiplyScalar(0.57 + i * 0.097),
      0.72,
      0,
      0.84,
    ),
  );
  const rock = () => rocks[Math.floor(rand() * 6)];
  function masonry(p, y, inner, outer, count, offset, h) {
    let angle = TAU / count;
    for (let i = 0; i < count; i++) {
      const g = new RoundedBoxGeometry(
        inner * 2 * Math.tan(angle / 2) - 0.014,
        h - 0.012,
        outer - inner,
        1,
        r(0.023, 0.048),
      );
      const pos = g.attributes.position;
      for (let j = 0; j < pos.count; j++)
        pos.setX(j, pos.getX(j) * (1 + (pos.getZ(j) + (outer - inner) / 2) / inner));
      g.computeVertexNormals();
      const uv = g.attributes.uv,
        ox = rand(),
        oy = rand();
      for (let j = 0; j < pos.count; j++) {
        let x = pos.getX(j),
          y = pos.getY(j),
          z = pos.getZ(j);
        let c = sin(x * 22 + ox * 33) * cos(y * 19 + z * 33) * 0.016;
        pos.setXYZ(j, x + c * 0.64, y + c * 0.41, z + c * 0.87);
        uv.setXY(j, ox + uv.getX(j) * 0.57, oy + uv.getY(j) * 0.43);
      }
      const a = angle * (i + offset),
        rad = (inner + outer) / 2 + r(-0.017, 0.017);
      mesh(p, g, rock(), sin(a) * rad, y, cos(a) * rad).rotation.y = a;
    }
  }
  masonry(well, -0.16, 2.04, 2.72, 22, 0, 0.32);
  masonry(well, -0.47, 2.1, 8, 23, 0.5, 0.33);
  for (let j = 0; j < 5; j++) {
    const layer = group(shaft);
    for (let i = 0; i < 7; i++) {
      let k = j * 7 + i;
      masonry(layer, -0.885 - 0.5 * k, k % 7 === 6 ? 1.95 : 2.12, 2.57, 17, (k % 2) * 0.5, 0.5);
    }
    merge(layer, false);
  }
  for (const s of [-1, 1]) {
    box(well, wood, s * 2.09, 1.65, -2.07, 0.302, 4, 0.345, 0.032);
    for (let y of [0.09, 0.28, 2.97, 3.52, 3.65])
      box(well, iron, s * 2.09, y, -2.07, 0.331, 0.1, 0.364, 0.014);
    bar(well, wood, [s * 2.09, 2.76, -2.07], [s * 1.3, 3.64, -2.07], 0.128);
  }
  const spindle = group(well, 0, 3.46, -2.07);
  cyl(spindle, iron, 0, 0, 0, 0.105, 4.63).rotation.z = PI / 2;
  cyl(spindle, wood, 0, 0, 0, 0.204, 1.86).rotation.z = PI / 2;
  for (let i = 0; i < 18; i++)
    ring(spindle, i % 3 ? ropeMat : tan, -0.692 + i * 0.081, 0, 0, 0.221, 0.043).rotation.y =
      PI / 2;
  for (let s of [-1, 1]) {
    cyl(spindle, iron, s * 0.856, 0, 0, 0.367, 0.134).rotation.z = PI / 2;
    for (let j = 0; j < 12; j++) {
      let a = (j * PI) / 6;
      box(
        spindle,
        j % 3 === 0 ? gold : steel,
        s * 0.858,
        sin(a) * 0.372,
        cos(a) * 0.372,
        0.155,
        0.072,
        0.091,
        0.011,
      ).rotation.x = -a;
    }
    for (let j = 0; j < 4; j++)
      box(spindle, gold, s * 0.931, 0, 0, 0.032, 0.627, 0.047).rotation.x = (j * PI) / 4;
  }
  merge(spindle);
  const latchPos = V(-0.905, 3.215, -1.72),
    latch = group(well, ...latchPos.toArray());
  box(well, wood, -1.559, 3.089, -1.86, 1.1, 0.163, 0.21, 0.018);
  box(well, iron, -1.186, 3.086, -1.77, 0.21, 0.218, 0.186, 0.015);
  box(latch, red, 0, -0.035, 0, 0.498, 0.18, 0.153, 0.018).rotation.z = 0.385;
  box(latch, red, 0.063, 0.078, -0.097, 0.126, 0.242, 0.261, 0.02).rotation.x = -0.32;
  cyl(latch, gold, 0, 0, 0.085, 0.112, 0.046).rotation.x = PI / 2;
  cyl(latch, red, 0, 0, 0.113, 0.077, 0.024).rotation.x = PI / 2;
  box(latch, gold, 0, 0, 0.138, 0.088, 0.087, 0.039, 0.007).rotation.z = 0.785;
  merge(latch);
  const rope = group(scene),
    ropeTop = V(0.32, 3.46, -1.812);
  mesh(
    rope,
    new T.CylinderGeometry(0.021, 0.021, 1, 16, 1, true),
    mat(0xffeecf, 9, 0x17110c, hemp),
    0,
    -0.5,
    0,
  );
  const knot = group(scene);
  for (let i = 0; i < 5; i++)
    ring(knot, ropeMat, 0, 0.013 * i, 0, 0.027, 0.009).rotation.x = PI / 2;
  cyl(knot, tan, 0, -0.035, 0, 0.023, 0.086, 0.031);
  function pay(end) {
    const length = end.distanceTo(ropeTop);
    rope.position.copy(ropeTop);
    rope.quaternion.setFromUnitVectors(Y, V().subVectors(ropeTop, end).normalize());
    rope.scale.y = length;
    knot.position.copy(end);
    knot.quaternion.copy(rope.quaternion);
    hemp.repeat.y = 12 * length;
  }
  // Courtyard and flooded vault
  const above = group(scene),
    fires = [],
    chains = group(scene),
    arches = group(scene);
  function chain(p, a, b, sag, n, size = 0.065) {
    let part = group(p);
    function pt(u) {
      return V(...a)
        .lerp(V(...b), u)
        .addScaledVector(Y, -4 * u * (1 - u) * sag);
    }
    for (let i = 0; i < n; i++) {
      let pos = pt(i / n),
        axis = pt((i + 1) / n).sub(pos);
      let o = ring(
        part,
        i % 4 === 0 ? leather : iron,
        ...pos.toArray(),
        size,
        size * 0.266,
        10,
      );
      o.scale.y = max(1.35, (axis.length() * 0.72) / size);
      o.quaternion.setFromUnitVectors(Y, axis.normalize());
      o.rotateY(i % 2 ? 1.18 : 0.13);
    }
    merge(part, false);
  }
  const soot = tex(128, (ctx, n) => {
    let g = ctx.createRadialGradient(64, 69, 1, 64, 69, 58);
    for (let [p, c] of [
      [0, '#fff7d4'],
      [0.26, '#ffd85ad7'],
      [0.57, '#ff72285e'],
      [1, '#ff441100'],
    ])
      g.addColorStop(p, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, n, n);
  });
  function flameCore(f) {
    for (let i = 0; i < 6; i++) {
      const flame = put(
        f,
        new T.Sprite(
          new T.SpriteMaterial({
            map: soot,
            blending: T.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            fog: false,
          }),
        ),
      );
      flame.userData.k = rand() * 14;
    }
  }
  function dance(f, clock) {
    f.children.forEach((o, i) => {
      let u = (clock * 1.43 + i / 6) % 1,
        k = o.userData.k;
      o.position.set(
        ((i % 2) - 0.5) * 0.044 + u * 0.117 * sin(k + clock * 6),
        0.053 + u * 0.322,
        0.014 * cos(k),
      );
      o.scale.set(0.244 - 0.143 * u, 0.477 - 0.201 * u, 1);
      o.material.opacity = 1 - u * u;
      o.material.rotation = 0.197 * sin(clock * 7 + k) + 0.23 * sin(k);
    });
  }

  function torch(p, x, y, z, size = 1, lit = false) {
    const g = group(p, x, y, z);
    g.scale.setScalar(size);
    cyl(g, leather, 0, -0.345, 0, 0.057, 0.58);
    bar(g, iron, [0, -0.48, 0], [0, -0.505, p === hall ? -0.409 : -0.39], 0.046);
    if (p === hall && abs(x) > 6) g.rotation.y = (-Math.sign(x) * PI) / 2;
    cyl(g, iron, 0, -0.48, 0, 0.068, 0.098);
    cyl(g, iron, 0, -0.082, 0, 0.144, 0.206, 0.073, 9);
    ring(g, gold, 0, 0.006, 0, 0.132, 0.017).rotation.x = PI / 2;
    let f = group(g);
    flameCore(f);
    for (let k = 0; k < 5; k++) rand();
    glow(g, 0xff740d, 0, 0.167, 0.05, 2.24, 2.92, 0.97);
    glow(g, 0xffb411, 0, 0.122, 0.091, 0.72, 0.91, 1);
    fires.push([f, rand() * 16, lit ? lantern(g, 0xff681d, 8, 6, 0, 0.24, 0.267) : null]);
  }
  function banner(p, x, y, z, size = 1) {
    const g = group(p, x, y, z);
    g.scale.setScalar(size);
    const cloth = new T.PlaneGeometry(1.21, 3.5, 25, 16),
      attr = cloth.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      let a = attr.getX(i),
        b = attr.getY(i);
      attr.setXYZ(
        i,
        a,
        b - (b < -1.71 ? rand() * 0.47 - abs(a) * 0.65 : 0),
        0.05 * sin(a * 18) + 0.044 * sin(a * 8 + b),
      );
    }
    cloth.computeVertexNormals();
    mesh(g, cloth, red);
    bar(g, iron, [-0.752, 1.786, 0], [0.752, 1.786, 0], 0.041);
    for (let s of [-1, 1])
      line(
        g,
        gold,
        [
          [0, -0.37, 0.102],
          [0.32 * s, 0.22, 0.102],
          [0, 0.89, 0.102],
        ],
        0.011,
      );
    ring(g, gold, 0, 0.236, 0.107, 0.193, 0.019);
  }

  function arch(p, x, y, z, w) {
    const g = group(p, x, y, z);
    g.scale.setScalar(w);
    for (let s of [-1, 1]) {
      for (let j = 0; j < 6; j++)
        box(g, rock(), 1.142 * s, 0.146 + 0.296 * j, 0, 0.39, 0.291, 0.536, 0.024);
      for (let j = 0; j < 9; j++) {
        let a = ((j + 0.5) * 1.246) / 9;
        box(
          g,
          rock(),
          s * (1.68 * cos(a) - 0.54),
          1.769 + 1.68 * sin(a),
          0,
          0.389,
          0.227,
          0.536,
          0.023,
        ).rotation.z = s * a;
      }
      for (let v of [0.087, 1.717])
        box(g, rocks[4], s * 1.139, v, 0, 0.508, 0.153, 0.639, 0.025);
    }
    box(g, rocks[3], 0, 3.326, 0, 0.23, 0.436, 0.634, 0.024);
    box(g, gold, 0, 3.297, 0.324, 0.13, 0.132, 0.035).rotation.z = 0.785;
  }
  for (let j = 0; j < 10; j++) {
    let a = (j * TAU) / 10,
      g = group(arches);
    g.rotation.y = a;
    arch(g, 0, -0.38, -6.49, 1.475);
    for (let k = 0; k < 7; k++)
      box(
        g,
        rock(),
        k * 0.628 - 1.9,
        4.88 + (k % 2) * 0.232,
        -6.53,
        0.607,
        k % 2 ? 1.24 : 0.76,
        0.741,
        0.04,
      );
    box(g, black, 0, 1.86, -7.071, 4.39, 5.31, 0.289);
    if (j % 2 === 0)
      for (let k = -5; k <= 5; k++) {
        cyl(g, iron, k * 0.271, 1.808, -6.841, 0.036, 4.474);
        if (k % 2 === 0) cyl(g, gold, k * 0.271, 2.11, -6.841, 0.059, 0.113);
      }
    for (let y of [0.72, 2.1, 3.67]) box(g, iron, 0, y, -6.901, 3.791, 0.066, 0.086);
    for (let k = -3; k <= 3; k++)
      box(g, rock(), k * 0.626, 4.012, -6.81, 0.625, 1.03, 0.201, 0.018);
    if (j % 2) banner(g, 0, 2.62, -6.39, 1.079);
    torch(above, sin(-a) * 5.68, 1.61, -cos(a) * 5.68, 1.29, j === 1 || j === 9);
  }
  for (let s of [-1, 1]) {
    torch(above, 2.045 * s, 1.44, -1.74, 1.06, true);
    chain(chains, [s * 1.97, 3.57, -2.07], [s * 5.54, 4.57, -2.91], 1.78, 35, 0.082);
    chain(chains, [s * 1.52, 3.35, -2.05], [s * 1.3, -2.17, -1.05], 0, 38);
    for (let j = 0; j < 3; j++) {
      let z = s * (j - 1) * 0.91,
        x = s * sqrt(1.81 ** 2 - z ** 2);
      bar(chains, iron, [x, -0.5 - j, z], [x * 1.25, -0.5 - j, z * 1.25], 0.047);
      chain(
        chains,
        [x, -0.5 - j, z],
        [x - 0.099 * s, -17.86 + j * 0.12, z + 0.064],
        0,
        112,
        0.066,
      );
    }
    for (let j = 0; j < 5; j++)
      torch(above, s * 1.477, -2.9 - 4.11 * j + s * 0.76, -1.019, 0.817);
  }
  merge(arches, false);
  // Shared walk and render surface, shallow basin rising onto the flagstones.
  const fixed = group(hall),
    ornament = group(hall),
    blockers = [],
    wetStone = pbr(floorMaps, 0xb0af93, 0.43, 0, 0.94),
    brick = pbr(wall, 0xc4c2af, 0.67),
    grime = pbr(moss, 0x819069, 0.66);
  const paving = new T.PlaneGeometry(18, 18, 120, 120);
  paving.rotateX(-PI / 2);
  let pp = paving.attributes.position,
    uv = paving.attributes.uv;
  for (let i = 0; i < pp.count; i++) {
    let x = pp.getX(i),
      z = pp.getZ(i) - 2;
    pp.setXYZ(i, x, ground(x, z), z);
    uv.setXY(i, x / 3.35, z / 3.35);
  }
  paving.computeVertexNormals();
  const floor = mesh(hall, paving, wetStone);
  floor.castShadow = false;
  function slab(p, x, y, z, a, b, c, material = brick, bevel = 0.02, scale = 3.7) {
    const geo = new RoundedBoxGeometry(a, b, c, 1, bevel),
      q = geo.attributes.position,
      n = geo.attributes.normal,
      u = geo.attributes.uv;
    const ox = rand(),
      oy = rand();
    for (let j = 0; j < q.count; j++) {
      let X = q.getX(j),
        Y = q.getY(j),
        Z = q.getZ(j);
      u.setXY(
        j,
        ox + (abs(n.getX(j)) > 0.6 ? Z : X) / scale,
        oy + (abs(n.getY(j)) > 0.6 ? Z : Y) / scale,
      );
    }
    return mesh(p, geo, material, x, y, z);
  }
  function block(x, z, w, d) {
    blockers.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);
  }
  for (let s of [-1, 1]) {
    slab(fixed, 9.45 * s, 3.7, -2, 0.9, 8.2, 19);
    slab(fixed, s * 5.4, 3.7, -11.45, 7.2, 8.2, 0.9);
    slab(fixed, s * 2.17, 3.7, -16.29, 0.6, 8.2, 11.2);
  }
  box(fixed, brick, 0, 3.7, 7.45, 18, 8.2, 0.9);
  // Leave enough paving for the full backward fall before the stairs.
  box(fixed, brick, 0, 6.58, -11.45, 3.65, 1.8, 0.9);
  slab(fixed, 0, 0.08, -16.29, 3.86, 0.23, 11.2, wetStone);
  slab(fixed, 0, 6.48, -16.29, 3.86, 0.6, 11.2);
  slab(fixed, 0, 3.2, -21.65, 4.2, 7, 0.6);
  for (let i = 0; i < 9; i++) {
    slab(fixed, 0, 0.18 + 0.155 * i, -17.5 - 0.44 * i, 3.8, 0.32, 0.46, rock(), 0.035);
  }
  arch(fixed, 0, 1.56, -21.06, 1.29);
  const seal = solid(0xffb347);
  for (const s of [-1, 1]) {
    slab(fixed, 0.6 * s, 3.5, -21.03, 1.19, 3.96, 0.12, wood);
    for (const y of [2.06, 4.85])
      box(fixed, iron, 0.62 * s, y, -20.91, 1.16, 0.13, 0.12, 0.014);
    line(
      fixed,
      seal,
      [
        [0, 2.67, -20.8],
        [0.51 * s, 3.61, -20.8],
        [0, 4.55, -20.8],
      ],
      0.034,
    );
    torch(hall, s * 1.43, 2.56, -17.38, 1.12, true);
    slab(fixed, 1.64 * s, 2.97, -17.79, 0.55, 5.72, 0.54);
  }
  ring(fixed, seal, 0, 3.61, -20.8, 0.25, 0.035);
  const beacon = lantern(hall, 0xff9136, 4, 7, 0, 3.36, -19.16);
  const aura = glow(hall, 0xff832b, 0, 3.61, -20.6, 4.7, 5.1, 0.12);
  slab(fixed, 0, 7.34, -6.67, 18, 0.6, 8.66);
  slab(fixed, 0, 7.34, 4.65, 18, 0.6, 4.7);
  for (let s of [-1, 1]) slab(fixed, s * 5.65, 7.34, 0, 6.7, 0.6, 4.6);
  const voidRock = new T.MeshBasicMaterial({ color: 0x040908 });
  const roots = mat(0x302a1b),
    leaves = mat(0x526238, 7, 0x23291c);
  function vine(x, y, z, h) {
    const path = [];
    for (let j = 0; j <= 8; j++) {
      let k = j / 8;
      let pos = [x + 0.064 * sin(7 * k + y), y - k * h, z + 0.072 * sin(9 * k)];
      path.push(pos);
      if (j < 7)
        for (let s of [-1, 1]) {
          let o = orb(
            ornament,
            leaves,
            pos[0] + s * 0.043,
            pos[1] - 0.03,
            pos[2] + r(-0.012, 0.022),
            0.032,
            r(0.062, 0.13),
            0.013,
          );
          o.rotation.z = s * r(0.32, 1.19);
        }
    }
    line(ornament, roots, path, 0.014);
  }
  const columnRows = [-6.84, -1.98, 3.67];
  for (let z of columnRows) {
    // High ribbed pointed arches
    for (let s of [-1, 1]) {
      let x = 3.45 * s;
      block(x, z, 1.38, 1.38);
      slab(fixed, x, 0.441, z, 1.38, 0.64, 1.38, grime, 0.086, 1.9);
      slab(fixed, x, 0.83, z, 1.24, 0.166, 1.24, rock(), 0.052, 1.87);
      for (let j = 0; j < 8; j++) {
        let radius = 0.515 + r(-0.035, 0.023),
          m = j === 0 ? grime : rock();
        const o = cyl(
          fixed,
          m,
          x,
          1.09 + j * 0.381,
          z,
          radius,
          r(0.368, 0.378),
          radius + 0.01,
          16,
        );
        o.rotation.y = r(-0.08, 0.08);
        for (let a of [-1, 1])
          cyl(fixed, m, x + a * 0.402, 1.09 + j * 0.381, z + 0.306, 0.143, 0.373, 0.151, 12);
      }
      for (let j = 0; j < 3; j++)
        slab(
          fixed,
          x,
          4 + j * 0.154,
          z,
          1.13 + j * 0.13,
          0.157,
          1.13 + j * 0.13,
          rock(),
          0.035,
          1.8,
        );
      for (let j = 0; j < 12; j++) {
        let a = ((j + 0.5) * PI) / 24;
        let o = box(
          fixed,
          rock(),
          3.45 * cos(a) * s,
          4.38 + 2.48 * sin(a),
          z,
          0.538,
          0.424,
          0.94,
          0.046,
        );
        o.rotation.z = s * Math.atan2(3.45 * sin(a), 2.48 * cos(a));
      }
      for (let i = 0; i < 5; i++) vine(x + r(-0.5, 0.5), 4.38, z + 0.704, r(0.38, 1.76));
      for (let i = 0; i < 14; i++) {
        let a = r(0, TAU),
          d = r(0.84, 1.24);
        let pebble = mesh(
          ornament,
          new T.DodecahedronGeometry(r(0.032, 0.184), 0),
          rock(),
          x + d * sin(a),
          ground(x + d * sin(a), z + d * cos(a)),
          z + d * cos(a),
        );
        pebble.scale.y = 0.68;
      }
    }
  }
  // The north grille is separate from the fixed masonry. Pellets can
  // pass between its bars. The other grilles stay solid scenery.
  const grille = group(hall, 0, 0, -10.36);
  const bars = [],
    rails = [];
  function port(x, z, angle, width, movable = false) {
    let g = group(fixed, x, 0, z);
    g.rotation.y = angle;
    arch(g, 0, 0.18, 0, width);
    if (!movable) box(g, voidRock, 0, width * 1.58, -0.311, width * 2.07, width * 3.25, 0.183);
    else g = grille;
    for (let j = -6; j <= 6; j++) {
      let h = width * (3.12 - 0.68 * (abs(j) / 6) ** 1.7);
      const rod = cyl(g, iron, j * width * 0.149, h / 2 + 0.19, -0.106, 0.043, h, 0.056, 10);
      if (movable) bars.push({ rod, h });
    }
    for (let y of [0.755, 2.39]) {
      const rail = box(g, iron, 0, y, -0.062, width * 2, 0.104, 0.092, 0.018);
      if (movable) rails.push({ rail, y });
    }
  }
  port(0, -10.36, 0, 1.94, true);
  port(0, 6.42, PI, 1.69);
  // The threshold bounds the playable room. Once raised, the grille
  // leaves a clear central lane for the boss between the two jambs.
  const threshold = [-2.675, 2.675, -11.5, -9.54];
  blockers.push(threshold);
  block(0, 6.5, 4.77, 1.78);
  for (let s of [-1, 1]) {
    for (let z of [-6.91, 0.32, 4.4]) {
      port(s * 8.41, z, (-s * PI) / 2, 1.32);
      block(s * 8.55, z, 1.23, 3.57);
    }
    for (let z of [-6.84, -1.98, 3.67]) {
      const x = s * 3.45;
      torch(hall, x, 2.46, z + 0.766, 1.07, true);
      fires.at(-1)[2].userData.watts = 24;
    }
    chain(hall, [s * 3.38, 4.17, -1.44], [s * 1.76, 6.95, 2.42], 1.39, 45, 0.052);
    chain(hall, [s * 3.45, 4.26, -6.12], [s * 3.3, 4.21, -2.62], 1.13, 34, 0.047);
    banner(fixed, s * 4.59, 3.6, -10.47, 1.23);
    for (let j = 0; j < 12; j++) vine(s * r(2.13, 7.91), r(5.2, 6.92), -10.81, r(0.8, 3.19));
  }
  merge(fixed, false);
  merge(ornament, false);
  const housing = group(hall, 2.21, 1.71, -9.75);
  const amber = solid(0xffbc20);
  box(housing, black, 0, 0, 0, 1.06, 1.24, 0.22, 0.075);
  box(housing, steel, 0, 0, 0.13, 0.99, 1.16, 0.13, 0.035);
  for (const s of [-1, 1]) {
    for (let i = -2; i <= 2; i++)
      box(housing, amber, i * 0.18, s * 0.495, 0.203, 0.1, 0.095, 0.024).rotation.z = -0.42;
  }
  const button = group(housing, 0, 0, 0.22);
  const lamp = solid(0xffd732);
  ring(button, black, 0, 0, 0, 0.37, 0.085);
  ring(button, amber, 0, 0, 0.065, 0.399, 0.025);
  cyl(button, lamp, 0, 0, 0.067, 0.326, 0.095, 0.326, 32).rotation.x = PI / 2;
  const chevrons = group(button);
  for (const s of [-1, 1])
    for (const h of [-0.09, 0.07])
      box(chevrons, black, s * 0.087, h, 0.12, 0.237, 0.086, 0.022).rotation.z = -0.64 * s;
  const halo = glow(housing, 0xff9800, 0, 0, 0.4, 2.02, 2.02, 0.45);
  const skin = new Set();
  monster.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.frustumCulled = false;
      skin.add(o.material);
    }
  });
  function updateGate({ lift, flash, death, position, yaw, released, head }) {
    amber.color.setHex(released ? 0x4fb883 : 0xffbc20);
    lamp.color.setHex(released ? 0x64fdaf : 0xffd732);
    halo.material.color.setHex(released ? 0x15ec92 : 0xff9800);
    halo.material.opacity = released ? 0.14 : 0.43;
    button.position.z = released ? 0.145 : 0.22;
    chevrons.visible = !released;
    // Retract the tips into their sockets without protruding above the arch.
    const rise = lift * 6.1;
    for (const { rod, h } of bars) {
      rod.visible = rise < h;
      rod.scale.y = max(0, 1 - rise / h);
      rod.position.y = 0.19 + (h + rise) / 2;
    }
    for (const { rail, y } of rails) {
      rail.position.y = y + rise;
      rail.visible = rail.position.y < 4.78;
    }
    for (const m of skin)
      m.emissive.setRGB(flash * 1.2, flash * (head ? 0.52 : 0.105), flash * 0.025);
    monster.rotation.y = yaw;
    // The Death take rolls below the origin as the body lands.
    monster.position.set(
      position.x,
      ground(position.x, position.z) + 0.005 + 0.17 * ease(1.95, 2.45, death),
      position.z,
    );
    beacon.intensity = 4 + 42 * lift;
    aura.material.opacity = 0.12 + 0.65 * lift;
  }
  const gateCenter = V(0, W + 1.92, -10.46);
  const gateDirection = V();
  function gateInView() {
    const center = gateDirection.copy(gateCenter).project(cam);
    if (abs(center.x) >= 1 || abs(center.y) >= 1 || center.z >= 1 || center.z <= 0) return false;
    const distance = gateDirection.subVectors(gateCenter, cam.position).length();
    ray.set(cam.position, gateDirection.normalize());
    return (nearestSurface()?.distance ?? Infinity) >= distance;
  }
  monster.scale.setScalar(2.2);
  put(hall, monster, 0.19, 0.2, -12.49);
  lantern(hall, 0xff561b, 27, 3.9, -0.81, 3.65, -13.44);
  lantern(hall, 0xffb577, 5.8, 2.6, 0.81, 4.1, -11.22);
  glow(hall, 0xec4b15, -0.9, 3.16, -13.68, 4.4, 5, 0.5);
  const cold = lantern(hall, 0x81cde4, 63, 11, -0.64, 5.75, 0.35);
  lantern(hall, 0x83b9d5, 39, 9, 0, 4.6, -9.42);
  glow(hall, 0x6ba4ac, 0, 3.33, -10.285, 5.65, 5.65, 0.19);
  const beamShade = new T.MeshBasicMaterial({
    color: 0x92cdd3,
    transparent: true,
    depthWrite: false,
    opacity: 0.026,
    blending: T.AdditiveBlending,
  });
  for (let j = 0; j < 6; j++) {
    let beam = cyl(
      hall,
      beamShade,
      -0.66 + r(-1.3, 1.3),
      3.77,
      r(-1.8, 1.76),
      0.14,
      7.36,
      0.48,
      18,
    );
    beam.rotation.z = -0.253;
    beam.castShadow = false;
  }
  const bossBlockers = blockers.filter((b) => b !== threshold);
  bossBlockers.push(
    [-9, -1.82, -13, -10.98],
    [1.82, 9, -13, -10.98],
    [-2.68, -1.82, -11, -9.54],
    [1.82, 2.68, -11, -9.54],
  );
  const moon = put(scene, new T.DirectionalLight(0x90caff, 2.12), 3, 8, -5);
  put(scene, new T.HemisphereLight(0x95bada, 0x868678, 0.73));
  const key = put(scene, new T.DirectionalLight(0xffc99c, 2.18));
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.012;
  key.shadow.bias = -0.00037;
  Object.assign(key.shadow.camera, {
    left: -3,
    right: 3,
    top: 3,
    bottom: -3,
    near: 0.1,
    far: 12,
  });
  scene.add(key.target);
  const rim = lantern(scene, 0x449cff, 8, 4, 0, 1, 0),
    flash = lantern(scene, 0xffad35, 0, 8, 0, 0, 0);
  const faces = lantern(scene, 0xffcb97, 1.9, 3.5, 0, 0, 0);
  const grit = new T.BufferGeometry(),
    motes = [];
  for (let j = 0; j < 3000; j++) motes.push(r(-4, 4), r(-25, 6), r(-5, 4));
  grit.setAttribute('position', new T.Float32BufferAttribute(motes, 3));
  const dust = put(
    scene,
    new T.Points(
      grit,
      new T.PointsMaterial({
        color: 0xffcd82,
        size: 0.044,
        map: haloTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    ),
  );

  const warm = new T.Color(0xffcb97),
    coolRim = new T.Color(0x449cff),
    roomFog = new T.Color(0x12262b);
  // Preserve the water and dust seeds after retiring the old 9-ray muzzle.
  for (let i = 0; i < 45; i++) rand();
  const debris = group(scene, ...latchPos.toArray()),
    mist = group(hall, 0.4, 0, 0);
  function particles(p, n, color, wet) {
    let m = solid(color);
    m.fog = false;
    if (wet) {
      m.transparent = true;
      m.opacity = 0.47;
      m.depthWrite = false;
    }
    const batch = put(
      p,
      new T.InstancedMesh(
        wet ? new T.SphereGeometry(1, 6, 4) : new T.OctahedronGeometry(1),
        m,
        n,
      ),
    );
    batch.frustumCulled = false;
    const paths = Array.from({ length: n }, () => {
      let a = r(0, TAU),
        v = r(0.52, wet ? 3.3 : 4);
      return [
        v * sin(a),
        r(wet ? 1 : -1, wet ? 7 : 4.1),
        v * cos(a),
        rand() * 0.16,
        r(0.004, wet ? 0.019 : 0.022),
      ];
    });
    const o = new T.Object3D();
    return (dt) => {
      paths.forEach(([vx, vy, vz, delay, size], i) => {
        let t = dt - delay,
          y = vy * t - 5.4 * t * t;
        let k = t < 0 ? 0 : wet ? (y < 0 ? 0 : 1 - ease(0.48, 1.07, t)) : cl(1 - t / 0.76);
        o.position.set(vx * t, y, vz * t);
        o.scale.set(size * k, k * size * (wet ? 1.71 : 5.8), size * k);
        o.quaternion.setFromUnitVectors(Y, V(vx, vy - 10.8 * t, vz).normalize());
        o.updateMatrix();
        batch.setMatrixAt(i, o.matrix);
      });
      batch.instanceMatrix.needsUpdate = true;
    };
  }
  const impactGlow = glow(debris, 0xffa529, 0, 0, 0.247, 1.4, 1.4, 1);
  const core = glow(debris, 0xfff4b6, 0, 0, 0.235, 0.77, 0.77, 1);
  const flare = lantern(scene, 0xff9825, 0, 2.5, ...latchPos.toArray());
  flare.position.z += 0.22;
  const sparks = particles(debris, 127, 0xffaf3b, false),
    spray = particles(mist, 713, 0x93ad9c, true),
    froth = particles(mist, 396, 0xdce0bc, true);
  const whiteWater = mat(0x789c82, 35, 0xe7ffff);
  whiteWater.transparent = true;
  whiteWater.opacity = 0.235;
  whiteWater.depthWrite = false;
  whiteWater.side = T.FrontSide;
  whiteWater.emissive.setHex(0x254540);
  const plumes = [];
  for (let j = 0; j < 37; j++) {
    let g = group(mist);
    g.rotation.y = (TAU * j) / 37;
    let f = loft(
      g,
      whiteWater,
      [
        [0, 0.152, 0.077, 0.252],
        [0.12, 0.142, 0.072, 0.376],
        [0.31, 0.115, 0.061, 0.424],
        [0.537, 0.062, 0.047, 0.476],
        [0.78, 0.033, 0.028, 0.538],
        [0.921, 0.046, 0.031, 0.611],
        [1, 0.018, 0.02, 0.692],
      ],
      9,
    );
    f.rotation.y = r(-0.126, 0.126);
    f.castShadow = false;
    glow(g, 0x98ccb6, 0, 0.77, 0.59, 0.39, 0.82, 0.097);
    plumes.push([g, r(0.31, 1.21), rand() * 0.102]);
  }
  const vapor = glow(mist, 0x88af98, 0, 0.32, 0.672, 3.7, 1.9, 0.66);
  const rings = [];
  for (let i = 0; i < 6; i++) {
    let material = solid(0x92bba7);
    material.transparent = true;
    material.depthWrite = false;
    let o = ring(hall, material, 0.4, 0.043, 0, 1, 0.009, 120);
    o.rotation.x = PI / 2;
    const pts = o.geometry.attributes.position;
    for (let j = 0; j < pts.count; j++) {
      let a = Math.atan2(pts.getY(j), pts.getX(j)),
        d = 1 + 0.028 * sin(a * 8 + i * 0.063) + 0.021 * cos(5 * a);
      pts.setXYZ(j, pts.getX(j) * d, pts.getY(j) * d * 0.918, pts.getZ(j));
    }
    rings.push(o);
    o.castShadow = false;
  }
  const poolMat = mat(0x233924, 56, 0xb3cab7, stoneMap);
  poolMat.side = T.DoubleSide;
  const pool = mesh(hall, new T.PlaneGeometry(9.6, 9.6, 87, 87), poolMat);
  pool.rotation.x = -PI / 2;
  pool.castShadow = false;
  const poolClock = { value: 0 };
  poolMat.onBeforeCompile = (shader) => {
    shader.uniforms.clockTime = poolClock;
    shader.vertexShader =
      'uniform float clockTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
 vec3 transformed=position;
 transformed.z=.013*sin(dot(position.xy,vec2(2.22,1.35))+clockTime+sin(position.y*3.7))+.006*cos(length(position.xy-vec2(3.,2.))*6.-clockTime*.9);
 `,
      );
    shader.fragmentShader =
      `
 uniform float clockTime;
 float hsh(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787)); q+=dot(q,q.yzx+19.19); return fract((q.x+q.y)*q.z);}
 float wave(vec2 p){
 vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u);
 return mix(mix(hsh(i),hsh(i+vec2(1,0)),u.x),mix(hsh(i+vec2(0,1)),hsh(i+1.),u.x),u.y);
 }
 ` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
 vec2 p=vMapUv*15.;
 float t=clockTime*.39;
 vec2 q=p+vec2(wave(p+vec2(.2*t,t)),wave(p*.7-vec2(t,.8*t)))*.93;
 vec2 swell=vec2(wave(q+vec2(t,.17*t)),wave(q*1.24-vec2(.76*t,t)))-.5;
 vec2 rip=vec2(wave(q*3.7-vec2(.3*t,t)),wave(q*4.9+vec2(t,.85*t)))-.5;
 vec2 slope=.21*swell+.061*rip;
 normal=normalize(normal+vec3(slope,.03*swell.x));
 diffuseColor.rgb*=.79+.73*wave(p*.7);
 `,
      );
  };
  const floaters = group(hall);
  for (let i = 0; i < 27; i++) {
    let a = r(0, TAU),
      rad = r(2.62, 3.58);
    let x = rad * sin(a),
      z = rad * cos(a);
    for (let j = 0; j < 10; j++) {
      let xx = x + r(-0.286, 0.286),
        zz = z + r(-0.31, 0.31);
      if (ground(xx, zz) > 0) continue;
      let size = r(0.018, 0.099);
      let leaf = orb(
        floaters,
        j % 3 ? leaves : grime,
        xx,
        0.012,
        zz,
        size,
        0.006,
        size * r(0.38, 0.83),
      );
      leaf.rotation.y = r(0, TAU);
    }
  }
  merge(floaters, false);

  const rays = group(scene);
  const rayMat = new T.MeshBasicMaterial({
    color: 0x80bdff,
    transparent: true,
    opacity: 0.018,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  for (let i = 0; i < 6; i++) {
    let o = cyl(rays, rayMat, r(-1.89, 1.42), 0, r(-1.44, -0.57), 0.011, 10, r(0.08, 0.42), 12);
    o.rotation.z = -0.21;
    o.castShadow = false;
  }
  const rotate = (pitch, yaw, roll) =>
    new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'));
  function frame(t, clock, previous = t, render = true) {
    const E = (a, b) => ease(a, b, t),
      D = t - shot,
      H = t - hit;
    const wide = E(0.16, 1.87),
      aim = E(0.89, 1.79),
      kick = E(shot, shot + 0.081) * (1 - E(shot + 0.085, shot + 0.41));
    const push = E(2.05, 2.65),
      hang = E(2.12, 2.89),
      fall = cl((t - 2.19) / (hit - 2.19));
    const release = E(4.61, 4.97),
      turn = E(4.59, 5.46),
      land = E(4.76, 5.28);
    const swing = E(2.05, 3.3),
      air = sin((t - 2.61) * 4.6) * hang * (1 - land);
    const strain = E(0.8, 1.35) * (1 - hang);
    const bob = 0.009 * sin(3.5 * clock) - 0.063 * strain;
    const drop = 22 * pow(fall, 1.83) + 0.31 * E(hit, hit + 0.079);
    const crouch = 0.34 * E(hit - 0.04, hit + 0.14) * (1 - E(hit + 0.14, 6.03));
    const x = 0.032 - 0.082 * aim + 0.17 * push + 0.116 * air + 0.41 * turn;
    const z = -2.217 + 2.14 * swing + 0.128 * air;
    const y = bob + 0.19 * sin(PI * push) - drop - crouch;
    hero.position.set(x, y, z);
    hero.rotation.y = -PI * turn;

    const lean = -0.114 * aim - 0.173 * kick - 0.144 * hang + 0.88 * crouch;
    const lookUp = E(0.87, 1.47) * (1 - E(2.1, 2.86));
    rig.spine(
      rotate(0.06 * air, -0.076 * aim + 0.117 * air, 0.024 * air),
      rotate(lean, -0.19 + 0.35 * aim + 0.17 * air, 0.096 - 0.083 * hang + 0.053 * air),
      rotate(
        -0.029 -
          0.153 -
          0.81 * lookUp +
          0.46 * hang +
          0.058 * air +
          0.68 * crouch +
          0.015 * sin(clock * 2.6),
        -0.245 + 0.72 - 1.26 * lookUp - 0.55 * hang + 0.26 * air - 0.45 * sin(PI * turn),
        -0.063 + 0.095 * hang + 0.052 * air,
      ),
    );
    for (const s of [-1, 1]) {
      const left = s > 0;
      const foot = V(0.165 * s - x, 0.098 - y - drop, -2.248 + 0.048 * s - z);
      const tuck = E(left ? 2.09 : 2.2, left ? 2.79 : 2.91);
      foot.lerp(
        V(
          s * (0.218 + 0.071 * air),
          left ? 0.526 + 0.12 * air : 0.281 - 0.12 * air,
          left ? 0.56 + 0.08 * air : 0.112 - 0.15 * air,
        ),
        tuck,
      );
      foot.lerp(V(s * 0.19, 0.098 + crouch - bob, s * 0.107), land);
      rig[left ? 'left' : 'right'].foot(
        foot,
        rotate(tuck * (1 - land) * (0.53 - 0.23 * s + 0.14 * air), 0.17 * s, 0.071 * air),
      );
    }

    // Carry the taut rope until the fingers open just before the splash.
    const grip = V(
      0.32 - x,
      1.87 - 0.084 * strain - bob + 0.028 * hang,
      mix(-1.812 - z, 0.381 + 0.034 * air, push),
    );
    const hand = grip.clone().lerp(V(0.42 - 0.19 * land, 1.38 - 0.374 * land, 0.36), release);
    const ropeAxis = ropeTop.clone().sub(hero.position).sub(grip).normalize();
    const palm = new T.Quaternion()
      .setFromUnitVectors(Y, ropeAxis)
      .multiply(rotate(-0.29, 0.02, 0.068))
      .slerp(rotate(0.36, -0.27, 0.37), release);
    const open = E(4.51, 4.74) * (1 - E(5.12, 5.56));
    const held = rig.left.grip(hand, palm, open, 1 - release);
    const anchor = grip.lerp(held, 1 - release).add(hero.position);
    const tail = anchor.addScaledVector(anchor.clone().sub(ropeTop).normalize(), 0.59);
    tail.y = mix(tail.y, W + 5.33 + 0.11 * sin(5 * t), E(4.69, 5.19));
    tail.z -= release * 0.61;
    pay(tail);

    const right = V(-0.357, 1.064 + 0.04 * sin(5 * t), 0.362).lerp(
      V(-0.408, 1.762, 0.432),
      aim,
    );
    right.addScaledVector(V(-0.055, -0.109, -0.082), kick);
    right
      .lerp(V(-0.395, 1.438 + 0.107 * air, 0.448 + 0.058 * air), hang)
      .lerp(V(-0.335, 1.144, 0.411), release);
    const dir = V(-0.33, -0.48, 0.85)
      .normalize()
      .lerp(latchPos.clone().sub(hero.position).sub(right).normalize(), aim);
    dir.lerp(V(-0.46, 0.54 + 0.21 * air, 0.79), hang).lerp(V(-0.275, -0.236, 0.96), release);
    gun.quaternion.setFromUnitVectors(Z, dir.normalize());
    gun.rotateX(0.057 * aim * (1 - hang) - 0.266 * kick);
    gun.rotateZ(0.113 * (1 - aim) + 0.123 * air);
    gun.position.copy(rig.right.grip(right, gun.quaternion, 0, aim * (1 - 0.61 * hang)));
    spindle.rotation.x = 3.96 * (min(19.11, drop) + 0.54 * E(shot, 2.49));
    // Burn away the catch inside a small amber pulse. No detached solid part.
    const impact = D - 0.029;
    latch.visible = impact < 0.032;
    debris.visible = impact >= 0 && impact < 0.48;
    if (debris.visible) {
      sparks(impact * 1.87);
      impactGlow.material.opacity = 1.35 * (1 - E(shot + 0.052, shot + 0.23));
      core.material.opacity = 2.1 * (1 - E(shot + 0.054, shot + 0.137));
    }
    flare.intensity = impact < 0 ? 0 : 5.8 * exp(-impact * 19);
    heldGun.flash.getWorldPosition(flash.position);
    const flashAge = previous < shot && D >= MUZZLE_FLASH_SECONDS ? 0 : D;
    const blast = heldGun.pulse(
      flashAge < 0 ? 0 : max(0, 1 - flashAge / MUZZLE_FLASH_SECONDS),
      1,
    );
    flash.intensity = blast * 10;
    muzzleGlow.material.opacity = blast * 1.47;
    mist.visible = H > 0 && H < 0.92;
    if (mist.visible) {
      spray(H * 1.67);
      froth(H * 1.67);
      vapor.material.opacity = 0.77 * sin(PI * cl(H / 0.72));
      for (let [g, h, delay] of plumes) {
        let u = cl((H - delay) * 2.01);
        g.visible = u > 0 && u < 1;
        g.scale.set(0.76 + u, 0.74 * h * sin(pow(u, 0.82) * PI), 1 + u * 1.34);
      }
    }
    rings.forEach((o, i) => {
      let u = H * 1.99 - i * 0.105;
      o.visible = u >= 0 && u < 1.4;
      o.scale.setScalar(0.29 + u * 2.051);
      o.material.opacity = 0.39 * cl(1 - u / 1.4);
    });
    poolClock.value = clock;

    dust.position.set(sin(clock * 0.35) * 0.39, sin(clock * 0.67) * 0.365, 0);
    for (const [f, k, light] of fires) {
      dance(f, clock);
      let v = sin(clock * 14 + k) * 0.116 + cos(clock * 27 - k) * 0.097;
      f.scale.y = 1 + v;
      f.rotation.z = 0.134 * sin(clock * 9 + k);
      if (light) light.intensity = (light.userData.watts || 2.4 + 3 * wide) * (1 + v * 0.6);
    }

    // One tracking move from the rope to the catch, down the shaft and past
    // Rowan's shoulder. End on the room camera's exact transform and projection.
    const narrow = narrowView(),
      follow = E(2.02, 3.19);
    const pan = E(5.04, 5.79),
      settle = E(5.32, endTime);
    // Pull back early in portrait so the hand, rope and catch share the frame.
    const opening = 1 - E(cutIn, 1.73);
    const portrait = narrow * opening;
    const framingX = portrait * 0.227 - 0.096 * narrow * follow;
    const camX =
      mix(-0.341 - 0.097 * sin(t * 2.5), -1.04, wide) +
      follow * (0.901 + 0.543 * sin((t - 2.94) * 2.44));
    const camZ = mix(-1.265, 1.05, wide) + follow * 0.31 + 0.25 * opening;
    const camY = mix(1.721, 1.41, wide) + follow * (-0.387 + 0.26 * sin((t - 3.1) * 3.21));
    const shake = D >= 0 ? 0.021 * exp(-11 * D) : 0;
    const landingY = W + 1.37 - 0.53 * E(5.06, 5.34) * (1 - settle);
    cam.position.set(
      mix(mix(camX, -0.41, E(4.32, 5.23)), 0, E(5.84, endTime)) + shake * sin(106 * D),
      mix(camY - drop, landingY, E(4.99, 5.23)) + shake * sin(72 * D),
      mix(camZ, 2.16, E(4.91, 5.21)) * (1 - E(5.24, 5.97)),
    );
    const target = V(
      mix(
        mix(0.025, -0.272, wide) + follow * (0.315 + 0.054 * air) + turn * 0.329 + framingX,
        0,
        pan,
      ),
      mix(
        mix(1.664, 2.327, wide) - 0.447 * opening - 1.173 * follow - drop,
        cam.position.y - 0.099,
        E(4.81, 5.26),
      ) +
        0.099 * pan,
      mix(mix(-2, -1.953, wide) + follow * 1.956, -6, pan),
    );
    cam.lookAt(target);
    cam.rotateZ((0.017 + 0.021 * wide + 0.075 * air - 0.066 * turn + shake) * (1 - pan));
    cam.fov = mix(
      30 + 16 * narrow + 10 * portrait + (19 + 7 * narrow) * wide + (29 + 3 * narrow) * follow,
      76,
      pan,
    );
    cam.updateProjectionMatrix();
    hero.visible = t < 6.08;
    fps.model.visible = t > 5.53;
    fps.update(4, 4, 0, 1 - E(5.53, 6.17), flash);

    const below = E(4.37, 5.22),
      dark = E(2.63, 3.33) * (1 - below);
    scene.fog.color.setHex(0x102134).lerp(roomFog, below);
    scene.background.copy(scene.fog.color);
    scene.fog.density = 0.089 - 0.026 * below;
    const focus = hero.position.clone().add(Y);
    key.target.position.copy(focus);
    key.position.copy(focus).add(V(-4.01, 2.62, 1.64));
    key.intensity = (2.84 - 2.17 * dark) * (1 - below) + 0.22;
    moon.intensity = 1.56 - 0.99 * below;
    cold.intensity = 63 - 49 * E(4.25, 4.58) * (1 - E(4.85, 5.27));
    const torchPass = pow(max(0, cos(((drop - 2.9) * TAU) / 4.11)), 4) * dark;
    faces.position.copy(focus).add(V(-0.93, 0.997, 0.429));
    faces.color.setHex(0x95bbf1).lerp(warm, follow);
    faces.intensity = (1.62 + 2.4 * torchPass) * (1 - E(5.2, 5.84));
    rim.color.setHex(0xff892d).lerp(coolRim, follow);
    rim.position.copy(focus).add(V(0.554, 1.213, -0.34));
    rim.intensity = (8.2 + 3 * dark) * (1 - E(5.2, 5.82));
    rays.position.copy(focus);
    rays.visible = t > 2.64 && t < 5.22;
    well.visible = t < 3.76;
    arches.visible = well.visible;
    above.visible = t < 4.97;
    shaft.visible = t < 5.6;
    hall.visible = t > 3.82;
    chains.visible = t < 5.19;
    if (render) draw();
  }

  function narrowView() {
    return cl((1.44 - cam.aspect) / 0.89);
  }

  const ray = new T.Raycaster(),
    marks = [],
    burst = group(scene),
    sparkFX = particles(burst, 48, 0xffab58, false);
  burst.visible = false;
  const puff = glow(burst, 0xffce82, 0, 0, 0, 0.92, 0.92, 0.9);
  for (let i = 0; i < 63; i++) {
    let o = mesh(
      scene,
      new T.CircleGeometry(1, 9),
      new T.MeshBasicMaterial({
        color: 0x190f09,
        transparent: true,
        opacity: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        depthWrite: false,
      }),
    );
    o.visible = false;
    o.castShadow = false;
    marks.push(o);
  }
  let markIndex = 0;
  const surfaces = [];
  function collect(p) {
    p.traverse((o) => {
      if (o.isMesh && !o.material.transparent) surfaces.push(o);
    });
  }
  for (const p of [floor, fixed, ornament, pool, housing]) collect(p);
  for (const o of hall.children) if (o.children.some((g) => g.isPointLight)) collect(o);
  for (const obj of shaft.children.slice(-1)) collect(obj);
  for (const o of hall.children)
    if (
      o.isGroup &&
      o.children.some((g) => g.isMesh && g.material === iron) &&
      !o.children.some((g) => g.isPointLight) &&
      !surfaces.includes(o.children[0])
    )
      collect(o);
  ray.firstHitOnly = true;
  for (const o of new Set(surfaces)) {
    if (o.geometry.attributes.position.count > 320) {
      o.geometry.boundsTree ??= new MeshBVH(o.geometry);
      o.raycast = acceleratedRaycast;
    }
  }

  function nearestSurface() {
    return ray.intersectObjects(surfaces, false).find(({ object }) => object.visible);
  }

  function draw() {
    const { autoClear, toneMappingExposure } = renderer;
    renderer.autoClear = false;
    renderer.toneMappingExposure = 1.03;
    try {
      renderer.clear();
      renderer.render(scene, cam);
      fps.draw(renderer);
    } finally {
      renderer.autoClear = autoClear;
      renderer.toneMappingExposure = toneMappingExposure;
    }
  }

  function pose({ x, z, walk, travel, pitch, yaw }) {
    cam.position.set(x, W + ground(x, z) + 1.68 + walk * 0.024 * sin(travel * 3.56), z);
    cam.rotation.set(pitch, yaw, 0, 'YXZ');
    cam.updateMatrixWorld(true);
  }

  // Follow the current rig pose, including the crouch and the forward
  // lean of the run. Score only the best unobstructed pellet per blast.
  const volumes = [];
  function volume(bone, radius, zone = 'body', above = 0) {
    const joint = monster.getObjectByName('mixamorig' + bone);
    volumes.push({ joint, sphere: new T.Sphere(V(), radius), zone, above });
  }
  volume('Head', 0.37, 'head', 0.135);
  volume('Spine2', 0.53);
  volume('Spine', 0.5);
  volume('Hips', 0.46);
  for (const side of ['Left', 'Right']) {
    volume(side + 'Arm', 0.29);
    volume(side + 'ForeArm', 0.25);
    volume(side + 'Hand', 0.225);
    volume(side + 'UpLeg', 0.32, 'body', -0.35);
    volume(side + 'Leg', 0.31);
    volume(side + 'Leg', 0.25, 'body', -0.41);
    volume(side + 'Foot', 0.27);
  }
  const strikePoint = V();
  function fire(player, alive) {
    pose(player);
    hall.updateWorldMatrix(true, true);
    if (alive)
      for (const { joint, sphere, above } of volumes) {
        sphere.center.setFromMatrixPosition(joint.matrixWorld);
        sphere.center.y += above;
      }
    let first = null,
      hitMonster = null,
      hitSwitch = false;
    for (const [u, v] of pelletOffsets()) {
      ray.set(cam.position, V(u, v, -1).normalize().applyQuaternion(cam.quaternion));
      const contact = nearestSurface();
      let nearest = contact?.distance ?? Infinity;
      let zone = null;
      if (alive)
        for (const { sphere, zone: part } of volumes) {
          if (!ray.ray.intersectSphere(sphere, strikePoint)) continue;
          const d = cam.position.distanceTo(strikePoint);
          if (d < nearest) {
            zone = part;
            nearest = d;
          }
        }
      if (zone) {
        if (hitMonster !== 'head') hitMonster = zone;
        continue;
      }
      if (!contact) continue;
      const o = contact.object;
      if (!first) first = contact;
      if (o.parent === housing || o.parent === button || o.parent === chevrons) {
        hitSwitch = true;
      } else if (o !== pool && o.parent !== grille) {
        let m = marks[markIndex++ % marks.length];
        m.visible = true;
        m.position.copy(contact.point);
        const n = contact.face.normal.clone().transformDirection(o.matrixWorld);
        m.position.addScaledVector(n, 0.006);
        m.quaternion.setFromUnitVectors(Z, n);
        m.scale.setScalar(r(0.016, 0.041));
      }
    }
    burst.visible = !!first && !hitMonster;
    if (first) {
      burst.position.copy(first.point).lerp(cam.position, 0.035);
    }
    return { distance: first?.distance, hitMonster, hitSwitch };
  }

  function roomFrame(player, ambient, age, reloadAge, shotId) {
    pose(player);
    fps.update(age, reloadAge, shotId, 0, flash);
    if (age > 0.64) burst.visible = false;
    if (burst.visible) {
      sparkFX(age);
      puff.material.opacity = cl(1 - age / 0.28);
    }
    poolClock.value = ambient;
    dust.position.x = sin(ambient * 0.29) * 0.63;
    dust.position.y = sin(ambient * 0.54) * 0.75;
    for (const [f, k, light] of fires) {
      dance(f, ambient);
      let v = 0.082 * sin(ambient * 14 + k) + 0.047 * sin(ambient * 29 + k);
      f.scale.y = 1 + v;
      f.rotation.z = 0.147 * sin(ambient * 8 + k);
      if (light) light.intensity = (light.userData.watts || 9) * (1 + v);
    }
    draw();
  }

  function reset(room) {
    for (const mark of marks) mark.visible = false;
    burst.visible = false;
    if (room) {
      frame(endTime, 0, endTime, false);
      shaft.children.forEach((o, j) => (o.visible = j === shaft.children.length - 1));
      shaft.visible = true;
      key.position.set(-1.28, W + 6, 1.54);
      key.target.position.set(0, W, -3.34);
      Object.assign(key.shadow.camera, { left: -10, right: 10, bottom: -10, top: 10, far: 22 });
      key.shadow.camera.updateProjectionMatrix();
    } else {
      shaft.children.forEach((o) => (o.visible = true));
      Object.assign(key.shadow.camera, { left: -3, right: 3, bottom: -3, top: 3, far: 12 });
      key.shadow.camera.updateProjectionMatrix();
    }
  }

  function resize(aspect) {
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }

  function warmUp() {
    for (const t of [shot + 0.046, 3.5, 4.6, 5.04, hit + 0.24, 5.85]) frame(t, t);
    burst.visible = true;
    burst.position.set(0, W + 1.37, -7);
    frame(endTime, 0, endTime, false);
    fps.update(0, 4, 1, 0, flash);
    draw();
    burst.visible = false;
    frame(cutIn, 0);
  }

  return {
    blockers,
    bossBlockers,
    cam,
    frame,
    roomFrame,
    fire,
    reset,
    resize,
    warmUp,
    updateGate,
    gateInView,
  };
}
