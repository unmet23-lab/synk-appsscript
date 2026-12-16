// 궤도 04 체험 서버 — 인터넷 없는 현장 LAN에서 도는 HTTP/HTTPS + WebSocket 한 벌
// 실행: node experiences/exp-orbit04/server.mjs [--port 4174] [--host 127.0.0.1] [--tls-key key.pem --tls-cert cert.pem]

import http from 'node:http';
import https from 'node:https';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync, mkdirSync, createReadStream } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OrbitRoom, ROLE_SETS } from './src/orbit-room.mjs';
import { attachWebSocket } from './src/ws-minimal.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const FONTS_DIR = path.resolve(HERE, '..', 'synk-park', 'assets', 'fonts');
// 체험 전후 온라인 입구: 같은 서버의 /park/ 아래로 가상 공원(synk-park) 정적 파일을 그대로 내보낸다
const PARK_DIR = path.resolve(HERE, '..', 'synk-park');
// 설문 응답과 현장 QR 방문 집계를 남기는 기본 자리(.gitignore로 저장소에 올라가지 않는다)
export const DEFAULT_DATA_FILE = path.join(HERE, '.data', 'runtime-store.sqlite');
// 우주 앰비언스 배경음(Suno 보유 곡) 한 곡만 고정 주소로 내보낸다. 요청 경로로 파일을 고르지 않는다.
export const BGM_FILE = path.resolve(HERE, '..', '..', 'docs', '홍보물', 'BGM', 'PULSE_NOCTIN_미드나잇신스_187s_e09de7ff.mp3');
export const BGM_PATH = '/shared-bgm/orbit-ambient.mp3';
// 20초 티저 영상은 저장소에 올리지 않고 현장 노트북의 로컬 파일 하나만 고정 주소로 내보낸다.
// 파일이 없으면 대기 줄 화면이 4컷 미리 보기로 대신 보여 준다.
export const DEFAULT_TEASER_FILE = process.env.ORBIT04_TEASER_FILE || 'D:\\SYNK_tools\\EXPERIENCE_궤도04_티저_20261215\\orbit04-teaser-20s.mp4';
export const TEASER_PATH = '/shared-media/orbit04-teaser.mp4';
// 진행자 화면의 오프라인 QR 입장 카드가 쓰는 QR 생성기(런처와 같은 원본 파일 하나를 고정 주소로 내보낸다)
export const QR_MODULE_FILE = path.resolve(HERE, '..', 'exp-launcher', 'src', 'qr-svg.mjs');
export const QR_MODULE_PATH = '/shared-qr/qr-svg.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon',
};

// ───── 출구 질문지(설계 6절 원문 그대로의 보기)
export const SURVEY_OPTIONS = Object.freeze({
  ageOver14: ['yes', 'no'],
  answeredBefore: ['no', 'yes'],
  immersion: ['매우 그렇다', '그렇다', '보통이다', '아니다', '전혀 아니다'],
  value: ['매우 그렇다', '그렇다', '보통이다', '아니다', '전혀 아니다'],
  recommend: ['꼭 권하겠다', '권하겠다', '보통이다', '안 권하겠다'],
});
const FORBIDDEN_KEYS = ['name', 'email', 'phone', 'comment'];
export const UNDER14_REASON = '만 14세 미만 참가자는 보호자(법정대리인) 동의 없이 설문에 참여할 수 없습니다. 응답은 저장되지 않았으며, 현장 스태프에게 보호자 동의 안내를 받아 주세요.';
export const MIN_VALID = 5;
export const MIN_SHARE = 0.3;
const QR_NOTE = '브라우저 기준 하루 방문 건수입니다. 사람 수나 순인원 전환율로 추정하지 않습니다.';

// 한국 현장 운영 기준(Asia/Seoul, UTC+9, 서머타임 없음) 날짜
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export function dayKey(ms) { return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10); }

const ANSWER_COLS = ['immersion', 'value', 'recommend'];
const storeError = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code });

// 다른 연결이 쓰기 잠금을 쥐고 있을 뿐인 오류. 파일 손상이 아니므로 저장을 잠그지 않고 다시 시도한다.
export function isBusyError(e) {
  return e?.errcode === 5 || e?.errcode === 6
    || /database is locked|database table is locked|SQLITE_BUSY|SQLITE_LOCKED/i.test(String(e?.message || ''));
}

// 초기화 중에만 쓰는 짧은 동기 대기(기동 전이라 이벤트 루프에 손님 요청이 없다)
const INIT_BUSY_TRIES = 50;
const INIT_BUSY_WAIT_MS = 10;
const syncWait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const SCHEMA_SQL = `
CREATE TABLE responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  duplicate INTEGER NOT NULL CHECK (duplicate IN (0, 1)),
  immersion TEXT NOT NULL,
  value TEXT NOT NULL,
  recommend TEXT NOT NULL
);
CREATE TABLE daily_visits (day TEXT PRIMARY KEY, count INTEGER NOT NULL CHECK (count > 0));
PRAGMA user_version = 1;`;
const REQUIRED_COLUMNS = {
  responses: ['id', 'day', 'duplicate', 'immersion', 'value', 'recommend'],
  daily_visits: ['day', 'count'],
};
const DAY_GLOB = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';

const userVersion = (db) => Number(db.prepare('PRAGMA user_version').get().user_version);
const userTables = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);

// version 1 파일의 표·칸이 맞는지, 허용 범위 밖의 행이 하나라도 있는지 본다. 걸러 내지 않고 손상으로 던진다.
function validateV1(db) {
  const tables = userTables(db);
  for (const [table, cols] of Object.entries(REQUIRED_COLUMNS)) {
    if (!tables.includes(table)) throw new Error(`${table} 표가 없습니다`);
    const have = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    const missing = cols.filter((c) => !have.includes(c));
    if (missing.length) throw new Error(`${table} 표에 ${missing.join(', ')} 칸이 없습니다`);
  }
  const optionClause = ANSWER_COLS.map((c) => `${c} IS NULL OR typeof(${c}) != 'text' OR ${c} NOT IN (${SURVEY_OPTIONS[c].map(() => '?').join(', ')})`).join(' OR ');
  const optionParams = ANSWER_COLS.flatMap((c) => SURVEY_OPTIONS[c]);
  const badResponse = db.prepare(`SELECT id FROM responses WHERE day IS NULL OR typeof(day) != 'text' OR length(day) != 10 OR day NOT GLOB '${DAY_GLOB}'
    OR duplicate IS NULL OR typeof(duplicate) != 'integer' OR duplicate NOT IN (0, 1) OR ${optionClause} LIMIT 1`).get(...optionParams);
  if (badResponse) throw new Error(`responses ${badResponse.id}번 행이 허용 범위 밖입니다`);
  const badVisit = db.prepare(`SELECT day FROM daily_visits WHERE day IS NULL OR typeof(day) != 'text' OR length(day) != 10 OR day NOT GLOB '${DAY_GLOB}'
    OR count IS NULL OR typeof(count) != 'integer' OR count <= 0 LIMIT 1`).get();
  if (badVisit) throw new Error(`daily_visits[${badVisit.day}] 행이 허용 범위 밖입니다`);
}

// 연 DB를 version 1로 맞춘다. 같은 파일을 여러 서버가 동시에 열어도 표는 한 번만 만든다(BEGIN IMMEDIATE 안에서 다시 확인).
// 미래 판(user_version 2 등)이나 모르는 표가 있는 파일은 내용을 바꾸기 전에(WAL 전환 전에) 손상으로 던진다.
function initDb(db, isFile) {
  // 판 번호·표 목록·version 1 검사를 한 읽기 트랜잭션(한 스냅샷)에서 본다. 따로 읽으면 그사이 다른 서버가
  // 표를 만들고 커밋한 몫이 섞여 정상 파일을 "판 번호 없이 모르는 표"로 오판한다.
  let ver;
  db.exec('BEGIN');
  try {
    ver = userVersion(db);
    if (ver === 0) {
      const tables = userTables(db);
      if (tables.length) throw new Error(`판 번호가 없는데 모르는 표(${tables.join(', ')})가 있습니다`);
    } else if (ver === 1) validateV1(db);
    else throw new Error(`지원하지 않는 저장 형식(user_version ${ver})입니다`);
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }

  // journal_mode는 트랜잭션 밖에서만 바꿀 수 있다. 다른 서버가 쥐고 있으면 SQLITE_BUSY로 던져 openAndInit가 다시 시도한다.
  if (isFile) {
    const mode = db.prepare('PRAGMA journal_mode = WAL').get();
    if (String(Object.values(mode)[0]).toLowerCase() !== 'wal') throw storeError('store_busy', 'WAL로 바꾸지 못했습니다');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  if (ver === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      ver = userVersion(db);
      if (ver === 0) {
        const tables = userTables(db);
        if (tables.length) throw new Error(`판 번호가 없는데 모르는 표(${tables.join(', ')})가 있습니다`);
        db.exec(SCHEMA_SQL);
      } else if (ver === 1) {
        // 그사이 다른 서버가 먼저 만들었으면 같은 쓰기 트랜잭션(같은 스냅샷) 안에서 그 판을 확인한다
        validateV1(db);
      } else {
        throw new Error(`지원하지 않는 저장 형식(user_version ${ver})입니다`);
      }
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch {}
      throw e;
    }
  }
}

/**
 * SQLite(WAL) 저장소. 같은 파일을 여러 서버(프로세스)가 함께 열어도 SQLite 잠금이 쓰기를 줄 세우고,
 * 조회는 매번 디스크(WAL)를 직접 읽어 다른 서버가 커밋한 몫까지 곧바로 보인다.
 * 쓰기는 커밋이 끝난 뒤에만 조회에 보인다(Commit-First). busy_timeout = 0이라 잠금을 기다리며 이벤트 루프를
 * 막지 않고, SQLITE_BUSY면 15ms씩 비동기로 양보하며 busyRetryMs까지 다시 시도한다.
 * file이 null이면 ':memory:'에 둔다(시험용).
 * 손상·미지원 파일은 옮기거나 지우지 않는다. 두 서버가 동시에 옮기다 정상 파일까지 치우는 경합을 막으려고
 * 곧바로 저장을 잠그고(writeBlocked) 원본을 1바이트도 건드리지 않는다. 사람이 확인·백업한 뒤 치운다.
 * hooks(시험 전용): beforeWrite(쓰기 직전 대기), afterSummaryTotals(집계 총계를 읽은 직후), busyRetryMs.
 */
export function createRuntimeStore(file, hooks = {}) {
  const isFile = typeof file === 'string';
  const busyRetryMs = Number.isFinite(hooks.busyRetryMs) ? hooks.busyRetryMs : 2000;
  let db = null;
  let writeBlocked = null;
  let closed = false;

  if (isFile) mkdirSync(path.dirname(file), { recursive: true });

  const open = () => {
    const d = new DatabaseSync(isFile ? file : ':memory:');
    try { d.exec('PRAGMA busy_timeout = 0'); } catch (e) { try { d.close(); } catch {} throw e; }
    return d;
  };
  // 연 뒤 초기화. BUSY는 짧게 다시 시도하고 끝내 BUSY면 store_busy로 던진다(손상으로 보지 않는다).
  const openAndInit = () => {
    for (let attempt = 1; ; attempt++) {
      let d = null;
      try {
        d = open();
        initDb(d, isFile);
        return d;
      } catch (e) {
        try { d?.close(); } catch {}
        if (!isBusyError(e) && e.code !== 'store_busy') throw e;
        if (attempt >= INIT_BUSY_TRIES) throw storeError('store_busy', `${file ?? ':memory:'}을(를) 다른 서버가 잠그고 있습니다: ${e.message}`);
        syncWait(INIT_BUSY_WAIT_MS);
      }
    }
  };

  try {
    db = openAndInit();
  } catch (e) {
    if (!isFile || isBusyError(e) || e.code === 'store_busy') throw e;
    // 손상·미지원 파일은 옮기지도 지우지도 않는다. 다른 서버가 같은 파일을 동시에 옮기다 정상 DB까지
    // 치우는 경합을 원천에서 막으려고, 원본(-wal·-shm 포함)을 그대로 두고 저장만 잠근다.
    writeBlocked = `저장 파일(${file})을 읽지 못해 원본을 그대로 두고 저장을 잠갔습니다: ${e.message}`;
    console.error(`궤도 04 ${writeBlocked}`);
    console.error('궤도 04 사람이 이 파일을 확인하고 다른 곳에 백업한 뒤 치우고 서버를 다시 켜 주세요. 그때까지 설문과 QR 방문은 저장하지 않습니다.');
  }

  const live = () => (!writeBlocked && !closed && db ? db : null);

  let queue = Promise.resolve();
  // 프로세스 안에서는 한 줄로 세우고, 프로세스 사이는 SQLite 쓰기 잠금(BEGIN IMMEDIATE)이 줄 세운다.
  function write(sql, params) {
    const run = queue.then(async () => {
      if (closed) throw storeError('store_closed', file ?? ':memory:');
      if (writeBlocked) throw storeError('store_write_blocked', writeBlocked);
      await hooks.beforeWrite?.();
      if (closed || !db) throw storeError('store_closed', file ?? ':memory:');
      const deadline = Date.now() + busyRetryMs;
      for (;;) {
        let began = false;
        try {
          db.exec('BEGIN IMMEDIATE');
          began = true;
          db.prepare(sql).run(...params);
          db.exec('COMMIT');
          return;
        } catch (e) {
          if (began) { try { db.exec('ROLLBACK'); } catch {} }
          if (!isBusyError(e)) throw e;
          if (Date.now() >= deadline) throw storeError('store_busy', `${busyRetryMs}ms 동안 쓰기 잠금을 얻지 못했습니다`);
        }
        await sleep(15);
        if (closed || !db) throw storeError('store_closed', file ?? ':memory:');
      }
    });
    queue = run.catch(() => {});
    return run;
  }

  return {
    file: isFile ? file : null,
    get writeBlocked() { return writeBlocked; },
    appendResponse(r) {
      return write('INSERT INTO responses (day, duplicate, immersion, value, recommend) VALUES (?, ?, ?, ?, ?)',
        [r.day, r.duplicate ? 1 : 0, r.immersion, r.value, r.recommend]);
    },
    incrementDailyVisit(day) {
      return write('INSERT INTO daily_visits (day, count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1', [day]);
    },
    getDailyVisits() {
      const d = live();
      const out = {};
      if (!d) return out;
      for (const row of d.prepare('SELECT day, count FROM daily_visits ORDER BY day ASC').all()) out[row.day] = Number(row.count);
      return out;
    },
    // 커밋된 응답 목록(시험·점검용). 집계는 getSurveySummary가 SQL로 한다.
    listResponses() {
      const d = live();
      if (!d) return [];
      return d.prepare('SELECT day, duplicate, immersion, value, recommend FROM responses ORDER BY id ASC').all()
        .map((row) => ({ day: row.day, duplicate: row.duplicate === 1, immersion: row.immersion, value: row.value, recommend: row.recommend }));
    },
    // 총계와 세 문항 GROUP BY를 한 읽기 트랜잭션(한 스냅샷)에서 읽는다. 따로 읽으면 그사이 다른 서버가
    // 커밋한 응답이 문항 칸에만 섞여 valid 5에 문항 합계 6 같은 어긋난 묶음이 나온다.
    getSurveySummary({ guests } = {}) {
      const d = live();
      if (!d) return buildSummary({ total: 0, valid: 0, guests, counts: () => emptyCounts() });
      d.exec('BEGIN');
      try {
        const agg = d.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN duplicate = 0 THEN 1 ELSE 0 END), 0) AS valid FROM responses').get();
        hooks.afterSummaryTotals?.();
        const summary = buildSummary({
          total: Number(agg.total), valid: Number(agg.valid), guests,
          counts: () => {
            const out = emptyCounts();
            for (const col of ANSWER_COLS) {
              for (const row of d.prepare(`SELECT ${col} AS val, COUNT(*) AS cnt FROM responses WHERE duplicate = 0 GROUP BY ${col}`).all()) {
                if (Object.hasOwn(out[col], row.val)) out[col][row.val] = Number(row.cnt);
              }
            }
            return out;
          },
        });
        d.exec('COMMIT');
        return summary;
      } catch (e) {
        try { d.exec('ROLLBACK'); } catch {}
        throw e;
      }
    },
    // 진행 중인 쓰기를 마친 뒤 닫는다
    async close() {
      for (let seen; seen !== queue;) { seen = queue; await seen; }
      if (closed) return;
      closed = true;
      try { db?.close(); } catch {}
      db = null;
    },
  };
}

const emptyCounts = () => Object.fromEntries(ANSWER_COLS.map((k) => [k, Object.fromEntries(SURVEY_OPTIONS[k].map((o) => [o, 0]))]));

function buildSummary({ total, valid, guests, counts }) {
  const g = Number(guests);
  const hasGuests = Number.isFinite(g) && g > 0;
  const meetsMinimum = hasGuests && valid >= MIN_VALID && valid >= MIN_SHARE * g;
  const out = {
    ok: true,
    total,
    valid,
    duplicatesExcluded: total - valid,
    guests: hasGuests ? g : null,
    rule: '최근 6주 안 중복 응답은 빼고, 유효 응답이 5명 이상이면서 손님의 30% 이상일 때만 묶음 결과를 엽니다.',
    meetsMinimum,
  };
  if (!hasGuests) out.reason = '손님 수(guests)를 넣어야 30% 기준을 판정할 수 있습니다.';
  else if (!meetsMinimum) out.reason = '응답 최소치에 못 미쳐 결과를 열지 않습니다.';
  if (meetsMinimum) out.counts = counts();
  return out;
}

// store를 넘기면 저장소에 커밋된 뒤에만 집계에 들어가고, 조회도 매번 저장소에서 읽는다.
// 빼면(단독 메모리 전용) 넘긴 responses 배열에 바로 넣는다.
export function createSurveyStore({ responses = [], store } = {}) {
  return {
    get responses() { return store ? store.listResponses() : responses; },
    // 돌려주는 값: { status, body }
    async submit(body, nowMs = Date.now()) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, body: { ok: false, error: 'bad_body' } };
      // 만 14세 미만은 어떤 값도 남기지 않고 바로 돌려보낸다
      if (body.ageOver14 === 'no') return { status: 403, body: { ok: false, blocked: true, stored: false, reason: UNDER14_REASON } };
      const keys = Object.keys(body);
      const bad = keys.filter((k) => FORBIDDEN_KEYS.includes(k.toLowerCase()));
      if (bad.length) return { status: 400, body: { ok: false, error: 'forbidden_identifier', fields: bad } };
      // in은 toString·constructor·__proto__ 같은 프로토타입 키를 통과시키므로 자기 키만 본다
      const unknown = keys.filter((k) => !Object.hasOwn(SURVEY_OPTIONS, k));
      if (unknown.length) return { status: 400, body: { ok: false, error: 'unknown_field', fields: unknown } };
      for (const [k, opts] of Object.entries(SURVEY_OPTIONS)) {
        if (!opts.includes(body[k])) return { status: 400, body: { ok: false, error: 'bad_value', field: k } };
      }
      // 이름·시각·주소 없이 날짜와 보기만 남긴다
      const r = {
        day: dayKey(nowMs),
        duplicate: body.answeredBefore === 'yes',
        immersion: body.immersion, value: body.value, recommend: body.recommend,
      };
      // 커밋된 뒤에만 집계에 들어간다. 저장 대기 중 조회에는 보이지 않고, 실패하면 되돌릴 것도 없다.
      if (!store) responses.push(r);
      else {
        try { await store.appendResponse(r); }
        catch (e) {
          console.error(`설문 응답을 저장하지 못했습니다: ${e.message}`);
          return { status: 503, body: { ok: false, stored: false, error: 'store_failed' } };
        }
      }
      return { status: 201, body: { ok: true, stored: true, countedAsValid: !r.duplicate } };
    },
    summary({ guests } = {}) {
      if (store) return store.getSurveySummary({ guests });
      const valid = responses.filter((r) => !r.duplicate);
      return buildSummary({
        total: responses.length, valid: valid.length, guests,
        counts: () => Object.fromEntries(ANSWER_COLS.map((k) => [k, Object.fromEntries(SURVEY_OPTIONS[k].map((o) => [o, valid.filter((r) => r[k] === o).length]))])),
      });
    },
  };
}

function newRoomId(rooms) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const b = randomBytes(4);
    const id = 'O4' + Array.from(b, (x) => A[x % A.length]).join('');
    if (!rooms.has(id)) return id;
  }
}

function safeEq(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

const httpError = (status, code, extra = {}) => Object.assign(new Error(code), { status, ...extra });

// 본문은 16KiB까지, 그리고 평범한 JSON 객체만 받는다
async function readJson(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; let done = false; const chunks = [];
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        // 소켓을 먼저 끊지 않는다. 413 응답을 다 보낸 뒤 닫는다(handler의 closeAfter)
        done = true; chunks.length = 0;
        reject(httpError(413, 'body_too_large', { closeAfter: true }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      if (!chunks.length) return resolve({});
      let value;
      try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return reject(httpError(400, 'invalid_json')); }
      if (!value || typeof value !== 'object' || Array.isArray(value)) return reject(httpError(400, 'invalid_body'));
      resolve(value);
    });
    req.on('error', (e) => { if (!done) { done = true; reject(e); } });
  });
}

function storeFailed(res, what, e) {
  console.error(`${what}를 읽지 못했습니다: ${e.message}`);
  return send(res, 503, { ok: false, error: 'store_failed' });
}

function send(res, status, body, headers = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(text);
}

// 고정된 배경음 파일 하나만 보낸다(요청 경로를 파일 이름으로 쓰지 않는다). 휴대폰 사파리가 소리를 틀 수 있게
// 한 구간 Range(206)를 받는다. 파일이 없으면 false를 돌려 404가 나간다.
function serveBgm(req, res, file, method) { return serveMedia(req, res, file, method, 'audio/mpeg'); }

// 고정된 미디어 파일 하나를 Range(206·416)까지 받아 보낸다. 배경음과 20초 티저가 같이 쓴다.
async function serveMedia(req, res, file, method, contentType) {
  if (!file) return false;
  let st;
  try { st = await stat(file); } catch { return false; }
  if (!st.isFile() || st.size <= 0) return false; // 0바이트 빈 파일은 없는 파일과 같다
  const size = st.size;
  const headers = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' };
  let start = 0, end = size - 1, status = 200;
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
  if (r && (r[1] || r[2])) {
    if (r[1]) { start = Number(r[1]); end = r[2] ? Math.min(Number(r[2]), size - 1) : size - 1; }
    else start = Math.max(0, size - Number(r[2]));
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'X-Content-Type-Options': 'nosniff' }); res.end(); return true;
    }
    status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(status, headers);
  if (method === 'HEAD') { res.end(); return true; }
  // 손님이 도중에 연결을 끊어도 파일이 열린 채 남지 않게 스트림을 함께 닫는다
  const stream = createReadStream(file, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy()).pipe(res);
  return true;
}

// 정해진 폴더 밖으로 나가는 경로를 막고 파일을 보낸다
async function serveFile(res, root, rel, method) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { return false; }
  if (decoded.includes('\0')) return false;
  // 위로 올라가는 조각이 하나라도 있으면 폴더 안으로 접어 넣지 않고 그대로 거절한다
  if (decoded.split(/[\\/]/).includes('..')) return false;
  const file = path.resolve(root, '.' + path.posix.normalize('/' + decoded));
  if (file !== root && !file.startsWith(root + path.sep)) return false;
  try {
    const st = await stat(file);
    if (!st.isFile()) return false;
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': file.endsWith('.woff2') ? 'public, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(method === 'HEAD' ? undefined : data);
    return true;
  } catch { return false; }
}

/**
 * @param {{ tls?: { key: string|Buffer, cert: string|Buffer }, now?: () => number, rng?: (n:number)=>number, tickMs?: number, dataFile?: string|null, storeHooks?: object }} options
 * dataFile: 설문 응답과 QR 방문 집계를 남길 SQLite 파일. 빼면 DEFAULT_DATA_FILE, null이면 메모리(':memory:')에만 둔다.
 * storeHooks: 시험 전용. { beforeWrite, afterSummaryTotals, busyRetryMs }로 느린 쓰기·집계 중 커밋·짧은 잠금 대기를 흉내 낸다.
 * bgmFile: 시험 전용. /shared-bgm/orbit-ambient.mp3로 내보낼 파일 하나(빼면 BGM_FILE).
 * teaserFile: /shared-media/orbit04-teaser.mp4로 내보낼 로컬 MP4 하나(빼면 DEFAULT_TEASER_FILE, null이면 티저 없음).
 */
export function createOrbitServer(options = {}) {
  const now = options.now || Date.now;
  const rooms = new Map(); // id → { room, hostKey }
  const store = createRuntimeStore(options.dataFile === undefined ? DEFAULT_DATA_FILE : options.dataFile, options.storeHooks);
  const survey = createSurveyStore({ store });
  const bgmFile = options.bgmFile || BGM_FILE;
  const teaserFile = options.teaserFile === undefined ? DEFAULT_TEASER_FILE : options.teaserFile;
  let ws;
  let closing = null;

  // tick이 어느 조회 경로(방 목록, 진행자·손님 화면, 주기 타이머)에서 상태를 바꾸든 곧바로 방송한다.
  // 조회 도중(방송 도중 포함)에 다시 방송하면 순서가 꼬이므로, 지금 하던 일이 끝난 직후 한 번에 보낸다.
  const pendingBroadcast = new Set();
  function onRoomChanged(id) {
    if (pendingBroadcast.has(id)) return;
    pendingBroadcast.add(id);
    queueMicrotask(() => { if (pendingBroadcast.delete(id)) broadcastRoom(id); });
  }

  const handler = async (req, res) => {
    const method = req.method;
    try {
      const url = new URL(req.url, 'http://local');
      const p = url.pathname;
      // ── 현장 전용 QR 경로: 브라우저당 하루 한 번만 센다(쿠키에는 날짜만, 개인 식별자 없음).
      // 실제로 찾아온 GET만 센다. HEAD(링크 미리보기·점검 도구)는 세지 않고 같은 곳으로 보낸다.
      // 출구 QR(/go/exp-orbit04/after/)도 같은 하루 집계를 쓰고 체험 후속 입구로 보낸다.
      const goAfter = p === '/go/exp-orbit04/after' || p === '/go/exp-orbit04/after/';
      if (p === '/go/exp-orbit04' || p === '/go/exp-orbit04/' || goAfter) {
        const today = dayKey(now());
        const seen = /(?:^|;\s*)o4day=([0-9-]+)/.exec(req.headers.cookie || '')?.[1];
        const headers = { Location: goAfter ? '/after.html?from=qr' : '/ar.html?from=qr', 'Cache-Control': 'no-store' };
        if (method === 'GET' && seen !== today) {
          // 커밋된 뒤에만 집계가 늘고 쿠키를 준다. 못 남긴 방문은 다음 방문 때 다시 센다.
          try {
            await store.incrementDailyVisit(today);
            headers['Set-Cookie'] = `o4day=${today}; Path=/go/exp-orbit04; Max-Age=86400; SameSite=Lax`;
          } catch (e) {
            console.error(`QR 방문 집계를 저장하지 못했습니다: ${e.message}`);
          }
        }
        res.writeHead(302, headers); res.end(); return;
      }
      // 조회는 매번 저장소를 직접 읽어 같은 파일을 쓰는 다른 서버가 커밋한 몫도 곧바로 보인다
      if (p === '/api/go/summary' && method === 'GET') {
        let visits;
        try { visits = store.getDailyVisits(); } catch (e) { return storeFailed(res, 'QR 방문 집계', e); }
        return send(res, 200, { ok: true, dailyVisits: visits, note: QR_NOTE });
      }

      // ── 방
      if (p === '/api/rooms' && method === 'POST') {
        const body = await readJson(req);
        const size = Number(body.teamSize);
        if (!ROLE_SETS[size]) return send(res, 400, { ok: false, error: 'teamSize는 2, 3, 4만 됩니다' });
        const id = newRoomId(rooms);
        const room = new OrbitRoom({ id, teamSize: size, nowMs: now(), rng: options.rng, onRoomChanged });
        const hostKey = randomBytes(9).toString('base64url');
        rooms.set(id, { room, hostKey });
        const links = {
          host: `/?room=${id}&role=host&key=${hostKey}`,
          roles: Object.fromEntries(room.roles.map((r) => [r, `/?room=${id}&role=${r}`])),
        };
        return send(res, 201, { ok: true, id, teamSize: size, roles: room.roles, hostKey, links });
      }
      if (p === '/api/rooms' && method === 'GET') {
        const t = now();
        return send(res, 200, { ok: true, rooms: [...rooms.values()].map(({ room }) => room.summary(t)) });
      }
      let m;
      if ((m = /^\/api\/rooms\/([A-Z0-9]{4,12})\/(host|player\/([a-z_]+)|action)$/.exec(p))) {
        const entry = rooms.get(m[1]);
        if (!entry) return send(res, 404, { ok: false, error: 'no_room' });
        const { room, hostKey } = entry;
        if (m[2] === 'host' && method === 'GET') {
          if (!safeEq(url.searchParams.get('key'), hostKey)) return send(res, 403, { ok: false, error: 'host_key' });
          return send(res, 200, { ok: true, view: withPresence(room.getHostView(now()), m[1]) });
        }
        if (m[3] && method === 'GET') {
          if (!room.hasRole(m[3])) return send(res, 404, { ok: false, error: 'no_role' });
          return send(res, 200, { ok: true, view: room.getPlayerView(m[3], now()) });
        }
        if (m[2] === 'action' && method === 'POST') {
          const body = await readJson(req);
          const r = runAction(m[1], body.actor, body.key, body);
          return send(res, r.status, r.body);
        }
        return send(res, 405, { ok: false, error: 'method' });
      }

      // ── 출구 질문지
      if (p === '/api/survey/exit' && method === 'POST') {
        const body = await readJson(req);
        const r = await survey.submit(body, now());
        return send(res, r.status, r.body);
      }
      if (p === '/api/survey/exit/summary' && method === 'GET') {
        let summary;
        try { summary = survey.summary({ guests: url.searchParams.get('guests') }); } catch (e) { return storeFailed(res, '설문 집계', e); }
        return send(res, 200, summary);
      }
      // ── 20초 티저: 현장 노트북에 영상 파일이 있는지만 알린다(경로 자체는 알리지 않는다)
      if (p === '/api/teaser/status' && method === 'GET') {
        let available = false;
        if (teaserFile) { try { const st = await stat(teaserFile); available = st.isFile() && st.size > 0; } catch { available = false; } }
        return send(res, 200, { ok: true, videoAvailable: available, mediaPath: available ? TEASER_PATH : null, durationSec: 20 });
      }
      if (p.startsWith('/api/')) return send(res, 404, { ok: false, error: 'not_found' });

      // ── 정적 파일
      if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { ok: false, error: 'method' });
      if (p.startsWith('/shared-qr/')) {
        if (p === QR_MODULE_PATH && await serveFile(res, path.dirname(QR_MODULE_FILE), path.basename(QR_MODULE_FILE), method)) return;
        res.writeHead(404); res.end(); return;
      }
      if (p.startsWith('/shared-fonts/')) {
        const name = p.slice('/shared-fonts/'.length);
        if (/^[A-Za-z0-9._-]+$/.test(name) && !name.startsWith('.') && await serveFile(res, FONTS_DIR, name, method)) return;
        res.writeHead(404); res.end(); return;
      }
      if (p.startsWith('/shared-bgm/')) {
        if (p === BGM_PATH && await serveBgm(req, res, bgmFile, method)) return;
        res.writeHead(404); res.end(); return;
      }
      if (p.startsWith('/shared-media/')) {
        if (p === TEASER_PATH && teaserFile && await serveMedia(req, res, teaserFile, method, 'video/mp4')) return;
        res.writeHead(404); res.end(); return;
      }
      // ── 온라인 가상 공원(synk-park)을 같은 서버 /park/ 아래에 붙인다. 경로 탈출은 serveFile이 막아 404다.
      if (p === '/park') { res.writeHead(302, { Location: '/park/', 'Cache-Control': 'no-store' }); res.end(); return; }
      if (p.startsWith('/park/')) {
        const parkRel = p === '/park/' ? 'index.html' : p.slice('/park/'.length);
        if (await serveFile(res, PARK_DIR, parkRel, method)) return;
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('없는 주소입니다'); return;
      }
      const rel = p === '/' ? 'index.html' : p.slice(1);
      if (await serveFile(res, PUBLIC_DIR, rel, method)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('없는 주소입니다');
    } catch (e) {
      if (res.headersSent) { res.destroy(); return; }
      if (e instanceof TypeError && e.code === 'ERR_INVALID_URL') return send(res, 400, { ok: false, error: 'bad_url' });
      if (e.closeAfter) {
        // 응답을 끝까지 보낸 뒤 연결을 닫는다. 남은 본문은 읽지 않는다.
        res.once('finish', () => setTimeout(() => req.destroy(), 20).unref?.());
        return send(res, e.status, { ok: false, error: e.message }, { Connection: 'close' });
      }
      send(res, e.status || 500, { ok: false, error: e.status ? e.message : 'server_error' });
    }
  };

  const server = options.tls ? https.createServer({ key: options.tls.key, cert: options.tls.cert }, handler) : http.createServer(handler);

  function presenceOf(roomId) {
    const out = {};
    for (const c of ws.clients) if (c.roomId === roomId && c.role !== 'host') out[c.role] = (out[c.role] || 0) + 1;
    return out;
  }
  function withPresence(view, roomId) { view.presence = presenceOf(roomId); return view; }

  function viewFor(conn, room) {
    const t = now();
    return conn.role === 'host' ? withPresence(room.getHostView(t), room.id) : room.getPlayerView(conn.role, t);
  }

  // 같은 방의 기기마다 그 기기 몫의 화면만 보낸다(정보 격리)
  function broadcastRoom(roomId, extra) {
    pendingBroadcast.delete(roomId);
    const entry = rooms.get(roomId);
    if (!entry) return 0;
    let n = 0;
    for (const c of ws.clients) {
      if (c.roomId !== roomId) continue;
      if (extra) c.sendJson(extra);
      c.sendJson({ type: 'state', view: viewFor(c, entry.room) });
      n++;
    }
    return n;
  }

  function runAction(roomId, actor, key, action) {
    const entry = rooms.get(roomId);
    if (!entry) return { status: 404, body: { ok: false, error: 'no_room' } };
    if (actor === 'host') {
      if (!safeEq(key, entry.hostKey)) return { status: 403, body: { ok: false, error: 'host_key' } };
    } else if (!entry.room.hasRole(actor)) return { status: 400, body: { ok: false, error: 'unknown_role' } };
    const t = now();
    const result = entry.room.apply(actor, action, t);
    let extra = null;
    if (result.ok && action.type === 'emergency_stop') extra = { type: 'emergency_stop', veilActive: true, serverNowMs: t };
    else if (result.ok && action.type === 'resume_room') extra = { type: 'resume_room', veilActive: false, serverNowMs: t };
    broadcastRoom(roomId, extra);
    return { status: result.ok ? 200 : (result.error === 'unknown_action' ? 400 : 409), body: result };
  }

  ws = attachWebSocket(server, {
    path: '/ws',
    verify(req, url) {
      const entry = rooms.get(url.searchParams.get('room') || '');
      const role = url.searchParams.get('role') || '';
      if (!entry) return 404;
      if (role === 'host') return safeEq(url.searchParams.get('key'), entry.hostKey) ? 0 : 403;
      return entry.room.hasRole(role) ? 0 : 400;
    },
    onConnection(conn, req, url) {
      const roomId = url.searchParams.get('room');
      conn.roomId = roomId;
      conn.role = url.searchParams.get('role');
      conn.hostKey = url.searchParams.get('key');
      conn.on('message', (text) => {
        let msg; try { msg = JSON.parse(text); } catch { return; }
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') { conn.sendJson({ type: 'pong', t: msg.t, serverNowMs: now() }); return; }
        if (msg.type === 'action' && msg.action && typeof msg.action === 'object') {
          const r = runAction(roomId, conn.role, conn.hostKey, msg.action);
          conn.sendJson({ type: 'result', id: msg.id, action: msg.action.type, ...r.body });
        }
      });
      conn.on('close', () => broadcastRoom(roomId));
      broadcastRoom(roomId);
    },
  });

  // 90초·25분 마감은 아무도 누르지 않아도 서버가 판정해 알린다
  const ticker = setInterval(() => {
    const t = now();
    for (const { room } of rooms.values()) room.tick(t); // 바뀌면 onRoomChanged가 방송한다
  }, options.tickMs || 250);
  ticker.unref?.();

  return {
    server,
    rooms,
    survey,
    get dailyVisits() { return store.getDailyVisits(); },
    dataFile: store.file,
    store,
    get ws() { return ws; },
    broadcastRoom,
    listen(port = 4174, host = '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          const a = server.address();
          const proto = options.tls ? 'https' : 'http';
          resolve({ port: a.port, host, url: `${proto}://${host.includes(':') ? `[${host}]` : host}:${a.port}`, wsUrl: `${options.tls ? 'wss' : 'ws'}://${host.includes(':') ? `[${host}]` : host}:${a.port}/ws` });
        });
      });
    },
    close() {
      if (closing) return closing;
      clearInterval(ticker);
      ws.closeAll();
      for (const c of ws.clients) c.terminate();
      closing = new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); })
        .then(() => store.close());
      return closing;
    },
  };
}

function parseArgs(argv) {
  const o = { port: 4174, host: '127.0.0.1' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--port') { o.port = Number(v); i++; }
    else if (a === '--host') { o.host = v; i++; }
    else if (a === '--tls-key') { o.key = v; i++; }
    else if (a === '--tls-cert') { o.cert = v; i++; }
  }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const o = parseArgs(process.argv.slice(2));
  if (Boolean(o.key) !== Boolean(o.cert)) { console.error('--tls-key와 --tls-cert는 함께 넣어 주세요.'); process.exit(2); }
  const tls = o.key ? { key: readFileSync(o.key), cert: readFileSync(o.cert) } : undefined;
  const app = createOrbitServer({ tls });
  const { url } = await app.listen(o.port, o.host).catch(async (e) => { await app.close(); throw e; });
  console.log(`궤도 04 체험 서버: ${url}/`);
  console.log(`대기 줄 AR: ${url}/ar.html  ·  현장 QR 경로: ${url}/go/exp-orbit04/`);
  console.log(`출구 QR 경로: ${url}/go/exp-orbit04/after/  ·  온라인 가상 공원: ${url}/park/`);
  if (!tls) console.log('휴대폰 카메라와 VR 헤드셋은 HTTPS가 필요합니다. --tls-key/--tls-cert로 다시 켜 주세요.');
  const stop = () => app.close().then(() => process.exit(0));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
