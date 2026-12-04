#!/usr/bin/env node
'use strict';
/* 월요일 스캔 수집(scan-lab · scan-ai · scan-platform) 결과를 브라우저 없이 읽는다 (2026-10-19).
 *   셋은 2026-10-25부터 꺼 둠(README 「2026-10-25」) — 기본 모드는 10-19 마지막 결과만 읽고 「이번 주 아님」(종료 3)으로 끝난다.
 * --매일: 매일 도는 제작 인사이트(full · yt-tt · meta-brand · synkbrief) 문서를 읽는다 (2026-10-20, 1일 1편 예약 작업용).
 *
 * 읽기 전용: GCE API로 자동화 노드 synk-auto-1(yuhobuilds 16GB, 옛 standby synk-company-2에서 2026-12-04 이전)의 지금 주소를 읽고,
 * 고정한 호스트 키로 SSH에 붙어 서버의 docs-io.py read와 회차 상태만 가져온다. 서버·문서에 쓰지 않는다.
 *
 *   node tools/argon-schedules/scan-read.cjs [--out <폴더>]
 *   node tools/argon-schedules/scan-read.cjs --매일 [--out <폴더>]
 *
 * 저장: <저장소>/.tmp/weekly-scan/<오늘 KST>/ 에 역할별 JSON(본문을 해석한 값)과 status.json.
 *       --매일은 <저장소>/.tmp/daily-argon/<오늘 KST>/ 에 역할별 본문 원문(.txt)과 status.json.
 * 필요: ~/.ssh/synk_auto(키), ~/.ssh/known_hosts_synk_auto(별칭 synk-auto의 호스트 키)와 그 옆 .id(고정한 인스턴스 id),
 *       unmet23 ~/.clasprc.json(GCE 읽기). 주소 읽기는 tools/자동화서버/노드.mjs의 토큰() · currentAddress()를 그대로 쓰고,
 *       프로젝트 · 이름 · 영역 · 인스턴스 id · 고정 IP가 아래 NODE 정본과 모두 같을 때만 붙는다.
 * 막히면: 아래 「다른 길」로 결과 문서를 크롬 읽기 화면(/mobilebasic)에서 연다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '..', '..');
// 정본 노드(2026-12-04 synk-company-2에서 이전). 노드.mjs의 값이 여기와 하나라도 다르면 붙지 않는다.
const NODE = Object.freeze({
  name: 'synk-auto-1', project: 'project-8e081299-8708-4cc1-9aa', zone: 'asia-northeast3-a',
  id: '2686786313402650558', staticIp: '34.47.95.47',
});
const KEY = path.join(os.homedir(), '.ssh', 'synk_auto');
const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts_synk_auto');
const ALIAS = 'synk-auto';
const NODE_MODULE = path.join(__dirname, '..', '자동화서버', '노드.mjs');
const DOCS = JSON.parse(fs.readFileSync(path.join(__dirname, 'configuration', 'docs.json'), 'utf8'));
// 역할은 docs.json 한 곳에서만 읽는다(10-22) — 월요일 스캔은 scan- 로 시작하는 역할, 나머지는 매일 조사.
const WEEKLY_ROLES = Object.keys(DOCS).filter(role => role.startsWith('scan-'));
const DAILY_ROLES = Object.keys(DOCS).filter(role => !role.startsWith('scan-'));
const DAILY = process.argv.includes('--매일');
const ROLES = DAILY ? DAILY_ROLES : WEEKLY_ROLES;
const MARKER = 'SYNK_WEEKLY_SCAN_COMPLETE';

const REMOTE = String.raw`
import json, subprocess
roles = ${JSON.stringify(ROLES)}
keep = ('status', 'startedAt', 'completedAt', 'error', 'model', 'agyAccount')
out = {}
for r in roles:
    p = subprocess.run(['sudo', '-n', '-u', 'synk-argon-ultra', 'env', '-i', 'HOME=/var/lib/synk-argon-77yuhbs',
                        'PATH=/usr/bin:/bin', 'LANG=C.UTF-8', '/usr/bin/python3', '/opt/synk-argon-77yuhbs/docs-io.py',
                        'read', r], capture_output=True, text=True, timeout=120)
    entry = {'readCode': p.returncode}
    if p.returncode == 0:
        try:
            v = json.loads(p.stdout)
            entry.update({'plaintext': v.get('plaintext', ''), 'title': v.get('title'), 'sha256': v.get('sha256')})
        except Exception:
            entry['readError'] = 'INVALID_READ_OUTPUT'
    else:
        entry['readError'] = (p.stderr or '')[-200:]
    s = subprocess.run(['sudo', '-n', 'cat', '/var/lib/synk-argon-77yuhbs/run-status/%s.json' % r], capture_output=True, text=True)
    if s.returncode == 0:
        try:
            st = json.loads(s.stdout)
            entry['run'] = {k: st.get(k) for k in keep if k in st}
        except Exception:
            entry['run'] = {'status': 'unreadable'}
    else:
        entry['run'] = {'status': 'never-run'}
    out[r] = entry
print(json.dumps(out, ensure_ascii=False))
`;

function kstDate(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function mondayKst(d = new Date()) {
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  const back = (k.getUTCDay() + 6) % 7;
  k.setUTCDate(k.getUTCDate() - back);
  return k.toISOString().slice(0, 10);
}

const MISMATCH = 'STANDBY_IDENTITY_OR_STATE_MISMATCH';
// 노드.mjs가 던진 글은 GCE 응답 문구나 파일 경로를 담을 수 있어 밖으로 옮기지 않는다. 대문자 고정 코드만 그대로 두고 나머지는 하나로 접는다.
const 고정코드 = (e, 대신) => { const m = String((e && e.message) || ''); return /^[A-Z][A-Z0-9_]{1,80}$/.test(m) ? m : 대신; };

/**
 * synk-auto-1의 지금 공인 주소. tools/자동화서버/노드.mjs(시험은 노드로 바꿔 끼운다)의 정본 값 · 고정한 인스턴스 id 파일 ·
 * GCE가 알려 준 주소를 모두 NODE와 대조한다. 하나라도 다르거나 없으면 STANDBY_IDENTITY_OR_STATE_MISMATCH,
 * 토큰을 못 얻으면 GCE_TOKEN_FAILED, 그 밖의 조회 실패는 노드.mjs의 고정 코드나 GCE_READ_FAILED로만 던진다(비밀값 · 응답 본문을 싣지 않는다).
 */
async function currentAddress({ 노드 = null } = {}) {
  const m = 노드 || await import(pathToFileURL(NODE_MODULE).href);
  if (m.PROJECT !== NODE.project || m.NAME !== NODE.name || m.ZONE !== NODE.zone) throw Error(MISMATCH);
  const known = m.KNOWN || KNOWN;
  let id = null;
  try { id = fs.readFileSync(`${known}.id`, 'utf8').trim(); } catch { id = null; }
  if (id !== NODE.id) throw Error(MISMATCH);
  let tok;
  try { tok = await m.토큰(); } catch { throw Error('GCE_TOKEN_FAILED'); }
  if (typeof tok !== 'string' || !tok) throw Error('GCE_TOKEN_FAILED');
  let nat;
  try { nat = await m.currentAddress({ tok, known, expectedId: NODE.id }); } catch (e) { throw Error(고정코드(e, 'GCE_READ_FAILED')); }
  if (nat !== NODE.staticIp) throw Error(MISMATCH);
  return nat;
}

function readRemote(address) {
  for (const f of [KEY, KNOWN]) if (!fs.existsSync(f)) throw Error('MISSING ' + f);
  const p = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'UserKnownHostsFile=' + KNOWN.replaceAll('\\', '/'), '-o', 'HostKeyAlias=' + ALIAS, '-o', 'CheckHostIP=no',
    '-o', 'ConnectTimeout=10', 'synk@' + address, 'sudo python3 -'],
  { input: REMOTE, encoding: 'utf8', timeout: 240000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  if (p.status !== 0) throw Error('SSH_FAILED ' + String(p.stderr || '').trim().split('\n').slice(-1)[0]);
  return JSON.parse(p.stdout);
}

function parseBody(text) {
  const cleaned = String(text || '').replace(/\n+$/, '');
  if (!cleaned) return { empty: true };
  if (!cleaned.endsWith('\n' + MARKER)) return { error: 'MISSING_MARKER' };
  try { return { value: JSON.parse(cleaned.slice(0, -(MARKER.length + 1))) }; } catch { return { error: 'INVALID_JSON' }; }
}

function fallbackText() {
  return ROLES.map((r) => `- ${r}: https://docs.google.com/document/d/${DOCS[r]}/mobilebasic`).join('\n');
}

// 매일 문서는 형식이 역할마다 달라 해석하지 않고 원문만 남긴다. 신선함은 마지막 회차가 성공(complete · no-change)으로
// 오늘이나 어제(KST) 끝났는지로 본다. 실패 회차도 completedAt이 찍히므로 날짜만 보면 지난 문서를 새것으로 친다
// (11-17 full이 45분 한도로 잘려 문서는 11-16 판 그대로였다).
function saveDaily(raw, outDir, today) {
  const yesterday = kstDate(new Date(Date.now() - 24 * 3600 * 1000));
  const summary = { readAt: new Date().toISOString(), today, roles: {} };
  for (const r of ROLES) {
    const entry = raw[r] || {};
    const text = String(entry.plaintext || '');
    const done = entry.run && entry.run.completedAt ? kstDate(new Date(entry.run.completedAt)) : null;
    const runOk = Boolean(entry.run && ['complete', 'no-change'].includes(entry.run.status));
    summary.roles[r] = {
      run: entry.run, readCode: entry.readCode, readError: entry.readError, chars: text.length,
      completedKst: done, runOk, fresh: runOk && (done === today || done === yesterday),
      doc: `https://docs.google.com/document/d/${DOCS[r]}/edit`,
    };
    if (text) fs.writeFileSync(path.join(outDir, r + '.txt'), text.endsWith('\n') ? text : text + '\n');
  }
  fs.writeFileSync(path.join(outDir, 'status.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  console.log('저장: ' + outDir);
  if (!Object.values(summary.roles).some((x) => x.fresh && x.chars)) process.exitCode = 3;
}

async function main() {
  const argOut = process.argv.indexOf('--out');
  const today = kstDate();
  const outDir = argOut > -1 ? path.resolve(process.argv[argOut + 1])
    : path.join(REPO, '.tmp', DAILY ? 'daily-argon' : 'weekly-scan', today);
  const thisMonday = mondayKst();
  let raw;
  try {
    raw = readRemote(await currentAddress());
  } catch (e) {
    console.error('서버에서 읽지 못했다: ' + e.message);
    console.error('다른 길 — 크롬(결과 문서 계정 unmet23로 로그인된 프로필)에서 읽기 화면을 연다:\n' + fallbackText());
    process.exitCode = 2;
    return;
  }
  fs.mkdirSync(outDir, { recursive: true });
  if (DAILY) return saveDaily(raw, outDir, today);
  const summary = { readAt: new Date().toISOString(), thisMonday, roles: {} };
  for (const r of ROLES) {
    const entry = raw[r] || {};
    const parsed = parseBody(entry.plaintext);
    const value = parsed.value;
    const sections = {};
    if (value && Array.isArray(value.items)) for (const it of value.items) sections[it.section || '(없음)'] = (sections[it.section || '(없음)'] || 0) + 1;
    summary.roles[r] = {
      run: entry.run, readCode: entry.readCode, weekOf: value && value.weekOf, generatedAt: value && value.generatedAt,
      items: value && Array.isArray(value.items) ? value.items.length : 0, sections,
      fresh: Boolean(value && value.weekOf === thisMonday), parse: parsed.error || (parsed.empty ? 'EMPTY' : 'OK'),
      doc: `https://docs.google.com/document/d/${DOCS[r]}/edit`,
    };
    if (value) fs.writeFileSync(path.join(outDir, r + '.json'), JSON.stringify(value, null, 2) + '\n');
  }
  fs.writeFileSync(path.join(outDir, 'status.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  console.log('저장: ' + outDir);
  if (!Object.values(summary.roles).every((x) => x.fresh)) process.exitCode = 3;
}

// agy-login.cjs(10-22)가 같은 주소 읽기·SSH 신원을 쓴다 — 바로 실행할 때만 읽기를 돈다.
module.exports = { currentAddress, KEY, KNOWN, ALIAS, NODE };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
