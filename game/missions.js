// missions.js — the three-mission spine of DANGER ZONE, set in the
// MOUNTAIN VALLEY: a low run down the valley between the slopes, an
// intercept over the ridges, and the ace duel with NIGHTHAWK between the
// peaks at dawn. Between missions the pilot drafts one upgrade. Score +
// CHAIN, fuel, hull and G decisions turn every sortie into trade-offs.
import { mulberry32 } from './rng.js';

export const MISSIONS = [
  {
    id: 1,
    title: 'MISSION 1 — VALLEY RUN',
    brief: 'Fly the rings low down the valley, between the forested slopes, then splash the bandits that jump you over the ridges.',
    win: 'Rings + bandits down',
    lose: 'Fuel / hull out',
    rings: 6,
    bandits: 2,
    timeLimit: 300,
  },
  {
    id: 2,
    title: 'MISSION 2 — RIDGE INTERCEPT',
    brief: 'Six bandits are inbound over the ridges for USS AURORA on the lake. Splash them all — and sink the hostile destroyer DUSKFANG, anchored east of the carrier, before its AA guns tear you apart.',
    win: 'Bandits + ship down',
    lose: 'Fuel / hull / AURORA',
    rings: 0,
    bandits: 6,
    timeLimit: 360,
  },
  {
    id: 3,
    title: 'MISSION 3 — ACE DUEL',
    brief: 'NIGHTHAWK is here, between the peaks. Three phases. Put him in the lake.',
    win: 'NIGHTHAWK down',
    lose: 'Fuel / hull out',
    rings: 0,
    bandits: 0,
    ace: true,
    timeLimit: 420,
  },
];

export const UPGRADES = [
  {
    id: 'burner',
    name: 'AFTERBURNER+',
    desc: 'Burner thrust +35%. Top speed 640 kts. Fuel burn rises.',
    apply: (u) => { u.burnerMul = 1.35; },
  },
  {
    id: 'armour',
    name: 'ARMOUR PLATE',
    desc: 'Hull +40 and bandit hits hurt 25% less. Weight costs a little climb.',
    apply: (u) => { u.maxHull += 40; u.armour = 0.75; },
  },
  {
    id: 'guns',
    name: 'HOT GUNS',
    desc: 'Gun damage +60% and a wider hit cone. Tracers fly hotter.',
    apply: (u) => { u.gunMul = 1.6; },
  },
  {
    id: 'fuel',
    name: 'DROP TANKS',
    desc: 'Fuel capacity +45%. Longer legs, same burner.',
    apply: (u) => { u.maxFuel += 45; },
  },
  {
    id: 'missiles',
    name: 'EXTRA MISSILES',
    desc: '+2 missiles per sortie and faster lock. Fox two, twice.',
    apply: (u) => { u.maxMissiles += 2; },
  },
];

// Draft three distinct upgrade cards from the pool, seeded per mission.
export function draftUpgrades(missionIndex) {
  const rand = mulberry32(9000 + missionIndex * 77);
  const pool = [...UPGRADES];
  const cards = [];
  while (cards.length < 3 && pool.length > 0) {
    const i = Math.floor(rand() * pool.length);
    cards.push(pool.splice(i, 1)[0]);
  }
  return cards;
}

export function gradeFor(score, hullPct, fuelPct, timeSec) {
  if (score >= 16000 && hullPct >= 60) return 'S';
  if (score >= 11000 && hullPct >= 40) return 'A';
  if (score >= 7000) return 'B';
  return 'C';
}

// One-line outcome strings that always fit on a single line in the frame.
export const OUTCOMES = {
  win: 'NIGHTHAWK IS DOWN',
  loseFuel: 'FUEL OUT — DOWN IN THE VALLEY',
  loseHull: 'HULL LOST — EJECTED OVER THE LAKE',
  loseTerrain: 'MOUNTAIN STRIKE — JET DOWN',
  loseCarrier: 'CARRIER OVERRUN — AURORA HIT',
  loseTime: 'TIME UP — SORTIE FAILED',
};
