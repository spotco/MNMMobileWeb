export const TWO_PI = Math.PI * 2;
export const PI_2 = Math.PI * 0.5;
export const RAD2DEG = 180 / Math.PI;
export const DEG2RAD = Math.PI / 180;

export function vec2(x = 0, y = 0) {
  return { x, y };
}

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function valv(x) {
  return { x, y: x, z: x };
}

export function vecAdd(a, b) {
  return {
    x: a.x + b.x,
    y: a.y + b.y,
    z: (a.z || 0) + (b.z || 0),
  };
}

export function vecSub(a, b) {
  return {
    x: a.x - b.x,
    y: a.y - b.y,
    z: (a.z || 0) - (b.z || 0),
  };
}

export function vecScale(v, f) {
  return {
    x: v.x * f,
    y: v.y * f,
    z: (v.z || 0) * f,
  };
}

export function vecLenSq(v) {
  const z = v.z || 0;
  return v.x * v.x + v.y * v.y + z * z;
}

export function vecLen(v) {
  return Math.sqrt(vecLenSq(v));
}

export function vecNorm(v) {
  const len = vecLen(v);
  if (len <= 1e-8) {
    return { x: 0, y: 0, z: 0 };
  }
  const inv = 1 / len;
  return {
    x: v.x * inv,
    y: v.y * inv,
    z: (v.z || 0) * inv,
  };
}

export function vecDistSq(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return dx * dx + dy * dy + dz * dz;
}

export function vecDist(a, b) {
  return Math.sqrt(vecDistSq(a, b));
}

export function vecDot(a, b) {
  return a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0);
}

export function vecClampMag(v, maxLen) {
  const lenSq = vecLenSq(v);
  if (lenSq <= maxLen * maxLen) {
    return { x: v.x, y: v.y, z: v.z || 0 };
  }
  const scale = maxLen / Math.sqrt(lenSq);
  return vecScale(v, scale);
}

export function vecRotateRad(v, rad) {
  const mag = Math.hypot(v.x, v.y);
  const ang = Math.atan2(v.y, v.x) + rad;
  return {
    x: mag * Math.cos(ang),
    y: mag * Math.sin(ang),
    z: v.z || 0,
  };
}

export function vecLerp(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: (a.z || 0) + ((b.z || 0) - (a.z || 0)) * t,
  };
}

export function vecEq(a, b) {
  return a.x === b.x && a.y === b.y && (a.z || 0) === (b.z || 0);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(val, min, max) {
  return val < min ? min : (val > max ? max : val);
}

export function randRange(min, max) {
  return min + (max - min) * Math.random();
}

export function randInt(min, maxExclusive) {
  return Math.floor(randRange(min, maxExclusive));
}

export function sig(a) {
  if (a > 0) return 1;
  if (a < 0) return -1;
  return 0;
}

export function drpt(start, to, fric, dtScale = Util.dt_scale) {
  if (fric >= 1) return to;
  if (fric <= 0) return start;
  const f = 1 - fric;
  const a = Math.log(f);
  const y = 1 - Math.exp(a * dtScale);
  return start + (to - start) * y;
}

function bezierScalar(p0, p1, p2, p3, t) {
  const omt = 1 - t;
  const cp0 = omt * omt * omt;
  const cp1 = 3 * t * omt * omt;
  const cp2 = 3 * t * t * omt;
  const cp3 = t * t * t;
  return cp0 * p0 + cp1 * p1 + cp2 * p2 + cp3 * p3;
}

export function bezierValForT(p0, p1, p2, p3, t) {
  if (typeof p0 === 'number') {
    return bezierScalar(p0, p1, p2, p3, t);
  }
  if (p0.z !== undefined || p1.z !== undefined || p2.z !== undefined || p3.z !== undefined) {
    return {
      x: bezierScalar(p0.x, p1.x, p2.x, p3.x, t),
      y: bezierScalar(p0.y, p1.y, p2.y, p3.y, t),
      z: bezierScalar(p0.z || 0, p1.z || 0, p2.z || 0, p3.z || 0, t),
    };
  }
  return {
    x: bezierScalar(p0.x, p1.x, p2.x, p3.x, t),
    y: bezierScalar(p0.y, p1.y, p2.y, p3.y, t),
  };
}

export function yForPointOf2PtLine(pt1, pt2, x) {
  const dx = pt1.x - pt2.x;
  if (Math.abs(dx) < 1e-8) return pt1.y;
  const m = (pt1.y - pt2.y) / dx;
  const b = pt1.y - m * pt1.x;
  return m * x + b;
}

export function lineSegIntersectionPts(a1, a2, b1, b2) {
  const Ax = a1.x;
  const Ay = a1.y;
  let Bx = a2.x;
  let By = a2.y;
  let Cx = b1.x;
  let Cy = b1.y;
  let Dx = b2.x;
  let Dy = b2.y;

  if ((Ax === Bx && Ay === By) || (Cx === Dx && Cy === Dy)) {
    return { x: NaN, y: NaN };
  }

  Bx -= Ax;
  By -= Ay;
  Cx -= Ax;
  Cy -= Ay;
  Dx -= Ax;
  Dy -= Ay;

  const distAB = Math.sqrt(Bx * Bx + By * By);
  const theCos = Bx / distAB;
  const theSin = By / distAB;

  let newX = Cx * theCos + Cy * theSin;
  Cy = Cy * theCos - Cx * theSin;
  Cx = newX;

  newX = Dx * theCos + Dy * theSin;
  Dy = Dy * theCos - Dx * theSin;
  Dx = newX;

  if ((Cy < 0.0 && Dy < 0.0) || (Cy >= 0.0 && Dy >= 0.0)) {
    return { x: NaN, y: NaN };
  }

  const ABpos = Dx + ((Cx - Dx) * Dy) / (Dy - Cy);
  if (ABpos < 0.0 || ABpos - distAB > 0.001) {
    return { x: NaN, y: NaN };
  }

  const X = Ax + ABpos * theCos;
  const Y = Ay + ABpos * theSin;
  return { x: X, y: Y };
}

export function runningAverage(avg, val, ct, dtScale = Util.dt_scale) {
  avg -= (avg / ct) * dtScale;
  avg += (val / ct) * dtScale;
  return avg;
}

export function closestPtPointSegment(a, b, c) {
  const ab = vecSub(b, a);
  let t = vecDot(vecSub(c, a), ab);
  let d;
  if (t <= 0.0) {
    t = 0.0;
    d = { x: a.x, y: a.y, z: a.z || 0 };
  } else {
    const denom = vecDot(ab, ab);
    if (t >= denom) {
      t = 1.0;
      d = { x: b.x, y: b.y, z: b.z || 0 };
    } else {
      t = t / denom;
      d = vecAdd(a, vecScale(ab, t));
    }
  }
  return { t, point: d };
}

export function sqDistPointSegment(a, b, c) {
  const ab = vecSub(b, a);
  const ac = vecSub(c, a);
  const bc = vecSub(c, b);
  const e = vecDot(ac, ab);
  if (e <= 0.0) return vecDot(ac, ac);
  const f = vecDot(ab, ab);
  if (e >= f) return vecDot(bc, bc);
  return vecDot(ac, ac) - (e * e) / f;
}

export function radiansToDirectionVector2(rad) {
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

export function radiansToDirectionVector(rad) {
  return { x: Math.cos(rad), y: Math.sin(rad), z: 0 };
}

export function randomOnUnitCircle() {
  return radiansToDirectionVector2(Math.random() * TWO_PI);
}

export function randomSign() {
  return Math.random() < 0.5 ? -1 : 1;
}

export function boxContainsPoint(box, xOrPt, y) {
  let px;
  let py;
  if (typeof xOrPt === 'object' && xOrPt !== null) {
    px = xOrPt.x;
    py = xOrPt.y;
  } else {
    px = xOrPt;
    py = y;
  }
  return px >= box.minX && px <= box.maxX && py >= box.minY && py <= box.maxY;
}

export function boxClosestPoint(box, xOrPt, y) {
  let px;
  let py;
  if (typeof xOrPt === 'object' && xOrPt !== null) {
    px = xOrPt.x;
    py = xOrPt.y;
  } else {
    px = xOrPt;
    py = y;
  }
  return {
    x: clamp(px, box.minX, box.maxX),
    y: clamp(py, box.minY, box.maxY),
  };
}

export const Util = {
  dt_scale: 1.0,
  rad2deg: RAD2DEG,
  deg2rad: DEG2RAD,

  vec2,
  vec3,
  valv,
  vecAdd,
  vecSub,
  vecScale,
  vecLen,
  vecLenSq,
  vecNorm,
  vecDist,
  vecDistSq,
  vecDot,
  vecClampMag,
  vecRotateRad,
  vecLerp,
  vecEq,
  vec_add: vecAdd,
  vec_sub: vecSub,
  vec_scale: vecScale,
  vec_rotate_rad: vecRotateRad,
  vec_eq: vecEq,

  drpt,
  lerp,
  clamp,
  randRange,
  rand_range: randRange,
  randInt,
  bezierValForT,
  bezier_val_for_t: bezierValForT,
  yForPointOf2PtLine,
  y_for_point_of_2pt_line: yForPointOf2PtLine,
  lineSegIntersectionPts,
  line_seg_intersection_pts: lineSegIntersectionPts,
  runningAverage,
  closestPtPointSegment,
  sqDistPointSegment,
  randomOnUnitCircle,
  radiansToDirectionVector,
  radiansToDirectionVector2,
  randomSign,
  boxContainsPoint,
  boxClosestPoint,
};

export const CurveAnimUtil = {
  Lerp: lerp,
  BezierValForT: bezierValForT,
  ApplyFrictionTick(start, to, fric, dtScale = Util.dt_scale) {
    return drpt(start, to, fric, dtScale);
  },
  GetDeltaTimeScale() {
    return Util.dt_scale;
  },
  SecondsToDeltaTimeTicks(sec) {
    return (1 / 60) / sec;
  },
  VectorMult(a, b) {
    return { x: a.x * b.x, y: a.y * b.y };
  },
  LinearMoveTo(a, b, vmax, dtScale = Util.dt_scale) {
    const dir = sig(b - a);
    const step = vmax * dtScale;
    const dist = Math.abs(b - a);
    return a + dir * (dist > step ? step : dist);
  },
  Sig: sig,
};

export const SPUtil = {
  FloatCompareDelta(a, b, delta) {
    return Math.abs(a - b) <= delta;
  },
  VectorOfValue: valv,
  RunningAverage: runningAverage,
};

export const UzuMath = {
  TWO_PI,
  PI_2,
  E: Math.E,
  FlattenZ(v) {
    return { x: v.x, y: v.y, z: 0 };
  },
  FloatToVector3: valv,
  Vector3ToVector2(v) {
    return { x: v.x, y: v.y };
  },
  Vector2ToVector3(v, z = 0) {
    return { x: v.x, y: v.y, z };
  },
  Clamp(v, min, max) {
    return {
      x: clamp(v.x, min.x, max.x),
      y: clamp(v.y, min.y, max.y),
      z: clamp(v.z || 0, min.z || 0, max.z || 0),
    };
  },
  RandomOnUnitCircle: randomOnUnitCircle,
  RandomSign: randomSign,
  RadiansToDirectionVector: radiansToDirectionVector,
  RadiansToDirectionVector2: radiansToDirectionVector2,
  ClosestPtPointSegment: closestPtPointSegment,
  SqDistPointSegment: sqDistPointSegment,
};

export default Util;
