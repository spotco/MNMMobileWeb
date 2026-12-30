import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  Difficulty,
  FIXED_DT,
  GameLevel,
  PanelIds,
  PauseFlags,
  RepeatReason,
  Team,
} from './Constants.js';
import { Util } from './Util.js';
import { SaveManager } from './SaveManager.js';
import { AssetLoader } from './engine/AssetLoader.js';
import { Renderer3D } from './engine/Renderer3D.js';
import { HudRenderer } from './engine/HudRenderer.js';
import { TweenManager } from './engine/Tween.js';
import { AudioController } from './core/AudioController.js';
import { PauseHelper } from './core/PauseHelper.js';
import { SpriteResourceDB } from './core/SpriteResourceDB.js';
import { FieldController } from './game/FieldController.js';
import { FollowCamera } from './game/FollowCamera.js';
import { StadiumEnvironment } from './game/StadiumEnvironment.js';
import {
  LevelController,
  LevelControllerMode,
  StartMode,
} from './game/LevelController.js';
import { UIPanelTitle } from './panels/UIPanelTitle.js';
import { UIPanelTV } from './panels/UIPanelTV.js';
import { UiPanelGame } from './panels/UiPanelGame.js';

const EXTRA_PRELOAD_IMAGES = [
  'img/Data/blob_shadow.png',
  'img/Data/Release/_0008_Enemy-Goal-Top.png',
  'img/Data/Release/_0008_Enemy-Goal-Top_2.png',
  'img/Data/Release/_0009_Enemy-Goal-Bottom.png',
  'img/Data/Release/_0010_Player-Goal-Top.png',
  'img/Data/Release/_0010_Player-Goal-Top_2.png',
  'img/Data/Release/_0011_Player-Goal-bottom.png',
  'img/Sprites/_Character/Refarm.png',
  'img/Sprites/_Character/Refbody.png',
  'img/Sprites/_Character/ball.png',
  'img/Sprites/_FX/Ball trail.png',
  'img/Sprites/_FX/blood_img.png',
  'img/Sprites/_FX/Confetti/Confetti1.png',
  'img/Sprites/_FX/Ref notice.png',
  'img/Sprites/_UI/GAME-ON!.png',
  'img/Sprites/_UI/GOAL!.png',
  'img/Sprites/_UI/TIME-UP.png',
  'img/Sprites/_UI/MNM_logo.png',
  'img/Sprites/_UI/aim_reticle.png',
  'img/Sprites/_UI/blank.png',
  'img/Sprites/_UI/hud_bar.png',
  'img/Sprites/_UI/logo_away.png',
  'img/Sprites/_UI/logo_home.png',
  'img/Sprites/_UI/mouse_target.png',
  'img/Sprites/_UI/move_arrow_cross.png',
  'img/Sprites/_UI/move_arrow_dot.png',
  'img/Sprites/_UI/pause_icon.png',
  'img/Sprites/_UI/play_icon.png',
  'img/Sprites/_tv/dialogue_back.png',
  'img/Sprites/_tv/ske_head_left.png',
  'img/Sprites/_tv/ske_head_left_jaw.png',
  'img/Sprites/_tv/ske_head_right.png',
  'img/Sprites/_tv/ske_head_right_jaw.png',
];

export class MainApp {
  constructor() {
    this.stage = document.getElementById('stage');
    this.glCanvas = document.getElementById('gl-canvas');
    this.hudCanvas = document.getElementById('hud-canvas');
    this.btnMute = document.getElementById('btn-mute');
    this.btnHelp = document.getElementById('btn-help');
    this.btnAiMode = document.getElementById('btn-ai-mode');
    this.btnRestart = document.getElementById('btn-restart');
    this.btnTvSkip = document.getElementById('btn-tv-skip');
    this.mobileStatusBar = document.getElementById('mobile-status-bar');
    this.mobileStatusText = document.getElementById('mobile-status-text');
    this.btnMobilePass = document.getElementById('btn-mobile-pass');
    this.btnMobileTimeout = document.getElementById('btn-mobile-timeout');
    this.helpModal = document.getElementById('help-modal');
    this.btnHelpClose = document.getElementById('btn-help-close');
    this.btnHelpPlay = document.getElementById('btn-help-play');
    this.btnHelpAiToggle = document.getElementById('btn-help-ai-toggle');

    this.isTouchInput = Boolean(
      (typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(pointer: coarse)').matches) ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
    );
    this._helpModalOpen = false;
    this._improvedAI = true;
    this._uiMutedState = null;
    this._uiImprovedAIState = null;
    this._uiRestartVisible = null;
    this._uiTvSkipVisible = null;
    this._uiStatusText = '';
    this._uiStatusTone = '';
    this._uiPassStateKey = '';
    this._uiTimeoutStateKey = '';
    this._syncTouchClass();

    this.assetLoader = new AssetLoader();
    this.renderer = new Renderer3D(this.glCanvas, this.assetLoader);
    this.hud = new HudRenderer(this.hudCanvas, this.assetLoader);
    this.audioController = new AudioController();
    this.saveManager = new SaveManager();
    this.pauseHelper = new PauseHelper();
    this.tweenManager = new TweenManager();

    this.sceneData = null;
    this.fieldController = null;
    this.gameCamera = null;
    this.stadium = null;
    this.levelController = null;

    this.panelTitle = null;
    this.panelTV = null;
    this.panelGame = null;
    this.panels = {};
    this.currentPanelId = null;
    this.currentPanel = null;

    this._current_level = GameLevel.Level1;
    this._current_repeat_reason = RepeatReason.None;

    this.inputState = {
      keysDown: new Set(),
      justPressedKeys: new Set(),
      pointerPos: { x: CANVAS_WIDTH * 0.5, y: CANVAS_HEIGHT * 0.5 },
      isPointerDown: false,
      isRightOrShift: false,
    };

    this._activeTouchId = null;
    this._ignoreMouseUntil = 0;

    this._running = false;
    this._lastFrameTime = 0;
    this._accumulator = 0;
    this._rafId = 0;
  }

  // PauseHelper delegation (both camelCase and Unity C# PascalCase)
  isPaused(flag) {
    return this.pauseHelper.isPaused(flag);
  }
  IsPaused(flag) {
    return this.pauseHelper.isPaused(flag);
  }
  pause(flag) {
    this.pauseHelper.pause(flag);
  }
  Pause(flag) {
    this.pauseHelper.pause(flag);
  }
  unpause(flag) {
    this.pauseHelper.unpause(flag);
  }
  Unpause(flag) {
    this.pauseHelper.unpause(flag);
  }

  _syncTouchClass() {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('is-touch', Boolean(this.isTouchInput));
    }
  }

  openHelpModal() {
    if (this._helpModalOpen) return;
    this._helpModalOpen = true;
    if (this.helpModal) {
      this.helpModal.hidden = false;
    }
    if (this.btnHelp) {
      this.btnHelp.classList.add('is-active');
      this.btnHelp.setAttribute('aria-pressed', 'true');
    }
    if (this.inputState.isPointerDown) {
      this.inputState.isPointerDown = false;
      this.inputState.isRightOrShift = false;
      this._activeTouchId = null;
      if (this.currentPanel && this.currentPanel.onTouchEnd) {
        this.currentPanel.onTouchEnd();
      }
    }
    this.audioController.setPausedLowpass(true);
  }

  closeHelpModal() {
    if (!this._helpModalOpen) return;
    this._helpModalOpen = false;
    if (this.helpModal) {
      this.helpModal.hidden = true;
    }
    if (this.btnHelp) {
      this.btnHelp.classList.remove('is-active');
      this.btnHelp.setAttribute('aria-pressed', 'false');
    }
    const keepLowpass = Boolean(
      this.currentPanelId === PanelIds.Game &&
        this.levelController &&
        this.levelController.m_currentMode === LevelControllerMode.Timeout
    );
    this.audioController.setPausedLowpass(keepLowpass);
  }

  toggleHelpModal() {
    if (this._helpModalOpen) {
      this.closeHelpModal();
    } else {
      this.openHelpModal();
    }
  }

  changeCurrentPanel(panelId) {
    const nextPanel = this.panels[panelId];
    if (!nextPanel) return;

    if (this.currentPanel && this.currentPanel !== nextPanel) {
      this.currentPanel.onExit();
    }

    this.currentPanelId = panelId;
    this.currentPanel = nextPanel;
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.panel = panelId || '';
    }
    this.currentPanel.onEnter();
    this._syncUiControls();
  }

  ChangeCurrentPanel(panelId) {
    this.changeCurrentPanel(panelId);
  }

  toggleMute() {
    const nextMuted = this.audioController.toggleMuted();
    this.saveManager.setMuted(nextMuted);
    this._syncUiControls();
    return nextMuted;
  }

  isImprovedAI() {
    return Boolean(this._improvedAI);
  }

  setImprovedAI(bool) {
    const val = Boolean(bool);
    if (this._improvedAI === val) {
      this._syncUiControls();
      return val;
    }
    this._improvedAI = val;
    this.saveManager.setImprovedAI(val);
    this.levelController?.onAIModeChanged(val);
    this._syncUiControls();
    return val;
  }

  toggleImprovedAI() {
    return this.setImprovedAI(!this._improvedAI);
  }

  restartCurrentMatch() {
    if (
      this.currentPanel === this.uiPanelGame &&
      this.levelController &&
      this.levelController.m_currentMode !== LevelControllerMode.GoalZoomOut
    ) {
      this.levelController.StartLevel(StartMode.Sequence);
      this._syncUiControls();
      return true;
    }
    return false;
  }

  _syncUiControls() {
    this._syncTouchClass();

    if (this.btnMute) {
      const muted = this.audioController.isMuted();
      if (this._uiMutedState !== muted) {
        this._uiMutedState = muted;
        this.btnMute.classList.toggle('is-muted', muted);
        this.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
      }
    }

    const improved = this.isImprovedAI();
    if (this._uiImprovedAIState !== improved) {
      this._uiImprovedAIState = improved;
      if (this.btnAiMode) {
        this.btnAiMode.classList.toggle('is-improved', improved);
        this.btnAiMode.setAttribute('aria-pressed', improved ? 'true' : 'false');
        const lbl = this.btnAiMode.querySelector('.ai-label');
        if (lbl) {
          lbl.textContent = improved ? 'AI: IMPROVED' : 'AI: CLASSIC';
        }
        this.btnAiMode.title = improved
          ? 'Improved AI Active — Click or press I for Classic AI'
          : 'Classic AI Active — Click or press I for Improved AI';
      }
      if (this.btnHelpAiToggle) {
        this.btnHelpAiToggle.classList.toggle('is-improved', improved);
        this.btnHelpAiToggle.setAttribute('aria-pressed', improved ? 'true' : 'false');
        this.btnHelpAiToggle.textContent = improved ? 'IMPROVED AI' : 'CLASSIC AI';
      }
    }

    const lc = this.levelController;
    const inGame = Boolean(this.currentPanel === this.uiPanelGame && lc);
    const mode = inGame ? lc.m_currentMode : '';

    if (typeof document !== 'undefined' && document.body && document.body.dataset.mode !== mode) {
      document.body.dataset.mode = mode;
    }

    if (this.btnRestart) {
      const showRestart = Boolean(inGame && mode !== LevelControllerMode.GoalZoomOut);
      if (this._uiRestartVisible !== showRestart) {
        this._uiRestartVisible = showRestart;
        this.btnRestart.hidden = !showRestart;
      }
    }

    if (this.btnTvSkip) {
      const showTvSkip = Boolean(
        this.isTouchInput &&
          this.currentPanelId === PanelIds.Tv &&
          this.panelTV &&
          this.panelTV._current_mode === 'Idle'
      );
      if (this._uiTvSkipVisible !== showTvSkip) {
        this._uiTvSkipVisible = showTvSkip;
        this.btnTvSkip.hidden = !showTvSkip;
      }
    }

    if (inGame && this.isTouchInput) {
      const hasPlayerBall = lc.hasPlayerBall();
      const hasEnemyBall = lc.m_enemyTeamFootballersWithBall.length > 0;
      const isThrowArmed = lc.isThrowAimArmed();
      const isCharging = lc.isPlayerChargingThrow();
      const isGamePlay = mode === LevelControllerMode.GamePlay;
      const isTimeout = mode === LevelControllerMode.Timeout;

      let statusText = '';
      let statusTone = 'tone-blue';
      if (mode === LevelControllerMode.Opening) {
        statusText = 'KICKOFF! You are BLUE • Attack RIGHT monster goal →';
        statusTone = 'tone-blue';
      } else if (isTimeout) {
        statusText = 'TIMEOUT • Drag BLUE players to draw routes • Tap RESUME';
        statusTone = 'tone-timeout';
      } else if (mode === LevelControllerMode.GoalZoomOut) {
        statusText =
          this._current_repeat_reason === RepeatReason.Timeout
            ? 'TIME UP! Watch the replay...'
            : 'GOAL! Watch the replay...';
        statusTone = 'tone-aim';
      } else if (hasPlayerBall) {
        if (isCharging || isThrowArmed) {
          statusText = 'AIMING THROW • Drag toward target & release!';
          statusTone = 'tone-aim';
        } else {
          statusText = 'BLUE HAS BALL • Tap field to run • Tap PASS to throw';
          statusTone = 'tone-blue';
        }
      } else if (hasEnemyBall) {
        statusText = 'RED HAS BALL • Tap TIMEOUT or a BLUE player to draw plays';
        statusTone = 'tone-red';
      } else {
        statusText = 'NO BALL • Tap TIMEOUT or a BLUE player to draw plays';
        statusTone = 'tone-blue';
      }

      if (this.mobileStatusText && this._uiStatusText !== statusText) {
        this._uiStatusText = statusText;
        this.mobileStatusText.textContent = statusText;
      }
      if (this.mobileStatusBar && this._uiStatusTone !== statusTone) {
        if (this._uiStatusTone) this.mobileStatusBar.classList.remove(this._uiStatusTone);
        this.mobileStatusBar.classList.add(statusTone);
        this._uiStatusTone = statusTone;
      }

      if (this.btnMobilePass) {
        const canPass = isGamePlay && hasPlayerBall;
        const armed = canPass && (isThrowArmed || isCharging);
        const passKey = `${canPass ? 1 : 0}:${armed ? 1 : 0}`;
        if (this._uiPassStateKey !== passKey) {
          this._uiPassStateKey = passKey;
          this.btnMobilePass.disabled = !canPass;
          this.btnMobilePass.classList.toggle('is-armed', armed);
          this.btnMobilePass.setAttribute('aria-pressed', armed ? 'true' : 'false');
          this.btnMobilePass.textContent = armed ? 'CANCEL AIM' : 'PASS / SHOOT';
        }
      }

      if (this.btnMobileTimeout) {
        const canToggleTimeout = isGamePlay || isTimeout;
        const timeoutKey = `${canToggleTimeout ? 1 : 0}:${isTimeout ? 1 : 0}`;
        if (this._uiTimeoutStateKey !== timeoutKey) {
          this._uiTimeoutStateKey = timeoutKey;
          this.btnMobileTimeout.disabled = !canToggleTimeout;
          this.btnMobileTimeout.classList.toggle('is-timeout', isTimeout);
          this.btnMobileTimeout.setAttribute('aria-pressed', isTimeout ? 'true' : 'false');
          this.btnMobileTimeout.textContent = isTimeout ? 'RESUME PLAY' : 'TIMEOUT / PLAYS';
        }
      }
    }
  }

  _renderLoadingScreen(done, total) {
    const hud = this.hud;
    hud.clear();
    hud.drawRect(0, 0, hud.width, hud.height, '#0b0a19', 1);

    hud.drawOutlinedText('MONDAY NIGHT MONSTERS', hud.width * 0.5, 224, {
      font: 'CreakyFrank',
      size: 46,
      color: '#e4f583',
      shadowColor: '#000000',
      shadowOffsetX: 3,
      shadowOffsetY: 3,
      align: 'center',
      baseline: 'middle',
    });

    const barW = 420;
    const barH = 18;
    const barX = (hud.width - barW) * 0.5;
    const barY = 286;
    const pct = total > 0 ? Math.min(1, done / total) : 0;

    hud.drawRoundRect(barX, barY, barW, barH, 9, '#1f2338', 1);
    if (pct > 0) {
      hud.drawRoundRect(
        barX + 2,
        barY + 2,
        Math.max(8, (barW - 4) * pct),
        barH - 4,
        7,
        '#6af5ff',
        1
      );
    }

    const label =
      total > 0
        ? `LOADING... ${Math.round(pct * 100)}% (${done}/${total})`
        : 'LOADING SCENE DATA...';
    hud.drawOutlinedText(label, hud.width * 0.5, 326, {
      font: 'Gadugi',
      size: 16,
      weight: 'bold',
      color: '#b8c4dc',
      shadowColor: '#000000',
      shadowOffsetX: 1,
      shadowOffsetY: 1,
      align: 'center',
      baseline: 'middle',
    });
  }

  async boot() {
    this._renderLoadingScreen(0, 0);

    // Pre-await fonts with a short 600ms ceiling so CreakyFrank renders cleanly without blocking
    const fontsReadyPromise =
      typeof document !== 'undefined' && document.fonts && document.fonts.ready
        ? Promise.race([
            document.fonts.ready.catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 600)),
          ])
        : Promise.resolve();

    // Load scene data JSON
    this.sceneData = await this.assetLoader.loadSceneData('data/scene_data.json');

    // Collect all image paths from sceneData, SpriteResourceDB, and UI/FX list
    const imageSet = this.assetLoader.collectSceneImagePaths(this.sceneData, new Set());
    for (const p of SpriteResourceDB.getAllSpritePaths()) {
      imageSet.add(p);
    }
    for (const p of EXTRA_PRELOAD_IMAGES) {
      imageSet.add(p);
    }

    // Load images FIRST with smooth per-image progress bar updates
    await this.assetLoader.loadAll(imageSet, (done, total) => {
      this._renderLoadingScreen(done, total);
    });

    await fontsReadyPromise;

    const failedImages = this.assetLoader.getFailedPaths();
    if (failedImages.length > 0) {
      console.warn(
        `[AssetLoader] ${failedImages.length} image(s) failed to load after retries:`,
        failedImages
      );
    }

    // Restore persisted mute and AI mode preferences
    this.audioController.setMuted(this.saveManager.isMuted());
    this._improvedAI = this.saveManager.isImprovedAI();

    // Stream audio clips in the background AFTER images finish (never block Title!)
    this.audioController.loadClips(this.sceneData.audioClips || {}, 3).catch(() => {});

    // Instantiate core game controllers & stadium
    this.fieldController = new FieldController(this);
    this.gameCamera = new FollowCamera(this);
    this.stadium = new StadiumEnvironment(this);
    this.levelController = new LevelController(this);

    // Instantiate UI panels
    this.panelTitle = new UIPanelTitle(this);
    this.panelTV = new UIPanelTV(this);
    this.panelGame = new UiPanelGame(this);
    this.uiPanelGame = this.panelGame;
    this.panels = {
      [PanelIds.Title]: this.panelTitle,
      [PanelIds.Tv]: this.panelTV,
      [PanelIds.Game]: this.panelGame,
    };

    // Start campaign at Title -> Level1
    this._current_level = GameLevel.Level1;
    this._current_repeat_reason = RepeatReason.None;
    this.levelController.CurrentDifficulty = Difficulty.Easy;
    this.changeCurrentPanel(PanelIds.Title);

    this._bindInputs();
    this._bindUiControlButtons();
    this._syncUiControls();
    this._installDebugHandle();
    this._startLoop();
  }

  _clientToStage(clientX, clientY) {
    const rect = this.stage.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { x: CANVAS_WIDTH * 0.5, y: CANVAS_HEIGHT * 0.5 };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  }

  _bindInputs() {
    const stage = this.stage;

    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Mouse events
    stage.addEventListener('mousedown', (e) => {
      if (this._helpModalOpen) return;
      if (performance.now() < this._ignoreMouseUntil) return;
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      this.isTouchInput = false;
      this._syncTouchClass();
      this.audioController.unlock();

      const pos = this._clientToStage(e.clientX, e.clientY);
      const isRightOrShift = e.button === 2 || Boolean(e.shiftKey);
      this.inputState.pointerPos = pos;
      this.inputState.isPointerDown = true;
      this.inputState.isRightOrShift = isRightOrShift;

      if (this.currentPanel && this.currentPanel.onTouchBegin) {
        this.currentPanel.onTouchBegin(pos, isRightOrShift);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (performance.now() < this._ignoreMouseUntil) return;
      const pos = this._clientToStage(e.clientX, e.clientY);
      this.inputState.pointerPos = pos;
      if (this.inputState.isPointerDown && this.currentPanel && this.currentPanel.onTouchHold) {
        this.currentPanel.onTouchHold(pos);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (performance.now() < this._ignoreMouseUntil) return;
      if (!this.inputState.isPointerDown) return;
      const pos = this._clientToStage(e.clientX, e.clientY);
      this.inputState.pointerPos = pos;
      this.inputState.isPointerDown = false;
      this.inputState.isRightOrShift = false;
      if (this.currentPanel && this.currentPanel.onTouchEnd) {
        this.currentPanel.onTouchEnd();
      }
    });

    // Touch events (single active touch)
    stage.addEventListener(
      'touchstart',
      (e) => {
        if (this._helpModalOpen) return;
        e.preventDefault();
        this.isTouchInput = true;
        this._syncTouchClass();
        this._ignoreMouseUntil = performance.now() + 500;
        this.audioController.unlock();

        if (this._activeTouchId !== null || e.changedTouches.length === 0) return;
        const t = e.changedTouches[0];
        this._activeTouchId = t.identifier;
        const pos = this._clientToStage(t.clientX, t.clientY);
        this.inputState.pointerPos = pos;
        this.inputState.isPointerDown = true;
        this.inputState.isRightOrShift = false;

        if (this.currentPanel && this.currentPanel.onTouchBegin) {
          this.currentPanel.onTouchBegin(pos, false);
        }
      },
      { passive: false }
    );

    stage.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
        this._ignoreMouseUntil = performance.now() + 500;
        if (this._activeTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._activeTouchId) {
            const pos = this._clientToStage(t.clientX, t.clientY);
            this.inputState.pointerPos = pos;
            if (this.currentPanel && this.currentPanel.onTouchHold) {
              this.currentPanel.onTouchHold(pos);
            }
            break;
          }
        }
      },
      { passive: false }
    );

    const endTouch = (e) => {
      e.preventDefault();
      this._ignoreMouseUntil = performance.now() + 500;
      this.audioController.unlock();
      if (this._activeTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this._activeTouchId) {
          this._activeTouchId = null;
          this.inputState.isPointerDown = false;
          this.inputState.isRightOrShift = false;
          if (this.currentPanel && this.currentPanel.onTouchEnd) {
            this.currentPanel.onTouchEnd();
          }
          break;
        }
      }
    };
    stage.addEventListener('touchend', endTouch, { passive: false });
    stage.addEventListener('touchcancel', endTouch, { passive: false });

    // Keyboard events
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      const keyLower = (e.key || '').toLowerCase();

      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      this.audioController.unlock();

      if (!e.repeat) {
        if (code) this.inputState.justPressedKeys.add(code);
        if (keyLower) this.inputState.justPressedKeys.add(keyLower);
      }
      if (code) this.inputState.keysDown.add(code);
      if (keyLower) this.inputState.keysDown.add(keyLower);

      if (e.repeat) return;

      // Global AI mode toggle (works across Title, TV, Game, and Help modal)
      if (keyLower === 'i') {
        this.toggleImprovedAI();
        return;
      }

      // Help modal shortcuts
      if (this._helpModalOpen) {
        if (code === 'Escape' || keyLower === '?' || keyLower === 'h') {
          this.closeHelpModal();
        }
        return;
      }

      if (keyLower === '?') {
        this.openHelpModal();
        return;
      }

      // Global mute toggle
      if (keyLower === 'm') {
        this.toggleMute();
        return;
      }

      if (this.currentPanelId === PanelIds.Game) {
        if (code === 'Space' || keyLower === 'p' || code === 'Escape') {
          this.levelController.notify_pause_button_toggled();
          return;
        }
        if (keyLower === 'r') {
          this.restartCurrentMatch();
          return;
        }
      } else if (this.currentPanel && this.currentPanel.onKeyDown) {
        if (code === 'Space' || code === 'Enter') {
          this.currentPanel.onKeyDown(code);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      const keyLower = (e.key || '').toLowerCase();
      if (code) this.inputState.keysDown.delete(code);
      if (keyLower) this.inputState.keysDown.delete(keyLower);
    });

    window.addEventListener('blur', () => {
      this.inputState.keysDown.clear();
      this.inputState.justPressedKeys.clear();
      if (this.inputState.isPointerDown) {
        this.inputState.isPointerDown = false;
        this.inputState.isRightOrShift = false;
        this._activeTouchId = null;
        if (this.currentPanel && this.currentPanel.onTouchEnd) {
          this.currentPanel.onTouchEnd();
        }
      }
    });
  }

  _bindUiControlButtons() {
    const wireButton = (btn, onAction) => {
      if (!btn) return;
      const stopAndUnlock = (e) => {
        e.stopPropagation();
        if (e.type === 'touchstart') {
          this.isTouchInput = true;
          this._ignoreMouseUntil = performance.now() + 500;
        }
        this.audioController.unlock();
      };
      btn.addEventListener('touchstart', stopAndUnlock, { passive: true });
      btn.addEventListener('touchend', (e) => {
        e.stopPropagation();
        this._ignoreMouseUntil = performance.now() + 500;
        this.audioController.unlock();
      }, { passive: true });
      btn.addEventListener('pointerdown', stopAndUnlock);
      btn.addEventListener('mousedown', stopAndUnlock);
      btn.addEventListener('mouseup', (e) => {
        if (!this.inputState.isPointerDown) {
          e.stopPropagation();
        }
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audioController.unlock();
        onAction();
        if (e.detail > 0) {
          btn.blur();
        }
      });
    };

    wireButton(this.btnMute, () => {
      this.toggleMute();
    });

    wireButton(this.btnHelp, () => {
      this.toggleHelpModal();
    });

    wireButton(this.btnAiMode, () => {
      this.toggleImprovedAI();
    });

    wireButton(this.btnHelpAiToggle, () => {
      this.toggleImprovedAI();
    });

    wireButton(this.btnHelpClose, () => {
      this.closeHelpModal();
    });

    wireButton(this.btnHelpPlay, () => {
      this.closeHelpModal();
    });

    if (this.helpModal) {
      this.helpModal.addEventListener('click', (e) => {
        if (e.target === this.helpModal) {
          this.closeHelpModal();
        }
      });
    }

    wireButton(this.btnRestart, () => {
      this.restartCurrentMatch();
    });

    wireButton(this.btnTvSkip, () => {
      if (this.currentPanelId === PanelIds.Tv && this.panelTV) {
        this.panelTV.skipTV();
      }
    });

    wireButton(this.btnMobilePass, () => {
      if (this.currentPanelId === PanelIds.Game && this.levelController) {
        this.levelController.toggleThrowAimArmed();
        this._syncUiControls();
      }
    });

    wireButton(this.btnMobileTimeout, () => {
      if (this.currentPanelId === PanelIds.Game && this.levelController) {
        this.levelController.notify_pause_button_toggled();
        this._syncUiControls();
      }
    });
  }

  _startLoop() {
    if (this._running) return;
    this._running = true;
    this._lastFrameTime = performance.now();
    this._accumulator = 0;

    const tick = (now) => {
      if (!this._running) return;
      const frameDt = Math.min(0.1, Math.max(0, (now - this._lastFrameTime) / 1000));
      this._lastFrameTime = now;
      this._accumulator += frameDt;

      let steps = 0;
      while (this._accumulator >= FIXED_DT && steps < 6) {
        this._fixedUpdate();
        this._accumulator -= FIXED_DT;
        steps += 1;
      }

      this._render();
      this._rafId = window.requestAnimationFrame(tick);
    };

    this._rafId = window.requestAnimationFrame(tick);
  }

  _fixedUpdate() {
    if (this._helpModalOpen) {
      this._syncUiControls();
      this.inputState.justPressedKeys.clear();
      return;
    }
    Util.dt_scale = 1.0;
    this.tweenManager.update(FIXED_DT);
    if (this.currentPanel && this.currentPanel.fixedUpdate) {
      this.currentPanel.fixedUpdate();
    }
    this._syncUiControls();
    this.inputState.justPressedKeys.clear();
  }

  _render() {
    if (this.currentPanel && this.currentPanel.render3D) {
      this.currentPanel.render3D(this.renderer);
    }
    this.hud.clear();
    if (this.currentPanel && this.currentPanel.renderHud) {
      this.currentPanel.renderHud(this.hud);
    }
  }

  _installDebugHandle() {
    const app = this;

    const getBallWorldPos = () => {
      const lc = app.levelController;
      if (!lc) return null;
      if (lc.m_looseBalls && lc.m_looseBalls.length > 0) {
        const b = lc.m_looseBalls[0];
        const p = b.pos || b.position;
        if (p) return { x: p.x, y: p.y, z: p.z || 0 };
      }
      const carrier =
        (lc.m_playerTeamFootballersWithBall && lc.m_playerTeamFootballersWithBall[0]) ||
        (lc.m_enemyTeamFootballersWithBall && lc.m_enemyTeamFootballersWithBall[0]);
      if (carrier) {
        const p = carrier.pos || carrier.position;
        if (p) return { x: p.x, y: p.y, z: p.z || 0 };
      }
      return null;
    };

    window.__GAME_DEBUG__ = {
      getState() {
        const lc = app.levelController;
        const camPos = app.gameCamera?.GetCurrentPosition
          ? app.gameCamera.GetCurrentPosition()
          : null;
        return {
          panel: app.currentPanelId,
          titleState: app.panelTitle ? app.panelTitle._current_state : null,
          tvMode: app.panelTV ? app.panelTV._current_mode : null,
          level: app._current_level,
          repeatReason: app._current_repeat_reason,
          difficulty: lc ? lc.CurrentDifficulty : null,
          mode: lc ? lc.m_currentMode : null,
          playerScore: lc ? lc._player_team_score : 0,
          enemyScore: lc ? lc._enemy_team_score : 0,
          quarter: lc ? lc._quarter_display : null,
          timeFormatted: lc && lc.get_time_remaining_formatted
            ? lc.get_time_remaining_formatted()
            : '0:00:00',
          timeRemainingMs: lc
            ? lc._time_remaining_ms ?? lc.timeRemainingMs ?? 0
            : 0,
          pausedFlags: app.pauseHelper._flags,
          muted: app.audioController.isMuted(),
          improvedAI: app.isImprovedAI(),
          aiTelemetry: lc?.m_improvedAI?.getTelemetry() || null,
          playerCount: lc?.m_playerTeamFootballers?.length || 0,
          enemyCount: lc?.m_enemyTeamFootballers?.length || 0,
          looseBallCount: lc?.m_looseBalls?.length || 0,
          playerWithBall: lc?.m_playerTeamFootballersWithBall?.length || 0,
          enemyWithBall: lc?.m_enemyTeamFootballersWithBall?.length || 0,
          ballPos: getBallWorldPos(),
          cameraPos: camPos ? { x: camPos.x, y: camPos.y, z: camPos.z } : null,
          loadedImages: app.assetLoader.getLoadedCount(),
          failedImages: app.assetLoader.getFailedPaths(),
          audioLoadedCount: app.audioController.getLoadedCount(),
          isTouchInput: app.isTouchInput,
          throwAimArmed: lc ? lc.isThrowAimArmed() : false,
          helpModalOpen: app._helpModalOpen,
          saveStats: app.saveManager.getStats(),
        };
      },

      skipToTitleLoop() {
        if (app.currentPanelId !== PanelIds.Title) {
          app.changeCurrentPanel(PanelIds.Title);
        }
        app.panelTitle.skipToLoop();
      },

      skipToTV(level = GameLevel.Level1, repeatReason = RepeatReason.None) {
        app._current_level = GameLevel[level] || level || GameLevel.Level1;
        app._current_repeat_reason =
          RepeatReason[repeatReason] || repeatReason || RepeatReason.None;
        app.changeCurrentPanel(PanelIds.Tv);
      },

      startLevel(levelNum = 1, immediate = true) {
        const n = Number(levelNum) || 1;
        if (n <= 1) {
          app._current_level = GameLevel.Level1;
          app.levelController.CurrentDifficulty = Difficulty.Easy;
        } else if (n === 2) {
          app._current_level = GameLevel.Level2;
          app.levelController.CurrentDifficulty = Difficulty.Normal;
        } else {
          app._current_level = GameLevel.Level3;
          app.levelController.CurrentDifficulty = Difficulty.Hard;
        }
        app._current_repeat_reason = RepeatReason.None;
        app.changeCurrentPanel(PanelIds.Game);
        app.levelController.StartLevel(
          immediate ? StartMode.Immediate : StartMode.Sequence
        );
      },

      enterTimeout() {
        const lc = app.levelController;
        if (!lc || app.currentPanelId !== PanelIds.Game) return;
        if (lc.m_currentMode === LevelControllerMode.GamePlay) {
          lc.notify_pause_button_toggled();
        }
      },

      exitTimeout() {
        const lc = app.levelController;
        if (!lc || app.currentPanelId !== PanelIds.Game) return;
        if (lc.m_currentMode === LevelControllerMode.Timeout) {
          lc.notify_pause_button_toggled();
        }
      },

      givePlayerBall(idx = 0) {
        const lc = app.levelController;
        if (!lc || !lc.m_playerTeamFootballers || lc.m_playerTeamFootballers.length === 0) {
          return false;
        }
        const i = Math.max(0, Math.min(lc.m_playerTeamFootballers.length - 1, idx));
        const target = lc.m_playerTeamFootballers[i];

        // Clear any existing ball holders and loose balls
        const all = [
          ...(lc.m_playerTeamFootballers || []),
          ...(lc.m_enemyTeamFootballers || []),
        ];
        for (const f of all) {
          if (f.has_ball) f.has_ball = false;
          if (f.m_hasBall) f.m_hasBall = false;
          if (typeof f.SetHasBall === 'function') f.SetHasBall(false);
        }
        if (lc.m_playerTeamFootballersWithBall) lc.m_playerTeamFootballersWithBall.length = 0;
        if (lc.m_enemyTeamFootballersWithBall) lc.m_enemyTeamFootballersWithBall.length = 0;
        if (lc.m_looseBalls) lc.m_looseBalls.length = 0;

        if (typeof target.SetHasBall === 'function') {
          target.SetHasBall(true);
        } else {
          target.has_ball = true;
          target.m_hasBall = true;
        }
        if (lc.m_playerTeamFootballersWithBall) {
          lc.m_playerTeamFootballersWithBall.push(target);
        }
        if (lc._prev_ball_owner && lc._prev_ball_owner !== target.bot) {
          lc._prev_ball_owner.Msg_LostBall?.();
        }
        lc._prev_ball_owner = target.bot || null;
        return true;
      },

      giveEnemyBall(idx = 0) {
        const lc = app.levelController;
        if (!lc || !lc.m_enemyTeamFootballers || lc.m_enemyTeamFootballers.length === 0) {
          return false;
        }
        const i = Math.max(0, Math.min(lc.m_enemyTeamFootballers.length - 1, idx));
        const target = lc.m_enemyTeamFootballers[i];

        const all = [
          ...(lc.m_playerTeamFootballers || []),
          ...(lc.m_enemyTeamFootballers || []),
        ];
        for (const f of all) {
          if (f.has_ball) f.has_ball = false;
          if (f.m_hasBall) f.m_hasBall = false;
          if (typeof f.SetHasBall === 'function') f.SetHasBall(false);
        }
        if (lc.m_playerTeamFootballersWithBall) lc.m_playerTeamFootballersWithBall.length = 0;
        if (lc.m_enemyTeamFootballersWithBall) lc.m_enemyTeamFootballersWithBall.length = 0;
        if (lc.m_looseBalls) lc.m_looseBalls.length = 0;

        if (typeof target.SetHasBall === 'function') {
          target.SetHasBall(true);
        } else {
          target.has_ball = true;
          target.m_hasBall = true;
        }
        if (lc.m_enemyTeamFootballersWithBall) {
          lc.m_enemyTeamFootballersWithBall.push(target);
        }
        if (lc._prev_ball_owner && lc._prev_ball_owner !== target.bot) {
          lc._prev_ball_owner.Msg_LostBall?.();
        }
        if (target.bot && typeof target.bot.Msg_GotBall === 'function') {
          target.bot.Msg_GotBall();
        }
        lc._prev_ball_owner = target.bot || null;
        return true;
      },

      setImprovedAI(bool) {
        return app.setImprovedAI(bool);
      },

      issuePlayerCommand(idx, pos) {
        const lc = app.levelController;
        if (!lc || !lc.m_playerTeamFootballers || !pos) return false;
        const i = Math.max(0, Math.min(lc.m_playerTeamFootballers.length - 1, Number(idx) || 0));
        const target = lc.m_playerTeamFootballers[i];
        if (!target) return false;
        const clamped = lc.point_to_within_goallines_point
          ? lc.point_to_within_goallines_point(target.pos, pos)
          : pos;
        target.CommandMoveTo(clamped);
        return true;
      },

      triggerGoal(forTeam = 'player') {
        const lc = app.levelController;
        if (!lc || app.currentPanelId !== PanelIds.Game) return;
        lc.triggerScore(forTeam === 'player' ? Team.PlayerTeam : Team.EnemyTeam);
      },

      triggerTimeoutEnd() {
        const lc = app.levelController;
        if (!lc || app.currentPanelId !== PanelIds.Game) return;
        if (typeof lc.set_time_remaining_seconds === 'function') {
          lc.set_time_remaining_seconds(0);
        } else if ('_time_remaining_ms' in lc) {
          lc._time_remaining_ms = 0;
        } else if ('timeRemainingMs' in lc) {
          lc.timeRemainingMs = 0;
        }
      },

      getWorldToScreen(pos) {
        if (app.currentPanelId === PanelIds.Game && app.gameCamera) {
          app.gameCamera.applyToRenderer(app.renderer);
        }
        return app.renderer.worldToScreen(pos, CANVAS_WIDTH, CANVAS_HEIGHT);
      },
    };
  }
}

const mainApp = new MainApp();
window.__MNM_APP__ = mainApp;
mainApp.boot().catch((err) => {
  console.error('Failed to boot Monday Night Monsters:', err);
});

export default mainApp;
