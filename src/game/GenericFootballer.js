/**
 * Port of Assets/Scripts/GenericFootballer.cs
 * Handles footballer movement, 3D Bezier aiming/throwing, desktop WASD steering,
 * bumping/stunning/fumbling physics, timeout commands, and rendering.
 */

import { CommentaryEvent, PauseFlags, Team } from '../Constants.js';
import { SpriteAnimator } from '../core/SpriteAnimator.js';
import { FootballerAnimResource } from '../core/SpriteResourceDB.js';
import { Util } from '../Util.js';

export const GenericFootballerMode = Object.freeze({
  Idle: 'Idle',
  CommandMoving: 'CommandMoving',
  CatchWait: 'CatchWait',
  Stunned: 'Stunned',
  PlayerTeamHasBall: 'PlayerTeamHasBall',
  MoveBackIntoBounds: 'MoveBackIntoBounds',
});

const CHARACTER_LAYER_BASE = 150000;
const SHADOW_ORDER = 500;
const SHADOW_SPRITE = 'img/Data/blob_shadow.png';
const AIM_RETICLE_SPRITE = 'img/Sprites/_UI/aim_reticle.png';
const MAX_BUMP_SPEED = 5.5;
const MIN_BUMP_SPEED = 2.0;
const FACING_FLIP_COOLDOWN_TICKS = 12;
const PLAYABLE_PAD_X = 60;
const PLAYABLE_PAD_Y = 30;

let __alloct = 0;

export class GenericFootballer {
  constructor(main) {
    this.main = main;
    this.pos = { x: 0, y: 0, z: 0 };
    this.radius = 40;
    this.bot = null;

    this._id = 0;
    this._current_mode = GenericFootballerMode.Idle;
    this._waitdelay = 0;

    this._select_reticule_theta = 0;
    this._select_reticule_target_alpha = 0;
    this._reticuleAlpha = 0;
    this._reticuleScale = 200;
    this._reticuleColor = [1, 1, 1];
    this._selected_ct = 0;
    this._sortingOrder = CHARACTER_LAYER_BASE;

    this._facingSign = 1;
    this._facingFlipCooldown = 0;
    this._hopY = 0;

    this._animator = null;
    this._throw_charge_ct = 0;
    this._ball_charging = false;

    this._stunned_vel = { x: 0, y: 0, z: 0 };
    this._stunned_mode_ct = 0;
    this._stunned_upwards_vel = 0;
    this._cannot_stun_ct = 0;

    this._is_timeout = false;
    this._command_move_to_point = { x: 0, y: 0 };
    this._has_command_move_to_point = false;
    this._playerCommandHoldCt = 0;
    this._aiVel = { x: 0, y: 0 };

    this._last_pos = { x: 0, y: 0 };
    this._calc_vel = { x: 0, y: 0 };
  }

  sim_initialize(anims) {
    this._id = ++__alloct;
    this._current_mode = GenericFootballerMode.Idle;
    this._reticuleAlpha = 0;
    this.set_select_reticule_alpha(0);
    this._throw_charge_ct = 0;
    this._ball_charging = false;
    this._waitdelay = 0;
    this._stunned_vel = { x: 0, y: 0, z: 0 };
    this._stunned_mode_ct = 0;
    this._stunned_upwards_vel = 0;
    this._cannot_stun_ct = 0;
    this._hopY = 0;
    this._has_command_move_to_point = false;
    this._is_timeout = false;
    this._playerCommandHoldCt = 0;
    this._aiVel = { x: 0, y: 0 };
    this._aiSettled = false;
    this._facingFlipCooldown = 0;
    this._last_pos = { x: this.pos.x, y: this.pos.y };
    this._calc_vel = { x: 0, y: 0 };

    this._animator = new SpriteAnimator();
    if (anims) {
      anims.animations_add_to_animator(this._animator);
    }
    this._animator.play_anim(FootballerAnimResource.ANIM_IDLE);
  }

  set_wait_delay(tar) {
    this._waitdelay = tar;
    this._current_mode = GenericFootballerMode.CatchWait;
  }

  set_select_reticule_alpha(tar) {
    this._select_reticule_target_alpha = tar;
  }

  force_play_animation(anim) {
    if (this._animator) {
      this._animator.play_anim(anim);
    }
  }

  force_facing_direction(to_right) {
    this._facingSign = to_right ? 1 : -1;
    this._facingFlipCooldown = 0;
  }

  set_facing_smooth(sign, force = false) {
    const nextSign = sign >= 0 ? 1 : -1;
    if (nextSign === this._facingSign) return;
    if (!force && this._facingFlipCooldown > 0) return;
    this._facingSign = nextSign;
    this._facingFlipCooldown = FACING_FLIP_COOLDOWN_TICKS;
  }

  sync_last_pos() {
    this._last_pos.x = this.pos.x;
    this._last_pos.y = this.pos.y;
    this._calc_vel.x = 0;
    this._calc_vel.y = 0;
  }

  _getPlayableBounds(lc) {
    const gb = lc?.m_gameBounds || {
      minX: -1617,
      maxX: 1614,
      minY: -775,
      maxY: 62,
    };
    const mb = lc?.m_minGameBounds || {
      minX: -1283,
      maxX: 1228,
      minY: -733,
      maxY: 1,
    };
    return {
      minX: Math.max(gb.minX, mb.minX - PLAYABLE_PAD_X),
      maxX: Math.min(gb.maxX, mb.maxX + PLAYABLE_PAD_X),
      minY: Math.max(gb.minY, mb.minY - PLAYABLE_PAD_Y),
      maxY: Math.min(gb.maxY, mb.maxY + PLAYABLE_PAD_Y),
    };
  }

  _containStunnedInBounds(lc) {
    const pb = this._getPlayableBounds(lc);
    if (this.pos.x < pb.minX) {
      this.pos.x = pb.minX;
      if (this._stunned_vel.x < 0) this._stunned_vel.x = -this._stunned_vel.x * 0.45;
    } else if (this.pos.x > pb.maxX) {
      this.pos.x = pb.maxX;
      if (this._stunned_vel.x > 0) this._stunned_vel.x = -this._stunned_vel.x * 0.45;
    }
    if (this.pos.y < pb.minY) {
      this.pos.y = pb.minY;
      if (this._stunned_vel.y < 0) this._stunned_vel.y = -this._stunned_vel.y * 0.45;
    } else if (this.pos.y > pb.maxY) {
      this.pos.y = pb.maxY;
      if (this._stunned_vel.y > 0) this._stunned_vel.y = -this._stunned_vel.y * 0.45;
    }
  }

  _clampInPlayableBounds(lc) {
    const pb = this._getPlayableBounds(lc);
    if (this.pos.x < pb.minX) this.pos.x = pb.minX;
    else if (this.pos.x > pb.maxX) this.pos.x = pb.maxX;
    if (this.pos.y < pb.minY) this.pos.y = pb.minY;
    else if (this.pos.y > pb.maxY) this.pos.y = pb.maxY;
  }

  sim_update_image() {
    if (!this._animator) return;
    const lc = this.main.levelController;
    if (this._current_mode === GenericFootballerMode.Stunned) {
      this._animator.play_anim(FootballerAnimResource.ANIM_HURT);
    } else if (lc && lc.footballer_has_ball(this)) {
      if (this._ball_charging) {
        this._animator.play_anim(FootballerAnimResource.ANIM_HOLD);
      } else {
        this._animator.play_anim(FootballerAnimResource.ANIM_RUN_BALL);
      }
    } else {
      const velMag = Math.hypot(this._calc_vel.x, this._calc_vel.y);
      if (velMag > 0.25) {
        this._animator.play_anim(FootballerAnimResource.ANIM_RUN);
      } else {
        this._animator.play_anim(FootballerAnimResource.ANIM_IDLE);
      }
    }
  }

  fixedUpdate() {
    const isTimeoutPaused = this.main.isPaused(PauseFlags.TimeOut);
    if (this._animator) {
      this._animator.update(Util.dt_scale, isTimeoutPaused);
    }

    this._sortingOrder = CHARACTER_LAYER_BASE + Math.floor(-this.pos.y * 100);

    const lc = this.main.levelController;
    let reticule_anim_speed = 0.5;
    let reticule_scale = 200;
    let r = 1;
    let g = 1;
    let b = 1;

    if (lc && lc.footballer_has_ball(this) && !this._is_timeout) {
      if (this._ball_charging || lc._control_manager?.isThrowAimArmed()) {
        reticule_anim_speed = -2.2;
        reticule_scale = 300;
        r = 1.0;
        g = 0.84;
        b = 0.16;
      } else {
        reticule_anim_speed = -1.3;
        reticule_scale = 270;
        r = 0.25;
        g = 0.86;
        b = 0.25;
      }
    } else if (lc && lc.m_timeoutSelectedFootballer === this) {
      reticule_anim_speed = 1.5;
      reticule_scale = 270;
    } else if (this._selected_ct > 0) {
      reticule_anim_speed = 1.5;
      reticule_scale = 230;
    }

    this._reticuleColor[0] = r;
    this._reticuleColor[1] = g;
    this._reticuleColor[2] = b;
    this._selected_ct -= Util.dt_scale;

    this._select_reticule_theta += reticule_anim_speed * Util.dt_scale;
    this._reticuleAlpha = Util.drpt(
      this._reticuleAlpha,
      this._select_reticule_target_alpha,
      1 / 4.0
    );
    this._reticuleScale = reticule_scale;
  }

  sim_update() {
    if (this._facingFlipCooldown > 0) {
      this._facingFlipCooldown = Math.max(0, this._facingFlipCooldown - Util.dt_scale);
    }
    this.sim_update_image();
    const lc = this.main.levelController;
    if (lc && lc.get_footballer_team(this) === Team.PlayerTeam) {
      this._playerteam_sim_update();
    } else {
      this._enemyteam_sim_update();
    }
    if (lc) {
      this._clampInPlayableBounds(lc);
    }
    this._update_calculated_velocity();
    this.sim_update_bump();
  }

  _enemyteam_sim_update() {
    const lc = this.main.levelController;
    if (this._current_mode === GenericFootballerMode.Stunned) {
      this._stunned_vel.x = Util.drpt(this._stunned_vel.x, 0, 0.01);
      this._stunned_vel.y = Util.drpt(this._stunned_vel.y, 0, 0.01);
      this.pos.x += this._stunned_vel.x * Util.dt_scale;
      this.pos.y += this._stunned_vel.y * Util.dt_scale;
      if (lc) this._containStunnedInBounds(lc);
      this._stunned_mode_ct -= Util.dt_scale;
      if (this._stunned_mode_ct <= 0) {
        this._current_mode = GenericFootballerMode.Idle;
      }
    }

    if (this.bot && this.bot.Steering) {
      const vx = this.bot.Steering.CurrentVelocity.x;
      if (vx > 32.0) {
        this.set_facing_smooth(1);
      } else if (vx < -32.0) {
        this.set_facing_smooth(-1);
      }
    }
  }

  _playerteam_sim_update() {
    const lc = this.main.levelController;
    if (!lc) return;

    if (lc.footballer_has_ball(this)) {
      this.set_select_reticule_alpha(0.5);
    } else {
      this.set_select_reticule_alpha(0.0);
    }

    const lastX = this.pos.x;

    if (!Util.boxContainsPoint(lc.m_gameBounds, this.pos) && this._stunned_mode_ct <= 0) {
      this._current_mode = GenericFootballerMode.MoveBackIntoBounds;
    } else if (lc.footballer_has_ball(this)) {
      this._current_mode = GenericFootballerMode.PlayerTeamHasBall;
    } else if (this._stunned_mode_ct > 0) {
      this._current_mode = GenericFootballerMode.Stunned;
    } else if (this._waitdelay > 0) {
      this._current_mode = GenericFootballerMode.CatchWait;
    } else if (this._has_command_move_to_point) {
      this._current_mode = GenericFootballerMode.CommandMoving;
    } else {
      this._current_mode = GenericFootballerMode.Idle;
    }

    let aimDirX = 0;

    if (this._current_mode === GenericFootballerMode.MoveBackIntoBounds) {
      const closest = Util.boxClosestPoint(lc.m_minGameBounds, this.pos);
      const tar_pos = { x: closest.x, y: closest.y, z: 0 };
      const speed = this.get_move_speed();
      const delta = Util.vecSub(tar_pos, this.pos);
      const deltaMag = Util.vecLen(delta);
      if (deltaMag < speed) {
        this.pos.x = tar_pos.x;
        this.pos.y = tar_pos.y;
      } else {
        const step = Util.vecScale(Util.vecNorm(delta), speed);
        this.pos.x += step.x;
        this.pos.y += step.y;
      }

      if (Util.boxContainsPoint(lc.m_gameBounds, this.pos)) {
        this._current_mode = this._has_command_move_to_point
          ? GenericFootballerMode.CommandMoving
          : GenericFootballerMode.Idle;
      }
    } else if (this._current_mode === GenericFootballerMode.Stunned) {
      lc.m_pathRenderer.clear_path(this._id);
      this._stunned_vel.x = Util.drpt(this._stunned_vel.x, 0, 0.01);
      this._stunned_vel.y = Util.drpt(this._stunned_vel.y, 0, 0.01);
      this.pos.x += this._stunned_vel.x * Util.dt_scale;
      this.pos.y += this._stunned_vel.y * Util.dt_scale;
      this._containStunnedInBounds(lc);
      this._stunned_mode_ct -= Util.dt_scale;
      if (this._stunned_mode_ct <= 0) {
        this._current_mode = this._has_command_move_to_point
          ? GenericFootballerMode.CommandMoving
          : GenericFootballerMode.Idle;
      }
    } else if (this._current_mode === GenericFootballerMode.CatchWait) {
      this._waitdelay -= Util.dt_scale;
      if (this._waitdelay < 0) {
        this._current_mode = GenericFootballerMode.Idle;
      }
    } else if (this._current_mode === GenericFootballerMode.PlayerTeamHasBall) {
      lc.m_pathRenderer.clear_path(this._id);

      const cm = lc._control_manager;
      const touchPt = cm._last_world_touch_point;
      const delta = Util.vecSub(touchPt, this.pos);
      const mag = Util.vecLen(delta);
      const dir = Util.vecNorm(delta);
      aimDirX = dir.x;

      const ball_action = cm._this_touch_is_double_tap;
      const dist = Util.vecDist(touchPt, this.pos);

      if (ball_action && cm._is_touch_down) {
        this._ball_charging = true;
        this._throw_charge_ct = Util.clamp(
          Math.min(this._throw_charge_ct + Util.dt_scale * 10.0, mag),
          0,
          700
        );

        const p0 = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
        const p3 = Util.vecAdd(p0, Util.vecScale(dir, this._throw_charge_ct));
        const p1 = {
          x: Util.lerp(p0.x, p3.x, 0.25),
          y: Util.lerp(p0.y, p3.y, 0.25),
          z: -150,
        };
        const p2 = {
          x: Util.lerp(p0.x, p3.x, 0.75),
          y: Util.lerp(p0.y, p3.y, 0.75),
          z: -150,
        };

        const pts = [];
        for (let t = 0; t < 1.0; t += 0.125) {
          pts.push(Util.bezier_val_for_t(p0, p1, p2, p3, t));
        }
        pts.push(p3);
        lc.m_pathRenderer.id_draw_path(this._id, this.pos, pts);
      } else if (cm._this_frame_touch_ended && this._ball_charging) {
        if (this._throw_charge_ct > 100) {
          this.throw_ball(dir, this._throw_charge_ct);
        } else if (cm._this_touch_was_armed_throw && (this._throw_charge_ct > 35 || dist > 90)) {
          this.throw_ball(dir, Math.max(100, this._throw_charge_ct));
        } else if (dist > 200) {
          this.throw_ball(dir, 100);
        }
        this._ball_charging = false;
        this._throw_charge_ct = 0;
        cm.setThrowAimArmed(false);
        cm._this_touch_was_armed_throw = false;
      } else {
        this._ball_charging = false;

        // Desktop WASD / Arrow steering when holding the ball and not charging
        const keysDown = this.main.inputState?.keysDown;
        let kx = 0;
        let ky = 0;
        if (keysDown) {
          if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) kx -= 1;
          if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) kx += 1;
          if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) ky += 1;
          if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) ky -= 1;
        }

        if (kx !== 0 || ky !== 0) {
          this._has_command_move_to_point = false;
          const kLen = Math.hypot(kx, ky);
          const speed = this.get_move_speed() * Util.dt_scale;
          const nextX = this.pos.x + (kx / kLen) * speed;
          const nextY = this.pos.y + (ky / kLen) * speed;
          const clamped = Util.boxClosestPoint(lc.m_gameBounds, { x: nextX, y: nextY });
          this.pos.x = clamped.x;
          this.pos.y = clamped.y;
        } else {
          if (cm._this_frame_touch_ended) {
            const clicked_footballer = lc.IsPointTouchFootballer(
              touchPt,
              lc.m_playerTeamFootballers
            );
            if (clicked_footballer == null) {
              this.CommandMoveTo(touchPt);
            }
          }
          this._command_moving_action();
        }
      }
    } else if (this._current_mode === GenericFootballerMode.CommandMoving) {
      this._command_moving_action();
    }

    // Update facing direction
    if (lc.footballer_has_ball(this) && this._ball_charging) {
      if (Math.abs(aimDirX) > 0.01) {
        this._facingSign = aimDirX >= 0 ? 1 : -1;
      } else {
        this._facingSign = lc._control_manager._scroll_avg_vel.x >= 0 ? 1 : -1;
      }
    } else if (this.pos.x - lastX > 0.25) {
      this._facingSign = 1;
    } else if (this.pos.x - lastX < -0.25) {
      this._facingSign = -1;
    }
  }

  _command_moving_action() {
    if (!this._has_command_move_to_point) return;
    const speed = this.get_move_speed() * Util.dt_scale;
    const dx = this._command_move_to_point.x - this.pos.x;
    const dy = this._command_move_to_point.y - this.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= speed) {
      this.pos.x = this._command_move_to_point.x;
      this.pos.y = this._command_move_to_point.y;
      this._current_mode = GenericFootballerMode.Idle;
      this._has_command_move_to_point = false;
      this._playerCommandHoldCt = 45;
    } else {
      this.pos.x += (dx / dist) * speed;
      this.pos.y += (dy / dist) * speed;
    }
  }

  throw_ball(dir, charge_ct) {
    const lc = this.main.levelController;
    if (!lc) return;
    const vel = Util.clamp((charge_ct / 2000.0) * 10 + 6, 6, 18);
    lc.m_commentaryManager?.notify_tutorial_pass_thrown();
    this.main.audioController?.PlayEffect('sfx_throw');
    lc.CreateLooseBall(
      { x: this.pos.x, y: this.pos.y },
      { x: dir.x * vel, y: dir.y * vel }
    );

    const pIdx = lc.m_playerTeamFootballersWithBall.indexOf(this);
    if (pIdx !== -1) lc.m_playerTeamFootballersWithBall.splice(pIdx, 1);
    const eIdx = lc.m_enemyTeamFootballersWithBall.indexOf(this);
    if (eIdx !== -1) lc.m_enemyTeamFootballersWithBall.splice(eIdx, 1);

    if (
      lc.get_footballer_team(this) === Team.PlayerTeam &&
      dir.x > 0.7 &&
      this.pos.x > 950
    ) {
      lc.m_commentaryManager?.notify_event(CommentaryEvent.ShotOnGoal, true);
    }
  }

  get_move_speed() {
    return 3.5;
  }

  get_move_speed_active() {
    return 2.5;
  }

  sim_update_bump() {
    const lc = this.main.levelController;
    if (!lc) return;

    this._cannot_stun_ct -= Util.dt_scale;
    for (let i = 0; i < lc.m_playerTeamFootballers.length; i++) {
      const itr = lc.m_playerTeamFootballers[i];
      if (itr !== this) this._check_bump_with_target(itr);
    }
    for (let i = 0; i < lc.m_enemyTeamFootballers.length; i++) {
      const itr = lc.m_enemyTeamFootballers[i];
      if (itr !== this) this._check_bump_with_target(itr);
    }

    this._stunned_upwards_vel -= 0.085 * Util.dt_scale;
    this._hopY += this._stunned_upwards_vel;
    if (this._hopY <= 0) {
      this._hopY = 0;
      this._stunned_upwards_vel = Math.abs(this._stunned_upwards_vel) * 0.5;
    }
  }

  _check_bump_with_target(tar) {
    const mySpeed = Math.hypot(this._calc_vel.x, this._calc_vel.y);
    if (this.collider_contains(tar) && mySpeed > 0) {
      const lc = this.main.levelController;
      const calc_vel_dir = {
        x: this._calc_vel.x / mySpeed,
        y: this._calc_vel.y / mySpeed,
      };
      const tarSpeed = Math.hypot(tar._calc_vel.x, tar._calc_vel.y);
      const mag = Math.max(mySpeed, tarSpeed);
      const bump_vel = {
        x: calc_vel_dir.x * mag,
        y: calc_vel_dir.y * mag,
        z: 0,
      };

      const hit_spot = {
        x: (this.pos.x + tar.pos.x) * 0.5,
        y: (this.pos.y + tar.pos.y) * 0.5,
        z: (this.pos.z + tar.pos.z) * 0.5,
      };

      if (lc.get_footballer_team(this) === Team.PlayerTeam) {
        lc.m_commentaryManager?.notify_event(CommentaryEvent.Block);
      }

      this._apply_bump(
        { x: -bump_vel.x, y: -bump_vel.y, z: 0 },
        hit_spot,
        true
      );
      tar._apply_bump(bump_vel, hit_spot, false);
    }
  }

  _apply_bump(velIn, hit_spot, do_sfx = false) {
    if (
      this._current_mode !== GenericFootballerMode.Stunned &&
      this._cannot_stun_ct <= 0
    ) {
      const lc = this.main.levelController;
      if (do_sfx) {
        this.main.audioController?.PlayEffect('sfx_hit');
      }

      let vel = { x: velIn.x, y: velIn.y, z: 0 };
      let velMag = Math.hypot(vel.x, vel.y);
      if (velMag < 1e-4) {
        vel = { x: Util.randRange(-1, 1), y: Util.randRange(-1, 1), z: 0 };
        velMag = Math.hypot(vel.x, vel.y) || 1;
      }
      if (velMag < MIN_BUMP_SPEED) {
        const s = MIN_BUMP_SPEED / velMag;
        vel.x *= s;
        vel.y *= s;
      } else if (velMag > MAX_BUMP_SPEED) {
        const s = MAX_BUMP_SPEED / velMag;
        vel.x *= s;
        vel.y *= s;
      }
      vel = Util.vecRotateRad(vel, Util.randRange(-1.0, 1.0));

      // Keep immunity strictly longer than stun duration (55) to prevent instant re-stun chains
      this._cannot_stun_ct = Util.randRange(75, 115);
      lc.blood_anim_at(hit_spot, 4);
      lc.collision_particle_at(this.pos);
      this._stunned_vel = vel;
      this._stunned_mode_ct = 55;
      this._current_mode = GenericFootballerMode.Stunned;
      this._stunned_upwards_vel = 1.5;

      if (lc.footballer_has_ball(this)) {
        lc.m_commentaryManager?.notify_event(CommentaryEvent.Fumbled, true);
        const normVel = Util.vecNorm(vel);
        const fumbleVel = Util.vecRotateRad(
          { x: normVel.x * 3.5, y: normVel.y * 3.5, z: 0 },
          Util.randRange(-1.4, 1.4)
        );
        lc.CreateLooseBall(
          { x: this.pos.x, y: this.pos.y },
          { x: fumbleVel.x, y: fumbleVel.y }
        );

        const pIdx = lc.m_playerTeamFootballersWithBall.indexOf(this);
        if (pIdx !== -1) lc.m_playerTeamFootballersWithBall.splice(pIdx, 1);
        const eIdx = lc.m_enemyTeamFootballersWithBall.indexOf(this);
        if (eIdx !== -1) lc.m_enemyTeamFootballersWithBall.splice(eIdx, 1);

        this._ball_charging = false;
        this._throw_charge_ct = 0;
      }

      if (this.bot && typeof this.bot.Msg_Stunned === 'function') {
        this.bot.Msg_Stunned();
      }
    }
  }

  timeout_start() {
    const lc = this.main.levelController;
    this._is_timeout = true;
    lc?.m_pathRenderer.clear_path(this._id);
    if (this._has_command_move_to_point) {
      const tar_pos = {
        x: this._command_move_to_point.x,
        y: this._command_move_to_point.y,
        z: 0,
      };
      lc?.m_pathRenderer.id_draw_path(this._id, this.pos, [tar_pos]);
    }
  }

  timeout_end() {
    this._is_timeout = false;
    this.main.levelController?.m_pathRenderer.clear_path(this._id);
  }

  timeout_update() {
    const lc = this.main.levelController;
    if (!this.can_take_commands()) {
      this.set_select_reticule_alpha(0.0);
    } else if (lc && lc.m_timeoutSelectedFootballer === this) {
      this.set_select_reticule_alpha(0.75);
    } else {
      this.set_select_reticule_alpha(0.25);
    }
  }

  CommandMoveTo(pos) {
    if (!this.can_take_commands()) return;
    this._command_move_to_point = { x: pos.x, y: pos.y };
    this._aiVel.x = 0;
    this._aiVel.y = 0;
    this._playerCommandHoldCt = 45;

    if (this._current_mode !== GenericFootballerMode.Stunned) {
      this._current_mode = GenericFootballerMode.CommandMoving;
    }
    this._has_command_move_to_point = true;

    const lc = this.main.levelController;
    lc?.m_pathRenderer.clear_path(this._id);
    if (this._is_timeout) {
      const tar_pos = {
        x: this._command_move_to_point.x,
        y: this._command_move_to_point.y,
        z: 0,
      };
      lc?.m_pathRenderer.id_draw_path(this._id, this.pos, [tar_pos]);
    }
  }

  ContainsPoint(pt) {
    return Math.hypot(pt.x - this.pos.x, pt.y - this.pos.y) < this.radius;
  }

  ContainsPointClick(pt) {
    const hitRadius = this.main?.isTouchInput ? 95 : 65;
    return Math.hypot(pt.x - this.pos.x, pt.y - this.pos.y) < hitRadius;
  }

  SetSelectedForAFrame() {
    this._selected_ct = 4;
  }

  collider_contains(other) {
    const otherRadius = other.radius ?? 40;
    const rads = otherRadius + this.radius;
    const dist = Math.hypot(other.pos.x - this.pos.x, other.pos.y - this.pos.y);
    return dist < rads;
  }

  can_pickup_ball() {
    return (
      this._current_mode !== GenericFootballerMode.Stunned &&
      this._current_mode !== GenericFootballerMode.MoveBackIntoBounds
    );
  }

  can_take_commands() {
    return this._current_mode !== GenericFootballerMode.MoveBackIntoBounds;
  }

  isStunned() {
    return this._current_mode === GenericFootballerMode.Stunned;
  }

  get_calculated_velocity() {
    return this._calc_vel;
  }

  _update_calculated_velocity() {
    this._calc_vel.x = this.pos.x - this._last_pos.x;
    this._calc_vel.y = this.pos.y - this._last_pos.y;
    this._last_pos.x = this.pos.x;
    this._last_pos.y = this.pos.y;
  }

  render(renderer) {
    // Shadow
    renderer.drawSprite({
      imgPath: SHADOW_SPRITE,
      pos: { x: this.pos.x - 2.2, y: this.pos.y - 35, z: 0 },
      eulerDeg: [0, 0, 0],
      scale: [50, 18, 1],
      color: [1, 1, 1, 0.49],
      order: SHADOW_ORDER,
    });

    // Selection / ball-carrier reticle (rotates flat on the field plane)
    if (this._reticuleAlpha > 0.01) {
      renderer.drawSprite({
        imgPath: AIM_RETICLE_SPRITE,
        pos: { x: this.pos.x, y: this.pos.y - 30.2, z: -0.5 },
        eulerDeg: [0, 0, this._select_reticule_theta],
        scale: [this._reticuleScale, this._reticuleScale, 1],
        color: [
          this._reticuleColor[0],
          this._reticuleColor[1],
          this._reticuleColor[2],
          this._reticuleAlpha,
        ],
        order: this._sortingOrder - 1,
      });
    }

    // Character animation sprite
    const spritePath = this._animator ? this._animator.getCurrentSprite() : null;
    if (spritePath) {
      renderer.drawSprite({
        imgPath: spritePath,
        pos: {
          x: this.pos.x,
          y: this.pos.y + this._hopY,
          z: this.pos.z,
        },
        eulerDeg: [-25, 0, 0],
        scale: [this._facingSign * 50, 50, 1],
        color: [1, 1, 1, 1],
        order: this._sortingOrder,
      });
    }
  }
}

export default GenericFootballer;
