# best-flight-game-20261126-0057-v4

[![Competition](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Rank](https://make.fun/badge/best-flight-game-20261126-0057/mohamad824/best-flight-game-20261126-0057-v4/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Reward](https://make.fun/badge/best-flight-game-20261126-0057/mohamad824/best-flight-game-20261126-0057-v4/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

DANGER ZONE — Carrier Fighter School, v4: MOUNTAIN VALLEY. A real-time 3D carrier fighter game at golden dawn in a high mountain valley — steep forested slopes rising to snow-capped peaks on both sides, dense tiered pine forest in clumps on the slopes and in rows along the river and the valley road, a river winding along the valley floor past a lakeside village (warm roofs, lit dawn windows, thin chimney smoke) and scattered roadside cabins, thin mist in the valley, and the USS AURORA (CVN-88) anchored on the big lake at the valley mouth. Seven aircraft to fly: five jet variants (DAWNHAWK, EMBERFALCON, RIDGEWOLF, STONEHOLD, MISTWRAITH), the GRAINHAWK propeller workhorse with its spinning prop, and the NIGHTWING flying-wing heavy bomber — pick on the title screen or swap mid-flight with keys 1–7; each has its own livery, silhouette and mild speed/agility/hull trade-off. You are GHOST of VF-77 SUNSET FALCONS, flying the same twin-engine fighter as v2/v3 — bubble canopy with a dark-visored pilot, swept wings, twin canted tails with the sunset-orange stripe, lit afterburners — under rebuilt billowing cumulus clouds with warm dawn-lit tops and cool violet undersides.

Fly three sorties with different goals: a ring run low down the valley between the forested slopes, an intercept against six bandits inbound over the ridges for the carrier — with the hostile destroyer DUSKFANG anchored on the lake east of USS AURORA to sink as well, its three AA turrets firing red tracers and flak back at you — and a three-phase ace duel against NIGHTHAWK between the peaks at dawn. Bandits shoot back with tracers, the ace fires missiles in phases 2 and 3, and every kill feeds a CHAIN multiplier. DUSKFANG fights back too: strafe it with guns or lock a missile onto it, watch it burn and list as its hull fails, then see it roll over and sink — worth +800 × CHAIN. Between sorties you draft one upgrade — afterburner, armour, hot guns, drop tanks or extra missiles. Throttle and turn discipline are real mechanics: low speed stalls, hard turns build G, fuel burns with throttle and burner, and the mountain slopes, the lake and the carrier deck are all real — fly disciplined, keep your CHAIN alive, and bring the jet home.

## Run it

```sh
cd game
python3 -m http.server 8080
```

Then open http://localhost:8080 in desktop Chrome. Keyboard: W/S throttle, arrow keys bank and pitch, SPACE guns, F missile, SHIFT afterburner, G landing gear, C cockpit/chase view, P pause, M mute, N toggle the tactical minimap, 1–7 select/swap aircraft, R restart a paused sortie. Mouse: click the buttons on the title, upgrade draft and results screens.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with `buildDossier` from `vendor/makefun-game.ts`.

---

Built for the make.fun bounty — [make.fun](https://make.fun/)
