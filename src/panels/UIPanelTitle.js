import { AudioClipIds, PanelIds } from '../Constants.js';
import { DEG2RAD, Util, bezierValForT, clamp, yForPointOf2PtLine } from '../Util.js';
import { CameraFade } from '../core/CameraFade.js';

export const TitleState = Object.freeze({
  SpotcoLogoIn: 'SpotcoLogoIn',
  SpotcoLogoOut: 'SpotcoLogoOut',
  MNMLogoIn: 'MNMLogoIn',
  FadeToLoop: 'FadeToLoop',
  Loop: 'Loop',
  FadeOutToTV: 'FadeOutToTV',
  GotoTV: 'GotoTV',
});

const FADE_COLOR = [0.0431, 0.0392, 0.098];

export class UIPanelTitle {
  constructor(main) {
    this.main = main;
    this.titleEnv = main.sceneData.titleEnv || {};
    this.titleCamera = main.sceneData.cameras.titleCamera || {
      pos: [0, -648, -846],
      eulerDeg: [-15.57866, 0, 0],
      fov: 80,
      near: 0.3,
      far: 2000,
    };

    const fadeColor = this.titleEnv.CameraFade?.color
      ? [
          this.titleEnv.CameraFade.color[0],
          this.titleEnv.CameraFade.color[1],
          this.titleEnv.CameraFade.color[2],
        ]
      : FADE_COLOR;
    this._camera_fade = new CameraFade(1, fadeColor);

    this._intro_bgm_handle = null;
    this._current_state = TitleState.SpotcoLogoIn;
    this._anim_t = 0;
    this._mnmLogoY = -280;

    this._alphas = {
      spotcoLogo: 0,
      spotcoSubLogo: 0,
      mnmLogo: 1,
      mnmBase: 1,
      cover: 1,
      clickAnywhere: 0,
      credits: 0,
      creditsSubLogo: 0,
    };

    this._isTouchDown = false;
    this._last_is_touch = false;
    this._tapReleased = false;
    this._keyStartPressed = false;
  }

  onEnter() {
    this._intro_bgm_handle = this.main.audioController.PlayBgm(
      AudioClipIds.BGM_MENU_INTRO,
      false
    );

    this._alphas.spotcoLogo = 0;
    this._alphas.spotcoSubLogo = 0;
    this._alphas.mnmBase = 1;
    this._alphas.mnmLogo = 1;
    this._mnmLogoY = -280;
    this._alphas.cover = 1;
    this._alphas.clickAnywhere = 0;
    this._alphas.credits = 0;
    this._alphas.creditsSubLogo = 0;

    this._camera_fade.set_alpha(1);
    this._camera_fade.set_target_alpha(1);

    this._current_state = TitleState.SpotcoLogoIn;
    this._anim_t = 0;
    this._isTouchDown = false;
    this._last_is_touch = false;
    this._tapReleased = false;
    this._keyStartPressed = false;
  }

  onExit() {
    this._isTouchDown = false;
    this._last_is_touch = false;
    this._tapReleased = false;
    this._keyStartPressed = false;
  }

  skipToLoop() {
    this._alphas.spotcoLogo = 0;
    this._alphas.spotcoSubLogo = 0;
    this._alphas.mnmBase = 1;
    this._alphas.mnmLogo = 1;
    this._mnmLogoY = 300;
    this._alphas.cover = 0;
    this._alphas.credits = 1;
    this._alphas.creditsSubLogo = 1;
    this._alphas.clickAnywhere = 1;
    this._camera_fade.set_alpha(0);
    this._camera_fade.set_target_alpha(0);
    this._current_state = TitleState.Loop;
    this._anim_t = Math.PI * 0.5;
    this._isTouchDown = false;
    this._last_is_touch = false;
    this._tapReleased = false;
    this._keyStartPressed = false;

    if (this._intro_bgm_handle) {
      this._intro_bgm_handle = null;
      this.main.audioController.PlayBgm(AudioClipIds.BGM_MENU_LOOP, true);
    }
  }

  _isIntroState() {
    return (
      this._current_state === TitleState.SpotcoLogoIn ||
      this._current_state === TitleState.SpotcoLogoOut ||
      this._current_state === TitleState.MNMLogoIn ||
      this._current_state === TitleState.FadeToLoop
    );
  }

  onTouchBegin(_spos) {
    this._isTouchDown = true;
  }

  onTouchHold(_spos) {
    this._isTouchDown = true;
  }

  onTouchEnd() {
    if (this._isTouchDown) {
      if (this._isIntroState()) {
        this.skipToLoop();
        return;
      }
      if (this._current_state === TitleState.Loop) {
        this._tapReleased = true;
      }
    }
    this._isTouchDown = false;
  }

  onKeyDown(key) {
    if (key === 'Space' || key === 'Enter' || key === ' ') {
      if (this._isIntroState()) {
        this.skipToLoop();
      } else if (this._current_state === TitleState.Loop) {
        this._keyStartPressed = true;
      }
    }
  }

  fixedUpdate() {
    if (this._intro_bgm_handle && this._intro_bgm_handle.hasEnded()) {
      this._intro_bgm_handle = null;
      this.main.audioController.PlayBgm(AudioClipIds.BGM_MENU_LOOP, true);
    }

    if (this.main.stadium) {
      this.main.stadium.update(Util.dt_scale, this.main.pauseHelper);
    }

    switch (this._current_state) {
      case TitleState.SpotcoLogoIn: {
        this._anim_t += 0.015;
        const a = clamp(this._anim_t, 0, 1);
        this._alphas.spotcoLogo = a;
        this._alphas.spotcoSubLogo = a;
        if (this._anim_t >= 1.0) {
          this._current_state = TitleState.SpotcoLogoOut;
        }
        break;
      }

      case TitleState.SpotcoLogoOut: {
        this._anim_t -= 0.015;
        const a = clamp(this._anim_t, 0, 1);
        this._alphas.spotcoLogo = a;
        this._alphas.spotcoSubLogo = a;
        if (this._anim_t <= 0.0) {
          this._current_state = TitleState.MNMLogoIn;
          this._anim_t = 0;
          this.main.audioController.PlayEffect('sfx_pickup');
        }
        break;
      }

      case TitleState.MNMLogoIn: {
        this._anim_t += 0.025;
        const t = clamp(this._anim_t, 0, 1);
        const eased = bezierValForT(
          { x: 0, y: 0 },
          { x: 0.5, y: 0 },
          { x: 0.5, y: 1 },
          { x: 1, y: 1 },
          t
        ).y;
        this._mnmLogoY = yForPointOf2PtLine({ x: 0, y: -280 }, { x: 1, y: 300 }, eased);
        if (this._anim_t >= 1.0) {
          this._current_state = TitleState.FadeToLoop;
          this._anim_t = 1;
          this._alphas.cover = 0;
        }
        break;
      }

      case TitleState.FadeToLoop: {
        this._anim_t -= 0.05;
        const a = clamp(this._anim_t, 0, 1);
        this._camera_fade.set_alpha(a);
        this._camera_fade.set_target_alpha(a);
        this._alphas.credits = 1 - a;
        this._alphas.creditsSubLogo = 1 - a;
        if (this._anim_t <= 0) {
          this.main.audioController.PlayEffect('crowd');
          this._current_state = TitleState.Loop;
          this._anim_t = 0;
        }
        break;
      }

      case TitleState.Loop: {
        this._anim_t += 0.05;
        this._alphas.clickAnywhere = (Math.sin(this._anim_t) + 1) * 0.5;
        if (
          (this._last_is_touch && !this._isTouchDown) ||
          this._tapReleased ||
          this._keyStartPressed
        ) {
          this._tapReleased = false;
          this._keyStartPressed = false;
          this._current_state = TitleState.FadeOutToTV;
          this._anim_t = 0;
          this.main.audioController.PlayEffect('sfx_checkpoint');
        }
        break;
      }

      case TitleState.FadeOutToTV: {
        this._anim_t += 0.015;
        const a = clamp(this._anim_t, 0, 1);
        this._camera_fade.set_alpha(a);
        this._camera_fade.set_target_alpha(a);
        this._alphas.mnmBase = 1 - a;
        this._alphas.mnmLogo = 1 - a;
        this._alphas.credits = 1 - a;
        this._alphas.creditsSubLogo = 1 - a;
        this._alphas.clickAnywhere = 0;
        if (this._anim_t >= 1.0) {
          this._current_state = TitleState.GotoTV;
        }
        break;
      }

      case TitleState.GotoTV: {
        this.main.changeCurrentPanel(PanelIds.Tv);
        break;
      }
    }

    this._last_is_touch = this._isTouchDown;
  }

  _holderLocalToWorld(lx, ly, lz) {
    const rootPos = this.titleEnv.root?.pos || this.titleCamera.pos;
    const rootEuler = this.titleEnv.root?.eulerDeg || this.titleCamera.eulerDeg;
    const rx = (rootEuler[0] || 0) * DEG2RAD;
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    return [
      rootPos[0] + lx,
      rootPos[1] + (cx * ly - sx * lz),
      rootPos[2] + (sx * ly + cx * lz),
    ];
  }

  _drawTitleSprite(renderer, entry, alpha, overrideOpts = {}) {
    if (!entry || alpha <= 0.002) return;
    const baseColor = overrideOpts.rgb || entry.color || [1, 1, 1, 1];
    renderer.drawSprite({
      imgPath: entry.sprite,
      pos: overrideOpts.pos || entry.worldPos,
      eulerDeg: entry.worldEulerDeg,
      scale: entry.worldScale,
      color: [baseColor[0], baseColor[1], baseColor[2], clamp(alpha, 0, 1)],
      order: overrideOpts.order !== undefined ? overrideOpts.order : entry.order,
    });
  }

  render3D(renderer) {
    renderer.beginFrame([FADE_COLOR[0], FADE_COLOR[1], FADE_COLOR[2], 1]);

    renderer.setCamera({
      pos: this.titleCamera.pos,
      eulerDeg: this.titleCamera.eulerDeg,
      fov: this.titleCamera.fov || 80,
      near: 1,
      far: Math.max(this.titleCamera.far || 2000, 5000),
    });

    // Live animated stadium in the background
    if (this.main.stadium) {
      this.main.stadium.render(renderer, { showMnmLogo: false });
      renderer.flush();
    }

    const env = this.titleEnv;

    // CameraFade backdrop (order 9999)
    const fadeAlpha = this._camera_fade.get_alpha();
    if (env.CameraFade && fadeAlpha > 0.002) {
      const c = env.CameraFade.color || FADE_COLOR;
      this._drawTitleSprite(renderer, env.CameraFade, fadeAlpha, {
        rgb: [c[0], c[1], c[2]],
        order: 9999,
      });
    }

    // Spotco + PlayPlayFun intro splash (order 10000)
    this._drawTitleSprite(renderer, env.SpotcoLogo, this._alphas.spotcoLogo);
    this._drawTitleSprite(renderer, env.SpotcoPlayPlayFunLogo, this._alphas.spotcoSubLogo);

    // Rising MNM Logo (order 10000, dynamic local Y from -280 -> +300)
    if (env.MNMLogo && this._alphas.mnmLogo > 0.002) {
      const hp = env.MNMLogo.holderPos || [0, 283, 906];
      const worldPos = this._holderLocalToWorld(hp[0], this._mnmLogoY, hp[2]);
      this._drawTitleSprite(renderer, env.MNMLogo, this._alphas.mnmLogo, {
        pos: worldPos,
        order: 10000,
      });
    }

    // Dark Cover hiding MNM Logo below Dirt before FadeToLoop (order 10001)
    if (env.Cover && this._alphas.cover > 0.002) {
      const c = env.Cover.color || FADE_COLOR;
      this._drawTitleSprite(renderer, env.Cover, this._alphas.cover, {
        rgb: [c[0], c[1], c[2]],
        order: 10001,
      });
    }

    // Dirt base (order 10001)
    this._drawTitleSprite(renderer, env.MNMBase, this._alphas.mnmBase, { order: 10001 });

    // Credits + PlayPlayFun sublogo + Click Anywhere prompt (order 10002)
    this._drawTitleSprite(renderer, env.Credits, this._alphas.credits, { order: 10002 });
    this._drawTitleSprite(
      renderer,
      env.CreditsPlayPlayFunLogo,
      this._alphas.creditsSubLogo,
      { order: 10002 }
    );
    this._drawTitleSprite(
      renderer,
      env.ClickAnywhereToStart,
      this._alphas.clickAnywhere,
      { order: 10002 }
    );

    renderer.flush();
  }

  renderHud(_hud) {
    // Title screen overlays are rendered in 3D space matching TitleEnvHolder.prefab.
  }
}

export default UIPanelTitle;
