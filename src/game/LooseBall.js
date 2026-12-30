/**
 * Port of Assets/Scripts/LooseBall.cs
 * Bouncing 3D ball physics, bounds rebound, pickup detection, and trail particle emission.
 */

import { PauseFlags } from '../Constants.js';
import { SpriteAnimator } from '../core/SpriteAnimator.js';
import { SpriteResourceDB } from '../core/SpriteResourceDB.js';
import { Util } from '../Util.js';

const CHARACTER_LAYER_BASE = 150000;
const SHADOW_ORDER = 500;
const SHADOW_SPRITE = 'img/Data/blob_shadow.png';

export class LooseBall {
  constructor(main) {
    this.main = main;
    this.pos = { x: 0, y: 0, z: 0 };
    this._vel = { x: 0, y: 0 };
    this._z = 0;
    this._vz = 0;
    this._initial_uncatchable_ct = 20;
    this._particle_emit_ct = 0;
    this.radius = 20;

    this._animator = new SpriteAnimator();
    this._animator.add_anim('ball', SpriteResourceDB.get_ball_anim(), 5);
    this._animator.play_anim('ball');
  }

  sim_initialize(position, vel) {
    this.pos = {
      x: position.x || 0,
      y: position.y || 0,
      z: 0,
    };
    const vx = vel?.x || 0;
    const vy = vel?.y || 0;
    this._vel = { x: vx, y: vy };
    this._z = 0;
    const velMag = Math.hypot(vx, vy);
    this._vz = Math.min(velMag * 0.25, 15);
    this._initial_uncatchable_ct = 20;
    this._particle_emit_ct = 0;
    this._animator.play_anim('ball');
  }

  getBallVisualWorldPos() {
    return {
      x: this.pos.x,
      y: this.pos.y,
      z: (-this._z - 5) * 2,
    };
  }

  fixedUpdate() {
    const isTimeout = this.main.isPaused(PauseFlags.TimeOut);
    this._animator.update(Util.dt_scale, isTimeout);
  }

  sim_update() {
    const lc = this.main.levelController;
    if (!lc) return;

    const preX = this.pos.x;
    const preY = this.pos.y;

    this.pos.x += this._vel.x * Util.dt_scale;
    this.pos.y += this._vel.y * Util.dt_scale;

    if (lc.m_ballBounds && !Util.boxContainsPoint(lc.m_ballBounds, this.pos)) {
      this.pos.x = preX;
      this.pos.y = preY;
      this._vel.x *= -0.15;
      this._vel.y *= -0.15;
    }

    this._vz -= 0.05 * Util.dt_scale;
    this._z += this._vz;
    if (this._z <= 0) {
      this._z = 0;
      this._vz = Math.abs(this._vz) * 0.5;
      this._vel.x *= 0.5;
      this._vel.y *= 0.5;
    }

    this._initial_uncatchable_ct -= Util.dt_scale;
    if (this._initial_uncatchable_ct <= 0 && this._z < 50) {
      for (let i = 0; i < lc.m_playerTeamFootballers.length; i++) {
        const itr = lc.m_playerTeamFootballers[i];
        if (itr.can_pickup_ball() && itr.collider_contains(this)) {
          lc.PickupLooseBall(this, itr);
          this.main.audioController?.PlayEffect('sfx_pickup');
          return;
        }
      }
      for (let i = 0; i < lc.m_enemyTeamFootballers.length; i++) {
        const itr = lc.m_enemyTeamFootballers[i];
        if (itr.can_pickup_ball() && itr.collider_contains(this)) {
          lc.PickupLooseBall(this, itr);
          this.main.audioController?.PlayEffect('sfx_pickup');
          return;
        }
      }
    }

    if (this._z > 1) {
      this._particle_emit_ct -= 1;
      if (this._particle_emit_ct <= 0) {
        const rotDeg = Util.rad2deg * Math.atan2(this._vel.y, this._vel.x);
        lc.ball_move_particle_at(this.getBallVisualWorldPos(), rotDeg);
        const spd3 = Math.hypot(this._vel.x, this._vel.y, this._vz);
        this._particle_emit_ct = Util.y_for_point_of_2pt_line(
          { x: 8, y: 1 },
          { x: 2, y: 5 },
          spd3
        );
      }
    }
  }

  render(renderer) {
    // Shadow
    renderer.drawSprite({
      imgPath: SHADOW_SPRITE,
      pos: { x: this.pos.x, y: this.pos.y - 13.8, z: 0 },
      eulerDeg: [-25, 0, 0],
      scale: [25, 15, 1],
      color: [1, 1, 1, 0.49],
      order: SHADOW_ORDER,
    });

    // Ball sprite
    const spritePath = this._animator.getCurrentSprite() || 'img/Resources/Ball/Ball__000.png';
    renderer.drawSprite({
      imgPath: spritePath,
      pos: this.getBallVisualWorldPos(),
      eulerDeg: [-25, 0, 0],
      scale: [50, 50, 1],
      color: [1, 1, 1, 1],
      order: CHARACTER_LAYER_BASE + Math.floor(-this.pos.y * 100) + 1,
    });
  }
}

export default LooseBall;
