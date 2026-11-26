// hud.js — every DOM overlay: title, briefing, in-flight HUD, upgrade
// draft, pause, results. Mission TIME is always a real MM:SS clock.
// The WIN/LOSE line is kept short so it always fits on ONE line.
// The flight HUD also carries a live tactical minimap (bottom-left):
// valley, lake, river, rings, carrier, DUSKFANG, bandits, ace, player.
import { formatClock } from './rng.js';
import { riverX } from './terrain.js';
import { VARIANTS } from './jet.js';

function el(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

export function buildHud() {
  const root = document.getElementById('hud');

  // --- Title screen ------------------------------------------------------
  const title = el('div', 'screen title-screen', root);
  el('div', 'kicker', title, 'VF-77 SUNSET FALCONS · USS AURORA (CVN-88)');
  el('h1', 'game-title', title, 'DANGER ZONE');
  el('div', 'subtitle', title, 'CARRIER FIGHTER SCHOOL — MOUNTAIN VALLEY');
  const missionList = el('div', 'mission-list', title);
  missionList.innerHTML =
    '<b>1 · VALLEY RUN</b> — thread the river valley rings<br>' +
    '<b>2 · RIDGE INTERCEPT</b> — splash six bandits, sink the DUSKFANG<br>' +
    '<b>3 · ACE DUEL</b> — three phases against NIGHTHAWK';
  // Aircraft picker: five variants, name + livery swatch + stats. Click
  // or press 1-5; the pick sticks for the whole campaign.
  const picker = el('div', 'variant-picker', title);
  const variantBtns = [];
  for (let i = 0; i < VARIANTS.length; i++) {
    const v = VARIANTS[i];
    const b = el('button', 'variant-btn', picker);
    const sw = el('span', 'variant-swatch', b);
    sw.style.background = '#' + v.accent.toString(16).padStart(6, '0');
    el('span', 'variant-name', b, v.name);
    el('div', 'variant-stats', b, 'SPD ' + v.spd + ' · AGI ' + v.agiStat + ' · HULL ' + v.hulStat);
    variantBtns.push(b);
  }
  const variantDesc = el('div', 'variant-desc', title, VARIANTS[0].desc);
  el('div', 'controls-line', title,
    'W/S throttle · ←/→ bank · ↑/↓ pitch · SPACE guns · F missile · SHIFT burner · G gear · C view · P pause · N map · 1–7 select');
  const startBtn = el('button', 'big-btn', title, '▶  FLY THE FIRST SORTIE');
  el('div', 'hint', title, 'or press ENTER — sound starts on your first keypress');

  // --- In-flight HUD -----------------------------------------------------
  const flight = el('div', 'screen flight-hud hidden', root);
  const missionCard = el('div', 'panel mission-card', flight);
  const missionTitle = el('div', 'mission-title', missionCard, 'MISSION 1 — VALLEY RUN');
  const missionBrief = el('div', 'mission-brief', missionCard, '');
  const missionObj = el('div', 'mission-obj', missionCard, '');
  const carrierLine = el('div', 'carrier-line', missionCard, 'CARRIER 100%');

  const topCenter = el('div', 'top-center', flight);
  el('div', 'score-label', topCenter, 'SCORE');
  const scoreVal = el('div', 'score-val', topCenter, '0');
  const chainVal = el('div', 'chain-val', topCenter, 'CHAIN ×1');
  const variantLabel = el('div', 'variant-label', topCenter, '✈ DAWNHAWK');
  const aceBar = el('div', 'ace-bar hidden', topCenter);
  const aceLabel = el('div', 'ace-label', aceBar, '☠ NIGHTHAWK — ACE DUEL');
  const aceFillWrap = el('div', 'ace-fill-wrap', aceBar);
  const aceFill = el('div', 'ace-fill', aceFillWrap);
  const acePhase = el('div', 'ace-phase', aceBar, 'PHASE 1 / 3');
  const shipBar = el('div', 'ship-bar', topCenter);
  el('div', 'ship-label', shipBar, '⚓ DUSKFANG — HOSTILE DESTROYER');
  const shipFillWrap = el('div', 'ship-fill-wrap', shipBar);
  const shipFill = el('div', 'ship-fill', shipFillWrap);

  const topRight = el('div', 'top-right', flight);
  el('div', 'time-label', topRight, 'TIME');
  const timeVal = el('div', 'time-val', topRight, '00:00');
  const winLose = el('div', 'win-lose', topRight, 'WIN: NIGHTHAWK down · LOSE: fuel / hull out');

  const gauges = el('div', 'gauges', flight);
  const gaugeDefs = [
    ['ALT FT', 'alt'],
    ['SPD KTS', 'spd'],
    ['HDG', 'hdg'],
    ['GEAR', 'gear'],
  ];
  const gaugeEls = {};
  for (const [label, key] of gaugeDefs) {
    const g = el('div', 'gauge', gauges);
    el('div', 'gauge-label', g, label);
    const v = el('div', 'gauge-val', g, key === 'gear' ? 'UP' : '0');
    const bar = el('div', 'gauge-bar', g);
    const fill = el('div', 'gauge-fill', bar);
    gaugeEls[key] = { val: v, fill };
  }

  const lockWarn = el('div', 'lock-warn hidden', flight, '⚠ MISSILE LOCK — BREAK!');
  const centerReticle = el('div', 'reticle', flight);
  el('div', 'reticle-dot', centerReticle);
  const toast = el('div', 'toast hidden', flight);

  // Live tactical minimap, bottom-left: the one HUD corner that is free
  // (brief top-left, score/time top-centre, gauges right, bars bottom).
  const minimap = el('div', 'minimap', flight);
  el('div', 'minimap-label', minimap, 'MAP — MOUNTAIN VALLEY');
  const mapCanvas = el('canvas', 'minimap-canvas', minimap);
  mapCanvas.width = 176;
  mapCanvas.height = 164;
  const mapCtx = mapCanvas.getContext('2d');

  const bottomBar = el('div', 'bottom-bar', flight);
  const barDefs = [
    ['FUEL', 'fuel'],
    ['HULL', 'hull'],
    ['G', 'gforce'],
    ['THR', 'thr'],
  ];
  const barEls = {};
  for (const [label, key] of barDefs) {
    el('span', 'bar-label', bottomBar, label);
    const wrap = el('div', 'bar-wrap', bottomBar);
    const fill = el('div', 'bar-fill', wrap);
    const pct = el('span', 'bar-pct', bottomBar, '100%');
    barEls[key] = { fill, pct };
  }
  el('span', 'missile-count', bottomBar, 'MSL 4');

  const controlsHint = el('div', 'controls-hint', flight,
    'W/S throttle · ←/→ bank · ↑/↓ pitch · SPACE guns · F missile · SHIFT burner · G gear · C view · P pause · M mute · N map · 1–7 aircraft');

  // --- Upgrade draft -----------------------------------------------------
  const draft = el('div', 'screen draft-screen hidden', root);
  el('div', 'kicker', draft, 'SORTIE COMPLETE — CHOOSE ONE UPGRADE');
  el('h2', 'draft-title', draft, 'PICK YOUR UPGRADE');
  const cards = el('div', 'cards', draft);
  const cardEls = [];
  for (let i = 0; i < 3; i++) {
    const c = el('button', 'card', cards);
    const n = el('div', 'card-name', c, '');
    const d = el('div', 'card-desc', c, '');
    el('div', 'card-key', c, 'press ' + (i + 1));
    cardEls.push({ root: c, name: n, desc: d });
  }

  // --- Pause -------------------------------------------------------------
  const pause = el('div', 'screen pause-screen hidden', root);
  el('h2', 'pause-title', pause, 'PAUSED');
  el('div', 'hint', pause, 'Press P to resume · R to restart the sortie');

  // --- Results -----------------------------------------------------------
  const results = el('div', 'screen results-screen hidden', root);
  const resPanel = el('div', 'results-panel', results);
  el('div', 'kicker', resPanel, 'AFTER ACTION REPORT');
  const resHeadline = el('h2', 'results-headline', resPanel, 'NIGHTHAWK IS DOWN');
  const resGrade = el('div', 'results-grade', resPanel, 'S');
  const resRows = el('div', 'results-rows', resPanel);
  const againBtn = el('button', 'big-btn', resPanel, '↻  FLY AGAIN');

  return {
    title, startBtn, flight, missionTitle, missionBrief, missionObj, carrierLine,
    scoreVal, chainVal, variantLabel, aceBar, aceFill, acePhase, shipBar, shipFill, timeVal, winLose,
    gaugeEls, lockWarn, toast, barEls, draft, cardEls, pause, results,
    resHeadline, resGrade, resRows, againBtn, minimap, mapCanvas, mapCtx, variantBtns,
    setVariantPicker(i) {
      variantBtns.forEach((b, j) => b.classList.toggle('selected', j === i));
      variantDesc.textContent = VARIANTS[i].desc;
    },
    show(screen) {
      for (const s of [title, flight, draft, pause, results]) s.classList.add('hidden');
      if (screen) screen.classList.remove('hidden');
    },
  };
}

// --- Live tactical minimap ------------------------------------------------
// Top-down view of the whole valley, north up. World x/z in [-3400, 3400]
// map onto a 164 px square centred in the 176x164 canvas.
const MAP_W = 176;
const MAP_H = 164;
const MAP_S = 164 / 6800; // world units -> px, uniform so shapes stay true
const MAP_OX = (MAP_W - 6800 * MAP_S) / 2; // 6 px, centres the square

function mapX(wx) {
  return MAP_OX + (wx + 3400) * MAP_S;
}
function mapY(wz) {
  return (wz + 3400) * MAP_S;
}

function drawMinimap(hud, s) {
  const ctx = hud.mapCtx;
  if (!ctx || !s.map) return;
  const m = s.map;
  ctx.clearRect(0, 0, MAP_W, MAP_H);
  // Mountain base, then the valley floor as a wavy band along the river.
  ctx.fillStyle = '#221d3d';
  ctx.fillRect(0, 0, MAP_W, MAP_H);
  ctx.fillStyle = '#2f4a2a';
  ctx.beginPath();
  for (let z = -3400; z <= 2100; z += 200) ctx.lineTo(mapX(riverX(z) + 460), mapY(z));
  for (let z = 2100; z >= -3400; z -= 200) ctx.lineTo(mapX(riverX(z) - 460), mapY(z));
  ctx.closePath();
  ctx.fill();
  // Lake at the valley mouth (south) and the river down the valley.
  ctx.fillStyle = '#2a6f9e';
  ctx.fillRect(mapX(-1700), mapY(1950), 3400 * MAP_S, 1500 * MAP_S);
  ctx.strokeStyle = '#6fb7d4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let z = -3400; z <= 2100; z += 100) {
    const x = mapX(riverX(z));
    const y = mapY(z);
    if (z === -3400) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Mission rings: orange open, green once flown.
  for (const r of m.rings) {
    ctx.beginPath();
    ctx.arc(mapX(r.x), mapY(r.z), 4, 0, Math.PI * 2);
    if (r.passed) {
      ctx.fillStyle = '#7dff5a';
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,140,26,0.3)';
      ctx.fill();
      ctx.strokeStyle = '#ff8c1a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  // Friendly USS AURORA: cyan carrier block on the lake.
  ctx.fillStyle = '#7fd4ff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.fillRect(mapX(m.carrier.x) - 4, mapY(m.carrier.z) - 3, 8, 6);
  ctx.strokeRect(mapX(m.carrier.x) - 4, mapY(m.carrier.z) - 3, 8, 6);
  // Hostile DUSKFANG: red diamond, only while she floats or sinks.
  if (m.ship) {
    const sx = mapX(m.ship.x);
    const sy = mapY(m.ship.z);
    ctx.beginPath();
    ctx.moveTo(sx, sy - 6);
    ctx.lineTo(sx + 6, sy);
    ctx.lineTo(sx, sy + 6);
    ctx.lineTo(sx - 6, sy);
    ctx.closePath();
    ctx.fillStyle = '#ff2a2a';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Bandits: red dots. Ace NIGHTHAWK: bigger magenta diamond.
  for (const b of m.bandits) {
    ctx.beginPath();
    ctx.arc(mapX(b.x), mapY(b.z), 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff5a3c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (m.ace) {
    const ax = mapX(m.ace.x);
    const ay = mapY(m.ace.z);
    ctx.beginPath();
    ctx.moveTo(ax, ay - 7);
    ctx.lineTo(ax + 7, ay);
    ctx.lineTo(ax, ay + 7);
    ctx.lineTo(ax - 7, ay);
    ctx.closePath();
    ctx.fillStyle = '#d21f7a';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Player: gold triangle, rotated to the live heading (north up).
  const px = mapX(m.player.x);
  const py = mapY(m.player.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(Math.sin(m.player.heading), -Math.cos(m.player.heading)));
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fillStyle = '#ffd23f';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  // North marker, top-right inside the map.
  ctx.fillStyle = '#9db4d8';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('N ↑', MAP_W - 4, 11);
  ctx.textAlign = 'left';
}

// Write the live flight numbers into the HUD. Called every frame.
export function updateFlightHud(hud, s) {
  hud.scoreVal.textContent = s.score.toLocaleString('en-US');
  hud.chainVal.textContent = 'CHAIN ×' + s.chain;
  hud.chainVal.style.color = s.chain >= 5 ? '#ffb347' : '#e8e6df';
  hud.variantLabel.textContent = '✈ ' + s.variantName;
  hud.timeVal.textContent = formatClock(s.missionTime);
  hud.winLose.textContent = s.winLoseLine;
  const g = hud.gaugeEls;
  g.alt.val.textContent = Math.round(s.altFt);
  g.alt.fill.style.width = Math.min(100, (s.altFt / 3000) * 100) + '%';
  g.spd.val.textContent = Math.round(s.speedKts);
  g.spd.fill.style.width = Math.min(100, (s.speedKts / 650) * 100) + '%';
  g.hdg.val.textContent = String(Math.round(s.headingDeg) % 360).padStart(3, '0') + '°';
  g.hdg.fill.style.width = ((s.headingDeg % 360) / 360) * 100 + '%';
  g.gear.val.textContent = s.gearDown ? 'DOWN' : 'UP';
  g.gear.val.style.color = s.gearDown ? '#7dff5a' : '#e8e6df';
  const b = hud.barEls;
  b.fuel.fill.style.width = s.fuelPct + '%';
  b.fuel.pct.textContent = Math.round(s.fuelPct) + '%';
  b.fuel.fill.style.background = s.fuelPct < 25 ? '#ff5a3c' : '#7dff5a';
  b.hull.fill.style.width = s.hullPct + '%';
  b.hull.pct.textContent = Math.round(s.hullPct) + '%';
  b.hull.fill.style.background = s.hullPct < 30 ? '#ff5a3c' : '#ffb347';
  b.gforce.fill.style.width = Math.min(100, (s.gForce / 9) * 100) + '%';
  b.gforce.pct.textContent = s.gForce.toFixed(1) + ' G';
  b.thr.fill.style.width = s.throttlePct + '%';
  b.thr.pct.textContent = Math.round(s.throttlePct) + '%' + (s.burner ? ' BURN' : '');
  hud.missionObj.textContent = s.objectiveLine;
  hud.carrierLine.textContent = 'CARRIER ' + Math.round(s.carrierHp) + '%';
  if (s.aceActive) {
    hud.aceBar.classList.remove('hidden');
    hud.aceFill.style.width = Math.max(0, (s.aceHp / s.aceMaxHp) * 100) + '%';
    hud.acePhase.textContent = 'PHASE ' + s.acePhase + ' / 3';
  } else {
    hud.aceBar.classList.add('hidden');
  }
  // DUSKFANG's hull bar: always up while the destroyer floats, so the
  // strike target is readable from any sortie.
  if (s.shipAlive) {
    hud.shipBar.classList.remove('hidden');
    hud.shipFill.style.width = Math.max(0, (s.shipHp / s.shipMaxHp) * 100) + '%';
  } else {
    hud.shipBar.classList.add('hidden');
  }
  const msl = hud.flight.querySelector('.missile-count');
  if (msl) msl.textContent = 'MSL ' + s.missiles;
  drawMinimap(hud, s);
}

export function showToast(hud, text, ms = 2200) {
  hud.toast.textContent = text;
  hud.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => hud.toast.classList.add('hidden'), ms);
}
