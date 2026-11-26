// terrain.js — MOUNTAIN VALLEY: a high mountain valley at golden dawn.
// Steep forested slopes rise on both sides of the valley to snow-capped
// peaks, a river winds along the valley floor past a lakeside village and
// a valley road, thin mist hangs in the valley, and a big lake at the
// valley mouth holds the carrier USS AURORA. The same groundHeight()
// drives both the mesh and flight collision, so what you see is what you
// can hit.
// three.js ships vendored as a classic UMD build (game/vendor/three.min.js),
// so modules read the global rather than importing a bare specifier.
const THREE = window.THREE;
import { mulberry32, smoothstep, clamp, lerp, makeNoise2D } from './rng.js';

export const WORLD = 3400; // half-extent of the play area
export const SEA_LEVEL = 0;
export const LAKE_Z = 2100; // the lake (and the carrier) begin here, south

// The river's winding centreline: x as a function of z, down the valley.
export function riverX(z) {
  return 120 * Math.sin(z * 0.0013) + 80 * Math.sin(z * 0.0031 + 1.7);
}

// Peaks: [x, z, radius, height] — smooth mountain summits flanking the
// valley, not flat mesas.
const PEAKS = [
  [-1500, -2400, 900, 1250], [-2200, -1600, 1000, 1450], [-1300, -900, 800, 1100],
  [-2000, -100, 950, 1350], [-1450, 700, 850, 1200], [-2100, 1500, 1000, 1400],
  [-1500, 2300, 900, 1150], [1500, -2300, 900, 1300], [2200, -1500, 1000, 1500],
  [1350, -800, 820, 1150], [2050, 0, 980, 1380], [1450, 800, 860, 1220],
  [2150, 1600, 1000, 1420], [1500, 2350, 900, 1180], [-900, -2900, 900, 1200],
  [900, -2900, 900, 1250],
];

const noise = makeNoise2D(777);

// Ground height at (x, z). Deterministic and shared by mesh + collision.
export function groundHeight(x, z) {
  const ax = Math.abs(x);
  // Valley floor: gentle meadow, rolling a little.
  let h = 48 + 26 * noise(x * 0.0011 + 40, z * 0.0011 + 9) + 10 * noise(x * 0.004 + 3, z * 0.004 + 17);
  // Valley walls: the floor rises steeply into the slopes on both sides.
  const wall = smoothstep(420, 2400, ax);
  h = lerp(h, 620 + 320 * noise(x * 0.0006 + 11, z * 0.0006 + 5), wall);
  // Peaks: smooth summits rising above the ridge line.
  for (const [px, pz, pr, ph] of PEAKS) {
    const d = Math.hypot(x - px, z - pz) / pr;
    if (d < 1.6) h = Math.max(h, lerp(120, ph, Math.exp(-d * d * 1.4)));
  }
  // Valley head (north): the valley closes into a high wall.
  const head = smoothstep(2400, 3200, -z);
  h = lerp(h, 900, head * 0.85);
  // River channel: carve the riverbed into the valley floor.
  const dx = x - riverX(z);
  const channel = 1 - smoothstep(26, 90, Math.abs(dx));
  h = lerp(h, 26, channel * 0.9);
  // Lake (south): the valley floor sinks below the water at the mouth.
  const lake = smoothstep(LAKE_Z - 150, LAKE_Z + 450, z);
  h = lerp(h, -45, lake);
  // Lakeshore beach strip.
  const beach = (1 - smoothstep(40, 200, Math.abs(z - (LAKE_Z - 60)))) * (1 - lake);
  h = lerp(h, 4, beach * 0.7);
  return h;
}

// Mountain colours: meadow green on the floor, pine green on lower
// slopes, grey rock on steep ground, snow above the snow line.
const snowCol = new THREE.Color(0xf2f0ea);
const rockCol = new THREE.Color(0x6a625c);
const pineCol = new THREE.Color(0x2e4a26);
const meadowCol = new THREE.Color(0x5a7a3a);
const sandCol = new THREE.Color(0xd9c08a);
function groundColor(h, slope, nearRiver, nearLake, out) {
  if (h < 2) {
    out.setHex(0x2e4a3a); // lake bed
    return out;
  }
  // Base: meadow low, pine mid, rock high.
  if (h < 260) out.copy(meadowCol).lerp(pineCol, clamp((h - 120) / 140, 0, 1) * 0.7);
  else if (h < 720) out.copy(pineCol);
  else out.copy(pineCol).lerp(rockCol, clamp((h - 720) / 160, 0, 1));
  // Steep ground shows bare rock at any height.
  if (slope > 0.5) out.lerp(rockCol, clamp((slope - 0.5) * 1.6, 0, 0.85));
  // Snow above the snow line, kept off steep cliffs.
  if (h > 780 && slope < 0.55) out.lerp(snowCol, clamp((h - 780) / 220, 0, 1) * (1 - slope));
  if (nearRiver > 0) out.lerp(sandCol, nearRiver * 0.7);
  if (nearLake > 0) out.lerp(sandCol, nearLake * 0.8);
  return out;
}

export function buildTerrain(scene, blobTex) {
  const rand = mulberry32(4242);
  const group = new THREE.Group();
  group.name = 'mountain-valley';

  // --- Heightfield -------------------------------------------------------
  const SEG = 190;
  const geo = new THREE.PlaneGeometry(WORLD * 2, WORLD * 2, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const hx = groundHeight(x + 8, z) - groundHeight(x - 8, z);
    const hz = groundHeight(x, z + 8) - groundHeight(x, z - 8);
    const slope = Math.min(1, Math.hypot(hx, hz) / 16);
    const nearRiver = 1 - smoothstep(55, 170, Math.abs(x - riverX(z)));
    const nearLake = 1 - smoothstep(40, 220, Math.abs(z - (LAKE_Z - 60)));
    groundColor(h, slope, nearRiver, nearLake, col);
    const n = 0.92 + 0.16 * noise(x * 0.02, z * 0.02);
    colors[i * 3] = col.r * n;
    colors[i * 3 + 1] = col.g * n;
    colors[i * 3 + 2] = col.b * n;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  group.add(ground);

  // --- River ribbon ------------------------------------------------------
  const riverPts = [];
  for (let z = -WORLD; z <= LAKE_Z; z += 80) riverPts.push(new THREE.Vector3(riverX(z), 30, z));
  const riverCurve = new THREE.CatmullRomCurve3(riverPts);
  const riverGeo = new THREE.PlaneGeometry(1, 1, 1, 90);
  const rpos = riverGeo.attributes.position;
  for (let i = 0; i < rpos.count; i++) {
    const t = rpos.getY(i) + 0.5;
    const p = riverCurve.getPoint(t);
    const tangent = riverCurve.getTangent(t);
    const nx = -tangent.z;
    const nz = tangent.x;
    const w = rpos.getX(i) * 56;
    rpos.setXYZ(i, p.x + nx * w, 29.5, p.z + nz * w);
  }
  riverGeo.computeVertexNormals();
  const river = new THREE.Mesh(
    riverGeo,
    new THREE.MeshLambertMaterial({ color: 0x4a8fa8, transparent: true, opacity: 0.92 })
  );
  group.add(river);

  // --- Lake --------------------------------------------------------------
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(3400, 1500, 1, 1),
    new THREE.MeshPhongMaterial({ color: 0x2a6f9e, shininess: 90, specular: 0xffd9a0 })
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(0, SEA_LEVEL + 1.5, LAKE_Z + 700);
  group.add(lake);

  // --- Pine forest: dense tiered pines on the slopes and along the river -
  // A two-tier canopy (wide lower cone + smaller upper cone, merged into
  // one geometry with baked vertex colours) so a tree reads as a tree, not
  // a plain green cone. Per-tree tint variation, tight clumps on the
  // slopes, rows lining the river and the valley road, and a soft shadow
  // disc under every tree. All instanced: three draw calls for the forest.
  function tieredPineGeometry() {
    const lower = new THREE.ConeGeometry(9, 30, 7).toNonIndexed();
    const upper = new THREE.ConeGeometry(6.2, 20, 7).toNonIndexed();
    upper.translate(0, 20, 0); // upper cone sits on the lower cone's shoulders
    const pos = new Float32Array([...lower.attributes.position.array, ...upper.attributes.position.array]);
    const nor = new Float32Array([...lower.attributes.normal.array, ...upper.attributes.normal.array]);
    const uv = new Float32Array([...lower.attributes.uv.array, ...upper.attributes.uv.array]);
    const lc = lower.attributes.position.count;
    const uc = upper.attributes.position.count;
    const col = new Float32Array((lc + uc) * 3);
    const dark = new THREE.Color(0x2a4423);
    const light = new THREE.Color(0x3d6b2f);
    for (let i = 0; i < lc; i++) {
      col[i * 3] = dark.r;
      col[i * 3 + 1] = dark.g;
      col[i * 3 + 2] = dark.b;
    }
    for (let i = 0; i < uc; i++) {
      col[(lc + i) * 3] = light.r;
      col[(lc + i) * 3 + 1] = light.g;
      col[(lc + i) * 3 + 2] = light.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }
  const TREE_MAX = 1500;
  const pines = new THREE.InstancedMesh(
    tieredPineGeometry(),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    TREE_MAX
  );
  const trunkGeo = new THREE.CylinderGeometry(1.6, 2.4, 9, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3220 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_MAX);
  const shadowGeo = new THREE.CircleGeometry(11, 12);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadows = new THREE.InstancedMesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x0a1408, transparent: true, opacity: 0.32, depthWrite: false }),
    TREE_MAX
  );
  const treeTints = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xe8f0d8),
    new THREE.Color(0xc8d8b8),
  ];
  const dummy = new THREE.Object3D();
  let placed = 0;
  function plantTree(x, z) {
    if (placed >= TREE_MAX) return;
    const h = groundHeight(x, z);
    if (h < 8 || h > 760) return;
    // Clear of the river (and the ring corridor above it) and of the
    // lakeside village plot, so no tree ever grows through a house.
    if (Math.abs(x - riverX(z)) < 130) return;
    if (x > 200 && x < 800 && z > 1450 && z < 2100) return;
    const s = 0.7 + rand() * 1.3;
    const ry = rand() * Math.PI * 2;
    dummy.position.set(x, h + 15 * s, z);
    dummy.scale.set(s, s * (0.9 + rand() * 0.5), s);
    dummy.rotation.set(0, ry, 0);
    dummy.updateMatrix();
    pines.setMatrixAt(placed, dummy.matrix);
    pines.setColorAt(placed, treeTints[Math.floor(rand() * treeTints.length)]);
    dummy.position.set(x, h + 3 * s, z);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.set(x, h + 1.2, z);
    dummy.scale.set(s, 1, s);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    shadows.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  // Slope clumps: cluster centres, then tight rings of trees around them.
  for (let c = 0; c < 30; c++) {
    const cx = -2600 + rand() * 5200;
    const cz = -2800 + rand() * 4700;
    const ch = groundHeight(cx, cz);
    if (ch < 110 || ch > 700) continue;
    const n = 16 + Math.floor(rand() * 16);
    const cr = 60 + rand() * 120;
    for (let k = 0; k < n; k++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * cr;
      plantTree(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  }
  // Scattered slope trees to fill the gaps between clumps.
  let guard = 0;
  while (placed < 1050 && guard++ < 6000) {
    const x = -2900 + rand() * 5800;
    const z = -2900 + rand() * 4800;
    plantTree(x, z);
  }
  // Riverside + roadside rows: line the river and the valley road (the
  // road runs at riverX + 130, so its trees sit east of it, clear of the
  // road surface and of the ring corridor).
  for (let z = -2600; z <= 2000; z += 85) {
    const rx = riverX(z);
    for (const side of [-1, 1]) {
      if (rand() < 0.75) plantTree(rx + side * (150 + rand() * 110), z + (rand() - 0.5) * 60);
    }
    if (rand() < 0.5) plantTree(rx + 165 + rand() * 50, z + (rand() - 0.5) * 60);
  }
  pines.count = placed;
  trunks.count = placed;
  shadows.count = placed;
  if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
  group.add(pines, trunks, shadows);

  // --- Rock outcrops on the high slopes ----------------------------------
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x6a625c });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 120);
  let rplaced = 0;
  guard = 0;
  while (rplaced < 120 && guard++ < 4000) {
    const x = -2900 + rand() * 5800;
    const z = -2900 + rand() * 4800;
    const h = groundHeight(x, z);
    if (h < 500 || h > 1100) continue;
    const s = 14 + rand() * 30;
    dummy.position.set(x, h + s * 0.2, z);
    dummy.scale.set(s, s * (0.6 + rand() * 0.5), s);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.updateMatrix();
    rocks.setMatrixAt(rplaced++, dummy.matrix);
  }
  rocks.count = rplaced;
  group.add(rocks);

  // --- Valley road: a dark ribbon along the river ------------------------
  const roadPts = [];
  for (let z = -2600; z <= LAKE_Z; z += 100) roadPts.push(new THREE.Vector3(riverX(z) + 130, 0, z));
  const roadCurve = new THREE.CatmullRomCurve3(roadPts);
  const roadGeo = new THREE.PlaneGeometry(1, 1, 1, 60);
  const rdpos = roadGeo.attributes.position;
  for (let i = 0; i < rdpos.count; i++) {
    const t = rdpos.getY(i) + 0.5;
    const p = roadCurve.getPoint(t);
    const tangent = roadCurve.getTangent(t);
    const nx = -tangent.z;
    const nz = tangent.x;
    const w = rdpos.getX(i) * 11;
    rdpos.setXYZ(i, p.x + nx * w, groundHeight(p.x + nx * w, p.z + nz * w) + 1.2, p.z + nz * w);
  }
  roadGeo.computeVertexNormals();
  const road = new THREE.Mesh(
    roadGeo,
    new THREE.MeshLambertMaterial({ color: 0x3d3a36 })
  );
  group.add(road);

  // --- Lakeside village + valley cabins ----------------------------------
  // A real settlement, not scenery boxes: the lakeside village near the
  // carrier (warm walls, warm sloped roofs, lit dawn windows, doors,
  // chimneys with thin smoke) and small cabins scattered along the valley
  // road and the riverbank. Every building stands clear of the river and
  // the ring corridor (|dx| >= 150 from the river centreline) and clear
  // of the lake, so no house ever blocks a ring or a flight path.
  const village = new THREE.Group();
  village.name = 'lakeside-village';
  const wallMats = [0xe8dcc0, 0xf0e0b8, 0xd8e0e8, 0xe8c8a8].map(
    (c) => new THREE.MeshLambertMaterial({ color: c })
  );
  const roofMats = [0x8a4a30, 0xa86a35, 0x7a3a28, 0x9a5a2a].map(
    (c) => new THREE.MeshLambertMaterial({ color: c })
  );
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x4a3220 });
  const chimMat = new THREE.MeshLambertMaterial({ color: 0x6a625c });
  const smokeMat = new THREE.SpriteMaterial({
    map: blobTex,
    color: 0xd8d0c8,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  function buildHouse(w, d, hgt, wallMat, roofMat, chimney) {
    const house = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), wallMat);
    walls.position.y = hgt / 2;
    house.add(walls);
    // Sloped pyramid roof, warm terracotta/ochre/russet.
    const roofH = hgt * 0.62 + 3;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, roofH, 4), roofMat);
    roof.position.y = hgt + roofH / 2;
    roof.rotation.y = Math.PI / 4;
    house.add(roof);
    // Lit dawn windows: a pair on the front, one on the side.
    for (const wx of [-w * 0.25, w * 0.25]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, hgt * 0.2, 0.6), winMat);
      win.position.set(wx, hgt * 0.55, d / 2 + 0.3);
      house.add(win);
    }
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.6, hgt * 0.2, d * 0.22), winMat);
    sideWin.position.set(w / 2 + 0.3, hgt * 0.55, 0);
    house.add(sideWin);
    // Door, centred on the front between the windows.
    const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, hgt * 0.55, 0.6), doorMat);
    door.position.set(0, hgt * 0.275, d / 2 + 0.3);
    house.add(door);
    if (chimney) {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7, 2.2), chimMat);
      ch.position.set(w * 0.28, hgt + 4, -d * 0.18);
      house.add(ch);
      // Thin chimney smoke: two soft sprites rising and drifting.
      for (let s = 0; s < 2; s++) {
        const sm = new THREE.Sprite(smokeMat);
        sm.position.set(w * 0.28 + s * 2.5, hgt + 9 + s * 7, -d * 0.18 - s * 2);
        sm.scale.set(7 + s * 4, 7 + s * 4, 1);
        house.add(sm);
      }
    }
    return house;
  }
  // The village: ~20 houses on the lake's north shore, east side, just
  // north of the carrier's anchorage.
  let houses = 0;
  guard = 0;
  while (houses < 20 && guard++ < 200) {
    const bx = 250 + rand() * 510;
    const bz = 1500 + rand() * 540;
    const bh = groundHeight(bx, bz);
    if (bh < 8) continue;
    const w = 20 + rand() * 10;
    const d = 16 + rand() * 6;
    const hgt = 11 + rand() * 4;
    const house = buildHouse(
      w, d, hgt,
      wallMats[Math.floor(rand() * wallMats.length)],
      roofMats[Math.floor(rand() * roofMats.length)],
      rand() < 0.7
    );
    house.position.set(bx, bh, bz);
    house.rotation.y = rand() * Math.PI;
    village.add(house);
    houses++;
  }
  // Cabins along the valley road and the riverbank, clear of the rings.
  let cabins = 0;
  guard = 0;
  while (cabins < 10 && guard++ < 120) {
    const cz = -2400 + rand() * 3800;
    const side = rand() < 0.5 ? -1 : 1;
    const cx = riverX(cz) + side * (155 + rand() * 55);
    const ch = groundHeight(cx, cz);
    if (ch < 8) continue;
    const w = 13 + rand() * 4;
    const d = 11 + rand() * 3;
    const hgt = 8 + rand() * 2;
    const cabin = buildHouse(
      w, d, hgt,
      wallMats[Math.floor(rand() * wallMats.length)],
      roofMats[Math.floor(rand() * roofMats.length)],
      rand() < 0.5
    );
    cabin.position.set(cx, ch, cz);
    cabin.rotation.y = rand() * Math.PI;
    village.add(cabin);
    cabins++;
  }
  // A small wooden dock reaching into the lake.
  const dock = new THREE.Mesh(
    new THREE.BoxGeometry(10, 2, 90),
    new THREE.MeshLambertMaterial({ color: 0x6a4a2a })
  );
  dock.position.set(420, 3, LAKE_Z + 60);
  village.add(dock);
  group.add(village);

  // --- Valley mist: thin soft banks drifting low over the river ----------
  const mistMat = new THREE.SpriteMaterial({
    map: blobTex,
    color: 0xffe8d8,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Sprite(mistMat);
    const z = -2200 + rand() * 4200;
    const x = riverX(z) + (rand() - 0.5) * 500;
    m.position.set(x, groundHeight(x, z) + 26 + rand() * 30, z);
    m.scale.set(420 + rand() * 380, 60 + rand() * 50, 1);
    group.add(m);
  }

  scene.add(group);
  return { group, trees: placed, houses, cabins };
}

// --- USS AURORA (CVN-88) -------------------------------------------------
// Anchored on the lake at the valley mouth. Detailed island: stacked
// bridge decks, lit windows, radar mast with a rotating bar, whip
// antennas, funnel — never a white box.
export function buildCarrier(scene, blobTex) {
  const carrier = new THREE.Group();
  carrier.name = 'uss-aurora';
  const hullMat = new THREE.MeshLambertMaterial({ color: 0x3d4a55 });
  const deckMat = new THREE.MeshLambertMaterial({ color: 0x6a6f75 });
  const islandMat = new THREE.MeshLambertMaterial({ color: 0x8a8f94 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x2a2f36 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xbfe3ff });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(64, 22, 330), hullMat);
  hull.position.y = 2;
  carrier.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(32, 70, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.35);
  bow.position.set(0, 2, 198);
  carrier.add(bow);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(78, 3, 340), deckMat);
  deck.position.y = 14.5;
  carrier.add(deck);
  // Deck markings: centreline dashes and edge lights.
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf2f0e8 });
  for (let i = 0; i < 10; i++) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 14), dashMat);
    dash.position.set(0, 16.4, -150 + i * 33);
    carrier.add(dash);
  }
  for (let i = 0; i < 12; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 6), lightMat);
    lamp.position.set(i % 2 === 0 ? -38 : 38, 16.4, -160 + i * 30);
    carrier.add(lamp);
  }
  // "88" on the deck, built from small white slabs.
  const markMat = new THREE.MeshBasicMaterial({ color: 0xe8e6df });
  const eight = [[-6, 0], [6, 0], [-6, 8], [6, 8], [-6, -8], [6, -8]];
  for (const [ox, oz] of eight) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 3), markMat);
    m.position.set(ox - 14, 16.4, 120 + oz);
    carrier.add(m);
    const m2 = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 3), markMat);
    m2.position.set(ox + 14, 16.4, 120 + oz);
    carrier.add(m2);
  }

  // Island: three stacked decks with lit bridge windows, mast, antennas.
  const island = new THREE.Group();
  island.position.set(26, 16, 30);
  const d1 = new THREE.Mesh(new THREE.BoxGeometry(16, 12, 34), islandMat);
  d1.position.y = 6;
  const d2 = new THREE.Mesh(new THREE.BoxGeometry(13, 9, 26), islandMat);
  d2.position.y = 16;
  const d3 = new THREE.Mesh(new THREE.BoxGeometry(11, 7, 20), islandMat);
  d3.position.y = 24;
  island.add(d1, d2, d3);
  // Bridge windows: a lit strip around the top deck.
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.6, 20.6), winMat);
  bridge.position.y = 26;
  island.add(bridge);
  const winRow = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.8, 26.6), winMat);
  winRow.position.y = 17;
  island.add(winRow);
  // Funnel with a dark cap.
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4, 12, 8), darkMat);
  funnel.position.set(-2, 33, -12);
  island.add(funnel);
  // Radar mast + rotating scanner bar.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 16, 6), darkMat);
  mast.position.set(0, 35, 6);
  island.add(mast);
  const scanner = new THREE.Mesh(new THREE.BoxGeometry(12, 1, 1.6), darkMat);
  scanner.position.set(0, 43, 6);
  island.add(scanner);
  island.userData.scanner = scanner;
  // Whip antennas, thin and tall.
  for (const [ax, az, ah] of [[-6, -14, 14], [6, -14, 11], [-6, 14, 12], [6, 14, 16]]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, ah, 4), darkMat);
    ant.position.set(ax, 28 + ah / 2, az);
    island.add(ant);
  }
  carrier.add(island);

  // Parked jets on deck (simple silhouettes) and crew dots.
  const parkedMat = new THREE.MeshLambertMaterial({ color: 0xd8d5cc });
  for (const [px, pz, ry] of [[-22, -120, 0.3], [-22, -60, -0.2], [22, 130, 2.8]]) {
    const pj = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 16, 8), parkedMat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 2;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 4), parkedMat);
    wing.position.y = 2;
    pj.add(body, wing);
    pj.position.set(px, 16, pz);
    pj.rotation.y = ry;
    carrier.add(pj);
  }
  const crewCols = [0xffd23f, 0x3fd2ff, 0xff5a3c, 0x7dff5a];
  const crewRand = mulberry32(99);
  for (let i = 0; i < 10; i++) {
    const crew = new THREE.Mesh(
      new THREE.CapsuleGeometry(1.1, 2.2, 2, 6),
      new THREE.MeshLambertMaterial({ color: crewCols[i % crewCols.length] })
    );
    crew.position.set(-30 + crewRand() * 60, 18.5, -140 + crewRand() * 280);
    carrier.add(crew);
  }

  // Anchored on the lake at the valley mouth, deck running north-south:
  // the catapult launches north, straight up the valley between the peaks.
  carrier.position.set(0, 0, 2550);
  carrier.rotation.y = 0.1;
  scene.add(carrier);
  return {
    group: carrier,
    // Deck top in world space, for takeoff / landing.
    deckY: 16.5,
    update(dt) {
      island.userData.scanner.rotation.y += dt * 1.4;
    },
  };
}
