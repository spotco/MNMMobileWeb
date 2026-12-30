# AGENTS.md - Monday Night Monsters (MNM Mobile) HTML5 Port

## Project Overview

This is a faithful, complete HTML5 browser port of **Monday Night Monsters**
([spotco/MNM_Mobile](https://github.com/spotco/MNM_Mobile)), originally built in Unity C# for mobile/desktop.

Original read-only source reference:
```text
/home/spotco/dev/MNMMobileWeb/_source
```

Always read the matching C# script in `_source/Assets/Scripts/` or prefab/scene data in `_source/Assets/Prefabs/` & `_source/Assets/Scenes/Main.unity` before porting or modifying gameplay logic.

---

## Core Principles

- **Fidelity first**: Preserve the original 3-quarter campaign (`Level1` 1ST 3v3 5:00, `Level2` 2ND 4v4 3:20 tied 2-2, `Level3` 4TH 5v5 2:00 tied 4-4, plus Victory TV finale and repeat/replay on ScoredOn or Timeout), tactical timeout/pause flow, click/drag teammate routing, double-tap/hold 3D Bezier passing & shooting, bumping/stunning/fumbling physics, loose ball bouncing & pickup, top & bottom referees retrieving out-of-bounds balls, animated monster goalposts with confetti & chomp animations, enemy AI FSM + steering behaviors (Keeper, Defender, Attacker), skeleton TV studio broadcast with live stadium screen, animated title sequence, in-game tutorial & dynamic commentary with voice blips, and all original art & audio.
- **Zero-build static HTML5**: Pure Vanilla JavaScript ES modules, WebGL1 3D perspective sprite renderer (`src/engine/Renderer3D.js`) matching Unity's exact perspective FOV 80° / PPU 100 coordinate space, crisp 2D Canvas HUD overlay (`src/engine/HudRenderer.js`) matching Unity's `1000x500` CanvasScaler, and Web Audio API (`src/core/AudioController.js`) with timeout lowpass filter. Served via `python3 -m http.server 8102`.
- **Desktop + Mobile Ergonomics**:
  - Preserve original touch/mouse controls (click/tap ground to move ball carrier, double-tap/click & hold to charge/aim throw, tap teammate or pause button to enter timeout, drag teammates in timeout to issue routes, drag ground to pan camera).
  - Enhance desktop playability seamlessly: comfortable double-tap window (`0.30s`), Right-Click-and-Drag (or Shift+Click-and-Drag) alternative to aim/throw passes without needing double-tap, `Space`/`P`/`Esc` to toggle Timeout, `1`-`5` to select teammates in Timeout, `WASD`/Arrows to steer ball carrier or pan camera, `Space`/`Enter` to advance Title or skip TV dialogue, `R` to restart current quarter, `M` to mute.
- **No non-gameplay bloat**: Never copy `.meta`, `.keystore`, `LeanTween` internals, `NGUI_Skin_volume_1`, or unused editor scripts. Replicate LeanTween linear/easeOutQuad tweens cleanly in `src/engine/Tween.js`.

---

## File Structure

```text
MNMMobileWeb/
|- index.html                          # Viewport-fitted WebGL + HUD canvas shell, fonts, footer link
|- run.sh                              # Local static HTTP server on port 8102
|- AGENTS.md                           # This file
|- PLAN.md                             # Active implementation & QA checklist
|- scripts/
|  '- extract_assets.py                # One-time extractor from _source/ -> img/, snd/, fonts/, data/scene_data.json
|- data/
|  '- scene_data.json                  # Extracted Unity scene/prefab layout (bounds, grid, stadium, fans, TV, title, HUD)
|- img/                                # Extracted original PNG assets (Characters, UI, FX, TV, TitleScreen, Release)
|- snd/                                # Extracted original MP3/WAV audio assets (BGM, SFX, announcer voices)
|- fonts/                              # Original TTF fonts (CreakyFrank.ttf, gadugi.ttf)
'- src/
   |- Main.js                          # Entry point, game loop (60Hz fixed timestep), panel manager, debug handle
   |- Constants.js                     # PauseFlags, PanelIds, AudioClipIds, GameLevel, RepeatReason, Team, Difficulty
   |- Util.js                          # Util, CurveAnimUtil, SPUtil, UzuMath (exact ported math/bezier/friction helpers)
   |- SaveManager.js                   # localStorage persistence (progress, best quarter, goals, wins, mute)
   |- engine/
   |  |- Renderer3D.js                 # WebGL1 3D perspective sprite renderer + RenderTexture for TV monitor + ScreenPointToRay
   |  |- HudRenderer.js                # 2D Canvas overlay for GamePanel HUD, TVPanel subtitles, Title overlays, debug
   |  |- AssetLoader.js                # Image texture & JSON loader with zero-404 tracking
   |  '- Tween.js                      # Lightweight LeanTween replacement (move, moveZ, linear, easeOutQuad)
   |- core/
   |  |- AudioController.js            # Web Audio API BGM/SFX/voice manager + timeout lowpass filter + gesture unlock
   |  |- PauseHelper.js                # Bitflag pause helper (Ai, TimeOut, TalkingHeadStop)
   |  |- SpriteResourceDB.js           # Footballer, ball, catch, collision sprite animation frame lists
   |  |- SpriteAnimator.js             # Frame-rate-faithful sprite animation player
   |  |- SPParticleSystem.js           # Particle manager & RotateFadeOutSPParticle (blood, trail, catch, collision, confetti, ref notice)
   |  |- BobDirection.js               # Sine bobbing animation helper (referees, skeleton announcers, HUD talking jaws)
   |  '- CameraFade.js                 # Smooth exponential camera fade overlay
   |- ai/
   |  |- FSM.js                        # FiniteStateMachine & FSMState
   |  |- Steering.js                   # Seek, Arrive, Interpose, Pursuit steering behaviors
   |  |- BotBase.js                    # Single bot AI owner & messages
   |  |- BotStates.js                  # TendGoal, Intercept, PutBallBackInPlay, GoHome, Idle, Roam, Wait, Pressure, ChaseBall, Dribble, ReceivePass
   |  |- TeamBase.js                   # Team AI owner & field region classifier
   |  '- TeamStates.js                 # TeamState_Wait, TeamState_Defend, TeamState_Attack
   |- game/
   |  |- FieldController.js            # 6x3 grid regions (0..17), goal lines, field bounds
   |  |- FollowCamera.js               # 3D perspective game camera with smooth zoom & bounds clamping
   |  |- MNMTouchControlManager.js     # Unified mouse/touch/keyboard input state & ground-plane raycast
   |  |- PathRenderer.js               # Animated dotted path + cross head for tactical commands & 3D throw arc
   |  |- GenericFootballer.js          # Footballer movement, aiming/throwing, bumping/stunning/fumbling, timeout commands
   |  |- LooseBall.js                  # Ball 3D bouncing physics, bounds rebound, pickup, trail particles
   |  |- Referee.js                    # Top & bottom sidelines referees fetching out-of-bounds balls
   |  |- AnimatedGoalPost.js           # Monster goalposts (wiggling tongue, eating animation, confetti emitter)
   |  |- StadiumEnvironment.js         # Field grass, end zones, stands, 109 jumping fans, 5 cheerleaders, benches & tables
   |  |- InGameCommentaryManager.js    # Interactive Q1 tutorial + dynamic play-by-play commentary triggers
   |  '- LevelController.js            # Match lifecycle (Opening, GamePlay, Timeout, GoalZoomOut), spawning, scoring, timer
   '- panels/
      |- ChatManager.js                # ScrollText typewriter + fading dialogue banner queue
      |- UIPanelTitle.js               # Spotco/PPF splash -> MNM logo rising from dirt -> live stadium loop -> fade to TV
      |- UIPanelTV.js                  # Monster Network studio with live stadium TV screen, talking skeletons, zoom-in transition
      '- UiPanelGame.js                # Match HUD bar, score/quarter/timer, pause button, popups, talking-head commentary
```

---

## Original C# -> JS Mapping Summary

Every runtime C# script in `_source/Assets/Scripts/` maps directly to its corresponding ES module above. Intentionally omitted Unity-only / unused scripts:
- `Plugins/LeanTween.cs`, `LeanAudio.cs`, `LeanTest.cs`, `LeanTween/Editor/*`: replaced by `src/engine/Tween.js`.
- `Core/Editor/AudioLoaderEditor.cs`, `Core/AudioLoader.cs`, `Core/UzuMain.cs`, `Core/Dbg.cs`, `Core/FixedList.cs`, `Core/UzuSphere.cs`, `Core/UzuUtil.cs`: Unity infrastructure replaced by native JS.
- `DebugController.cs`, `Ai/FSMDebugger.cs`, `UiPanelMain.cs`, `FanController.cs`, `CameraShake.cs` (unused stub in `Main.unity`): replaced by `window.__GAME_DEBUG__` debug inspection handle.

---

## Testing & Verification

- Local server: `./run.sh` (runs `python3 -m http.server 8102` on port `8102`).
- Debug hook: `window.__GAME_DEBUG__` exposes live panel, level, mode, scores, time remaining, footballer/ball positions, and helper methods (`skipToTV()`, `startLevel(levelNum, immediate)`, `enterTimeout()`, `triggerScore(team)`, `getStats()`) for deterministic Playwright QA.
- Headless Chromium QA:
  `NODE_PATH=/home/spotco/.local/share/mise/installs/npm-playwright/latest/node_modules node <qa_script.js>`
  Launch Chromium with `executablePath: '/usr/bin/chromium'`, `headless: true`, `args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']`. Always close browser and server in `finally`.
