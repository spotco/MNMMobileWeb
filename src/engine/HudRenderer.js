export class HudRenderer {
  constructor(canvas, assetLoader = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assetLoader = assetLoader;
    this.width = canvas.width || 1000;
    this.height = canvas.height || 562;

    this._tintCanvas = document.createElement('canvas');
    this._tintCtx = this._tintCanvas.getContext('2d');
  }

  clear() {
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  unityToHud(anchorX, anchorY, offsetX = 0, offsetY = 0) {
    return {
      x: anchorX * this.width + offsetX,
      y: (1 - anchorY) * this.height - offsetY,
    };
  }

  _resolveImage(imgOrPath) {
    if (!imgOrPath) return null;
    if (typeof imgOrPath === 'string') {
      return this.assetLoader ? this.assetLoader.getImage(imgOrPath) : null;
    }
    return imgOrPath;
  }

  _formatColor(color) {
    if (typeof color === 'string') return color;
    if (Array.isArray(color)) {
      const r = Math.round((color[0] ?? 1) * 255);
      const g = Math.round((color[1] ?? 1) * 255);
      const b = Math.round((color[2] ?? 1) * 255);
      const a = color[3] ?? 1;
      return `rgba(${r},${g},${b},${a})`;
    }
    return '#ffffff';
  }

  drawImage(imgOrPath, x, y, w, h, alpha = 1, rotDeg = 0, anchorX = 0.5, anchorY = 0.5, tint = null) {
    if (alpha <= 0.001) return;
    const img = this._resolveImage(imgOrPath);
    if (!img) return;

    const drawW = w !== undefined && w !== null ? w : (img.naturalWidth || img.width || 0);
    const drawH = h !== undefined && h !== null ? h : (img.naturalHeight || img.height || 0);
    if (drawW === 0 || drawH === 0) return;

    let source = img;
    if (tint) {
      const tw = Math.max(1, Math.ceil(Math.abs(drawW)));
      const th = Math.max(1, Math.ceil(Math.abs(drawH)));
      if (this._tintCanvas.width !== tw || this._tintCanvas.height !== th) {
        this._tintCanvas.width = tw;
        this._tintCanvas.height = th;
      }
      const tctx = this._tintCtx;
      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, tw, th);
      tctx.drawImage(img, 0, 0, tw, th);
      tctx.globalCompositeOperation = 'source-atop';
      tctx.fillStyle = this._formatColor(tint);
      tctx.fillRect(0, 0, tw, th);
      tctx.globalCompositeOperation = 'source-over';
      source = this._tintCanvas;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    if (rotDeg !== 0) {
      ctx.rotate((rotDeg * Math.PI) / 180);
    }
    const flipX = drawW < 0 ? -1 : 1;
    const flipY = drawH < 0 ? -1 : 1;
    if (flipX !== 1 || flipY !== 1) {
      ctx.scale(flipX, flipY);
    }
    const absW = Math.abs(drawW);
    const absH = Math.abs(drawH);
    ctx.drawImage(source, -absW * anchorX, -absH * anchorY, absW, absH);
    ctx.restore();
  }

  drawOutlinedText(text, x, y, opts = {}) {
    if (text === null || text === undefined || text === '') return;
    const {
      font = 'CreakyFrank',
      size = 28,
      weight = 'normal',
      color = '#ffffff',
      shadowColor = '#000000',
      shadowOffsetX = 2,
      shadowOffsetY = 2,
      strokeColor = null,
      strokeWidth = 0,
      align = 'center',
      baseline = 'middle',
      maxWidth = undefined,
      alpha = 1,
      wrapWidth = null,
      lineHeight = null,
    } = opts;

    if (alpha <= 0.001) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = `${weight} ${size}px '${font}', sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.lineJoin = 'round';

    const str = String(text);
    const lines = wrapWidth ? this._wrapLines(ctx, str, wrapWidth) : str.split('\n');
    const stepY = lineHeight || size * 1.2;

    let startY = y;
    if (lines.length > 1 && baseline === 'middle') {
      startY = y - ((lines.length - 1) * stepY) * 0.5;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const ly = startY + i * stepY;

      if (shadowColor && (shadowOffsetX !== 0 || shadowOffsetY !== 0)) {
        ctx.fillStyle = shadowColor;
        if (maxWidth !== undefined) {
          ctx.fillText(line, x + shadowOffsetX, ly + shadowOffsetY, maxWidth);
        } else {
          ctx.fillText(line, x + shadowOffsetX, ly + shadowOffsetY);
        }
      }

      if (strokeColor && strokeWidth > 0) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = strokeWidth;
        if (maxWidth !== undefined) {
          ctx.strokeText(line, x, ly, maxWidth);
        } else {
          ctx.strokeText(line, x, ly);
        }
      }

      ctx.fillStyle = color;
      if (maxWidth !== undefined) {
        ctx.fillText(line, x, ly, maxWidth);
      } else {
        ctx.fillText(line, x, ly);
      }
    }

    ctx.restore();
  }

  _wrapLines(ctx, text, wrapWidth) {
    const paragraphs = text.split('\n');
    const out = [];
    for (let p = 0; p < paragraphs.length; p++) {
      const words = paragraphs[p].split(' ');
      let current = '';
      for (let i = 0; i < words.length; i++) {
        const candidate = current ? `${current} ${words[i]}` : words[i];
        if (ctx.measureText(candidate).width <= wrapWidth || !current) {
          current = candidate;
        } else {
          out.push(current);
          current = words[i];
        }
      }
      if (current || paragraphs[p] === '') {
        out.push(current);
      }
    }
    return out;
  }

  drawRect(x, y, w, h, color = '#000000', alpha = 1) {
    if (alpha <= 0.001) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = this._formatColor(color);
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  drawRoundRect(x, y, w, h, radius, color = '#000000', alpha = 1) {
    if (alpha <= 0.001) return;
    const ctx = this.ctx;
    const r = Math.min(radius, w * 0.5, h * 0.5);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = this._formatColor(color);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export default HudRenderer;
