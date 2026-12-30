const EASING_FNS = {
  linear(t) {
    return t;
  },
  easeOutQuad(t) {
    return 1 - (1 - t) * (1 - t);
  },
  easeInQuad(t) {
    return t * t;
  },
  easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  },
};

function resolvePosRef(targetObj) {
  if (!targetObj) return null;
  if (targetObj.pos && typeof targetObj.pos === 'object') return targetObj.pos;
  if (targetObj.position && typeof targetObj.position === 'object') return targetObj.position;
  return targetObj;
}

function readVec3(pos, fallback = { x: 0, y: 0, z: 0 }) {
  if (Array.isArray(pos)) {
    return {
      x: pos[0] !== undefined ? pos[0] : fallback.x,
      y: pos[1] !== undefined ? pos[1] : fallback.y,
      z: pos[2] !== undefined ? pos[2] : fallback.z,
    };
  }
  return {
    x: pos.x !== undefined ? pos.x : fallback.x,
    y: pos.y !== undefined ? pos.y : fallback.y,
    z: pos.z !== undefined ? pos.z : (fallback.z || 0),
  };
}

export class TweenManager {
  constructor() {
    this._nextId = 1;
    this._tweens = [];
  }

  move(targetObj, toPos, duration, opts = {}) {
    const posRef = resolvePosRef(targetObj);
    const id = this._nextId++;
    if (!posRef) {
      return this._makeHandle(id, null);
    }

    const from = {
      x: posRef.x || 0,
      y: posRef.y || 0,
      z: posRef.z || 0,
    };
    const to = readVec3(toPos, from);

    const tween = {
      id,
      type: 'move',
      posRef,
      from,
      to,
      duration: Math.max(0, Number(duration) || 0),
      elapsed: 0,
      ease: opts.ease || 'linear',
      onComplete: typeof opts.onComplete === 'function' ? opts.onComplete : null,
      onUpdate: typeof opts.onUpdate === 'function' ? opts.onUpdate : null,
      cancelled: false,
    };

    if (tween.duration <= 0) {
      posRef.x = to.x;
      posRef.y = to.y;
      if (posRef.z !== undefined || to.z !== 0) posRef.z = to.z;
      if (tween.onUpdate) tween.onUpdate(1);
      if (tween.onComplete) tween.onComplete();
      return this._makeHandle(id, tween);
    }

    this._tweens.push(tween);
    return this._makeHandle(id, tween);
  }

  moveZ(targetObj, toZ, duration, opts = {}) {
    const posRef = resolvePosRef(targetObj);
    const id = this._nextId++;
    if (!posRef) {
      return this._makeHandle(id, null);
    }

    const fromZ = posRef.z || 0;
    const tween = {
      id,
      type: 'moveZ',
      posRef,
      fromZ,
      toZ: Number(toZ) || 0,
      duration: Math.max(0, Number(duration) || 0),
      elapsed: 0,
      ease: opts.ease || 'linear',
      onComplete: typeof opts.onComplete === 'function' ? opts.onComplete : null,
      onUpdate: typeof opts.onUpdate === 'function' ? opts.onUpdate : null,
      cancelled: false,
    };

    if (tween.duration <= 0) {
      posRef.z = tween.toZ;
      if (tween.onUpdate) tween.onUpdate(1);
      if (tween.onComplete) tween.onComplete();
      return this._makeHandle(id, tween);
    }

    this._tweens.push(tween);
    return this._makeHandle(id, tween);
  }

  _makeHandle(id, tween) {
    const handle = {
      id,
      setEase(ease) {
        if (tween) tween.ease = ease;
        return handle;
      },
      setOnComplete(fn) {
        if (tween) tween.onComplete = fn;
        return handle;
      },
    };
    return handle;
  }

  cancel(id) {
    for (let i = 0; i < this._tweens.length; i++) {
      if (this._tweens[i].id === id) {
        this._tweens[i].cancelled = true;
        this._tweens.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  clear() {
    for (let i = 0; i < this._tweens.length; i++) {
      this._tweens[i].cancelled = true;
    }
    this._tweens.length = 0;
  }

  update(dt) {
    if (this._tweens.length === 0) return;

    const active = this._tweens.slice();
    const completedIds = [];

    for (let i = 0; i < active.length; i++) {
      const tw = active[i];
      if (tw.cancelled) continue;

      tw.elapsed += dt;
      const rawT = tw.duration > 0 ? Math.min(1, tw.elapsed / tw.duration) : 1;
      const easeFn = typeof tw.ease === 'function' ? tw.ease : (EASING_FNS[tw.ease] || EASING_FNS.linear);
      const t = easeFn(rawT);

      if (tw.type === 'move') {
        tw.posRef.x = tw.from.x + (tw.to.x - tw.from.x) * t;
        tw.posRef.y = tw.from.y + (tw.to.y - tw.from.y) * t;
        if (tw.posRef.z !== undefined || tw.from.z !== tw.to.z) {
          tw.posRef.z = tw.from.z + (tw.to.z - tw.from.z) * t;
        }
      } else if (tw.type === 'moveZ') {
        tw.posRef.z = tw.fromZ + (tw.toZ - tw.fromZ) * t;
      }

      if (tw.onUpdate) {
        tw.onUpdate(t);
      }

      if (rawT >= 1) {
        completedIds.push(tw.id);
      }
    }

    if (completedIds.length > 0) {
      for (let i = 0; i < completedIds.length; i++) {
        const cid = completedIds[i];
        const idx = this._tweens.findIndex((tw) => tw.id === cid);
        if (idx !== -1) {
          const [tw] = this._tweens.splice(idx, 1);
          if (!tw.cancelled && tw.onComplete) {
            tw.onComplete();
          }
        }
      }
    }
  }
}

export default TweenManager;
