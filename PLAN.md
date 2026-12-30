# PLAN.md - Monday Night Monsters (MNM Mobile) HTML5 Port

## Milestone 1: Scaffold, Asset Extraction & Core Engine
- [x] Survey `_source/` C# scripts, scenes, prefabs, sprites, audio, and fonts
- [x] Write `AGENTS.md`, `PLAN.md`, and `run.sh` (port `8102`)
- [x] Write & run `scripts/extract_assets.py` to copy runtime assets into `img/`, `snd/`, `fonts/` and generate `data/scene_data.json` from `Main.unity` and `Prefabs/*.prefab`
- [x] Create `index.html` (responsive viewport, `@font-face` for `CreakyFrank` & `gadugi`, WebGL + 2D HUD layered canvases, `original source` footer link)
- [x] Implement `src/Constants.js`, `src/Util.js`, `src/SaveManager.js`
- [x] Implement `src/engine/AssetLoader.js`, `src/engine/Tween.js`, `src/engine/Renderer3D.js` (WebGL1 3D perspective sprite renderer + RenderTexture + `screenPointToRay`), `src/engine/HudRenderer.js`
- [x] Implement `src/core/AudioController.js` (Web Audio BGM/SFX/voices + timeout lowpass filter + gesture unlock), `PauseHelper.js`, `SpriteResourceDB.js`, `SpriteAnimator.js`, `SPParticleSystem.js`, `BobDirection.js`, `CameraFade.js`

## Milestone 2: Playable Vertical Slice (Title -> TV -> Gameplay)
- [x] Implement `src/game/FieldController.js`, `src/game/FollowCamera.js`, `src/game/MNMTouchControlManager.js`, `src/game/PathRenderer.js`
- [x] Implement `src/game/StadiumEnvironment.js` (grass, endzones, stands, 109 jumping fans, 5 cheerleaders, sideline benches/sitters/tables/gatorade)
- [x] Implement `src/game/GenericFootballer.js`, `src/game/LooseBall.js`, `src/game/Referee.js`, `src/game/AnimatedGoalPost.js`
- [x] Implement `src/game/LevelController.js` & `src/game/InGameCommentaryManager.js`
- [x] Implement `src/panels/ChatManager.js`, `src/panels/UIPanelTitle.js`, `src/panels/UIPanelTV.js`, `src/panels/UiPanelGame.js`
- [x] Implement `src/Main.js` (60Hz fixed-step loop, panel manager, `window.__GAME_DEBUG__`)
- [ ] Verify vertical slice boots cleanly in headless Chromium on port `8102`

## Milestone 3: Full AI, Campaign, Controls & Polish
- [x] Implement complete Enemy AI: `src/ai/FSM.js`, `src/ai/Steering.js`, `src/ai/BotBase.js`, `src/ai/BotStates.js`, `src/ai/TeamBase.js`, `src/ai/TeamStates.js`
- [ ] Verify all 3 quarters (`Level1` 3v3 1ST, `Level2` 4v4 2ND, `Level3` 5v5 4TH) + Victory TV finale + ScoredOn & Timeout replay flows
- [ ] Verify live stadium RenderTexture on TV monitor inside `UIPanelTV`
- [ ] Verify desktop + mobile controls: tap/click move, double-tap+hold & right-click/Shift+drag throw aiming with 3D Bezier arc, timeout tactical pause + teammate dragging + `1`-`5` hotkeys, `WASD`/arrows, `Space`/`P`/`Esc`, `R` restart, `M` mute
- [ ] Verify all particles (blood, ball trail, catch, collision, confetti, ref notice), referee out-of-bounds throw-ins, monster goalpost chomp & wiggling tongues, talking skeleton heads & voice blips
- [ ] Verify `localStorage` save persistence (progress, wins, goals, mute)

## Milestone 4: Independent Reviewer QA & Sign-Off
- [ ] Reviewer runs full Playwright automated gameplay & visual suite on port `8102`
- [ ] Reviewer inspects PNG screenshots of Title, TV Studio, Match Opening, Live Gameplay, Aiming Throw Arc, Tactical Timeout, Goal Celebration, Level 2/3, and Victory Finale using `read_file`
- [ ] Zero 404s, zero console/page errors, zero visual/layout/clipping bugs
- [ ] Fix any Reviewer findings and re-verify until Reviewer signs off PASS
- [ ] Final clean local git commits and Coordinator report
