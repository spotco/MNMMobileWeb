import { Util, clamp, drpt } from '../Util.js';

export class ScrollText {
  constructor() {
    this._words = '';
    this._buf = '';
    this._ct = 0;
    this._spd = 5;
    this._chars_per_tick = 3;
  }

  load(words, speed = 5) {
    this._buf = '';
    this._ct = 0;
    this._spd = speed;
    this._words = words != null ? String(words) : '';
  }

  fixedUpdate() {
    if (this._buf.length >= this._words.length) return;
    this._ct += 1;
    if (this._ct >= this._spd) {
      this._ct = 0;
      let count = 0;
      while (this._words.length > this._buf.length) {
        this._buf += this._words[this._buf.length];
        count += 1;
        if (count >= this._chars_per_tick) break;
      }
    }
  }

  finished() {
    return this._buf.length >= this._words.length;
  }

  finish() {
    this._buf = this._words;
  }

  clear() {
    this._buf = '';
    this._words = '';
    this._ct = 0;
  }

  getText() {
    return this._buf;
  }
}

export class ChatManager {
  constructor() {
    this._text_scroll = new ScrollText();
    this._messages = [];
    this._ids = [];
    this._current_id = 0;
    this._ct = 0;
    this._imgAlpha = 0;
    this._imgTarAlpha = 0;
  }

  push_message(msg, id = 0) {
    this._messages.push(String(msg));
    this._ids.push(id);
  }

  pushMessage(msg, id = 0) {
    this.push_message(msg, id);
  }

  clear_messages() {
    this._text_scroll.finish();
    this._messages.length = 0;
    this._ids.length = 0;
    this._text_scroll.clear();
    this._current_id = 0;
    this._ct = 0;
    this._imgAlpha = 0;
    this._imgTarAlpha = 0;
  }

  clearMessages() {
    this.clear_messages();
  }

  advance_next() {
    if (!this._text_scroll.finished()) {
      this._text_scroll.finish();
      return;
    }
    if (this._messages.length > 0) {
      this._text_scroll.load(this._messages.shift());
      this._current_id = this._ids.shift();
      this._ct = 150;
      this._imgTarAlpha = 1;
    } else {
      this._ct = 0;
    }
  }

  fixedUpdate() {
    this._text_scroll.fixedUpdate();

    if (this._ct <= 0 && this._messages.length > 0 && this._text_scroll.finished()) {
      this._text_scroll.load(this._messages.shift());
      this._current_id = this._ids.shift();
    } else if (this._text_scroll.finished()) {
      this._ct -= Util.dt_scale * 2.0;
      this._imgTarAlpha = clamp(this._ct / 100.0, 0, 1);
    } else {
      this._imgTarAlpha = 1;
      this._ct = 150;
    }

    this._imgAlpha = drpt(this._imgAlpha, this._imgTarAlpha, 1 / 8.0);
  }

  getAlpha() {
    return this._imgAlpha;
  }

  getText() {
    return this._text_scroll.getText();
  }
}

export default ChatManager;
