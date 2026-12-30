import { Util, drpt } from '../Util.js';

export class CameraFade {
  constructor(initialAlpha = 0, color = [0, 0, 0]) {
    this.alpha = initialAlpha;
    this.targetAlpha = initialAlpha;
    this.color = [color[0] ?? 0, color[1] ?? 0, color[2] ?? 0];
  }

  setAlpha(val) {
    this.alpha = Math.max(0, Math.min(1, val));
  }

  set_alpha(val) {
    this.setAlpha(val);
  }

  setTargetAlpha(tar) {
    this.targetAlpha = Math.max(0, Math.min(1, tar));
  }

  set_target_alpha(tar) {
    this.setTargetAlpha(tar);
  }

  getAlpha() {
    return this.alpha;
  }

  get_alpha() {
    return this.getAlpha();
  }

  isTransitionFinished() {
    return Math.abs(this.alpha - this.targetAlpha) < 0.05;
  }

  is_transition_finished() {
    return this.isTransitionFinished();
  }

  update(dtScale = Util.dt_scale) {
    this.alpha = drpt(this.alpha, this.targetAlpha, 1 / 30, dtScale);
  }

  fixedUpdate() {
    this.update(Util.dt_scale);
  }

  renderHud(hud) {
    if (this.alpha <= 0.002) return;
    hud.drawRect(0, 0, hud.width, hud.height, this.color, this.alpha);
  }

  render3D(renderer, { pos = [0, 0, 0], eulerDeg = [0, 0, 0], scale = [10000, 10000, 1], order = 9999 } = {}) {
    if (this.alpha <= 0.002) return;
    renderer.drawSprite({
      renderTexture: renderer.getWhiteTexture(),
      quadSize: [1, 1],
      pos,
      eulerDeg,
      scale,
      color: [this.color[0], this.color[1], this.color[2], this.alpha],
      order,
    });
  }
}

export default CameraFade;
