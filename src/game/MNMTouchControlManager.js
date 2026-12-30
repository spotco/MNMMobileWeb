/**
 * Port of Assets/Scripts/MNMTouchControlManager.cs
 * Unified touch/mouse ground-plane raycast and drag/double-tap gesture tracker,
 * enhanced with comfortable desktop ergonomics (0.30s double-tap window,
 * right-click or Shift+left-click instant aim/throw).
 */

import { CurveAnimUtil, SPUtil, Util } from '../Util.js';

export const DOUBLE_TAP_WINDOW_MS = 300; // 0.30s comfortable for desktop
export const TOUCH_DOUBLE_TAP_WINDOW_MS = 380; // 0.38s forgiving window on touch devices

export class MNMTouchControlManager {
  constructor(main) {
    this.main = main;
    this._pause_button_pressed = false;
    this._last_world_touch_point = { x: 0, y: 0, z: 0 };

    this._touch_start = { x: 0, y: 0 };
    this._scroll_avg_vel = { x: 0, y: 0 };
    this._scroll_frame_vel = { x: 0, y: 0 };
    this._last_frame_touch_spos = { x: 0, y: 0 };

    this._is_touch_down = false;
    this._has_touch_activated_drag = false;
    this._has_touch_activated_swipe = false;
    this._has_activated_tap = false;
    this._touch_hold_ct = 0;
    this._this_touch_is_double_tap = false;
    this._this_touch_was_armed_throw = false;
    this._throw_aim_armed = false;
    this._last_touch_end_time = 0;

    this._this_frame_touch_begin = false;
    this._this_frame_touch_ended = false;
  }

  i_initialize() {
    this._pause_button_pressed = false;
    this._last_world_touch_point = { x: 0, y: 0, z: 0 };
    this._touch_start = { x: 0, y: 0 };
    this._scroll_avg_vel = { x: 0, y: 0 };
    this._scroll_frame_vel = { x: 0, y: 0 };
    this._last_frame_touch_spos = { x: 0, y: 0 };
    this._is_touch_down = false;
    this._has_touch_activated_drag = false;
    this._has_touch_activated_swipe = false;
    this._has_activated_tap = false;
    this._touch_hold_ct = 0;
    this._this_touch_is_double_tap = false;
    this._this_touch_was_armed_throw = false;
    this._throw_aim_armed = false;
    this._last_touch_end_time = 0;
    this._this_frame_touch_begin = false;
    this._this_frame_touch_ended = false;
  }

  spos_to_world_pos(spos) {
    if (this.main.gameCamera && this.main.renderer) {
      this.main.gameCamera.applyToRenderer(this.main.renderer);
      return this.main.renderer.screenToWorldPlaneZ(spos.x, spos.y, 0);
    }
    return { x: 0, y: 0, z: 0 };
  }

  getDoubleTapWindowMs() {
    return this.main?.isTouchInput ? TOUCH_DOUBLE_TAP_WINDOW_MS : DOUBLE_TAP_WINDOW_MS;
  }

  setThrowAimArmed(val) {
    this._throw_aim_armed = Boolean(val);
  }

  toggleThrowAimArmed() {
    this._throw_aim_armed = !this._throw_aim_armed;
    return this._throw_aim_armed;
  }

  isThrowAimArmed() {
    return this._throw_aim_armed;
  }

  TouchBeginWithScreenPosition(spos, isRightOrShift = false) {
    this._last_world_touch_point = this.spos_to_world_pos(spos);

    this._touch_start = { x: spos.x, y: spos.y };
    this._last_frame_touch_spos = { x: spos.x, y: spos.y };
    this._scroll_avg_vel = { x: 0, y: 0 };
    this._scroll_frame_vel = { x: 0, y: 0 };
    this._is_touch_down = true;
    this._has_touch_activated_drag = false;
    this._has_touch_activated_swipe = false;
    this._touch_hold_ct = 0;
    this._has_activated_tap = false;
    this._this_frame_touch_begin = true;

    const now = performance.now();
    const keysDown = this.main.inputState?.keysDown;
    const shiftHeld =
      Boolean(isRightOrShift) ||
      Boolean(this.main.inputState?.rightButtonDown) ||
      Boolean(keysDown && (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight')));

    const doubleTapWindow = this.getDoubleTapWindowMs();
    this._this_touch_was_armed_throw = this._throw_aim_armed;
    this._this_touch_is_double_tap =
      shiftHeld ||
      this._throw_aim_armed ||
      (now - this._last_touch_end_time) < doubleTapWindow;
  }

  TouchHoldWithScreenPosition(spos) {
    this._last_world_touch_point = this.spos_to_world_pos(spos);
    this._touch_hold_ct += CurveAnimUtil.GetDeltaTimeScale();

    // DOM Y increases downward while Unity screen Y increases upward; negate dy for natural field panning.
    this._scroll_frame_vel = {
      x: spos.x - this._last_frame_touch_spos.x,
      y: -(spos.y - this._last_frame_touch_spos.y),
    };
    this._scroll_avg_vel.x = SPUtil.RunningAverage(
      this._scroll_avg_vel.x,
      this._scroll_frame_vel.x,
      5.0
    );
    this._scroll_avg_vel.y = SPUtil.RunningAverage(
      this._scroll_avg_vel.y,
      this._scroll_frame_vel.y,
      5.0
    );

    const dragDist = Math.hypot(
      spos.x - this._touch_start.x,
      spos.y - this._touch_start.y
    );
    if (!this._has_touch_activated_drag && dragDist > 30) {
      this._has_touch_activated_drag = true;
    }
    const avgMag = Math.hypot(this._scroll_avg_vel.x, this._scroll_avg_vel.y);
    if (
      !this._has_touch_activated_swipe &&
      dragDist > 50 &&
      avgMag > 10 &&
      this._touch_hold_ct > 4.0
    ) {
      this._has_touch_activated_swipe = true;
    }

    this._last_frame_touch_spos = { x: spos.x, y: spos.y };
  }

  TouchEnd() {
    this._is_touch_down = false;
    if (!this._has_touch_activated_drag) {
      this._has_activated_tap = true;
    }
    this._this_frame_touch_ended = true;
    this._last_touch_end_time = performance.now();
  }

  notify_pause_button_toggled() {
    this._pause_button_pressed = true;
  }

  get_and_clear_pause_button_pressed() {
    const rtv = this._pause_button_pressed;
    this._pause_button_pressed = false;
    return rtv;
  }

  i_update() {
    if (!this._is_touch_down) {
      const mag = Math.hypot(this._scroll_avg_vel.x, this._scroll_avg_vel.y);
      if (mag > 1e-5) {
        const nextMag = CurveAnimUtil.ApplyFrictionTick(mag, 0, 1 / 10.0);
        const factor = nextMag / mag;
        this._scroll_avg_vel.x *= factor;
        this._scroll_avg_vel.y *= factor;
      } else {
        this._scroll_avg_vel.x = 0;
        this._scroll_avg_vel.y = 0;
      }
    }
    this._has_activated_tap = false;
    this._this_frame_touch_begin = false;
    this._this_frame_touch_ended = false;
  }

  GetID() {
    return 0;
  }
}

export default MNMTouchControlManager;
