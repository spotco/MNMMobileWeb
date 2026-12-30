export class PauseHelper {
  constructor() {
    this._flags = 0;
  }

  pause(flag) {
    this._flags |= flag;
  }

  unpause(flag) {
    this._flags &= ~flag;
  }

  unpauseAll() {
    this._flags = 0;
  }

  isPaused(flag) {
    return (this._flags & flag) !== 0;
  }

  // C# PascalCase aliases
  Pause(flag) {
    this.pause(flag);
  }

  Unpause(flag) {
    this.unpause(flag);
  }

  UnpauseAll() {
    this.unpauseAll();
  }

  IsPaused(flag) {
    return this.isPaused(flag);
  }
}

export default PauseHelper;
