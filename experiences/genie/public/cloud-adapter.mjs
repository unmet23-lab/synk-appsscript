// 계정 원본과 미전송 쓰기는 탭 메모리에만 둔다. 서버 판 번호와 화면의 로컬 판 번호는 독립적이다.
import { applyRedactions } from '../../../packages/genie/src/ledger.mjs';
/** @typedef {{owner: string, accessToken: string}} GenieSession 검증된 SYNK ID와 기존 접근 토큰 */
/**
 * @typedef {object} GenieConfig
 * @property {string} apiBase 신뢰한 호스트 코드가 제공한 지니 함수 URL
 * @property {() => GenieSession|null} getSession 요청 전후에 현재 계정을 확인한다.
 * @property {string} [apikey] Supabase 공개 키
 * @property {(changed: () => void) => (() => void)|void} [subscribeSession]
 * @property {'web'|'mobile'} [channel]
 */
/** @typedef {{owner:string, server_rev:number, reset_rev:number, full:boolean, events:object[]}} LedgerReply */
const fail = (code, status = 0) => Object.assign(new Error(code), { code, status });
import { guestClaim, guestVisit, withGuestLock } from './local-ledger.mjs';
const generateRoutes = new Set(['generate-ab', 'before-after', 'refine', 'proof-task']);
// Only these status/code pairs are emitted before an import writes or after its transaction rolls back.
const importRefusals = new Map([
  [400, new Set(['INVALID_GUEST_TICKET','FORBIDDEN_FIELD','INVALID_EVENT','INVALID_EVENTS','INVALID_FIELDS',
    'INVALID_CHANNEL','INVALID_DEPTH','INVALID_JSON','INVALID_QUERY','INVALID_REQUEST','INVALID_REVISION','INVALID_TEXT','INVALID_UTF8'])],
  [409, new Set(['GUEST_CONTEXT_REQUIRED','GUEST_RESET_CONFLICT'])],
  [413, new Set(['BODY_TOO_LARGE','EVENT_TOO_LARGE','TOO_MANY_EVENTS','LEDGER_TOO_LARGE'])],
  [415, new Set(['JSON_REQUIRED'])],
]);

function refusedImport(error) {
  if (!importRefusals.get(error.status)?.has(error.code)) return null;
  if (error.status === 413) return 'guest_too_large';
  if (error.code === 'GUEST_CONTEXT_REQUIRED') return 'guest_context_required';
  if (error.code === 'GUEST_RESET_CONFLICT') return 'guest_conflict';
  return 'guest_rejected';
}

export function trustedGenieApiBase(value, page = globalThis.location?.href) {
  if (!value) throw fail('API_BASE_REQUIRED');
  const url = new URL(value, page);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))
      || url.username || url.password || url.search || url.hash) throw fail('INVALID_API_BASE');
  return url.href.replace(/\/+$/, '');
}

function readVisit(guest) {
  try {
    const visit = JSON.parse(guest.store.getItem(guestVisit));
    if (/^[a-f0-9]{32}$/.test(visit?.guest_id) && typeof visit.guest_ticket === 'string' && visit.guest_ticket) return visit;
  } catch { /* 저장 공간을 쓰지 못하거나 방문 표가 없다. */ }
  return null;
}

/** 새 게스트 체험이 시작되기 전의 서버 시각표. 기존 사건이나 백업을 새 표에 편입시키지 않는다. */
export async function prepareGuestVisit(config, guest, { locks = globalThis.navigator?.locks, fetcher = globalThis.fetch } = {}) {
  if (!config?.apiBase || config.getSession() || !guest?.store || !(guest.db || locks)) return;
  try {
    const start = guest.load();
    if (start.corrupt || start.events.length || guest.store.getItem(guestClaim)
        || readVisit(guest)?.emptyRev === start.rev) return;
    const res = await fetcher(trustedGenieApiBase(config.apiBase) + '/guest-start', {
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: config.apikey ? { apikey: config.apikey } : {}, signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return;
    const visit = await res.json();
    await withGuestLock(locks, () => {
      const now = guest.load();
      if (config.getSession() || now.corrupt || now.rev !== start.rev || now.events.length
          || guest.store.getItem(guestClaim) || readVisit(guest)?.emptyRev === now.rev
          || !/^[a-f0-9]{32}$/.test(visit?.guest_id) || typeof visit.guest_ticket !== 'string' || !visit.guest_ticket) return;
      guest.store.setItem(guestVisit, JSON.stringify({ emptyRev: now.rev, guest_id: visit.guest_id, guest_ticket: visit.guest_ticket }));
    }, guest);
  } catch { /* 시각표가 없어도 로컬 체험은 계속된다. */ }
}

export function guestEventId(id, guest) {
  const visit = readVisit(guest);
  if (!visit) return id;
  const record = guest.load();
  if (record.corrupt || (!record.events.length && record.rev !== visit.emptyRev)
      || record.events.some(e => typeof e?.id !== 'string' || !e.id.startsWith(visit.guest_id + '.'))) return id;
  return visit.guest_id + '.' + id;
}

export class GenieCloudAdapter {
  /** @param {GenieConfig} config */
  constructor(config, { onChange = () => {}, onStatus = () => {}, fetcher = globalThis.fetch,
    locks = globalThis.navigator?.locks } = {}) {
    this.base = trustedGenieApiBase(config.apiBase);
    this.config = config;
    this.owner = config.getSession()?.owner;
    if (!this.owner) throw fail('SESSION_REQUIRED', 401);
    this.fetcher = fetcher;
    this.onChange = onChange;
    this.onStatus = onStatus;
    this.locks = locks;
    this.life = new AbortController();
    this.data = { events: [], settings: {}, rev: 0 };
    this.confirmed = new Map();
    this.pending = new Set();
    this.serverRev = 0;
    this.resetRev = 0;
    this.externalChanges = 0;
    this.ready = false;
    this.busy = false;
    this.running = null;
    this.status = 'connecting';
  }

  report(code) {
    if (this.status !== code) {
      this.status = code;
      this.onStatus(code);
    }
  }
  session() {
    const session = this.config.getSession();
    if (this.life.signal.aborted || session?.owner !== this.owner || !session?.accessToken) {
      throw fail('SESSION_CHANGED', 401);
    }
    return session;
  }
  async request(path, body, signal) {
    let { accessToken } = this.session();
    if (this.config.sessionForRequest) {
      const verified = await this.config.sessionForRequest();
      if (verified.owner !== this.owner || this.life.signal.aborted) throw fail('SESSION_CHANGED', 401);
      accessToken = verified.accessToken;
    }
    const signals = [this.life.signal, AbortSignal.timeout(35000)];
    if (signal) signals.push(signal);
    const headers = { Authorization: 'Bearer ' + accessToken, 'X-Genie-Owner': this.owner };
    if (this.config.apikey) headers.apikey = this.config.apikey;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const requestSignal = AbortSignal.any(signals);
    const fetcher = this.fetcher;
    const response = await fetcher(this.base + '/' + path, {
      method: body === undefined ? 'GET' : 'POST', headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      signal: requestSignal,
    });
    const data = await response.json();
    requestSignal.throwIfAborted();
    this.session();
    if (!response.ok || data?.ok === false) {
      if ([401, 403].includes(response.status) && this.config.superseded?.(accessToken)) {
        throw fail('TOKEN_REFRESH_PENDING');
      }
      const error = fail(data?.error?.code ?? data?.error ?? 'REQUEST_FAILED', response.status);
      error.data = data;
      throw error;
    }
    if (data?.owner !== undefined && data.owner !== this.owner) throw fail('OWNER_MISMATCH', 403);
    return data;
  }
  receive(reply) {
    if (reply?.owner !== this.owner || !Number.isSafeInteger(reply.server_rev) || reply.server_rev < this.serverRev
        || !Number.isSafeInteger(reply.reset_rev) || reply.reset_rev < this.resetRev || reply.reset_rev > reply.server_rev
        || typeof reply.full !== 'boolean' || !Array.isArray(reply.events)
        || (reply.reset_rev > this.resetRev && !reply.full)) throw fail('INVALID_SNAPSHOT');
    if (reply.reset_rev !== this.resetRev && this.ready) this.resetChanged = true;
    if (reply.full) this.confirmed.clear();
    for (const event of reply.events) this.confirmed.set(event.id, event);
    this.serverRev = reply.server_rev;
    this.resetRev = reply.reset_rev;
  }
  publish(pendingRetractions = []) {
    let events = [...this.confirmed.values()].sort((a, b) => a.seq - b.seq);
    if (pendingRetractions.length) {
      let seq = events.at(-1)?.seq ?? 0;
      events = applyRedactions([...events, ...pendingRetractions.map(e => ({...e, seq: ++seq}))]);
    }
    if (!this.resetChanged && JSON.stringify(events) === JSON.stringify(this.data.events)) return;
    this.data = { ...this.data, events, rev: this.data.rev + 1 };
    const reset = Boolean(this.resetChanged);
    this.resetChanged = false;
    if (this.ready) this.onChange({ reset });
  }
  async connect({ guest } = {}) {
    this.receive(await this.request('ledger'));
    let imported = false;
    let status = 'ready';
    if (guest) {
      if (!(guest.db || this.locks) || !guest.store) {
        if (guest.load().events.length) status = 'guest_busy';
      }
      else {
        const snapshot = await withGuestLock(this.locks, () => {
          const record = guest.load();
          if (record.corrupt) return null;
          if (!record.events.length) return {empty:true};
          const prior = guest.store.getItem(guestClaim);
          let existing;
          try { existing = prior ? JSON.parse(prior) : null; } catch { return null; }
          const claim = existing ?? {
            owner: this.owner, base_rev: this.serverRev, reset_rev: this.resetRev, guest_rev: record.rev,
          };
          if (claim.owner !== this.owner || claim.guest_rev !== record.rev) return null;
          if (claim.denied) return {denied:claim.reason};
          guest.store.setItem(guestClaim, JSON.stringify(claim));
          const visit = readVisit(guest);
          const ticket = visit && record.events.every(e => typeof e?.id === 'string' && e.id.startsWith(visit.guest_id + '.'))
            ? visit.guest_ticket : null;
          return {record, claim, ticket};
        }, guest).catch(() => null);
        if (!snapshot) status = 'guest_busy';
        else if (snapshot.denied) status = snapshot.denied;
        else if (!snapshot.empty) {
          const {record, claim, ticket} = snapshot;
          const stillClaimed = () => {
            const current = JSON.parse(guest.store.getItem(guestClaim) ?? 'null');
            return current?.owner === this.owner && current.guest_rev === record.rev && guest.load().rev === record.rev;
          };
          for (let attempt = 0; ; attempt++) {
            try {
              this.receive(await this.request('import', {base_rev: claim.base_rev, events: record.events,
                channel: this.config.channel ?? 'web', ...(ticket ? {guest_ticket: ticket} : {})}));
              break;
            } catch (error) {
              if (error.status === 409 && error.code === 'GENIE_REFERENCE_PENDING') {
                status = 'guest_reference_pending';
                break;
              }
              const refusal = refusedImport(error);
              if (refusal) { status = refusal; break; }
              if (error.status !== 409 || error.code !== 'REVISION_CONFLICT') throw error;
              this.receive(await this.request('ledger'));
              if (claim.reset_rev !== this.resetRev) {
                status = 'guest_conflict'; break;
              }
              if (record.events.every(e => this.confirmed.has(e.id))) break;
              if (attempt >= 2 || !await withGuestLock(this.locks, () => {
                if (!stillClaimed()) return false;
                claim.base_rev = this.serverRev;
                guest.store.setItem(guestClaim, JSON.stringify(claim));
                return true;
              }, guest).catch(() => false)) { status = 'guest_busy'; break; }
            }
          }
          if (status === 'ready') {
            imported = await withGuestLock(this.locks, () => {
              if (!stillClaimed() || !guest.reset(record.rev).ok) return false;
              guest.store.removeItem(guestClaim);
              guest.store.removeItem(guestVisit);
              return true;
            }, guest).catch(() => false);
            if (!imported && guest.load().events.length) status = 'guest_busy';
          } else if (status !== 'guest_busy' && status !== 'guest_reference_pending') {
            await withGuestLock(this.locks, () => {
              if (stillClaimed()) guest.store.setItem(guestClaim, JSON.stringify({...claim, denied:true, reason:status}));
            }, guest);
          }
        }
      }
    }
    this.publish();
    this.ready = true;
    this.report(status);
    return { imported };
  }
  load() { return structuredClone(this.data); }
  save({ events, settings }, baseRev) {
    try { this.session(); } catch { return { ok: false }; }
    if (!this.ready || this.busy || baseRev !== this.data.rev) return { ok: false, conflict: true, rev: this.data.rev };
    const previousIds = new Set(this.data.events.map(e => e.id));
    const nextIds = new Set(events.map(e => e.id));
    if (nextIds.size !== events.length || !this.data.events.every(e => nextIds.has(e.id))) {
      return { ok: false, conflict: true, rev: this.data.rev };
    }
    for (const e of events) {
      if (!previousIds.has(e.id)) this.pending.add(e.id);
      if (e.redacted && this.confirmed.has(e.id)) this.confirmed.set(e.id, e);
    }
    this.data = { events: structuredClone(events), settings: { ...settings }, rev: this.data.rev + 1 };
    if (this.pending.size) {
      this.report('pending');
      queueMicrotask(() => this.sync().catch(() => {}));
    }
    return { ok: true, rev: this.data.rev };
  }
  // 409 뒤에 양의 쓰기를 새 판에 붙여 되보내지 않는다. 같은 초기화 세대의 미확인 철회만 다시 확인한다.
  async reconcile(kind) {
    this.externalChanges++;
    const generation = this.resetRev;
    const latest = await this.request('ledger');
    const negatives = this.data.events.filter(e => this.pending.has(e.id) && e.type === 'memory.retracted');
    this.receive(latest);
    this.pending.clear();
    if (kind === 'conflict' && generation === this.resetRev) {
      for (const e of negatives) if (!this.confirmed.has(e.id)) this.pending.add(e.id);
    }
    this.publish(negatives.filter(e => this.pending.has(e.id)));
    this.report(kind);
  }
  async exchange() {
    let conflicts = 0;
    do {
      const before = this.serverRev;
      const events = this.pending.size ? this.data.events.filter(e => this.pending.has(e.id)).slice(0, 256) : [];
      try {
        const reply = events.length ? await this.request('push', {
          base_rev: before, events, channel: this.config.channel ?? 'web',
        }) : await this.request('pull?after_rev=' + before);
        if (!events.length && reply.server_rev !== before && this.pending.size) {
          await this.reconcile('conflict');
        } else {
          if (!events.length && reply.server_rev !== before) this.externalChanges++;
          this.receive(reply);
          for (const e of events) this.pending.delete(e.id);
          if (!this.pending.size && (events.length || reply.full || reply.events.length || reply.server_rev !== before)) {
            this.publish();
          }
          if (events.length && ['offline', 'pending'].includes(this.status)) this.report('ready');
        }
      } catch (error) {
        if (error.status === 409 || [400, 413, 422].includes(error.status)) {
          await this.reconcile(error.status === 409 ? 'conflict' : 'invalid');
          if (++conflicts >= 3 && this.pending.size) throw error;
        } else {
          if ([401, 403].includes(error.status)) this.dispose();
          this.report('offline');
          throw error;
        }
      }
    } while (this.pending.size);
    if (this.status === 'offline') this.report('ready');
  }
  sync() {
    if (!this.ready || this.busy) return Promise.resolve();
    if (!this.running) this.running = this.exchange().finally(() => { this.running = null; });
    return this.running;
  }
  async generate(path, body, { signal } = {}) {
    if (!generateRoutes.has(path)) throw fail('UNKNOWN_GENERATION_ROUTE');
    const started = this.externalChanges;
    await this.sync();
    if (!this.ready || this.busy || this.pending.size || started !== this.externalChanges) throw fail('SYNC_PENDING');
    const revision = this.serverRev;
    const answer = await this.request(path, body, signal);
    if (this.serverRev !== revision) throw fail('REV_CONFLICT', 409);
    return answer;
  }
  async compile(options = {}) { await this.sync(); return this.request('compile', options); }
  async backup() { await this.sync(); return this.request('backup'); }
  async replaceOnServer(path, body, expectedRev) {
    if (this.busy) throw fail('WRITE_IN_PROGRESS', 409);
    await this.sync();
    if (!this.ready || this.busy || this.serverRev !== expectedRev) throw fail('REV_CONFLICT', 409);
    this.busy = true;
    try {
      this.receive(await this.request(path, { ...body, base_rev: expectedRev }));
      this.publish();
      this.report('ready');
    } catch (error) {
      if (error.status === 409) await this.reconcile('conflict');
      throw error;
    } finally { this.busy = false; }
  }
  resetRemote(expectedRev = this.serverRev) { return this.replaceOnServer('reset', {}, expectedRev); }
  restoreRemote(backup, mode, expectedRev = this.serverRev) {
    return this.replaceOnServer('restore', { backup, mode }, expectedRev);
  }
  dispose() {
    this.life.abort();
    this.ready = false;
    this.confirmed.clear();
    this.pending.clear();
    this.data = { events: [], settings: {}, rev: this.data.rev + 1 };
    this.onChange({ reset: true });
  }
}
