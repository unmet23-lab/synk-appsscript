// 서버 운영 자동화의 작업들(tools/서버자동화/bin/실행.mjs가 부른다). 작업마다 { status, code, detail, error }를 돌려준다.
// 실제 도구는 얇은 리포 사본(/srv/synk-ops/repo)의 tools/에서 돌린다. 자격은 systemd LoadCredential 자리($CREDENTIALS_DIRECTORY)에서만 읽는다.
// 시험은 맥락(c)의 run · sync · send · importExpiry를 가짜로 바꿔 끼운다.
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import {
  경로, 목록읽기, 꺼짐, 가리기, 가린끝, JSON읽기, 원자JSON, 원자쓰기, 원자복사, 줄읽기, 잠그기, 상태기록, 상태들, 자식환경, 돌리기,
  리포맞추기, 리포되돌리기, 공모보고서합치기, 서울날,
} from './공통.mjs';
import { 스냅샷글검사 } from './스냅샷.mjs';
import { shareSegmentsAt, 링크없는폴더 } from '../../lib/원장스풀공유.mjs';

const 게시장부 = createRequire(import.meta.url)('./게시장부.cjs');
const 게시줄 = file => 게시장부.rows(게시장부.text(file));
const { 시간순병합 } = createRequire(import.meta.url)('./장부병합.cjs');

const 시간 = 3600_000;
export const 기본AGY = '/opt/synk-argon-77yuhbs/bin/agy';
/* 서버에 로그인해 둘 수 있는 agy 계정 홈(/var/lib/synk-argon-<이름>, 12-11). 한 계정의 한도가 바닥나도 다음 홈으로 넘어간다. */
export const 기본AGY홈목록 = Object.freeze(['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet']);
/**
 * 자식에게 줄 SYNK_AGY_HOMES 값. SYNK_OPS_AGY_HOMES를 주면 그대로 쓰고, 없으면 기본 홈 가운데 실제로 있는 것이 둘 이상일 때만 만든다.
 * 하나 이하면 ''를 돌려 지금처럼 SYNK_AGY_SINGLE_ACCOUNT=1(지금 HOME의 로그인 하나)로 돈다. 로그인 여부는 tools/lib/agy계정.js가 본다.
 */
export function 서버AGY홈(env = process.env, exists = fs.existsSync) {
  const 준것 = String(env?.SYNK_OPS_AGY_HOMES || '').trim();
  if (준것) return 준것;
  const 있는 = 기본AGY홈목록.filter((n) => { try { return exists(`/var/lib/synk-argon-${n}`); } catch { return false; } });
  return 있는.length >= 2 ? 있는.map((n) => `${n}=/var/lib/synk-argon-${n}`).join(',') : '';
}
/* agy를 부르는 자식 환경 — 서버 홈이 있으면 SYNK_AGY_HOMES를 더한다(SYNK_AGY_SINGLE_ACCOUNT=1은 홈이 하나도 안 될 때의 폴백으로 둔다) */
function agy환경(c) {
  const homes = 서버AGY홈(c.env, c.agy홈있나);
  return { SYNK_AGY_BIN: c.agyBin, SYNK_AGY_SINGLE_ACCOUNT: '1', ...(homes && { SYNK_AGY_HOMES: homes }), SYNK_AGY_SETTINGS: c.agySettings, HOME: c.env.HOME || os.homedir() };
}
export const 미디어설정기본 = Object.freeze({
  projectNumber: '931078180935',
  // 서버 자동화가 준비한 Node만 쓴다(수집 서버 /opt/synk-collect와 의존을 끊는다, GPT GA11).
  tokenCommand: ['/opt/synk-ops/bin/node', '/opt/synk-ops/app/tools/서버자동화/bin/gcs토큰.mjs'],
  지우기: false,
});
const 오픈소스간격일 = 3;

class 작업오류 extends Error {
  constructor(code, message = code) { super(message); this.code = code; }
}

// ---------- 맥락 ----------

/** 실행 맥락. deps로 무엇이든 바꿔 끼울 수 있다(시험). */
export function 맥락(deps = {}) {
  const env = deps.env || process.env;
  const p = deps.p || 경로(env);
  const c = {
    p, env,
    force: !!deps.force,
    now: deps.now || (() => Date.now()),
    node: deps.node || process.execPath,
    log: deps.log || ((s) => process.stdout.write(`${가리기(s)}\n`)),
    run: deps.run || 돌리기,
    sync: deps.sync || ((opts = {}) => 리포맞추기(p, opts)),
    revert: deps.revert || (() => 리포되돌리기(p)),
    importExpiry: deps.importExpiry || ((repo) => import(pathToFileURL(path.join(repo, 'tools', 'path유학자료만료.mjs')).href)),
    childEnv: (더할 = {}) => 자식환경({ LANG: 'C.UTF-8', ...더할 }, env),
    agyBin: env.SYNK_OPS_AGY_BIN || 기본AGY,
    agySettings: env.SYNK_OPS_AGY_SETTINGS || path.join(env.HOME || os.homedir(), '.gemini', 'antigravity-cli', 'settings.json'),
    // agy 계정 홈이 있는가(서버AGY홈) — 시험은 호스트 /var/lib와 상관없이 바꿔 끼운다
    agy홈있나: deps.agy홈있나 || fs.existsSync,
  };
  c.send = deps.send || ((text) => 텔레그램보내기(c, text));
  return c;
}

const 도구 = (c, rel) => path.join(c.p.repo, ...rel.split('/'));

function 자격(c, name) {
  if (!c.p.cred) throw new 작업오류('CREDENTIALS_DIRECTORY_MISSING', '자격 자리가 없다(systemd LoadCredential)');
  const file = path.join(c.p.cred, name);
  if (!fs.existsSync(file)) throw new 작업오류('CREDENTIAL_MISSING', `자격 파일이 없다: ${name}`);
  return file;
}

// 자식 출력은 늘 「전체를 가린 뒤」 끝을 자른다(가린끝). 먼저 자르면 `password=`만 잘리고 값이 남는다(GPT GA9).
const 끝줄 = 가린끝;

/** 자식 결과 → 상태. 출력을 가린 뒤 끝을 남긴다. */
export function 결과로(r, extra = {}) {
  const ok = r.code === 0;
  return {
    status: ok ? 'ok' : 'failed',
    code: r.timedOut ? 'TIMEOUT' : ok ? null : `EXIT_${r.code}`,
    error: ok ? null : (끝줄(r.err, 300) || 끝줄(r.out, 300)),
    detail: { tail: 끝줄(r.out, 400), ...extra },
  };
}

async function 노드(c, rel, args, { env = {}, timeoutMs = 30 * 60_000 } = {}) {
  const r = await c.run(c.node, [도구(c, rel), ...args], { env: c.childEnv(env), cwd: c.p.repo, timeoutMs });
  c.log(자식기록글(rel, args, r));
  return r;
}

/** 자식 한 번의 기록 글(가린 뒤 자른다). */
export function 자식기록글(rel, args, r) {
  return `[${rel} ${args.slice(0, 2).join(' ')}] 끝 코드 ${r.code}${r.timedOut ? ' (시간 넘김)' : ''}\n${끝줄(r.out, 1500)}${r.err ? `\n${끝줄(r.err, 800)}` : ''}`;
}

/** 텔레그램 무음 한 통(tools/lib/텔레그램보내기.js, 설정은 LoadCredential의 telegram.env). → { ok, error } */
export async function 텔레그램보내기(c, text) {
  const envFile = 자격(c, 'telegram.env');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ops-tg-'));
  const file = path.join(dir, '글.txt');
  try {
    // 어느 경로로 온 글이든(PATH 대조의 까닭 속 URL `token=` 등) 비밀값을 가린 뒤에만 보낸다(GPT GA11).
    fs.writeFileSync(file, 가리기(text), { mode: 0o600 });
    const r = await c.run(c.node, [도구(c, 'tools/lib/텔레그램보내기.js'), '--파일', file, '--무음'], { env: c.childEnv({ SYNK_TELEGRAM_ENV: envFile }), cwd: c.p.repo, timeoutMs: 90_000 });
    let j = null;
    try { j = JSON.parse(String(r.out).trim().split(/\r?\n/).pop()); } catch { /* 아래 */ }
    return r.code === 0 && j?.ok === true ? { ok: true } : { ok: false, error: 가리기(j?.error || 끝줄(r.err, 200) || `EXIT_${r.code}`, 200) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// ---------- 작업들 ----------

// 이 VM은 외부 IPv6 경로가 없어 짧은 주소 전환 시한에 t.me의 IPv4 연결까지 취소됐다.
// 공개 통계를 읽는 두 자식만 IPv4 우선으로 고정한다. 게시 통계와 구독자 수는 원문이 다르다.
const 공개통계옵션 = '--dns-result-order=ipv4first --no-network-family-autoselection';

async function accountMetrics(c) {
  const sync = c.sync();
  const cred = 자격(c, 'workspace.json');
  const r = await 노드(c, 'tools/계정통계루틴.cjs', ['--실행'], { env: { NODE_OPTIONS: 공개통계옵션, HOME: c.p.homeMetrics, SYNK_WORKSPACE_CREDENTIAL_FILE: cred }, timeoutMs: 25 * 60_000 });
  return 결과로(r, { repo: sync.head || null, syncWarning: sync.warning || null });
}

function 랜딩내보내기(c) {
  const src = path.join(c.p.data, 'reaction-report', '_clarity');
  const dest = path.join(c.p.exports, 'reaction-report');
  let n = 0;
  let names = [];
  try { names = fs.readdirSync(src).filter((f) => /^[A-Za-z0-9_-]{1,80}\.jsonl$/.test(f)); } catch { return 0; }
  for (const f of names) if (원자복사(path.join(src, f), path.join(dest, f), 0o640)) n += 1;
  return n;
}

// ---------- AI 재기(site-visits-ai)의 장부 · 원문 ----------

const AI칸 = (c) => path.join(c.p.data, 'site-visits-ai');
const AI원문뿌리 = (c) => path.join(AI칸(c), 'vault', 'PULSE_마케팅_내부검증', 'AI검색_기준선', '정기');

/** 장부 한 줄이 AI 재기 회차 꼴인가. */
function AI회차인가(line) {
  try { const v = JSON.parse(line); return !!v && 날짜꼴.test(v.날 || '') && Array.isArray(v.서비스); } catch { return false; }
}

/** 다른 사용자가 쓴 파일을 링크를 따라가지 않고 읽는다(8MB까지). 없으면 null. */
function 남의파일(file) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ops-read-'));
  try {
    const 사본 = path.join(tmp, 'f');
    if (!원자복사(file, 사본, 0o600)) return null;
    if (fs.statSync(사본).size > 8 * 1024 * 1024) throw new 작업오류('SOURCE_TOO_LARGE', 'AI 재기 파일이 너무 크다');
    return fs.readFileSync(사본, 'utf8');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/** site-visits-ai가 잰 회차를 방문 장부(data/site-visits/AI재기.jsonl)에 겹치지 않게 합친다 → 더한 수. */
export function AI장부합치기(c) {
  const 글 = 남의파일(path.join(AI칸(c), 'AI재기.jsonl'));
  if (글 === null) return 0;
  return 줄더하기(path.join(c.p.data, 'site-visits', 'AI재기.jsonl'), 글.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && AI회차인가(l)));
}

/** AI 답 원문을 exports/site-visits-ai/<날짜>/<서비스>__<질문>.txt로 내보낸다(PC 받기는 두 겹까지만 읽는다) → 새로 쓴 수.
 * 서버가 90일 지난 내보내기를 치우므로(서버준비.sh tmpfiles), 90일이 된 날짜부터는 다시 만들지 않는다(GA4). */
export function AI원문내보내기(c) {
  const 뿌리 = AI원문뿌리(c);
  const 목록 = (d) => { try { return fs.lstatSync(d).isDirectory() ? fs.readdirSync(d).sort() : []; } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  let 참뿌리 = null;
  try { 참뿌리 = fs.realpathSync(AI칸(c)) + path.sep; } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
  const 한계 = 서울날(c.now() - 90 * 24 * 시간);
  let n = 0;
  for (const 날 of 목록(뿌리).filter((x) => 날짜꼴.test(x) && x > 한계).slice(-8)) {
    for (const 서비스 of ['Claude', 'Gemini']) {
      const 방 = path.join(뿌리, 날, 서비스);
      for (const f of 목록(방)) {
        const 원본 = path.join(방, f);
        const 대상 = path.join(c.p.exports, 'site-visits-ai', 날, `${서비스}__${f}`);
        if (!/^[A-Za-z0-9_-]{1,40}\.txt$/.test(f) || fs.existsSync(대상)) continue;
        // 중간 폴더가 이 칸 밖을 가리키는 링크면 내보내지 않는다.
        if (!fs.realpathSync(방).startsWith(참뿌리)) continue;
        if (원자복사(원본, 대상, 0o640)) n += 1;
      }
    }
  }
  return n;
}

async function analytics(c) {
  const sync = c.sync();
  // AI 재기 몫이 탈이 나도 방문 기록은 그대로 모으고, 끝에 실패로 알린다.
  let AI새회차 = 0, AI오류 = null;
  try { AI새회차 = AI장부합치기(c); } catch (e) { AI오류 = e?.code || 'AI_LEDGER'; }
  const r1 = await 노드(c, 'tools/반응리포트/리포트.js', ['랜딩받기', '--전부'], {
    env: { SYNK_CLARITY_TOKEN_DIR: c.p.cred || '', SYNK_REACTION_REPORT_ROOT: path.join(c.p.data, 'reaction-report') }, timeoutMs: 10 * 60_000,
  });
  const 랜딩 = 랜딩내보내기(c);
  const key = c.p.cred ? path.join(c.p.cred, 'google-site-visits.json') : '';
  const r2 = await 노드(c, 'tools/사이트방문/모으기.js', ['돌리기', '--건너뛰기', 'AI'], {
    env: {
      SYNK_SITE_VISITS_GOOGLE_KEY: key,
      SYNK_SITE_VISITS_LEDGER: path.join(c.p.data, 'site-visits'),
      SYNK_SITE_VISITS_SUMMARY: path.join(c.p.exports, 'site-visits', 'summary.json'),
    }, timeoutMs: 15 * 60_000,
  });
  let AI원문 = 0;
  try { AI원문 = AI원문내보내기(c); } catch (e) { AI오류 = AI오류 || e?.code || 'AI_EXPORT'; }
  const a = 결과로(r1), b = 결과로(r2);
  const failed = a.status === 'failed' || b.status === 'failed' || !!AI오류;
  return {
    status: failed ? 'failed' : 'ok',
    code: failed ? `LANDING_${a.code || 'OK'}/VISITS_${b.code || 'OK'}${AI오류 ? `/AI_${AI오류}` : ''}` : null,
    error: [a.error, b.error].filter(Boolean).join(' | ') || null,
    detail: { landing: a.code || 'ok', visits: b.code || 'ok', landingFiles: 랜딩, aiRounds: AI새회차, aiRawFiles: AI원문, repo: sync.head || null, syncWarning: sync.warning || null },
  };
}

/** inbox 스냅샷을 검사한다 → { ok, code, buf } (24시간 넘은 것은 낡음). */
export function 스냅샷확인(file, now) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return { ok: false, code: 'SNAPSHOT_MISSING' }; }
  const r = 스냅샷글검사(buf);
  if (!r.ok) return r;
  const age = now - Date.parse(r.value.checkedAt);
  if (age > 24 * 시간) return { ok: false, code: 'SNAPSHOT_STALE' };
  if (age < -10 * 60_000) return { ok: false, code: 'SNAPSHOT_FUTURE' };
  return { ok: true, code: null, buf };
}

/** 줄 목록을 겹치지 않게 덧붙인다. 기존 파일 읽기가 ENOENT 밖의 오류면 던진다(빈 장부로 덮지 않음, GPT GB8). → 새로 더한 수 */
function 줄더하기(file, lines) {
  if (!lines.length) return 0;
  const old = 줄읽기(file);
  const seen = new Set(old);
  const add = lines.filter((l) => !seen.has(l) && seen.add(l));
  if (!add.length) return 0;
  원자쓰기(file, [...old, ...add].join('\n') + '\n', 0o640);
  return add.length;
}

export const 델타조각상한 = 4 * 1024 * 1024;

/**
 * exports/post-perf/delta.jsonl = 지금 extra.jsonl 전체(아직 origin/master에 들지 않은 서버 판정 줄 모두)를 원자적으로 쓴다(GPT GA1 · GB6).
 * 이번 회차 새 줄만 내보내면 PC가 여러 회차 꺼져 있거나 앞 회차의 delta 쓰기가 실패했을 때 그 줄을 영영 받지 못한다.
 * 매 회차 미반영 줄 전부를 다시 내므로 누락이 생기지 않고, PC 받기는 같은 줄을 한 번만 합친다. extra가 비면 delta도 빈 파일이 된다.
 * → 내보낸 줄 수
 */
export function 델타내보내기(extraFile, deltaFile, 상한 = 델타조각상한) {
  const lines = [...new Set(줄읽기(extraFile))];
  // PC 받기는 8MB 넘는 파일을 건너뛴다(GPT GA1). 4MB 이하면 delta.jsonl 하나, 넘으면 delta-001.jsonl …로 조각마다 4MB 이하로 나눈다.
  const 조각 = [];
  let cur = [], size = 0;
  for (const l of lines) {
    const n = Buffer.byteLength(l) + 1;
    if (cur.length && size + n > 상한) { 조각.push(cur); cur = []; size = 0; }
    cur.push(l); size += n;
  }
  if (cur.length) 조각.push(cur);
  const dir = path.dirname(deltaFile);
  const 글 = (ls) => (ls.length ? ls.join('\n') + '\n' : '');
  const 쓸 = 조각.length <= 1
    ? [[path.basename(deltaFile), 글(조각[0] || [])]]
    : 조각.map((ls, i) => [`delta-${String(i + 1).padStart(3, '0')}.jsonl`, 글(ls)]);
  for (const [name, body] of 쓸) 원자쓰기(path.join(dir, name), body, 0o640);
  // 이번에 쓰지 않은 delta · delta-NNN 조각은 치운다(남으면 PC가 이미 걷힌 줄을 다시 합친다).
  const 남길 = new Set(쓸.map(([name]) => name));
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* 없음 */ }
  for (const f of names) if (/^delta(?:-\d{3})?\.jsonl$/.test(f) && !남길.has(f)) fs.rmSync(path.join(dir, f), { force: true });
  return lines.length;
}

/**
 * 장부 합치기: 리포 장부에 서버만 가진 줄(extra.jsonl)을 시각 순서에 맞게 끼워 넣는다(GPT GA5 — 과거 판정이 뒤에 붙어 최신 판정을 덮지 않게).
 * extra에서 원격에 이미 들어간 줄을 걷는 일은 리포를 origin/master에 막 맞춘 경우(synced: true)에만 한다(GPT GA4).
 * 맞추기가 실패했으면 작업 사본에 남은 줄(지난 회차가 합친 줄)을 원격 줄로 오판할 수 있으므로 extra.jsonl을 그대로 둔다.
 * → { before: Set(합친 뒤 모든 줄), extra: 남은 서버 줄 수, pruned: 걷은 줄 수 }
 */
export function 장부합치기(ledgerFile, extraFile, { synced = false } = {}) {
  const origin = 게시줄(ledgerFile);
  const originSet = new Set(origin);
  const 모든extra = 게시장부.dataOnly([...new Set(줄읽기(extraFile))]);
  const extra = 모든extra.filter((l) => !originSet.has(l));
  let pruned = 0;
  if (synced && extra.length !== 모든extra.length) {
    pruned = 모든extra.length - extra.length;
    원자쓰기(extraFile, extra.length ? extra.join('\n') + '\n' : '', 0o640);
  }
  if (extra.length) {
    const merged = 시간순병합(origin, extra).줄;
    fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
    원자쓰기(ledgerFile, merged.join('\n') + '\n', 0o640);
  }
  return { before: new Set([...origin, ...extra]), extra: extra.length, pruned };
}

/** 계정 건강 요약이 읽는 두 장부와 그 장부로 가는 내보내기 칸. */
export const 미반영델타칸 = Object.freeze([['post-perf', '게시성과.jsonl'], ['channel-followers', '채널성과.jsonl']]);

/**
 * 아직 origin에 들지 않은 두 작업의 delta(exports/post-perf/delta*.jsonl · exports/channel-followers/delta*.jsonl)를 리포 장부에 모두 끼운다(GA3).
 * post-perf와 channel-followers는 같은 sns-health/summary.json을 다시 쓰므로, 한 작업이 자기 장부만 합친 채 요약을 쓰면
 * PC가 꺼져 origin 반영이 밀린 동안 다른 작업의 최신 측정 시각을 되돌린다. 리포 작업 사본은 작업 끝에 되돌리므로 원격 장부는 바뀌지 않는다.
 * → { '<칸>': 더한 줄 수 }
 */
export function 미반영델타합치기(c) {
  const out = {};
  for (const [칸, 장부이름] of 미반영델타칸) {
    const dir = path.join(c.p.exports, 칸);
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^delta(?:-\d{3})?\.jsonl$/.test(n)).sort(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const 델타 = [...new Set(names.flatMap((n) => 줄읽기(path.join(dir, n))))];
    const ledger = path.join(c.p.repo, 'docs', '_ops', 장부이름);
    if (칸 === 'post-perf') 게시장부.dataOnly(델타);
    const origin = 칸 === 'post-perf' ? 게시줄(ledger) : 줄읽기(ledger);
    const 있던 = new Set(origin);
    const 더할 = 델타.filter((l) => !있던.has(l));
    out[칸] = 더할.length;
    if (!더할.length) continue;
    fs.mkdirSync(path.dirname(ledger), { recursive: true });
    원자쓰기(ledger, 시간순병합(origin, 더할).줄.join('\n') + '\n', 0o640);
  }
  return out;
}

function 공유스풀(c) {
  const box = c.env.SYNK_TIER4_SPOOL_DIR;
  if (!box) return;
  try {
    const dir = path.resolve(c.p.repo, box);
    if (dir !== path.parse(dir).root && 링크없는폴더(path.dirname(dir), dir) === 'ok') return dir;
  } catch { /* 링크나 접근 불가도 홈 스풀로 보낸다. */ }
  c.log('경고: SYNK_TIER4_SPOOL_DIR을 사용할 수 없어 기본 홈 스풀에 기록합니다.');
}

async function 포집노드(c, rel, args, { env, timeoutMs }) {
  const box = 공유스풀(c);
  try {
    return await 노드(c, rel, args, { env: { ...env, SYNK_TIER4_SPOOL_DIR: box }, timeoutMs });
  } finally {
    if (box) {
      try { shareSegmentsAt(box); }
      catch (e) { c.log(`원장 스풀 공유 실패 (${e.code || 'SHARE_FAILED'})`); }
    }
  }
}

async function postPerf(c) {
  const snapFile = path.join(c.p.inbox, 'post-perf-snapshot.json');
  const snap = 스냅샷확인(snapFile, c.now());
  if (!snap.ok) return { status: 'skipped', code: snap.code, detail: { why: '주 노드 스냅샷을 쓸 수 없어 이번 회차는 건너뜀' } };
  // 리포 잠금을 이 작업 동안 쥔다 — 다른 작업의 리포 맞추기가 합친 장부를 되돌리지 않게.
  let 풀기 = null;
  for (let i = 0; i < 60 && !풀기; i += 1) {
    풀기 = 잠그기(path.join(c.p.state, 'repo.lock'), { maxAgeMs: 2 * 시간 });
    if (!풀기) await new Promise((r) => setTimeout(r, c.env.SYNK_OPS_TEST_FAST ? 1 : 5000));
  }
  if (!풀기) return { status: 'skipped', code: 'REPO_BUSY' };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ops-post-perf-'));
  try {
    const sync = c.sync({ 잠금쥠: true });
    // fetch · reset이 모두 된 깨끗한 원격 장부일 때만 extra를 걷는다(GPT GA4).
    const synced = !!(sync && sync.ok && !sync.warning);
    const cache = path.join(work, 'snapshot.json');
    fs.writeFileSync(cache, snap.buf, { mode: 0o600 });
    const ledger = path.join(c.p.repo, 'docs', '_ops', '게시성과.jsonl');
    const extraFile = path.join(c.p.data, 'post-perf', 'extra.jsonl');
    const merged = 장부합치기(ledger, extraFile, { synced });
    const r = await 포집노드(c, 'tools/게시성과.js', ['--캐시', cache, '--실행', '--안올림', '--저장소', c.p.repo], {
      env: { SYNK_POST_PERF_NO_PUSH: '1', SYNK_POST_PERF_SCRATCH: '1' },
      timeoutMs: 15 * 60_000 });
    const 새줄 = 게시줄(ledger).filter((l) => !merged.before.has(l));
    const 더함 = 줄더하기(extraFile, 새줄);
    const 내보낸줄 = 델타내보내기(extraFile, path.join(c.p.exports, 'post-perf', 'delta.jsonl'));
    // 07시 제작 등이 읽는 요약도 내보낸다 — PC 받기가 delta를 공용 작업본 장부에 합친 뒤 요약을 다시 만든다(GPT GA6).
    // 판정 명령이 성공했을 때만 베낀다: 실패 회차의 리포 요약은 원격의 낡은 판일 수 있어 앞 회차가 낸 새 요약을 덮는다(GPT GB7).
    const 요약내보냄 = r.code === 0 && !r.timedOut
      ? 원자복사(path.join(c.p.repo, 'docs', '마케팅', '게시성과.md'), path.join(c.p.exports, 'post-perf', '게시성과.md'), 0o640)
      : false;
    // 두 작업의 미반영 delta를 모두 끼운 장부로 건강 요약을 쓴다(GA3 — 서로의 최신 측정 시각을 되돌리지 않게).
    const 델타합침 = 미반영델타합치기(c);
    const r2 = await 노드(c, 'tools/계정건강.js', ['--요약쓰기', '--자리', path.join(c.p.exports, 'sns-health', 'summary.json'), '--저장소', c.p.repo], { timeoutMs: 5 * 60_000 });
    const a = 결과로(r), b = 결과로(r2);
    const failed = a.status === 'failed' || b.status === 'failed';
    return {
      status: failed ? 'failed' : 'ok',
      code: failed ? `JUDGE_${a.code || 'OK'}/HEALTH_${b.code || 'OK'}` : null,
      error: [a.error, b.error].filter(Boolean).join(' | ') || null,
      detail: { newLines: 새줄.length, extraAdded: 더함, deltaLines: 내보낸줄, extraCarried: merged.extra, extraPruned: merged.pruned, synced, summaryExported: 요약내보냄, deltaMerged: 델타합침, repo: sync.head || null, syncWarning: sync.warning || null },
    };
  } finally {
    try { c.revert(); } finally { fs.rmSync(work, { recursive: true, force: true }); 풀기(); }
  }
}

/** 회사 서버 값(source: company-server) 줄의 의미 키(계정|잰 날). 받기.cjs 채널서버중복빼기 · 채널성과.js unseenServerEntries와 같은 기준. 아니면 null. */
export function 채널서버키(line) {
  let v; try { v = JSON.parse(line); } catch { return null; }
  return v && v.kind === 'account' && v.source === 'company-server' && typeof v.account === 'string' && typeof v.date === 'string' ? `${v.account}|${v.date}` : null;
}

/**
 * 채널 성과 장부 합치기: 서버만 가진 줄(extra)을 리포 장부에 시각 순서로 끼운다. 걷기 · 끼우기 규칙은 장부합치기(post-perf)와 같되,
 * 회사 서버 값 줄은 글자가 아니라 의미 키(계정 · 잰 날)로도 겹침을 본다(GB3): PC 받기는 같은 계정 · 같은 날 서버 줄이 이미 있으면
 * at이나 수치가 달라도 더하지 않으므로, 원격 장부에 그 키가 있으면 extra에서도 걷어 서버 요약과 원격 장부가 어긋나지 않게 한다.
 */
export function 채널장부합치기(ledgerFile, extraFile, { synced = false } = {}) {
  const origin = 줄읽기(ledgerFile);
  const originSet = new Set(origin);
  const 본키 = new Set(origin.map(채널서버키).filter(Boolean));
  const 모든extra = [...new Set(줄읽기(extraFile))];
  const extra = [];
  for (const l of 모든extra) {
    if (originSet.has(l)) continue;
    const k = 채널서버키(l);
    if (k && 본키.has(k)) continue;
    if (k) 본키.add(k);
    extra.push(l);
  }
  let pruned = 0;
  if (synced && extra.length !== 모든extra.length) {
    pruned = 모든extra.length - extra.length;
    원자쓰기(extraFile, extra.length ? extra.join('\n') + '\n' : '', 0o640);
  }
  if (extra.length) {
    const merged = 시간순병합(origin, extra).줄;
    fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
    fs.writeFileSync(ledgerFile, merged.join('\n') + '\n');
  }
  return { before: new Set([...origin, ...extra]), extra: extra.length, pruned };
}

/**
 * 채널 팔로워 재기(PC 예약 「SYNK 게시 성과 판정 --팔로워」의 서버 몫). postPerf와 같은 안전 틀:
 * 리포 잠금을 쥐고 맞춘 뒤, 서버만 가진 줄(data/channel-followers/extra.jsonl)을 장부에 끼우고(맞추기가 깨끗할 때만 원격에 든 줄을 걷는다)
 * tools/채널성과.js --재기 --안올림 --저장소 <repo>로 잰다. 새 줄만 extra에 더하고 extra 전체를 exports/channel-followers/delta.jsonl로 내보내며,
 * 재기가 성공한 회차만 요약(채널성과.md)을 내보낸다. 계정 건강 요약은 새 팔로워 줄로 다시 쓴다. 끝나면(실패해도) 리포를 되돌린다.
 * 자격: lab-youtube.json(YouTube 공개 통계) · workspace.json(회사 서버 값을 읽는 작업실 자기 세션). 자식 환경은 CREDENTIALS_DIRECTORY를 넘기지 않으므로 파일 경로로 준다.
 */
async function channelFollowers(c) {
  let 풀기 = null;
  for (let i = 0; i < 60 && !풀기; i += 1) {
    풀기 = 잠그기(path.join(c.p.state, 'repo.lock'), { maxAgeMs: 2 * 시간 });
    if (!풀기) await new Promise((r) => setTimeout(r, c.env.SYNK_OPS_TEST_FAST ? 1 : 5000));
  }
  if (!풀기) return { status: 'skipped', code: 'REPO_BUSY' };
  try {
    const sync = c.sync({ 잠금쥠: true });
    const synced = !!(sync && sync.ok && !sync.warning);
    const ledger = path.join(c.p.repo, 'docs', '_ops', '채널성과.jsonl');
    const extraFile = path.join(c.p.data, 'channel-followers', 'extra.jsonl');
    const merged = 채널장부합치기(ledger, extraFile, { synced });
    const env = { NODE_OPTIONS: 공개통계옵션, SYNK_CHANNEL_NO_PUSH: '1', SYNK_YOUTUBE_CREDENTIAL_FILE: 자격(c, 'lab-youtube.json'), SYNK_WORKSPACE_CREDENTIAL_FILE: 자격(c, 'workspace.json') };
    const r = await 노드(c, 'tools/채널성과.js', ['--재기', '--안올림', '--저장소', c.p.repo], { env, timeoutMs: 12 * 60_000 });
    const 새줄 = 줄읽기(ledger).filter((l) => !merged.before.has(l));
    const 더함 = 줄더하기(extraFile, 새줄);
    const 내보낸줄 = 델타내보내기(extraFile, path.join(c.p.exports, 'channel-followers', 'delta.jsonl'));
    // 재기가 실패한 회차의 리포 요약은 원격의 낡은 판일 수 있어 앞 회차가 낸 새 요약을 덮지 않는다(post-perf GB7과 같다).
    const 요약내보냄 = r.code === 0 && !r.timedOut
      ? 원자복사(path.join(c.p.repo, 'docs', '마케팅', '채널성과.md'), path.join(c.p.exports, 'channel-followers', '채널성과.md'), 0o640)
      : false;
    // 두 작업의 미반영 delta를 모두 끼운 장부로 건강 요약을 쓴다(GA3 — 서로의 최신 측정 시각을 되돌리지 않게).
    const 델타합침 = 미반영델타합치기(c);
    const r2 = await 노드(c, 'tools/계정건강.js', ['--요약쓰기', '--자리', path.join(c.p.exports, 'sns-health', 'summary.json'), '--저장소', c.p.repo], { timeoutMs: 5 * 60_000 });
    const a = 결과로(r), b = 결과로(r2);
    const failed = a.status === 'failed' || b.status === 'failed';
    return {
      status: failed ? 'failed' : 'ok',
      code: failed ? `MEASURE_${a.code || 'OK'}/HEALTH_${b.code || 'OK'}` : null,
      error: [a.error, b.error].filter(Boolean).join(' | ') || null,
      detail: { newLines: 새줄.length, extraAdded: 더함, deltaLines: 내보낸줄, extraCarried: merged.extra, extraPruned: merged.pruned, synced, summaryExported: 요약내보냄, deltaMerged: 델타합침, repo: sync.head || null, syncWarning: sync.warning || null },
    };
  } finally {
    try { c.revert(); } finally { 풀기(); }
  }
}

/** media-gc 설정: 없으면 만들고, 있으면 "지우기": false를 강제한다. → 쓴 설정 */
export function 미디어설정맞추기(file) {
  const old = JSON읽기(file, null);
  const cfg = old && typeof old === 'object' && !Array.isArray(old) ? old : {};
  const next = {
    ...cfg,
    projectNumber: typeof cfg.projectNumber === 'string' && /^\d{6,20}$/.test(cfg.projectNumber) ? cfg.projectNumber : 미디어설정기본.projectNumber,
    tokenCommand: Array.isArray(cfg.tokenCommand) && cfg.tokenCommand.length && cfg.tokenCommand.every((x) => typeof x === 'string' && x) ? cfg.tokenCommand : [...미디어설정기본.tokenCommand],
    지우기: false,
  };
  if (JSON.stringify(old) !== JSON.stringify(next)) 원자JSON(file, next, 0o640);
  return next;
}

async function mediaGc(c) {
  c.sync();
  const cfgFile = path.join(c.p.data, 'media-gc', 'config.json');
  미디어설정맞추기(cfgFile);
  // 자동화 노드(synk-auto-1)에는 VM 서비스 계정이 없다 — LoadCredential로 받은 최소권한 SA JSON이 있으면 gcs토큰.mjs가 그것으로 토큰을 받는다.
  // 작업실영상정리.js가 tokenCommand를 이 환경 그대로 부르므로 경로만 넘긴다. 파일이 없으면 gcs토큰.mjs가 SA_FILE_MISSING으로 멈춘다
  // (메타데이터 폴백 없음, GA5 — 실제 단위는 LoadCredential이 파일이 없을 때 243/CREDENTIALS로 먼저 멈춘다).
  const sa = c.p.cred ? path.join(c.p.cred, 'gcs-media-gc.json') : null;
  const env = sa && fs.existsSync(sa) ? { SYNK_GCS_CREDENTIAL_FILE: sa } : {};
  // --실행은 절대 붙이지 않는다(미리 보기만). 지우기는 PC에서 유호님 승인 뒤에만.
  const r = await 노드(c, 'tools/작업실영상정리.js', ['--설정', cfgFile, '--json'], { env, timeoutMs: 15 * 60_000 });
  let report = null;
  try { report = JSON.parse(String(r.out).trim().split(/\r?\n/).filter(Boolean).pop()); } catch { /* 아래 */ }
  const 코드 = (String(r.err).match(/SYNK_MEDIA_GC ([A-Z_]+)/) || [])[1] || null;
  원자JSON(path.join(c.p.exports, 'media-gc', 'latest.json'), { at: new Date(c.now()).toISOString(), exitCode: r.code, status: report?.status || null, code: 코드, report: report || null }, 0o640);
  if (r.code === 0) return { status: 'ok', code: null, detail: { status: report?.status || null } };
  if (r.code === 3) return { status: 'ok', code: 'GC_STOPPED', detail: { status: report?.status || 'stopped' } };
  return { status: 'failed', code: 코드 || `EXIT_${r.code}`, error: 끝줄(r.err, 300) };
}

function JSON꺼내기(out) {
  const t = String(out || '').trim();
  try { return JSON.parse(t); } catch { /* 아래 */ }
  const i = t.indexOf('{');
  if (i < 0) return null;
  try { return JSON.parse(t.slice(i)); } catch { return null; }
}

/** 원문대조 알림 글. 볼 것이 없으면 null. */
export function 원문대조글(r, 날짜) {
  const 볼것 = (r?.판정 || []).filter((x) => x && !x.같음);
  if (!볼것.length) return null;
  const 파일 = r.파일 ? path.basename(r.파일).replace(/\.json$/, '.md') : '원문대조_*.md';
  const 줄 = 볼것.slice(0, 10).map((x) => `· ${x.id}(${x.종류 || '항목'}) ${Array.isArray(x.까닭) && x.까닭[0] ? `— ${String(x.까닭[0]).slice(0, 80)}` : ''}`.trim());
  return [
    `[PATH 원문 대조] 공식 원문을 다시 볼 항목이 ${볼것.length}건 있어요.`,
    ...줄,
    ...(볼것.length > 10 ? [`그 밖에 ${볼것.length - 10}건이 더 있어요.`] : []),
    `PC가 받은 뒤 .tmp/path자료/${날짜}/${파일}에서 읽고 확정하시면 돼요.`,
  ].join('\n');
}

async function pathDiff(c) {
  const sync = c.sync();
  const r = await 노드(c, 'tools/path자료/원문대조.mjs', ['받기', '--브라우저안함', '--json'], { env: { SYNK_PATH_REFRESH_ROOT: path.join(c.p.exports, 'path') }, timeoutMs: 35 * 60_000 });
  if (r.code !== 0) return 결과로(r);
  const j = JSON꺼내기(r.out);
  if (!j || !Array.isArray(j.판정)) return { status: 'failed', code: 'DIFF_OUTPUT', error: '원문대조 결과 JSON을 읽지 못했다' };
  const 날짜 = 서울날(c.now());
  const 볼것 = j.판정.filter((x) => x && !x.같음).map((x) => String(x.id)).sort();
  const detail = { items: j.판정.length, review: 볼것.length, repo: sync.head || null };
  const 글 = 원문대조글(j, 날짜);
  if (!글) return { status: 'ok', code: null, detail };
  // 같은 날 같은 항목 묶음은 한 번만 알린다.
  const 기록파일 = path.join(c.p.state, 'path-diff-notified.json');
  const 열쇠 = `${날짜}:${볼것.join(',')}`;
  if (JSON읽기(기록파일, {})?.열쇠 === 열쇠) return { status: 'ok', code: 'ALREADY_NOTIFIED', detail };
  const s = await c.send(글);
  if (!s.ok) return { status: 'failed', code: 'SEND_FAILED', error: s.error || null, detail };
  원자JSON(기록파일, { 열쇠, at: new Date(c.now()).toISOString() }, 0o660);
  return { status: 'ok', code: 'NOTIFIED', detail };
}

/** 만료 알림 중복 막기: 지금 걸린 것 가운데 아직 안 알린 것만. 풀린 항목의 기록은 지운다. */
export function 만료새것(걸림, 알린 = {}) {
  const 지금열쇠 = new Set(걸림.map((x) => x.열쇠));
  const 남은 = Object.fromEntries(Object.entries(알린 || {}).filter(([k]) => 지금열쇠.has(k)));
  return { 새것: 걸림.filter((x) => !남은[x.열쇠]), 알린: 남은 };
}

async function pathExpiry(c) {
  const sync = c.sync();
  const m = await c.importExpiry(c.p.repo);
  const 지금 = new Date(c.now());
  const 잰 = await m.만료확인({ 뿌리들: [c.p.repo], 오늘: m.오늘KST(지금), 문턱: m.기본문턱, 지금: +지금 });
  const 기록파일 = path.join(c.p.state, 'path-expiry-notified.json');
  const 기록 = JSON읽기(기록파일, {}) || {};
  const { 새것, 알린 } = 만료새것(잰.걸림 || [], 기록.알린);
  let 보냄 = null;
  if (새것.length) {
    const s = await c.send(m.알림글(잰, 새것));
    보냄 = s.ok;
    if (s.ok) for (const x of 새것) 알린[x.열쇠] = 지금.toISOString();
  }
  원자JSON(기록파일, { 오늘: 잰.오늘, 시각: 지금.toISOString(), 알린, 걸림: (잰.걸림 || []).map((x) => x.열쇠) }, 0o660);
  const detail = { caught: (잰.걸림 || []).length, fresh: 새것.length, repo: sync.head || null };
  if (보냄 === false) return { status: 'failed', code: 'SEND_FAILED', detail };
  return { status: 'ok', code: 새것.length ? 'NOTIFIED' : null, detail };
}

function 보고서합침(c) {
  const m = 공모보고서합치기(c.p.collectContest, c.p.contest);
  c.log(`수집 서버 공모 보고서: 받음 ${m.받음} · 이미있음 ${m.이미있음} · 건너뜀 ${m.건너뜀}${m.없음 ? ' (내보내기 없음)' : ''}`);
  return m;
}

const 헤르메스없음 = (c) => path.join(c.p.state, 'no-hermes');

/**
 * 자격판정 내보내기: contest/자격판정.json(synk-argon-ultra가 쓴다)을 exports/contest/로 0640 사본을 둔다.
 * exports/는 synk-ops 주인 · synk-ops-export 그룹(PC 받기의 synk만 든다)이고 다른 사용자는 읽지 못한다(GPT GA1).
 * 자격 확인(synk-argon-ultra)은 exports에 직접 쓰지 않고, synk-ops인 contest-map · contest-alert가 베낀다.
 */
function 자격내보내기(c) {
  const exported = 원자복사(path.join(c.p.contest, '자격판정.json'), path.join(c.p.exports, 'contest', '자격판정.json'), 0o640);
  // 화면에 넘기는 일이 실패해도 알림과 지도는 그대로 나간다. 실패는 로그에 남고, 화면은 앞서 받은 목록을 그대로 쓴다.
  try { 못냄내보내기(c); } catch (e) { c.log(`신청할 수 없는 공고 목록을 화면에 넘기지 못했다: ${e?.code || e?.message || e}`); }
  return exported;
}

/**
 * 자격판정 → 수집 서버 화면이 뺄 공고 목록. 공고 제목과 공고 글에서 딴 구절만 싣는다. 까닭 글에는 신청자의 조건이 드러나므로 싣지 않는다.
 * 사람이 넣은 판정이 자동 판정보다 앞선다(contest-eligibility.cjs의 판정찾기와 같은 규칙).
 */
export function 못냄목록(판정) {
  const 견줄 = (t) => String(t || '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const 줄들 = Object.entries(판정?.items && typeof 판정.items === 'object' ? 판정.items : {}).filter(([, v]) => v && typeof v === 'object');
  const 수동 = 줄들.filter(([k, v]) => v.by === '수동' && k.length >= 4);
  return 줄들.flatMap(([, v]) => {
    if (v.status !== '안 됨' || typeof v.title !== 'string' || !Number.isFinite(Date.parse(v.checkedAt || ''))) return [];
    const 칸 = { title: v.title, checkedAt: v.checkedAt };
    if (v.by === '수동') return [{ ...칸, manual: true }];
    if (typeof v.quote !== 'string' || !v.quote.trim() || 수동.some(([k]) => 견줄(v.title).includes(k))) return [];
    return [{ ...칸, quote: v.quote.trim() }];
  });
}

function 못냄내보내기(c) {
  const [판정, 수동] = ['자격판정.json', 수동판정파일].map((n) => JSON읽기(path.join(c.p.contest, n), null));
  if (!판정) return;
  const items = { ...(수동 ? Object.fromEntries(Object.entries(판정.items || {}).filter(([, v]) => v?.by !== '수동')) : 판정.items), ...수동?.items };
  원자JSON(path.join(c.p.contestShare, '자격안됨.json'), { schema: 'synk-contest-ineligible/v1', generatedAt: new Date(c.now()).toISOString(), items: 못냄목록({ items }) }, 0o640);
}

// PC에서 사람이 넣은 자격 판정. 이 파일이 있으면 자격판정.json에 남은 수동 줄 대신 이것만 쓴다(tools/lib/contest-eligibility.cjs 판정읽기와 같은 규칙).
const 수동판정파일 = '자격판정_수동.json';

/**
 * PC가 올려 둔 신청 장부(inbox-pc/신청현황.json)를 contest/로 옮긴다 → 지금 쓰는 장부의 지문 | null(받은 것이 없거나 꼴이 틀림).
 * 설치할 때 넣은 장부는 그날에 멈춰, 이미 낸 공모까지 급하다고 알렸다(2026-12-25). PC에만 있는 두 가지도 함께 온다. 접수(준비가 끝났다는 기록과
 * 서버가 멈춘 동안 PC가 대신 알린 단계), 그리고 사람이 직접 넣은 자격 판정(수동)이다.
 */
function 장부받기(c) {
  let 글;
  try { 글 = fs.readFileSync(path.join(c.p.inboxPc, '신청현황.json')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  let 짐 = null;
  try { 짐 = JSON.parse(글.toString('utf8')); } catch { /* 아래에서 거른다 */ }
  if (짐?.schema !== 'synk-contest-ledger/v1' || !Array.isArray(짐.ledger?.items) || !짐.ledger.items.length) {
    c.log('PC가 올린 신청 장부의 꼴이 틀려 앞 장부를 그대로 쓴다');
    return null;
  }
  const 자리 = path.join(c.p.contest, '신청현황.json');
  if (JSON.stringify(JSON읽기(자리, null)) !== JSON.stringify(짐.ledger)) {
    원자쓰기(자리, JSON.stringify(짐.ledger, null, 2) + '\n', 0o640);
    c.log(`신청 장부를 PC 것으로 맞췄다(${짐.ledger.items.length}건)`);
  }
  const 상태자리 = path.join(c.p.contest, '멈춤감시.json');
  const 상태 = JSON읽기(상태자리, null) || { schema: 'synk-contest-stall-v1', sessions: {} };
  let 바뀜 = false;
  for (const [id, 온것] of Object.entries(짐.접수 || {})) {
    const 앞 = 상태.sessions?.[`접수:${id}`] || {};
    const { 준비끝, 알린단계, 알린단계마감, 알린때 } = 온것 || {};
    const 더할 = {
      ...(!앞.준비끝 && Number.isFinite(Date.parse(준비끝)) && { 준비끝 }),
      // 나중에 알린 쪽을 남긴다. 같은 마감이면 그쪽이 더 급한 단계고, 마감이 늘었으면 새 마감의 단계다.
      ...(알린단계 && Date.parse(알린때) > (Date.parse(앞.알린때) || 0) && { 알린단계, 알린단계마감, 알린때 }),
    };
    if (Object.keys(더할).length) { (상태.sessions ||= {})[`접수:${id}`] = { ...앞, ...더할 }; 바뀜 = true; }
  }
  if (바뀜) 원자JSON(상태자리, 상태, 0o640);
  const 수동자리 = path.join(c.p.contest, 수동판정파일);
  const 수동 = 짐.수동 && typeof 짐.수동 === 'object' ? 짐.수동 : {};
  if (JSON.stringify(JSON읽기(수동자리, null)?.items || {}) !== JSON.stringify(수동)) 원자JSON(수동자리, { schema: 'synk-contest-eligibility-v1', items: 수동 }, 0o640);
  return crypto.createHash('sha256').update(글).digest('hex');
}

/**
 * 서버가 알린 단계와 지금 쓰는 장부의 지문을 PC에 넘긴다. 이 기록의 시각(at)이 세 시간 넘게 묵으면 접수 마감은 PC가 대신 알린다(tools/공모멈춤감시.js
 * 서버기록). 그래서 다 보내지 못한 회차는 시각을 새로 적지 않는다. 다만 일부는 나갔을 수 있어, 알린 단계는 그때도 넘긴다.
 */
function 알린기록내보내기(c, ledger, 다보냄) {
  const 자리 = path.join(c.p.exports, 'contest', '멈춤감시.json');
  const at = 다보냄 ? new Date(c.now()).toISOString() : JSON읽기(자리, null)?.at;
  if (!at) return;
  const 상태 = JSON읽기(path.join(c.p.contest, '멈춤감시.json'), null);
  const sessions = Object.fromEntries(Object.entries(상태?.sessions || {}).filter(([k]) => /^(급한공고|접수):|^급한공고통$/.test(k)));
  원자JSON(자리, { schema: 'synk-contest-alerted/v1', at, ledger, sessions }, 0o640);
}

async function contestAlert(c) {
  const m = 보고서합침(c);
  // 장부를 못 맞춰도 알림은 앞 장부로 보내고, 회차는 실패로 남겨 상태 점검에 걸리게 한다(장부가 묵는 것을 다시 모르고 지나지 않게).
  let 장부 = null, 장부오류 = null;
  try { 장부 = 장부받기(c); } catch (e) { 장부오류 = String(e?.code || e?.message || e).slice(0, 200); }
  const r = await 노드(c, 'tools/공모멈춤감시.js', ['--알림회차', '--보관함', c.p.contest], {
    env: { SYNK_TELEGRAM_ENV: 자격(c, 'telegram.env'), SYNK_HERMES_HOME: 헤르메스없음(c) }, timeoutMs: 8 * 60_000,
  });
  const exported = 자격내보내기(c);
  알린기록내보내기(c, 장부, r.code === 0);
  if (r.code === 0 && 장부오류) return 실패로(r, `신청 장부를 맞추지 못했다: ${장부오류}`, { reports: m });
  return 결과로(r, { reports: m, exported, ledger: 장부 ? 장부.slice(0, 12) : null });
}

async function contestElig(c) {
  // 리포는 읽기만 한다(synk-argon-ultra는 /srv/synk-ops/repo에 쓰지 못한다, GPT GB5). 최신화는 synk-ops 작업들이 한다.
  const m = 보고서합침(c);
  const r = await 포집노드(c, 'tools/공모자격.js', ['--보관함', c.p.contest, '--분', '35'], {
    env: agy환경(c), timeoutMs: 42 * 60_000,
  });
  // 공모자격.js는 로그인 · 한도로 일찍 그쳐도 끝 코드 0이다. 마지막 요약 JSON 줄의 stopped를 보고 실패로 남겨 health 경보에 걸리게 한다(12-08 GA6).
  const elig = 자격요약(r.out);
  if (r.code === 0 && elig?.stopped === 'login') return 실패로(r, '카본 로그인 오류로 중단(stopped: login)', { reports: m, elig });
  if (r.code === 0 && elig?.stopped === 'quota' && elig.asked === 0 && (elig.due ?? 0) > 0) {
    return 실패로(r, '카본 한도 오류로 한 건도 확인하지 못함(stopped: quota)', { reports: m, elig });
  }
  return 결과로(r, { reports: m, ...(elig && { elig }) });
}

/** 공모자격.js 출력에서 마지막 요약 JSON 객체 줄({"due":…}) → 객체 | null. */
export function 자격요약(out) {
  const 줄들 = String(out || '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x.startsWith('{') && x.endsWith('}'));
  for (let i = 줄들.length - 1; i >= 0; i--) {
    try {
      const v = JSON.parse(줄들[i]);
      if (v && typeof v === 'object' && !Array.isArray(v) && 'due' in v) return v;
    } catch { /* 다음 줄 */ }
  }
  return null;
}

/** 끝 코드는 0이지만 내용상 실패인 실행 → 실패 결과. */
function 실패로(r, reason, extra = {}) {
  return { status: 'failed', code: 'STOPPED', error: reason, reason, detail: { tail: 끝줄(r.out, 400), ...extra } };
}

async function contestMap(c) {
  const m = 보고서합침(c);
  const out = path.join(c.p.exports, 'contest', '공모지도.html');
  // PC용 HTML 생성은 자격 파일 없이도 늘 돈다(12-08 r2 GA4). 워크스페이스 올리기는 별도 유닛 contest-map-upload가 맡는다.
  const r = await 노드(c, 'tools/공모지도.js', ['--보관함', c.p.contest, '--출력', out], { timeoutMs: 8 * 60_000 });
  try { fs.chmodSync(out, 0o640); } catch { /* 없음 */ }
  const exported = 자격내보내기(c);
  return 결과로(r, { reports: m, exported });
}

async function contestMapUpload(c) {
  const 자격파일 = 자격(c, 'workspace.json');
  const r = await 노드(c, 'tools/공모지도.js', ['--보관함', c.p.contest, '--워크스페이스만'],
    { timeoutMs: 8 * 60_000, env: { SYNK_WORKSPACE_CREDENTIAL_FILE: 자격파일 } });
  return 결과로(r);
}

const 날차 = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
// 상태 파일을 쓰는 사용자마다 나눈다(GPT GA8): 수집(synk-argon-ultra)만 collected를, 올리기(synk-ops)만 uploaded를 쓴다.
// 서로 상대 파일은 읽기만 하므로, 겹쳐 돌아도 한쪽이 다른 쪽의 날짜를 되돌리지 않는다. opensource-last.json은 옛 판(읽기만).
const 수집상태 = (c) => path.join(c.p.state, 'opensource-collected.json');
const 올림상태 = (c) => path.join(c.p.state, 'opensource-uploaded.json');
const 옛상태 = (c) => JSON읽기(path.join(c.p.state, 'opensource-last.json'), {}) || {};
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 오픈소스파일 = ['보고.md', '합침.json', '후보.json'];

/** 수집 상태 → { date, runId } 또는 null. runId가 없는 옛 판은 날짜만 준다. */
export function 수집본(c) {
  const v = JSON읽기(수집상태(c), null);
  if (v && 날짜꼴.test(v.collectedDate || '')) return { date: v.collectedDate, runId: typeof v.runId === 'string' && v.runId ? v.runId : null };
  const old = 옛상태(c).collectedDate;
  return 날짜꼴.test(old || '') ? { date: old, runId: null } : null;
}

export function 수집날(c) { return 수집본(c)?.date || null; }

/** 올림 상태 → { date, runId } 또는 null. */
export function 올린본(c) {
  const v = JSON읽기(올림상태(c), null);
  if (v && 날짜꼴.test(v.uploadedDate || '')) return { date: v.uploadedDate, runId: typeof v.uploadedRunId === 'string' && v.uploadedRunId ? v.uploadedRunId : null };
  const old = 옛상태(c).uploadedDate;
  return 날짜꼴.test(old || '') ? { date: old, runId: null } : null;
}

export function 올린날(c) { return 올린본(c)?.date || null; }

/**
 * 이미 올린 수집 회차인가. 수집에 runId가 있으면 회차로 견준다(같은 날 다시 모은 보고도 올라가게, GPT GB11).
 * runId가 없는 옛 수집 상태만 날짜로 견준다.
 */
export function 이미올림(collected, uploaded) {
  if (!collected || !uploaded) return false;
  if (collected.runId) return collected.runId === uploaded.runId;
  return collected.date === uploaded.date;
}

/** 수집 회차 표지: <날짜>@<수집 시각>@<보고.md · 합침.json 본문 sha256 앞 12자>. */
export function 수집회차(날폴더, 날짜, collectedAt) {
  const h = crypto.createHash('sha256');
  for (const f of ['보고.md', '합침.json']) { h.update(`${f}\0`); h.update(fs.readFileSync(path.join(날폴더, f))); h.update('\0'); }
  return `${날짜}@${collectedAt}@${h.digest('hex').slice(0, 12)}`;
}

const 바뀐때 = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return null; } };

async function opensourceCollect(c) {
  const 오늘 = 서울날(c.now());
  const last = 수집날(c);
  if (!c.force && last && 날차(last, 오늘) < 오픈소스간격일) {
    return { status: 'skipped', code: 'NOT_DUE', detail: { collectedDate: last } };
  }
  // 리포 맞추기(git fetch · reset)를 부르지 않는다 — 이 사용자(synk-argon-ultra)는 리포를 읽기만 한다(GPT GB5).
  const 보관함 = path.join(c.p.data, 'opensource');
  const 날폴더 = path.join(보관함, 오늘);
  // 같은 날 다시 모을 때 지난 보고가 남아 있어도 「새로 쓰였는지」를 가릴 수 있게, 돌기 전 상태를 적어 둔다(GPT GA7).
  const 전 = Object.fromEntries(['보고.md', '합침.json'].map((f) => [f, 바뀐때(path.join(날폴더, f))]));
  const agy = agy환경(c);
  const r1 = await 노드(c, 'tools/수집/오픈소스조사.js', ['모으기', '--보관함', 보관함, '--날짜', 오늘], { timeoutMs: 10 * 60_000 });
  if (r1.code !== 0) return 결과로(r1, { step: '모으기' });
  const r2 = await 노드(c, 'tools/수집/오픈소스조사.js', ['조사', 'carbon', '--보관함', 보관함, '--날짜', 오늘, '--시간분', '40'], { env: agy, timeoutMs: 45 * 60_000 });
  if (r2.code !== 0) return { ...결과로(r2, { step: '조사 carbon' }), status: 'failed' };
  const r3 = await 노드(c, 'tools/수집/오픈소스조사.js', ['보고', '--보관함', 보관함, '--날짜', 오늘], { timeoutMs: 10 * 60_000 });
  if (r3.code !== 0) return { ...결과로(r3, { step: '보고' }), status: 'failed' };
  const 새것 = ['보고.md', '합침.json'].every((f) => {
    const t = 바뀐때(path.join(날폴더, f));
    return t !== null && (전[f] === null || t > 전[f]);
  });
  if (!새것) return { status: 'failed', code: 'REPORT_NOT_WRITTEN', error: '보고 명령이 0으로 끝났지만 보고.md · 합침.json을 새로 쓰지 않았다', detail: { step: '보고' } };
  // 성공을 확인한 뒤에만 수집 상태를 적는다. 내보내기(exports/opensource)는 synk-ops인 올리기가 이 날짜를 확인하고 베낀다(GPT GA1).
  const collectedAt = new Date(c.now()).toISOString();
  const runId = 수집회차(날폴더, 오늘, collectedAt);
  원자JSON(수집상태(c), { collectedDate: 오늘, collectedAt, runId }, 0o660);
  return { status: 'ok', code: null, detail: { collectedDate: 오늘, runId } };
}

/**
 * 수집 회차의 보고 본문을 한 번만 읽는다 → { ok, code, bufs }. runId가 있으면 보고.md · 합침.json 본문 해시가 runId의 해시 부분과
 * 같을 때만 ok다(GPT GA7). 같은 날 재수집이 보고를 새로 쓴 뒤 수집 상태를 갱신하기 전이면 엇갈림(RUN_MISMATCH)이라 다음 회차로 미룬다.
 */
export function 오픈소스본문(c, 본) {
  const 날폴더 = path.join(c.p.data, 'opensource', 본.date);
  const bufs = {};
  for (const f of 오픈소스파일) {
    try { bufs[f] = fs.readFileSync(path.join(날폴더, f)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (!bufs['보고.md'] || !bufs['합침.json']) return { ok: false, code: 'REPORT_MISSING', bufs };
  if (본.runId) {
    const h = crypto.createHash('sha256');
    for (const f of ['보고.md', '합침.json']) { h.update(`${f}\0`); h.update(bufs[f]); h.update('\0'); }
    if (h.digest('hex').slice(0, 12) !== 본.runId.split('@').pop()) return { ok: false, code: 'RUN_MISMATCH', bufs };
  }
  return { ok: true, code: null, bufs };
}

/**
 * 확인한 보고 본문(bufs)을 exports/opensource/<날짜>/에 0640으로 둔다. 본문이 같으면 다시 쓰지 않는다 → 새로 쓴 수.
 * 수집(synk-argon-ultra)은 exports에 쓸 권한이 없어(GPT GB5 · GA1) synk-ops인 올리기가 같은 바이트를 내보낸다. 같은 날 재수집이면 바뀐 본문으로
 * 바꿔 두고, PC 받기는 opensource/ 파일의 크기 · 시각이 다르면 최신 보고로 바꾼다.
 */
export function 오픈소스내보내기(c, 날짜, bufs) {
  let n = 0;
  for (const f of 오픈소스파일) {
    if (!bufs[f]) continue;
    const dest = path.join(c.p.exports, 'opensource', 날짜, f);
    let 지금 = null;
    try { 지금 = fs.readFileSync(dest); } catch { /* 없음 */ }
    if (지금 && 지금.equals(bufs[f])) continue;
    원자쓰기(dest, bufs[f], 0o640);
    n += 1;
  }
  return n;
}

async function opensourceUpload(c) {
  // 상태는 한 번만 읽고 그 값으로 올림 상태를 적는다(그사이 수집이 새 회차를 적어도 되돌리지 않는다, GPT GA8).
  const 본 = 수집본(c);
  if (!본) return { status: 'skipped', code: 'NOTHING_COLLECTED' };
  const collected = 본.date;
  const uploaded = 올린본(c);
  // 파일 본문을 runId와 대조한 뒤, 그 같은 바이트만 내보낸다(옛 회차를 고른 실행이 새 보고를 섞어 내보내지 않게, GPT GA7).
  const 확인 = 오픈소스본문(c, 본);
  if (!확인.ok) return { status: 'skipped', code: 확인.code, detail: { collectedDate: collected, runId: 본.runId, why: '수집 회차와 보고 파일이 맞지 않아 다음 회차에 다시 본다' } };
  const 내보냄 = 오픈소스내보내기(c, collected, 확인.bufs);
  if (!c.force && 이미올림(본, uploaded)) return { status: 'skipped', code: 'ALREADY_UPLOADED', detail: { uploadedDate: uploaded.date, uploadedRunId: uploaded.runId, exported: 내보냄 } };
  const r = await 노드(c, 'tools/수집/오픈소스조사.js', ['올리기', '--날짜', collected, '--보관함', path.join(c.p.data, 'opensource'), '--워크스페이스', '--알림'], {
    env: { SYNK_WORKSPACE_CREDENTIAL_FILE: 자격(c, 'workspace.json'), SYNK_TELEGRAM_ENV: 자격(c, 'telegram.env'), SYNK_HERMES_HOME: 헤르메스없음(c) }, timeoutMs: 8 * 60_000,
  });
  if (r.code !== 0) return 결과로(r, { exported: 내보냄 });
  원자JSON(올림상태(c), { uploadedDate: collected, uploadedRunId: 본.runId, uploadedAt: new Date(c.now()).toISOString() }, 0o660);
  return { status: 'ok', code: null, detail: { uploadedDate: collected, uploadedRunId: 본.runId, exported: 내보냄 } };
}

/**
 * 건강 점검 판정(순수): 연속 2회 이상 실패 · 마지막 성공이 기한을 넘음 · 한 번도 성공 못 함(처음 본 뒤 max(24시간, 기한) 유예).
 * → { 걸림: [{ id, 까닭 }], firstSeen }
 */
export function 건강판정(units, runs, firstSeen = {}, now = Date.now()) {
  const 걸림 = [];
  const seen = { ...firstSeen };
  for (const u of units) {
    if (u.id === 'health' || !u.maxAgeHours || u.paused === true) continue;
    if (!seen[u.id]) seen[u.id] = new Date(now).toISOString();
    const r = runs[u.id] || null;
    if (r && r.consecutiveFailures >= 2) {
      걸림.push({ id: u.id, 까닭: `${r.consecutiveFailures}번 잇달아 실패했어요(${r.lastCode || '까닭 코드 없음'})${r.lastError ? `: ${String(r.lastError).slice(0, 120)}` : ''}` });
      continue;
    }
    if (r?.lastSuccessAt) {
      const h = (now - Date.parse(r.lastSuccessAt)) / 시간;
      if (h > u.maxAgeHours) 걸림.push({ id: u.id, 까닭: `마지막 성공이 ${Math.floor(h)}시간 전이에요(기한 ${u.maxAgeHours}시간${r.lastStatus === 'skipped' ? `, 최근은 건너뜀 ${r.lastCode || ''}` : ''})` });
      continue;
    }
    const since = Date.parse(r?.firstRunAt || seen[u.id]);
    const 유예 = Math.max(24, u.maxAgeHours) * 시간;
    if (now - since > 유예) 걸림.push({ id: u.id, 까닭: r ? `아직 한 번도 성공하지 못했어요(최근 ${r.lastStatus} ${r.lastCode || ''})`.trim() : '한 번도 돌지 않았어요(타이머를 확인하세요)' });
  }
  return { 걸림, firstSeen: seen };
}

export function 건강글(걸림) {
  return [
    `[SYNK 서버 자동화] 자동화 노드(synk-auto-1) 점검에서 ${걸림.length}건이 걸렸어요.`,
    ...걸림.map((x) => `· ${x.id}: ${x.까닭}`),
    '자세한 상태는 PC에서 node tools/서버자동화/설치.mjs --확인 으로 볼 수 있어요.',
  ].join('\n');
}

async function health(c) {
  const units = 목록읽기().units;
  const file = path.join(c.p.state, 'health.json');
  const old = JSON읽기(file, {}) || {};
  const { 걸림, firstSeen } = 건강판정(units, 상태들(c.p), old.firstSeen || {}, c.now());
  let sent = null;
  if (걸림.length) sent = await c.send(건강글(걸림));
  원자JSON(file, { firstSeen, checkedAt: new Date(c.now()).toISOString(), issues: 걸림 }, 0o660);
  if (sent && !sent.ok) return { status: 'failed', code: 'SEND_FAILED', error: sent.error || null, detail: { issues: 걸림.length } };
  return { status: 'ok', code: 걸림.length ? 'NOTIFIED' : null, detail: { issues: 걸림.length } };
}

// ---------- 수요 스캔 · 도구 인기 · AI 재기 ----------

const 수요폴더 = (c, 날) => path.join(c.p.data, 'demand-scan', 날);
const 수요내보내기폴더 = (c, 날) => path.join(c.p.exports, 'demand-scan', 날);

/** 폴더의 파일들을 exports/demand-scan/<날짜>/에 원자적으로 내보낸다(없는 것은 건너뜀) → 내보낸 이름들. */
function 수요내보내기(c, 날, 쌍들) {
  const 나간 = [];
  for (const [원본, 이름] of 쌍들) if (원자복사(path.join(수요폴더(c, 날), ...원본.split('/')), path.join(수요내보내기폴더(c, 날), 이름), 0o640)) 나간.push(이름);
  return 나간;
}

/**
 * 기획인계를 PC 19:30 회차가 쓰려면 원자료와 댓글도 있어야 한다(기획인계.js의 자료지문).
 * PC 받기는 두 겹까지만 읽으므로 원자료/<브랜드>.json → 원자료__<브랜드>.json, 댓글/<브랜드>/<이름> → 댓글__<브랜드>__<이름>으로 편다.
 */
function 수요자료쌍(c, 날) {
  const 뿌리 = 수요폴더(c, 날);
  const ls = (d) => { try { return fs.readdirSync(d).sort(); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; } };
  const 쌍 = [];
  for (const f of ls(path.join(뿌리, '원자료'))) if (/^[a-z-]{1,40}\.json$/.test(f)) 쌍.push([`원자료/${f}`, `원자료__${f}`]);
  for (const b of ls(path.join(뿌리, '댓글')).filter((x) => /^[a-z-]{1,40}$/.test(x))) {
    for (const f of ls(path.join(뿌리, '댓글', b))) if (/^(?:우리_)?[A-Za-z0-9_-]{1,80}\.json$/.test(f)) 쌍.push([`댓글/${b}/${f}`, `댓글__${b}__${f}`]);
  }
  return 쌍;
}

async function demandScan(c) {
  const sync = c.sync();
  const cred = 자격(c, 'lab-youtube.json');
  const 오늘 = 서울날(c.now());
  const 출 = 수요폴더(c, 오늘);
  fs.mkdirSync(출, { recursive: true });
  const ytdlp = c.env.SYNK_OPS_YTDLP || '/opt/synk-ops/venv/bin/yt-dlp';
  const env = { SYNK_YOUTUBE_CREDENTIAL_FILE: cred, SYNK_YTDLP_BIN: fs.existsSync(ytdlp) ? ytdlp : 'yt-dlp' };
  // 같은 날 다시 돌 때 앞 회차의 인계가 새 요약과 섞이지 않게 먼저 걷는다.
  fs.rmSync(path.join(출, '기획인계.json'), { force: true });
  const r1 = await 노드(c, 'tools/수요스캔/스캔.js', ['전부', '--누적안씀', '--기획인계', '--날짜', 오늘, '--출력', 출], { env, timeoutMs: 30 * 60_000 });
  const a = 결과로(r1);
  const 나간 = [];
  // 1단계 결과는 뜨는 원본(최대 12분)을 기다리지 않고 바로 내보낸다 — PC 18:30 전에 받아 두게(GA3 · CA1).
  if (a.status === 'ok') {
    fs.rmSync(path.join(수요내보내기폴더(c, 오늘), '기획인계.json'), { force: true });
    // 인계는 그 자료가 모두 나간 뒤 맨 끝에 둔다.
    나간.push(...수요내보내기(c, 오늘, [...수요자료쌍(c, 오늘), ['요약.md', '요약.md'], ['요약.json', '요약.json'], ['기획인계.json', '기획인계.json']]));
  }
  const b = 결과로(await 노드(c, 'tools/수요스캔/뜨는원본.js', ['--날짜', 오늘, '--출력', 출], { env, timeoutMs: 12 * 60_000 }));
  if (b.status === 'ok') 나간.push(...수요내보내기(c, 오늘, [['뜨는원본.json', '뜨는원본.json'], ['뜨는원본.md', '뜨는원본.md']]));
  const failed = a.status === 'failed' || b.status === 'failed';
  return {
    status: failed ? 'failed' : 'ok',
    code: failed ? `SCAN_${a.code || 'OK'}/RISING_${b.code || 'OK'}` : null,
    error: [a.error, b.error].filter(Boolean).join(' | ') || null,
    // 인계 없음: 틱톡 따위가 막힌 날. PC 18:30이 평소처럼 모은다.
    detail: { date: 오늘, exported: 나간.length, handoff: 나간.includes('기획인계.json'), repo: sync.head || null, syncWarning: sync.warning || null },
  };
}

async function toolTrends(c) {
  const sync = c.sync();
  const 오늘 = 서울날(c.now());
  const 출 = 수요폴더(c, 오늘);
  fs.mkdirSync(출, { recursive: true });
  const r = await 노드(c, 'tools/수요스캔/도구인기.js', ['--날짜', 오늘, '--출력', 출], { timeoutMs: 15 * 60_000 });
  const a = 결과로(r, { date: 오늘, repo: sync.head || null, syncWarning: sync.warning || null });
  if (a.status !== 'ok') return a;
  // 도구인기.js는 「어제보다」를 리포의 .tmp/수요스캔/<어제>에서 읽는다(git 밖).
  원자복사(path.join(출, '도구인기.json'), path.join(c.p.repo, '.tmp', '수요스캔', 오늘, '도구인기.json'), 0o640);
  a.detail.exported = 수요내보내기(c, 오늘, [['도구인기.json', '도구인기.json'], ['도구인기.md', '도구인기.md']]).length;
  return a;
}

/**
 * claude-keys.json 묶음(한 파일)을 검사해 dir에 키 목록과 키 파일로 편다 → 목록 경로. 값은 어떤 오류에도 싣지 않는다.
 * 키 파일 이름은 새 포장(설치.mjs)의 영문 이름과, 앞판에서 이미 올라간 안전한 한글 이름(클로드_API.txt)을 함께 받는다(r2 GA2).
 * 유료로 샐 수 있는 한도키 · 한도를 건 키가 하나라도 있으면 거절한다.
 */
export function 클로드키풀기(file, dir) {
  const 틀림 = (까닭) => { throw new 작업오류('CLAUDE_KEYS_INVALID', `claude-keys.json 묶음이 틀리다(${까닭})`); };
  const j = JSON읽기(file, null);
  if (!j || j.schema !== 'synk-claude-keys-bundle/v1' || !j.keys || typeof j.keys !== 'object' || Array.isArray(j.keys)) 틀림('SCHEMA');
  const 키들 = j.list?.키;
  if (!Array.isArray(키들) || !키들.length) 틀림('LIST');
  if (j.list.한도키 !== undefined || 키들.some((k) => !k || k.한도USD != null)) 틀림('LIMIT_KEY');
  const 쓸 = [];
  for (const k of 키들) {
    const n = k.키파일;
    // 목록.json은 아래에서 쓰는 목록 이름과 겹치고, 리눅스 파일 이름은 255바이트까지다.
    if (typeof n !== 'string' || !/^[^/\\\u0000-\u001f\u007f-\u009f]{1,120}$/.test(n) || n.startsWith('.') || n.includes('..')
      || n === '목록.json' || Buffer.byteLength(n) > 255 || !Object.hasOwn(j.keys, n)) 틀림('NAME');
    const buf = Buffer.from(String(j.keys[n]), 'base64');
    if (!/^\s*sk-ant-\S+\s*$/.test(buf.toString('utf8').replace(/^\uFEFF/, ''))) 틀림('KEY_SHAPE');
    쓸.push([n, buf]);
  }
  for (const [n, buf] of new Map(쓸)) fs.writeFileSync(path.join(dir, n), buf, { mode: 0o600, flag: 'wx' });
  const 목록 = path.join(dir, '목록.json');
  fs.writeFileSync(목록, JSON.stringify({ 키: 키들 }), { mode: 0o600, flag: 'wx' });
  return 목록;
}

/**
 * AI 재기(주 1회). AI 계정 사용자라 data/site-visits-ai 한 칸에만 쓴다 — 리포 · exports에는 쓰지 못한다(GPT GB5 · GA1).
 * 방문 장부에 합치고 원문을 내보내는 일은 3시간마다 도는 analytics(synk-ops)가 한다.
 * 장부 칸이 analytics와 따로라 「23시간 안에 돌았다」에 걸려 건너뛰지도 않는다.
 */
async function siteVisitsAi(c) {
  // 이 사용자는 리포를 읽기만 하므로 맞추기를 부르지 않는다(contest-elig와 같다). 최신화는 synk-ops 작업들이 한다.
  const google = 자격(c, 'google-site-visits.json');
  const 묶음 = 자격(c, 'claude-keys.json');
  const 칸 = AI칸(c);
  const 장부 = path.join(칸, 'AI재기.jsonl');
  const 앞수 = 줄읽기(장부).length;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ops-keys-'));
  let r;
  try {
    fs.chmodSync(dir, 0o700);
    r = await 노드(c, 'tools/사이트방문/모으기.js', ['돌리기'], {
      env: {
        SYNK_CLAUDE_KEYS: 클로드키풀기(묶음, dir),
        SYNK_CLAUDE_KEY_STATE: path.join(칸, 'claude-key-state.json'),
        SYNK_CLAUDE_KEY_LEDGER: path.join(칸, 'claude-key-ledger.jsonl'),
        SYNK_SITE_VISITS_GOOGLE_KEY: google,
        SYNK_SITE_VISITS_LEDGER: 칸,
        SYNK_SITE_VISITS_SUMMARY: path.join(칸, 'summary.json'),
        SYNK_AI_QUESTIONS: path.join(칸, '질문세트_v1.json'),
        SYNK_VAULT: path.join(칸, 'vault'),
        ...agy환경(c),
      }, timeoutMs: 55 * 60_000,
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const 새회차 = 줄읽기(장부).length - 앞수;
  const a = 결과로(r, { newRounds: 새회차 });
  if (a.status === 'failed' || 새회차 > 0) return a;
  // 모으기는 AI 재기가 실패해도 0으로 끝난다 — 답을 못 받은 회차를 성공으로 적지 않는다.
  if (/^AI 재기: /m.test(String(r.out))) return { ...a, status: 'failed', code: 'AI_NOT_MEASURED', error: 끝줄((String(r.out).match(/^AI 재기: .*$/m) || [''])[0], 300) };
  return { ...a, status: 'skipped', code: 'NOT_DUE' };
}

const 작업표 = {
  'demand-scan': demandScan,
  'tool-trends': toolTrends,
  'site-visits-ai': siteVisitsAi,
  'account-metrics': accountMetrics,
  analytics,
  'post-perf': postPerf,
  'channel-followers': channelFollowers,
  'media-gc': mediaGc,
  'path-diff': pathDiff,
  'path-expiry': pathExpiry,
  'contest-alert': contestAlert,
  'contest-elig': contestElig,
  'contest-map': contestMap,
  'contest-map-upload': contestMapUpload,
  'opensource-collect': opensourceCollect,
  'opensource-upload': opensourceUpload,
  health,
};

/** (작업id, 모드) → 유닛. 유닛 id를 바로 줘도 된다. */
export function 유닛찾기(units, job, mode = null) {
  const byId = units.find((u) => u.id === job);
  if (byId && (!mode || byId.mode === mode)) return byId;
  const list = units.filter((u) => u.job === job);
  if (!list.length) throw new 작업오류('UNKNOWN_JOB', `모르는 작업: ${job}`);
  if (mode) {
    const u = list.find((x) => x.mode === mode);
    if (!u) throw new 작업오류('UNKNOWN_MODE', `${job}에 모드 ${mode}가 없다: ${list.map((x) => x.mode).join(' | ')}`);
    return u;
  }
  if (list.length > 1) throw new 작업오류('MODE_REQUIRED', `${job}은 --모드가 필요하다: ${list.map((x) => x.mode).join(' | ')}`);
  return list[0];
}

/**
 * 작업 하나를 잠금 · 꺼짐 확인 · 상태 기록과 함께 돌린다 → { 끝코드, 결과 }.
 * 꺼짐이면 아무것도 하지 않고 0. 잠겨 있으면 기록 없이 0(겹친 타이머).
 */
export async function 실행(job, { mode = null, force = false } = {}, deps = {}) {
  const c = 맥락({ ...deps, force });
  const u = 유닛찾기(목록읽기().units, job, mode);
  if (u.paused === true && !force) {
    // 자동화서버와 같은 뜻: 누른 일시정지 작업을 성공으로 오인하지 않게 상태를 적지 않고 끝 코드 3으로 끝낸다.
    c.log(`${u.id}: 일시정지(${u.pauseReason || '까닭 없음'}). 다시 켜려면 목록.json의 paused를 지우고 설치.mjs --실행으로 반영한다`);
    return { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } };
  }
  const off = 꺼짐(c.p);
  if (off === 'etc-unreadable') {
    // /etc/synk-ops를 읽지 못하면 끔 · 설치 중인지 알 수 없다 — 돌지 않고 실패로 끝낸다(GPT GA2, fail-closed).
    c.log('꺼짐 표시(/etc/synk-ops/off · off.install)를 읽지 못해 돌지 않음(etc-unreadable)');
    return { 끝코드: 1, 결과: { status: 'off', code: off } };
  }
  if (off) { c.log(`꺼져 있어 돌지 않음(${off})`); return { 끝코드: 0, 결과: { status: 'off', code: off } }; }
  const 풀기 = 잠그기(path.join(c.p.state, `${u.id}.lock`), { maxAgeMs: (u.timeoutMin + 10) * 60_000 });
  if (!풀기) { c.log(`${u.id}: 다른 실행이 돌고 있어 건너뜀`); return { 끝코드: 0, 결과: { status: 'locked', code: 'LOCKED' } }; }
  const startedAt = new Date(c.now()).toISOString();
  let 결과;
  try {
    결과 = await 작업표[u.id](c);
  } catch (e) {
    결과 = { status: 'failed', code: e instanceof 작업오류 ? e.code : 'EXCEPTION', error: 가리기(e?.message || e, 300) };
  } finally { 풀기(); }
  상태기록(c.p, u.id, { ...결과, job: u.job, mode: u.mode, startedAt, endedAt: new Date(c.now()).toISOString() });
  c.log(JSON.stringify({ id: u.id, status: 결과.status, code: 결과.code || null, ...(결과.error ? { error: 가리기(결과.error, 300) } : {}), ...(결과.detail ? { detail: 결과.detail } : {}) }));
  return { 끝코드: 결과.status === 'failed' ? 1 : 0, 결과 };
}
