// combat.js — dogfight: tracers both ways, missile contrails, lock
// warnings, explosions, and the enemy AI (bandits + the ace NIGHTHAWK).
// three.js ships vendored as a classic UMD build (game/vendor/three.min.js),
// so modules read the global rather than importing a bare specifier.
const THREE = window.THREE;
import { mulberry32, clamp, lerp } from './rng.js';
import { buildFighter, LIVERIES } from './jet.js';

// --- Tracers -------------------------------------------------------------
// A tracer is a stretched, glowing box that flies straight and fades.
class TracerPool {
  constructor(scene, count) {
    this.scene = scene;
    this.items = [];
    const geo = new THREE.BoxGeometry(0.35, 0.35, 9);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.items.push({ mesh: m, vel: new THREE.Vector3(), life: 0, max: 1 });
    }
  }
  fire(origin, dir, speed, color, life = 0.9, scale = 1) {
    const t = this.items.find((x) => x.life <= 0);
    if (!t) return;
    t.mesh.visible = true;
    t.mesh.position.copy(origin);
    t.mesh.lookAt(origin.clone().add(dir));
    t.mesh.material.color.setHex(color);
    // Scale is 1 in gameplay. The cover hooks pass 3 so a frozen
    // screenshot shows real streaks: at 1 the 9-unit dash is sub-pixel
    // thin at 500+ units and vanishes against the dawn sky.
    t.mesh.scale.setScalar(scale);
    t.vel.copy(dir).multiplyScalar(speed);
    t.life = life;
    t.max = life;
  }
  update(dt) {
    for (const t of this.items) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
        continue;
      }
      t.mesh.position.addScaledVector(t.vel, dt);
      t.mesh.material.opacity = Math.min(1, (t.life / t.max) * 2.2);
    }
  }
}

// --- Missiles ------------------------------------------------------------
// A missile homes on its target and leaves a smoke contrail.
class MissilePool {
  constructor(scene, count) {
    this.scene = scene;
    this.items = [];
    const geo = new THREE.ConeGeometry(0.5, 3.2, 8);
    const trailGeo = new THREE.SphereGeometry(1.4, 6, 5);
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: 0xffd98a })
      );
      body.rotation.x = Math.PI / 2;
      group.add(body);
      const trail = [];
      for (let j = 0; j < 8; j++) {
        const puff = new THREE.Mesh(
          trailGeo,
          new THREE.MeshBasicMaterial({
            color: 0xcfc8bd,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          })
        );
        group.add(puff);
        trail.push(puff);
      }
      group.visible = false;
      scene.add(group);
      this.items.push({
        group,
        trail,
        vel: new THREE.Vector3(),
        target: null,
        life: 0,
        trailTimer: 0,
        trailIdx: 0,
        damage: 55,
        friendly: true,
      });
    }
  }
  fire(origin, dir, target, friendly) {
    const m = this.items.find((x) => x.life <= 0);
    if (!m) return null;
    m.group.visible = true;
    m.group.position.copy(origin);
    m.vel.copy(dir).multiplyScalar(420);
    m.target = target;
    m.life = 6;
    m.friendly = friendly;
    m.trailIdx = 0;
    for (const p of m.trail) p.material.opacity = 0;
    return m;
  }
  update(dt, onHit) {
    for (const m of this.items) {
      if (m.life <= 0) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.group.visible = false;
        continue;
      }
      if (m.target && m.target.alive) {
        const to = m.target.mesh.position.clone().sub(m.group.position).normalize();
        m.vel.lerp(to.multiplyScalar(520), Math.min(1, dt * 2.6)).normalize().multiplyScalar(520);
      }
      m.group.position.addScaledVector(m.vel, dt);
      m.group.lookAt(m.group.position.clone().add(m.vel));
      m.trailTimer -= dt;
      if (m.trailTimer <= 0) {
        m.trailTimer = 0.05;
        const puff = m.trail[m.trailIdx];
        m.trailIdx = (m.trailIdx + 1) % m.trail.length;
        puff.position.copy(m.group.position).sub(m.vel.clone().multiplyScalar(0.03));
        puff.material.opacity = 0.55;
        puff.scale.setScalar(1 + Math.random() * 0.6);
      }
      for (const p of m.trail) p.material.opacity = Math.max(0, p.material.opacity - dt * 0.9);
      if (m.target && m.target.alive) {
        const d = m.group.position.distanceTo(m.target.mesh.position);
        if (d < 14) {
          m.life = 0;
          m.group.visible = false;
          onHit(m.target, m.damage, m.friendly);
        }
      }
    }
  }
}

// --- Explosions ----------------------------------------------------------
class ExplosionPool {
  constructor(scene, count) {
    this.scene = scene;
    this.items = [];
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const flash = new THREE.Mesh(
        new THREE.SphereGeometry(1, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xffb347,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const smoke = new THREE.Mesh(
        new THREE.SphereGeometry(1, 10, 8),
        new THREE.MeshLambertMaterial({ color: 0x4a4038, transparent: true, opacity: 0 })
      );
      group.add(flash, smoke);
      group.visible = false;
      scene.add(group);
      this.items.push({ group, flash, smoke, life: 0 });
    }
  }
  burst(pos, big = false) {
    const e = this.items.find((x) => x.life <= 0);
    if (!e) return;
    e.group.visible = true;
    e.group.position.copy(pos);
    e.life = big ? 1.6 : 1.0;
    e.max = e.life;
    e.big = big;
  }
  update(dt) {
    for (const e of this.items) {
      if (e.life <= 0) continue;
      e.life -= dt;
      if (e.life <= 0) {
        e.group.visible = false;
        continue;
      }
      const t = 1 - e.life / e.max;
      const s = (e.big ? 42 : 22) * (0.4 + t);
      e.flash.scale.setScalar(s * (1 - t * 0.6));
      e.flash.material.opacity = Math.max(0, 0.95 - t * 1.4);
      e.smoke.scale.setScalar(s * (0.5 + t * 1.2));
      e.smoke.material.opacity = Math.min(0.75, t * 1.2) * (1 - t * 0.4);
    }
  }
}

// --- Enemy aircraft ------------------------------------------------------
export function makeEnemy(scene, kind, rand) {
  const mesh = buildFighter(kind === 'ace' ? LIVERIES.ace : LIVERIES.bandit);
  mesh.scale.setScalar(kind === 'ace' ? 1.05 : 0.92);
  scene.add(mesh);
  const e = {
    kind,
    mesh,
    alive: true,
    hp: kind === 'ace' ? 300 : 40,
    maxHp: kind === 'ace' ? 300 : 40,
    name: kind === 'ace' ? 'NIGHTHAWK' : 'ADDER-' + (1 + Math.floor(rand() * 6)),
    pos: mesh.position,
    vel: new THREE.Vector3(),
    heading: 0,
    pitch: 0,
    speed: 240,
    fireTimer: 1 + rand() * 2,
    evadeTimer: 0,
    phase: 1,
    target: null,
  };
  return e;
}

// Bandit AI: fly toward the carrier, weave, shoot at the player when close.
// Ace AI: three phases — stalk, aggressive joust, desperate spiral.
export function updateEnemy(e, dt, player, ctx) {
  if (!e.alive) return;
  const toPlayer = player.mesh.position.clone().sub(e.pos);
  const dist = toPlayer.length();
  const toCarrier = ctx.carrierPos.clone().sub(e.pos);
  let desiredHeading;
  let desiredSpeed = e.kind === 'ace' ? 300 + e.phase * 30 : 250;

  if (e.kind === 'ace') {
    // Ace keeps the player in front of him and circles at mid range.
    const angleToPlayer = Math.atan2(toPlayer.x, toPlayer.z);
    const orbit = angleToPlayer + Math.PI / 2.4;
    desiredHeading = e.phase === 2 ? angleToPlayer : orbit;
    if (e.phase === 3) desiredHeading = angleToPlayer + Math.sin(ctx.time * 1.7) * 0.9;
    desiredSpeed = 300 + e.phase * 35;
  } else {
    desiredHeading = Math.atan2(toCarrier.x, toCarrier.z);
    if (dist < 420) desiredHeading = Math.atan2(toPlayer.x, toPlayer.z);
  }

  // Steer heading toward the desired one.
  let dh = desiredHeading - e.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  const turnRate = e.kind === 'ace' ? 1.5 + e.phase * 0.35 : 0.9;
  e.heading += clamp(dh, -turnRate * dt, turnRate * dt);
  e.speed = lerp(e.speed, desiredSpeed, dt * 0.5);

  // Gentle altitude weave; ace dives and climbs in phase 3.
  const baseAlt = e.kind === 'ace' ? 620 + Math.sin(ctx.time * 0.6) * 160 : 520 + Math.sin(ctx.time * 0.8 + e.pos.x * 0.001) * 90;
  e.pitch = clamp((baseAlt - e.pos.y) * 0.002, -0.35, 0.35);
  e.vel.set(Math.sin(e.heading), 0, Math.cos(e.heading)).multiplyScalar(e.speed * 0.514);
  e.vel.y = Math.sin(e.pitch) * e.speed * 0.514;
  e.pos.addScaledVector(e.vel, dt);
  // Stay inside the world.
  if (Math.abs(e.pos.x) > 3200) e.heading += Math.PI;
  if (Math.abs(e.pos.z) > 3200) e.heading += Math.PI;
  e.pos.y = clamp(e.pos.y, 120, 1400);
  e.mesh.rotation.set(-e.pitch, e.heading, 0, 'YXZ');
  e.mesh.rotation.z = clamp(-dh * 2.2, -0.9, 0.9);

  // Shooting: bandits and the ace fire tracers at the player when in range.
  e.fireTimer -= dt;
  if (e.fireTimer <= 0 && dist < 950 && dist > 60) {
    e.fireTimer = e.kind === 'ace' ? 0.55 - e.phase * 0.08 : 1.1 + Math.random() * 1.2;
    const from = e.pos.clone();
    from.y += 1;
    const aim = toPlayer.clone().normalize();
    // Inaccuracy grows with distance; the ace is deadlier.
    const spread = e.kind === 'ace' ? 0.03 + e.phase * 0.008 : 0.055;
    aim.x += (Math.random() - 0.5) * spread * 2;
    aim.y += (Math.random() - 0.5) * spread * 2;
    aim.z += (Math.random() - 0.5) * spread * 2;
    aim.normalize();
    ctx.tracers.fire(from, aim, 900, e.kind === 'ace' ? 0xd21f7a : 0xff5a3c, 1.1);
    // Chance the burst actually connects, by range and phase.
    const hitChance = e.kind === 'ace'
      ? clamp(0.34 - dist / 4200 + e.phase * 0.05, 0.06, 0.5)
      : clamp(0.22 - dist / 5000, 0.03, 0.24);
    if (Math.random() < hitChance) ctx.damagePlayer(e.kind === 'ace' ? 9 : 6, e);
  }
  // Ace fires a missile in phases 2 and 3.
  if (e.kind === 'ace' && e.phase >= 2 && dist < 700) {
    e.missileTimer = (e.missileTimer ?? 3) - dt;
    if (e.missileTimer <= 0) {
      e.missileTimer = 5.5;
      ctx.missiles.fire(e.pos.clone(), toPlayer.clone().normalize(), player, false);
      ctx.lockWarning(2.2);
    }
  }
}

export { TracerPool, MissilePool, ExplosionPool };
