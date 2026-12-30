const FADE_IN_TIME = 1.0;
const FADE_OUT_TIME = 0.1;
const BGM_VOLUME = 0.7;
const SFX_VOLUME = 0.6;
const MAX_SFX_POLYPHONY = 14;

export class AudioController {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._bgmGain = null;
    this._bgmFilter = null;
    this._sfxGain = null;

    this._clipUrls = new Map();
    this._fetchPromises = new Map();
    this._rawBuffers = new Map();
    this._decodedBuffers = new Map();
    this._decodingPromises = new Map();

    this._muted = false;
    this._pausedLowpass = false;
    this._unlocked = false;

    this._lastClipId = '';
    this._activeBgm = null;
    this._pendingBgm = null;
    this._activeSfx = new Set();

    this._gestureInstalled = false;
    this.installGestureUnlock();
  }

  installGestureUnlock() {
    if (this._gestureInstalled || typeof window === 'undefined') return;
    this._gestureInstalled = true;
    const onGesture = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('touchstart', onGesture, { passive: true });
    window.addEventListener('touchend', onGesture, { passive: true });
    window.addEventListener('click', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this._ctx = ctx;

    this._masterGain = ctx.createGain();
    this._masterGain.gain.value = this._muted ? 0 : 1;
    this._masterGain.connect(ctx.destination);

    this._bgmFilter = ctx.createBiquadFilter();
    this._bgmFilter.type = 'lowpass';
    this._bgmFilter.frequency.value = this._pausedLowpass ? 700 : 20000;
    this._bgmFilter.Q.value = 0.7;
    this._bgmFilter.connect(this._masterGain);

    this._bgmGain = ctx.createGain();
    this._bgmGain.gain.value = this._pausedLowpass ? 0.72 : 1.0;
    this._bgmGain.connect(this._bgmFilter);

    this._sfxGain = ctx.createGain();
    this._sfxGain.gain.value = 1.0;
    this._sfxGain.connect(this._masterGain);

    return ctx;
  }

  _clipPriority(clipId) {
    if (clipId === 'bgm_menu_intro') return 0;
    if (clipId === 'bgm_menu_loop') return 1;
    if (clipId === 'crowd' || clipId.startsWith('sfx_')) return 2;
    if (clipId.startsWith('speak_')) return 3;
    if (clipId === 'bgm_fanfare') return 4;
    if (clipId === 'bgm_main_loop') return 5;
    return 3;
  }

  _fetchClip(clipId) {
    if (this._rawBuffers.has(clipId)) {
      return Promise.resolve(this._rawBuffers.get(clipId));
    }
    if (this._fetchPromises.has(clipId)) {
      return this._fetchPromises.get(clipId);
    }
    const url = this._clipUrls.get(clipId);
    if (!url) return Promise.resolve(null);

    const p = fetch(encodeURI(url))
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        this._fetchPromises.delete(clipId);
        if (!buf) return null;
        this._rawBuffers.set(clipId, buf);
        if (this._ctx && this._ctx.state === 'running') {
          this._decodeClip(clipId);
          if (
            this._activeBgm &&
            this._activeBgm.state.clipId === clipId &&
            !this._activeBgm.state.stopped &&
            !this._activeBgm.state.source
          ) {
            this._startBgmNow(
              clipId,
              this._activeBgm.state.loop,
              this._activeBgm.state
            );
          }
        }
        return buf;
      })
      .catch(() => {
        this._fetchPromises.delete(clipId);
        return null;
      });

    this._fetchPromises.set(clipId, p);
    return p;
  }

  async loadClips(clipMap, concurrency = 3) {
    if (!clipMap || typeof clipMap !== 'object') return;
    const entries = Object.entries(clipMap).filter(([, url]) => Boolean(url));
    for (const [clipId, url] of entries) {
      this._clipUrls.set(clipId, url);
    }

    // Prioritize menu BGM & SFX first, and heavy bgm_main_loop last
    entries.sort((a, b) => this._clipPriority(a[0]) - this._clipPriority(b[0]));

    let cursor = 0;
    const worker = async () => {
      while (cursor < entries.length) {
        const idx = cursor++;
        const [clipId] = entries[idx];
        await this._fetchClip(clipId);
      }
    };

    const workers = [];
    const count = Math.min(Math.max(1, concurrency), entries.length);
    for (let i = 0; i < count; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
  }

  getLoadedCount() {
    return this._rawBuffers.size;
  }

  async _decodeClip(clipId) {
    if (this._decodedBuffers.has(clipId)) {
      return this._decodedBuffers.get(clipId);
    }
    if (this._decodingPromises.has(clipId)) {
      return this._decodingPromises.get(clipId);
    }
    const ctx = this._ensureContext();
    const raw = this._rawBuffers.get(clipId);
    if (!ctx || !raw) return null;

    const promise = ctx
      .decodeAudioData(raw.slice(0))
      .then((audioBuf) => {
        this._decodedBuffers.set(clipId, audioBuf);
        this._decodingPromises.delete(clipId);
        return audioBuf;
      })
      .catch(() => {
        this._decodingPromises.delete(clipId);
        return null;
      });

    this._decodingPromises.set(clipId, promise);
    return promise;
  }

  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this._onUnlocked();
        })
        .catch(() => {});
    } else if (ctx.state === 'running') {
      this._onUnlocked();
    }
  }

  _onUnlocked() {
    this._unlocked = true;
    for (const clipId of this._rawBuffers.keys()) {
      if (!this._decodedBuffers.has(clipId) && !this._decodingPromises.has(clipId)) {
        this._decodeClip(clipId);
      }
    }
    if (this._pendingBgm) {
      const pending = this._pendingBgm;
      this._pendingBgm = null;
      this._startBgmNow(pending.clipId, pending.loop, pending.handleState);
    }
  }

  PlayBgm(clipId, loop = true) {
    if (!clipId) return this._createEmptyHandle('');

    if (
      loop &&
      clipId === this._lastClipId &&
      this._activeBgm &&
      this._activeBgm.state.playing
    ) {
      return this._activeBgm.handle;
    }

    this._lastClipId = clipId;
    this.StopBgm(FADE_OUT_TIME);

    const state = {
      clipId,
      loop,
      playing: true,
      ended: false,
      stopped: false,
      source: null,
      gain: null,
    };

    const handle = {
      clipId,
      isPlaying: () => state.playing && !state.ended && !state.stopped,
      hasEnded: () => state.ended,
      stop: (fadeOut = FADE_OUT_TIME) => this._stopBgmEntry(state, fadeOut),
    };

    this._activeBgm = { state, handle };

    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== 'running') {
      this._pendingBgm = { clipId, loop, handleState: state };
      if (ctx && ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => this._onUnlocked())
          .catch(() => {});
      }
      return handle;
    }

    this._startBgmNow(clipId, loop, state);
    return handle;
  }

  playBgm(clipId, loop = true) {
    return this.PlayBgm(clipId, loop);
  }

  _startBgmNow(clipId, loop, state) {
    if (state.stopped) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    const launch = (buffer) => {
      if (!buffer || state.stopped) {
        state.playing = false;
        return;
      }
      if (this._activeBgm && this._activeBgm.state !== state) {
        state.playing = false;
        return;
      }

      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(BGM_VOLUME, now + FADE_IN_TIME);
      gain.connect(this._bgmGain);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = Boolean(loop);
      src.connect(gain);

      state.source = src;
      state.gain = gain;
      state.playing = true;

      src.onended = () => {
        if (!state.stopped) {
          state.ended = true;
          state.playing = false;
        }
      };

      try {
        src.start(now);
      } catch (_err) {
        state.playing = false;
      }
    };

    const cached = this._decodedBuffers.get(clipId);
    if (cached) {
      launch(cached);
    } else if (this._rawBuffers.has(clipId)) {
      this._decodeClip(clipId).then(launch);
    } else if (this._clipUrls.has(clipId)) {
      // Prioritize downloading the requested BGM immediately
      this._fetchClip(clipId).then((buf) => {
        if (!buf) {
          state.playing = false;
          return;
        }
        if (state.stopped || (this._activeBgm && this._activeBgm.state !== state) || state.source) {
          return;
        }
        this._decodeClip(clipId).then(launch);
      });
    } else {
      state.playing = false;
    }
  }

  _stopBgmEntry(state, fadeOut = FADE_OUT_TIME) {
    if (!state || state.stopped) return;
    state.stopped = true;
    state.playing = false;

    const ctx = this._ctx;
    if (state.source && state.gain && ctx) {
      const now = ctx.currentTime;
      const dur = Math.max(0.01, fadeOut);
      try {
        state.gain.gain.cancelScheduledValues(now);
        state.gain.gain.setValueAtTime(state.gain.gain.value, now);
        state.gain.gain.linearRampToValueAtTime(0.0001, now + dur);
        state.source.stop(now + dur + 0.02);
      } catch (_err) {
        try {
          state.source.stop();
        } catch (_e2) {}
      }
    }
  }

  StopBgm(fadeOutTime = FADE_OUT_TIME) {
    this._pendingBgm = null;
    if (this._activeBgm) {
      this._stopBgmEntry(this._activeBgm.state, fadeOutTime);
      this._activeBgm = null;
    }
  }

  stopBgm(fadeOutTime = FADE_OUT_TIME) {
    this.StopBgm(fadeOutTime);
  }

  PlayEffect(clipId, volumeScale = 1.0) {
    if (!clipId) return;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const playBuf = (buffer) => {
      if (!buffer || this._ctx.state !== 'running') return;

      if (this._activeSfx.size >= MAX_SFX_POLYPHONY) {
        const oldest = this._activeSfx.values().next().value;
        if (oldest) {
          this._activeSfx.delete(oldest);
          try {
            oldest.stop();
          } catch (_err) {}
        }
      }

      const gain = ctx.createGain();
      gain.gain.value = SFX_VOLUME * volumeScale;
      gain.connect(this._sfxGain);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(gain);
      this._activeSfx.add(src);

      src.onended = () => {
        this._activeSfx.delete(src);
      };

      try {
        src.start(ctx.currentTime);
      } catch (_err) {
        this._activeSfx.delete(src);
      }
    };

    const cached = this._decodedBuffers.get(clipId);
    if (cached) {
      playBuf(cached);
    } else if (this._rawBuffers.has(clipId)) {
      this._decodeClip(clipId).then(playBuf);
    }
  }

  playEffect(clipId, volumeScale = 1.0) {
    this.PlayEffect(clipId, volumeScale);
  }

  setPausedLowpass(enabled) {
    this._pausedLowpass = Boolean(enabled);
    if (!this._ctx || !this._bgmFilter || !this._bgmGain) return;

    const now = this._ctx.currentTime;
    const rampTime = 0.25;
    const targetFreq = this._pausedLowpass ? 700 : 20000;
    const targetGain = this._pausedLowpass ? 0.72 : 1.0;

    try {
      this._bgmFilter.frequency.cancelScheduledValues(now);
      this._bgmFilter.frequency.setValueAtTime(this._bgmFilter.frequency.value, now);
      this._bgmFilter.frequency.linearRampToValueAtTime(targetFreq, now + rampTime);

      this._bgmGain.gain.cancelScheduledValues(now);
      this._bgmGain.gain.setValueAtTime(this._bgmGain.gain.value, now);
      this._bgmGain.gain.linearRampToValueAtTime(targetGain, now + rampTime);
    } catch (_err) {
      this._bgmFilter.frequency.value = targetFreq;
      this._bgmGain.gain.value = targetGain;
    }
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._masterGain && this._ctx) {
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setValueAtTime(this._muted ? 0 : 1, now);
    }
  }

  isMuted() {
    return this._muted;
  }

  toggleMuted() {
    this.setMuted(!this._muted);
    return this._muted;
  }

  _createEmptyHandle(clipId) {
    return {
      clipId,
      isPlaying: () => false,
      hasEnded: () => true,
      stop: () => {},
    };
  }
}

export default AudioController;
