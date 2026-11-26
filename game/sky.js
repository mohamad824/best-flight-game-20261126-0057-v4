// sky.js — golden-dawn sky and rebuilt billowing cumulus clouds.
// The clouds are the v4 fix Zul asked for: layered sphere-cluster cumulus
// with warm dawn-lit tops, cool violet shaded undersides, soft sprite
// halos for feathered edges, varied sizes and altitudes, drifting slowly.
// They are never flat dark blobs or hard low-poly lumps.
// three.js ships vendored as a classic UMD build (game/vendor/three.min.js),
// so modules read the global rather than importing a bare specifier.
const THREE = window.THREE;
import { mulberry32, clamp, lerp } from './rng.js';

// A soft radial-gradient blob texture, drawn once on a canvas at runtime.
// Used as sprite halos so every cloud edge feathers into the sky.
export function makeSoftBlobTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Dawn sky dome: indigo zenith, rose mid-band, gold horizon, deep below.
export function makeSkyDome() {
  const geo = new THREE.SphereGeometry(9000, 24, 16);
  const top = new THREE.Color(0x2c2a5e);
  const mid = new THREE.Color(0xc9827a);
  const low = new THREE.Color(0xffb347);
  const bottom = new THREE.Color(0x4a2c3a);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 9000;
    if (y > 0.25) col.copy(mid).lerp(top, clamp((y - 0.25) / 0.75, 0, 1));
    else if (y > 0) col.copy(low).lerp(mid, clamp(y / 0.25, 0, 1));
    else col.copy(bottom).lerp(low, clamp((y + 0.2) / 0.2, 0, 1));
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -10;
  return dome;
}

// Low dawn sun: bright core disc plus a wide warm glow sprite.
export function makeSun(blobTex) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.CircleGeometry(260, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false })
  );
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: blobTex,
      color: 0xffb36b,
      transparent: true,
      opacity: 0.85,
      fog: false,
      depthWrite: false,
    })
  );
  glow.scale.set(2600, 2600, 1);
  group.add(core);
  group.add(glow);
  group.position.set(6800, 420, -2600);
  group.lookAt(0, 300, 0);
  return group;
}

// One billowing cumulus: a cluster of flattened puffs. The top puffs catch
// the dawn (warm gold / peach), the middle puffs are rose, the underside
// puffs are cool violet shadow — never a single flat dark colour. A halo
// sprite behind the cluster feathers the silhouette.
function makeCumulus(rand, blobTex, scale) {
  const group = new THREE.Group();
  const topMat = new THREE.MeshLambertMaterial({ color: 0xffd9a3 });
  const midMat = new THREE.MeshLambertMaterial({ color: 0xf6b9a0 });
  const lowMat = new THREE.MeshLambertMaterial({ color: 0xa08fc4 });
  const puffGeo = new THREE.SphereGeometry(1, 14, 10);
  const puffs = 9 + Math.floor(rand() * 4);
  for (let p = 0; p < puffs; p++) {
    const t = p / puffs;
    const px = (rand() - 0.5) * 1.9 * scale;
    const py = (rand() - 0.5) * 0.5 * scale + (t < 0.45 ? 0.22 : -0.1) * scale;
    const pz = (rand() - 0.5) * 1.2 * scale;
    const pr = (0.6 + rand() * 0.7) * scale * (p === 0 ? 1.25 : 1);
    const mat = py > 0.12 * scale ? topMat : py > -0.05 * scale ? midMat : lowMat;
    const puff = new THREE.Mesh(puffGeo, mat);
    puff.position.set(px, py, pz);
    puff.scale.set(pr, pr * 0.45, pr * 0.8);
    puff.rotation.y = rand() * Math.PI;
    group.add(puff);
  }
  // Soft halo: two wide sprites, warm on top, violet below, feathering edges.
  const haloTop = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: blobTex,
      color: 0xffc98f,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  haloTop.scale.set(3.9 * scale, 1.9 * scale, 1);
  haloTop.position.set(0, 0.25 * scale, -0.4 * scale);
  group.add(haloTop);
  const haloLow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: blobTex,
      color: 0x8f7fc0,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    })
  );
  haloLow.scale.set(3.6 * scale, 1.4 * scale, 1);
  haloLow.position.set(0, -0.3 * scale, -0.5 * scale);
  group.add(haloLow);
  return group;
}

// A thin high wisp: stretched, pale pink, almost transparent.
function makeWisp(rand, blobTex, scale) {
  const group = new THREE.Group();
  const mat = new THREE.SpriteMaterial({
    map: blobTex,
    color: 0xffc4d6,
    transparent: true,
    opacity: 0.28 + rand() * 0.15,
    depthWrite: false,
  });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(mat);
    s.scale.set(scale * (1.6 + rand()), scale * 0.22, 1);
    s.position.set((rand() - 0.5) * scale, (rand() - 0.5) * scale * 0.2, (rand() - 0.5) * scale * 0.3);
    group.add(s);
  }
  return group;
}

// Build the whole cloud field: four layers at different altitudes and
// sizes, spread over the whole play area, drifting slowly east. The sky
// is deliberately crowded — the cover's upper sky must read full, not
// empty — with the biggest deck up high where the dawn catches it.
export function buildCloudField(scene) {
  const rand = mulberry32(20261126);
  const blobTex = makeSoftBlobTexture();
  const clouds = [];
  const field = new THREE.Group();
  field.name = 'cloud-field';

  // Low scattered puffs above the valley floor.
  for (let i = 0; i < 16; i++) {
    const c = makeCumulus(rand, blobTex, 26 + rand() * 30);
    c.position.set(-2000 + rand() * 4000, 480 + rand() * 160, -2800 + rand() * 5600);
    field.add(c);
    clouds.push({ obj: c, drift: 3 + rand() * 4 });
  }
  // Mid billowing giants — the hero layer, big and tall, above the peaks.
  for (let i = 0; i < 24; i++) {
    const c = makeCumulus(rand, blobTex, 70 + rand() * 90);
    c.position.set(-2200 + rand() * 4400, 980 + rand() * 260, -3200 + rand() * 6400);
    field.add(c);
    clouds.push({ obj: c, drift: 5 + rand() * 5 });
  }
  // Upper deck: broad mid-size cumulus high up, filling the upper sky
  // over the whole valley so no frame looks up at bare dome.
  for (let i = 0; i < 10; i++) {
    const c = makeCumulus(rand, blobTex, 50 + rand() * 60);
    c.position.set(-2600 + rand() * 5200, 1380 + rand() * 280, -3200 + rand() * 6400);
    field.add(c);
    clouds.push({ obj: c, drift: 6 + rand() * 5 });
  }
  // South sky band: big cumulus over the lake and valley mouth, the sky
  // the cover frame looks up at — the pinned dogfight looks south, so
  // this band is what fills the cover's upper sky.
  for (let i = 0; i < 8; i++) {
    const c = makeCumulus(rand, blobTex, 90 + rand() * 60);
    c.position.set(-1800 + rand() * 4000, 950 + rand() * 400, 1800 + rand() * 1600);
    field.add(c);
    clouds.push({ obj: c, drift: 5 + rand() * 5 });
  }
  // North sky band: the same for the view up the valley — takeoff, the
  // title backdrop and the ring run all look north.
  for (let i = 0; i < 6; i++) {
    const c = makeCumulus(rand, blobTex, 90 + rand() * 60);
    c.position.set(-1800 + rand() * 4000, 950 + rand() * 400, -3200 + rand() * 2000);
    field.add(c);
    clouds.push({ obj: c, drift: 5 + rand() * 5 });
  }
  // High thin wisps catching the pink dawn.
  for (let i = 0; i < 12; i++) {
    const c = makeWisp(rand, blobTex, 320 + rand() * 260);
    c.position.set(-3200 + rand() * 6400, 1550 + rand() * 220, -3200 + rand() * 6400);
    field.add(c);
    clouds.push({ obj: c, drift: 8 + rand() * 5 });
  }
  scene.add(field);
  return {
    update(dt) {
      for (const c of clouds) {
        c.obj.position.x += c.drift * dt;
        if (c.obj.position.x > 3600) c.obj.position.x = -3600;
      }
    },
    // Freeze the drift for a staged screenshot so the frame is stable.
    freeze() {
      for (const c of clouds) c.drift = 0;
    },
  };
}

// Dawn lighting: low warm sun from the east, violet-blue ambient fill.
export function buildDawnLights(scene) {
  const sun = new THREE.DirectionalLight(0xffc27a, 2.4);
  sun.position.set(5000, 900, -1800);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x6b4250, 0.85);
  scene.add(hemi);
  const bounce = new THREE.DirectionalLight(0x8f7fc0, 0.35);
  bounce.position.set(-3000, 1200, 2500);
  scene.add(bounce);
  return { sun, hemi, bounce };
}

export { lerp };
