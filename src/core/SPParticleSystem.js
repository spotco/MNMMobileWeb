import { Util, lerp } from '../Util.js';
import { SpriteAnimator } from './SpriteAnimator.js';

export class RotateFadeOutSPParticle {
  constructor(spritePath = null, opts = {}) {
    this.spritePath = spritePath;
    this.animator = null;

    this.pos = {
      x: opts.pos?.x ?? opts.x ?? 0,
      y: opts.pos?.y ?? opts.y ?? 0,
      z: opts.pos?.z ?? opts.z ?? 0,
    };
    this.vel = {
      x: opts.vel?.x ?? 0,
      y: opts.vel?.y ?? 0,
    };
    this.gravity = opts.gravity ?? 0;

    this.ctmax = opts.ctmax ?? 50;
    this.ct = this.ctmax;

    this.scmin = opts.scmin ?? 1;
    this.scmax = opts.scmax ?? 1;
    this.scale = this.scmax;

    this.alpha = Array.isArray(opts.alpha)
      ? [opts.alpha[0], opts.alpha[1]]
      : [1, 0];
    this.opacity = this.alpha[0];

    this.vr = opts.vr ?? 0;
    this.vrx = opts.vrx ?? 0;
    this.selfRotation = opts.selfRotation ?? 0;
    this.valrx = opts.valrx ?? 0;

    this.color = Array.isArray(opts.color)
      ? [opts.color[0], opts.color[1], opts.color[2]]
      : [1, 1, 1];
    this.order = opts.order ?? 90000;
  }

  setSpriteAnimation(frames, speed, repeat = true) {
    if (!this.animator) {
      this.animator = new SpriteAnimator();
    }
    this.animator.addAnim('rotatefadeoutspparticle_anim', frames, speed);
    this.animator.setRepeating(repeat);
    this.animator.playAnim('rotatefadeoutspparticle_anim');
    const first = this.animator.getCurrentSprite();
    if (first) this.spritePath = first;
  }

  set_sprite_animation(frames, speed, repeat = true) {
    this.setSpriteAnimation(frames, speed, repeat);
  }

  setCtmax(val) {
    this.ct = this.ctmax = val;
  }

  set_ctmax(val) {
    this.setCtmax(val);
  }

  setSelfRotation(val) {
    this.selfRotation = val;
  }

  set_self_rotation(val) {
    this.setSelfRotation(val);
  }

  setVrx(val) {
    this.vrx = val;
  }

  set_vrx(val) {
    this.setVrx(val);
  }

  setColor(r, g, b) {
    if (typeof r === 'object' && r !== null) {
      this.color[0] = r.x ?? r[0] ?? 1;
      this.color[1] = r.y ?? r[1] ?? 1;
      this.color[2] = r.z ?? r[2] ?? 1;
    } else {
      this.color[0] = r;
      this.color[1] = g;
      this.color[2] = b;
    }
  }

  set_color(r, g, b) {
    this.setColor(r, g, b);
  }

  setScale(val) {
    this.scale = val;
  }

  set_scale(val) {
    this.setScale(val);
  }

  update(_context) {
    const dtScale = Util.dt_scale;
    const pct = this.ctmax > 0 ? this.ct / this.ctmax : 0;
    this.ct -= dtScale;
    this.opacity = lerp(this.alpha[0], this.alpha[1], 1 - pct);
    this.selfRotation += this.vr * dtScale;
    this.valrx += this.vrx;
    this.scale = lerp(this.scmin, this.scmax, pct);
    this.vel.y -= this.gravity * dtScale;
    this.pos.x += this.vel.x * dtScale;
    this.pos.y += this.vel.y * dtScale;

    if (this.animator) {
      this.animator.update(dtScale, false);
      const frame = this.animator.getCurrentSprite();
      if (frame) this.spritePath = frame;
    }
  }

  i_update(context) {
    this.update(context);
  }

  shouldRemove(_context) {
    return this.ct <= 0;
  }

  should_remove(context) {
    return this.shouldRemove(context);
  }

  doRemove(_context) {}

  do_remove(context) {
    this.doRemove(context);
  }

  render(renderer) {
    if (!this.spritePath || this.opacity <= 0.002) return;
    renderer.drawSprite({
      imgPath: this.spritePath,
      pos: this.pos,
      eulerDeg: [this.valrx, 0, this.selfRotation],
      scale: [this.scale, this.scale, this.scale],
      color: [this.color[0], this.color[1], this.color[2], Math.max(0, Math.min(1, this.opacity))],
      order: this.order,
    });
  }
}

export class SPParticleSystem {
  constructor() {
    this._particles = [];
    this._toAdd = [];
    this._toRemove = [];
  }

  addParticle(p) {
    if (p) this._toAdd.push(p);
  }

  add_particle(p) {
    this.addParticle(p);
  }

  update(context = null) {
    if (this._toAdd.length > 0) {
      for (let i = 0; i < this._toAdd.length; i++) {
        this._particles.push(this._toAdd[i]);
      }
      this._toAdd.length = 0;
    }

    for (let i = 0; i < this._particles.length; i++) {
      const p = this._particles[i];
      if (p.update) p.update(context);
      else if (p.i_update) p.i_update(context);

      const remove = p.shouldRemove ? p.shouldRemove(context) : (p.should_remove ? p.should_remove(context) : false);
      if (remove) {
        if (p.doRemove) p.doRemove(context);
        else if (p.do_remove) p.do_remove(context);
        this._toRemove.push(p);
      }
    }

    if (this._toRemove.length > 0) {
      for (let i = 0; i < this._toRemove.length; i++) {
        const idx = this._particles.indexOf(this._toRemove[i]);
        if (idx !== -1) this._particles.splice(idx, 1);
      }
      this._toRemove.length = 0;
    }
  }

  i_update(context = null) {
    this.update(context);
  }

  render(renderer) {
    for (let i = 0; i < this._particles.length; i++) {
      const p = this._particles[i];
      if (p.render) p.render(renderer);
    }
  }

  clear() {
    for (let i = 0; i < this._particles.length; i++) {
      const p = this._particles[i];
      if (p.doRemove) p.doRemove(null);
      else if (p.do_remove) p.do_remove(null);
    }
    this._particles.length = 0;
    this._toAdd.length = 0;
    this._toRemove.length = 0;
  }

  getCount() {
    return this._particles.length + this._toAdd.length;
  }
}

export default SPParticleSystem;
