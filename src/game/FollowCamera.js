/**
 * Port of Assets/Scripts/FollowCamera.cs
 * Perspective game camera with smooth zoom, manual offset, and gameBounds clamping.
 */

import { Util } from '../Util.js';

export class FollowCamera {
  constructor(main) {
    this.main = main;
    const camCfg = main.sceneData?.cameras?.gameCamera || {};

    const startArr = camCfg.pos || [0, -246, -400];
    this._startPos = { x: startArr[0], y: startArr[1], z: startArr[2] };
    this._eulerDeg = camCfg.eulerDeg ? camCfg.eulerDeg.slice() : [-25, 0, 0];
    this._fov = camCfg.fov ?? 80;
    this._near = camCfg.near ?? 0.3;
    this._far = camCfg.far ?? 2000;

    this.pos = { x: this._startPos.x, y: this._startPos.y, z: this._startPos.z };
    this.reset();
  }

  reset() {
    this.pos = { x: this._startPos.x, y: this._startPos.y, z: this._startPos.z };
    this._offset_dir = Util.vecNorm(this._startPos);
    this._zoom = Util.vecLen(this._startPos);
    this._target_zoom = this._zoom;
    this._cachedPosition = { x: 0, y: 0, z: 0 };
    this._currentTargetPos = {
      x: this._startPos.x,
      y: this._startPos.y,
      z: this._startPos.z,
    };
    this._manualOffset = { x: 0, y: 0, z: 0 };
    this._tarManualOffset = { x: 0, y: 0, z: 0 };
  }

  SetTarget(target) {
    if (!target) return;
    const p = target.pos || target;
    this.SetTargetPos(p);
  }

  SetTargetPos(targetPos) {
    if (!targetPos) return;
    this._currentTargetPos = {
      x: targetPos.x || 0,
      y: targetPos.y || 0,
      z: targetPos.z || 0,
    };
  }

  SetTargetPositionToCurrent() {
    this._currentTargetPos = {
      x: this._cachedPosition.x,
      y: this._cachedPosition.y,
      z: this._cachedPosition.z,
    };
  }

  SetTargetZoom(val) {
    this._target_zoom = val;
  }

  SetManualOffset(tar) {
    if (!tar) return;
    this._tarManualOffset = {
      x: tar.x || 0,
      y: tar.y || 0,
      z: tar.z || 0,
    };
  }

  GetCurrentPosition() {
    return Util.vecAdd(this._cachedPosition, this._manualOffset);
  }

  fixedUpdate() {
    const targetMoveTo = {
      x: Util.drpt(this._cachedPosition.x, this._currentTargetPos.x, 1),
      y: Util.drpt(this._cachedPosition.y, this._currentTargetPos.y, 1),
      z: Util.drpt(this._cachedPosition.z, this._currentTargetPos.z, 1 / 10.0),
    };

    const gameBounds =
      this.main.levelController?.m_gameBounds ||
      this.main.sceneData?.bounds?.gameBounds;

    if (gameBounds) {
      if (Util.boxContainsPoint(gameBounds, targetMoveTo)) {
        this._cachedPosition = targetMoveTo;
      } else {
        const clamped = Util.boxClosestPoint(gameBounds, targetMoveTo);
        this._cachedPosition = {
          x: clamped.x,
          y: clamped.y,
          z: targetMoveTo.z,
        };
      }
    } else {
      this._cachedPosition = targetMoveTo;
    }

    this._zoom = Util.drpt(this._zoom, this._target_zoom, 1 / 20.0);

    this._manualOffset = {
      x: Util.drpt(this._manualOffset.x, this._tarManualOffset.x, 1 / 15.0),
      y: Util.drpt(this._manualOffset.y, this._tarManualOffset.y, 1 / 15.0),
      z: Util.drpt(this._manualOffset.z, this._tarManualOffset.z, 1 / 15.0),
    };

    const offset = Util.vecScale(this._offset_dir, this._zoom);
    this.pos = {
      x: this._cachedPosition.x + offset.x + this._manualOffset.x,
      y: this._cachedPosition.y + offset.y + this._manualOffset.y,
      z: this._cachedPosition.z + offset.z + this._manualOffset.z,
    };
  }

  getCameraParams() {
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z],
      eulerDeg: this._eulerDeg.slice(),
      fov: this._fov,
      near: Math.max(1, this._near),
      far: Math.max(3000, this._far),
    };
  }

  applyToRenderer(renderer) {
    if (!renderer) return;
    renderer.setCamera(this.getCameraParams());
  }
}

export default FollowCamera;
