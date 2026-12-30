/**
 * Port of Assets/Scripts/Ai/Steering.cs
 */

import { FIXED_DT } from '../Constants.js';
import { Util } from '../Util.js';

const Mode = Object.freeze({
  None: 0x0,
  Seek: 0x1,
  Arrive: 0x2,
  Interpose: 0x4,
  Pursuit: 0x8,
});

function copyVec3(v) {
  return { x: v.x || 0, y: v.y || 0, z: v.z || 0 };
}

export class Steering {
  constructor(footballer) {
    this._footballer = footballer;
    this._maxSpeed = 200.0;
    this._maxForce = 100.0;
    this._mass = 1.0;

    this._currentMode = Mode.None;
    this._steeringForce = { x: 0, y: 0, z: 0 };
    this._currentPosition = { x: 0, y: 0, z: 0 };
    this._currentTarget = { x: 0, y: 0, z: 0 };
    this._currentVelocity = { x: 0, y: 0, z: 0 };

    this.CurrentInterposeTarget = { x: 0, y: 0, z: 0 };
    this.CurrentInterposeDistance = 0.0;
    this.CurrentEvaderVelocity = { x: 0, y: 0, z: 0 };
  }

  get CurrentTarget() {
    return this._currentTarget;
  }

  set CurrentTarget(value) {
    this._currentTarget = copyVec3(value);
  }

  get CurrentVelocity() {
    return this._currentVelocity;
  }

  AllOff() {
    this._currentMode = Mode.None;
  }

  SeekOn() {
    this._currentMode |= Mode.Seek;
  }

  SeekOff() {
    this._currentMode &= ~Mode.Seek;
  }

  ArriveOn() {
    this._currentMode |= Mode.Arrive;
  }

  ArriveOff() {
    this._currentMode &= ~Mode.Arrive;
  }

  InterposeOn() {
    this._currentMode |= Mode.Interpose;
  }

  InterposeOff() {
    this._currentMode &= ~Mode.Interpose;
  }

  PursuitOn() {
    this._currentMode |= Mode.Pursuit;
  }

  PursuitOff() {
    this._currentMode &= ~Mode.Pursuit;
  }

  _isOn(mode) {
    return (mode & this._currentMode) !== 0;
  }

  DoUpdate(dt = FIXED_DT) {
    // No steering.
    if (this._currentMode === Mode.None) {
      this._currentVelocity = { x: 0, y: 0, z: 0 };
      return;
    }

    const pos = this._footballer.pos;
    this._currentPosition = { x: pos.x, y: pos.y, z: pos.z || 0 };

    this._steeringForce = { x: 0, y: 0, z: 0 };
    this._steeringForce = this._sumForces();
    this._steeringForce = Util.vecClampMag(this._steeringForce, this._maxForce);

    const accel = Util.vecScale(this._steeringForce, dt / this._mass);
    this._currentVelocity = Util.vecAdd(this._currentVelocity, accel);
    this._currentVelocity = Util.vecClampMag(this._currentVelocity, this._maxSpeed);

    const nextPos = Util.vecAdd(this._currentPosition, Util.vecScale(this._currentVelocity, dt));
    pos.x = nextPos.x;
    pos.y = nextPos.y;
    pos.z = nextPos.z || 0;
  }

  _sumForces() {
    let deltaForce = { x: 0, y: 0, z: 0 };

    if (this._isOn(Mode.Seek)) {
      deltaForce = Util.vecAdd(deltaForce, this._seek(this._currentTarget));
      if (!this._accumulateForce(deltaForce)) {
        return this._steeringForce;
      }
    }

    if (this._isOn(Mode.Arrive)) {
      deltaForce = Util.vecAdd(deltaForce, this._arrive(this._currentTarget));
      if (!this._accumulateForce(deltaForce)) {
        return this._steeringForce;
      }
    }

    if (this._isOn(Mode.Interpose)) {
      deltaForce = Util.vecAdd(
        deltaForce,
        this._interpose(this._currentTarget, this.CurrentInterposeTarget, this.CurrentInterposeDistance)
      );
      if (!this._accumulateForce(deltaForce)) {
        return this._steeringForce;
      }
    }

    if (this._isOn(Mode.Pursuit)) {
      deltaForce = Util.vecAdd(deltaForce, this._pursuit(this._currentTarget));
      if (!this._accumulateForce(deltaForce)) {
        return this._steeringForce;
      }
    }

    return this._steeringForce;
  }

  _accumulateForce(forceToAdd) {
    const magnitudeSoFar = Util.vecLen(this._steeringForce);
    const magnitudeRemaining = this._maxForce - magnitudeSoFar;

    if (magnitudeRemaining <= 0.0) {
      return false;
    }

    let deltaMagnitude = Util.vecLen(forceToAdd);
    if (deltaMagnitude > magnitudeRemaining) {
      deltaMagnitude = magnitudeRemaining;
    }

    if (deltaMagnitude > 0.0) {
      const norm = Util.vecNorm(forceToAdd);
      this._steeringForce = Util.vecAdd(this._steeringForce, Util.vecScale(norm, deltaMagnitude));
    }

    return true;
  }

  _seek(targetPos) {
    const toTarget = Util.vecSub(targetPos, this._currentPosition);
    const desired = Util.vecScale(Util.vecNorm(toTarget), this._maxSpeed);
    return Util.vecSub(desired, this._currentVelocity);
  }

  _arrive(targetPos) {
    const toTarget = Util.vecSub(targetPos, this._currentPosition);
    const dist = Util.vecLen(toTarget);

    if (dist > 0) {
      const DECELERATION_TWEAK = 0.6;
      let speed = dist / DECELERATION_TWEAK;
      speed = Math.min(speed, this._maxSpeed);

      const desiredVelocity = Util.vecScale(toTarget, speed / dist);
      return Util.vecSub(desiredVelocity, this._currentVelocity);
    }

    return { x: 0, y: 0, z: 0 };
  }

  _interpose(targetPos, anchorPos, distFromTarget) {
    const diff = Util.vecSub(targetPos, anchorPos);
    const target = Util.vecAdd(anchorPos, Util.vecScale(Util.vecNorm(diff), distFromTarget));
    return this._arrive(target);
  }

  _pursuit(targetPos) {
    const toEvader = Util.vecSub(targetPos, this._currentPosition);
    const evaderVel = this.CurrentEvaderVelocity || { x: 0, y: 0, z: 0 };
    const evaderDir = Util.vecNorm(evaderVel);
    const myDir = Util.vecNorm(this._currentVelocity);
    const relativeHeading = Util.vecDot(evaderDir, myDir);

    if (Util.vecDot(toEvader, myDir) > 0.0 && relativeHeading < -0.95 /* ~18 degrees */) {
      return this._seek(targetPos);
    }

    const denom = this._maxSpeed + Util.vecLen(evaderVel);
    const lookAheadTime = denom > 0 ? Util.vecLen(toEvader) / denom : 0;
    const predictedPos = Util.vecAdd(targetPos, Util.vecScale(evaderVel, lookAheadTime));
    return this._seek(predictedPos);
  }
}
