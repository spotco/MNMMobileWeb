import {
  AudioClipIds,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  FIXED_DT,
  PauseFlags,
} from '../Constants.js';
import { Util, bezierValForT, clamp, drpt, randInt } from '../Util.js';
import { BobDirection } from '../core/BobDirection.js';
import { CameraFade } from '../core/CameraFade.js';
import { LevelControllerMode } from '../game/LevelController.js';
import { ChatManager } from './ChatManager.js';

const POPUP_SPRITES = [
  'img/Sprites/_UI/GAME-ON!.png',
  'img/Sprites/_UI/GOAL!.png',
  'img/Sprites/_UI/TIME-UP.png',
];

class SPTouchButton {
  constructor(bounds) {
    this._bounds = bounds; // { minX, maxX, minY, maxY }
    this._touch_began_on_button = false;
    this._button_proc = false;
  }

  contains(spos) {
    if (!spos) return false;
    return (
      spos.x >= this._bounds.minX &&
      spos.x <= this._bounds.maxX &&
      spos.y >= this._bounds.minY &&
      spos.y <= this._bounds.maxY
    );
  }

  TouchBeginWithScreenPosition(spos) {
    this._touch_began_on_button = this.contains(spos);
  }

  TouchHoldWithScreenPosition(spos) {
    if (this._touch_began_on_button && !this.contains(spos)) {
      this._touch_began_on_button = false;
    }
  }

  TouchEnd() {
    if (this._touch_began_on_button) {
      this._button_proc = true;
      this._touch_began_on_button = false;
    }
  }

  TouchCancel() {
    this._touch_began_on_button = false;
  }

  GetAndClearButtonProc() {
    const rtv = this._button_proc;
    this._button_proc = false;
    return rtv;
  }

  GetIsButtonDown() {
    return this._touch_began_on_button;
  }
}

export class UiPanelGame {
  constructor(main) {
    UiPanelGame.inst = this;
    this.main = main;
    this._chats = new ChatManager();
    this._fadein = new CameraFade(1.0, [0, 0, 0]);

    // PauseIcon from GamePanel.prefab: anchor (1,1), pos (-58, -62), size (93, 93)
    // Generous 120x120 top-right hit zone ensures >= 44x44 CSS px even in portrait mobile
    this._pauseCenter = { x: CANVAS_WIDTH - 58, y: 62 };
    this._pauseSize = 93;
    this._pause_button = new SPTouchButton({
      minX: CANVAS_WIDTH - 120,
      maxX: CANVAS_WIDTH,
      minY: 0,
      maxY: 120,
    });

    this._pauseIconAlpha = 0;
    this._tar_pause_icon_alpha = 0;

    this._popup_t = 0;
    this._popup_idx = 0;
    this._popupAlpha = 0;
    this._popupScale = 1;

    this._activeHeadId = 1;
    this._time_until_next_talk_sound = 0;

    // Talking head jaw bobbers from GamePanel.prefab
    this._head1JawBob = new BobDirection({
      vtMin: 0.75,
      vtMax: 0.75,
      xMin: -6,
      xMax: 0,
      local: true,
      isTalkingHead: true,
      enabled: true,
    });
    this._head2JawBob = new BobDirection({
      vtMin: 0.75,
      vtMax: 0.75,
      xMin: -6,
      xMax: 0,
      local: true,
      isTalkingHead: true,
      enabled: true,
    });
  }

  bgm_audio_set_paused_mode(val) {
    this.main.audioController.setPausedLowpass(Boolean(val));
  }

  onEnter() {
    this.main.audioController.PlayBgm(AudioClipIds.BGM_MAIN_LOOP, true);
    this.bgm_audio_set_paused_mode(false);

    this._pauseIconAlpha = 0;
    this._tar_pause_icon_alpha = 0;
    this._pause_button.TouchCancel();
    this._pause_button.GetAndClearButtonProc();

    this._popup_t = 0;
    this._popupAlpha = 0;
    this._popupScale = 1;

    this._fadein.set_alpha(1.0);
    this._fadein.set_target_alpha(0.0);

    this._chats.clear_messages();
    this._time_until_next_talk_sound = 0;
    this.main.pauseHelper.pause(PauseFlags.TalkingHeadStop);
  }

  onExit() {
    this.bgm_audio_set_paused_mode(false);
    this._pause_button.TouchCancel();
    this._pause_button.GetAndClearButtonProc();
    this.main.pauseHelper.unpause(PauseFlags.TalkingHeadStop);
  }

  onTouchBegin(spos, isRightOrShift = false) {
    if (!isRightOrShift) {
      this._pause_button.TouchBeginWithScreenPosition(spos);
    } else {
      this._pause_button.TouchCancel();
    }
    if (!this._pause_button._touch_began_on_button) {
      this.main.levelController.TouchBeginWithScreenPosition(spos, isRightOrShift);
    }
  }

  onTouchHold(spos) {
    this._pause_button.TouchHoldWithScreenPosition(spos);
    if (!this._pause_button._touch_began_on_button) {
      this.main.levelController.TouchHoldWithScreenPosition(spos);
    }
  }

  onTouchEnd() {
    if (!this._pause_button._touch_began_on_button) {
      this.main.levelController.TouchEnd();
    }
    this._pause_button.TouchEnd();
  }

  onKeyDown(_key) {
    // Gameplay keyboard shortcuts are handled centrally in Main.js.
  }

  can_take_message() {
    return this._chats._messages.length === 0 && this._chats._ct <= 0;
  }

  show_popup_message(i) {
    this._popup_t = 1;
    this._popup_idx = i === 0 ? 0 : i === 1 ? 1 : 2;
  }

  fixedUpdate() {
    if (this._pause_button.GetAndClearButtonProc()) {
      this.main.levelController.notify_pause_button_toggled();
    }

    // Tick match simulation, stadium, and game camera
    if (this.main.stadium) {
      this.main.stadium.update(Util.dt_scale, this.main.pauseHelper);
    }
    if (this.main.levelController) {
      this.main.levelController.fixedUpdate();
    }
    if (this.main.gameCamera) {
      this.main.gameCamera.fixedUpdate();
    }

    // Pause icon alpha interpolation
    const isTimeout =
      this.main.levelController &&
      this.main.levelController.m_currentMode === LevelControllerMode.Timeout;
    this._tar_pause_icon_alpha = isTimeout ? 0.85 : 0.55;
    this._pauseIconAlpha = drpt(
      this._pauseIconAlpha,
      this._tar_pause_icon_alpha,
      1 / 5.0
    );

    // Center popup message animation
    if (this._popup_t > 0) {
      this._popup_t -= 0.015 * Util.dt_scale;
      const t = clamp(1 - this._popup_t, 0, 1);
      this._popupAlpha = clamp(
        bezierValForT(
          { x: 0, y: 0 },
          { x: 0, y: 2 },
          { x: 0.5, y: 1 },
          { x: 1, y: 0 },
          t
        ).y,
        0,
        1
      );
      this._popupScale = Math.max(
        0.05,
        bezierValForT(
          { x: 0, y: 2 },
          { x: 0.25, y: 0.25 },
          { x: 1, y: 1 },
          { x: 1, y: 1.25 },
          t
        ).y
      );
    } else {
      this._popupAlpha = 0;
    }

    // Commentary typewriter & talking heads
    this._chats.fixedUpdate();

    if (!this._chats._text_scroll.finished()) {
      this._activeHeadId = this._chats._current_id === 1 ? 1 : 2;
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
      this.main.pauseHelper.unpause(PauseFlags.TalkingHeadStop);
    } else {
      this._time_until_next_talk_sound = 0;
      this.main.pauseHelper.pause(PauseFlags.TalkingHeadStop);
    }

    this._head1JawBob.update(Util.dt_scale, this.main.pauseHelper);
    this._head2JawBob.update(Util.dt_scale, this.main.pauseHelper);
    this._fadein.fixedUpdate();
  }

  render3D(renderer) {
    renderer.beginFrame([0.08, 0.14, 0.08, 1]);
    if (this.main.gameCamera) {
      this.main.gameCamera.applyToRenderer(renderer);
    }
    if (this.main.levelController) {
      this.main.levelController.render(renderer);
    }
    renderer.flush();
  }

  renderHud(hud) {
    const lc = this.main.levelController;
    const homeScore = lc ? String(lc._player_team_score ?? 0) : '0';
    const awayScore = lc ? String(lc._enemy_team_score ?? 0) : '0';
    const quarterText = lc && lc._quarter_display ? String(lc._quarter_display) : '1ST';
    const timeText = lc && lc.get_time_remaining_formatted
      ? lc.get_time_remaining_formatted()
      : '0:00:00';
    const isTimeout = lc && lc.m_currentMode === LevelControllerMode.Timeout;

    // 1. Bottom HUD bar (1000 x 59, bottom-anchored at y = 562)
    const barH = 59;
    const barCenterY = CANVAS_HEIGHT - barH * 0.5;
    hud.drawImage(
      'img/Sprites/_UI/hud_bar.png',
      CANVAS_WIDTH * 0.5,
      barCenterY,
      CANVAS_WIDTH,
      barH,
      0.86
    );

    // 2. HOME section (Panel center x = 233)
    hud.drawImage(
      'img/Sprites/_UI/logo_home.png',
      128,
      barCenterY,
      57,
      29,
      0.92
    );
    hud.drawOutlinedText('HOME', 214, barCenterY + 1, {
      font: 'Gadugi',
      size: 28,
      weight: 'bold',
      color: '#6af5ff',
      shadowColor: '#222526',
      shadowOffsetX: 2,
      shadowOffsetY: 2,
      align: 'center',
      baseline: 'middle',
    });
    hud.drawRoundRect(
      304 - 28.5,
      barCenterY - 14.5,
      57,
      29,
      4,
      'rgba(106, 245, 255, 0.88)',
      1
    );
    hud.drawOutlinedText(homeScore, 304, barCenterY + 1, {
      font: 'Gadugi',
      size: 24,
      weight: 'bold',
      color: '#000000',
      shadowColor: 'rgba(255,255,255,0.25)',
      shadowOffsetX: 1,
      shadowOffsetY: 1,
      align: 'center',
      baseline: 'middle',
    });

    // 3. AWAY section (Panel(1) center x = 516)
    hud.drawImage(
      'img/Sprites/_UI/logo_away.png',
      411,
      barCenterY,
      57,
      29,
      0.92
    );
    hud.drawOutlinedText('AWAY', 497, barCenterY + 1, {
      font: 'Gadugi',
      size: 28,
      weight: 'bold',
      color: '#ff746a',
      shadowColor: '#222526',
      shadowOffsetX: 2,
      shadowOffsetY: 2,
      align: 'center',
      baseline: 'middle',
    });
    hud.drawRoundRect(
      586 - 28.5,
      barCenterY - 14.5,
      57,
      29,
      4,
      'rgba(255, 116, 106, 0.96)',
      1
    );
    hud.drawOutlinedText(awayScore, 586, barCenterY + 1, {
      font: 'Gadugi',
      size: 24,
      weight: 'bold',
      color: '#000000',
      shadowColor: 'rgba(255,255,255,0.25)',
      shadowOffsetX: 1,
      shadowOffsetY: 1,
      align: 'center',
      baseline: 'middle',
    });

    // 4. Countdown timer box (x = 824)
    hud.drawRoundRect(
      824 - 71.5,
      barCenterY - 14.5,
      143,
      29,
      4,
      'rgba(246, 106, 255, 0.82)',
      1
    );
    hud.drawOutlinedText(timeText, 824, barCenterY + 1, {
      font: 'Gadugi',
      size: 22,
      weight: 'bold',
      color: '#000000',
      shadowColor: 'rgba(255,255,255,0.2)',
      shadowOffsetX: 1,
      shadowOffsetY: 1,
      align: 'center',
      baseline: 'middle',
    });

    // 5. Quarter badge (x = 945.5)
    hud.drawOutlinedText(quarterText, 945.5, barCenterY + 1, {
      font: 'Gadugi',
      size: 28,
      weight: 'bold',
      color: '#ffd525',
      shadowColor: 'rgba(0,0,0,0.7)',
      shadowOffsetX: 2,
      shadowOffsetY: 2,
      align: 'center',
      baseline: 'middle',
    });

    // 6. Top-right Play / Pause indicator button
    // Shows triangle play icon while match is playing; switches to pause icon when paused/timeout
    if (this._pauseIconAlpha > 0.002) {
      const iconPath = isTimeout
        ? 'img/Sprites/_UI/pause_icon.png'
        : 'img/Sprites/_UI/play_icon.png';
      hud.drawImage(
        iconPath,
        this._pauseCenter.x,
        this._pauseCenter.y,
        this._pauseSize,
        this._pauseSize,
        this._pauseIconAlpha
      );
    }

    // 7. Tactical Timeout Banner (desktop canvas banner; mobile uses crisp DOM status banner)
    if (isTimeout && !this.main.isTouchInput) {
      const bannerW = 550;
      const bannerH = 42;
      const bannerX = (CANVAS_WIDTH - bannerW) * 0.5;
      const bannerY = 14;
      const bannerText =
        'TIMEOUT • DRAG TEAMMATES TO ROUTE • CLICK FIELD / SPACE TO RESUME';

      hud.drawRoundRect(bannerX, bannerY, bannerW, bannerH, 10, 'rgba(10, 14, 28, 0.88)', 1);
      hud.drawOutlinedText(bannerText, CANVAS_WIDTH * 0.5, bannerY + bannerH * 0.5 + 1, {
        font: 'Gadugi',
        size: 17,
        weight: 'bold',
        color: '#ffd525',
        shadowColor: '#000000',
        shadowOffsetX: 2,
        shadowOffsetY: 2,
        align: 'center',
        baseline: 'middle',
        maxWidth: bannerW - 24,
      });
    }

    // 8. In-game Commentary Box + Talking Skeleton Head (ChatManager2)
    const chatAlpha = this._chats.getAlpha();
    if (chatAlpha > 0.002) {
      const boxX = 699;
      const boxY = CANVAS_HEIGHT - 97; // 465
      const boxW = 602;
      const boxH = 56;
      const headX = boxX - 349.4; // ~349.6
      const headY = boxY - 18.7; // ~446.3

      if (this._activeHeadId === 1) {
        const jawOffset = this._head1JawBob.getOffsetY(); // [-6..0]
        hud.drawImage(
          'img/Sprites/_tv/ske_head_right_jaw.png',
          headX - 7.8,
          headY + 42 - jawOffset,
          69,
          45,
          chatAlpha
        );
        hud.drawImage(
          'img/Sprites/_tv/ske_head_right.png',
          headX,
          headY,
          100,
          94,
          chatAlpha
        );
      } else {
        const jawOffset = this._head2JawBob.getOffsetY(); // [-6..0]
        hud.drawImage(
          'img/Sprites/_tv/ske_head_left_jaw.png',
          headX + 9.4,
          headY + 40 - jawOffset,
          69,
          45,
          chatAlpha
        );
        hud.drawImage(
          'img/Sprites/_tv/ske_head_left.png',
          headX,
          headY,
          100,
          82,
          chatAlpha
        );
      }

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
        hud.drawOutlinedText(text, boxX - 284, boxY, {
          font: 'CreakyFrank',
          size: 24,
          color: '#e4f583',
          shadowColor: 'rgba(0,0,0,0.72)',
          shadowOffsetX: 2,
          shadowOffsetY: 2,
          align: 'left',
          baseline: 'middle',
          maxWidth: 568,
          alpha: chatAlpha,
        });
      }
    }

    // 9. Center-screen animated popup (GAME-ON! / GOAL! / TIME-UP)
    if (this._popupAlpha > 0.002) {
      const spritePath = POPUP_SPRITES[this._popup_idx] || POPUP_SPRITES[0];
      hud.drawImage(
        spritePath,
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.5,
        649 * this._popupScale,
        138 * this._popupScale,
        this._popupAlpha
      );
    }

    // 10. Camera Fade overlay
    this._fadein.renderHud(hud);
  }
}

export default UiPanelGame;
