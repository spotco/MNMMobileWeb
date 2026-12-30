import { PauseFlags } from '../Constants.js';
import { Util, randRange } from '../Util.js';

export class BobDirection {
  constructor(cfg = {}) {
    this.vtMin = cfg.vtMin ?? cfg._vt_min ?? 0.1;
    this.vtMax = cfg.vtMax ?? cfg._vt_max ?? this.vtMin;

    this.hasGenX = Boolean(cfg.hasGenX ?? cfg._has_gen_x ?? false);
    this.xMin = cfg.xMin ?? cfg._x_min ?? 0;
    this.xMax = cfg.xMax ?? cfg._x_max ?? 0;

    if (this.hasGenX) {
      const minMin = cfg.genXMinMin ?? cfg._gen_x_min_min ?? 0;
      const minMax = cfg.genXMinMax ?? cfg._gen_x_min_max ?? 0;
      const maxMin = cfg.genXMaxMin ?? cfg._gen_x_max_min ?? 0;
      const maxMax = cfg.genXMaxMax ?? cfg._gen_x_max_max ?? 0;
      this.xMin = randRange(minMin, minMax);
      this.xMax = randRange(maxMin, maxMax);
    }

    const hasStartT = Boolean(cfg.hasStartT ?? cfg._has_start_t ?? false);
    this.t = hasStartT ? (cfg.startT ?? cfg._start_t ?? 0) : randRange(-3.14, 3.14);
    this.vt = randRange(this.vtMin, this.vtMax);

    this.local = Boolean(cfg.local ?? cfg._local ?? false);
    this.isTalkingHead = Boolean(cfg.isTalkingHead ?? cfg._is_talking_head ?? false);
    this.enabled = cfg.enabled !== undefined ? Boolean(cfg.enabled) : true;

    this.target = cfg.target || null;
    if (cfg.startPos) {
      this.startPos = Array.isArray(cfg.startPos)
        ? { x: cfg.startPos[0], y: cfg.startPos[1], z: cfg.startPos[2] || 0 }
        : { x: cfg.startPos.x || 0, y: cfg.startPos.y || 0, z: cfg.startPos.z || 0 };
    } else if (this.target) {
      this.startPos = { x: this.target.x || 0, y: this.target.y || 0, z: this.target.z || 0 };
    } else {
      this.startPos = { x: 0, y: 0, z: 0 };
    }

    this.offsetY = 0;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    if (!this.enabled) {
      this.offsetY = 0;
      if (this.target) {
        this.target.x = this.startPos.x;
        this.target.y = this.startPos.y;
        if (this.target.z !== undefined) this.target.z = this.startPos.z;
      }
    }
  }

  set_enabled(val) {
    this.setEnabled(val);
  }

  update(dtScale = Util.dt_scale, pauseHelper = null) {
    if (pauseHelper) {
      if (pauseHelper.isPaused(PauseFlags.TimeOut) && !this.isTalkingHead) return;
      if (pauseHelper.isPaused(PauseFlags.TalkingHeadStop) && this.local && this.isTalkingHead) return;
    }

    this.t += this.vt * dtScale;
    if (this.enabled) {
      this.offsetY = (Math.sin(this.t) + 1) * 0.5 * (this.xMax - this.xMin) + this.xMin;
    } else {
      this.offsetY = 0;
    }

    if (this.target) {
      this.target.x = this.startPos.x;
      this.target.y = this.startPos.y + this.offsetY;
      if (this.target.z !== undefined) this.target.z = this.startPos.z;
    }
  }

  getOffsetY() {
    return this.offsetY;
  }

  getPos() {
    return {
      x: this.startPos.x,
      y: this.startPos.y + this.offsetY,
      z: this.startPos.z,
    };
  }
}

export default BobDirection;
