// jet.js — the VF-77 SUNSET FALCONS fighter, rebuilt fresh for v4.
// Same silhouette as v2/v3: twin engines with lit afterburners, swept
// wings, twin canted tails with a sunset-orange stripe, bubble canopy with
// a dark-visored pilot inside, side intakes, ordnance rails. Big, high
// contrast, readable at 1280x800 and at 768x480.
// three.js ships vendored as a classic UMD build (game/vendor/three.min.js),
// so modules read the global rather than importing a bare specifier.
const THREE = window.THREE;
import { makeSoftBlobTexture } from './sky.js';

// A swept wing / tail planform as an extruded trapezoid. The shape is
// drawn in (span, chord): x runs out along the span, y runs aft along the
// chord, so after rotation.x = -PI/2 the span lies along world X and the
// chord runs aft along -Z.
function sweptPanel(span, rootChord, tipChord, sweep, thick, mat) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(span, sweep);
  s.lineTo(span, sweep + tipChord);
  s.lineTo(0, rootChord);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  geo.translate(0, 0, -thick / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2; // shape plane (span, chord) -> planform (x, -z)
  return mesh;
}

// A vertical tail fin: shape drawn in (chord, height), extruded thin, then
// turned so the chord runs aft and the height stands up.
function tailFin(rootChord, tipChord, sweep, height, thick, mat) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(rootChord, 0);
  s.lineTo(rootChord - sweep, height);
  s.lineTo(rootChord - sweep - tipChord, height);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  geo.translate(0, 0, -thick / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = Math.PI / 2; // shape x (chord) -> -z, shape y stays up
  return mesh;
}

export function buildFighter(livery, shape = {}) {
  const wingSpan = shape.wing ?? 6.4;
  const finCant = shape.finCant ?? 0.38;
  const finHeight = shape.finH ?? 2.6;
  const stabSpan = shape.stab ?? 3.2;
  const jet = new THREE.Group();
  jet.name = 'fighter';
  const body = new THREE.MeshLambertMaterial({ color: livery.body });
  const dark = new THREE.MeshLambertMaterial({ color: livery.dark });
  const accent = new THREE.MeshLambertMaterial({ color: livery.accent });
  const glass = new THREE.MeshPhongMaterial({
    color: 0x14263e,
    shininess: 120,
    specular: 0x99ccff,
  });

  // Fuselage: tapered cylinder + pointed nose + tail cone.
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.35, 9.5, 12), body);
  fus.rotation.x = Math.PI / 2;
  fus.position.z = 0.4;
  jet.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.05, 3.4, 12), body);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = 6.9;
  jet.add(nose);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 12), dark);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.z = -5.6;
  jet.add(tailCone);
  // Spine hump behind the canopy.
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 4.6, 8), body);
  spine.rotation.x = Math.PI / 2;
  spine.position.set(0, 0.75, -2.2);
  jet.add(spine);

  // Bubble canopy + pilot with dark visor.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), glass);
  canopy.scale.set(0.95, 0.85, 2.1);
  canopy.position.set(0, 1.15, 2.6);
  jet.add(canopy);
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), dark);
  pilot.position.set(0, 1.25, 2.9);
  jet.add(pilot);
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 10, 8),
    new THREE.MeshPhongMaterial({ color: 0x0a0f18, shininess: 200 })
  );
  visor.scale.set(1, 0.7, 0.6);
  visor.position.set(0, 1.32, 3.2);
  jet.add(visor);

  // Swept main wings, slight anhedral look via a small downward tilt.
  for (const side of [-1, 1]) {
    const wing = sweptPanel(wingSpan, 3.6, 1.1, 2.6, 0.22, body);
    wing.position.set(side * 0.8, -0.15, 1.2);
    if (side < 0) wing.scale.x = -1;
    wing.rotation.z = side * -0.03;
    jet.add(wing);
    // Wingtip stripe, at the tip whatever the span is.
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 1.1), accent);
    tip.position.set(side * (wingSpan + 0.5), -0.12, -1.9);
    tip.rotation.y = side * -0.42;
    jet.add(tip);
    // Wingtip navigation light.
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2a2a : 0x2aff5a })
    );
    nav.position.set(side * (wingSpan + 0.9), -0.1, -2.0);
    jet.add(nav);
    // Horizontal stabilator.
    const stab = sweptPanel(stabSpan, 2.2, 0.8, 1.4, 0.18, body);
    stab.position.set(side * 0.7, 0.15, -4.6);
    if (side < 0) stab.scale.x = -1;
    jet.add(stab);
    // Twin canted tail fins with the sunset-orange stripe, built vertical
    // in their own group so the cant reads as a lean, not a twist.
    const finGroup = new THREE.Group();
    finGroup.position.set(side * 1.15, 0.9, -4.9);
    finGroup.rotation.z = side * -finCant; // canted outward
    const fin = tailFin(2.4, 0.9, 1.3, finHeight, 0.2, body);
    finGroup.add(fin);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.0, 0.9), accent);
    stripe.position.set(0, 1.35, -1.0);
    finGroup.add(stripe);
    jet.add(finGroup);
    // Side intake.
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 3.4), dark);
    intake.position.set(side * 1.55, -0.25, 1.6);
    jet.add(intake);
    // Ordnance rail + missile under each wing.
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.2, 6), dark);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * 3.4, -0.55, 0.6);
    jet.add(rail);
    const missile = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.6, 6), accent);
    missile.rotation.x = -Math.PI / 2;
    missile.position.set(side * 3.4, -0.55, 2.4);
    jet.add(missile);
  }

  // Twin engines: nozzles, rings, afterburner cones + glow sprite.
  const burners = [];
  for (const side of [-1, 1]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 1.6, 10), dark);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(side * 1.05, -0.1, -5.4);
    jet.add(nozzle);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.14, 6, 14), accent);
    ring.position.set(side * 1.05, -0.1, -6.2);
    jet.add(ring);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.72, 4.6, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 1.05, -0.1, -8.4);
    jet.add(flame);
    const core = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 3.0, 8),
      new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    core.rotation.x = Math.PI / 2;
    core.position.set(side * 1.05, -0.1, -7.6);
    jet.add(core);
    burners.push(flame, core);
  }

  // Soft afterburner glow behind the nozzles.
  const blobTex = makeSoftBlobTexture();
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: blobTex,
      color: 0xff9a3c,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.scale.set(7, 7, 1);
  glow.position.set(0, -0.1, -8.6);
  jet.add(glow);
  burners.push(glow);

  jet.userData.setBurner = (level) => {
    const s = 0.35 + level * 0.85;
    for (const b of burners) {
      if (b.isSprite) b.material.opacity = 0.2 + level * 0.45;
      else b.scale.set(s, s, 0.6 + level * 0.9);
    }
  };
  jet.userData.setBurner(0.4);
  return jet;
}

export const LIVERIES = {
  player: { body: 0xe8e6df, dark: 0x3a4048, accent: 0xff7a1a },
  bandit: { body: 0x5a5f66, dark: 0x23262b, accent: 0xd21f2b },
  ace: { body: 0x1c1e26, dark: 0x0c0d12, accent: 0xb44dff },
};

// Seven flyable aircraft of the VF-77 stable: five jet variants, one
// propeller workhorse and one flying-wing heavy bomber. Same valley, same
// missions; each airframe has its own livery, a distinct silhouette and a
// mild gameplay trade-off. Trade-offs stay small on purpose: every
// aircraft can finish every mission. spd/agi/hul are the 1-5 display
// stats; speed/agi/hull/armour/gun/burner/missiles are what the flight
// model reads. kind picks the builder: 'jet' (buildFighter),
// 'prop' (buildPropPlane) or 'bomber' (buildBomber).
export const VARIANTS = [
  {
    id: 'dawnhawk', kind: 'jet', name: 'DAWNHAWK', desc: 'Balanced dawn interceptor — no weakness, no specialty.',
    body: 0xe8e6df, dark: 0x3a4048, accent: 0xff7a1a,
    wing: 6.4, finCant: 0.38, finH: 2.6, stab: 3.2,
    speed: 1.0, agi: 1.0, hull: 100, armour: 1, gun: 1, burner: 1, missiles: 4,
    spd: 3, agiStat: 3, hulStat: 3,
  },
  {
    id: 'emberfalcon', kind: 'jet', name: 'EMBERFALCON', desc: 'Ember-red speedster — fastest in the valley, thinner hull.',
    body: 0xc23b2a, dark: 0x2a1e1c, accent: 0xffd23f,
    wing: 5.6, finCant: 0.3, finH: 2.3, stab: 2.8,
    speed: 1.12, agi: 0.95, hull: 90, armour: 1, gun: 1, burner: 1.25, missiles: 4,
    spd: 5, agiStat: 3, hulStat: 2,
  },
  {
    id: 'ridgewolf', kind: 'jet', name: 'RIDGEWOLF', desc: 'Pine-green ridge turner — widest wings, sharpest turns.',
    body: 0x3f6b4f, dark: 0x22301f, accent: 0x9fd4ff,
    wing: 7.2, finCant: 0.45, finH: 2.9, stab: 3.8,
    speed: 0.97, agi: 1.25, hull: 100, armour: 1, gun: 1, burner: 1, missiles: 4,
    spd: 3, agiStat: 5, hulStat: 3,
  },
  {
    id: 'stonehold', kind: 'jet', name: 'STONEHOLD', desc: 'Slate-grey flying fortress — tallest fins, toughest hull.',
    body: 0x5a6a72, dark: 0x2c3438, accent: 0xff5a3c,
    wing: 6.8, finCant: 0.35, finH: 3.1, stab: 3.4,
    speed: 0.95, agi: 0.85, hull: 130, armour: 0.8, gun: 1, burner: 1, missiles: 4,
    spd: 2, agiStat: 2, hulStat: 5,
  },
  {
    id: 'mistwraith', kind: 'jet', name: 'MISTWRAITH', desc: 'Dusk-navy gunfighter — hottest guns, sharply canted fins.',
    body: 0x2e3440, dark: 0x14161c, accent: 0x7dffd4,
    wing: 6.0, finCant: 0.52, finH: 2.6, stab: 3.0,
    speed: 1.05, agi: 1.1, hull: 90, armour: 1, gun: 1.25, burner: 1, missiles: 4,
    spd: 4, agiStat: 4, hulStat: 2,
  },
  {
    id: 'grainhawk', kind: 'prop', name: 'GRAINHAWK', desc: 'Harvest-gold workhorse — slowest top speed, tightest turns, tough as old boots.',
    body: 0xd9a441, dark: 0x5a3a20, accent: 0x3f6b2f,
    speed: 0.82, agi: 1.35, hull: 120, armour: 0.9, gun: 1, burner: 1, missiles: 4,
    spd: 2, agiStat: 5, hulStat: 4,
  },
  {
    id: 'nightwing', kind: 'bomber', name: 'NIGHTWING', desc: 'Flying-wing heavy bomber — slowest, widest turns, toughest hull, eight missiles.',
    body: 0x23262e, dark: 0x12141a, accent: 0x9a6bff,
    speed: 0.78, agi: 0.7, hull: 160, armour: 0.7, gun: 1, burner: 1, missiles: 8,
    spd: 1, agiStat: 1, hulStat: 5,
  },
];

// --- Propeller workhorse ---------------------------------------------------
// GRAINHAWK: fat rugged fuselage, straight wings, conventional tail, fixed
// gear, radial cowling and a three-blade prop that spins — blades visible
// at idle, a translucent blur disc as the revs rise. No afterburner:
// setBurner only lifts the blur disc, setProp drives the spin.
export function buildPropPlane(livery) {
  const plane = new THREE.Group();
  plane.name = 'prop-plane';
  const body = new THREE.MeshLambertMaterial({ color: livery.body });
  const dark = new THREE.MeshLambertMaterial({ color: livery.dark });
  const accent = new THREE.MeshLambertMaterial({ color: livery.accent });
  const glass = new THREE.MeshPhongMaterial({
    color: 0x14263e,
    shininess: 120,
    specular: 0x99ccff,
  });

  // Fat fuselage + radial engine cowling + tail cone.
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 8, 12), body);
  fus.rotation.x = Math.PI / 2;
  fus.position.z = 0.2;
  plane.add(fus);
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.5, 2.2, 12), dark);
  cowl.rotation.x = Math.PI / 2;
  cowl.position.z = 5.0;
  plane.add(cowl);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.4, 10), body);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.z = -5.0;
  plane.add(tailCone);
  // Spine hump + bubble canopy + pilot.
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 3.6, 8), body);
  spine.rotation.x = Math.PI / 2;
  spine.position.set(0, 0.9, -1.6);
  plane.add(spine);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), glass);
  canopy.scale.set(1.0, 0.9, 1.9);
  canopy.position.set(0, 1.35, 2.2);
  plane.add(canopy);
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), dark);
  pilot.position.set(0, 1.45, 2.5);
  plane.add(pilot);

  // Straight wings (a flat slab, not swept) with accent tips.
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.28, 2.8), body);
    wing.position.set(side * 3.3, -0.15, 0.8);
    plane.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 2.8), accent);
    tip.position.set(side * 6.7, -0.15, 0.8);
    plane.add(tip);
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2a2a : 0x2aff5a })
    );
    nav.position.set(side * 6.9, -0.15, 0.8);
    plane.add(nav);
    // Conventional tail: flat stabilator + single vertical fin.
    const stab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 1.5), body);
    stab.position.set(side * 1.3, 0.15, -4.7);
    plane.add(stab);
    const fin = tailFin(2.0, 1.0, 0.8, 2.2, 0.2, body);
    fin.position.set(side * 0.12, 0.9, -4.9);
    plane.add(fin);
    // Fixed landing gear: strut + wheel.
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.6, 6), dark);
    strut.position.set(side * 1.6, -1.2, 1.4);
    plane.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 10), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.6, -1.9, 1.4);
    plane.add(wheel);
    // Ordnance rail under each wing.
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.0, 6), dark);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * 3.2, -0.6, 0.6);
    plane.add(rail);
  }

  // Propeller: spinner + three blades on a spinning group, plus a blur
  // disc that fades in with revs.
  const propGroup = new THREE.Group();
  propGroup.position.set(0, 0, 6.4);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.2, 10), accent);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = 0.4;
  propGroup.add(spinner);
  const bladeMat = new THREE.MeshLambertMaterial({ color: 0x1c1a16 });
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 0.12), bladeMat);
    blade.position.y = 1.9;
    pivot.add(blade);
    propGroup.add(pivot);
    blades.push(pivot);
  }
  plane.add(propGroup);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(3.7, 24),
    new THREE.MeshBasicMaterial({
      color: 0xd8d4c8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  disc.position.set(0, 0, 6.3);
  plane.add(disc);

  const state = { rpm: 0, target: 0 };
  plane.userData.getPropRpm = () => state.rpm;
  plane.userData.setBurner = (level) => {
    // No afterburner on a prop: burner just lifts the blur disc a touch.
    disc.material.opacity = Math.min(0.22, 0.04 + level * 0.14);
  };
  plane.userData.setProp = (level) => {
    state.target = 2 + level * 26; // idle crawl -> full-throttle blur
    disc.material.opacity = Math.min(0.22, 0.02 + level * 0.2);
  };
  plane.userData.update = (dt) => {
    state.rpm += (state.target - state.rpm) * Math.min(1, dt * 2);
    propGroup.rotation.z += state.rpm * dt;
  };
  plane.userData.setBurner(0.4);
  plane.userData.setProp(0);
  return plane;
}

// --- Flying-wing heavy bomber ----------------------------------------------
// NIGHTWING: a wide swept flying wing — flat blended body, no conventional
// tail, small drag-rudder winglets at the tips, three engines buried in
// the wing. Dark on purpose: she is a shadow on the dawn sky.
export function buildBomber(livery) {
  const bomber = new THREE.Group();
  bomber.name = 'flying-wing-bomber';
  const body = new THREE.MeshLambertMaterial({ color: livery.body });
  const dark = new THREE.MeshLambertMaterial({ color: livery.dark });
  const accent = new THREE.MeshLambertMaterial({ color: livery.accent });
  const glass = new THREE.MeshPhongMaterial({
    color: 0x14263e,
    shininess: 120,
    specular: 0x99ccff,
  });

  // The wing itself: one wide swept planform per side, deep root chord.
  for (const side of [-1, 1]) {
    const wing = sweptPanel(8.6, 7.2, 1.6, 4.6, 0.55, body);
    wing.position.set(side * 0.9, 0, 2.6);
    if (side < 0) wing.scale.x = -1;
    bomber.add(wing);
    // Wingtip stripe + nav light.
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 1.4), accent);
    tip.position.set(side * 9.2, 0, -2.4);
    tip.rotation.y = side * -0.5;
    bomber.add(tip);
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 6),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2a2a : 0x2aff5a })
    );
    nav.position.set(side * 9.6, 0, -2.6);
    bomber.add(nav);
    // Drag-rudder winglet at the tip: a small vertical fin, slightly canted.
    const finGroup = new THREE.Group();
    finGroup.position.set(side * 8.9, 0.2, -2.2);
    finGroup.rotation.z = side * -0.15;
    const fin = tailFin(1.8, 0.7, 0.9, 1.9, 0.2, body);
    finGroup.add(fin);
    bomber.add(finGroup);
  }
  // Blended centre body: a flat crew pod with a dark glass canopy strip.
  const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), body);
  pod.scale.set(2.0, 0.75, 3.4);
  pod.position.set(0, 0.35, 1.2);
  bomber.add(pod);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), glass);
  canopy.scale.set(1.1, 0.5, 2.0);
  canopy.position.set(0, 0.85, 2.4);
  bomber.add(canopy);
  // Three engines buried in the wing: intake humps on top, nozzles aft.
  const burners = [];
  for (const x of [-2.4, 0, 2.4]) {
    const hump = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 3.2, 10), dark);
    hump.rotation.x = Math.PI / 2;
    hump.position.set(x, 0.55, -0.6);
    bomber.add(hump);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 1.2, 10), dark);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(x, 0.1, -4.6);
    bomber.add(nozzle);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.6, 3.6, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(x, 0.1, -6.4);
    bomber.add(flame);
    burners.push(flame);
  }
  // Soft burner glow behind the nozzles.
  const blobTex = makeSoftBlobTexture();
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: blobTex,
      color: 0xff9a3c,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.scale.set(9, 5, 1);
  glow.position.set(0, 0.1, -6.6);
  bomber.add(glow);
  burners.push(glow);

  bomber.userData.setBurner = (level) => {
    const s = 0.35 + level * 0.85;
    for (const b of burners) {
      if (b.isSprite) b.material.opacity = 0.2 + level * 0.45;
      else b.scale.set(s, s, 0.6 + level * 0.9);
    }
  };
  bomber.userData.setBurner(0.4);
  return bomber;
}
