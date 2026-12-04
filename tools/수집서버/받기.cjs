#!/usr/bin/env node
'use strict';
/* 수집 서버 받기(2026-12-03, docs/수집서버_24시간_설계.md 6-11).
 * 예비 노드(synk-company-2) 수집 서버의 exports/에서 PC가 아직 받지 않은 파일만 읽어 와, 지금 PC 일이 읽는 자리에 둔다.
 *
 * 읽기 전용: scan-read.cjs처럼 GCE API로 예비 노드의 지금 주소를 읽고, 고정한 호스트 키로 synk 사용자에 SSH로 붙어
 * python3 -I -로 목록과 본문만 읽는다. sudo를 쓰지 않고 서버에는 아무것도 쓰지 않는다(exports/는 누구나 읽을 수 있다).
 *
 *   node tools/수집서버/받기.cjs           받기
 *   node tools/수집서버/받기.cjs --확인    받을 것만 보이고 받지 않는다(상태 파일도 쓰지 않는다)
 *
 * 자리:
 *   exports/contest/report-<YYYYMMDD-HHmm>-server-<누가>[-n].json → <공모 지도 보관함>/그록공모전/report-<본문 sha256>.json
 *     (공모 지도의 보고서 읽기(grok-contests.cjs)가 report-<64자 16진>.json만 읽는다. 같은 본문은 같은 이름이라 두 번 들어가지 않는다.
 *      보관함: SYNK_GRANTS_DIR 또는 ~/Documents/SYNK-보관함/지원사업, tools/수집/공모찾기.js와 같은 곳)
 *   exports/info/<YYYY-MM-DD>/<이름>.md    → <PATH 뿌리>/<YYYY-MM-DD>/서버_<이름>.md
 *     (SYNK_PATH_REFRESH_ROOT 또는 <공용 작업본>/.tmp/path자료, tools/path자료/와 같은 곳)
 *   exports/content/<YYYY-MM-DD>/<이름>.md → <수요스캔 뿌리>/<YYYY-MM-DD>/서버_<이름>.md
 *     (SYNK_SCAN_ROOT 또는 <공용 작업본>/.tmp/수요스캔, tools/수요스캔/과 같은 곳)
 *   exports/benchmark/<YYYY-MM-DD>/오리진-<순번6>-<해시12>.(json|md) → <오리진 뿌리>/<YYYY-MM-DD>/<같은 이름>
 *     (SYNK_ORIGIN_SERVER_COLLECT_DIR 또는 <공용 작업본>/.tmp/오리진/수집서버, tools/오리진수집연계.js가 읽는 곳. json은 스냅샷 검사기를, md는 첫 줄의 순번 · 해시 표식을 통과해야 둔다)
 *   exports/benchmark/의 다른 이름과 그 밖은 받지 않는다(워크스페이스에만 간다).
 * 함께 도는 동안 PC 결과를 덮지 않게 글 이름 앞에 서버_를 붙인다(이미 붙어 있으면 그대로).
 * 같은 이름이 있으면 덮지 않는다: 크기와 sha256이 같으면 「이미있음」, 다르면 꼴틀림(EXISTS_DIFFERENT)으로 알린다.
 * 파일은 임시 이름에 다 쓴 뒤에만 제 이름을 붙인다(하드 링크, 안 되는 곳은 이름 바꾸기). 공모 보고서는 넣기 전에 grok-contests.cjs의
 * 보고서 읽기로 꼴을 검사하고, 틀리면 넣지 않고 알린다.
 * 받은 목록: <공용 작업본>/.tmp/수집서버/받기상태.json. 한 번에 16MB(파일 하나 4MB)까지 받고 나머지는 다음 회차에 받는다.
 * 꼴이 틀린 파일은 받은 목록에 「꼴틀림」으로 적어 한 번만 알린다. 서버 쪽을 고친 뒤 같은 파일을 다시 받으려면 그 줄을 지운다.
 * 끝 코드: 0 성공(받을 것 없음 포함), 2 서버에 못 붙음, 3 꼴이 틀린 파일 있음(그 파일만 빼고 나머지는 받는다), 1 그 밖의 실패.
 * 필요: ~/.ssh/synk_company_20261008, ~/.ssh/known_hosts_synk_argon(별칭 synk-argon-standby), tools/모델정책.js의 Vertex 자격(GCE 읽기),
 *       이 PC의 공인 IP가 회사 서버 SSH 허용 목록에 있을 것.
 * 시험: node --test tests/수집서버_받기.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { acquireLock, atomicJson } = require('../lib/backup-primitives.cjs');
const { 공용작업본 } = require('../lib/공용작업본.js');
const 그록 = require('../lib/grok-contests.cjs');
const { 스냅샷파일식, 스냅샷표식, 오리진스냅샷검사 } = require('../lib/오리진스냅샷.cjs');

const 저장소 = path.resolve(__dirname, '..', '..');
const 기본 = Object.freeze({
  원격뿌리: '/srv/synk-collect/exports',
  사용자: 'synk',
  원격명령: 'python3 -I -',
  상한바이트: 16 * 1024 * 1024,
  파일상한: 4 * 1024 * 1024,
  시한ms: 240000,
});
const 목록상한 = 20000;
const 공모이름 = /^report-(\d{8})-(\d{4})-server-([a-z]{2,10})(?:-([2-9]|[1-9]\d{1,2}))?\.json$/;
const 글이름 = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,150}\.md$/u;
const AI판정 = ['allowed', 'conditional', 'prohibited', 'unconfirmed'];

class 받기오류 extends Error {
  constructor(code, 연결 = false) { super(code); this.연결 = 연결; }
}
const need = (ok, code, 연결 = false) => { if (!ok) throw new 받기오류(code, 연결); };
const 코드만 = (e) => { const 첫 = String(e?.message || '').split(/\s/)[0]; return /^[A-Z][A-Z0-9_]{1,80}$/.test(첫) ? 첫 : 'FAILED'; };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// 서버에서 도는 읽기 전용 원문. 목록(list)은 contest/(한 겹)와 benchmark/ · info/ · content/(날짜 폴더 두 겹)의 이름 · 종류 · 크기만,
// 본문(read)은 고른 파일만 base64로 돌려준다. 링크는 따라가지 않고, 점 이름과 쓰는 중인 임시 이름은 건너뛴다. 출력은 ASCII JSON 한 덩이다.
const 원격틀 = String.raw`import base64, hashlib, json, os, stat, sys
P = json.loads(base64.b64decode('__PAYLOAD__').decode('utf-8'))
ROOT = P['root']
KINDS = {'benchmark': 2, 'contest': 1, 'content': 2, 'info': 2}
MAX_ENTRIES = 20000
FLAGS = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0) | getattr(os, 'O_BINARY', 0)


def kind(path):
    s = os.lstat(path)
    if stat.S_ISLNK(s.st_mode):
        return 'link', s
    if stat.S_ISDIR(s.st_mode):
        return 'folder', s
    if stat.S_ISREG(s.st_mode):
        return 'file', s
    return 'other', s


def hidden(name):
    return name.startswith('.') or name.endswith(('.tmp', '.part', '~'))


def listing():
    try:
        top, _ = kind(ROOT)
    except FileNotFoundError:
        return {'present': False, 'entries': []}
    if top != 'folder':
        raise RuntimeError('EXPORTS_NOT_FOLDER')
    entries = []

    def walk(parts, depth):
        here = os.path.join(ROOT, *parts)
        for name in sorted(os.listdir(here)):
            if hidden(name):
                continue
            try:
                what, s = kind(os.path.join(here, name))
            except FileNotFoundError:
                continue
            if what == 'folder' and depth > 1:
                walk(parts + [name], depth - 1)
                continue
            entries.append({'rel': '/'.join(parts + [name]), 'type': what, 'size': s.st_size if what == 'file' else 0})
            if len(entries) > MAX_ENTRIES:
                raise RuntimeError('TOO_MANY_ENTRIES')

    for name in sorted(KINDS):
        try:
            what, _ = kind(os.path.join(ROOT, name))
        except FileNotFoundError:
            continue
        if what == 'folder':
            walk([name], KINDS[name])
        else:
            entries.append({'rel': name, 'type': what, 'size': 0})
    return {'present': True, 'entries': entries}


def read_one(rel, budget):
    parts = rel.split('/') if isinstance(rel, str) else []
    if not parts or parts[0] not in KINDS or len(parts) != KINDS[parts[0]] + 1 or any(
            part in ('', '.', '..') or '\\' in part or '\x00' in part or hidden(part) for part in parts):
        return {'rel': rel, 'error': 'BAD_PATH'}
    here = ROOT
    for part in parts[:-1]:
        here = os.path.join(here, part)
        try:
            what, _ = kind(here)
        except FileNotFoundError:
            return {'rel': rel, 'error': 'GONE'}
        if what != 'folder':
            return {'rel': rel, 'error': 'LINK' if what == 'link' else 'NOT_FOLDER'}
    path = os.path.join(here, parts[-1])
    try:
        what, before = kind(path)
    except FileNotFoundError:
        return {'rel': rel, 'error': 'GONE'}
    if what != 'file':
        return {'rel': rel, 'error': 'LINK' if what == 'link' else 'NOT_REGULAR'}
    if before.st_size > P['fileLimit']:
        return {'rel': rel, 'error': 'TOO_LARGE'}
    if before.st_size > budget:
        return {'rel': rel, 'error': 'OVER_CAP'}
    try:
        fd = os.open(path, FLAGS)
    except FileNotFoundError:
        return {'rel': rel, 'error': 'GONE'}
    except OSError:
        return {'rel': rel, 'error': 'UNREADABLE'}
    try:
        s = os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or (s.st_ino, s.st_dev) != (before.st_ino, before.st_dev):
            return {'rel': rel, 'error': 'CHANGED'}
        blocks, size = [], 0
        while True:
            block = os.read(fd, 1 << 20)
            if not block:
                break
            size += len(block)
            if size > P['fileLimit'] or size > budget:
                return {'rel': rel, 'error': 'CHANGED'}
            blocks.append(block)
    finally:
        os.close(fd)
    data = b''.join(blocks)
    if len(data) != s.st_size:
        return {'rel': rel, 'error': 'CHANGED'}
    return {'rel': rel, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'body': base64.b64encode(data).decode('ascii')}


def main():
    if P.get('mode') == 'list':
        out = listing()
    elif P.get('mode') == 'read':
        budget, files = int(P['cap']), []
        for rel in P['rels'][:MAX_ENTRIES]:
            row = read_one(rel, budget)
            budget -= row.get('size', 0)
            files.append(row)
        out = {'files': files}
    else:
        raise RuntimeError('USAGE')
    sys.stdout.write(json.dumps(out))


try:
    main()
except Exception as error:  # only a code leaves the server
    text = str(error)
    sys.stdout.write(json.dumps({'error': text if text.replace('_', '').isalnum() and text.isupper() else 'REMOTE_FAILED'}))
`;

/** 서버로 보내는 파이썬 원문 — 짐(JSON)은 base64로 한 번만 들어간다. */
function 원격원문(짐) {
  return 원격틀.replace('__PAYLOAD__', Buffer.from(JSON.stringify(짐), 'utf8').toString('base64'));
}

function 인자읽기(argv) {
  if (argv.length === 0) return { 확인: false };
  if (argv.length === 1 && argv[0] === '--확인') return { 확인: true };
  throw new 받기오류('USAGE');
}

function 설정(옵션 = {}) {
  const 작업본 = 공용작업본(저장소);
  const 신원 = () => require('../argon-schedules/scan-read.cjs');
  const c = {
    확인: 옵션.확인 === true,
    상태파일: 옵션.상태파일 || path.join(작업본, '.tmp', '수집서버', '받기상태.json'),
    공모폴더: 옵션.공모폴더 || process.env.SYNK_GRANTS_DIR || path.join(os.homedir(), 'Documents', 'SYNK-보관함', '지원사업'),
    path뿌리: 옵션.path뿌리 || process.env.SYNK_PATH_REFRESH_ROOT || path.join(작업본, '.tmp', 'path자료'),
    수요뿌리: 옵션.수요뿌리 || process.env.SYNK_SCAN_ROOT || path.join(작업본, '.tmp', '수요스캔'),
    오리진뿌리: 옵션.오리진뿌리 || process.env.SYNK_ORIGIN_SERVER_COLLECT_DIR || path.join(작업본, '.tmp', '오리진', '수집서버'),
    원격뿌리: 옵션.원격뿌리 || 기본.원격뿌리,
    상한바이트: 옵션.상한바이트 ?? 기본.상한바이트,
    파일상한: 옵션.파일상한 ?? 기본.파일상한,
    시한ms: 옵션.시한ms ?? 기본.시한ms,
    주소: 옵션.주소 || (() => 신원().currentAddress()),
    ssh: 옵션.ssh || { 명령: 'ssh', 앞인자: [] },
    열쇠: 옵션.열쇠 || 신원().KEY,
    알려진: 옵션.알려진 || 신원().KNOWN,
    별칭: 옵션.별칭 || 신원().ALIAS,
  };
  need(Number.isSafeInteger(c.상한바이트) && c.상한바이트 > 0 && Number.isSafeInteger(c.파일상한) && c.파일상한 > 0 && c.파일상한 <= c.상한바이트, 'LIMIT_INVALID');
  return c;
}

/** SSH로 원격 원문 하나를 돌려 JSON을 받는다. 붙지 못하거나 답이 꼴이 아니면 연결 오류(끝 코드 2). */
function 원격(c, 주소, 짐) {
  for (const f of [c.열쇠, c.알려진]) need(fs.existsSync(f), 'SSH_FILE_MISSING', true);
  const 인자 = [...(c.ssh.앞인자 || []), '-i', c.열쇠, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'UserKnownHostsFile=' + c.알려진.replaceAll('\\', '/'), '-o', 'HostKeyAlias=' + c.별칭, '-o', 'CheckHostIP=no',
    '-o', 'ConnectTimeout=10', `${기본.사용자}@${주소}`, 기본.원격명령];
  const p = spawnSync(c.ssh.명령, 인자, {
    input: 원격원문(짐), encoding: 'utf8', timeout: c.시한ms, windowsHide: true,
    maxBuffer: Math.ceil(c.상한바이트 * 1.4) + 8 * 1024 * 1024,
  });
  need(!p.error, 'SSH_START_FAILED', true);
  need(p.status === 0, p.status === 255 ? 'SSH_FAILED' : 'REMOTE_EXIT_' + (Number.isInteger(p.status) ? p.status : 'SIGNAL'), true);
  let v;
  try { v = JSON.parse(p.stdout); } catch { throw new 받기오류('REMOTE_OUTPUT_INVALID', true); }
  need(v && typeof v === 'object' && !Array.isArray(v), 'REMOTE_OUTPUT_INVALID', true);
  need(v.error === undefined, /^[A-Z][A-Z0-9_]{1,60}$/.test(String(v.error)) ? v.error : 'REMOTE_FAILED');
  return v;
}

function 목록검사(v) {
  need(typeof v.present === 'boolean' && Array.isArray(v.entries) && v.entries.length <= 목록상한 + 1, 'REMOTE_OUTPUT_INVALID', true);
  for (const e of v.entries) {
    need(e && typeof e.rel === 'string' && e.rel.length > 0 && e.rel.length <= 600 && !/[\\\0]/.test(e.rel) &&
      ['file', 'folder', 'link', 'other'].includes(e.type) && Number.isSafeInteger(e.size) && e.size >= 0, 'REMOTE_OUTPUT_INVALID', true);
  }
  return v;
}

function 날인가(y, m, d) {
  const t = new Date(Date.UTC(+y, +m - 1, +d));
  return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d;
}

/**
 * 서버 경로 하나 → 칸과 PC 자리. 받지 않는 칸은 { 안받음 }, 꼴이 틀리면 { 틀림: 까닭 }. 서버 이름은 검사한 뒤에만 PC 경로에 쓴다.
 * 공모 보고서는 PC 이름이 본문의 sha256이라 본문을 받은 뒤에 정한다(자리 대신 폴더, 공모자리).
 */
function 자리정하기(rel, c) {
  const parts = rel.split('/');
  const 칸 = parts[0];
  if (칸 === 'contest') {
    if (parts.length !== 2) return { 틀림: 'PLACE' };
    const m = 공모이름.exec(parts[1]);
    if (!m || !날인가(m[1].slice(0, 4), m[1].slice(4, 6), m[1].slice(6)) || +m[2].slice(0, 2) > 23 || +m[2].slice(2) > 59) return { 틀림: 'NAME' };
    return { 칸, 이름: parts[1], 폴더: path.join(c.공모폴더, '그록공모전') };
  }
  if (칸 === 'info' || 칸 === 'content') {
    if (parts.length !== 3) return { 틀림: 'PLACE' };
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts[1]);
    if (!d || !날인가(d[1], d[2], d[3])) return { 틀림: 'DATE_FOLDER' };
    if (!글이름.test(parts[2])) return { 틀림: 'NAME' };
    const 이름 = parts[2].startsWith('서버_') ? parts[2] : '서버_' + parts[2];
    return { 칸, 이름, 자리: path.join(칸 === 'info' ? c.path뿌리 : c.수요뿌리, parts[1], 이름) };
  }
  if (칸 === 'benchmark') {
    if (parts.length === 1) return { 틀림: 'PLACE' }; // 칸 자체가 폴더가 아니다(링크 등)
    const m = parts.length === 3 ? 스냅샷파일식.exec(parts[2]) : null;
    if (!m) return { 안받음: true }; // 다른 벤치마킹 파일은 알리지 않고 지나간다
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts[1]);
    if (!d || !날인가(d[1], d[2], d[3])) return { 틀림: 'DATE_FOLDER' };
    return { 칸, 이름: parts[2], 순번: m[1], 해시12: m[2], 꼴: m[3], 자리: path.join(c.오리진뿌리, parts[1], parts[2]) };
  }
  return { 안받음: true };
}

/** 공모 보고서의 PC 자리: 공모 지도가 읽는 이름 꼴 report-<본문 sha256>.json. */
const 공모자리 = (폴더, 해시) => path.join(폴더, `report-${해시}.json`);

/** PATH · 콘텐츠 글: 비어 있지 않은 UTF-8 글. */
function 글검사(buf) {
  if (!buf.length) return 'EMPTY';
  if (buf.includes(0)) return 'BINARY';
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return 'NOT_UTF8'; }
  return null;
}

/**
 * 공모 보고서: 임시 보관함에 넣고 grok-contests.cjs의 보고서읽기로 읽어 본다(지금 PC가 읽는 길 그대로). 더해서 공모 지도 갱신의
 * 합치기 · 정렬이 기대는 칸도 본다 — reportId가 회차 꼴이어야 회차시각이 숫자가 되고(아니면 importedAt으로 비교하다 멈춘다),
 * 항목의 ai.status · deadline · deliverables.items가 있어야 갱신이 멈추지 않는다.
 */
function 공모검사(buf) {
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return 'NOT_UTF8'; }
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-receive-'));
  try {
    fs.mkdirSync(path.join(임시, '그록공모전'));
    fs.writeFileSync(path.join(임시, '그록공모전', 'report-' + sha256(buf) + '.json'), buf);
    let 읽음;
    try { 읽음 = 그록.보고서읽기(임시); } catch { return 'REPORT_INVALID'; }
    if (읽음.length !== 1) return 'REPORT_INVALID';
    const r = 읽음[0];
    if (!/^\d{4}-\d{2}-\d{2}_\d{4}(?:-[a-z]{2,10})?$/.test(r.reportId) || !Number.isFinite(그록.회차시각(r))) return 'REPORT_ID';
    for (const item of r.items) {
      if (!item.ai || typeof item.ai !== 'object' || !AI판정.includes(item.ai.status)) return 'ITEM_AI';
      if (!item.deadline || typeof item.deadline !== 'object' || typeof (item.deadline.date ?? '') !== 'string') return 'ITEM_DEADLINE';
      if (!item.deliverables || typeof item.deliverables !== 'object' || !Array.isArray(item.deliverables.items)) return 'ITEM_DELIVERABLES';
    }
    return null;
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
  }
}

/** 오리진 스냅샷: 서버가 쓴 것과 같은 검사기로 꼴 · 순번 · 내용 해시를 다시 본다. */
const 오리진검사 = (buf, 해시12, 순번) => 오리진스냅샷검사(buf, 해시12, 순번).까닭;

/** 오리진 요약(.md): 글 검사에 더해, 첫 줄의 표식이 파일 이름의 순번 · 해시와 같아야 한다. */
function 오리진글검사(buf, 해시12, 순번) {
  const 까닭 = 글검사(buf);
  if (까닭) return 까닭;
  return buf.toString('utf8').split(/\r?\n/, 1)[0] === 스냅샷표식(순번, 해시12) ? null : 'MARKER';
}

/** 칸마다 본문을 보는 법 → 까닭 글이나 null(괜찮음). */
const 검사표 = Object.freeze({
  contest: (buf) => 공모검사(buf),
  info: (buf) => 글검사(buf),
  content: (buf) => 글검사(buf),
  benchmark: (buf, f) => (f.꼴 === 'json' ? 오리진검사(buf, f.해시12, f.순번) : 오리진글검사(buf, f.해시12, f.순번)),
});

const 칸차례 = ['contest', 'info', 'content', 'benchmark'];
/** 받는 차례: 칸 우선순위, 벤치마킹 안에서는 새 순번 먼저, 그 밖에는 이름 차례. */
const 받는차례 = (a, b) => 칸차례.indexOf(a.칸) - 칸차례.indexOf(b.칸) || (a.칸 === 'benchmark' ? Number(b.순번) - Number(a.순번) : 0) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0);

/** PC 자리에 있는 것의 크기: 없으면 null, 일반 파일이 아니면 -1. */
function 있는크기(file) {
  try { const s = fs.lstatSync(file); return s.isFile() ? s.size : -1; } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

/** 자리에 있는 것이 buf와 같은 파일인가: 없으면 null, 크기와 sha256이 같으면 true, 아니면 false. */
function 같은가(자리, buf) {
  const 크기 = 있는크기(자리);
  if (크기 === null) return null;
  return 크기 === buf.length && sha256(fs.readFileSync(자리)) === sha256(buf);
}

/**
 * 같은 이름이 없을 때만 둔다(덮지 않는다) → 받음 | 이미있음(크기와 sha256이 같다) | 다름. 임시 이름에 다 쓴 뒤에만 제 이름을 붙여,
 * 쓰다 멈추거나 자리가 모자라도 제 이름에 반쯤 쓴 파일이 남지 않는다. 하드 링크가 안 되는 곳은 이름 바꾸기로 붙인다.
 */
function 넣기(자리, buf) {
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  const 있음 = 같은가(자리, buf);
  if (있음 !== null) return 있음 ? '이미있음' : '다름';
  const 임시 = path.join(path.dirname(자리), `.받기-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(임시, buf, { flag: 'wx' });
    try {
      fs.linkSync(임시, 자리);
    } catch (e) {
      if (e.code === 'EEXIST') return 같은가(자리, buf) ? '이미있음' : '다름';
      if (!['EPERM', 'ENOTSUP', 'EXDEV', 'ENOSYS', 'EINVAL'].includes(e.code)) throw e;
      // 이름 바꾸기는 같은 이름을 덮으므로, 바로 앞에서 생긴 같은 이름은 한 번 더 보고 덮지 않는다.
      const 그새 = 같은가(자리, buf);
      if (그새 !== null) return 그새 ? '이미있음' : '다름';
      fs.renameSync(임시, 자리);
    }
    return '받음';
  } finally {
    fs.rmSync(임시, { force: true });
  }
}

function 상태읽기(file) {
  let v;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return { schemaVersion: 1, received: {} };
    throw new 받기오류('STATE_BROKEN');
  }
  need(v && v.schemaVersion === 1 && v.received && typeof v.received === 'object' && !Array.isArray(v.received), 'STATE_BROKEN');
  return v;
}

/**
 * 받기 한 번 → { 코드, 요약, 알림 }. 옵션은 시험이 바꿔 끼운다:
 * 확인 · 상태파일 · 공모폴더 · path뿌리 · 수요뿌리 · 오리진뿌리 · 원격뿌리 · 상한바이트 · 파일상한 · 시한ms · 주소(async () => IPv4) · ssh { 명령, 앞인자 } · 열쇠 · 알려진 · 별칭.
 */
async function 받기(옵션 = {}) {
  const c = 설정(옵션);
  const 요약 = { 확인: c.확인, 받음: [], 이미있음: [], 꼴틀림: [], 다음에: 0, 바뀜: [] };
  const 알림 = [];
  const 끝 = (코드) => ({ 코드, 요약, 알림 });
  let 풀기 = null;
  if (!c.확인) {
    풀기 = acquireLock(c.상태파일 + '.lock');
    if (!풀기) { 알림.push('다른 받기가 돌고 있어 이번에는 받지 않았습니다.'); return 끝(1); }
  }
  try {
    const 상태 = 상태읽기(c.상태파일);
    const 지금 = new Date().toISOString();
    let 주소;
    try {
      주소 = await c.주소();
      need(/^\d{1,3}(\.\d{1,3}){3}$/.test(String(주소)), 'ADDRESS_INVALID', true);
    } catch (e) {
      알림.push(`예비 노드 주소를 읽지 못했습니다(${코드만(e)}). Vertex 자격과 GCE 읽기 권한을 봅니다.`);
      return 끝(2);
    }
    let 목록;
    try {
      목록 = 목록검사(원격(c, 주소, { mode: 'list', root: c.원격뿌리 }));
    } catch (e) {
      if (!(e instanceof 받기오류)) throw e;
      알림.push(e.연결 ? `예비 노드에 붙지 못했습니다(${e.message}). 이 PC의 공인 IP가 서버 SSH 허용 목록에 있는지, 열쇠와 호스트 키 파일이 있는지 봅니다.`
        : `수집 서버 내보내기를 읽지 못했습니다(${e.message}).`);
      return 끝(e.연결 ? 2 : 1);
    }
    if (!목록.present) { 요약.없음 = true; return 끝(0); }

    const 틀림 = [], 새것 = [], 남은rel = new Set();
    for (const e of 목록.entries) {
      남은rel.add(e.rel);
      if (Object.hasOwn(상태.received, e.rel)) continue;
      const 곳 = 자리정하기(e.rel, c);
      if (곳.안받음) continue;
      if (e.type !== 'file') { 틀림.push({ rel: e.rel, 까닭: e.type === 'link' ? 'LINK' : 'NOT_FILE' }); continue; }
      if (곳.틀림) { 틀림.push({ rel: e.rel, 까닭: 곳.틀림 }); continue; }
      if (e.size > c.파일상한) { 틀림.push({ rel: e.rel, 까닭: 'TOO_LARGE' }); continue; }
      // 같은 이름이 이미 있으면 크기부터 견준다: 다르면 다른 파일이라 덮지 않고 알린다. 같으면 본문을 받아 sha256까지 견준다(넣기).
      const 있는것 = 곳.자리 ? 있는크기(곳.자리) : null;
      if (있는것 !== null && 있는것 !== e.size) { 틀림.push({ rel: e.rel, 까닭: 'EXISTS_DIFFERENT' }); continue; }
      새것.push({ ...e, ...곳 });
    }
    // 한 번에 받는 상한 — 칸 차례(공모 → 정보 → 콘텐츠 → 벤치마킹)로 담고, 넘치는 첫 파일부터는 다음 회차로 미룬다
    // (파일 하나는 늘 상한 안이라 밀리기만 하지 않는다). 쌓인 벤치마킹이 공모 보고서를 밀어내지 못하고, 벤치마킹은 새 순번부터 받는다.
    const 고름 = [];
    let 합 = 0;
    for (const f of 새것.sort(받는차례)) {
      if (합 + f.size > c.상한바이트) break;
      합 += f.size;
      고름.push(f);
    }
    요약.다음에 = 새것.length - 고름.length;

    if (c.확인) {
      요약.받을것 = 고름.map((f) => ({ rel: f.rel, 자리: f.자리 || f.폴더, 크기: f.size }));
      요약.꼴틀림 = 틀림;
      if (틀림.length) 알림.push(`꼴이 틀린 파일 ${틀림.length}개가 있습니다: ${틀림.map((x) => `${x.rel}(${x.까닭})`).join(', ')}`);
      return 끝(틀림.length ? 3 : 0);
    }

    // 서버에서 지운 파일은 받은 목록에서도 뺀다(내보내기는 90일 보관). 다시 나타나도 같은 이름이 있어 덮지 않는다.
    for (const rel of Object.keys(상태.received)) if (!남은rel.has(rel)) delete 상태.received[rel];
    let 끝남 = false;
    try {
      if (고름.length) {
        let 본문;
        try {
          본문 = 원격(c, 주소, { mode: 'read', root: c.원격뿌리, rels: 고름.map((f) => f.rel), fileLimit: c.파일상한, cap: c.상한바이트 });
          need(Array.isArray(본문.files), 'REMOTE_OUTPUT_INVALID', true);
        } catch (e) {
          if (!(e instanceof 받기오류)) throw e;
          알림.push(e.연결 ? `예비 노드에서 본문을 읽지 못했습니다(${e.message}).` : `수집 서버 내보내기를 읽지 못했습니다(${e.message}).`);
          return 끝(e.연결 ? 2 : 1);
        }
        const 받은것 = new Map(본문.files.filter((x) => x && typeof x.rel === 'string').map((x) => [x.rel, x]));
        for (const f of 고름) {
          const got = 받은것.get(f.rel);
          if (!got || ['GONE', 'CHANGED', 'OVER_CAP'].includes(got.error)) { 요약.바뀜.push(f.rel); continue; }
          if (got.error) { 틀림.push({ rel: f.rel, 까닭: /^[A-Z_]{2,40}$/.test(got.error) ? got.error : 'UNREADABLE' }); continue; }
          const buf = typeof got.body === 'string' ? Buffer.from(got.body, 'base64') : Buffer.alloc(0);
          const 해시 = sha256(buf);
          if (buf.length !== got.size || buf.length > c.파일상한 || 해시 !== got.sha256) { 요약.바뀜.push(f.rel); continue; }
          const 까닭 = 검사표[f.칸](buf, f);
          if (까닭) { 틀림.push({ rel: f.rel, 까닭 }); continue; }
          const 자리 = f.칸 === 'contest' ? 공모자리(f.폴더, 해시) : f.자리;
          const 결과 = 넣기(자리, buf);
          if (결과 === '다름') { 틀림.push({ rel: f.rel, 까닭: 'EXISTS_DIFFERENT' }); continue; }
          상태.received[f.rel] = { 결과, 자리, 크기: buf.length, sha256: 해시, 때: 지금 };
          (결과 === '받음' ? 요약.받음 : 요약.이미있음).push({ rel: f.rel, 자리 });
        }
      }
      // 꼴이 틀린 파일은 한 번만 알린다 — 받은 목록에 적어 다음 회차에 다시 받지 않는다.
      for (const x of 틀림) 상태.received[x.rel] = { 결과: '꼴틀림', 까닭: x.까닭, 때: 지금 };
      요약.꼴틀림 = 틀림;
      끝남 = true;
    } finally {
      if (끝남 || 요약.받음.length || 요약.이미있음.length) atomicJson(c.상태파일, { ...상태, updatedAt: new Date().toISOString() });
    }
    if (틀림.length) {
      알림.push(`꼴이 틀린 파일 ${틀림.length}개는 넣지 않았습니다: ${틀림.map((x) => `${x.rel}(${x.까닭})`).join(', ')}`);
      return 끝(3);
    }
    return 끝(0);
  } finally {
    if (풀기) 풀기();
  }
}

async function main(argv = process.argv.slice(2)) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch {
    console.error('쓰임: node tools/수집서버/받기.cjs [--확인]');
    return 1;
  }
  const r = await 받기(옵션);
  console.log(JSON.stringify(r.요약, null, 2));
  for (const line of r.알림) console.error(line);
  return r.코드;
}

module.exports = { 받기, 원격원문, 인자읽기, 자리정하기, 공모검사, 글검사, 오리진검사, 오리진글검사, 받는차례, 넣기, 기본 };
if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`받기 실패(${코드만(e)})`); process.exitCode = 1; });
}
