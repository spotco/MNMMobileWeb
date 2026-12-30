/**
 * Renders the stadium field, end zones, stands, sideline details,
 * 109 jumping audience fans, 5 bobbing cheerleaders, and optional MNM field logo.
 */

import { BobDirection } from '../core/BobDirection.js';
import { Util } from '../Util.js';

const FOREGROUND_FAN_ORDER_BASE = 400000;

export class StadiumEnvironment {
  constructor(main) {
    this.main = main;
    const env = main.sceneData?.environment || {};

    this.grounds = env.grounds || [];
    this.stands = env.stands || [];
    this.sideDetails = env.sideDetails || [];
    this.mnmLogo = main.sceneData?.tvSetting?.MNM_logo || null;
    this.showMnmLogo = false;

    this.fans = (env.fans || []).map((f) => {
      const bob = new BobDirection({
        ...(f.bobParams || {}),
        startPos: f.pos,
      });
      return {
        data: f,
        bob,
      };
    });

    this.cheerLeaders = (env.cheerLeaders || []).map((c) => {
      const bob = new BobDirection({
        ...(c.bobParams || {}),
        startPos: c.pos,
      });
      return {
        data: c,
        bob,
      };
    });
  }

  update(dtScale = Util.dt_scale, pauseHelper = null) {
    const ph = pauseHelper || this.main.pauseHelper || null;
    for (let i = 0; i < this.fans.length; i++) {
      this.fans[i].bob.update(dtScale, ph);
    }
    for (let i = 0; i < this.cheerLeaders.length; i++) {
      this.cheerLeaders[i].bob.update(dtScale, ph);
    }
  }

  render(renderer, opts = {}) {
    const showMnmLogo =
      opts && opts.showMnmLogo !== undefined ? opts.showMnmLogo : this.showMnmLogo;

    // 1. Grass & end zones (orders -15..-1)
    for (let i = 0; i < this.grounds.length; i++) {
      const g = this.grounds[i];
      renderer.drawSprite({
        imgPath: g.sprite,
        pos: g.pos,
        eulerDeg: g.eulerDeg,
        scale: g.scale,
        color: g.color,
        order: g.order,
      });
    }

    // 2. Audience background & billboards (order 0)
    for (let i = 0; i < this.stands.length; i++) {
      const s = this.stands[i];
      renderer.drawSprite({
        imgPath: s.sprite,
        pos: s.pos,
        eulerDeg: s.eulerDeg,
        scale: s.scale,
        color: s.color,
        order: s.order,
      });
    }

    // 3. Sideline benches, tables, sitters, cups, shadows (orders 99..102)
    for (let i = 0; i < this.sideDetails.length; i++) {
      const sd = this.sideDetails[i];
      renderer.drawSprite({
        imgPath: sd.sprite,
        pos: sd.pos,
        eulerDeg: sd.eulerDeg,
        scale: sd.scale,
        color: sd.color,
        order: sd.order,
      });
    }

    // 4. Optional giant field MNM logo (shown during TV broadcast camera feed)
    if (showMnmLogo && this.mnmLogo) {
      const logo = this.mnmLogo;
      renderer.drawSprite({
        imgPath: logo.sprite,
        pos: logo.pos,
        eulerDeg: logo.eulerDeg,
        scale: logo.scale,
        color: logo.color,
        order: logo.order ?? 100,
      });
    }

    // 5. Cheerleaders + shadows (orders 99..100)
    for (let i = 0; i < this.cheerLeaders.length; i++) {
      const entry = this.cheerLeaders[i];
      const c = entry.data;
      if (c.shadow) {
        renderer.drawSprite({
          imgPath: c.shadow.sprite,
          pos: c.shadow.pos,
          eulerDeg: c.shadow.eulerDeg,
          scale: c.shadow.scale,
          color: c.shadow.color,
          order: c.shadow.order ?? 99,
        });
      }
      const p = entry.bob.getPos();
      renderer.drawSprite({
        imgPath: c.sprite,
        pos: p,
        eulerDeg: c.eulerDeg,
        scale: c.scale,
        color: c.color,
        order: c.order ?? 100,
      });
    }

    // 6. All 109 fans (background stands + foreground silhouettes)
    for (let i = 0; i < this.fans.length; i++) {
      const entry = this.fans[i];
      const f = entry.data;
      const isFg = Boolean(f.isForeground || (f.order ?? 0) >= 1000);
      const baseOrder = isFg ? FOREGROUND_FAN_ORDER_BASE : 0;

      if (f.shadow) {
        renderer.drawSprite({
          imgPath: f.shadow.sprite,
          pos: f.shadow.pos,
          eulerDeg: f.shadow.eulerDeg,
          scale: f.shadow.scale,
          color: f.shadow.color,
          order: baseOrder + (f.shadow.order ?? 99),
        });
      }

      const p = entry.bob.getPos();
      renderer.drawSprite({
        imgPath: f.sprite,
        pos: p,
        eulerDeg: f.eulerDeg,
        scale: f.scale,
        color: f.color,
        order: baseOrder + (f.order ?? 100),
      });
    }
  }
}

export default StadiumEnvironment;
