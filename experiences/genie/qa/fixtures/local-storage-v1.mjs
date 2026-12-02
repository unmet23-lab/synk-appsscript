// Frozen adapter from SYNK-appsscript f0e7cab8d539e13be5f056280c8369a1bf6dd283 for upgrade tests.
import * as G from '/packages/genie/src/index.mjs';
const STORAGE_KEY = 'synk-genie:v1';

export class LocalStorageAdapter {
  constructor(key = STORAGE_KEY, store = window.localStorage) {
    this.key = key;
    this.store = store;
  }
  load() {
    try {
      const raw = this.store.getItem(this.key);
      if (!raw) return { events: [], settings: {}, rev: 0 };
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !Array.isArray(data.events)) return { events: [], settings: {}, rev: 0, corrupt: true };
      const rev = Number.isInteger(data.rev) && data.rev >= 0 ? data.rev : 0;
      return { events: data.events, settings: data.settings && typeof data.settings === 'object' ? data.settings : {}, rev };
    } catch {
      // 읽지 못한 저장본은 그대로 둔다(부팅이 빈 원장으로 덮어쓰지 않도록 corrupt를 알린다).
      return { events: [], settings: {}, rev: 0, corrupt: true };
    }
  }
  /** 지금 저장된 판 번호. 읽을 수 없으면 -1. */
  peekRev() {
    const saved = this.load();
    return saved.corrupt ? -1 : saved.rev;
  }
  /**
   * 쓰기 직전에 저장된 판 번호를 다시 읽어, 내 판보다 새 판이 있으면 덮어쓰지 않는다.
   * force는 깨진 저장본을 초기화하거나 백업으로 덮어쓸 때만 쓴다.
   */
  save({ events, settings }, baseRev = 0, { force = false } = {}) {
    try {
      const stored = this.peekRev();
      if (!force && stored > baseRev) return { ok: false, conflict: true, rev: stored };
      const rev = Math.max(stored, baseRev) + 1;
      this.store.setItem(this.key, JSON.stringify({ format: G.LEDGER_FORMAT, schemaVersion: G.SCHEMA_VERSION, rev, events, settings }));
      return { ok: true, rev };
    } catch (error) {
      return { ok: false, error };
    }
  }
  reset(baseRev = 0) {
    return this.save({ events: [], settings: {} }, baseRev, { force: true });
  }
}
