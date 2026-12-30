import { Util } from '../Util.js';

export class SpriteAnimator {
  constructor() {
    this._anims = new Map();
    this._ct = 0;
    this._i = 0;
    this._repeating = true;
    this._currentAnimName = '';
    this._stopped = false;
    this.currentSprite = null;
  }

  addAnim(name, frames, speed) {
    this._anims.set(name, {
      frames: Array.isArray(frames) ? frames : [],
      speed: Number(speed) || 5,
    });
  }

  add_anim(name, frames, speed) {
    this.addAnim(name, frames, speed);
  }

  playAnim(name) {
    if (this._currentAnimName !== name) {
      this._currentAnimName = name;
      this._ct = 0;
      this._i = 0;
      this._stopped = false;
      const anim = this._anims.get(name);
      if (anim && anim.frames.length > 0) {
        this.currentSprite = anim.frames[0];
      }
    }
  }

  play_anim(name) {
    this.playAnim(name);
  }

  setRepeating(val) {
    this._repeating = Boolean(val);
  }

  set_repeating(val) {
    this.setRepeating(val);
  }

  getCurrentSprite() {
    if (this.currentSprite) return this.currentSprite;
    const anim = this._anims.get(this._currentAnimName);
    if (!anim || anim.frames.length === 0) return null;
    const idx = this._i < anim.frames.length ? this._i : 0;
    return anim.frames[idx];
  }

  update(dtScale = Util.dt_scale, isTimeoutPaused = false) {
    if (isTimeoutPaused) return;
    const anim = this._anims.get(this._currentAnimName);
    if (!anim || anim.frames.length === 0) return;

    if (this._i >= anim.frames.length) {
      this._i = 0;
    }
    this.currentSprite = anim.frames[this._i];

    if (this._stopped || anim.speed <= 0) return;

    this._ct -= dtScale;
    while (this._ct <= 0) {
      this._ct += anim.speed;
      if (this._i + 1 >= anim.frames.length) {
        if (this._repeating) {
          this._i = 0;
        } else {
          this._stopped = true;
          break;
        }
      } else {
        this._i += 1;
      }
    }
  }

  fixedUpdate(isTimeoutPaused = false) {
    this.update(Util.dt_scale, isTimeoutPaused);
  }
}

export default SpriteAnimator;
