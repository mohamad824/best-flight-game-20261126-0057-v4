// ship.js — the enemy warship DUSKFANG: a hostile heavy destroyer on the
// lake at the valley mouth, east of the friendly USS AURORA. It is a real
// fightable target, not scenery: three twin AA turrets track the player
// and fire red tracers and flak, its funnels trail smoke, and guns and
// missiles can damage it — hurt it and it burns and lists; sink it and it
// rolls over and goes down in a column of smoke and fire. Written fresh
// for the v4 enemy-ship revision.
// three.js ships vendored as a classic UMD build (game/vendor/three.min.js),
// so modules read the global rather than importing a bare specifier.
const THREE = window.THREE;
import { clamp, lerp, mulberry32 } from './rng.js';

// Home anchorage on the lake, east of USS AURORA (0, 2550): far enough
// apart that the two silhouettes never merge, close enough that one frame
// can hold both ships.
export const SHIP_HOME = { x: 480, z: 2620 };
const SHIP_HEADING = 0.55; // bow pointing north-east, angled to the valley

export function buildEnemyShip(scene, blobTex) {
  const group = new THREE.Group();
  group.name = 'duskfang';
  const rand = mulberry32(6626);

  const hullMat = new THREE.MeshLambertMaterial({ color: 0x23262c });
  const deckMat = new THREE.MeshLambertMaterial({ color: 0x3a3d44 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x14161a });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xc21f2b });
  const rustMat = new THREE.MeshLambertMaterial({ color: 0x6a3a28 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xff6a5a });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });

  // --- Hull: long dark hull, raked bow, flat transom stern ---------------
  const hull = new THREE.Mesh(new THREE.BoxGeometry(26, 12, 170), hullMat);
  hull.position.y = 5;
  group.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(13, 46, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.42);
  bow.position.set(0, 5, 106);
  group.add(bow);
  const stern = new THREE.Mesh(new THREE.BoxGeometry(24, 10, 14), hullMat);
  stern.position.set(0, 5, -90);
  group.add(stern);
  // Red hull stripe along both sides + a red bow number plate.
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 168), redMat);
    stripe.position.set(side * 13.2, 8.5, 0);
    group.add(stripe);
  }
  const bowMark = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 0.8), redMat);
  bowMark.position.set(0, 8, 122);
  group.add(bowMark);
  // Main deck.
  const deck = new THREE.Mesh(new THREE.BoxGeometry(24, 1.6, 178), deckMat);
  deck.position.y = 11.4;
  group.add(deck);

  // --- Superstructure: bridge tower + deckhouses, red-lit windows -------
  const tower = new THREE.Mesh(new THREE.BoxGeometry(14, 16, 20), deckMat);
  tower.position.set(0, 20, 18);
  group.add(tower);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(15, 3.2, 21), winMat);
  bridge.position.set(0, 26.5, 18);
  group.add(bridge);
  const deckhouse = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 34), deckMat);
  deckhouse.position.set(0, 15.5, -32);
  group.add(deckhouse);
  const winRow = new THREE.Mesh(new THREE.BoxGeometry(16.6, 1.6, 34.6), winMat);
  winRow.position.set(0, 17.5, -32);
  group.add(winRow);
  // Mast with red running lights.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 22, 6), darkMat);
  mast.position.set(0, 38, 18);
  group.add(mast);
  const mastTop = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), lightMat);
  mastTop.position.set(0, 49.5, 18);
  group.add(mastTop);
  for (const [lx, ly, lz] of [[-6, 44, 18], [6, 44, 18]]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 6), lightMat);
    lamp.position.set(lx, ly, lz);
    group.add(lamp);
  }
  // Two funnels with red bands; the smoke comes out of these.
  const funnels = [];
  for (const [fx, fz] of [[-3, -6], [3, -6]]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 14, 8), darkMat);
    f.position.set(fx, 26, fz);
    group.add(f);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.35, 2.4, 8), redMat);
    band.position.set(fx, 30.5, fz);
    group.add(band);
    funnels.push(new THREE.Vector3(fx, 34, fz));
  }
  // Rust streaks / deck clutter so the hull is not a clean slab.
  for (let i = 0; i < 8; i++) {
    const streak = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3 + rand() * 3, 1.2), rustMat);
    streak.position.set((rand() < 0.5 ? -1 : 1) * 13.2, 5 + rand() * 3, -70 + rand() * 150);
    group.add(streak);
  }

  // --- AA turrets: fore, aft, amidships. Twin barrels, yaw to track. ----
  const turrets = [];
  for (const [tx, tz] of [[0, 66], [0, -72], [0, -6]]) {
    const turret = new THREE.Group();
    turret.position.set(tx, 12.2, tz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 6, 2.4, 10), darkMat);
    base.position.y = 1.2;
    turret.add(base);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.2, 10), hullMat);
    housing.position.y = 3.8;
    turret.add(housing);
    const barrels = new THREE.Group();
    barrels.position.set(0, 4.4, 2.5);
    barrels.rotation.x = -0.55; // elevated, skyward
    for (const side of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 9, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(side * 1.6, 0, 3.5);
      barrels.add(barrel);
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 6), lightMat);
      muzzle.position.set(side * 1.6, 0, 8);
      barrels.add(muzzle);
    }
    turret.add(barrels);
    turret.userData.barrels = barrels;
    group.add(turret);
    turrets.push(turret);
  }

  // --- Funnel smoke: a recycled pool of soft sprites ---------------------
  const smoke = [];
  const smokeGeo = new THREE.SpriteMaterial({
    map: blobTex,
    color: 0x4a453f,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Sprite(smokeGeo.clone());
    s.visible = false;
    scene.add(s);
    smoke.push({ sprite: s, life: 0, max: 1, vel: new THREE.Vector3() });
  }
  let smokeTimer = 0;
  let smokeIdx = 0;

  // --- Damage fire: orange glow sprites on the deck when hurt -----------
  const fires = [];
  for (const [fx, fz] of [[0, 40], [0, -50]]) {
    const f = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: blobTex,
        color: 0xff7a1a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    f.scale.set(26, 26, 1);
    f.position.set(fx, 16, fz);
    group.add(f);
    fires.push(f);
  }

  group.position.set(SHIP_HOME.x, 0, SHIP_HOME.z);
  group.rotation.y = SHIP_HEADING;
  scene.add(group);

  const ship = {
    kind: 'ship',
    name: 'DUSKFANG',
    mesh: group,
    pos: group.position,
    hp: 1200,
    maxHp: 1200,
    alive: true,
    state: 'afloat', // afloat | sinking | sunk
    frozen: false,
    sinkT: 0,
    fireTimer: 2.5,
    flakTimer: 4,
    patrolT: 0,
    list: 0,
    turrets,
    // World position of a turret muzzle, for tracer origins.
    muzzleWorld(i, out) {
      const t = turrets[i % turrets.length];
      t.updateWorldMatrix(true, false);
      out.setFromMatrixPosition(t.matrixWorld);
      out.y += 6;
      return out;
    },
    reset() {
      ship.hp = ship.maxHp;
      ship.alive = true;
      ship.state = 'afloat';
      ship.sinkT = 0;
      ship.list = 0;
      ship.fireTimer = 2.5;
      ship.flakTimer = 4;
      ship.frozen = false;
      group.visible = true;
      group.position.set(SHIP_HOME.x, 0, SHIP_HOME.z);
      group.rotation.set(0, SHIP_HEADING, 0);
      for (const s of smoke) {
        s.life = 0;
        s.sprite.visible = false;
      }
      for (const f of fires) f.material.opacity = 0;
    },
    update(dt, ctx) {
      if (ship.state === 'sunk') return;
      ship.patrolT += dt;

      // Slow patrol along the lake: a lazy east-west drift so the ship is
      // a moving target, never a static billboard. Frozen for staged
      // screenshots, where the frame must hold still.
      if (!ship.frozen && ship.state === 'afloat') {
        group.position.x = SHIP_HOME.x + 70 * Math.sin(ship.patrolT * 0.015);
        group.position.z = SHIP_HOME.z + 25 * Math.sin(ship.patrolT * 0.011 + 1);
        group.rotation.y = SHIP_HEADING + 0.06 * Math.sin(ship.patrolT * 0.008);
      }

      // Funnel smoke keeps rising whether frozen or not: the column is
      // part of the silhouette, and a frozen frame still shows it fed.
      smokeTimer -= dt;
      const smokeRate = ship.hp < ship.maxHp * 0.33 ? 0.16 : 0.34;
      if (smokeTimer <= 0) {
        smokeTimer = smokeRate;
        const p = smoke[smokeIdx];
        smokeIdx = (smokeIdx + 1) % smoke.length;
        const f = funnels[smokeIdx % funnels.length];
        p.sprite.position.copy(f).applyMatrix4(group.matrixWorld);
        p.sprite.visible = true;
        p.life = 4.5;
        p.max = 4.5;
        p.vel.set(5 + Math.random() * 3, 11 + Math.random() * 4, (Math.random() - 0.5) * 2);
        p.sprite.scale.set(13, 13, 1);
        // Hurt ships smoke black and thick.
        p.sprite.material.color.setHex(ship.hp < ship.maxHp * 0.33 ? 0x1e1a16 : 0x4a453f);
      }
      for (const p of smoke) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.sprite.visible = false;
          continue;
        }
        const t = 1 - p.life / p.max;
        p.sprite.position.addScaledVector(p.vel, dt);
        const s = 13 + t * 34;
        p.sprite.scale.set(s, s, 1);
        p.sprite.material.opacity = 0.55 * (1 - t);
      }

      // Damage state: fire on deck, heavier list as the hull fails.
      const hurt = ship.hp < ship.maxHp * 0.66;
      const critical = ship.hp < ship.maxHp * 0.33;
      fires[0].material.opacity = hurt ? 0.5 + Math.random() * 0.3 : 0;
      fires[1].material.opacity = critical ? 0.55 + Math.random() * 0.3 : 0;
      const listTarget = ship.state === 'sinking' ? 0.55 : critical ? 0.16 : hurt ? 0.06 : 0;
      ship.list = lerp(ship.list, listTarget, dt * 0.8);
      group.rotation.z = ship.list;

      if (ship.state === 'sinking') {
        ship.sinkT += dt;
        group.position.y = -17 * Math.min(1, ship.sinkT / 4.5);
        ship.fireTimer -= dt;
        if (ship.fireTimer <= 0) {
          ship.fireTimer = 0.7;
          const deck = new THREE.Vector3(
            (Math.random() - 0.5) * 60,
            14,
            (Math.random() - 0.5) * 160
          ).applyMatrix4(group.matrixWorld);
          ctx.explosions.burst(deck, true);
        }
        if (ship.sinkT > 5) {
          ship.state = 'sunk';
          ship.alive = false;
          group.visible = false;
        }
        return;
      }

      // AA fire: only at a real flying player, in range, unfrozen.
      if (!ctx || !ctx.playerFlying || ship.frozen) return;
      const toPlayer = ctx.playerPos.clone().sub(group.position);
      const dist = toPlayer.length();
      if (dist > 1300 || dist < 40) return;

      // Turrets yaw to track the player.
      const worldAng = Math.atan2(toPlayer.x, toPlayer.z);
      for (const t of turrets) {
        let local = worldAng - group.rotation.y;
        while (local > Math.PI) local -= Math.PI * 2;
        while (local < -Math.PI) local += Math.PI * 2;
        t.rotation.y = clamp(local, -2.4, 2.4);
      }

      ship.fireTimer -= dt;
      if (ship.fireTimer <= 0) {
        ship.fireTimer = 1.2 + Math.random() * 0.7;
        const turretIdx = Math.floor(Math.random() * turrets.length);
        const origin = ship.muzzleWorld(turretIdx, new THREE.Vector3());
        const aim = toPlayer.clone().normalize();
        const spread = 0.05;
        aim.x += (Math.random() - 0.5) * spread * 2;
        aim.y += (Math.random() - 0.5) * spread * 2;
        aim.z += (Math.random() - 0.5) * spread * 2;
        aim.normalize();
        ctx.tracers.fire(origin, aim, 900, 0xff3b30, 1.1);
        const origin2 = origin.clone();
        origin2.y -= 2;
        ctx.tracers.fire(origin2, aim, 900, 0xff3b30, 1.1);
        const hitChance = clamp(0.24 - dist / 7000, 0.06, 0.24);
        if (Math.random() < hitChance) ctx.damagePlayer(5, ship);
      }

      // Flak: a burst near the player every few seconds, mostly visual,
      // sometimes a real hit — the sky around the ship is dangerous.
      ship.flakTimer -= dt;
      if (ship.flakTimer <= 0) {
        ship.flakTimer = 3.2 + Math.random() * 1.4;
        const burstAt = ctx.playerPos.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 90, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 90)
        );
        ctx.explosions.burst(burstAt, false);
        if (Math.random() < 0.35) ctx.damagePlayer(4, ship);
      }
    },
  };
  return ship;
}
