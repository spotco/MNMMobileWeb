const STORAGE_KEY = 'mnm_mobile_save_v1';

const DEFAULT_SAVE = Object.freeze({
  highestLevelReached: 1,
  matchesWon: 0,
  totalGoalsScored: 0,
  totalGoalsConceded: 0,
  muted: false,
  improvedAI: true,
  improvedAIUserSet: false,
});

export class SaveManager {
  constructor() {
    this._data = { ...DEFAULT_SAVE };
    this.load();
  }

  load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const userSet = Boolean(parsed.improvedAIUserSet);
          this._data = {
            highestLevelReached: Number.isFinite(parsed.highestLevelReached)
              ? Math.max(1, Math.floor(parsed.highestLevelReached))
              : DEFAULT_SAVE.highestLevelReached,
            matchesWon: Number.isFinite(parsed.matchesWon)
              ? Math.max(0, Math.floor(parsed.matchesWon))
              : DEFAULT_SAVE.matchesWon,
            totalGoalsScored: Number.isFinite(parsed.totalGoalsScored)
              ? Math.max(0, Math.floor(parsed.totalGoalsScored))
              : DEFAULT_SAVE.totalGoalsScored,
            totalGoalsConceded: Number.isFinite(parsed.totalGoalsConceded)
              ? Math.max(0, Math.floor(parsed.totalGoalsConceded))
              : DEFAULT_SAVE.totalGoalsConceded,
            muted: Boolean(parsed.muted),
            improvedAI: userSet ? Boolean(parsed.improvedAI) : DEFAULT_SAVE.improvedAI,
            improvedAIUserSet: userSet,
          };
        }
      }
    } catch (_err) {
      this._data = { ...DEFAULT_SAVE };
    }
    return this.getStats();
  }

  save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this._data));
    } catch (_err) {
      // Ignore storage errors in restricted environments
    }
  }

  recordGoal(isPlayer) {
    if (isPlayer) {
      this._data.totalGoalsScored += 1;
    } else {
      this._data.totalGoalsConceded += 1;
    }
    this.save();
  }

  recordLevelReached(levelNum) {
    const n = Math.max(1, Math.floor(Number(levelNum) || 1));
    if (n > this._data.highestLevelReached) {
      this._data.highestLevelReached = n;
      this.save();
    }
  }

  recordWin() {
    this._data.matchesWon += 1;
    this.save();
  }

  setMuted(bool) {
    this._data.muted = Boolean(bool);
    this.save();
  }

  isMuted() {
    return Boolean(this._data.muted);
  }

  setImprovedAI(bool) {
    this._data.improvedAI = Boolean(bool);
    this._data.improvedAIUserSet = true;
    this.save();
  }

  isImprovedAI() {
    return Boolean(this._data.improvedAI);
  }

  getStats() {
    return { ...this._data };
  }
}

export default SaveManager;
