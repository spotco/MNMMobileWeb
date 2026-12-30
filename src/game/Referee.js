/**
 * Port of Assets/Scripts/Referee.cs
 * Top and bottom sideline referees that retrieve out-of-bounds balls
 * and toss stationary loose balls back into play.
 */

import { CommentaryEvent } from '../Constants.js';
import { BobDirection } from '../core/BobDirection.js';
import { Util } from '../Util.js';

export const RefereeMode = Object.freeze({
  Top: 'Top',
  Bottom: 'Bottom',
});

const CHARACTER_LAYER_BASE = 150000;
const SHADOW_ORDER = 500;

const REF_BODY_SPRITE = 'img/Sprites/_Character/Refbody.png';
const REF_ARM_SPRITE = 'img/Sprites/_Character/Refarm.png';
const SHADOW_SPRITE = 'img/Data/blob_shadow.png';

function toVec3(arr) {
  if (!arr) return { x: 0, y: 0, z: 0 };
  return { x: arr[0] || 0, y: arr[1] || 0, z: arr[2] || 0 };
}

export class Referee {
  constructor(main) {
    this.main = main;
    const field = main.sceneData.field;

    this._center = toVec3(field.refCenter);
    this._left_goal_line = toVec3(field.refLeftGoalLine);
    this._right_goal_line = toVec3(field.refRightGoalLine);
    this._top_base = toVec3(field.refTopBase);
    this._bottom_base = toVec3(field.refBottomBase);
    this._refGameBounds = main.sceneData.bounds.refGameBounds;

    this._self_mode = RefereeMode.Top;
    this._basepos = { ...this._top_base };
    this.pos = { ...this._top_base };
    this._movespeed = 8.0;
    this._notice_particle_delay_ct = 0;

    this._bodyBob = new BobDirection({
      vtMin: 0.115,
      vtMax: 0.115,
      xMin: -4,
      xMax: 4,
      local: true,
      enabled: true,
    });
    this._armBob = new BobDirection({
      vtMin: 0.15,
      vtMax: 0.15,
      xMin: -5,
      xMax: 5,
      local: true,
      enabled: true,
    });
  }

  sim_initialize(mode) {
    this._self_mode = mode;
    if (this._self_mode === RefereeMode.Bottom) {
      this._basepos = { ...this._bottom_base };
    } else {
      this._basepos = { ...this._top_base };
    }
    this.pos = { ...this._basepos };
    this._movespeed = 8.0;
    this._notice_particle_delay_ct = 0;
  }

  fixedUpdate() {
    const ph = this.main.pauseHelper || null;
    this._bodyBob.update(Util.dt_scale, ph);
    this._armBob.update(Util.dt_scale, ph);
  }

  sim_update() {
    const lc = this.main.levelController;
    if (!lc) return;

    let do_possibly_spawn_notice_particle = false;
    const current_ball_pos = lc.currentBallPosition();
    let target_pos = { x: this.pos.x, y: this.pos.y, z: this.pos.z };

    if (Util.vecLen(current_ball_pos) !== 0) {
      if (!Util.boxContainsPoint(this._refGameBounds, current_ball_pos)) {
        if (this._self_mode === RefereeMode.Bottom && current_ball_pos.y < this._center.y) {
          target_pos = { x: current_ball_pos.x, y: current_ball_pos.y, z: current_ball_pos.z || 0 };
          do_possibly_spawn_notice_particle = true;
        } else if (this._self_mode === RefereeMode.Top && current_ball_pos.y > this._center.y) {
          target_pos = { x: current_ball_pos.x, y: current_ball_pos.y, z: current_ball_pos.z || 0 };
          do_possibly_spawn_notice_particle = true;
        } else {
          target_pos = { x: current_ball_pos.x, y: this._basepos.y, z: this._basepos.z };
          this._notice_particle_delay_ct = 0;
        }
      } else {
        target_pos = {
          x: current_ball_pos.x,
          y: this._basepos.y + (this._self_mode === RefereeMode.Top ? 40 : -40),
          z: this._basepos.z,
        };
        this._notice_particle_delay_ct = 0;
      }
    } else {
      this._notice_particle_delay_ct = 0;
    }

    if (do_possibly_spawn_notice_particle) {
      this._notice_particle_delay_ct -= 1;
      if (this._notice_particle_delay_ct <= 0) {
        lc.m_commentaryManager?.notify_event(CommentaryEvent.OutOfBounds);
        lc.ref_notice_particle_at({
          x: this.pos.x,
          y: this.pos.y + 120,
          z: this.pos.z,
        });
        this._notice_particle_delay_ct = 150;
      }
    }

    const speed = this._movespeed * Util.dt_scale;
    const delta = Util.vecSub(target_pos, this.pos);
    const deltaMag = Util.vecLen(delta);
    if (deltaMag < speed) {
      this.pos.x = target_pos.x;
      this.pos.y = target_pos.y;
      this.pos.z = target_pos.z;
    } else {
      const step = Util.vecScale(Util.vecNorm(delta), speed);
      this.pos.x += step.x;
      this.pos.y += step.y;
      this.pos.z += step.z;
    }

    for (let i = 0; i < lc.m_looseBalls.length; i++) {
      const itr = lc.m_looseBalls[i];
      const dist = Util.vecDist(itr.pos, this.pos);
      const velMag = Math.hypot(itr._vel.x, itr._vel.y);
      if (dist < 40 && velMag < 0.1) {
        itr._vz = 3;
        itr._z = 0;
        this.main.audioController?.PlayEffect('sfx_throw');

        let dir;
        if (this._self_mode === RefereeMode.Top) {
          if (itr.pos.x < this._left_goal_line.x) {
            dir = Util.vecNorm({ x: 1, y: Util.randRange(-0.15, 0), z: 0 });
          } else if (itr.pos.x > this._right_goal_line.x) {
            dir = Util.vecNorm({ x: -1, y: Util.randRange(-0.15, 0), z: 0 });
          } else {
            dir = Util.vecNorm({ x: Util.randRange(-1, 1), y: -1, z: 0 });
          }
        } else {
          if (itr.pos.x < this._left_goal_line.x) {
            dir = Util.vecNorm({ x: 1, y: Util.randRange(0, 0.15), z: 0 });
          } else if (itr.pos.x > this._right_goal_line.x) {
            dir = Util.vecNorm({ x: -1, y: Util.randRange(0, 0.15), z: 0 });
          } else {
            dir = Util.vecNorm({ x: Util.randRange(-1, 1), y: 1, z: 0 });
          }
        }
        itr._vel.x = dir.x * 4;
        itr._vel.y = dir.y * 4;
      }
    }
  }

  render(renderer) {
    const baseOrder = CHARACTER_LAYER_BASE + Math.floor(-this.pos.y * 100);

    // Shadow
    renderer.drawSprite({
      imgPath: SHADOW_SPRITE,
      pos: { x: this.pos.x - 2.2, y: this.pos.y - 35, z: 0 },
      eulerDeg: [0, 0, 0],
      scale: [50, 18, 1],
      color: [1, 1, 1, 0.49],
      order: SHADOW_ORDER,
    });

    // Body
    renderer.drawSprite({
      imgPath: REF_BODY_SPRITE,
      pos: {
        x: this.pos.x - 5.1,
        y: this.pos.y + 13.5 + this._bodyBob.getOffsetY(),
        z: this.pos.z,
      },
      eulerDeg: [-25, 0, 0],
      scale: [50, 50, 1],
      color: [1, 1, 1, 1],
      order: baseOrder,
    });

    // Arm
    renderer.drawSprite({
      imgPath: REF_ARM_SPRITE,
      pos: {
        x: this.pos.x + 13.8,
        y: this.pos.y + 43.2 + this._armBob.getOffsetY(),
        z: this.pos.z,
      },
      eulerDeg: [-25, 0, 0],
      scale: [50, 50, 1],
      color: [1, 1, 1, 1],
      order: baseOrder + 1,
    });
  }
}

export default Referee;
