#!/usr/bin/env node
'use strict';
/* 수집 서버 받기(2026-12-03, docs/수집서버_24시간_설계.md 6-11).
 * 자동화 노드 synk-auto-1(옛 예비 노드 synk-company-2에서 2026-12-04 이전) 수집 서버의 exports/에서 PC 일이 읽는 자리에 아직 없는 파일만 읽어 와 그 자리에 둔다.
 *
 * 읽기 전용: scan-read.cjs의 currentAddress()로 synk-auto-1의 지금 주소를 정본(프로젝트 · 이름 · 영역 · 인스턴스 id · 고정 IP)과 대조해 읽고, 고정한 호스트 키로 synk 사용자에 SSH로 붙어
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
 *   exports/radio/<YYYY-MM-DD>/<이름>.md · .json → <라디오 뿌리>/<YYYY-MM-DD>/서버_<이름>.md · .json
 *     (SYNK_RADIO_ROOT 또는 <공용 작업본>/.tmp/라디오소재. synkbrief 롱폼 라디오 소재라 수요 · 초보 판단 자료와 섞지 않는다, 12-04.
 *      .json은 synk-collect-radio/v1이고 answer가 카드스키마.json 꼴이라 PC 라디오 제작이 같은 스키마로 검사한다)
 *   exports/radar/<YYYY-MM-DD>/<이름>.md · .json → <레이더 뿌리>/<YYYY-MM-DD>/서버_<이름>.md · .json
 *     (SYNK_RADAR_ROOT 또는 <공용 작업본>/.tmp/레이더. PULSE 수주 브리프 · 엔진 속보, 12-07. .json은 synk-collect-radar/v1이고
 *      tools/레이더후속처리.js가 읽어 영문 제안 초안과 공식 속보 큐를 만든다)
 *   exports/benchmark/<YYYY-MM-DD>/오리진-<순번6>-<해시12>.(json|md) → <오리진 뿌리>/<YYYY-MM-DD>/<같은 이름>
 *     (SYNK_ORIGIN_SERVER_COLLECT_DIR 또는 <공용 작업본>/.tmp/오리진/수집서버, tools/오리진수집연계.js가 읽는 곳. json은 스냅샷 검사기(v1 옛 4키 · v2 6영문 키 모두 받는다)를, md는 첫 줄의 순번 · 해시 표식을 통과해야 둔다)
 *   exports/benchmark/의 다른 이름과 그 밖은 받지 않는다(워크스페이스에만 간다).
 * 함께 도는 동안 PC 결과를 덮지 않게 글 이름 앞에 서버_를 붙인다(이미 붙어 있으면 그대로).
 *
 * 판단: 회차마다 파일마다 서버 목록의 신원(크기 · 수정 시각)과 지금 PC 자리를 새로 보고, 할일()이 다섯 가지 가운데 하나로 정한다.
 * --확인도 같은 할일()을 쓴다. 지난 회차의 판단을 믿고 건너뛰는 일은 없다.
 *  - 끝: PC 자리에 서버 본문과 크기 · sha256이 같은 파일이 있다.
 *  - 받을 것: 자리가 비었다(처음이거나 보관함을 옮겼거나 PC에서 지웠다). 같은 크기의 파일이 있고 본문을 아직 모르면 받아 견준다.
 *  - 충돌: 자리에 다른 파일(또는 폴더 · 링크)이 있다. 덮지 않는다. 그 PC 쪽 지문(자리 · 꼴 · 크기, 크기가 서버 파일과 같으면 sha256도)이
 *    지난번에 알린 것과 다를 때만 알리고, 사람이 그 파일을 치우면 다음 회차가 받는다.
 *  - 꼴틀림: 서버 파일의 자리 · 이름 · 종류 · 크기나 본문 검사(공모 보고서는 grok-contests.cjs의 보고서 읽기, 글은 UTF-8)가 틀렸다.
 *    서버 신원이 그대로인 동안은 한 번만 알리고 본문도 다시 받지 않는다. 서버에서 고치면(수정 시각이 바뀜) 저절로 다시 본다.
 *  - 이번에 못 봄: PC 쪽 오류(다른 프로그램이 잡음 · 권한 · 폴더를 못 만듦 · 자리 모자람)로 그 파일 하나를 이번에 못 봤다. 다른 파일은
 *    그대로 받고, 같은 파일을 여섯 회차 연달아 못 보면 한 번 알린다(상한으로 미룬 회차는 세지 않고 건너뛴다). 밖으로 던지는 것은
 *    잠금 · 상태 파일 · 서버 연결 오류뿐이다.
 * 파일은 임시 이름에 다 쓴 뒤에 하드 링크로 제 이름을 붙인다. 하드 링크가 안 되는 곳은 같은 이름이 있으면 실패하는 배타 만들기로
 * 제 이름에 쓰고, 쓰다 실패하면 이 회차가 만든 그 파일을 지운다. 확인과 붙이기 사이에 다른 쪽이 만든 같은 이름도 덮지 않는다.
 * 받기 상태(<공용 작업본>/.tmp/수집서버/받기상태.json)는 판단이 아니라 캐시와 알림 지문, 받는 차례다: 서버 신원 → 본문 sha256 · 검사 결과
 * (공모 보고서는 PC 이름이 본문 해시라 이것으로 자리를 알고 본문을 매번 받지 않는다), 알린 충돌 · 꼴틀림의 지문, 연달아 못 본 회차 수와
 * 마지막으로 못 본 때, 상한으로 미룬 때(미룸). 지워도 잃는 것은 없다(본문을 다시 읽어 견주고, 서 있는 충돌 · 꼴틀림을 한 번 더 알린다).
 * 깨졌으면(캐시 칸의 꼴이 틀린 것 포함) 받기상태.json.깨짐-<때>로 비켜 두고 빈 상태로 이어 가며 한 번 알린다. 옛 판(schemaVersion 1,
 * 서버 수정 시각이 없는 받은 목록)은 캐시로 쓸 수 없어 버린다.
 * 받기는 한 번에 하나만 돈다: 상태 파일과 따로 둔 잠금(<공용 작업본>/.tmp/수집서버/받기.lock)을 잡지 못하면 받지 않는다.
 * 한 번에 16MB(파일 하나 4MB)까지 본문을 받고 나머지는 다음 회차에 받는다. 담는 차례는 지난 회차에 미룬 것, 새 것, PC 쪽 오류로 못 본 것
 * (가장 오래전에 해 본 것부터)이라, PC 쪽 오류가 이어지는 파일이 상한을 채워 다른 파일을 밀어내지 못한다. 같은 갈래 · 같은 때 안에서는
 * 공모 → 정보 → 콘텐츠 → 라디오 → 레이더 → 벤치마킹(새 순번 먼저) 차례다. 먼저 미룬 것이 상한을 채운 동안은 뒤에 온 공모 보고서도 몇 회차 기다린다.
 * PC 자리의 파일은 크기가 서버 파일과 같고 본문 해시를 알 때(캐시가 맞거나 본문을 받은 뒤)만, 서버 파일 하나에 한 번 해시해 견주므로
 * 한 회차에 읽는 PC 파일의 양은 서버 exports/의 받을 칸 파일 크기 합이 상한이다(내보내기 90일 보관, 수집 서버 전체 2GB 상한 안).
 * PC 일은 받은 파일을 서버 보관 90일 안에 지우거나 옮기지 않는다(지우거나 옮기면 다음 회차가 다시 받는다).
 * 끝 코드: 0 성공(새로 알릴 것 없음 — 서 있는 충돌 · 꼴틀림은 다시 알리지 않는다), 2 서버에 못 붙음,
 *          3 이번 회차에 새로 알린 것이 있음(그 파일만 빼고 나머지는 받는다), 1 그 밖의 실패(다른 받기가 도는 중 · 상태 파일 · 서버 쪽 오류).
 * 필요: ~/.ssh/synk_auto, ~/.ssh/known_hosts_synk_auto(별칭 synk-auto)와 그 옆 .id(고정한 인스턴스 id),
 *       unmet23 ~/.clasprc.json(clasp 자격, GCE 읽기). 고정은 node tools/자동화서버/노드.mjs --키고정.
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
let 원격고속엔진 = null;
try { 원격고속엔진 = require('../lib/원격고속엔진.cjs'); } catch { /* 부분 사본·미설치 시 기존 ssh 폴백 */ }

const 기본SSH표시 = Symbol('기본SSH');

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
const 상태판 = 2;
const 못봄알림 = 6; // 같은 파일을 이만큼 연달아 못 보면 한 번 알린다(30분 회차로 3시간)
const 공모이름 = /^report-(\d{8})-(\d{4})-server-([a-z]{2,10})(?:-([2-9]|[1-9]\d{1,2}))?\.json$/;
const 글이름 = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,150}\.md$/u;
const 라디오이름 = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,150}\.(?:md|json)$/u; // 라디오 소재는 md와 같은 이름의 카드 JSON(12-04)
const AI판정 = ['allowed', 'conditional', 'prohibited', 'unconfirmed'];
const 해시꼴 = /^[0-9a-f]{64}$/;
const 수정꼴 = /^-?\d{1,24}$/; // 서버 파일의 st_mtime_ns(나노초 정수)를 글로

class 받기오류 extends Error {
  constructor(code, 연결 = false) { super(code); this.연결 = 연결; }
}
const need = (ok, code, 연결 = false) => { if (!ok) throw new 받기오류(code, 연결); };
const 코드만 = (e) => { const 첫 = String(e?.message || '').split(/\s/)[0]; return /^[A-Z][A-Z0-9_]{1,80}$/.test(첫) ? 첫 : 'FAILED'; };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const 가져오기 = (맵, 열쇠) => (Object.hasOwn(맵, 열쇠) ? 맵[열쇠] : undefined);
const 맵인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 견줌 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** PC 쪽 파일 오류(그 파일 하나만 이번에 못 본다)인가: node가 붙이는 E… 코드다. 그 밖의 예외는 코드의 흠이라 위로 올린다. */
const PC오류인가 = (e) => typeof e?.code === 'string' && /^(?:E[A-Z0-9]+|UNKNOWN)$/.test(e.code);

// 서버에서 도는 읽기 전용 원문. 목록(list)은 contest/(한 겹)와 benchmark/ · info/ · content/ · radio/ · radar/(날짜 폴더 두 겹)의 이름 · 종류 · 크기 · 수정 시각만,
// 본문(read)은 고른 파일만 base64로 돌려준다. 링크는 따라가지 않고, 점 이름과 쓰는 중인 임시 이름은 건너뛴다. 출력은 ASCII JSON 한 덩이다.
// 수정 시각은 나노초 정수를 글로 준다. 본문은 읽기 앞뒤의 크기 · 수정 시각이 같을 때만 돌려준다(읽는 사이에 바뀌면 CHANGED).
const 원격틀 = String.raw`import base64, hashlib, json, os, stat, sys
P = json.loads(base64.b64decode('__PAYLOAD__').decode('utf-8'))
ROOT = P['root']
KINDS = {'benchmark': 2, 'contest': 1, 'content': 2, 'info': 2, 'radar': 2, 'radio': 2}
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

    def add(rel, what, s):
        entries.append({'rel': rel, 'type': what, 'size': s.st_size if what == 'file' else 0, 'mtime': str(s.st_mtime_ns)})
        if len(entries) > MAX_ENTRIES:
            raise RuntimeError('TOO_MANY_ENTRIES')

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
            add('/'.join(parts + [name]), what, s)

    for name in sorted(KINDS):
        try:
            what, s = kind(os.path.join(ROOT, name))
        except FileNotFoundError:
            continue
        if what == 'folder':
            walk([name], KINDS[name])
        else:
            add(name, what, s)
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
        after = os.fstat(fd)
    finally:
        os.close(fd)
    data = b''.join(blocks)
    if len(data) != s.st_size or (after.st_size, after.st_mtime_ns) != (s.st_size, s.st_mtime_ns):
        return {'rel': rel, 'error': 'CHANGED'}
    return {'rel': rel, 'size': len(data), 'mtime': str(s.st_mtime_ns), 'sha256': hashlib.sha256(data).hexdigest(),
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
    // 잠금은 상태 파일과 따로 하나다: 상태 파일을 달리 준 받기끼리도 같은 PC 자리에 함께 쓰지 않는다.
    잠금파일: 옵션.잠금파일 || path.join(작업본, '.tmp', '수집서버', '받기.lock'),
    공모폴더: 옵션.공모폴더 || process.env.SYNK_GRANTS_DIR || path.join(os.homedir(), 'Documents', 'SYNK-보관함', '지원사업'),
    path뿌리: 옵션.path뿌리 || process.env.SYNK_PATH_REFRESH_ROOT || path.join(작업본, '.tmp', 'path자료'),
    수요뿌리: 옵션.수요뿌리 || process.env.SYNK_SCAN_ROOT || path.join(작업본, '.tmp', '수요스캔'),
    라디오뿌리: 옵션.라디오뿌리 || process.env.SYNK_RADIO_ROOT || path.join(작업본, '.tmp', '라디오소재'),
    레이더뿌리: 옵션.레이더뿌리 || process.env.SYNK_RADAR_ROOT || path.join(작업본, '.tmp', '레이더'),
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
    [기본SSH표시]: !옵션.ssh,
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
  const 입력 = 원격원문(짐);
  const 최대버퍼 = Math.ceil(c.상한바이트 * 1.4) + 8 * 1024 * 1024;
  let p = null;
  // 시험에서 옵션.ssh를 주입하지 않은 기본 실제 SSH 경로에서만 Go 정적 바이너리를 우선 사용하고, 미설치·오류 시 기존 spawnSync로 안전 폴백한다.
  if (원격고속엔진 && c[기본SSH표시] && c.ssh.명령 === 'ssh' && !(c.ssh.앞인자 && c.ssh.앞인자.length)) {
    const r = 원격고속엔진.pullRpc({
      sshBin: c.ssh.명령, sshArgs: 인자, input: 입력, timeoutMs: c.시한ms,
      maxStdoutBytes: 최대버퍼, maxStderrBytes: 1024 * 1024,
      keyFile: c.열쇠, knownHostsFile: c.알려진,
    });
    if (r) {
      if (r.errorCode === 'SSH_FILE_MISSING') throw new 받기오류('SSH_FILE_MISSING', true);
      if (r.errorCode === 'SSH_ARGS_INVALID' || r.errorCode === 'SSH_START_FAILED' || r.errorCode === 'SSH_TIMEOUT' || r.errorCode === 'OUTPUT_LIMIT') {
        throw new 받기오류('SSH_START_FAILED', true);
      }
      p = { error: null, status: r.exitCode, stdout: r.stdout, stderr: r.stderr };
    }
  }
  if (!p) {
    p = spawnSync(c.ssh.명령, 인자, {
      input: 입력, encoding: 'utf8', timeout: c.시한ms, windowsHide: true,
      maxBuffer: 최대버퍼,
    });
  }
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
      ['file', 'folder', 'link', 'other'].includes(e.type) && Number.isSafeInteger(e.size) && e.size >= 0 &&
      typeof e.mtime === 'string' && 수정꼴.test(e.mtime), 'REMOTE_OUTPUT_INVALID', true);
  }
  return v;
}

function 날인가(y, m, d) {
  const t = new Date(Date.UTC(+y, +m - 1, +d));
  return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d;
}

/**
 * 서버 경로 하나 → 칸과 PC 자리. 받지 않는 칸은 { 안받음 }, 꼴이 틀리면 { 틀림: 까닭 }. 서버 이름은 검사한 뒤에만 PC 경로에 쓴다.
 * 공모 보고서는 PC 이름이 본문의 sha256이라 본문을 알아야 정한다(자리 대신 폴더, PC자리 · 공모자리).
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
  if (칸 === 'info' || 칸 === 'content' || 칸 === 'radio' || 칸 === 'radar') {
    if (parts.length !== 3) return { 틀림: 'PLACE' };
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts[1]);
    if (!d || !날인가(d[1], d[2], d[3])) return { 틀림: 'DATE_FOLDER' };
    if (!(칸 === 'radio' || 칸 === 'radar' ? 라디오이름 : 글이름).test(parts[2])) return { 틀림: 'NAME' };
    const 이름 = parts[2].startsWith('서버_') ? parts[2] : '서버_' + parts[2];
    return { 칸, 이름, 자리: path.join({ info: c.path뿌리, content: c.수요뿌리, radio: c.라디오뿌리, radar: c.레이더뿌리 }[칸], parts[1], 이름) };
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

/** 라디오 소재 JSON(12-04): UTF-8 글이고 synk-collect-radio/v1 꼴(answer.cards 배열)이어야 한다. 카드 하나하나의 꼴은 PC 라디오 제작이 카드스키마.json으로 본다. */
function 라디오검사(buf) {
  const 글틀림 = 글검사(buf);
  if (글틀림) return 글틀림;
  let v = null;
  try { v = JSON.parse(buf.toString('utf8')); } catch { return 'BAD_JSON'; }
  return v && typeof v === 'object' && v.schema === 'synk-collect-radio/v1' && v.answer && Array.isArray(v.answer.cards) ? null : 'BAD_JSON';
}

/** 레이더 JSON(12-07, PULSE 수주 · 엔진 속보): UTF-8 글이고 synk-collect-radar/v1 꼴(answer.cards 배열)이어야 한다. 카드 꼴은 PC 레이더 후속 처리가 본다. */
function 레이더검사(buf) {
  const 글틀림 = 글검사(buf);
  if (글틀림) return 글틀림;
  let v = null;
  try { v = JSON.parse(buf.toString('utf8')); } catch { return 'BAD_JSON'; }
  return v && typeof v === 'object' && v.schema === 'synk-collect-radar/v1' && v.answer && Array.isArray(v.answer.cards) ? null : 'BAD_JSON';
}

/**
 * 공모 보고서: 임시 보관함에 넣고 grok-contests.cjs의 보고서읽기로 읽어 본다(지금 PC가 읽는 길 그대로). 더해서 공모 지도 갱신의
 * 합치기 · 정렬이 기대는 칸도 본다 — reportId가 회차 꼴이어야 회차시각이 숫자가 되고(아니면 importedAt으로 비교하다 멈춘다),
 * 항목의 ai.status · deadline · deliverables.items가 있어야 갱신이 멈추지 않는다.
 * 임시 보관함을 쓰거나 읽는 PC 쪽 오류(자리 모자람 · 백신이 치움)는 꼴틀림이 아니라 던진다 — 받기가 그 파일을 「이번에 못 봄」으로 둔다.
 */
function 공모검사(buf) {
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return 'NOT_UTF8'; }
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-receive-'));
  try {
    fs.mkdirSync(path.join(임시, '그록공모전'));
    fs.writeFileSync(path.join(임시, '그록공모전', 'report-' + sha256(buf) + '.json'), buf);
    let 읽음;
    try { 읽음 = 그록.보고서읽기(임시); } catch (e) { if (PC오류인가(e)) throw e; return 'REPORT_INVALID'; }
    if (읽음.length === 0) throw Object.assign(new Error('임시 보관함의 보고서가 사라졌다'), { code: 'ENOENT' });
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

/** 칸마다 본문을 보는 법 → 까닭 글이나 null(괜찮음). 곳은 자리정하기()다. 라디오 칸은 카드 JSON(.json)과 글(.md)을 따로 본다. */
const 검사표 = Object.freeze({
  contest: (buf) => 공모검사(buf),
  info: (buf) => 글검사(buf),
  content: (buf) => 글검사(buf),
  radio: (buf, 곳) => (곳.이름.endsWith('.json') ? 라디오검사(buf) : 글검사(buf)),
  radar: (buf, 곳) => (곳.이름.endsWith('.json') ? 레이더검사(buf) : 글검사(buf)),
  benchmark: (buf, 곳) => (곳.꼴 === 'json' ? 오리진검사(buf, 곳.해시12, 곳.순번) : 오리진글검사(buf, 곳.해시12, 곳.순번)),
});

const 칸차례 = ['contest', 'info', 'content', 'radio', 'radar', 'benchmark'];
/** 같은 갈래(받을차례) 안에서 받는 차례: 칸 우선순위, 벤치마킹 안에서는 새 순번 먼저, 그 밖에는 이름 차례. 줄마다 칸 · 순번 · rel을 든다. */
const 받는차례 = (a, b) => 칸차례.indexOf(a.칸) - 칸차례.indexOf(b.칸) || (a.칸 === 'benchmark' ? Number(b.순번) - Number(a.순번) : 0) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0);

/** PC 파일을 끝까지 읽어 → { 크기, sha256 }(1MB씩, 크기는 읽은 바이트로 센다). */
function 파일해시(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const h = crypto.createHash('sha256'), 조각 = Buffer.allocUnsafe(1 << 20);
    let 크기 = 0;
    for (let n; (n = fs.readSync(fd, 조각, 0, 조각.length, null)) > 0;) { h.update(조각.subarray(0, n)); 크기 += n; }
    return { 크기, sha256: h.digest('hex') };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * PC 자리의 지금 모습 → { 꼴: '없음' } | { 꼴: '보통', 크기, sha256 } | { 꼴: '다른종류' }(폴더 · 링크 따위) | { 꼴: '못읽음', code }.
 * 링크는 따라가지 않는다. PC 쪽 오류는 던지지 않고 못읽음으로 돌려준다(그 파일만 이번에 못 본다).
 * 본문은 크기가 서버 파일(견줄크기)과 같을 때만 읽어 해시한다 — 크기가 다르면 같은 파일일 수 없어 sha256은 null이다.
 * 견줄크기가 null이면(서버 본문의 해시를 아직 모르는 목록 단계) 꼴과 크기만 보고 해시하지 않는다. 그때 할일()은 크기만 쓰고,
 * 본문을 받은 뒤에 한 번만 해시한다. 그래서 한 회차에 PC 파일 하나는 많아야 한 번 해시하고, 해시하는 PC 바이트는 서버 받을 칸
 * 파일 크기의 합을 넘지 않는다(사람이 자리에 큰 파일을 두어도 읽지 않는다).
 */
function PC상태읽기(자리, 견줄크기) {
  let s;
  try { s = fs.lstatSync(자리); } catch (e) {
    if (e.code === 'ENOENT') return { 꼴: '없음' };
    if (PC오류인가(e)) return { 꼴: '못읽음', code: e.code };
    throw e;
  }
  if (!s.isFile()) return { 꼴: '다른종류' };
  if (!Number.isSafeInteger(견줄크기) || s.size !== 견줄크기) return { 꼴: '보통', 크기: s.size, sha256: null };
  try { return { 꼴: '보통', ...파일해시(자리) }; } catch (e) {
    if (e.code === 'ENOENT') return { 꼴: '없음' };
    if (PC오류인가(e)) return { 꼴: '못읽음', code: e.code };
    throw e;
  }
}

/**
 * 본문 검사기의 판. 검사 규칙이 바뀌면(예: 2026-12-07 오리진 스냅샷 v2를 받게 됨) 하나 올린다.
 * 캐시에 적힌 거절(검사가 글인 칸)은 같은 판의 검사기가 적었을 때만 다시 쓰고, 구판이 적은 거절은 본문을 다시 받아 지금 검사기로 본다.
 */
const 검사판 = 2;

/** 캐시 칸 하나의 꼴: 서버 신원(크기 · 수정 시각 글), 본문 sha256(64자 16진 글), 본문 검사 결과(까닭 글이나 null), 검사판(없으면 구판). */
const 캐시꼴 = (x) => 맵인가(x) && Number.isSafeInteger(x.크기) && x.크기 >= 0 && typeof x.수정 === 'string' && 수정꼴.test(x.수정) &&
  typeof x.sha256 === 'string' && 해시꼴.test(x.sha256) && (x.검사 === null || typeof x.검사 === 'string') &&
  (x.검사판 === undefined || Number.isSafeInteger(x.검사판));

/**
 * 캐시가 지금 서버 신원(크기 · 수정 시각)의 것인가. 꼴이 틀린 칸(sha256이 배열인 것 따위)은 없는 것으로 본다.
 * 거절이 적힌 캐시는 지금 검사판이 적은 것만 맞는다(구판 v1 전용 검사기가 v2 스냅샷에 남긴 SCHEMA 거절이 굳지 않게).
 */
const 캐시맞음 = (e, 캐시) => 캐시꼴(캐시) && 캐시.크기 === e.size && 캐시.수정 === e.mtime && (캐시.검사 === null || 캐시.검사판 === 검사판);

/** 서버 쪽에서 꼴이 틀린 까닭(PC를 보지 않고 안다) — 없으면 null. 본문 검사 결과는 서버 신원이 그대로인 동안의 캐시를 쓴다. */
function 원격까닭(e, 곳, 캐시, 파일상한 = Infinity) {
  if (e.type !== 'file') return e.type === 'link' ? 'LINK' : 'NOT_FILE';
  if (곳.틀림) return 곳.틀림;
  if (e.size > 파일상한) return 'TOO_LARGE';
  return 캐시맞음(e, 캐시) && typeof 캐시.검사 === 'string' && 캐시.검사 ? 캐시.검사 : null;
}

/** 이 서버 파일의 PC 자리 — 공모 보고서는 본문 해시로 정하므로 맞는 캐시가 없으면 null(본문을 받아 봐야 안다). */
function PC자리(e, 곳, 캐시) {
  if (곳.칸 !== 'contest') return 곳.자리 || null;
  return 캐시맞음(e, 캐시) ? 공모자리(곳.폴더, 캐시.sha256) : null;
}

/**
 * 받을 칸의 서버 파일 하나를 이번 회차에 어떻게 할지 → { 할, 까닭?, code? }. 할은 끝 · 받을것 · 충돌 · 꼴틀림 · 못봄 가운데 하나다.
 * e는 서버 목록의 칸(rel · type · size · mtime), 곳은 자리정하기()(안받음이 아닌 것), PC는 PC상태읽기()(자리를 아직 모르면 null),
 * 캐시는 받기 상태의 그 rel 칸이다(서버 신원이 같을 때만 쓴다). 받기와 --확인이 같은 판단을 쓰고, 지난 회차의 판단은 보지 않는다.
 */
function 할일(e, 곳, PC, 캐시, 파일상한 = Infinity) {
  const 원격 = 원격까닭(e, 곳, 캐시, 파일상한);
  if (원격) return { 할: '꼴틀림', 까닭: 원격 };
  if (!PC) return { 할: '받을것' };
  if (PC.꼴 === '못읽음') return { 할: '못봄', code: PC.code };
  if (PC.꼴 === '없음') return { 할: '받을것' };
  if (PC.꼴 !== '보통') return { 할: '충돌' };
  if (캐시맞음(e, 캐시)) return PC.크기 === e.size && PC.sha256 === 캐시.sha256 ? { 할: '끝' } : { 할: '충돌' };
  // 본문을 아직 모른다: 크기가 다르면 다른 파일이고, 같으면 본문을 받아 견준다.
  return PC.크기 === e.size ? { 할: '받을것' } : { 할: '충돌' };
}

/**
 * 한 회차에 받는 상한 안에서 담는 차례 → [갈래, 때]. 갈래가 작은 것부터, 같은 갈래는 때가 이른 것부터, 그다음은 이름 차례로 담는다.
 *  [0, 처음 미룬 때]: 지난 회차에 상한으로 미뤘다(먼저 미룬 것부터).
 *  [1, '']: 새로 받을 것.
 *  [2, 마지막으로 못 본 때]: PC 쪽 오류로 못 본 채다(가장 오래전에 해 본 것부터). 미뤄도 못 본 기록이 이어져 이 갈래에 남는다.
 * 앞은 지난 받기 상태(못봄 · 미룸)다.
 */
function 받을차례(앞, rel) {
  const 못봄 = 가져오기(앞.못봄, rel), 미룸 = 가져오기(앞.미룸, rel);
  if (맵인가(못봄)) return [2, typeof 못봄.때 === 'string' ? 못봄.때 : ''];
  return typeof 미룸 === 'string' ? [0, 미룸] : [1, ''];
}

/**
 * 후보 둘의 담는 차례: 받을차례()의 갈래와 때가 먼저고, 같은 갈래 · 같은 때 안에서만 받는차례()(칸 → 벤치마킹 새 순번 → 이름)다.
 * 갈래가 칸보다 먼저라, PC 쪽 오류로 못 넣는 공모 보고서도 다른 칸의 새 파일을 밀어내지 못한다. 후보는 차례 · 칸 · 순번 · rel을 든다.
 */
const 담는차례 = (a, b) => a.차례[0] - b.차례[0] || 견줌(a.차례[1], b.차례[1]) || 받는차례(a, b);

/** 자리에 있는 것이 buf와 같은 파일인가: 없으면 null, 크기와 sha256이 같으면 true, 아니면 false(일반 파일이 아니어도 false). */
function 같은가(자리, buf) {
  let s;
  try { s = fs.lstatSync(자리); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (!s.isFile() || s.size !== buf.length) return false;
  return 파일해시(자리).sha256 === sha256(buf);
}

// 하드 링크를 못 거는 곳(FAT · exFAT · 일부 공유 폴더)이 내는 오류.
const 링크안됨 = ['EPERM', 'ENOTSUP', 'EXDEV', 'ENOSYS', 'EINVAL'];
// 갓 쓴 파일을 백신 · 색인이 잠시 잡아 지우기가 막힐 때 나는 오류.
const 잠시막힘 = ['EBUSY', 'EPERM', 'EACCES'];
const 잠깐 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** 파일의 신원(번호와 만든 때). 같은 자리의 파일이 다른 파일로 바뀌었는지 볼 때 쓴다. */
const 신원 = (s) => `${s.ino}:${s.birthtimeNs}`;

/**
 * 이 호출이 만든 파일 하나를 지운다(폴더는 지우지 않는다). 잠시 잡혀 있으면 네 번까지, 모두 1초 동안 기다리며 다시 지워 본다.
 * 만든 때의 신원(내것)을 주면 지우기 전마다 그 자리의 파일이 아직 그것인지 본다 — 기다리는 사이 다른 쪽이 그 자리에 둔 파일은 지우지 않는다.
 */
function 만든것지우기(자리, 내것 = null) {
  for (let 번 = 1; ; 번 += 1) {
    try {
      if (내것 && 신원(fs.lstatSync(자리, { bigint: true })) !== 내것) return;
      fs.unlinkSync(자리);
      return;
    } catch (e) {
      if (e.code === 'ENOENT') return;
      if (번 > 4 || !잠시막힘.includes(e.code)) throw e;
      잠깐(100 * 번);
    }
  }
}

/**
 * 같은 이름이 없을 때만 둔다(덮지 않는다) → 받음 | 이미있음(크기와 sha256이 같다) | 다름. 임시 이름에 다 쓴 뒤에 하드 링크로 제 이름을
 * 붙여, 쓰는 중에 자리가 모자라도 제 이름에 반쯤 쓴 파일이 남지 않는다. 하드 링크가 안 되는 곳은 배타쓰기로 제 이름에 쓴다.
 * 붙이기는 같은 이름이 있으면 실패하는 것만 쓰므로, 확인과 붙이기 사이에 다른 쪽이 같은 이름을 만들어도 덮지 않고 견주어 돌려준다.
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
      if (!링크안됨.includes(e.code)) throw e;
      return 배타쓰기(자리, buf);
    }
    return '받음';
  } finally {
    만든것지우기(임시);
  }
}

/**
 * 하드 링크가 안 되는 곳: 같은 이름이 있으면 실패하는 배타 만들기(wx)로 제 이름을 열어 쓴다. 쓰다가 실패하면(자리 모자람 따위)
 * 이 호출이 만든 그 파일을 지우고 오류를 올린다 — 제 이름에 반쪽이 남지 않는다. 백신 따위가 갓 쓴 파일을 잠시 잡아 지우기가 막히면
 * 1초 동안 다시 지워 본다. (한계: 쓰는 도중에 프로세스가 강제로 죽거나 그 뒤로도 지우기가 막히면 반쪽이 남을 수 있다.
 * 다음 회차는 그것을 덮지 않고 충돌로 알리며, 사람이 치우면 그다음 회차가 받는다.)
 */
function 배타쓰기(자리, buf) {
  let fd;
  try { fd = fs.openSync(자리, 'wx'); } catch (e) {
    if (e.code === 'EEXIST') return 같은가(자리, buf) ? '이미있음' : '다름';
    throw e;
  }
  let 내것 = null;
  try {
    내것 = 신원(fs.fstatSync(fd, { bigint: true }));
    for (let 쓴 = 0; 쓴 < buf.length;) 쓴 += fs.writeSync(fd, buf, 쓴, buf.length - 쓴);
    const 닫을 = fd;
    fd = null;
    fs.closeSync(닫을);
    return '받음';
  } catch (e) {
    if (fd != null) try { fs.closeSync(fd); } catch { /* 이미 닫혔다 */ }
    // 신원을 읽지 못했으면(내것 없음) 지우지 않는다: 그사이 다른 쪽이 둔 파일과 가르지 못한다. 남은 반쪽은 다음 회차가 덮지 않고 충돌로 알린다.
    if (내것) try { 만든것지우기(자리, 내것); } catch { /* 그래도 지우지 못한 반쪽은 다음 회차가 덮지 않고 충돌로 알린다 */ }
    throw e;
  }
}

const 빈상태 = () => ({ schemaVersion: 상태판, 캐시: {}, 충돌: {}, 꼴틀림: {}, 못봄: {}, 미룸: {} });
/** 열쇠 차례와 상관없이 같은 값이면 같은 글(상태가 바뀌었는지 볼 때). */
const 정돈글 = (v) => JSON.stringify(v, (k, x) => (맵인가(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => 견줌(a, b))) : x));

/**
 * 받기 상태 → { 상태, 깨짐, 옛판 }. 없으면 빈 상태다.
 * 옛 판(schemaVersion 1)은 버린다: 서버 수정 시각이 없어 캐시로 쓸 수 없다. 버려도 첫 회차가 본문을 다시 읽어 PC 자리와 견주므로
 * PC 파일은 그대로이고, 서 있는 충돌 · 꼴틀림을 한 번 더 알릴 뿐이다.
 * 깨진 파일(JSON이 아님 · 모르는 판 · 칸 꼴이 틀림 · 캐시 칸의 꼴이 틀림)은 옆 이름(<파일>.깨짐-<때>)으로 비켜 두고 빈 상태로 이어 간다.
 * --확인은 비키지 않는다. 미룸(상한으로 미룬 파일, 12-04)이 없는 상태는 빈 미룸으로 읽는다.
 * 상태 파일을 읽거나 비키지 못하면 던진다(끝 코드 1).
 */
function 상태읽기(file, { 확인 = false } = {}) {
  let 글;
  try { 글 = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { 상태: 빈상태(), 깨짐: null, 옛판: false };
    throw new 받기오류('STATE_UNREADABLE');
  }
  let v = null;
  try { v = JSON.parse(글); } catch { /* 깨졌다 */ }
  if (맵인가(v) && v.schemaVersion === 1) return { 상태: 빈상태(), 깨짐: null, 옛판: true };
  if (맵인가(v) && v.schemaVersion === 상태판 && ['캐시', '충돌', '꼴틀림', '못봄'].every((k) => 맵인가(v[k])) &&
      (v.미룸 === undefined || 맵인가(v.미룸)) && Object.values(v.캐시).every(캐시꼴)) {
    return { 상태: { schemaVersion: 상태판, 캐시: v.캐시, 충돌: v.충돌, 꼴틀림: v.꼴틀림, 못봄: v.못봄, 미룸: v.미룸 ?? {} }, 깨짐: null, 옛판: false };
  }
  if (확인) return { 상태: 빈상태(), 깨짐: { 옆: null }, 옛판: false };
  const 옆 = `${file}.깨짐-${new Date().toISOString().replace(/[-:.]/g, '')}`;
  try { fs.renameSync(file, 옆); } catch { throw new 받기오류('STATE_BROKEN'); }
  return { 상태: 빈상태(), 깨짐: { 옆 }, 옛판: false };
}

/**
 * 받기 한 번 → { 코드, 요약, 알림 }. 옵션은 시험이 바꿔 끼운다:
 * 확인 · 상태파일 · 잠금파일 · 공모폴더 · path뿌리 · 수요뿌리 · 라디오뿌리 · 레이더뿌리 · 오리진뿌리 · 원격뿌리 · 상한바이트 · 파일상한 · 시한ms · 주소(async () => IPv4) · ssh { 명령, 앞인자 } · 열쇠 · 알려진 · 별칭.
 * 요약: 받음 · 이미있음(본문을 받아 보니 PC에 같은 것이 있었다) · 끝(목록만으로 끝난 수) · 충돌 · 꼴틀림(서 있는 것까지) · 못봄 · 다음에(한 번의
 * 상한으로 미룬 수) · 바뀜(읽는 사이 서버에서 바뀜) · 다시(본문을 읽은 적이 있는데 PC 자리가 비어 다시 받으려 한 것) · 새알림(이번에 새로 알린 수),
 * --확인은 받을것(이번에 본문을 읽을 것)도.
 */
async function 받기(옵션 = {}) {
  const c = 설정(옵션);
  const 요약 = { 확인: c.확인, 받음: [], 이미있음: [], 끝: 0, 충돌: [], 꼴틀림: [], 못봄: [], 다음에: 0, 바뀜: [], 다시: [], 새알림: 0 };
  const 알림 = [];
  const 끝 = (코드) => ({ 코드, 요약, 알림 });
  let 풀기 = null;
  if (!c.확인) {
    풀기 = acquireLock(c.잠금파일);
    if (!풀기) { 알림.push('다른 받기가 돌고 있어 이번에는 받지 않았습니다.'); return 끝(1); }
  }
  try {
    const { 상태: 앞, 깨짐, 옛판 } = 상태읽기(c.상태파일, { 확인: c.확인 });
    if (옛판) 요약.옛상태 = true;
    if (깨짐) {
      요약.새알림 += 1;
      요약.상태깨짐 = 깨짐.옆 || true;
      알림.push(깨짐.옆 ? `받기 상태 파일이 깨져 ${path.basename(깨짐.옆)}(으)로 비켜 두고 빈 상태로 이어 갔습니다. 본문을 다시 읽어 견주므로 잃는 것은 없습니다.`
        : '받기 상태 파일이 깨졌습니다. 받기가 돌면 옆 이름으로 비켜 두고 빈 상태로 이어 갑니다.');
    }
    const 지금 = new Date().toISOString();
    let 주소;
    try {
      주소 = await c.주소();
      need(/^\d{1,3}(\.\d{1,3}){3}$/.test(String(주소)), 'ADDRESS_INVALID', true);
    } catch (e) {
      알림.push(`자동화 노드 synk-auto-1 주소를 읽지 못했습니다(${코드만(e)}). unmet23 clasp 자격(npx clasp login)과 고정한 호스트 키 · 인스턴스 id(node tools/자동화서버/노드.mjs --키고정)를 봅니다.`);
      return 끝(2);
    }
    let 목록;
    try {
      목록 = 목록검사(원격(c, 주소, { mode: 'list', root: c.원격뿌리 }));
    } catch (e) {
      if (!(e instanceof 받기오류)) throw e;
      알림.push(e.연결 ? `자동화 노드 synk-auto-1에 붙지 못했습니다(${e.message}). 서버가 켜져 있는지(node tools/자동화서버/노드.mjs), 열쇠와 호스트 키 파일이 있는지 봅니다.`
        : `수집 서버 내보내기를 읽지 못했습니다(${e.message}).`);
      return 끝(e.연결 ? 2 : 1);
    }
    if (!목록.present) { 요약.없음 = true; return 끝(요약.새알림 ? 3 : 0); }

    // 이번 회차의 상태는 지금 서버 목록에 있는 받을 칸의 파일로만 새로 짓는다(서버에서 지운 파일의 칸은 저절로 빠진다).
    const 다음 = { 캐시: {}, 충돌: {}, 꼴틀림: {}, 못봄: {}, 미룸: {} };
    const 새 = { 충돌: [], 꼴틀림: [], 못봄: [] };
    // 알림 지문: 지난번에 알린 것과 지문이 같으면 서 있는 것이라 다시 알리지 않는다.
    const 충돌로 = (rel, 자리, PC) => {
      const 지문 = { 자리, 꼴: PC.꼴, 크기: PC.크기 ?? null, sha256: PC.sha256 ?? null };
      const 옛 = 가져오기(앞.충돌, rel);
      const 같음 = 맵인가(옛) && ['자리', '꼴', '크기', 'sha256'].every((k) => 옛[k] === 지문[k]);
      다음.충돌[rel] = { ...지문, 때: 같음 && typeof 옛.때 === 'string' ? 옛.때 : 지금 };
      if (!같음) 새.충돌.push({ rel, 자리 });
      요약.충돌.push({ rel, 자리 });
    };
    const 꼴틀림으로 = (e, 까닭) => {
      const 옛 = 가져오기(앞.꼴틀림, e.rel);
      const 같음 = 맵인가(옛) && 옛.크기 === e.size && 옛.수정 === e.mtime && 옛.까닭 === 까닭;
      다음.꼴틀림[e.rel] = { 크기: e.size, 수정: e.mtime, 까닭, 때: 같음 && typeof 옛.때 === 'string' ? 옛.때 : 지금 };
      if (!같음) 새.꼴틀림.push({ rel: e.rel, 까닭 });
      요약.꼴틀림.push({ rel: e.rel, 까닭 });
    };
    // 이번에 끝을 보지 못한 파일(못봄 · 다음에 · 바뀜): 알린 충돌 · 꼴틀림 지문과 못 본 회차 수는 그대로 두어, 다음 회차에 같은 것이면
    // 다시 알리지 않고 못 본 회차도 이어서 센다(상한으로 미루거나 서버에서 바뀐 회차는 못 본 회차로 세지도, 0으로 돌리지도 않는다).
    const 이어두기 = (rel) => { for (const k of ['충돌', '꼴틀림', '못봄']) { const 옛 = 가져오기(앞[k], rel); if (맵인가(옛)) 다음[k][rel] = 옛; } };
    const 못봄으로 = (rel, code) => {
      const 옛 = 가져오기(앞.못봄, rel);
      const 회차 = (맵인가(옛) && Number.isSafeInteger(옛.회차) && 옛.회차 > 0 ? 옛.회차 : 0) + 1;
      const 알렸나 = 맵인가(옛) && 옛.알림 === true;
      const 알릴때 = !알렸나 && 회차 >= 못봄알림;
      이어두기(rel);
      // 때: 이번에 못 본 때. 다음 회차는 못 본 파일끼리 가장 오래전에 해 본 것부터 담는다.
      다음.못봄[rel] = { 회차, 처음: 맵인가(옛) && typeof 옛.처음 === 'string' ? 옛.처음 : 지금, 때: 지금, code, 알림: 알렸나 || 알릴때 };
      if (알릴때) 새.못봄.push({ rel, code, 회차 });
      요약.못봄.push({ rel, code, 회차 });
    };
    // 할일()의 판단을 적는다. 받을것은 false를 돌려준다(부른 쪽이 받는다).
    const 적기 = (e, 자리, PC, 판) => {
      if (판.할 === '끝') return true;
      if (판.할 === '충돌') { 충돌로(e.rel, 자리, PC); return true; }
      if (판.할 === '꼴틀림') { 꼴틀림으로(e, 판.까닭); return true; }
      if (판.할 === '못봄') { 못봄으로(e.rel, 판.code); return true; }
      return false;
    };

    // 1. 목록만으로 판단한다(PC 자리는 지금 것을 읽는다). 본문을 받아야 하는 것만 후보로 남긴다.
    const 후보 = [];
    for (const e of 목록.entries) {
      const 곳 = 자리정하기(e.rel, c);
      if (곳.안받음) continue;
      const 캐시 = 가져오기(앞.캐시, e.rel);
      const 앎 = 캐시맞음(e, 캐시);
      if (앎) 다음.캐시[e.rel] = 캐시;
      const 자리 = PC자리(e, 곳, 캐시);
      // 본문 해시를 아직 모르면(캐시가 없음) PC 파일은 꼴과 크기만 본다. 할일()은 그때 크기만 쓰고, 해시는 본문을 받은 뒤 한 번만 한다.
      const PC = 원격까닭(e, 곳, 캐시, c.파일상한) || !자리 ? null : PC상태읽기(자리, 앎 ? e.size : null);
      const 판 = 할일(e, 곳, PC, 캐시, c.파일상한);
      if (판.할 === '끝') { 요약.끝 += 1; continue; }
      if (적기(e, 자리, PC, 판)) continue;
      if (앎) 요약.다시.push(e.rel);
      후보.push({ e, 곳, 자리: 자리 || 곳.폴더, 차례: 받을차례(앞, e.rel), 칸: 곳.칸, 순번: 곳.순번, rel: e.rel });
    }
    // 한 번에 받는 상한 — 받을차례()대로 담고(지난 회차에 미룬 것, 새 것, PC 쪽 오류로 못 본 것), 넘치는 첫 파일부터는 다음 회차로 미룬다.
    // 그래서 PC 쪽 오류가 이어지는 파일(쓸 수 없는 폴더 따위)이 상한을 채워 다른 파일을 밀어내지 못하고, 미룬 파일은 다음 회차에 먼저
    // 받으며, 못 본 파일끼리도 돌아가며 해 본다(파일 하나는 늘 상한 안이라 결국 차례가 온다). 같은 갈래 · 같은 때 안에서는 받는차례()대로
    // 칸 차례(공모 → 정보 → 콘텐츠 → 라디오 → 벤치마킹)를 따르고 벤치마킹은 새 순번부터 담아, 쌓인 벤치마킹이 공모 보고서를 밀어내지 못한다.
    후보.sort(담는차례);
    const 고름 = [];
    let 합 = 0;
    for (const f of 후보) {
      if (합 + f.e.size > c.상한바이트) break;
      합 += f.e.size;
      고름.push(f);
    }
    // 미룬 것: 지문과 못 본 회차 수는 그대로 두고, PC 쪽 오류로 못 본 적이 없는 것은 처음 미룬 때를 적어 다음 회차에 먼저 받는다.
    const 미루기 = (f) => {
      이어두기(f.e.rel);
      if (f.차례[0] !== 2) 다음.미룸[f.e.rel] = f.차례[0] === 0 ? f.차례[1] : 지금;
    };
    for (const f of 후보.slice(고름.length)) 미루기(f);
    요약.다음에 = 후보.length - 고름.length;

    const 알리기 = () => {
      if (새.충돌.length) {
        알림.push(`PC 자리에 다른 파일이 있어 ${새.충돌.length}개는 받지 않았습니다(덮지 않음). 그 파일을 치우면 다음 회차가 받습니다: ${새.충돌.map((x) => `${x.rel} → ${x.자리}`).join(', ')}`);
      }
      if (새.꼴틀림.length) {
        알림.push(`꼴이 틀린 파일 ${새.꼴틀림.length}개는 넣지 않았습니다: ${새.꼴틀림.map((x) => `${x.rel}(${x.까닭})`).join(', ')}`);
      }
      if (새.못봄.length) {
        알림.push(`PC 쪽 파일 ${새.못봄.length}개를 ${못봄알림}회차 연달아 보지 못했습니다(다른 프로그램이 잡고 있거나 폴더를 만들 수 없는지 봅니다): ${새.못봄.map((x) => `${x.rel}(${x.code})`).join(', ')}`);
      }
      요약.새알림 += 새.충돌.length + 새.꼴틀림.length + 새.못봄.length;
    };
    const 마무리 = (코드) => {
      알리기();
      const 새상태 = { schemaVersion: 상태판, ...다음 };
      if (!c.확인 && 정돈글(새상태) !== 정돈글(앞)) atomicJson(c.상태파일, { ...새상태, updatedAt: 지금 });
      return 끝(코드 ?? (요약.새알림 ? 3 : 0));
    };

    if (c.확인) {
      요약.받을것 = 고름.map((f) => ({ rel: f.e.rel, 자리: f.자리, 크기: f.e.size }));
      return 마무리();
    }

    // 2. 고른 것의 본문을 한 번에 받아, 검사하고 지금 PC 자리를 다시 본 뒤 넣는다. 파일 하나의 PC 쪽 오류는 그 파일의 못봄으로 끝난다.
    if (!고름.length) return 마무리();
    let 본문;
    try {
      본문 = 원격(c, 주소, { mode: 'read', root: c.원격뿌리, rels: 고름.map((f) => f.e.rel), fileLimit: c.파일상한, cap: c.상한바이트 });
      need(Array.isArray(본문.files), 'REMOTE_OUTPUT_INVALID', true);
    } catch (e) {
      if (!(e instanceof 받기오류)) throw e;
      for (const f of 고름) 미루기(f); // 본문을 하나도 받지 못했다: 고른 것도 해 보지 못한 것이라 미룬 것처럼 둔다
      알림.push(e.연결 ? `자동화 노드 synk-auto-1에서 본문을 읽지 못했습니다(${e.message}).` : `수집 서버 내보내기를 읽지 못했습니다(${e.message}).`);
      return 마무리(e.연결 ? 2 : 1);
    }
    const 받은것 = new Map(본문.files.filter((x) => x && typeof x.rel === 'string').map((x) => [x.rel, x]));
    for (const { e, 곳 } of 고름) {
      const got = 받은것.get(e.rel);
      if (!got || ['GONE', 'CHANGED', 'OVER_CAP'].includes(got.error)) { 요약.바뀜.push(e.rel); 이어두기(e.rel); continue; }
      if (got.error) { 꼴틀림으로(e, /^[A-Z_]{2,40}$/.test(String(got.error)) ? got.error : 'UNREADABLE'); continue; }
      const buf = typeof got.body === 'string' ? Buffer.from(got.body, 'base64') : Buffer.alloc(0);
      const 해시 = sha256(buf);
      // 목록과 본문 사이에 서버 파일이 바뀌었으면(크기 · 수정 시각) 이번에는 넣지 않는다 — 다음 회차의 목록이 새 신원으로 본다.
      if (buf.length !== got.size || buf.length !== e.size || got.mtime !== e.mtime || buf.length > c.파일상한 || 해시 !== got.sha256) {
        요약.바뀜.push(e.rel); 이어두기(e.rel); continue;
      }
      try {
        const 검사 = 검사표[곳.칸](buf, 곳);
        const 캐시 = { 크기: e.size, 수정: e.mtime, sha256: 해시, 검사: 검사 || null, 검사판 };
        다음.캐시[e.rel] = 캐시;
        const 자리 = PC자리(e, 곳, 캐시);
        const PC = 검사 ? null : PC상태읽기(자리, e.size);
        const 판 = 할일(e, 곳, PC, 캐시, c.파일상한);
        if (판.할 === '끝') { 요약.이미있음.push({ rel: e.rel, 자리 }); continue; }
        if (적기(e, 자리, PC, 판)) continue;
        const 결과 = 넣기(자리, buf);
        if (결과 === '다름') {
          // 확인과 붙이기 사이에 다른 쪽이 같은 이름을 만들었다: 지금 있는 것으로 다시 판단한다.
          const 지금PC = PC상태읽기(자리, e.size);
          const 다시판 = 할일(e, 곳, 지금PC, 캐시, c.파일상한);
          if (다시판.할 === '끝') 요약.이미있음.push({ rel: e.rel, 자리 });
          else if (!적기(e, 자리, 지금PC, 다시판)) { 요약.바뀜.push(e.rel); 이어두기(e.rel); }
          continue;
        }
        (결과 === '받음' ? 요약.받음 : 요약.이미있음).push({ rel: e.rel, 자리 });
      } catch (err) {
        if (!PC오류인가(err)) throw err;
        못봄으로(e.rel, err.code);
      }
    }
    return 마무리();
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
  if (!옵션.확인 && r.코드 === 0 && !process.env.NODE_TEST_CONTEXT) {
    const root = 공용작업본(저장소);
    const date = new Date(Date.now()+9*3600000).toISOString().slice(0,10);
    if (fs.existsSync(path.join(root,'.tmp','수요스캔',date,'기획인계.json'))) {
      try { r.요약.검토자료 = require('../수요스캔/기획검토.cjs').prepare(root,date)?.count; }
      catch { r.요약.검토자료오류 = true; }
    }
    try {
      const 결과 = await require('./대화복구.cjs').recover(설정(옵션));
      if (결과) r.요약.대화복구 = 결과;
    } catch { r.요약.대화복구 = { 실패: true }; }
    try { r.요약.검색점검 = require('./수집품질.cjs').점검(설정(옵션)); }
    catch { r.요약.검색점검 = { 실패: true }; }
  }
  console.log(JSON.stringify(r.요약, null, 2));
  for (const line of r.알림) console.error(line);
  return r.코드;
}

module.exports = { 검사판, 받기, 원격원문, 인자읽기, 자리정하기, 공모검사, 글검사, 오리진검사, 오리진글검사, 받는차례, 담는차례, 넣기, 할일, PC상태읽기, 기본 };
if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`받기 실패(${코드만(e)})`); process.exitCode = 1; });
}
