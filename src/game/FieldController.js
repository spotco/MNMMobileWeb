/**
 * Port of Assets/Scripts/FieldController.cs
 * Manages the 6x3 tactical field grid (regions 0..17) and goal line positions.
 */

import { FieldRegion } from '../Constants.js';
import { Util } from '../Util.js';

export { FieldRegion };

function toVec3(arr) {
  if (!arr) return { x: 0, y: 0, z: 0 };
  if (Array.isArray(arr)) {
    return { x: arr[0] || 0, y: arr[1] || 0, z: arr[2] || 0 };
  }
  return { x: arr.x || 0, y: arr.y || 0, z: arr.z || 0 };
}

function cloneVec3(v) {
  return { x: v.x, y: v.y, z: v.z };
}

export class FieldController {
  constructor(mainOrSceneData) {
    this.main = mainOrSceneData?.sceneData ? mainOrSceneData : null;
    const sceneData = mainOrSceneData?.sceneData || mainOrSceneData || {};
    const fieldData = sceneData.field || {};

    this._leftGoalLineTop = toVec3(fieldData.leftGoalLineTop);
    this._leftGoalLineBottom = toVec3(fieldData.leftGoalLineBottom);
    this._rightGoalLineTop = toVec3(fieldData.rightGoalLineTop);
    this._rightGoalLineBottom = toVec3(fieldData.rightGoalLineBottom);

    this._regionPositions = (fieldData.regions || []).map((r) => toVec3(r));
  }

  GetLeftGoalLinePositions() {
    return {
      top: cloneVec3(this._leftGoalLineTop),
      bottom: cloneVec3(this._leftGoalLineBottom),
    };
  }

  getLeftGoalLinePositions() {
    return this.GetLeftGoalLinePositions();
  }

  GetRightGoalLinePositions() {
    return {
      top: cloneVec3(this._rightGoalLineTop),
      bottom: cloneVec3(this._rightGoalLineBottom),
    };
  }

  getRightGoalLinePositions() {
    return this.GetRightGoalLinePositions();
  }

  GetFieldSize() {
    if (this._regionPositions.length < 4) {
      return { x: 0, y: 0, z: 0 };
    }
    const height = Util.vecDist(this._regionPositions[0], this._regionPositions[1]) * 3;
    const width = Util.vecDist(this._regionPositions[0], this._regionPositions[3]) * 6;
    return { x: width, y: height, z: 0 };
  }

  getFieldSize() {
    return this.GetFieldSize();
  }

  GetFieldCenter() {
    if (this._regionPositions.length <= 10) {
      return { x: 0, y: -360, z: 0 };
    }
    return Util.vecScale(
      Util.vecAdd(this._regionPositions[7], this._regionPositions[10]),
      0.5
    );
  }

  getFieldCenter() {
    return this.GetFieldCenter();
  }

  GetRegion(pos) {
    let minDist = Infinity;
    let minIdx = -1;
    for (let i = 0; i < this._regionPositions.length; i++) {
      const dist = Util.vecDist(this._regionPositions[i], pos);
      if (dist < minDist) {
        minDist = dist;
        minIdx = i;
      }
    }
    return minIdx;
  }

  getRegion(pos) {
    return this.GetRegion(pos);
  }

  GetRegionPosition(region) {
    if (region < 0 || region >= this._regionPositions.length) {
      return { x: 0, y: 0, z: 0 };
    }
    return cloneVec3(this._regionPositions[region]);
  }

  getRegionPosition(region) {
    return this.GetRegionPosition(region);
  }
}

export default FieldController;
