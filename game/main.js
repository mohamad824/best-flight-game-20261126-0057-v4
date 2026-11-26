// main.js — DANGER ZONE, v4 MOUNTAIN VALLEY.
// Flight model, mission flow, chase/cockpit camera, dogfight wiring and
// the debug hooks the play-test harness drives (window.__DZ).
import { mulberry32, clamp, lerp, formatClock } from './rng.js';
import { buildCloudField, buildDawnLights, makeSkyDome, makeSun, makeSoftBlobTexture } from './sky.js';
import { buildTerrain, buildCarrier, groundHeight, riverX, WORLD } from './terrain.js';
import { buildEnemyShip, SHIP_HOME } from './ship.js';
import { buildFighter, buildPropPlane, buildBomber, LIVERIES, VARIANTS } from './jet.js';
import { TracerPool, MissilePool, ExplosionPool, makeEnemy, updateEnemy } from './combat.js';
import { MISSIONS, UPGRADES, draftUpgrades, gradeFor, OUTCOMES } from './missions.js';
import { buildHud, updateFlightHud, showToast } from './hud.js';
import { buildAudio } from './audio.js';

const THREE = window.THREE;
const KTS = 0.514; // knots to world units per second

// ---------------------------------------------------------------- boot
const canvasWrap = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
canvasWrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe08a6b, 1800, 7800);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 20000);
camera.position.set(0, 100, 200);

const blobTex = makeSoftBlobTexture();
scene.add(makeSkyDome());
scene.add(makeSun(blobTex));
buildDawnLights(scene);
const terrainInfo = buildTerrain(scene, blobTex);
const carrier = buildCarrier(scene, blobTex);
// The enemy destroyer DUSKFANG, anchored on the lake east of AURORA.
const enemyShip = buildEnemyShip(scene, blobTex);
const clouds = buildCloudField(scene);

const tracers = new TracerPool(scene, 60);
const missiles = new MissilePool(scene, 8);
const explosions = new ExplosionPool(scene, 10);

// ---------------------------------------------------------------- state
const G = {
  screen: 'title', // title | takeoff | fly | draft | results
  paused: false,
  cockpit: false,
  missionIndex: 0,
  missionTime: 0,
  totalTime: 0,
  score: 0,
  chain: 1,
  bestChain: 1,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  missilesFired: 0,
  carrierHp: 100,
  upgradesHeld: [],
  draftCards: [],
  // Player aircraft: starts on the carrier deck at the lake, heading
  // north up the valley between the peaks.
  pos: new THREE.Vector3(0, 20, 2680),
  heading: Math.PI,
  pitch: 0,
  bank: 0,
  speed: 0, // knots
  throttle: 0, // 0..100
  burner: false,
  gearDown: true,
  fuel: 100,
  maxFuel: 100,
  hull: 100,
  maxHull: 100,
  armour: 1,
  gunMul: 1,
  burnerMul: 1,
  maxMissiles: 4,
  missilesLeft: 4,
  lockTimer: 0,
  lockTarget: null,
  lockWarnT: 0,
  autoClimb: 0, // seconds of gentle auto-climb right after liftoff
  // Aircraft selection: index into VARIANTS (5 jets + prop + bomber).
  variantIndex: 0,
  speedMul: 1, // top-speed multiplier of the selected aircraft
  agiMul: 1, // turn-rate multiplier of the selected aircraft
  rings: [],
  ringsPassed: 0,
  bandits: [],
  ace: null,
  acePhase: 1,
  time: 0,
};

function buildAircraft(v) {
  const livery = { body: v.body, dark: v.dark, accent: v.accent };
  if (v.kind === 'prop') return buildPropPlane(livery);
  if (v.kind === 'bomber') return buildBomber(livery);
  return buildFighter(livery, { wing: v.wing, finCant: v.finCant, finH: v.finH, stab: v.stab });
}

let jet = buildAircraft(VARIANTS[0]);
scene.add(jet);
// Pinned cover composition (set by stageScene('cover'), read by coverPin).
// Null in normal play; only the screenshot driver ever sets it.
let coverPinState = null;
const hud = buildHud();
hud.variantBtns.forEach((b, i) => {
  b.onclick = () => selectVariant(i, false);
});
hud.setVariantPicker(0);
const audio = buildAudio();
const keys = {};

// Ring meshes: orange torus gates along the river gorge.
const ringMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.95 });
const ringGeo = new THREE.TorusGeometry(55, 4, 10, 28);
function spawnRings(count) {
  clearRings();
  const rand = mulberry32(3131);
  for (let i = 0; i < count; i++) {
    const z = -2100 + i * 840 + rand() * 200;
    const m = new THREE.Mesh(ringGeo, ringMat);
    m.position.set(riverX(z), 110 + rand() * 60, z);
    m.rotation.y = Math.PI / 2;
    scene.add(m);
    G.rings.push({ mesh: m, passed: false });
  }
}
function clearRings() {
  for (const r of G.rings) scene.remove(r.mesh);
  G.rings = [];
  G.ringsPassed = 0;
}
function clearEnemies() {
  for (const b of G.bandits) scene.remove(b.mesh);
  G.bandits = [];
  if (G.ace) {
    scene.remove(G.ace.mesh);
    G.ace = null;
  }
}

// ---------------------------------------------------------------- helpers
function forwardVec() {
  return new THREE.Vector3(
    Math.sin(G.heading) * Math.cos(G.pitch),
    Math.sin(G.pitch),
    Math.cos(G.heading) * Math.cos(G.pitch)
  );
}
function headingDeg() {
  return ((180 - (G.heading * 180) / Math.PI) % 360 + 360) % 360;
}
function gForce() {
  return 1 + (Math.abs(G.bank) / 0.96) * (G.speed / 420) * 2.6;
}
function carrierDeckRect() {
  return { x0: -39, x1: 39, z0: 2380, z1: 2720 };
}
function onCarrierDeck() {
  const r = carrierDeckRect();
  return G.pos.x > r.x0 && G.pos.x < r.x1 && G.pos.z > r.z0 && G.pos.z < r.z1;
}
function winLoseLine() {
  const m = MISSIONS[G.missionIndex];
  return 'WIN: ' + m.win + ' · LOSE: ' + m.lose;
}
function objectiveLine() {
  const m = MISSIONS[G.missionIndex];
  if (m.id === 1) {
    return 'RINGS ' + G.ringsPassed + ' / ' + m.rings + ' · BANDITS DOWN ' + G.kills + ' / ' + m.bandits;
  }
  if (m.id === 2) {
    const down = G.kills;
    const shipPct = enemyShip.alive ? Math.round((enemyShip.hp / enemyShip.maxHp) * 100) : 0;
    return 'BANDITS ' + down + '/' + m.bandits + ' · DUSKFANG ' + shipPct + '%';
  }
  return 'ACE DUEL · PHASE ' + G.acePhase + ' / 3';
}
function hudState() {
  return {
    score: G.score,
    chain: G.chain,
    missionTime: G.missionTime,
    winLoseLine: winLoseLine(),
    altFt: G.pos.y * 3.28,
    speedKts: G.speed,
    headingDeg: headingDeg(),
    gearDown: G.gearDown,
    fuelPct: (G.fuel / G.maxFuel) * 100,
    hullPct: (G.hull / G.maxHull) * 100,
    gForce: gForce(),
    throttlePct: G.throttle,
    burner: G.burner,
    objectiveLine: objectiveLine(),
    carrierHp: G.carrierHp,
    aceActive: !!G.ace && G.ace.alive,
    aceHp: G.ace ? Math.max(0, G.ace.hp) : 0,
    aceMaxHp: G.ace ? G.ace.maxHp : 300,
    acePhase: G.acePhase,
    shipAlive: enemyShip.alive,
    shipHp: Math.max(0, enemyShip.hp),
    shipMaxHp: enemyShip.maxHp,
    missiles: G.missilesLeft,
    variantName: VARIANTS[G.variantIndex].name,
    // Live tactical map: player, carrier, ship, bandits, ace, rings.
    map: {
      player: { x: G.pos.x, z: G.pos.z, heading: G.heading },
      carrier: { x: 0, z: 2550 },
      ship: enemyShip.alive ? { x: enemyShip.pos.x, z: enemyShip.pos.z } : null,
      bandits: G.bandits.filter((b) => b.alive).map((b) => ({ x: b.pos.x, z: b.pos.z })),
      ace: G.ace && G.ace.alive ? { x: G.ace.pos.x, z: G.ace.pos.z } : null,
      rings: G.rings.map((r) => ({ x: r.mesh.position.x, z: r.mesh.position.z, passed: r.passed })),
    },
  };
}

// ---------------------------------------------------------------- combat wiring
const combatCtx = {
  get time() {
    return G.time;
  },
  tracers,
  missiles,
  carrierPos: new THREE.Vector3(0, 0, 2550),
  // The player as a missile target: alive only while actually flying.
  // mesh is a getter so a mid-flight aircraft swap retargets instantly.
  playerTarget: {
    get mesh() {
      return jet;
    },
    get alive() {
      return G.screen === 'fly' || G.screen === 'takeoff';
    },
  },
  damagePlayer(dmg, from) {
    if (G.screen !== 'fly' && G.screen !== 'takeoff') return;
    G.hull -= dmg * G.armour;
    G.chain = 1;
    flashDamage();
    if (G.hull <= 0) {
      G.hull = 0;
      endMission(false, 'loseHull');
    }
  },
  lockWarning(sec) {
    G.lockWarnT = Math.max(G.lockWarnT, sec);
    hud.lockWarn.classList.remove('hidden');
    audio.lock();
  },
};

function flashDamage() {
  const f = document.getElementById('damage-flash');
  f.style.background = ''; // back to the red CSS gradient
  f.style.opacity = '0.45';
  setTimeout(() => { f.style.opacity = '0'; }, 180);
}

// Brief gold flash for an aircraft swap (the damage flash element reused
// with a gold gradient; the background is cleared so the next damage
// flash is red again).
function swapFlash() {
  const f = document.getElementById('damage-flash');
  f.style.background = 'radial-gradient(ellipse at center, transparent 55%, rgba(255, 179, 71, 0.55) 100%)';
  f.style.opacity = '0.45';
  setTimeout(() => { f.style.opacity = '0'; f.style.background = ''; }, 180);
}

// (Re)apply the selected aircraft's base stats, then re-apply every held
// upgrade on top, so a mid-flight swap keeps the draft bonuses and a
// fresh campaign starts from the variant's base.
function applyVariantStats() {
  const v = VARIANTS[G.variantIndex];
  const hullFrac = G.maxHull > 0 ? G.hull / G.maxHull : 1;
  const fuelFrac = G.maxFuel > 0 ? G.fuel / G.maxFuel : 1;
  G.maxHull = v.hull;
  G.maxFuel = 100;
  G.armour = v.armour;
  G.gunMul = v.gun;
  G.burnerMul = v.burner;
  G.speedMul = v.speed;
  G.agiMul = v.agi;
  G.maxMissiles = v.missiles ?? 4;
  for (const name of G.upgradesHeld) {
    const u = UPGRADES.find((x) => x.name === name);
    if (u) u.apply(G);
  }
  G.hull = Math.max(1, Math.round(hullFrac * G.maxHull));
  G.fuel = Math.round(fuelFrac * G.maxFuel);
  G.missilesLeft = Math.min(G.missilesLeft, G.maxMissiles);
}

function rebuildJet() {
  scene.remove(jet);
  jet = buildAircraft(VARIANTS[G.variantIndex]);
  scene.add(jet);
  jet.visible = !G.cockpit;
  updateJetMesh(0);
}

// Pick aircraft i (0-6). On the title it just changes the pick (and the
// jet on the deck behind the menu); in flight it swaps the aircraft live
// with a toast + gold flash.
function selectVariant(i, announce) {
  if (i < 0 || i >= VARIANTS.length) return;
  const changed = i !== G.variantIndex;
  G.variantIndex = i;
  hud.setVariantPicker(i);
  if (!changed) return;
  applyVariantStats();
  rebuildJet();
  if (announce) {
    showToast(hud, 'AIRCRAFT CHANGED — ' + VARIANTS[i].name, 2600);
    swapFlash();
  }
}

function fireGuns() {
  const nose = G.pos.clone().add(forwardVec().multiplyScalar(8));
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  tracers.fire(nose, dir, 1100, 0xffe9a8, 0.8);
  audio.gun();
  G.shotsFired++;
  // Hit test: smallest angle to the aim ray wins.
  let best = null;
  let bestDot = 0.9985;
  const targets = [...G.bandits, G.ace].filter((e) => e && e.alive);
  for (const e of targets) {
    const to = e.pos.clone().sub(nose);
    const dist = to.length();
    if (dist > 1100) continue;
    to.normalize();
    const dot = to.dot(dir);
    const need = 0.9985 - Math.min(0.004, 220 / dist);
    if (dot > Math.max(bestDot, need)) {
      bestDot = dot;
      best = e;
    }
  }
  if (best) {
    G.shotsHit++;
    damageEnemy(best, 9 * G.gunMul, true);
    explosions.burst(best.pos.clone(), false);
    return;
  }
  // The enemy ship is a big target: a ray-sphere test against its hull.
  // Guns out-range the ship's AA, so a careful pilot can strafe it from
  // outside its flak envelope.
  if (enemyShip.alive && enemyShip.state === 'afloat') {
    const toShip = enemyShip.pos.clone().sub(nose);
    const distShip = toShip.length();
    if (distShip < 1100 && distShip > 30) {
      const along = toShip.clone().normalize().dot(dir);
      const closest = nose.clone().add(dir.clone().multiplyScalar(along * distShip));
      if (closest.distanceTo(enemyShip.pos.clone().add(new THREE.Vector3(0, 8, 0))) < 95) {
        G.shotsHit++;
        damageShip(9 * G.gunMul);
        explosions.burst(closest, false);
      }
    }
  }
}

function damageEnemy(e, dmg, byPlayer) {
  e.hp -= dmg;
  if (e.hp <= 0 && e.alive) {
    e.alive = false;
    explosions.burst(e.pos.clone(), e.kind === 'ace');
    audio.explosion(e.kind === 'ace');
    scene.remove(e.mesh);
    if (e.kind === 'ace') {
      G.score += 1500 * G.chain;
      G.kills++;
      endMission(true, 'win');
      return;
    }
    G.kills++;
    G.score += 100 * G.chain;
    G.chain = Math.min(9, G.chain + 1);
    G.bestChain = Math.max(G.bestChain, G.chain);
    showToast(hud, e.name + ' DOWN  ·  +' + 100 * (G.chain - 1) + '  ·  CHAIN ×' + G.chain);
    checkMissionWin();
  }
}

function damageShip(dmg) {
  if (!enemyShip.alive || enemyShip.state !== 'afloat') return;
  enemyShip.hp -= dmg;
  if (enemyShip.hp <= 0) {
    enemyShip.hp = 0;
    enemyShip.state = 'sinking';
    enemyShip.sinkT = 0;
    explosions.burst(enemyShip.pos.clone().add(new THREE.Vector3(0, 14, 0)), true);
    audio.explosion(true);
    G.score += 800 * G.chain;
    G.chain = Math.min(9, G.chain + 1);
    G.bestChain = Math.max(G.bestChain, G.chain);
    showToast(hud, 'DUSKFANG SUNK  ·  +' + 800 * (G.chain - 1) + '  ·  CHAIN ×' + G.chain, 3200);
    checkMissionWin();
  }
}

function fireMissile() {
  if (G.missilesLeft <= 0) {
    showToast(hud, 'NO MISSILES LEFT');
    return;
  }
  const target = G.lockTarget && G.lockTarget.alive ? G.lockTarget : nearestEnemyInCone();
  if (!target) {
    showToast(hud, 'NO LOCK — POINT AT A BANDIT');
    return;
  }
  G.missilesLeft--;
  G.missilesFired++;
  const nose = G.pos.clone().add(forwardVec().multiplyScalar(8));
  missiles.fire(nose, forwardVec(), target, true);
  audio.missile();
  showToast(hud, 'FOX TWO — ' + target.name);
}

function nearestEnemyInCone() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  let best = null;
  let bestDot = 0.9;
  const targets = [...G.bandits, G.ace].filter((x) => x && x.alive);
  // The ship is a big, slow target: it locks at a slightly wider cone so
  // a missile run on DUSKFANG does not need a pixel-perfect aim.
  if (enemyShip.alive && enemyShip.state === 'afloat') targets.push(enemyShip);
  for (const e of targets) {
    const to = e.pos.clone().sub(G.pos).normalize();
    const dot = to.dot(dir);
    const need = e.kind === 'ship' ? 0.9 : 0.94;
    if (dot > Math.max(bestDot, need)) {
      bestDot = dot;
      best = e;
    }
  }
  return best;
}

// ---------------------------------------------------------------- missions
function resetPlayerForMission() {
  jet.visible = true;
  G.pos.set(0, 20, 2680);
  G.heading = Math.PI; // north, up the valley between the peaks
  G.pitch = 0;
  G.bank = 0;
  G.speed = 0;
  G.throttle = 0;
  G.burner = false;
  G.gearDown = true;
  G.fuel = G.maxFuel;
  G.missilesLeft = G.maxMissiles;
  G.lockTimer = 0;
  G.lockTarget = null;
  G.missionTime = 0;
  G.acePhase = 1;
}

function startMission(index) {
  G.missionIndex = index;
  const m = MISSIONS[index];
  clearRings();
  clearEnemies();
  // A fresh sortie faces a fresh DUSKFANG: the destroyer is repaired and
  // reinforced between missions, so mission 2 always has a ship to sink.
  enemyShip.reset();
  resetPlayerForMission();
  G.screen = 'takeoff';
  hud.show(hud.flight);
  hud.missionTitle.textContent = m.title;
  hud.missionBrief.textContent = m.brief;
  hud.winLose.textContent = winLoseLine();
  if (m.rings > 0) spawnRings(m.rings);
  showToast(hud, m.title + ' — THROTTLE UP TO LAUNCH', 3200);
}

function spawnBandits(count) {
  const rand = mulberry32(5150 + G.missionIndex * 131);
  for (let i = 0; i < count; i++) {
    const e = makeEnemy(scene, 'bandit', rand);
    e.name = 'ADDER-' + (i + 1);
    const ang = rand() * Math.PI * 2;
    e.pos.set(
      clamp(-1100 + rand() * 2200, -2600, 2600),
      620 + rand() * 320,
      -1800 + rand() * 3600
    );
    e.heading = ang;
    G.bandits.push(e);
  }
}

function spawnAce() {
  const rand = mulberry32(7777);
  const ace = makeEnemy(scene, 'ace', rand);
  ace.name = 'NIGHTHAWK';
  const ahead = forwardVec().multiplyScalar(600);
  ace.pos.set(G.pos.x + ahead.x, G.pos.y + 120, G.pos.z + ahead.z);
  ace.heading = G.heading;
  G.ace = ace;
  G.acePhase = 1;
  showToast(hud, '☠ NIGHTHAWK IS HERE — THREE PHASES', 3200);
}

function checkMissionWin() {
  const m = MISSIONS[G.missionIndex];
  if (m.id === 1) {
    if (G.ringsPassed >= m.rings && G.bandits.every((b) => !b.alive)) endMission(true, 'win');
  } else if (m.id === 2) {
    // A sinking DUSKFANG counts as sunk: the kill is decided the moment
    // her hull fails, even though she takes ~5 s to roll under.
    if (G.bandits.length > 0 && G.bandits.every((b) => !b.alive) && enemyShip.state !== 'afloat') endMission(true, 'win');
  }
}

function endMission(won, reasonKey) {
  if (G.screen === 'results' || G.screen === 'draft') return;
  const m = MISSIONS[G.missionIndex];
  if (won) {
    G.score += 500;
    if (G.missionIndex < 2) {
      enterDraft();
      return;
    }
    showResults(true, 'win');
  } else {
    showResults(false, reasonKey);
  }
}

function enterDraft() {
  G.screen = 'draft';
  G.draftCards = draftUpgrades(G.missionIndex);
  hud.cardEls.forEach((c, i) => {
    const u = G.draftCards[i];
    c.name.textContent = u.name;
    c.desc.textContent = u.desc;
    c.root.onclick = () => pickUpgrade(i);
  });
  hud.show(hud.draft);
  audio.click();
}

function pickUpgrade(i) {
  const u = G.draftCards[i];
  if (!u) return;
  u.apply(G);
  G.upgradesHeld.push(u.name);
  G.fuel = G.maxFuel;
  G.hull = Math.min(G.maxHull, G.hull + 20);
  audio.click();
  showToast(hud, u.name + ' FITTED');
  startMission(G.missionIndex + 1);
}

function showResults(won, reasonKey) {
  G.screen = 'results';
  const grade = won ? gradeFor(G.score, (G.hull / G.maxHull) * 100, (G.fuel / G.maxFuel) * 100, G.totalTime) : '—';
  hud.resHeadline.textContent = won ? OUTCOMES.win : OUTCOMES[reasonKey] || OUTCOMES.loseHull;
  hud.resHeadline.style.color = won ? '#ffb347' : '#ff5a3c';
  hud.resGrade.textContent = grade;
  const acc = G.shotsFired > 0 ? Math.round((G.shotsHit / G.shotsFired) * 100) : 0;
  const rows = [
    ['FINAL SCORE', G.score.toLocaleString('en-US')],
    ['GRADE', grade],
    ['BANDITS DOWN', String(G.kills)],
    ['BEST CHAIN', '×' + G.bestChain],
    ['GUN ACCURACY', acc + '% (' + G.shotsHit + '/' + G.shotsFired + ')'],
    ['MISSILES FIRED', String(G.missilesFired)],
    ['HULL REMAINING', Math.round((G.hull / G.maxHull) * 100) + '%'],
    ['FUEL REMAINING', Math.round((G.fuel / G.maxFuel) * 100) + '%'],
    ['CARRIER HEALTH', Math.round(G.carrierHp) + '%'],
    ['UPGRADES HELD', G.upgradesHeld.join(', ') || 'none'],
    ['TIME', formatClock(G.totalTime)],
  ];
  hud.resRows.innerHTML = rows.map(([k, v]) => '<div class="res-row"><span>' + k + '</span><b>' + v + '</b></div>').join('');
  hud.show(hud.results);
}

function resetCampaign() {
  coverPinState = null;
  G.score = 0;
  G.chain = 1;
  G.bestChain = 1;
  G.kills = 0;
  G.shotsFired = 0;
  G.shotsHit = 0;
  G.missilesFired = 0;
  G.carrierHp = 100;
  G.totalTime = 0;
  G.upgradesHeld = [];
  applyVariantStats();
  // A fresh campaign starts with a fresh aircraft: full hull and fuel.
  // (Previously hull carried over from a lost campaign.)
  G.hull = G.maxHull;
  G.fuel = G.maxFuel;
  G.missilesLeft = G.maxMissiles;
  G.screen = 'title';
  hud.show(hud.title);
}

// ---------------------------------------------------------------- input
window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  keys[ev.code] = true;
  audio.unlock();
  if (ev.code === 'Enter') {
    if (G.screen === 'title') {
      audio.click();
      resetCampaign();
      startMission(0);
    } else if (G.screen === 'results') {
      audio.click();
      resetCampaign();
    }
  }
  if (ev.code === 'KeyP' && (G.screen === 'fly' || G.screen === 'takeoff' || G.paused)) {
    G.paused = !G.paused;
    hud.show(G.paused ? hud.pause : hud.flight);
  }
  if (ev.code === 'KeyR' && G.paused) {
    G.paused = false;
    startMission(G.missionIndex);
  }
  if (ev.code === 'KeyC' && (G.screen === 'fly' || G.screen === 'takeoff')) {
    G.cockpit = !G.cockpit;
    jet.visible = !G.cockpit;
  }
  if (ev.code === 'KeyG' && (G.screen === 'fly' || G.screen === 'takeoff')) {
    G.gearDown = !G.gearDown;
    showToast(hud, G.gearDown ? 'GEAR DOWN' : 'GEAR UP');
  }
  if (ev.code === 'KeyM') audio.setMuted(!audio.isMuted());
  if (ev.code === 'KeyN' && (G.screen === 'fly' || G.screen === 'takeoff')) {
    hud.minimap.classList.toggle('hidden');
    showToast(hud, hud.minimap.classList.contains('hidden') ? 'MAP OFF' : 'MAP ON');
  }
  if (ev.code === 'KeyF' && G.screen === 'fly') fireMissile();
  if (G.screen === 'draft') {
    if (ev.code === 'Digit1') pickUpgrade(0);
    if (ev.code === 'Digit2') pickUpgrade(1);
    if (ev.code === 'Digit3') pickUpgrade(2);
  }
  // Aircraft select / live swap: 1-7 on the title picks, 1-7 in flight
  // swaps the aircraft mid-air. Never on the draft screen (digits there
  // are upgrade picks).
  if (ev.code.startsWith('Digit')) {
    const n = Number(ev.code.slice(5));
    if (G.screen === 'title' && n >= 1 && n <= VARIANTS.length) selectVariant(n - 1, false);
    else if ((G.screen === 'fly' || G.screen === 'takeoff') && n >= 1 && n <= VARIANTS.length) selectVariant(n - 1, true);
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) ev.preventDefault();
});
window.addEventListener('keyup', (ev) => {
  keys[ev.code] = false;
});
hud.startBtn.addEventListener('click', () => {
  audio.unlock();
  audio.click();
  resetCampaign();
  startMission(0);
});
hud.againBtn.addEventListener('click', () => {
  audio.click();
  resetCampaign();
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- per-frame
let lastT = performance.now();
let gunTimer = 0;

function updatePlayer(dt) {
  // Throttle.
  if (keys.KeyW) G.throttle = Math.min(100, G.throttle + 55 * dt);
  if (keys.KeyS) G.throttle = Math.max(0, G.throttle - 55 * dt);
  G.burner = !!keys.ShiftLeft || !!keys.ShiftRight;
  const targetSpeed = (120 + G.throttle * 4.0 + (G.burner ? 150 * G.burnerMul : 0)) * G.speedMul;
  G.speed = lerp(G.speed, Math.min(680 * G.speedMul, targetSpeed), dt * 0.55);

  // Bank + pitch.
  const bankTarget = (keys.ArrowLeft ? -0.96 : 0) + (keys.ArrowRight ? 0.96 : 0);
  G.bank = lerp(G.bank, bankTarget, dt * 3.2 * G.agiMul);
  const turnRate = -G.bank * (0.35 + G.speed / 900) * G.agiMul;
  G.heading += turnRate * dt;
  const pitchTarget = (keys.ArrowUp ? 0.42 : 0) + (keys.ArrowDown ? -0.42 : 0);
  // Auto-climb right after liftoff: hold a gentle climb until clear of
  // the valley floor, unless the pilot is already diving.
  const pitchGoal = G.autoClimb > 0 ? Math.max(pitchTarget, 0.35) : pitchTarget;
  if (G.autoClimb > 0) G.autoClimb -= dt;
  G.pitch = lerp(G.pitch, pitchGoal, dt * 2.6);
  if (G.speed < 140 && G.screen === 'fly') G.pitch = lerp(G.pitch, -0.3, dt * 1.2); // stall: nose drops

  // Move.
  const fwd = forwardVec();
  G.pos.addScaledVector(fwd, G.speed * KTS * dt);
  G.pos.x = clamp(G.pos.x, -WORLD, WORLD);
  G.pos.z = clamp(G.pos.z, -WORLD, WORLD);

  // Fuel burn.
  const burn = (0.10 + (G.throttle / 100) * 0.16 + (G.burner ? 0.42 : 0)) * dt;
  G.fuel -= burn;
  if (G.fuel <= 0) {
    G.fuel = 0;
    endMission(false, 'loseFuel');
    return;
  }

  // Guns.
  gunTimer -= dt;
  if (keys.Space && G.screen === 'fly' && gunTimer <= 0) {
    gunTimer = 0.085;
    fireGuns();
  }

  // Missile lock: track the enemy nearest the reticle.
  const target = nearestEnemyInCone();
  if (target) {
    if (G.lockTarget === target) G.lockTimer += dt;
    else {
      G.lockTarget = target;
      G.lockTimer = 0;
    }
  } else {
    G.lockTarget = null;
    G.lockTimer = 0;
  }

  // Terrain / water collision, with carrier landing handled first: gear
  // down, slow, over the deck and near deck height is a safe trap.
  // Water (lake or river) sits at y ~ 0: anywhere the ground is below 2,
  // the surface is the limit.
  const gh = groundHeight(G.pos.x, G.pos.z);
  const minAlt = gh < 2 ? 4 : gh + 3;
  if (G.screen === 'fly' || G.screen === 'takeoff') {
    if (
      G.screen === 'fly' && onCarrierDeck() && G.gearDown && G.speed < 170 &&
      G.pos.y <= carrier.deckY + 6 && G.pos.y >= carrier.deckY - 4
    ) {
      G.pos.y = carrier.deckY + 1.5;
      G.speed = 0;
      G.fuel = G.maxFuel;
      showToast(hud, 'TRAPPED ABOARD AURORA — REFUELLED', 2600);
    } else if (G.pos.y <= minAlt) {
      if (G.screen === 'takeoff' && onCarrierDeck() && G.gearDown && G.speed < 190) {
        // Still rolling on deck — hold at deck height.
        G.pos.y = carrier.deckY + 1.5;
      } else {
        explosions.burst(G.pos.clone(), true);
        audio.explosion(true);
        jet.visible = false;
        endMission(false, 'loseTerrain');
        return;
      }
    }
  }

  // Takeoff: lift off the deck once fast enough, then climb away from the
  // valley floor on a short auto-climb so a level deck departure never
  // flies straight into the meadow.
  if (G.screen === 'takeoff') {
    G.pos.y = carrier.deckY + 1.5;
    if (G.speed > 155) {
      G.screen = 'fly';
      G.gearDown = false;
      G.autoClimb = 3.0;
      showToast(hud, 'AIRBORNE — ' + MISSIONS[G.missionIndex].title, 2600);
      const m = MISSIONS[G.missionIndex];
      if (m.id === 2) spawnBandits(m.bandits);
      if (m.id === 3) spawnAce();
      if (m.id === 1) {
        // Bandits jump the player over the ridges once the rings are flown.
      }
    }
  }

  // Rings.
  if (G.screen === 'fly' && MISSIONS[G.missionIndex].id === 1) {
    for (const r of G.rings) {
      if (r.passed) continue;
      if (G.pos.distanceTo(r.mesh.position) < 52) {
        r.passed = true;
        G.ringsPassed++;
        G.score += 250;
        r.mesh.material = new THREE.MeshBasicMaterial({ color: 0x7dff5a, transparent: true, opacity: 0.5 });
        audio.ring();
        showToast(hud, 'RING ' + G.ringsPassed + ' / ' + MISSIONS[0].rings + '  ·  +250');
        if (G.ringsPassed >= MISSIONS[0].rings && G.bandits.length === 0) {
          spawnBandits(2);
          showToast(hud, 'BANDITS INBOUND OVER THE RIDGES', 2800);
        }
        checkMissionWin();
      }
    }
  }

  // Bandits reaching the carrier (mission 2).
  for (const b of G.bandits) {
    if (!b.alive) continue;
    const d = b.pos.distanceTo(combatCtx.carrierPos);
    if (d < 320) {
      b.alive = false;
      scene.remove(b.mesh);
      explosions.burst(b.pos.clone(), true);
      G.carrierHp -= 18;
      showToast(hud, 'BANDIT HIT THE CARRIER — ' + Math.round(G.carrierHp) + '%', 2600);
      if (G.carrierHp <= 0) {
        G.carrierHp = 0;
        endMission(false, 'loseCarrier');
        return;
      }
      checkMissionWin();
    }
  }

  // Ace phases.
  if (G.ace && G.ace.alive) {
    const phase = G.ace.hp > 200 ? 1 : G.ace.hp > 100 ? 2 : 3;
    if (phase !== G.acePhase) {
      G.acePhase = phase;
      G.ace.phase = phase;
      showToast(hud, 'NIGHTHAWK — PHASE ' + phase + ' / 3', 2600);
    }
  }

  // Mission clock.
  G.missionTime += dt;
  G.totalTime += dt;
  const m = MISSIONS[G.missionIndex];
  if (G.missionTime > m.timeLimit) endMission(false, 'loseTime');

  // Lock warning countdown.
  if (G.lockWarnT > 0) {
    G.lockWarnT -= dt;
    if (G.lockWarnT <= 0) hud.lockWarn.classList.add('hidden');
  }

  audio.setEngine(G.throttle / 100, G.burner);
}

function updateCamera(dt) {
  const fwd = forwardVec();
  if (G.cockpit) {
    const eye = G.pos.clone().add(fwd.clone().multiplyScalar(2.5));
    eye.y += 1.6;
    camera.position.lerp(eye, Math.min(1, dt * 14));
    camera.lookAt(G.pos.clone().add(fwd.clone().multiplyScalar(120)));
    // Roll with the bank around the camera's own forward axis. Never
    // assign rotation.z after lookAt: for a south-facing camera the
    // Euler extraction flips and the whole view goes upside down.
    camera.rotateZ(-G.bank * 0.35);
    return;
  }
  const back = fwd.clone().multiplyScalar(-30);
  const desired = G.pos.clone().add(back);
  desired.y += 8 + G.pitch * 6;
  camera.position.lerp(desired, Math.min(1, dt * 5.5));
  camera.lookAt(G.pos.clone().add(fwd.clone().multiplyScalar(60)));
  camera.rotateZ(-G.bank * 0.22);
}

function updateJetMesh(dt) {
  jet.position.copy(G.pos);
  // The model's nose is +z, so yaw = heading faces it along the velocity.
  jet.rotation.set(-G.pitch, G.heading, 0, 'YXZ');
  jet.rotation.z = -G.bank;
  jet.userData.setBurner(G.burner ? 1 : G.throttle / 140);
  if (jet.userData.setProp) jet.userData.setProp(G.throttle / 100 + (G.burner ? 0.4 : 0));
  if (jet.userData.update) jet.userData.update(dt);
}

// Fixed-step simulation: the flight model advances in 1/60 s steps driven
// by wall-clock time, so the game keeps real time even when the renderer
// runs slowly (software rendering, low-end machines). Visual-only updates
// take the raw frame delta.
let simAcc = 0;
const STEP = 1 / 60;

function animate(now) {
  requestAnimationFrame(animate);
  const dtReal = Math.min(0.5, (now - lastT) / 1000);
  lastT = now;
  G.time += dtReal;
  clouds.update(dtReal);
  carrier.update(dtReal);
  enemyShip.update(dtReal, {
    time: G.time,
    tracers,
    explosions,
    playerPos: G.pos,
    // AA only engages a real flying player: never on the deck, never
    // while paused, never on a menu screen.
    playerFlying: (G.screen === 'fly' || G.screen === 'takeoff') && !G.paused && G.pos.y > 60,
    damagePlayer: combatCtx.damagePlayer,
  });
  tracers.update(dtReal);
  missiles.update(dtReal, (target, dmg, friendly) => {
    if (friendly) {
      if (target.kind === 'ship') damageShip(dmg);
      else damageEnemy(target, dmg, true);
    } else combatCtx.damagePlayer(dmg, target);
  });
  explosions.update(dtReal);
  simAcc += dtReal;
  let steps = 0;
  while (simAcc >= STEP && steps < 40) {
    simAcc -= STEP;
    steps++;
    if (!G.paused && (G.screen === 'fly' || G.screen === 'takeoff')) {
      updatePlayer(STEP);
    }
    for (const b of G.bandits) updateEnemy(b, STEP, combatCtx.playerTarget, combatCtx);
    if (G.ace) updateEnemy(G.ace, STEP, combatCtx.playerTarget, combatCtx);
  }
  if (steps >= 40) simAcc = 0; // never spiral: drop backlog past the cap
  updateJetMesh(dtReal);
  updateCamera(dtReal);
  if (G.screen === 'fly' || G.screen === 'takeoff') updateFlightHud(hud, hudState());
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- debug / screenshot staging
function stageScene(name) {
  clouds.freeze();
  if (name === 'title') {
    resetCampaign();
    return;
  }
  if (name === 'takeoff') {
    resetCampaign();
    startMission(0);
    G.throttle = 45;
    G.speed = 0;
    G.pos.set(0, carrier.deckY + 1.5, 2680);
    return;
  }
  if (name === 'cover' || name === 'duel') {
    resetCampaign();
    startMission(2);
    G.screen = 'fly';
    G.gearDown = false;
    // Dogfight over the valley floor at the lake's north shore, looking
    // south and slightly down: forested slopes on both sides, the winding
    // river below, the lake ahead with USS AURORA on it, the ace and a
    // bandit in the upper frame, and the enemy destroyer DUSKFANG on the
    // lake left of AURORA — dark hull, red stripe, funnel smoke, AA
    // tracers coming up at the player. The player is staged on a strike
    // run toward the ship: DUSKFANG sits ~1200 units ahead, clear in the
    // lower frame, AURORA clear of the jet to the right of it, the ace
    // and the bandit upper-right, low enough to read against the sky, so
    // the tracer streams cross the frame diagonally instead of flying
    // straight away from the camera, where a 9-unit tracer foreshortens
    // to an invisible dot. Flown at y ~360 — high enough that the river
    // winds across the lower frame instead of hiding below it, low enough
    // to stay under the low cloud layer.
    // POSITIONS ARE PINNED (see coverPin): the headless renderer presents
    // ~1 fps and CDP round-trips stretch the staging-to-capture window to
    // ~7-9 s, in which the player would fly ~2000 units south and the ace
    // would close and pass the player entirely. The driver re-pins every
    // ~300 ms, so the frozen frame is exactly this composition.
    G.pos.set(200, 360, 1450);
    G.heading = 0.11;
    G.pitch = 0.05;
    G.speed = 460;
    G.throttle = 78;
    G.burner = true;
    G.score = 12480;
    G.chain = 8;
    G.bestChain = 8;
    G.missionTime = 84;
    G.totalTime = 84;
    G.kills = 6;
    spawnAce();
    G.ace.pos.set(-50, 450, 2350);
    G.ace.heading = 0.11; // flying away: tail + afterburner toward camera
    G.ace.hp = 60; // phase 3: nearly down, bar almost empty
    G.acePhase = 3;
    G.ace.phase = 3;
    // Hold ALL AI fire/missiles for 60 s: the capture's forced frame
    // renders seconds after the state is read, and a single ace hit in
    // that window would reset CHAIN x8 and drop HULL below 100%.
    G.ace.fireTimer = 60;
    G.ace.missileTimer = 60;
    const rand = mulberry32(5150 + 2 * 131);
    const b = makeEnemy(scene, 'bandit', rand);
    b.name = 'ADDER-3';
    b.pos.set(150, 470, 2250); // upper-centre-right, near the gunsight axis
    b.heading = 0.11; // same direction as the player: tail toward camera
    b.fireTimer = 60;
    G.bandits.push(b);
    coverPinState = {
      player: { x: 200, y: 360, z: 1450, heading: 0.11, pitch: 0.05, speed: 460, throttle: 78 },
      ace: { x: -50, y: 450, z: 2350, heading: 0.11, pitch: 0 },
      bandit: { x: 150, y: 470, z: 2250, heading: 0.11, pitch: 0 },
      ship: { x: SHIP_HOME.x, y: 0, z: SHIP_HOME.z },
    };
    // DUSKFANG holds still for the cover: frozen patrol, funnel smoke
    // already rising, AA tracers staged by the driver's coverShipFire().
    enemyShip.frozen = true;
    enemyShip.pos.set(SHIP_HOME.x, 0, SHIP_HOME.z);
    // A live tracer burst toward the bandit, as the cover frame freezes it.
    const nose = G.pos.clone().add(forwardVec().multiplyScalar(8));
    const dir = b.pos.clone().sub(nose).normalize();
    tracers.fire(nose, dir, 1100, 0xffe9a8, 1.4);
    const dir2 = dir.clone();
    dir2.x += 0.02;
    tracers.fire(nose.clone().add(new THREE.Vector3(0, -1, 0)), dir2, 1100, 0xffe9a8, 1.4);
    return;
  }
  if (name === 'results') {
    resetCampaign();
    resetPlayerForMission(); // jet on the deck, valley ahead behind the panel
    G.score = 18480;
    G.bestChain = 9;
    G.kills = 6;
    G.shotsFired = 41;
    G.shotsHit = 33;
    G.missilesFired = 2;
    G.hull = 82;
    G.fuel = 34;
    G.carrierHp = 88;
    G.upgradesHeld = ['AFTERBURNER+', 'ARMOUR PLATE', 'HOT GUNS'];
    G.totalTime = 412;
    G.missionIndex = 2;
    showResults(true, 'win');
    return;
  }
}

window.__DZ = {
  version: 'v4-mountain-valley',
  get screen() {
    return G.screen;
  },
  get state() {
    return {
      screen: G.screen,
      mission: G.missionIndex + 1,
      score: G.score,
      chain: G.chain,
      fuel: Math.round(G.fuel),
      hull: Math.round(G.hull),
      time: Math.round(G.missionTime),
      speed: Math.round(G.speed),
      altFt: Math.round(G.pos.y * 3.28),
      banditsAlive: G.bandits.filter((b) => b.alive).length,
      aceHp: G.ace ? Math.round(G.ace.hp) : null,
      acePhase: G.acePhase,
      shipHp: Math.round(enemyShip.hp),
      shipAlive: enemyShip.alive,
      shipState: enemyShip.state,
      ringsPassed: G.ringsPassed,
      carrierHp: Math.round(G.carrierHp),
      paused: G.paused,
      mapVisible: !hud.minimap.classList.contains('hidden'),
      mapPlayer: [Math.round(G.pos.x), Math.round(G.pos.z)],
      mapShip: enemyShip.alive ? [Math.round(enemyShip.pos.x), Math.round(enemyShip.pos.z)] : null,
      mapBandits: G.bandits.filter((b) => b.alive).length,
      mapAce: G.ace && G.ace.alive ? [Math.round(G.ace.pos.x), Math.round(G.ace.pos.z)] : null,
      variant: VARIANTS[G.variantIndex].name,
      variantIndex: G.variantIndex,
      maxHull: Math.round(G.maxHull),
      maxMissiles: G.maxMissiles,
      speedMul: G.speedMul,
      agiMul: G.agiMul,
      propRpm: jet.userData.getPropRpm ? Math.round(jet.userData.getPropRpm() * 10) / 10 : null,
      trees: terrainInfo.trees,
      houses: terrainInfo.houses,
      cabins: terrainInfo.cabins,
      pitchDeg: Math.round((G.pitch * 180) / Math.PI),
      bankDeg: Math.round((G.bank * 180) / Math.PI),
      camPos: camera.position.toArray().map((v) => Math.round(v)),
    };
  },
  startMission,
  stageScene,
  resetCampaign,
  setVariant(i) {
    selectVariant(i, false);
  },
  setFuel(v) {
    G.fuel = v;
  },
  setPos(x, y, z) {
    G.pos.set(x, y, z);
  },
  setAttitude(h, p) {
    G.heading = h;
    G.pitch = p;
  },
  setHull(v) {
    G.hull = v;
  },
  setThrottle(v) {
    G.throttle = v;
  },
  press(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  },
  hold(code, on) {
    keys[code] = on;
  },
  killAce() {
    if (G.ace) damageEnemy(G.ace, 9999, true);
  },
  // DUSKFANG return fire for the cover screenshot: visual-only red AA
  // tracers from two turrets up at the player, plus a flak burst near the
  // jet. Same slow/long-lived cover timing as coverBurst, for the same
  // ~1 fps capture reason. No damage, no chain reset.
  coverShipFire() {
    if (!enemyShip.alive) return;
    const origin = new THREE.Vector3();
    for (const [turret, speed] of [[0, 200], [2, 240]]) {
      enemyShip.muzzleWorld(turret, origin);
      const dir = G.pos.clone().sub(origin).normalize();
      tracers.fire(origin, dir, speed, 0xff3b30, 5.0, 4);
    }
    // Flak bursts bracketing the jet, in the lower frame: one just ahead
    // right, one just ahead left, so the ship's flak reads around the
    // player instead of hiding behind the afterburner glow.
    explosions.burst(G.pos.clone().add(new THREE.Vector3(30, -15, 120)), false);
    explosions.burst(G.pos.clone().add(new THREE.Vector3(-60, -30, 150)), false);
  },
  // Play-test hook: sink DUSKFANG at once (guns/missiles prove the same
  // path in the ship-mode run).
  sinkShip() {
    damageShip(9999);
  },
  // Re-fire a gun burst at the nearest bandit, for the cover screenshot:
  // tracers live ~1 s, so the shot is staged fresh just before capture.
  // Cover-only speed/life: the headless renderer presents ~1 fps, so a
  // full-speed tracer would cross the whole frame between presented
  // frames and never be caught mid-flight. Slower (380 u/s) and longer
  // lived (4 s), the same real tracer meshes form a visible stream from
  // the nose toward the bandit in the frozen frame. Gameplay fireGuns
  // still uses 1100 u/s / 0.8 s — this hook is screenshot staging only.
  coverBurst() {
    const target = G.bandits.find((b) => b.alive) || G.ace;
    if (!target) return;
    const nose = G.pos.clone().add(forwardVec().multiplyScalar(8));
    const dir = target.pos.clone().sub(nose).normalize();
    // Three speeds per volley: the driver can only fire a volley every
    // ~400 ms (CDP round-trip), which spaces same-speed tracers ~100
    // units apart along the ray — sparse dashes. Staggered speeds spread
    // one volley's tracers along the ray so the stream reads continuous.
    tracers.fire(nose, dir, 210, 0xffe9a8, 5.0, 4);
    const dir2 = dir.clone();
    dir2.x += 0.02;
    dir2.y -= 0.01;
    tracers.fire(nose.clone().add(new THREE.Vector3(0, -1, 0)), dir2, 250, 0xffe9a8, 5.0, 4);
    const dir3 = dir.clone();
    dir3.x -= 0.015;
    dir3.y += 0.012;
    tracers.fire(nose.clone().add(new THREE.Vector3(0, 1, 0)), dir3, 290, 0xffe9a8, 5.0, 4);
  },
  // Enemy return fire for the cover screenshot: visual-only tracers from
  // the ace (magenta) and the bandit (red-orange) back at the player.
  // Uses the tracer pool directly, so no damage, no chain reset, no lock
  // warning — the HUD stays exactly as staged. Same slow/long-lived
  // cover timing as coverBurst, for the same ~1 fps capture reason.
  coverReturnFire() {
    const from = (e, color, speed) => {
      if (!e || !e.alive) return;
      const origin = e.pos.clone();
      origin.y += 1;
      const dir = G.pos.clone().sub(origin).normalize();
      tracers.fire(origin, dir, speed, color, 5.0, 4);
    };
    // Two speeds per shooter, same stagger reason as coverBurst.
    from(G.ace, 0xd21f7a, 180);
    from(G.ace, 0xd21f7a, 230);
    const b = G.bandits.find((x) => x.alive);
    from(b, 0xff5a3c, 200);
    // Ace duelling the bandit: a magenta stream across the upper frame,
    // near-horizontal to the camera, so the 9-unit tracers read as a
    // streak instead of foreshortening to dots.
    if (G.ace && G.ace.alive && b) {
      const origin3 = G.ace.pos.clone();
      const dir3 = b.pos.clone().sub(origin3).normalize();
      tracers.fire(origin3, dir3, 200, 0xd21f7a, 5.0, 4);
    }
  },
  // Re-pin the staged cover composition: the player, ace and bandit all
  // keep flying under the sim, and the headless capture window stretches
  // to ~7-9 s, so without re-pinning the player would be ~2000 units
  // south of the staged frame and the ace would have closed past the
  // camera. The driver calls this every ~300 ms through the volleys; the
  // tracers themselves still fly in real time, so the streams form
  // along the pinned rays. No-op unless stageScene('cover') set the pin.
  coverPin() {
    if (!coverPinState) return;
    const p = coverPinState.player;
    G.pos.set(p.x, p.y, p.z);
    G.heading = p.heading;
    G.pitch = p.pitch;
    G.speed = p.speed;
    G.throttle = p.throttle;
    G.burner = true;
    const a = coverPinState.ace;
    if (G.ace) {
      G.ace.pos.set(a.x, a.y, a.z);
      G.ace.heading = a.heading;
      G.ace.pitch = a.pitch;
    }
    const bd = coverPinState.bandit;
    const b0 = G.bandits.find((x) => x.alive);
    if (b0) {
      b0.pos.set(bd.x, bd.y, bd.z);
      b0.heading = bd.heading;
      b0.pitch = bd.pitch;
    }
    const sh = coverPinState.ship;
    if (sh && enemyShip.alive) {
      enemyShip.pos.set(sh.x, sh.y, sh.z);
      enemyShip.frozen = true;
    }
  },
  killBandits() {
    for (const b of [...G.bandits]) if (b.alive) damageEnemy(b, 9999, true);
  },
  passRings() {
    for (const r of G.rings) {
      if (!r.passed) {
        r.passed = true;
        G.ringsPassed++;
        G.score += 250;
      }
    }
    if (G.bandits.length === 0 && MISSIONS[G.missionIndex].id === 1) spawnBandits(2);
    checkMissionWin();
  },
};

window.__errors = [];
window.addEventListener('error', (ev) => window.__errors.push(String(ev.message)));
window.addEventListener('unhandledrejection', (ev) => window.__errors.push('rejection: ' + String(ev.reason)));

// Stage a scene from ?scene= for screenshots, then start the loop.
const sceneParam = new URLSearchParams(location.search).get('scene');
if (sceneParam) stageScene(sceneParam);
else hud.show(hud.title);
requestAnimationFrame(animate);
