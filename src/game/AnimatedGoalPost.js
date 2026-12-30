/**
 * Port of Assets/Scripts/AnimatedGoalPost.cs
 * Animated monster goalpost with wiggling tongue, chomping mouth animation,
 * goal box collision detection, and confetti spawner.
 */

import { PauseFlags } from '../Constants.js';
import { SpriteAnimator } from '../core/SpriteAnimator.js';
import { Util, DEG2RAD } from '../Util.js';

export class AnimatedGoalPost {
  constructor(main, side = 'player') {
    this.main = main;
    this.side = side;

    const goalData =
      side === 'enemy'
        ? main.sceneData.goalPosts.enemy
        : main.sceneData.goalPosts.player;

    this._bounds =
      side === 'enemy'
        ? main.sceneData.bounds.enemyGoalBox
        : main.sceneData.bounds.playerGoalBox;

    this._image = goalData.image;
    this._tongue = goalData.tongue;
    this._shadows = goalData.shadows || [];
    this._confettiSpawnPoints = (goalData.confettiSpawnPoints || []).map((pt) => ({
      x: pt[0] || 0,
      y: pt[1] || 0,
      z: pt[2] || 0,
    }));

    this.pos = {
      x: goalData.pos[0],
      y: goalData.pos[1],
      z: goalData.pos[2] || 0,
    };

    // Tongue world-space wiggle scale derived from parent image transform
    this._tongueBasePos = {
      x: this._tongue.pos[0],
      y: this._tongue.pos[1],
      z: this._tongue.pos[2] || 0,
    };
    this._tongueCurrentPos = { ...this._tongueBasePos };
    this._imageScaleX = this._image.scale[0] || 80;
    this._imageScaleY = this._image.scale[1] || 80;
    const rxRad = (this._image.eulerDeg?.[0] || 0) * DEG2RAD;
    this._cosRx = Math.cos(rxRad);
    this._sinRx = Math.sin(rxRad);

    this._tongue_theta = 0;
    this._tongue_theta_2 = 0;
    this._eat_anim_ct = 0;

    this._animator = new SpriteAnimator();
    const openSprite = this._image.openSprite || this._image.sprite;
    const closedSprite = this._image.closedSprite || openSprite;

    this._animator.add_anim('idle', [openSprite], 1);
    this._animator.add_anim('eat', [openSprite, closedSprite], 20);
    this._animator.play_anim('idle');
  }

  boxContainsPoint(pos) {
    if (!this._bounds || !pos) return false;
    return Util.boxContainsPoint(this._bounds, pos);
  }

  OverlapPoint(pos) {
    return this.boxContainsPoint(pos);
  }

  play_eat_anim(ct) {
    this._eat_anim_ct = ct;
  }

  spawn_confetti(levelController = null) {
    const lc = levelController || this.main.levelController;
    if (!lc || !this._confettiSpawnPoints || this._confettiSpawnPoints.length === 0) return;
    for (let i = 0; i < this._confettiSpawnPoints.length; i++) {
      lc.confetti_particle_at(this._confettiSpawnPoints[i]);
    }
  }

  fixedUpdate() {
    if (this.main.isPaused(PauseFlags.TimeOut)) return;

    this._tongue_theta += Util.dt_scale * 0.05;
    this._tongue_theta_2 += Util.dt_scale * 0.02;

    const localDx = 0.25 * Math.sin(this._tongue_theta);
    const localDy = 0.1 * Math.sin(this._tongue_theta_2);

    this._tongueCurrentPos.x = this._tongueBasePos.x + localDx * this._imageScaleX;
    this._tongueCurrentPos.y =
      this._tongueBasePos.y + localDy * this._imageScaleY * this._cosRx;
    this._tongueCurrentPos.z =
      this._tongueBasePos.z + localDy * this._imageScaleY * this._sinRx;

    this._eat_anim_ct -= Util.dt_scale;
    if (this._eat_anim_ct > 0) {
      this._animator.play_anim('eat');
    } else {
      this._animator.play_anim('idle');
    }
    this._animator.update(Util.dt_scale, false);
  }

  render(renderer) {
    // Shadows
    for (let i = 0; i < this._shadows.length; i++) {
      const sh = this._shadows[i];
      renderer.drawSprite({
        imgPath: sh.sprite,
        pos: sh.pos,
        eulerDeg: sh.eulerDeg,
        scale: sh.scale,
        color: sh.color,
        order: sh.order ?? 98,
      });
    }

    // Wiggling tongue
    renderer.drawSprite({
      imgPath: this._tongue.sprite,
      pos: this._tongueCurrentPos,
      eulerDeg: this._tongue.eulerDeg,
      scale: this._tongue.scale,
      color: this._tongue.color,
      order: this._tongue.order ?? 99,
    });

    // Top mouth (open / closed)
    const currentMouthSprite = this._animator.getCurrentSprite() || this._image.sprite;
    renderer.drawSprite({
      imgPath: currentMouthSprite,
      pos: this._image.pos,
      eulerDeg: this._image.eulerDeg,
      scale: this._image.scale,
      color: this._image.color,
      order: this._image.order ?? 100,
    });
  }
}

export default AnimatedGoalPost;
