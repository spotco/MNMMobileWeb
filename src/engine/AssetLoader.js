const IMAGE_EXT_RE = /\.(png|jpg|jpeg|webp|gif)$/i;

export class AssetLoader {
  constructor() {
    this._images = new Map();
    this._pending = new Map();
    this._failed = new Set();
    this.sceneData = null;
  }

  async loadSceneData(url = 'data/scene_data.json') {
    const res = await fetch(encodeURI(url));
    if (!res.ok) {
      throw new Error(`Failed to load scene data (${res.status}): ${url}`);
    }
    this.sceneData = await res.json();
    return this.sceneData;
  }

  collectSceneImagePaths(node = this.sceneData, out = new Set()) {
    if (!node) return out;
    if (typeof node === 'string') {
      if (node.startsWith('img/') && IMAGE_EXT_RE.test(node)) {
        out.add(node);
      }
      return out;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        this.collectSceneImagePaths(node[i], out);
      }
      return out;
    }
    if (typeof node === 'object') {
      const vals = Object.values(node);
      for (let i = 0; i < vals.length; i++) {
        this.collectSceneImagePaths(vals[i], out);
      }
    }
    return out;
  }

  loadImage(path, maxRetries = 2) {
    if (!path) return Promise.resolve(null);
    if (this._images.has(path)) {
      return Promise.resolve(this._images.get(path));
    }
    if (this._pending.has(path)) {
      return this._pending.get(path);
    }

    const retryDelays = [250, 600];
    const encodedBase = encodeURI(path);

    const promise = new Promise((resolve) => {
      let attempt = 0;

      const tryLoad = () => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          this._failed.delete(path);
          this._images.set(path, img);
          this._pending.delete(path);
          resolve(img);
        };
        img.onerror = () => {
          if (attempt < maxRetries) {
            const delay = retryDelays[attempt] ?? 600;
            attempt += 1;
            setTimeout(tryLoad, delay);
          } else {
            this._failed.add(path);
            this._pending.delete(path);
            resolve(null);
          }
        };
        img.src = attempt === 0 ? encodedBase : `${encodedBase}?retry=${attempt}`;
      };

      tryLoad();
    });

    this._pending.set(path, promise);
    return promise;
  }

  async loadAll(paths, onProgress = null) {
    const unique = [];
    const seen = new Set();
    for (const p of paths) {
      if (typeof p === 'string' && p.length > 0 && !seen.has(p)) {
        seen.add(p);
        unique.push(p);
      }
    }

    const total = unique.length;
    if (total === 0) {
      if (onProgress) onProgress(0, 0, '');
      return this._images;
    }

    let done = 0;
    const concurrency = 24;
    let cursor = 0;

    const worker = async () => {
      while (cursor < total) {
        const idx = cursor++;
        const path = unique[idx];
        await this.loadImage(path);
        done++;
        if (onProgress) {
          onProgress(done, total, path);
        }
      }
    };

    const workers = [];
    const workerCount = Math.min(concurrency, total);
    for (let i = 0; i < workerCount; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
    return this._images;
  }

  getImage(path) {
    return this._images.get(path) || null;
  }

  getLoadedCount() {
    return this._images.size;
  }

  getFailedPaths() {
    return Array.from(this._failed);
  }
}

export default AssetLoader;
