# SIGILFALL TACTICS

![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)
![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/chipuystar/tactics-game-20261213/rank.svg)
![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/chipuystar/tactics-game-20261213/reward.svg)

A complete turn-based tactics game in the browser, built for the
[make.fun bounty "Make the best turn-based tactics game"](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

Five banners — Vanguard, Lancer, Arbalest, Pyromancer, Runesmith — fight
across an 11×8 neon grid against husks, stingers, brutes, hexers and the
Warden of the Ninth Sigil. Every activation grants 2 AP; the turn-order
ribbon shows exactly who moves next; cyan tiles are reachable moves and
pink rings are strike targets. Hover any enemy and the forecast panel shows
hit %, damage, crit, cover/height/curse modifiers and the counterattack
*before* you commit — no hidden math.

## Features

- **3-mission campaign** with a boss finale, plus a seeded skirmish mode
- **5 hero classes**, each with a passive and two signature abilities
  (Aegis Slam stun, Piercing Lance line, Deadeye Bolt, Ember Nova AoE,
  Moon Mend, Haste Rune, Overwatch, Sky Vault…)
- **Terrain that changes the plan**: Bulwark cover (+25 evade), High Sigil
  (+1 range, +15 hit, +2 dmg), Ember Vents, Moon Shrines, sight-blocking walls
- **Enemy AI** that scores every reachable tile and shot with the same
  forecast the player sees: focus the wounded, take cover, kill the healer
- Status effects (stun, burn, poison, curse, shield, haste, guard,
  overwatch), counterattacks, reinforcements, combo/renown scoring, stars
- Synthesized WebAudio sound, particles, damage popups, screen shake
- Mouse and full keyboard play (arrows/WASD, Enter, 1–4, Space, Tab, Esc)

## Play

```sh
node serve.ts        # then open http://localhost:8123
```

Or open `game/index.html` in desktop Chrome. No build step, no network:
every script, font and sound is a file under `game/` or synthesized live.

## Layout

- `game/index.html` + `game/style.css` — page shell and bundled fonts
- `game/src/data.js` — classes, enemies, terrain, missions
- `game/src/rules.js` — movement flood, line of sight, combat forecast, initiative
- `game/src/ai.js` — enemy planning
- `game/src/render.js` — canvas renderer (board, HUD, forecast, screens)
- `game/src/audio.js` — WebAudio synth
- `game/src/main.js` — state, turn flow, input, ability resolution
- `main.ts` — hand-in program; writes the dossier with `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game (`?shot=cover|title|ability|victory`)

MIT licensed. Original idea, art, names and sounds.
