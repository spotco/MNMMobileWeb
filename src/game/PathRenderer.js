/**
 * Port of Assets/Scripts/PathRenderer.cs
 * Renders animated dotted paths with cross heads for tactical movement commands
 * and 3D Bezier throw arcs.
 */

import { Util } from '../Util.js';

const DOT_SPRITE = 'img/Sprites/_UI/move_arrow_dot.png';
const CROSS_SPRITE = 'img/Sprites/_UI/move_arrow_cross.png';

const GROUND_PATH_ORDER = 1050;
const ARC_PATH_ORDER = 310000;

export class PathRenderer {
  constructor() {
    this._id_to_objs = new Map();
    this._id_to_theta = new Map();
  }

  id_draw_path(id, position, points) {
    if (!this._id_to_theta.has(id)) {
      this._id_to_theta.set(id, 0.0);
    }
    if (!this._id_to_objs.has(id)) {
      this._id_to_objs.set(id, []);
    }
    const list = this._id_to_objs.get(id);

    const dist_per = 15.0;
    let last = {
      x: position.x || 0,
      y: position.y || 0,
      z: position.z || 0,
    };

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const itr = {
        x: p.x || 0,
        y: p.y || 0,
        z: p.z || 0,
      };
      const itr_dist_total = Util.vecDist(last, itr);
      let itr_dist = i === 1 ? dist_per : 0;

      if (itr_dist_total > 0.001) {
        while (itr_dist < itr_dist_total) {
          const t = itr_dist / itr_dist_total;
          const neu_pos = Util.vecLerp(last, itr, t);
          list.push({
            isHead: false,
            sprite: DOT_SPRITE,
            pos: { x: neu_pos.x, y: neu_pos.y, z: neu_pos.z },
            scale: 20.0,
            alpha: 1.0,
          });
          itr_dist += dist_per;
        }
      }

      if (i === points.length - 1) {
        list.push({
          isHead: true,
          sprite: CROSS_SPRITE,
          pos: { x: itr.x, y: itr.y, z: itr.z },
          scale: 15.0,
          alpha: 1.0,
        });
      }

      last = itr;
    }

    this._update_anim(id, this._id_to_theta.get(id));
  }

  clear_path(id) {
    if (this._id_to_objs.has(id)) {
      this._id_to_objs.get(id).length = 0;
    }
  }

  clear_paths() {
    for (const list of this._id_to_objs.values()) {
      list.length = 0;
    }
    this._id_to_objs.clear();
  }

  update() {
    for (const [id, list] of this._id_to_objs.entries()) {
      if (list.length > 0) {
        let val = this._id_to_theta.has(id) ? this._id_to_theta.get(id) : 0.0;
        val += 0.5 * list.length * 0.02;
        if (val > list.length * 1.35) {
          val = -list.length * 0.35;
        }
        this._update_anim(id, val);
        this._id_to_theta.set(id, val);
      }
    }
  }

  _update_anim(id, val) {
    const list = this._id_to_objs.get(id);
    if (!list || list.length === 0) return;

    const count = list.length;
    for (let i = 0; i < count; i++) {
      const item = list[i];
      if (!item.isHead) {
        let aval = Math.pow(1 - Math.abs(i - val) / count, 4.0);
        aval = Math.min(aval, 1.0);
        item.alpha = Math.max(aval, 0.25);
        item.scale = (0.75 + aval * 0.5) * 20.0;
      }
    }
  }

  render(renderer) {
    for (const list of this._id_to_objs.values()) {
      if (list.length === 0) continue;

      // Determine if this path is an arcing 3D throw path (any point elevated with z < -5)
      let isArc = false;
      for (let i = 0; i < list.length; i++) {
        if (list[i].pos.z < -5) {
          isArc = true;
          break;
        }
      }
      const order = isArc ? ARC_PATH_ORDER : GROUND_PATH_ORDER;

      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        renderer.drawSprite({
          imgPath: item.sprite,
          pos: item.pos,
          eulerDeg: [0, 0, 0],
          scale: [item.scale, item.scale, 1],
          color: [1, 1, 1, item.alpha],
          order: item.isHead ? order + 1 : order,
        });
      }
    }
  }
}

export default PathRenderer;
