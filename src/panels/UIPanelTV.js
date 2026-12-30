import {
  AudioClipIds,
  Difficulty,
  FIXED_DT,
  GameLevel,
  PanelIds,
  RepeatReason,
} from '../Constants.js';
import { Util, clamp, lerp, randInt } from '../Util.js';
import { BobDirection } from '../core/BobDirection.js';
import { CameraFade } from '../core/CameraFade.js';
import { StartMode } from '../game/LevelController.js';
import { ChatManager } from './ChatManager.js';

export const UIPanelTVMode = Object.freeze({
  Idle: 'Idle',
  ZoomExit: 'ZoomExit',
});

const DOUBLE_TAP_WINDOW_MS = 500;
const DOUBLE_TAP_GAP_MS = 450;
const SKIP_ZONE = Object.freeze({
  minX: 620,
  maxX: 1000,
  minY: 0,
  maxY: 130,
});

export class UIPanelTV {
  constructor(main) {
    this.main = main;
    this.tvSetting = main.sceneData.tvSetting || {};
    this.tvCamera = main.sceneData.cameras.tvCamera || {
      pos: [8139, 94, -661],
      eulerDeg: [0, 0, 0],
      fov: 80,
      near: 0.3,
      far: 2000,
    };
    this.fieldRenderCamera = main.sceneData.cameras.fieldRenderCamera || {
      pos: [0, -724, -619],
      eulerDeg: [-25, 0, 0],
      fov: 80,
      near: 0.3,
      far: 2000,
    };

    this._chats = new ChatManager();
    this._camera_fade = new CameraFade(0, [0, 0, 0]);

    this._zoomStart = this.tvSetting.ZoomInStart || [8139, 18, -661];
    this._zoomTarget = this.tvSetting.ZoomInTarget || [8139, 94, -360];
    this._camPos = [...this._zoomStart];

    this._current_mode = UIPanelTVMode.Idle;
    this._anim_t = 0;

    this._lastTapEndTime = 0;
    this._tapStartPos = null;
    this._lastTouchPos = null;
    this._beganOnSkipButton = false;
    this._secondTapStartedInWindow = false;
    this._double_tap_activated = false;
    this._time_until_next_talk_sound = 0;

    this._skeleLeft = this._buildSkeletonBobs(this.tvSetting.SkeleLeft);
    this._skeleRight = this._buildSkeletonBobs(this.tvSetting.SkeleRight);

    this._skele_talk_left = this._skeleLeft.jaw?.bob || null;
    this._skele_talk_right = this._skeleRight.jaw?.bob || null;
    if (this._skele_talk_left) this._skele_talk_left.set_enabled(false);
    if (this._skele_talk_right) this._skele_talk_right.set_enabled(false);
  }

  _buildSkeletonBobs(skeleDef) {
    const out = {};
    if (!skeleDef) return out;
    for (const partName of ['body', 'arm', 'head', 'jaw']) {
      const part = skeleDef[partName];
      if (!part) continue;
      const bp = part.bobParams || {};
      const bob = new BobDirection({
        ...bp,
        startPos: part.pos,
        enabled: partName !== 'jaw',
      });
      out[partName] = { def: part, bob };
    }
    return out;
  }

  onEnter() {
    this.main.audioController.PlayEffect('crowd');
    this.main.audioController.PlayBgm(AudioClipIds.BGM_MENU_LOOP, true);

    this._current_mode = UIPanelTVMode.Idle;
    this._anim_t = 0;
    this._double_tap_activated = false;
    this._lastTapEndTime = 0;
    this._tapStartPos = null;
    this._lastTouchPos = null;
    this._beganOnSkipButton = false;
    this._secondTapStartedInWindow = false;
    this._time_until_next_talk_sound = 0;

    this._camPos = [this._zoomStart[0], this._zoomStart[1], this._zoomStart[2]];
    this._camera_fade.set_alpha(0);
    this._camera_fade.set_target_alpha(0);

    if (this._skele_talk_left) this._skele_talk_left.set_enabled(false);
    if (this._skele_talk_right) this._skele_talk_right.set_enabled(false);

    this._chats.clear_messages();

    const repeatReason = this.main._current_repeat_reason;
    const level = this.main._current_level;

    if (repeatReason === RepeatReason.None) {
      if (level === GameLevel.Level1) {
        this._chats.push_message('Welcome back to Monday Night Monsters!', 1);
        this._chats.push_message('And do we have a SPOOKY good show for you tonight.', 2);
        this._chats.push_message('The hometown favorites, the Blues, face off...', 1);
        this._chats.push_message('..against their division rival, the Reds!', 1);
        this._chats.push_message("I'm so excited, my BONES are SHAKING!", 2);
        this._chats.push_message("So for all you first time viewers, let's talk controls.", 1);
        this._chats.push_message('Move around the ball carrier by tapping.', 1);
        this._chats.push_message(
          'With the ball, double tap and hold to aim and throw a pass.',
          1
        );
        this._chats.push_message('If you miss, try not to get RATTLED!', 2);
        this._chats.push_message(
          'Tap a teammate or the pause icon in the top right to enter timeout.',
          1
        );
        this._chats.push_message(
          'When in timeout, tap and drag teammates to give orders.',
          1
        );
        this._chats.push_message("You're like a modern day Napolean BONE-apart!", 2);
        this._chats.push_message("Kickoff's just about to get underway.", 1);
        this._chats.push_message('Can the Blues score in the first quarter?', 1);
        this._chats.push_message("They've got five minutes on the clock.", 1);
        this._chats.push_message(
          "Let's see if they got the GUTS to win, cuz' I sure don't!",
          2
        );
      } else if (level === GameLevel.Level2) {
        this._chats.push_message("It's a close fought game, and we're nearing halftime.", 1);
        this._chats.push_message("And we're all tied up, with three minutes left.", 1);
        this._chats.push_message(
          'Better hold on, because this game was BONE to be WILD!',
          2
        );
        this._chats.push_message('Can either team score before the half?', 1);
        this._chats.push_message('The players are lining back up on the field.', 1);
        this._chats.push_message('Time for the Blue team to show a little BACK BONE!', 2);
        this._chats.push_message(
          "Can they step up to the occasion? I'm DYING to find out!",
          2
        );
      } else if (level === GameLevel.Level3) {
        this._chats.push_message(
          "Who would have guessed? It's down to the final two minutes...",
          1
        );
        this._chats.push_message('And both teams are in a dead heat.', 1);
        this._chats.push_message("You've gotta be pulling my leg...OFF!", 2);
        this._chats.push_message('Can the hometown favorites pull through?', 1);
        this._chats.push_message("If not, I think it's COFFINS for them!", 2);
        this._chats.push_message(
          'The Blues just need to score one more to claim the lead.',
          1
        );
        this._chats.push_message(
          'What kind of formation will they go with the game on the line?',
          1
        );
        this._chats.push_message(
          'Hmm...are they gonna try the SHORT RIB or the FULL RACK?',
          2
        );
      } else {
        this._chats.push_message("I can't believe it! The Blues pulled through...", 1);
        this._chats.push_message('...and won in BREATHTAKING fashon!', 2);
        this._chats.push_message(
          "It didn't take Sherlock Bones to see that one coming!",
          2
        );
        this._chats.push_message(
          "So that's it for today, tune next week for more Monday Night Monsters!",
          1
        );
        this._chats.push_message('And coming up next...', 1);
        this._chats.push_message(
          'The hit TV Emmy award-winning daytime drama, All My Monsters.',
          1
        );
        this._chats.push_message(
          'Only on the Monster Network, where YOU are the Monster!',
          2
        );
        this._chats.push_message('Thanks for playing!', 1);
      }
    } else if (repeatReason === RepeatReason.ScoredOn) {
      this._chats.push_message('What a shock! The Reds broke away and scored!', 1);
      this._chats.push_message('Could this be the turning point of the game?', 1);
      this._chats.push_message('The Blue team sure made some BONEHEADED mistakes!', 2);
      this._chats.push_message("Like all scoring plays, this one's under review.", 1);
      this._chats.push_message(
        "Let's watch a replay to figure out exactly what just happened.",
        1
      );
    } else {
      this._chats.push_message('How dissapointing! Neither team was able to score!', 1);
      this._chats.push_message('Could this be the turning point of the game?', 1);
      this._chats.push_message('The Blue team sure made some BONEHEADED mistakes!', 2);
      this._chats.push_message(
        "Let's watch a replay to figure out exactly what just happened.",
        1
      );
    }
  }

  onExit() {
    this._double_tap_activated = false;
    this._beganOnSkipButton = false;
    this._secondTapStartedInWindow = false;
    this._tapStartPos = null;
    this._lastTouchPos = null;
    if (this._skele_talk_left) this._skele_talk_left.set_enabled(false);
    if (this._skele_talk_right) this._skele_talk_right.set_enabled(false);
  }

  _isInSkipZone(spos) {
    return Boolean(
      spos &&
        spos.x >= SKIP_ZONE.minX &&
        spos.x <= SKIP_ZONE.maxX &&
        spos.y >= SKIP_ZONE.minY &&
        spos.y <= SKIP_ZONE.maxY
    );
  }

  onTouchBegin(spos) {
    if (this._current_mode !== UIPanelTVMode.Idle) return;
    const now = performance.now();
    this._tapStartPos = spos ? { x: spos.x, y: spos.y } : null;
    this._lastTouchPos = this._tapStartPos;
    this._beganOnSkipButton = this._isInSkipZone(spos);
    this._secondTapStartedInWindow =
      this._lastTapEndTime > 0 && now - this._lastTapEndTime <= DOUBLE_TAP_GAP_MS;
  }

  onTouchHold(spos) {
    if (spos) {
      this._lastTouchPos = { x: spos.x, y: spos.y };
    }
  }

  skipTV() {
    if (this._current_mode === UIPanelTVMode.Idle) {
      this._double_tap_activated = true;
    }
  }

  onTouchEnd() {
    if (this._current_mode !== UIPanelTVMode.Idle) return;
    const now = performance.now();

    if (this._beganOnSkipButton && this._isInSkipZone(this._lastTouchPos)) {
      this._double_tap_activated = true;
      this._beganOnSkipButton = false;
      this._secondTapStartedInWindow = false;
      this._lastTapEndTime = now;
      return;
    }

    if (
      this._secondTapStartedInWindow ||
      (this._lastTapEndTime > 0 && now - this._lastTapEndTime <= DOUBLE_TAP_WINDOW_MS)
    ) {
      this._double_tap_activated = true;
    } else {
      // Single tap finishes current typing line, or immediately advances to next line
      this._chats.advance_next();
    }

    this._beganOnSkipButton = false;
    this._secondTapStartedInWindow = false;
    this._lastTapEndTime = now;
  }

  onKeyDown(key) {
    if (this._current_mode !== UIPanelTVMode.Idle) return;
    if (key === 'Space' || key === 'Enter' || key === ' ') {
      this._double_tap_activated = true;
    }
  }

  fixedUpdate() {
    this._chats.fixedUpdate();
    this._camera_fade.fixedUpdate();

    if (this.main.stadium) {
      this.main.stadium.update(Util.dt_scale, this.main.pauseHelper);
    }

    if (this._current_mode === UIPanelTVMode.Idle) {
      if (
        this._double_tap_activated ||
        (this._chats._messages.length === 0 &&
          this._chats._text_scroll.finished() &&
          this._chats._ct <= 0)
      ) {
        this._double_tap_activated = false;
        this._current_mode = UIPanelTVMode.ZoomExit;
        this._anim_t = 0;
        this._camera_fade.set_target_alpha(1);
      }

      if (this._skele_talk_left) this._skele_talk_left.set_enabled(false);
      if (this._skele_talk_right) this._skele_talk_right.set_enabled(false);

      if (!this._chats._text_scroll.finished()) {
        if (this._chats._current_id === 1 && this._skele_talk_left) {
          this._skele_talk_left.set_enabled(true);
        } else if (this._chats._current_id === 2 && this._skele_talk_right) {
          this._skele_talk_right.set_enabled(true);
        }

        if (this._time_until_next_talk_sound <= 0) {
          this._time_until_next_talk_sound = 0.25;
          if (this._chats._current_id === 1) {
            this.main.audioController.PlayEffect(`speak_0_${randInt(0, 6)}`);
          } else {
            this.main.audioController.PlayEffect(`speak_1_${randInt(0, 6)}`);
          }
        } else {
          this._time_until_next_talk_sound -= FIXED_DT;
        }
      } else {
        this._time_until_next_talk_sound = 0;
      }
    } else if (this._current_mode === UIPanelTVMode.ZoomExit) {
      if (this._skele_talk_left) this._skele_talk_left.set_enabled(false);
      if (this._skele_talk_right) this._skele_talk_right.set_enabled(false);

      this._anim_t += Util.dt_scale * 0.05;
      const t = clamp(this._anim_t, 0, 1);
      this._camPos[0] = lerp(this._zoomStart[0], this._zoomTarget[0], t);
      this._camPos[1] = lerp(this._zoomStart[1], this._zoomTarget[1], t);
      this._camPos[2] = lerp(this._zoomStart[2], this._zoomTarget[2], t);

      if (this._anim_t >= 1) {
        const level = this.main._current_level;
        if (level === GameLevel.Level1) {
          this.main.changeCurrentPanel(PanelIds.Game);
          this.main.levelController.CurrentDifficulty = Difficulty.Easy;
          this.main.levelController.StartLevel(StartMode.Sequence);
          if (this.main.saveManager) this.main.saveManager.recordLevelReached(1);
        } else if (level === GameLevel.Level2) {
          this.main.changeCurrentPanel(PanelIds.Game);
          this.main.levelController.CurrentDifficulty = Difficulty.Normal;
          this.main.levelController.StartLevel(StartMode.Sequence);
          if (this.main.saveManager) this.main.saveManager.recordLevelReached(2);
        } else if (level === GameLevel.Level3) {
          this.main.changeCurrentPanel(PanelIds.Game);
          this.main.levelController.CurrentDifficulty = Difficulty.Hard;
          this.main.levelController.StartLevel(StartMode.Sequence);
          if (this.main.saveManager) this.main.saveManager.recordLevelReached(3);
        } else {
          this.main._current_level = GameLevel.Level1;
          this.main._current_repeat_reason = RepeatReason.None;
          this.main.changeCurrentPanel(PanelIds.Title);
        }
      }
    }

    this._updateSkeletonBobs(this._skeleLeft);
    this._updateSkeletonBobs(this._skeleRight);
  }

  _updateSkeletonBobs(skele) {
    for (const partName of ['body', 'arm', 'head', 'jaw']) {
      const part = skele[partName];
      if (part && part.bob) {
        part.bob.update(Util.dt_scale, null);
      }
    }
  }

  _drawStaticTVSprite(renderer, def) {
    if (!def) return;
    renderer.drawSprite({
      imgPath: def.sprite,
      pos: def.pos,
      eulerDeg: def.eulerDeg,
      scale: def.scale,
      color: def.color || [1, 1, 1, 1],
      order: def.order,
    });
  }

  _drawSkeleton(renderer, skele) {
    // Submit back-to-front for z-equal parts: body -> jaw -> head -> arm (arm has order -5)
    for (const partName of ['body', 'jaw', 'head', 'arm']) {
      const part = skele[partName];
      if (!part) continue;
      const def = part.def;
      const pos = part.bob.getPos();
      renderer.drawSprite({
        imgPath: def.sprite,
        pos: [pos.x, pos.y, pos.z],
        eulerDeg: def.eulerDeg,
        scale: def.scale,
        color: def.color || [1, 1, 1, 1],
        order: def.order,
      });
    }
  }

  render3D(renderer) {
    // Pass 1: Render live stadium + MNM logo to TV monitor RenderTexture
    let tvTex = null;
    if (renderer.beginRenderToTexture(512, 256, [0.08, 0.14, 0.08, 1])) {
      renderer.setCamera({
        pos: this.fieldRenderCamera.pos,
        eulerDeg: this.fieldRenderCamera.eulerDeg,
        fov: this.fieldRenderCamera.fov || 80,
        near: 1,
        far: Math.max(this.fieldRenderCamera.far || 2000, 5000),
        aspect: 512 / 256,
      });
      if (this.main.stadium) {
        this.main.stadium.render(renderer, { showMnmLogo: true });
      }
      tvTex = renderer.endRenderToTexture();
    }

    // Pass 2: Render TV Studio
    renderer.beginFrame([0.05, 0.05, 0.08, 1]);
    renderer.setCamera({
      pos: this._camPos,
      eulerDeg: this.tvCamera.eulerDeg,
      fov: this.tvCamera.fov || 80,
      near: 1,
      far: Math.max(this.tvCamera.far || 2000, 5000),
    });

    this._drawStaticTVSprite(renderer, this.tvSetting.Back);
    this._drawStaticTVSprite(renderer, this.tvSetting.Fence);
    this._drawStaticTVSprite(renderer, this.tvSetting.TV);

    const plane = this.tvSetting.TVScreenPlane;
    if (plane && tvTex) {
      renderer.drawSprite({
        renderTexture: tvTex,
        pos: plane.pos,
        eulerDeg: [0, 0, 0],
        scale: [1, 1, 1],
        quadSize: [plane.width || 420, plane.height || 210],
        color: [1, 1, 1, 1],
        order: -6.5,
      });
    }

    this._drawSkeleton(renderer, this._skeleLeft);
    this._drawSkeleton(renderer, this._skeleRight);
    this._drawStaticTVSprite(renderer, this.tvSetting.Table);

    renderer.flush();
  }

  renderHud(hud) {
    // Top-right tappable skip button / hint (on touch devices, crisp DOM SKIP TV >> button is shown)
    const isTouch = Boolean(this.main.isTouchInput);
    if (!isTouch) {
      const skipW = 300;
      const skipH = 42;
      const skipX = hud.width - skipW - 14;
      const skipY = 12;
      const skipLabel = 'SKIP >>  (CLICK / SPACE TO SKIP)';

      hud.drawRoundRect(skipX, skipY, skipW, skipH, 10, 'rgba(10, 14, 28, 0.78)', 1);
      hud.drawOutlinedText(skipLabel, skipX + skipW * 0.5, skipY + skipH * 0.5 + 1, {
        font: 'CreakyFrank',
        size: 20,
        color: '#ffffff',
        shadowColor: 'rgba(0,0,0,0.85)',
        shadowOffsetX: 2,
        shadowOffsetY: 2,
        align: 'center',
        baseline: 'middle',
        maxWidth: skipW - 20,
        alpha: 0.95,
      });
    }

    // Bottom dialogue banner
    const chatAlpha = this._chats.getAlpha();
    if (chatAlpha > 0.002) {
      const boxX = hud.width * 0.5;
      const boxY = hud.height - 52;
      const boxW = 917;
      const boxH = 70;

      hud.drawImage(
        'img/Sprites/_tv/dialogue_back.png',
        boxX,
        boxY,
        boxW,
        boxH,
        chatAlpha
      );

      const text = this._chats.getText();
      if (text) {
        hud.drawOutlinedText(text, boxX - 436, boxY, {
          font: 'CreakyFrank',
          size: 28,
          color: '#e4f583',
          shadowColor: 'rgba(0,0,0,0.75)',
          shadowOffsetX: 2,
          shadowOffsetY: 3,
          align: 'left',
          baseline: 'middle',
          maxWidth: 872,
          alpha: chatAlpha,
        });
      }
    }

    this._camera_fade.renderHud(hud);
  }
}

export default UIPanelTV;
