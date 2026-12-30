const VERT_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
uniform mat4 u_mvp;
varying vec2 v_uv;
void main() {
  gl_Position = u_mvp * vec4(a_pos, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec4 u_color;
varying vec2 v_uv;
void main() {
  vec4 texColor = texture2D(u_tex, v_uv);
  vec4 outColor = texColor * u_color;
  if (outColor.a <= 0.002) discard;
  gl_FragColor = outColor;
}
`;

const DEG2RAD = Math.PI / 180;
const PPU = 100;

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function mat4Multiply(out, a, b) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
  out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
  out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
  out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
  out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  return out;
}

// Unity Left-Handed rotation matrix R = Ry(ry) * Rx(rx) * Rz(rz)
// Returns 3x3 basis columns (c0, c1, c2) stored in a 9-element array (column-major).
function buildUnityRotation3(out, rxDeg, ryDeg, rzDeg) {
  const rx = rxDeg * DEG2RAD;
  const ry = ryDeg * DEG2RAD;
  const rz = rzDeg * DEG2RAD;

  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  // Rx * Rz:
  // [ cz,     -sz,      0 ]
  // [ cx*sz,   cx*cz, -sx ]
  // [ sx*sz,   sx*cz,  cx ]
  // Ry * (Rx * Rz):
  // Ry = [ cy, 0, sy; 0, 1, 0; -sy, 0, cy ]
  // Column 0:
  out[0] = cy * cz + sy * sx * sz;
  out[1] = cx * sz;
  out[2] = -sy * cz + cy * sx * sz;

  // Column 1:
  out[3] = -cy * sz + sy * sx * cz;
  out[4] = cx * cz;
  out[5] = sy * sz + cy * sx * cz;

  // Column 2:
  out[6] = sy * cx;
  out[7] = -sx;
  out[8] = cy * cx;

  return out;
}

function readXYZ(v, dx = 0, dy = 0, dz = 0) {
  if (v === undefined || v === null) return [dx, dy, dz];
  if (typeof v === 'number') return [v, v, v];
  if (Array.isArray(v)) {
    return [
      v[0] !== undefined ? v[0] : dx,
      v[1] !== undefined ? v[1] : dy,
      v[2] !== undefined ? v[2] : dz,
    ];
  }
  return [
    v.x !== undefined ? v.x : dx,
    v.y !== undefined ? v.y : dy,
    v.z !== undefined ? v.z : dz,
  ];
}

export class Renderer3D {
  constructor(canvas, assetLoader) {
    this.canvas = canvas;
    this.assetLoader = assetLoader;
    this.width = canvas.width || 1000;
    this.height = canvas.height || 562;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      depth: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    }) || canvas.getContext('experimental-webgl', {
      alpha: false,
      antialias: true,
      depth: true,
    });

    if (!gl) {
      throw new Error('WebGL1 context could not be initialized.');
    }
    this.gl = gl;
    this._contextLost = false;
    this._rtFailed = false;

    this._textureCache = new Map();
    this._renderTargets = new Map();
    this._activeRT = null;

    this._initGLResources();
    this._bindContextEvents();

    this._targetWidth = this.width;
    this._targetHeight = this.height;

    this._camera = {
      pos: [0, 0, -400],
      eulerDeg: [0, 0, 0],
      fov: 80,
      near: 1,
      far: 10000,
      aspect: this.width / this.height,
    };

    this._camRot3 = new Float32Array(9);
    this._viewMat = new Float32Array(16);
    this._projMat = new Float32Array(16);
    this._vpMat = new Float32Array(16);
    this._modelMat = new Float32Array(16);
    this._mvpMat = new Float32Array(16);
    this._tmpRot3 = new Float32Array(9);

    this._queue = [];
    this._seq = 0;

    this._rebuildCameraMatrices();
  }

  _initGLResources() {
    const gl = this.gl;
    this._program = createProgram(gl, VERT_SRC, FRAG_SRC);
    this._aPos = gl.getAttribLocation(this._program, 'a_pos');
    this._aUv = gl.getAttribLocation(this._program, 'a_uv');
    this._uMvp = gl.getUniformLocation(this._program, 'u_mvp');
    this._uColor = gl.getUniformLocation(this._program, 'u_color');
    this._uTex = gl.getUniformLocation(this._program, 'u_tex');

    // Unit quad centered at origin (0,0), bottom-left (-0.5,-0.5) uv(0,0) -> top-right (0.5,0.5) uv(1,1)
    const quadVerts = new Float32Array([
      -0.5, -0.5, 0.0, 0.0,
       0.5, -0.5, 1.0, 0.0,
      -0.5,  0.5, 0.0, 1.0,
       0.5,  0.5, 1.0, 1.0,
    ]);
    this._quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this._quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

    this._whiteTexture = this._createWhiteTexture();

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  _bindContextEvents() {
    if (!this.canvas) return;
    this.canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        this._contextLost = true;
        this._activeRT = null;
        this._rtFailed = false;
        this._textureCache.clear();
        this._renderTargets.clear();
        this._queue.length = 0;
        this._seq = 0;
      },
      false
    );

    this.canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this._textureCache.clear();
        this._renderTargets.clear();
        this._activeRT = null;
        this._rtFailed = false;
        this._queue.length = 0;
        this._seq = 0;
        try {
          this._initGLResources();
          this._contextLost = false;
        } catch (err) {
          console.error('Failed to restore WebGL context:', err);
        }
      },
      false
    );
  }

  _createWhiteTexture() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  getWhiteTexture() {
    return this._whiteTexture;
  }

  _getTextureForImage(img) {
    if (!img) return this._whiteTexture;
    let tex = this._textureCache.get(img);
    if (tex) return tex;

    const gl = this.gl;
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this._textureCache.set(img, tex);
    return tex;
  }

  setCamera({ pos, eulerDeg, fov = 80, near = 1, far = 10000, aspect = null } = {}) {
    if (pos !== undefined) {
      this._camera.pos = readXYZ(pos, 0, 0, -400);
    }
    if (eulerDeg !== undefined) {
      this._camera.eulerDeg = readXYZ(eulerDeg, 0, 0, 0);
    }
    this._camera.fov = fov;
    this._camera.near = near;
    this._camera.far = far;
    this._camera.aspect = aspect || (this._targetWidth / this._targetHeight);
    this._rebuildCameraMatrices();
  }

  _rebuildCameraMatrices() {
    const cam = this._camera;
    const R = buildUnityRotation3(
      this._camRot3,
      cam.eulerDeg[0],
      cam.eulerDeg[1],
      cam.eulerDeg[2]
    );

    const px = cam.pos[0];
    const py = cam.pos[1];
    const pz = cam.pos[2];

    // V = R^T * Translate(-camPos)
    const V = this._viewMat;
    // Column 0 of R^T is row 0 of R: (R[0], R[3], R[6])
    V[0] = R[0];
    V[1] = R[3];
    V[2] = R[6];
    V[3] = 0;

    // Column 1 of R^T is row 1 of R: (R[1], R[4], R[7])
    V[4] = R[1];
    V[5] = R[4];
    V[6] = R[7];
    V[7] = 0;

    // Column 2 of R^T is row 2 of R: (R[2], R[5], R[8])
    V[8] = R[2];
    V[9] = R[5];
    V[10] = R[8];
    V[11] = 0;

    // Translation = -R^T * camPos
    V[12] = -(R[0] * px + R[1] * py + R[2] * pz);
    V[13] = -(R[3] * px + R[4] * py + R[5] * pz);
    V[14] = -(R[6] * px + R[7] * py + R[8] * pz);
    V[15] = 1;

    // Left-Handed Perspective Projection (zc > 0 in front of camera -> NDC [-1, 1])
    const P = this._projMat;
    P.fill(0);
    const f = 1.0 / Math.tan((cam.fov * DEG2RAD) * 0.5);
    const nf = cam.far - cam.near;
    P[0] = f / cam.aspect;
    P[5] = f;
    P[10] = (cam.far + cam.near) / nf;
    P[11] = 1.0;
    P[14] = (-2.0 * cam.far * cam.near) / nf;
    P[15] = 0.0;

    mat4Multiply(this._vpMat, P, V);
  }

  screenPointToRay(screenX, screenY, viewportW = this.width, viewportH = this.height) {
    const ndcX = (screenX / viewportW) * 2 - 1;
    const ndcY = 1 - (screenY / viewportH) * 2;
    const cam = this._camera;
    const f = 1.0 / Math.tan((cam.fov * DEG2RAD) * 0.5);

    const dxCam = (ndcX * cam.aspect) / f;
    const dyCam = ndcY / f;
    const dzCam = 1.0;
    const invLen = 1.0 / Math.hypot(dxCam, dyCam, dzCam);
    const cx = dxCam * invLen;
    const cy = dyCam * invLen;
    const cz = dzCam * invLen;

    const R = this._camRot3;
    const dx = R[0] * cx + R[3] * cy + R[6] * cz;
    const dy = R[1] * cx + R[4] * cy + R[7] * cz;
    const dz = R[2] * cx + R[5] * cy + R[8] * cz;

    return {
      origin: { x: cam.pos[0], y: cam.pos[1], z: cam.pos[2] },
      direction: { x: dx, y: dy, z: dz },
    };
  }

  screenToWorldPlaneZ(screenX, screenY, planeZ = 0, viewportW = this.width, viewportH = this.height) {
    const ray = this.screenPointToRay(screenX, screenY, viewportW, viewportH);
    if (Math.abs(ray.direction.z) < 1e-6) {
      return { x: ray.origin.x, y: ray.origin.y, z: planeZ };
    }
    const t = (planeZ - ray.origin.z) / ray.direction.z;
    return {
      x: ray.origin.x + ray.direction.x * t,
      y: ray.origin.y + ray.direction.y * t,
      z: planeZ,
    };
  }

  worldToScreen(worldPos, viewportW = this.width, viewportH = this.height) {
    const [wx, wy, wz] = readXYZ(worldPos, 0, 0, 0);
    const m = this._vpMat;
    const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
    const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
    const cz = m[2] * wx + m[6] * wy + m[10] * wz + m[14];
    const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
    if (Math.abs(cw) < 1e-6) {
      return { x: viewportW * 0.5, y: viewportH * 0.5, z: 0, behind: true };
    }
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * viewportW,
      y: (0.5 - ndcY * 0.5) * viewportH,
      z: cz / cw,
      behind: cw < 0,
    };
  }

  beginFrame(clearColor = [0, 0, 0, 1]) {
    if (this._contextLost || this.gl.isContextLost()) return;
    const gl = this.gl;
    this._activeRT = null;
    this._rtFailed = false;
    this._targetWidth = this.width;
    this._targetHeight = this.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(clearColor[0], clearColor[1], clearColor[2], clearColor[3] ?? 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._queue.length = 0;
    this._seq = 0;
  }

  beginRenderToTexture(width = 512, height = 256, clearColor = [0, 0, 0, 1]) {
    if (this._contextLost || this.gl.isContextLost()) {
      this._rtFailed = true;
      return false;
    }
    const gl = this.gl;
    const key = `${width}x${height}`;
    let rt = this._renderTargets.get(key);
    if (!rt) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      const depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteRenderbuffer(depthRb);
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        this._activeRT = null;
        this._rtFailed = true;
        this._queue.length = 0;
        this._seq = 0;
        return false;
      }

      rt = { fbo, tex, depthRb, width, height };
      this._renderTargets.set(key, rt);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this._activeRT = null;
        this._rtFailed = true;
        this._queue.length = 0;
        this._seq = 0;
        return false;
      }
    }

    this._activeRT = rt;
    this._rtFailed = false;
    this._targetWidth = width;
    this._targetHeight = height;

    gl.viewport(0, 0, width, height);
    gl.clearColor(clearColor[0], clearColor[1], clearColor[2], clearColor[3] ?? 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._queue.length = 0;
    this._seq = 0;
    return true;
  }

  endRenderToTexture() {
    if (this._contextLost || this.gl.isContextLost()) {
      this._activeRT = null;
      this._rtFailed = false;
      this._queue.length = 0;
      return null;
    }
    if (this._rtFailed || !this._activeRT) {
      this._rtFailed = false;
      this._activeRT = null;
      this._queue.length = 0;
      this._targetWidth = this.width;
      this._targetHeight = this.height;
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
      this.gl.viewport(0, 0, this.width, this.height);
      return null;
    }
    this.flush();
    const gl = this.gl;
    const tex = this._activeRT ? this._activeRT.tex : null;
    this._activeRT = null;
    this._rtFailed = false;
    this._targetWidth = this.width;
    this._targetHeight = this.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    return tex;
  }

  drawSprite(cmd) {
    if (!cmd || this._contextLost || this._rtFailed) return;
    const color = cmd.color || [1, 1, 1, 1];
    const alpha = color[3] !== undefined ? color[3] : 1;
    if (alpha <= 0.002) return;

    let tex = null;
    let quadW = 1;
    let quadH = 1;

    if (cmd.renderTexture) {
      tex = cmd.renderTexture;
      if (cmd.quadSize) {
        quadW = cmd.quadSize[0];
        quadH = cmd.quadSize[1];
      }
    } else {
      const img = cmd.image || (cmd.imgPath && this.assetLoader ? this.assetLoader.getImage(cmd.imgPath) : null);
      if (img) {
        tex = this._getTextureForImage(img);
        quadW = (img.naturalWidth || img.width || PPU) / PPU;
        quadH = (img.naturalHeight || img.height || PPU) / PPU;
      } else if (!cmd.imgPath) {
        tex = this._whiteTexture;
      } else {
        // Image path specified but not loaded yet
        return;
      }
      if (cmd.quadSize) {
        quadW = cmd.quadSize[0];
        quadH = cmd.quadSize[1];
      }
    }

    const pos = readXYZ(cmd.pos, 0, 0, 0);
    const euler = readXYZ(cmd.eulerDeg, 0, 0, 0);
    const scale = readXYZ(cmd.scale, 1, 1, 1);

    // Compute camera-space Z for deterministic depth tie-breaking
    const V = this._viewMat;
    const camZ = V[2] * pos[0] + V[6] * pos[1] + V[10] * pos[2] + V[14];

    this._queue.push({
      tex,
      pos,
      euler,
      sx: scale[0] * quadW,
      sy: scale[1] * quadH,
      sz: scale[2],
      r: color[0] ?? 1,
      g: color[1] ?? 1,
      b: color[2] ?? 1,
      a: alpha,
      order: cmd.order ?? 0,
      depthTest: Boolean(cmd.depthTest),
      camZ,
      seq: this._seq++,
    });
  }

  flush() {
    const count = this._queue.length;
    if (count === 0) return;
    if (this._contextLost || this._rtFailed || this.gl.isContextLost()) {
      this._queue.length = 0;
      return;
    }

    const queue = this._queue;
    queue.sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      if (Math.abs(a.camZ - b.camZ) > 0.001) return b.camZ - a.camZ;
      return a.seq - b.seq;
    });

    const gl = this.gl;
    gl.useProgram(this._program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._quadBuffer);
    gl.enableVertexAttribArray(this._aPos);
    gl.vertexAttribPointer(this._aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(this._aUv);
    gl.vertexAttribPointer(this._aUv, 2, gl.FLOAT, false, 16, 8);

    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this._uTex, 0);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    let lastTex = null;
    let lastDepthTest = null;

    const M = this._modelMat;
    const MVP = this._mvpMat;
    const R = this._tmpRot3;
    const VP = this._vpMat;

    for (let i = 0; i < count; i++) {
      const item = queue[i];

      if (item.depthTest !== lastDepthTest) {
        if (item.depthTest) {
          gl.enable(gl.DEPTH_TEST);
        } else {
          gl.disable(gl.DEPTH_TEST);
        }
        lastDepthTest = item.depthTest;
      }

      if (item.tex !== lastTex) {
        gl.bindTexture(gl.TEXTURE_2D, item.tex);
        lastTex = item.tex;
      }

      buildUnityRotation3(R, item.euler[0], item.euler[1], item.euler[2]);

      const sx = item.sx;
      const sy = item.sy;
      const sz = item.sz;

      // M = Translate(pos) * R * Scale(sx, sy, sz)
      M[0] = R[0] * sx;
      M[1] = R[1] * sx;
      M[2] = R[2] * sx;
      M[3] = 0;

      M[4] = R[3] * sy;
      M[5] = R[4] * sy;
      M[6] = R[5] * sy;
      M[7] = 0;

      M[8] = R[6] * sz;
      M[9] = R[7] * sz;
      M[10] = R[8] * sz;
      M[11] = 0;

      M[12] = item.pos[0];
      M[13] = item.pos[1];
      M[14] = item.pos[2];
      M[15] = 1;

      mat4Multiply(MVP, VP, M);

      gl.uniformMatrix4fv(this._uMvp, false, MVP);
      gl.uniform4f(this._uColor, item.r, item.g, item.b, item.a);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.disable(gl.DEPTH_TEST);
    this._queue.length = 0;
  }
}

export default Renderer3D;
