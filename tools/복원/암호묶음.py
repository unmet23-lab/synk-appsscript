# 복원 묶음 — 노트북을 잃어도 되살릴 수 있게, 정기 백업이 없던 것을 유호님 공개키로 암호화해 구글 드라이브 두 계정에 둔다(2026-11-09 유호님 「이대로 만들어」).
# 평문은 디스크에 쓰지 않는다: tar → zstd → node 암호흐름.cjs(표준입력) → 임시 폴더의 .enc → 올리기 · 대조 → 임시 삭제. 비밀번호 · 토큰 값은 어디에도 찍지 않는다.
#
#   python -X utf8 -B tools/복원/암호묶음.py 전부                  매일 묶음 다섯(창고장부 · 비공개문서 · 작업기록 · 릴리스계보 · 대화기록)과 영수증. 켠 지 두 시간이 안 됐으면 기다렸다 한다(바로 하려면 --지금)
#   python -X utf8 -B tools/복원/암호묶음.py 열쇠                  열쇠만(바뀌었을 때만 실제로 만든다 — 30분 작업방식 회차가 부른다)
#   python -X utf8 -B tools/복원/암호묶음.py 작업방식 [--거울 <폴더>]  거울 저장소의 지금 판을 zip(unmet23) · 암호 zip(77yuhbs)으로
#   python -X utf8 -B tools/복원/암호묶음.py 목록 [<묶음>] [--이름]   올릴 양만 잰다(아무것도 올리지 않는다). --이름은 경로까지
#   python -X utf8 -B tools/복원/암호묶음.py 받기 <묶음…> --폴더 <곳>   77yuhbs에서 암호문을 받는다(새 노트북, 열쇠를 푼 뒤)
#   python -X utf8 -B tools/복원/암호묶음.py 풀기 <파일.tar.zst> --집 <폴더>   복호화된 묶음을 푼다. 이미 있는 파일은 건너뛴다(최신→과거 순으로 불러 최신이 이긴다)
#
# 목적지
#   unmet23  G:(구글 드라이브 데스크톱)로만 넣는다 — 서버의 clasp 열쇠가 읽지도 지우지도 못한다. 복사는 올라간 것이 아니다: 메타데이터(이름 · 크기 · md5)로
#            대조될 때까지 임시 조각과 장부를 그대로 두고, 48시간이 지나도 안 보이면 다시 넣고 알린다(11-09 GPT 설계 검토).
#   77yuhbs  API로 올리고 그 자리에서 md5를 대조한다. 11-08 사고(남의 전송 잠금을 기다리다 조용히 멈춤) 때문에 .drive-transfer.lock은 잡지 않는다.
# 휴대폰 핫스팟에서는 큰 올리기를 쉰다(열쇠만 작아서 그대로, 올리는 도중 옮겨 가면 그 자리에서 기다린다).
# 목적지는 서로 독립이다: 한 곳에라도 대조되면 장부에 적고 새 조각을 계속 만든다. 임시 조각은 모든 목적지가 끝날 때까지 남아 막힌 쪽으로 다시 간다(11-09 아르곤 설계 재검토 — G: 하나가 막혀 77yuhbs까지 멈추던 것).
# 그 임시 조각이 막힌 쪽의 유일한 근거이므로 장부(묶음.json 미완조각)에 이름을 적어 두고, 잃으면 그 파일을 장부에서 되돌려 양쪽으로 다시 묶는다(11-09 GPT).
# 장부(상태/복원꾸러미/<묶음>/): 조각.jsonl(적은 조각) · 파일상태.json(경로 → 크기 · 수정 시각 · 넣은 때 · 조각, 한 곳이라도 대조된 뒤 갱신) · 묶음.json.
# 열쇠 묶음은 온전한 판만 올린다: 읽지 못한 파일 · 못 걸은 폴더 · 필수 폴더 빔 · 20% 넘는 줄어듦이면 새 판을 만들지 않고 알린다(옛 판도 지우지 않는다). 새 판은 바뀌면 3시간 안에 만든다.
# 묶음마다 잠금을 잡아 겹치는 회차가 서로의 임시 조각을 지우지 않게 한다. 조각 끝에 파일별 sha256 목록을 넣어 풀 때 대조한다.
# 되살아난 옛 노트북: 작업방식.cjs가 push 거절을 보면 「다른PC가앞섬」 표식을 쓰고, 표식이 있으면 여기서는 아무것도 올리지 않는다.
# 시험: python -X utf8 -B tests/암호묶음.test.py
import argparse
import base64
import ctypes
import datetime as dt
import hashlib
import io
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tarfile
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

CODE = Path(__file__).resolve().parent
sys.path.insert(0, str(CODE))
import 드라이브  # noqa: E402

REMOTE_ROOT = 'SYNK_복원'
EMAIL_5TB, EMAIL_20TB = 'unmet23@gmail.com', '77yuhbs@gmail.com'
PART_RAW_LIMIT = 4 << 30           # 조각 하나의 원문 상한(대화 기록 약 2.6GB 암호문)
MTIME_TOLERANCE_NS = 2000
KEYS_RAW_LIMIT = 300 << 20         # 열쇠 묶음이 이보다 크면 엉뚱한 것이 끌려온 것으로 본다
READ_WHOLE_LIMIT = 64 << 20        # 이보다 작은 파일은 먼저 다 읽어 머리에 실제 크기를 적는다(읽는 사이 바뀌어도 묶음이 안 깨진다)
# 통째 묶음(열쇠)은 select와 seal 사이(1~2분)에 활성 AI 세션이 고쳐 쓰는 작은 파일(.claude.json · 사용 기록 등)을 seal 때 다시 재어
# 읽는 동안 안 바뀐 판을 담는다. 계속 바뀌면 이 횟수만큼 기다렸다 다시 읽고, 끝내 안 멎으면 판을 버린다(12-07 WHOLE_BUNDLE_INCOMPLETE).
WHOLE_STABLE_TRIES = 4
WHOLE_STABLE_WAIT = 0.25
# 이 초 안에 고친 파일만 「지금 쓰는 중」일 수 있는 것으로 본다. 그보다 오래 안 바뀐 파일의 구조 실패(주석 있는 JSONC ·
# 깨진 줄이 남은 .jsonl · UTF-16 · 공백뿐 · 깊은 중첩)나 지난 판보다 줄어든 0바이트 .json은 디스크에 굳은 지속 상태라
# 그대로 담는다 — 다음 회차에 스스로 풀리지 않는 영구 거절로 나머지 열쇠를 무기한 막지 않는다(12-07 Fable P1-1).
WHOLE_LIVE_GRACE = 120
G_MIN_FREE = 3 << 30               # 드라이브 데스크톱 캐시가 C:에 있다 — 이보다(또는 파일 크기의 두 배보다) 빠듯하면 G: 복사를 미룬다
TEMP_BACKLOG_BYTES = 50 << 30      # 막힌 목적지 때문에 임시 조각이 이만큼 쌓이면 새 조각을 멈추고 알린다
TEMP_MIN_FREE = 12 << 30
G_VERIFY_GRACE_HOURS = 48
G_WAIT_SMALL_BYTES = 64 << 20      # 작은 조각은 올라가기를 잠깐 기다려 본다
G_WAIT_TRIES, G_WAIT_SECONDS = 6, 20
SETTLE_TRIES, SETTLE_SECONDS = 15, 120  # 회차 끝에 G: 조각이 올라가기를 기다리는 시간(30분)
WHOLE_SHRINK_LIMIT = 0.2
WHOLE_DAILY_DAYS = 90
# 열쇠 새 판은 바뀌어도 3시간에 한 번만 만든다. `.claude.json` · 사용 기록처럼 몇 분마다 바뀌는 파일이 있어 첫 시간에 판이 셋 쌓였다(30판이 15시간치).
# 어떤 파일이 늘 바뀌는지 목록으로 가르면 진짜 열쇠를 빠뜨리게 되므로(11-09 GPT 검수) 시간으로만 막는다. 곧바로 올리려면 --지금.
WHOLE_MIN_HOURS = 3
AFTER_BOOT_SECONDS = 2 * 3600       # 매일 묶음은 노트북을 켠 지 이만큼 지난 뒤에 시작한다
OTHER_PC_MARKER = '다른PC가앞섬'
OUTSIDE_HOME = 'SYNK복원_집밖'
# 디스크를 비우려고 D:로 옮긴 오래된 대화 기록. .claude/projects 아래 junction이 이리로 가리킨다.
CLAUDE_HISTORY_ARCHIVE = Path('D:/SYNK-claude-history/projects')
MANIFEST_DIR = '.synk-복원/조각목록/'
CREATE_NO_WINDOW = 0x08000000 if os.name == 'nt' else 0
# 뒤의 여섯 자리는 두 PC가 같은 초에 만들어도 이름이 안 겹치게 한다(11-09 첫 판 조각에는 없다).
PART_NAME = re.compile(r'^(?P<bundle>.+)-(?P<at>\d{8}T\d{6}Z)-(?P<seq>\d{3})(?:-[0-9a-f]{6})?\.tar\.zst\.enc$')
DATED_ZIP = re.compile(r'^작업방식-(\d{8})\.zip$')
DATED_ENC = re.compile(r'^작업방식-(\d{8})\.zip\.enc$')
SKIP_DIR_NAMES = {'node_modules', '__pycache__', '.venv', 'venv', '.git', 'cache', 'Cache'}
SKIP_NAMES = re.compile(r'(\.lock|\.tmp|\.part|\.pid)$', re.I)
SECRET_LIKE_GLOBS = ('**/.env', '**/.env.*', '**/*.pem', '**/*.key', '**/*.p12', '**/*.pfx', '**/.clasprc.json', '**/.clasp.json',
                     '**/drive-storage.json', '**/drive-oauth.json', '**/*credential*.json', '**/*secret*.json', '**/*token*.json')
SECRET_LIKE_SKIP = ('**/node_modules/**', '**/.git/**', '.tmp/**', '.claude/worktrees/**', '.codex/worktrees/**',
                    '**/dist/**', '**/build/**', '**/models/**', '**/*.example', '**/*tokenizer*')


def utcnow():
    return dt.datetime.now(dt.timezone.utc)


def stamp(moment=None):
    return (moment or utcnow()).isoformat(timespec='seconds').replace('+00:00', 'Z')


def write_json(path, value, tries=20, wait=0.25):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f'{path.name}.{uuid.uuid4().hex}.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    for attempt in range(tries):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            # 윈도우는 다른 프로세스(통합 감시 · 동기화 · 백신)가 대상을 연 순간 이름 바꾸기를 거절한다 — 잠깐 뒤 다시 한다(11-09 21:02 남은 임시 파일).
            if attempt == tries - 1:
                tmp.unlink(missing_ok=True)
                raise
            time.sleep(wait)


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8-sig'))
    except (OSError, ValueError):
        return default


def is_reparse(entry_stat):
    return bool(getattr(entry_stat, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def is_cloud_only(entry_stat):
    # OFFLINE · RECALL_ON_DATA_ACCESS — 읽으면 내려받기가 시작된다.
    attrs = getattr(entry_stat, 'st_file_attributes', 0)
    if attrs & (0x1000 | 0x400000):
        return True
    # RECALL_ON_OPEN은 재분석 지점(클라우드 필터)과 함께일 때만 — Windows 11 + Python 3.14 os.stat은 순수 로컬 파일에도
    # 0x40020을 줄 때가 있다(12-07 실제 PC installation_id 3건, scandir · GetFileAttributesW는 0x20).
    # winnt.h에서 0x40000은 FILE_ATTRIBUTE_RECALL_ON_OPEN이자 FILE_ATTRIBUTE_EA(확장 속성)와 같은 값이라, 이 비트만으로는
    # 확장 속성이 붙은 보통 로컬 파일과 가릴 수 없다.
    return bool(attrs & 0x40000) and is_reparse(entry_stat)


def error_code(error):
    return str(error).split(':')[0] if isinstance(error, RuntimeError) else type(error).__name__


class BundleBusy(Exception):
    pass


class BundleLock:
    """묶음마다 한 회차만. 프로세스가 죽으면 운영체제가 풀어 주는 잠금이라 주인 없는 잠금이 안 남는다."""

    def __init__(self, path):
        self.path = Path(path)
        self.handle = None

    def __enter__(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.handle = open(self.path, 'a+b')
        try:
            if os.name == 'nt':
                import msvcrt
                self.handle.seek(0)
                msvcrt.locking(self.handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(self.handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.handle.close()
            self.handle = None
            raise BundleBusy(str(self.path)) from None
        return self

    def __exit__(self, *_):
        if self.handle:
            try:
                if os.name == 'nt':
                    import msvcrt
                    self.handle.seek(0)
                    msvcrt.locking(self.handle.fileno(), msvcrt.LK_UNLCK, 1)
            except OSError:
                pass
            self.handle.close()
            self.handle = None


@dataclass
class Root:
    path: Path
    skip_dirs: tuple = ()       # 뿌리 기준 상대 경로 또는 어디서든 걸리는 폴더 이름
    skip_files: object = None   # 정규식
    only_files: object = None   # 정규식(이것만)
    max_file: int = 0           # 0이면 제한 없음
    required: bool = False      # 없거나 비면 문제로 친다(열쇠 묶음이 조용히 줄어들지 않게)
    follow_targets: tuple = ()  # 이 아래로 가는 junction · 심볼릭 링크만 따라간다(arcname은 링크가 있던 원래 자리). 비면 하위 링크는 안 따라간다


@dataclass
class Bundle:
    name: str
    mode: str                   # whole | incremental
    dests: tuple
    roots: list = field(default_factory=list)
    keep: int = 0               # whole: 남길 판 수
    quiet: int = 0              # incremental: 이 초 안에 바뀐 파일은 다음 회차로
    force_after: int = 0        # incremental: 조용하지 않아도 처음 본 때 · 마지막으로 넣은 때에서 이 초가 지나면 넣는다
    dynamic: object = None      # 집을 받아 더 넣을 Root 목록을 주는 함수
    generated: object = None    # 집을 받아 {arcname: bytes}를 주는 함수(파일로 안 쓴다)


def repo_secret_roots(home):
    """저장소 안 git 밖 비밀 꼴 파일(.env · 암호화 키 · Drive 연결). 이름만 보고 고른다. 값은 묶음으로 바로 암호화된다."""
    docs = home / 'Documents'
    found = []
    rg = shutil.which('rg')
    for repo in ('SYNK-appsscript', 'SYNK-talk', 'SYNK-website', 'synk-policy'):
        base = docs / repo
        if not base.is_dir() or not rg:
            continue
        args = [rg, '--files', '--hidden', '--no-ignore']
        for g in SECRET_LIKE_GLOBS:
            args += ['-g', g]
        for g in SECRET_LIKE_SKIP:
            args += ['-g', '!' + g]
        args.append('.')
        try:
            out = subprocess.run(args, cwd=base, capture_output=True, timeout=120, creationflags=CREATE_NO_WINDOW).stdout
        except (OSError, subprocess.SubprocessError):
            continue
        for line in out.decode('utf-8', 'replace').splitlines():
            found.append(Root(base / line.strip(), max_file=2 << 20))
    return found


def excluded_roots(home, kind):
    """작업방식.cjs가 평문에서 뺀 파일. 비밀 꼴은 열쇠로, 내장 미디어 등은 작업 기록으로 간다."""
    rows = read_json(state_root(home) / '작업방식_제외.json', {}) or {}
    return [Root(Path(row['source'])) for row in rows.get('파일', []) if row.get('갈곳') == kind and row.get('source')]


LIGHT_RELEASE = re.compile(r'^company-light\d+-')


def lineage_roots(home):
    """.tmp/_정리제외.txt에 적힌 계보 폴더(tools/tmp정리목록.js가 지우지 않는 곳)와 회사 서버 배포 도구.
    도구(company-release-light)는 Git 밖에 있어 여기 말고는 사본이 없다. 판마다 한 벌인 실행 기록(runs)은 뺀다.
    배포 도구가 적는 줄은 「폴더  # 설명」 꼴이다. 그 판 폴더의 candidate(판마다 760MB쯤)는 도는 이미지 안에 있어 빼고 판 기록만 담는다."""
    tmp = home / 'Documents' / 'SYNK-appsscript' / '.tmp'
    roots = [Root(tmp / 'company-release-light', skip_dirs=('runs',))]
    try:
        names = (tmp / '_정리제외.txt').read_text(encoding='utf-8').splitlines()
    except OSError:
        return roots
    for name in names:
        name = name.split('#', 1)[0].strip()
        if name and '/' not in name and '\\' not in name and name not in ('.', '..'):
            roots.append(Root(tmp / name, skip_dirs=('candidate',) if LIGHT_RELEASE.match(name) else ()))
    return roots


def user_environment(home):
    """사용자 환경 변수(값에 비밀이 있을 수 있어 열쇠 묶음에만). 파일로 쓰지 않는다."""
    if os.name != 'nt' or os.environ.get('SYNK_복원_집'):
        return {}
    import winreg
    values = {}
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, 'Environment') as key:
        for i in range(winreg.QueryInfoKey(key)[1]):
            name, value, kind = winreg.EnumValue(key, i)
            values[name] = {'값': value, '종류': kind}
    return {'.synk-복원/환경변수.json': json.dumps(values, ensure_ascii=False, indent=1, sort_keys=True).encode('utf-8')}


def define_bundles(home):
    docs, local = home / 'Documents', home / 'AppData' / 'Local'
    vault = docs / 'SYNK_원본창고'
    claude_data = local / 'Claude-Data' / 'claude_pzs8sxrjxfjjc'
    small = 2 << 20
    config_skip = ('node_modules', 'bin', 'bundled', 'logs', 'sessions', 'downloads', 'worktrees', 'installed-plugins')
    # 추가 Claude 계정 · 솔리오 AI 구독 계정 폴더는 인증 · 설정 파일만 넣는다(대화 · 스킬 · 캐시 · 기록은 빼서 1MB 안팎으로 둔다).
    account_skip = config_skip + ('projects', 'file-history', 'shell-snapshots', 'telemetry', 'plugins', 'skills', 'cache', 'statsig', 'todos', 'paste-cache', 'backups', 'debug', 'session-env', 'sessions', 'plans', 'presence', 'builtin', 'crashes', 'log', 'logs', 'conversations', 'brain')
    # Higgsfield(.config/higgsfield/credentials.json · config.json)와 Gemini CLI(.gemini/oauth_creds.json · google_accounts.json · antigravity_state.pbtxt) 계정 파일도 넣는다.
    account_auth_files = re.compile(r'(^|[\\/])(\.claude\.json|\.credentials\.json|credentials\.json|config\.json|auth\.json|config\.toml|synk-account\.json|antigravity-oauth-token|oauth_creds\.json|google_accounts\.json|antigravity_state\.pbtxt|settings\.json|installation_id)$', re.I)
    ai_subs = home / 'AppData' / 'Roaming' / 'SYNK Desktop' / 'im.synk.platform.preview' / 'AiSubscriptions'
    # antigravity-cli 아래 대화 · 지식 · 데몬 같은 큰 런타임 폴더는 걷지도 않는다(12-07 실측 걷기만 10~21초). 인증 · 설정 파일은 뿌리 직속과 oauth/ · config/에 있다.
    antigravity_cli_skip = account_skip + ('annotations', 'daemon', 'implicit', 'knowledge', 'persistent_terminals', 'scratch', 'updater', 'browser_recordings', 'code_tracker')
    return {b.name: b for b in [
        Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), keep=30, roots=[
            Root(home / 'SYNK_보안', required=True), Root(home / '.ssh', required=True), Root(home / '.synk-backup-key', required=True),
            Root(home / '.synk-drive-77yuhbs', required=True), Root(home / '.synk-drive-unmet23'), Root(home / '.synk-server-drive', max_file=small),
            Root(home / '.clasprc.json'), Root(home / '.synk-vertex-oauth.json'), Root(home / '.synk-vertex-oauth.77yuhbs.json'),
            Root(home / '.gitconfig'), Root(home / '.claude.json', max_file=16 << 20),
            Root(home / '.synk' / 'telegram-mtproto', max_file=small, skip_dirs=config_skip), Root(home / '.synk' / 'atlas-dating'),
            Root(home / '.config', max_file=small, skip_dirs=config_skip), Root(home / '.supabase', max_file=small, skip_dirs=('traces',)),
            Root(home / '.codex' / 'auth.json'), Root(home / '.codex' / 'config.toml'), Root(home / '.codex' / 'secrets'),
            Root(home / '.codex' / '.sandbox-secrets'),
            Root(home / '.codex-bake', max_file=small, skip_dirs=config_skip + ('generated_images', 'skills', 'memories', 'archived_sessions', 'plugins', 'vendor_imports'), only_files=re.compile(r'(^|[\\/])(계정\.json|auth\.json|config\.toml)$')),
            Root(home / '.ai-accounts' / 'codex-synk.yuh', max_file=small, skip_dirs=config_skip, only_files=re.compile(r'(^|[\\/])(auth\.json|config\.toml)$')),
            Root(home / '.ai-accounts' / 'higgsfield-founder'), Root(home / '.ai-accounts' / 'higgsfield-unmet23'), Root(home / '.ai-accounts' / 'typecast-unmet23'),
            Root(home / '.ai-accounts' / 'claude-unmet23', max_file=small, skip_dirs=config_skip + ('projects', 'file-history', 'shell-snapshots', 'telemetry', 'plugins', 'skills', 'cache', 'statsig', 'todos', 'paste-cache'), only_files=re.compile(r'[^\\/]+\.json$')),
            Root(home / '.grok' / 'auth.json'), Root(home / '.grok' / 'config.toml'), Root(home / '.agy-77yuhbs', max_file=small),
            Root(home / '.gemini' / 'antigravity-cli', max_file=small, skip_dirs=antigravity_cli_skip, only_files=re.compile(r'(^|[\\/])(antigravity-oauth-token|oauth_creds\.json|google_accounts\.json|settings\.json|installation_id)$', re.I)),
            Root(home / '.gemini' / 'settings.json', max_file=16 << 20), Root(home / '.gemini' / 'oauth_creds.json', max_file=small),
            Root(home / '.gemini' / 'google_accounts.json', max_file=small), Root(home / '.gemini' / 'installation_id', max_file=small),
            Root(home / '.gemini', max_file=small, skip_dirs=('antigravity', 'antigravity-cli', 'history', 'sandbox', 'tmp', 'node_modules', '__pycache__', '.venv'), only_files=re.compile(r'(^|[\\/])(settings\.json|oauth_creds\.json|google_accounts\.json|installation_id)$', re.I)),
            Root(home / '.gemini' / 'antigravity' / 'antigravity_state.pbtxt', max_file=small), Root(home / '.gemini' / 'antigravity' / 'installation_id', max_file=small),
            Root(home / '.solio' / 'accounts', max_file=small, skip_dirs=account_skip, only_files=account_auth_files),
            Root(home / '.claude-accounts', max_file=small, skip_dirs=account_skip, only_files=account_auth_files),
            # 솔리오 AI 구독: 보드 · 가격 · 고정 계정(25MB token-usage.json과 .bak-*는 뺀다), 계정마다 인증 · 설정만.
            Root(ai_subs, max_file=small, skip_dirs=('accounts', 'run'), only_files=re.compile(r'(^|[\\/])(board\.json|prices\.json|opus-worker-active\.sqlite|history\.jsonl)$')),
            Root(ai_subs / 'accounts', max_file=small, skip_dirs=account_skip + ('AppData', 'sandbox'), only_files=account_auth_files),
            Root(home / '.cache' / 'huggingface' / 'token'), Root(home / '.cache' / 'huggingface' / 'stored_tokens'),
            Root(home / '.hf77home', max_file=small, skip_dirs=config_skip + ('AppData',)), Root(home / '.hffounderhome', max_file=small, skip_dirs=config_skip + ('AppData',)),
            Root(local / 'Packages' / 'Claude_pzs8sxrjxfjjc' / 'LocalCache' / 'Roaming' / 'postgresql'), Root(home / 'AppData' / 'Roaming' / 'postgresql'),
            Root(state_root(home) / '보호'),
        ], dynamic=lambda h: repo_secret_roots(h) + excluded_roots(h, '열쇠'), generated=user_environment),
        Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), quiet=600, roots=[
            Root(docs / 'SYNK-보관함'), Root(docs / '메일정리'), Root(docs / '모두의창업_적격검토_20261001'), Root(docs / '본인서류_사본'),
            Root(docs / 'yuhobuilds-voice'), Root(docs / 'Last30Days'), Root(docs / 'Codex'), Root(docs / 'SYNK-backups'),
            Root(docs / 'SYNK이전_미커밋보존'), Root(home / 'SYNK이전_인계'),
        ]),
        # 조용한 시간을 두지 않는다 — 회차 끝에 돌므로 방금 쓴 다른 묶음의 장부가 미뤄지면 안 된다. 쓰는 도중의 파일은 다음 회차가 다시 넣는다.
        Bundle('창고장부', 'incremental', ('unmet23', '77yuhbs'), quiet=0, roots=[
            # 복원꾸러미 장부도 넣는다: 파일상태.json이 「어느 파일이 어느 조각에 있나」의 색인이고, 새 노트북이 처음부터 다시 올리지 않게 한다.
            Root(vault / '상태', skip_dirs=('OneDrive', '예약실행', '보호'), skip_files=re.compile(r'(read-cache|\.tmp$|작업방식_캐시|' + OTHER_PC_MARKER + r'$)')),
            Root(vault, skip_dirs=tuple(p.name for p in vault.iterdir() if p.is_dir()) if vault.is_dir() else (),
                 only_files=re.compile(r'[^\\/]*(복원목록|-status|복원안전목록|backup-health)[^\\/]*\.json$')),
        ]),
        # 작업 기록: 창고에 모아 둔 미통합 작업 문서 · 안전 사본과 작업방식 평문에서 뺀 파일(2026-12-02 OneDrive 제거로 OneDrive 뿌리 제외).
        Bundle('작업기록', 'incremental', ('77yuhbs',), quiet=600, roots=[
            Root(vault / '작업문서_미통합_자동'), Root(vault / '작업문서_미통합_20261018'),
            Root(vault / '문서_안전사본_자동'), Root(vault / '문서_안전사본_20261018'),
        ], dynamic=lambda h: excluded_roots(h, '작업기록')),
        # .tmp 전체(129GiB)는 안 넣지만, 회사 릴리스 사슬이 경로로 따라가는 계보 폴더만은 넣는다(11-09 실측 148곳 8.4GiB) — 없으면 새 노트북에서 다음 판을 못 만든다.
        Bundle('릴리스계보', 'incremental', ('77yuhbs',), quiet=3600, dynamic=lineage_roots),
        Bundle('대화기록', 'incremental', ('77yuhbs',), quiet=3 * 3600, force_after=72 * 3600, roots=[
            # 메모 폴더는 작업 방식 층이 맡고, memory_보관_*.zip은 평문 층에 안 올리므로 여기로 온다.
            Root(home / '.claude' / 'projects', skip_dirs=('memory',), follow_targets=(CLAUDE_HISTORY_ARCHIVE,)),
            Root(home / '.claude' / 'history.jsonl'),
            Root(claude_data / 'claude-code-sessions'), Root(claude_data / 'side-session-notes'), Root(claude_data / 'local-agent-mode-sessions'),
            Root(claude_data / 'ccd-session-presets.json'), Root(claude_data / 'claude_desktop_config.json'), Root(claude_data / 'config.json'),
            Root(claude_data / 'git-worktrees.json'), Root(claude_data / 'ccd-ids.json'),
            Root(home / '.codex' / 'archived_sessions'), Root(home / '.codex' / 'sessions'), Root(home / '.codex' / 'session_index.jsonl'),
        ]),
    ]}


# 열쇠는 30분 회차가 맡는다(두 예약이 겹치지 않게). 창고장부는 맨 뒤 — 다른 묶음의 오늘 장부(파일상태.json)가 들어가야 새 노트북이 처음부터 다시 올리지 않는다.
DAILY = ('비공개문서', '작업기록', '릴리스계보', '대화기록', '창고장부')


def state_root(home):
    return home / 'Documents' / 'SYNK_원본창고' / '상태' / '복원꾸러미'


def walk_root(root, home, problems=None, *, root_links=None):
    """(절대 경로, arcname, 크기, 수정 시각 ns). 뿌리가 junction이면 따라가고(D:로 옮긴 폴더), 그 아래 junction · 심볼릭 링크 · 클라우드 자리표시자는 안 따라간다.
    다만 root.follow_targets 안(자신 또는 하위)으로 가는 링크는 따라가고 arcname은 링크가 있던 원래 자리로 둔다(D:로 옮긴 옛 대화 기록). 같은 폴더는 한 번만 걷는다.
    사라진 파일은 정상이고, 그 밖에 못 읽은 곳은 problems에 센다(조용히 빠지면 줄어든 묶음을 온전한 판으로 치게 된다).
    집 밖 파일(C:\\SYNK-LoRA 등)은 SYNK복원_집밖/<드라이브>/ 아래 이름으로 넣는다 — 빠뜨리지 않고, 새 노트북에서 원래 자리를 덮지도 않는다.
    단일 파일 뿌리는 링크여도 원래 자리(base)를 넘긴다 — seal이 그 자리를 다시 따라가 읽어야 링크 자리의 원자 교체를 놓치지 않는다(GA2).
    그런 뿌리의 arcname은 root_links(주어지면)에 적는다."""
    def note(error):
        if problems is not None and not isinstance(error, FileNotFoundError):
            problems.append(type(error).__name__)

    base = Path(root.path)
    try:
        rel_base = base.relative_to(home)
    except ValueError:
        rel_base = Path(OUTSIDE_HOME) / (base.drive.strip(':') or '_') / base.relative_to(base.anchor)
    try:
        top = os.stat(base, follow_symlinks=False)
    except OSError as error:
        note(error)
        return
    real = base
    root_is_link = stat.S_ISLNK(top.st_mode) or is_reparse(top)
    if root_is_link:
        real = Path(os.path.realpath(base))  # D:로 옮긴 폴더(11-07 junction) — 맨 위만 따라가고 arcname은 원래 자리 그대로다
        try:
            top = os.stat(real, follow_symlinks=False)
        except OSError as error:
            note(error)
            return

    def accept(path, st):
        if root.max_file and st.st_size > root.max_file:
            return False
        name = path.name
        if SKIP_NAMES.search(name):
            return False
        if root.skip_files and root.skip_files.search(path.as_posix()):
            return False
        if root.only_files and not root.only_files.search(path.as_posix()):
            return False
        return not is_cloud_only(st)

    if stat.S_ISREG(top.st_mode):
        if accept(base, top):
            # 뿌리가 링크여도 원래 자리(base)를 준다 — seal은 그 자리를 따라 읽어 링크 자리가 새 파일로 바뀐 것도 담는다(GA2).
            if root_is_link and root_links is not None:
                root_links.add(rel_base.as_posix())
            yield base, rel_base.as_posix(), top.st_size, top.st_mtime_ns
        return

    def norm_target(p):
        s = str(p)
        if os.name == 'nt' and s.startswith('\\\\?\\') and not s.startswith('\\\\?\\UNC\\'):
            s = s[4:]
        return os.path.normcase(os.path.normpath(s))

    allowed_pairs = [(Path(t), norm_target(os.path.realpath(t))) for t in root.follow_targets]
    allowed = [norm for _, norm in allowed_pairs]

    def matched_target(target):
        """target이 들어 있는 follow_targets의 원래 대상 뿌리(Path). 없으면 None."""
        norm = norm_target(target)
        for original, item in allowed_pairs:
            try:
                if os.path.commonpath([item, norm]) == item:
                    return original
            except ValueError:  # 드라이브가 다르다
                continue
        return None

    def inside_allowed(target):
        return matched_target(target) is not None

    def dir_key(path, st):
        return (st.st_dev, st.st_ino) if st.st_ino else os.path.normcase(os.path.realpath(path))

    visited_dirs = set()
    if allowed:
        try:
            visited_dirs.add(dir_key(real, os.stat(real)))
        except OSError:
            pass
    # (실제로 읽을 폴더, 뿌리 기준 논리 경로) — 따라간 링크 아래도 arcname은 링크가 있던 원래 자리로 남는다.
    stack = [(real, Path())]
    while stack:
        here, here_rel = stack.pop()
        try:
            entries = list(os.scandir(here))
        except OSError as error:
            note(error)
            continue
        for entry in entries:
            path = Path(entry.path)
            arc_rel = here_rel / entry.name
            try:
                st = entry.stat(follow_symlinks=False)
            except OSError as error:
                note(error)
                continue
            if is_reparse(st) or entry.is_symlink():
                if not allowed:
                    continue
                real_target = os.path.realpath(path)
                if not inside_allowed(real_target):
                    continue
                try:
                    target_st = os.stat(real_target, follow_symlinks=True)
                except OSError as error:
                    target_root = matched_target(real_target)
                    if isinstance(error, FileNotFoundError) and target_root is not None and not target_root.exists():
                        # 허용 대상 뿌리 자체가 없다(D: 드라이브가 빠졌거나 보관 폴더가 통째로 사라짐) — 줄어든 묶음을 온전한 판으로 치지 않게 적는다
                        if problems is not None and 'FOLLOW_TARGET_MISSING' not in problems:
                            problems.append('FOLLOW_TARGET_MISSING')
                    else:
                        note(error)  # 뿌리는 있는데 그 안 하나만 사라진 깨진 링크(FileNotFoundError)는 조용히 넘어간다
                    continue
                if stat.S_ISDIR(target_st.st_mode):
                    rel = arc_rel.as_posix()
                    if entry.name in SKIP_DIR_NAMES or entry.name in root.skip_dirs or rel in root.skip_dirs:
                        continue
                    key = dir_key(real_target, target_st)
                    if key in visited_dirs:
                        continue
                    visited_dirs.add(key)
                    stack.append((Path(real_target), arc_rel))
                elif stat.S_ISREG(target_st.st_mode) and accept(path, target_st):
                    yield Path(real_target), (rel_base / arc_rel).as_posix(), target_st.st_size, target_st.st_mtime_ns
                continue
            if entry.is_dir(follow_symlinks=False):
                rel = arc_rel.as_posix()
                if entry.name in SKIP_DIR_NAMES or entry.name in root.skip_dirs or rel in root.skip_dirs:
                    continue
                if allowed:  # 따라가는 뿌리는 보통 폴더도 적어 둔다 — 링크가 이미 걸은 폴더로 돌아오면 다시 걷지 않는다(순환)
                    try:
                        key = dir_key(path, os.stat(path, follow_symlinks=False))
                    except OSError as error:
                        note(error)
                        continue
                    if key in visited_dirs:
                        continue
                    visited_dirs.add(key)
                stack.append((path, arc_rel))
            elif entry.is_file(follow_symlinks=False) and accept(path, st):
                yield path, (rel_base / arc_rel).as_posix(), st.st_size, st.st_mtime_ns


def select(bundle, home, problems=None, *, meta=None):
    """(경로, arcname, 크기, 수정 시각 ns) 목록. meta(dict)가 주어지면 처음 고른 뿌리의 정보를 적는다 —
    'max_file': {arc: 그 뿌리의 max_file}(seal 실시간 읽기에도 같은 상한을 건다, GA3), 'root_links': {링크였던 단일 파일 뿌리의 arc}(GA2)."""
    seen = {}
    roots = list(bundle.roots) + (bundle.dynamic(home) if bundle.dynamic else [])
    for root in roots:
        count = 0
        links = set()
        for path, arc, size, mtime in walk_root(root, home, problems, root_links=links):
            if arc not in seen:
                seen[arc] = (path, arc, size, mtime)
                if meta is not None:
                    if root.max_file and root.max_file > 0:
                        meta.setdefault('max_file', {})[arc] = root.max_file
                    if arc in links:
                        meta.setdefault('root_links', set()).add(arc)
            count += 1
        if root.required and not count and problems is not None:
            problems.append('REQUIRED_ROOT_EMPTY')
    return [seen[k] for k in sorted(seen)]


class Exact:
    """tar 머리에 적은 크기만큼 꼭 내주는 읽기. 큰 파일이 읽는 사이 줄어들면 0으로 채워 묶음이 깨지지 않게 하고 short를 세운다(그 파일은 장부에 안 적혀 다음 회차가 다시 넣는다)."""

    def __init__(self, fh, size):
        self.fh, self.left, self.short = fh, size, False
        self.hash = hashlib.sha256()

    def read(self, n=-1):
        n = self.left if n is None or n < 0 else min(n, self.left)
        if n <= 0:
            return b''
        block = self.fh.read(n) or b''
        while len(block) < n:  # tarfile은 요청한 만큼 안 오면 멈춘다 — 끝까지 채운다
            more = self.fh.read(n - len(block))
            if not more:
                self.short = True
                block += b'\0' * (n - len(block))
                break
            block += more
        self.left -= n
        self.hash.update(block)
        return block


class Temp:
    def __init__(self, home):
        self.home = home

    def candidates(self):
        override = os.environ.get('SYNK_복원_임시')
        return [Path(override)] if override else [Path('D:/SYNK_복원대기'), self.home / 'AppData' / 'Local' / 'Temp' / 'SYNK_복원대기']

    def folders(self, name):
        """이 묶음의 임시 폴더 후보 전부. 여유가 줄어 자리가 바뀌어도 남은 조각을 찾는다."""
        return [candidate / name for candidate in self.candidates()]

    def lock_file(self, name):
        """자리가 바뀌어도 같은 묶음은 같은 잠금을 잡는다(여유와 상관없이 있는 첫 자리)."""
        for candidate in self.candidates():
            if Path(candidate.anchor or candidate).exists():
                folder = candidate / name
                folder.mkdir(parents=True, exist_ok=True)
                return folder / '.묶음잠금'
        raise RuntimeError('BUNDLE_TEMP_NO_SPACE')

    def root(self):
        """새 조각을 쓸 자리."""
        override = os.environ.get('SYNK_복원_임시')
        for candidate in self.candidates():
            try:
                anchor = Path(candidate.anchor or candidate)
                if not anchor.exists():
                    continue
                if shutil.disk_usage(anchor).free >= TEMP_MIN_FREE or override:
                    candidate.mkdir(parents=True, exist_ok=True)
                    return candidate
            except OSError:
                continue
        raise RuntimeError('BUNDLE_TEMP_NO_SPACE')


class Ledger:
    def __init__(self, home, name):
        self.dir = state_root(home) / name
        self.dir.mkdir(parents=True, exist_ok=True)
        self.state_file, self.parts_file = self.dir / '파일상태.json', self.dir / '조각.jsonl'
        self.meta_file = self.dir / '묶음.json'
        self.files = read_json(self.state_file, {}) or {}
        self.meta = read_json(self.meta_file, {}) or {}

    def append(self, row):
        # 꺼진 PC가 줄바꿈 없이 남긴 반쪽 줄에 이어 쓰면 새 줄까지 못 읽는다 — 그때는 새 줄에서 시작한다(GPT 검수 backup-drive-403-c GA1)
        lead = ''
        try:
            with self.parts_file.open('rb') as old:
                if old.seek(0, os.SEEK_END):
                    old.seek(-1, os.SEEK_END)
                    lead = '' if old.read(1) == b'\n' else '\n'
        except OSError:
            pass
        with self.parts_file.open('a', encoding='utf-8', newline='\n') as out:
            out.write(lead + json.dumps(row, ensure_ascii=False) + '\n')

    def parts(self):
        """적은 조각 줄. 읽지 못하는 줄(꺼진 PC가 남긴 반쪽 줄)은 그 줄만 건너뛴다 — 한 줄 때문에 장부 전체를 빈 것으로 보면
        이미 배달된 조각까지 되돌린 것으로 센다(GPT 검수 backup-drive-403-c GA1)."""
        try:
            text = self.parts_file.read_text(encoding='utf-8', errors='replace')
        except OSError:
            return []
        rows = []
        for line in text.splitlines():
            try:
                row = json.loads(line) if line.strip() else None
            except ValueError:
                continue
            if isinstance(row, dict):
                rows.append(row)
        return rows

    def commit(self, rows, now, part_name):
        seen = self.meta.get('처음본때') or {}
        for arc, size, mtime in rows:
            self.files[arc] = [size, mtime, now, part_name]
            seen.pop(arc, None)
        write_json(self.state_file, self.files)
        if seen or '처음본때' in self.meta:
            self.meta['처음본때'] = seen
            self.save_meta()

    def save_meta(self):
        write_json(self.meta_file, self.meta)


def changed_files(files, ledger, bundle, now):
    """장부와 다른 파일만. 조용한 시간 안에 바뀐 파일은 미루되, 처음 본 때 또는 마지막으로 넣은 때에서 force_after가 지났으면 넣는다."""
    picked, deferred = [], 0
    seen = ledger.meta.setdefault('처음본때', {})
    for row in files:
        _, arc, size, mtime = row
        known = ledger.files.get(arc)
        # 복원된 파일의 시각은 tar의 소수 초를 거쳐 몇백 ns 어긋난다 — 새 노트북이 수십 GB를 처음부터 다시 올리지 않게 오차를 둔다.
        if known and known[0] == size and abs(known[1] - mtime) < MTIME_TOLERANCE_NS:
            continue
        age = now - mtime / 1e9
        if bundle.quiet and age < bundle.quiet:
            since = known[2] if known and len(known) > 2 else seen.setdefault(arc, now)
            if not (bundle.force_after and now - since >= bundle.force_after):
                deferred += 1
                continue
        picked.append(row)
    return picked, deferred


def batches(rows, limit=PART_RAW_LIMIT):
    batch, raw = [], 0
    for row in rows:
        if batch and raw + row[2] > limit:
            yield batch
            batch, raw = [], 0
        batch.append(row)
        raw += row[2]
    if batch:
        yield batch


def node_path():
    return shutil.which('node') or 'node'


def open_retry(path, tries=3, wait=0.5):
    for attempt in range(tries):
        try:
            return open(path, 'rb')
        except OSError:
            if attempt == tries - 1:
                raise
            time.sleep(wait)


def _unsafe_whole_reason(st, max_bytes):
    """통째 묶음에 담지 않을 stat이면 사유 코드('링크' · '클라우드' · '비정규' · '상한'), 아니면 None."""
    if stat.S_ISLNK(st.st_mode) or is_reparse(st):
        return '클라우드' if is_cloud_only(st) else '링크'
    if is_cloud_only(st):
        return '클라우드'
    if not stat.S_ISREG(st.st_mode):
        return '비정규'
    if st.st_size > max_bytes:
        return '상한'
    return None


def _unsafe_whole_stat(st, max_bytes):
    return _unsafe_whole_reason(st, max_bytes) is not None


def _whole_name_check(path, max_bytes, allow_root_link):
    """이름 쪽 stat. (stat, None) 또는 거부할 것이면 (None, 사유 코드)를 준다(OSError는 그대로 올린다).
    allow_root_link=False: 링크 · 재분석 지점 · 클라우드 자리표시자 · 보통 파일 아님 · 한도 초과를 거부(follow_symlinks=False).
    allow_root_link=True: 링크였던 단일 파일 뿌리 — 링크 자체의 클라우드 여부를 본 뒤 따라가(follow_symlinks=True) 대상을 본다."""
    if not allow_root_link:
        st = os.stat(path, follow_symlinks=False)
        why = _unsafe_whole_reason(st, max_bytes)
        return (None, why) if why else (st, None)
    if is_cloud_only(os.stat(path, follow_symlinks=False)):
        return None, '클라우드'
    st = os.stat(path, follow_symlinks=True)
    if is_cloud_only(st):
        return None, '클라우드'
    if not stat.S_ISREG(st.st_mode):
        return None, '비정규'
    if st.st_size > max_bytes:
        return None, '상한'
    return st, None


def _whole_name_stat(path, max_bytes, allow_root_link):
    """이름 쪽 stat. 거부할 것이면 False를 준다(OSError는 그대로 올린다). read_stable_whole_file과 seal의 큰 파일 길이 함께 쓴다."""
    st, _ = _whole_name_check(path, max_bytes, allow_root_link)
    return False if st is None else st


def _os_error_reason(error):
    return '사라짐' if isinstance(error, FileNotFoundError) else '읽기오류'


def _json_lines_ok(text):
    # ASCII 줄바꿈만 레코드 경계다 — splitlines()는 JSON 문자열 안의 U+2028 · U+2029 · U+0085까지 잘라 정상 줄을 깬다(r3 GA3)
    lines = [line for line in text.replace('\r\n', '\n').replace('\r', '\n').split('\n') if line.strip()]
    if not lines:
        return False
    try:
        for line in lines:
            json.loads(line)
    except (ValueError, RecursionError):  # 깊이 중첩된 JSON은 깨진 것으로 본다(r3 GA4)
        return False
    return True


def _valid_live_structured(path, data):
    """select 뒤에 바뀐 .json/.jsonl을 담아도 되는가. 덮어쓰는 도중의 반쪽(b'{"v":')이나 빈 판은 아니다(r2 GA2).
    .json은 통째 JSON이거나, 실제 PC의 클로드_사용기록.json처럼 줄마다 JSON인 꼴(JSONL)이면 된다. 다른 확장자는 따지지 않는다."""
    suffix = Path(path).suffix.lower()
    if suffix not in ('.json', '.jsonl'):
        return True
    try:
        text = data.decode('utf-8-sig')
    except UnicodeDecodeError:
        return False
    if suffix == '.json':
        try:
            json.loads(text)
            return True
        except RecursionError:
            return False  # 깊이 중첩 — 줄 단위로 다시 풀어도 같은 꼴이다(r3 GA4)
        except ValueError:
            return _json_lines_ok(text)
    return len(data) > 0 and _json_lines_ok(text)


def _same_file_state(a, b):
    return (a.st_size == b.st_size and a.st_mtime_ns == b.st_mtime_ns
            and (not b.st_ino or (a.st_ino == b.st_ino and a.st_dev == b.st_dev)))


def read_stable_whole_file(path, max_bytes=READ_WHOLE_LIMIT, *, expected_size=None, expected_mtime=None, prev_size=None,
                           allow_root_link=False, tries=None, wait=None, sleep=time.sleep, now=None, reason=None):
    """통째 묶음용: 읽는 동안 안 바뀐 (바이트, 수정 시각 ns)를 준다. 링크 · 재분석 지점 · 클라우드 자리표시자 · 보통 파일 아님 ·
    한도 초과 · 사라짐은 곧바로 None. 쓰는 도중이거나 원자 교체 중이면 잠깐 기다렸다 다시 읽고, 끝내 안 멎으면 None.
    expected_size(select 때 잰 크기)가 0보다 컸는데 지금 0바이트면 덮어쓰려고 막 비운 순간으로 보고 기다렸다 다시 읽는다 — 끝내 0이면 None(GA1).
    prev_size(지난 판 장부의 크기)가 0보다 컸던 .json 문서는 select 전에 이미 0바이트로 비워졌어도, 수정 시각이 WHOLE_LIVE_GRACE 안이면
    0바이트를 받지 않는다(r2 GA2). 그보다 오래 0바이트로 굳어 있었다면 지속 상태로 보고 받는다(Fable P1-1).
    .jsonl은 0바이트가 정상적인 빈 기록(마지막 계정을 지운 history.jsonl 등)이라 select 때 0이었으면 받는다(r3 GA1).
    비어 있지 않은 .json/.jsonl은 select 때 그대로여도 구조를 확인한다 — select 전부터 반쪽(b'{"v":')이면 받지 않는다(r3 GA5).
    다만 구조 실패를 「쓰는 중인 반쪽」으로 치는 것은 select 뒤 바뀌었거나(changed) 수정 시각이 WHOLE_LIVE_GRACE 안일 때뿐이다.
    select 때 그대로이고 그보다 오래 안 바뀐 파일(주석 있는 JSONC · 깨진 줄이 남은 .jsonl · UTF-16 · 공백뿐 · 깊은 중첩)은 그대로 받는다 —
    다음 회차에 스스로 풀리지 않는 영구 거절을 두지 않는다(Fable P1-1).
    expected_size/expected_mtime과 달라진 파일(select 뒤에 방금 고친 활성 파일)이나 한 번 반쪽으로 보였던 파일은 잠깐 쉰 뒤에도
    그대로인지(안정화 대기) 본 다음에만 받는다 — 비원자 덮어쓰기가 잠깐 멈춘 사이의 반쪽을 확정하지 않는다(r2 GA2).
    쉬는 동안에는 핸들을 닫아 둔다 — Windows에서 앱의 원자 저장(fs.renameSync · os.replace)을 막지 않는다(r3 GA2).
    allow_root_link: 링크였던 단일 파일 뿌리 — 이름 쪽을 따라가(follow_symlinks=True) 본다. 링크가 그대로면 대상을, 링크 자리가
    새 파일로 바뀌었으면 새 파일을 읽는다(GA2). 클라우드 자리표시자 · 보통 파일 아님 · 한도 초과는 그대로 곧바로 None.
    now: 지금 시각(초, 시험용). reason: dict를 주면 None을 돌려주기 직전에 reason['code']에 사유 코드를 적는다
    ('사라짐' · '읽기오류' · '링크' · '클라우드' · '비정규' · '상한' · '비움' · '구조' · '불안정'). 반환값은 그대로다(Fable P2-2)."""
    tries = WHOLE_STABLE_TRIES if tries is None else tries
    wait = WHOLE_STABLE_WAIT if wait is None else wait
    now_ts = time.time() if now is None else now
    suffix = Path(path).suffix.lower()
    is_structured = suffix in ('.json', '.jsonl')
    emptied_after_select = expected_size is not None and expected_size > 0
    was_nonempty_json = suffix == '.json' and prev_size is not None and prev_size > 0
    seen_bad = False  # 한 번이라도 반쪽 구조를 봤으면 그 뒤 판은 안정화 대기를 거쳐야 받는다(r3 GA5)
    name_why = {}

    def is_recent(mtime_ns):
        return (now_ts - mtime_ns / 1e9) < WHOLE_LIVE_GRACE  # 미래 시각도 최근으로 본다

    def reject_empty(st):
        # select 뒤 비워졌으면 언제나(GA1), select 전에 비워진 내용 있던 .json은 방금 비웠을 때만(r2 GA2 · Fable P1-1)
        return emptied_after_select or (was_nonempty_json and is_recent(st.st_mtime_ns))

    def give_up(code):
        if reason is not None:
            reason['code'] = code
        return None

    def name_stat():
        st, why = _whole_name_check(path, max_bytes, allow_root_link)
        if st is None:
            name_why['code'] = why
            return False
        return st

    outcome = '불안정'
    for attempt in range(max(1, tries)):
        slept = False
        outcome = '불안정'
        try:
            st_before = name_stat()
        except OSError as error:
            return give_up(_os_error_reason(error))
        if st_before is False:
            return give_up(name_why['code'])
        if st_before.st_size == 0 and reject_empty(st_before):
            outcome = '비움'  # 비운 채로 아직 안 쓴 순간이면 열지 않고 기다린다
        else:
            try:
                fh = open_retry(path)
            except OSError as error:
                return give_up(_os_error_reason(error))
            with fh:  # 읽고 재는 동안만 연다 — 쉬기 전에 닫는다(r3 GA2)
                try:
                    st1 = os.fstat(fh.fileno())
                except OSError:
                    return give_up('읽기오류')
                if not stat.S_ISREG(st1.st_mode):
                    return give_up('비정규')
                if st1.st_size > max_bytes:
                    return give_up('상한')
                try:
                    data = fh.read(max_bytes + 1)  # 한도까지만 — 읽는 사이 커져도 메모리가 불지 않는다
                except OSError:
                    return give_up('읽기오류')
                if len(data) > max_bytes:
                    return give_up('상한')
                try:
                    st2 = os.fstat(fh.fileno())
                except OSError:
                    return give_up('읽기오류')
                st_after = None
                try:
                    st_after = name_stat()  # 핸들을 연 채로 이름 쪽을 본다(원자 교체 감지)
                except FileNotFoundError:
                    return give_up('사라짐')
                except OSError:
                    pass  # 잠깐 못 본 것 — 다시 해 본다
            if st_after is False:
                return give_up(name_why['code'])
            if len(data) == 0 and reject_empty(st2):
                outcome = '비움'
            elif (st_after is not None
                    and len(data) == st1.st_size == st2.st_size == st_after.st_size
                    and st1.st_mtime_ns == st2.st_mtime_ns == st_after.st_mtime_ns
                    and (not st2.st_ino or (st_after.st_ino == st2.st_ino and st_after.st_dev == st2.st_dev))):
                changed = ((expected_size is not None and st1.st_size != expected_size)
                           or (expected_mtime is not None and st1.st_mtime_ns != expected_mtime))
                if changed or (is_structured and len(data) > 0):
                    structured_ok = _valid_live_structured(path, data)
                else:
                    structured_ok = True
                if not structured_ok and not changed and not seen_bad and not is_recent(st2.st_mtime_ns):
                    # select 때 그대로이고 WHOLE_LIVE_GRACE 넘게 안 바뀐 지속 상태 — 구조가 엄격한 JSON이 아니어도 그대로 담는다(Fable P1-1)
                    return data, st2.st_mtime_ns
                if not structured_ok:
                    seen_bad = True  # 방금 바뀌었거나 최근 고친 반쪽 — 받지 않고 다시 본다(r2 GA2 · r3 GA5)
                    outcome = '구조'
                elif not changed and not seen_bad:
                    return data, st2.st_mtime_ns  # select 때 그대로이고 온전하다 — 더 기다리지 않는다
                else:
                    # 방금 고친 파일: 핸들을 닫은 채 잠깐 쉰 뒤에도 같은 파일 · 같은 크기 · 같은 시각이어야 확정한다(마지막 시도에서도 한 번은 본다)
                    sleep(wait)
                    slept = True
                    try:
                        st_quiet = name_stat()
                    except FileNotFoundError:
                        return give_up('사라짐')
                    except OSError:
                        st_quiet = None  # 잠깐 못 본 것 — 다시 해 본다
                    if st_quiet is False:
                        return give_up(name_why['code'])
                    if st_quiet is not None and _same_file_state(st_quiet, st2):
                        return data, st2.st_mtime_ns
        if attempt < tries - 1 and not slept:
            sleep(wait)
    return give_up(outcome)


def seal(rows, generated, out, public_key=None, *, whole_live_retry=False, max_files=None, root_links=None, prev_sizes=None,
         skip_reasons=None):
    """rows를 tar → zstd → 암호문으로. (암호화 결과, 온전히 담은 줄, 못 담은 이름들)을 준다. 조각 끝에 파일별 sha256 목록을 넣는다.
    whole_live_retry(통째 묶음): 작은 파일은 select 때 잰 크기 대신 지금 안정된 판을 다시 재어 담는다(담긴 크기 · 시각이 captured에 간다).
    max_files({arc: 뿌리의 max_file})는 그 상한을 지금 읽는 판에도 건다(GA3). root_links는 링크였던 단일 파일 뿌리의 arc다(GA2).
    prev_sizes({arc: 지난 판 크기})는 내용 있던 .json 문서가 비워진 판을 거르는 데 쓴다(r2 GA2 · r3 GA1: .jsonl은 빈 기록이 정상).
    어떤 예외(BaseException 포함)가 나도 자식 프로세스 · 파이프는 정리하고 반쪽 .enc는 지운 뒤 예외를 다시 올린다(r3 GA4).
    큰 파일(READ_WHOLE_LIMIT 초과)은 select 때 잰 크기만큼 흘려 담되, 그 뒤 커졌거나 바뀌었거나 교체됐으면 못 담은 것으로 센다(r2 GA1).
    skip_reasons(dict)를 주면 못 담은 이름마다 사유 코드를 적는다 — 반환값은 그대로 3-튜플이다(Fable P2-2)."""
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    args = [node_path(), str(CODE / '암호흐름.cjs'), str(out), out.name[:-4]]
    if public_key:
        args += ['--공개키', str(public_key)]
    proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=CREATE_NO_WINDOW)
    captured, skipped = [], []
    errors = []
    manifest = []

    def skip(arc, code):
        skipped.append(arc)
        if skip_reasons is not None:
            skip_reasons[arc] = code

    def drain(stream, into):
        into.append(stream.read())
    outputs, error_output = [], []
    threads = [threading.Thread(target=drain, args=(proc.stdout, outputs), daemon=True),
               threading.Thread(target=drain, args=(proc.stderr, error_output), daemon=True)]
    for t in threads:
        t.start()
    finished = False
    code = None
    try:
        try:
            with tarfile.open(fileobj=proc.stdin, mode='w|zst', format=tarfile.PAX_FORMAT) as tar:
                for arc, data in (generated or {}).items():
                    info = tarfile.TarInfo(arc)
                    info.size, info.mtime, info.mode = len(data), int(time.time()), 0o600
                    tar.addfile(info, io.BytesIO(data))
                    manifest.append([arc, len(data), hashlib.sha256(data).hexdigest()])
                for path, arc, size, mtime in rows:
                    is_root_link = bool(root_links and arc in root_links)
                    big_limit = None
                    zero_filled = False
                    if whole_live_retry and size > READ_WHOLE_LIMIT:
                        # 큰 파일은 select 때 잰 크기만큼만 흘려 담는다 — 열기 전에 이름 쪽이 그때 그대로인지 먼저 본다(r2 GA1)
                        big_limit = min(KEYS_RAW_LIMIT, max_files[arc]) if (max_files and max_files.get(arc)) else KEYS_RAW_LIMIT
                        try:
                            st_before, why = _whole_name_check(path, big_limit, is_root_link)
                        except OSError as error:
                            st_before, why = None, _os_error_reason(error)
                        if st_before is not None and (st_before.st_size != size or st_before.st_mtime_ns != mtime):
                            st_before, why = None, '큰파일변경'
                        if st_before is None:
                            skip(arc, why)  # 아무것도 쓰지 않는다 — 판은 make_and_send가 버린다
                            continue
                    if whole_live_retry and size <= READ_WHOLE_LIMIT:
                        file_limit = min(READ_WHOLE_LIMIT, max_files[arc]) if (max_files and max_files.get(arc)) else READ_WHOLE_LIMIT
                        why = {}
                        snap = read_stable_whole_file(path, max_bytes=file_limit, expected_size=size, expected_mtime=mtime,
                                                      prev_size=(prev_sizes or {}).get(arc), allow_root_link=is_root_link, reason=why)
                        if snap is None:
                            skip(arc, why.get('code', '미상'))  # 아무것도 쓰지 않는다 — 판은 make_and_send가 버린다
                            continue
                        data, real_mtime = snap
                        real_size = len(data)
                        info = tarfile.TarInfo(arc)
                        info.size, info.mtime, info.mode = real_size, real_mtime / 1e9, 0o600
                        tar.addfile(info, io.BytesIO(data))
                        digest = hashlib.sha256(data).hexdigest()
                        manifest.append([arc, real_size, digest])
                        captured.append((arc, real_size, real_mtime))
                        continue
                    try:
                        fh = open_retry(path)
                    except OSError as error:
                        skip(arc, _os_error_reason(error))
                        continue
                    with fh:
                        info = tarfile.TarInfo(arc)
                        info.mtime, info.mode = mtime / 1e9, 0o600
                        if size <= READ_WHOLE_LIMIT:
                            try:
                                data = fh.read()
                            except OSError:
                                skip(arc, '읽기오류')
                                continue
                            info.size = len(data)
                            tar.addfile(info, io.BytesIO(data))
                            # 잰 크기와 다르면 읽는 사이 바뀐 것이다(덮어쓰는 도중일 수 있다). 묶음에는 두되 장부에 안 적어 다음 회차가 다시 넣고, 열쇠 판은 올리지 않는다.
                            digest, short = hashlib.sha256(data).hexdigest(), len(data) != size
                            real_size = len(data)
                        else:
                            info.size = size
                            exact = Exact(fh, size)
                            tar.addfile(info, exact)
                            digest, short, real_size = exact.hash.hexdigest(), exact.short, size
                            zero_filled = short
                            # 잰 크기만큼 담은 뒤에도 꼬리가 남았거나 핸들 쪽 · 이름 쪽이 달라졌으면 앞부분만 잘라 담은 것이다(r2 GA1)
                            try:
                                if fh.read(1):
                                    short = True
                                st2 = os.fstat(fh.fileno())
                            except OSError:
                                short, st2 = True, None
                            if st2 is not None and (not stat.S_ISREG(st2.st_mode) or st2.st_size != size):
                                short = True
                            if st2 is not None and whole_live_retry and not short:
                                # 기본(증분) 길은 mtime을 따지지 않는다 — 시험이 가짜 mtime을 넣는 옛 계약을 지킨다
                                try:
                                    st_after = _whole_name_stat(path, big_limit, is_root_link)
                                except OSError:
                                    st_after = False
                                if (st2.st_mtime_ns != mtime or st_after is False or st_after.st_size != size
                                        or st_after.st_mtime_ns != mtime
                                        or (st2.st_ino and (st_after.st_ino != st2.st_ino or st_after.st_dev != st2.st_dev))):
                                    short = True
                    if short and size > READ_WHOLE_LIMIT and (zero_filled or whole_live_retry):
                        skip(arc, '큰파일변경')
                        manifest.append([arc, real_size, None])  # 0으로 채운 큰 파일 — 풀 때 버리고 더 옛 조각에서 찾는다
                    elif short:
                        # 작은 파일이 읽는 사이 바뀌었거나, 증분 묶음의 큰 파일이 담은 뒤 커졌다 — 담은 바이트는 진짜라 sha를 두되 장부에는 안 적는다
                        skip(arc, '큰파일변경' if size > READ_WHOLE_LIMIT else '불안정')
                        manifest.append([arc, real_size, digest])
                    else:
                        manifest.append([arc, real_size, digest])
                        captured.append((arc, size, mtime))
                body = json.dumps(manifest, ensure_ascii=False).encode('utf-8')
                info = tarfile.TarInfo(MANIFEST_DIR + out.name[:-len('.tar.zst.enc')] + '.json')
                info.size, info.mtime, info.mode = len(body), int(time.time()), 0o600
                tar.addfile(info, io.BytesIO(body))
        except (OSError, ValueError, tarfile.TarError) as error:
            errors.append(type(error).__name__)
        finished = True
    finally:
        # 어떤 예외에서도 자식 프로세스 · 파이프 · 읽기 스레드를 정리한다(r3 GA4)
        try:
            proc.stdin.close()
        except OSError:
            pass
        try:
            code = proc.wait()
        finally:
            for t in threads:
                t.join(timeout=30)
            proc.stdout.close()
            proc.stderr.close()
            if not finished:
                out.unlink(missing_ok=True)  # 예상 밖 예외 — 반쪽 .enc를 남기지 않고 예외는 그대로 올라간다
    if code != 0 or errors:
        out.unlink(missing_ok=True)
        raise RuntimeError('BUNDLE_SEAL_FAILED')
    info = json.loads(outputs[0].decode('utf-8'))
    return info, captured, skipped


class UnmetG:
    """unmet23 — 구글 드라이브 데스크톱. 넣기만 G:로 하고 대조는 clasp 메타데이터로 한다. 복사만으로는 끝난 것이 아니다."""
    needs_confirm = True

    def __init__(self, root, drive_factory=None):
        self.root = Path(root)
        self.drive_factory = drive_factory
        self.drive = None

    def mounted(self):
        return self.root.parent.is_dir()

    def has_room(self, size=0):
        try:
            return shutil.disk_usage(Path(os.environ.get('SystemDrive', 'C:') + '\\')).free >= max(G_MIN_FREE, size * 2)
        except OSError:
            return False

    def put(self, path, folder, name=None):
        if not self.mounted():
            raise RuntimeError('UNMET23_G_NOT_MOUNTED')
        if not self.has_room(Path(path).stat().st_size):
            raise RuntimeError('UNMET23_G_LOW_SPACE')
        target = self.root / folder / (name or Path(path).name)
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(target.name + '.part')
        shutil.copyfile(path, partial)
        os.replace(partial, target)
        return None

    def metadata(self, folder):
        if self.drive is None:
            self.drive = self.drive_factory() if self.drive_factory else None
        if self.drive is None:
            return None
        parent = self.drive.folder(REMOTE_ROOT, folder, make=False)
        return {f['name']: f for f in self.drive.children(parent)} if parent else {}

    def confirm(self, folder, name, md5, size):
        """올라갔으면 True, 아직이면 False, 잴 수 없으면 None."""
        try:
            remote = self.metadata(folder)
        except (OSError, KeyError, RuntimeError):
            return None
        if remote is None:
            return None
        found = remote.get(name)
        return bool(found and int(found.get('size') or -1) == size and found.get('md5Checksum') == md5)

    def listing(self, folder):
        base = self.root / folder
        try:
            return sorted(p.name for p in base.iterdir() if p.is_file())
        except OSError:
            return []

    def remove(self, folder, name):
        (self.root / folder / name).unlink(missing_ok=True)  # 드라이브 데스크톱이 휴지통으로 보낸다


def confirm_unmet(dest, folder, name, md5, size, issues):
    """G: 복사와 원격 대조는 별개다. 대조 실패의 원인을 기록하고 다른 목적지 배달은 계속한다."""
    issue = 'UNMET23_METADATA_UNAVAILABLE'
    try:
        answer = dest.confirm(folder, name, md5, size)
    except ValueError as error:
        if error.args == ('DRIVE_OAUTH_INVALID',):
            issue = 'DRIVE_OAUTH_INVALID'
        answer = None
    if answer is None:
        issues.append(f'unmet23:{issue}')
    return answer


class Yuhbs:
    """77yuhbs — API. 올리면서 md5를 대조하므로 끝나면 끝난 것이다."""
    needs_confirm = False

    def __init__(self, drive, read_credentials=None):
        self.drive = drive
        self.read_credentials = read_credentials
        self.checked = False

    def refresh_credentials(self):
        if self.read_credentials is not None:
            cred = self.read_credentials()
            if cred != self.drive.cred:
                self.drive = 드라이브.Drive(cred, self.drive.email, rate=self.drive.rate)
                self.checked = False

    def ready(self):
        if not self.checked:
            self.drive.check_account()
            self.checked = True

    def folder(self, name, make=True):
        self.ready()
        return self.drive.folder(REMOTE_ROOT, name, make=make)

    def put(self, path, folder, name=None):
        parent = self.folder(folder)
        name = name or Path(path).name
        same = self.drive.children(parent, name)
        md5, _ = 드라이브.file_hashes(path)
        for f in same:
            if f.get('md5Checksum') == md5:
                return f['id']  # 끊긴 뒤 다시 돌 때 같은 내용을 또 올리지 않는다
        finished, _, _ = self.drive.upload(path, parent, name)
        return finished['id']

    def replace(self, path, folder, name):
        parent = self.folder(folder)
        same = self.drive.children(parent, name)
        if len(same) > 1:
            raise RuntimeError('DRIVE_DUPLICATE_FILE')
        finished, _, _ = self.drive.upload(path, parent, name, file_id=same[0]['id'] if same else None)
        return finished['id']

    def listing(self, folder):
        parent = self.folder(folder, make=False)
        return sorted(f['name'] for f in self.drive.children(parent)) if parent else []

    def remove(self, folder, name):
        parent = self.folder(folder, make=False)
        if parent:
            for f in self.drive.children(parent, name):
                self.drive.trash(f['id'])


@dataclass
class Context:
    home: Path
    temp: Temp
    unmet23: object
    yuhbs: object
    stop_file: Path = None
    public_key: Path = None
    log: object = print
    sleep: object = time.sleep
    hold: object = None         # 참이면 새 조각을 만들지 않는다(휴대폰 핫스팟)
    allow_shrink: bool = False  # --줄어듦허용: 열쇠를 일부러 크게 줄였을 때만
    force_now: bool = False     # --지금: 열쇠를 막 바꿔 3시간을 안 기다리고 올릴 때, 켠 직후에 매일 묶음을 바로 할 때

    def dest(self, name):
        return self.unmet23 if name == 'unmet23' else self.yuhbs

    def stopped(self):
        return bool((self.stop_file and self.stop_file.exists()) or (self.hold and self.hold()))


def deliver(ctx, bundle, part, sidecar):
    """임시 조각을 목적지마다 올린다. 사이드카에 목적지별 결과를 적어 끊겨도 이어 간다. 문제 목록을 준다(비면 모두 끝)."""
    errors = []
    for dest_name in bundle.dests:
        state = sidecar['dests'].get(dest_name) or {}
        if state.get('done'):
            continue
        dest = ctx.dest(dest_name)
        try:
            copied_at = state.get('copiedAt')
            late = False
            if copied_at:
                made = dt.datetime.strptime(copied_at, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc)
                late = (utcnow() - made).total_seconds() > G_VERIFY_GRACE_HOURS * 3600
            if not copied_at or late:
                result = dest.put(part, bundle.name)
                state = {'copiedAt': stamp(), 'id': result}
                if late:
                    errors.append(f'{dest_name}:UNMET23_NOT_VERIFIED')
            if not getattr(dest, 'needs_confirm', False):
                state['done'] = True
            else:
                tries = G_WAIT_TRIES if sidecar['enc'] <= G_WAIT_SMALL_BYTES else 1
                answer = None
                for attempt in range(tries):
                    answer = confirm_unmet(dest, bundle.name, part.name, sidecar['md5'], sidecar['enc'], errors)
                    if answer or answer is None:
                        break
                    if attempt < tries - 1:
                        ctx.sleep(G_WAIT_SECONDS)
                if answer:
                    state['done'], state['verifiedAt'] = True, stamp()
                elif answer is False:
                    state['waiting'] = True
            sidecar['dests'][dest_name] = state
        except (OSError, RuntimeError) as error:
            errors.append(f'{dest_name}:{error_code(error)}')
        write_json(Path(str(part) + '.json'), sidecar)
    return errors


def part_waiting(sidecar, bundle):
    return any(not (sidecar['dests'].get(d) or {}).get('done') for d in bundle.dests)


def record_part(bundle, ledger, part, sidecar):
    """한 곳에라도 대조되면 장부에 적는다. 한 목적지가 막혀도 다른 목적지로 계속 백업하기 위해서다(막힌 쪽은 임시 조각으로 따로 잇는다)."""
    if sidecar.get('committed') or not any((sidecar['dests'].get(d) or {}).get('done') for d in bundle.dests):
        return
    ledger.append({'name': part.name, 'at': sidecar['at'], 'files': len(sidecar['rows']), 'raw': sidecar['raw'], 'enc': sidecar['enc'],
                   'md5': sidecar['md5'], 'sha256': sidecar['sha256'], 'keyId': sidecar.get('keyId'), 'dests': sidecar['dests']})
    if bundle.mode == 'whole':
        # 통째 묶음은 판 하나가 전부다 — 옛 판에만 있던 파일을 남기면 복원 시험이 「장부에는 있는데 안 풀림」으로 센다(11-10 첫 암호 시험의 2건).
        ledger.files = {}
    ledger.commit([tuple(r) for r in sidecar['rows']], time.time(), part.name)
    if sidecar.get('fingerprint'):
        ledger.meta['fingerprint'] = sidecar['fingerprint']
        ledger.meta['wholeAt'] = stamp()
        if sidecar.get('fileCount'):
            ledger.meta['wholeFiles'] = sidecar['fileCount']
        ledger.save_meta()
    sidecar['committed'] = True
    sidecar['recordedWaiting'] = part_waiting(sidecar, bundle)
    if sidecar['recordedWaiting']:
        ledger.meta.setdefault('미완조각', {})[part.name] = stamp()
        ledger.save_meta()
    write_json(Path(str(part) + '.json'), sidecar)


def retire_part(bundle, ledger, part, sidecar):
    """모든 목적지가 끝난 조각만 임시에서 지운다. 지웠으면 True. 막혔던 목적지가 뒤늦게 끝났으면 장부에 마지막 상태를 한 줄 더 적는다(같은 이름은 뒤 줄이 맞다)."""
    if part_waiting(sidecar, bundle):
        return False
    if sidecar.get('recordedWaiting'):
        ledger.append({'name': part.name, 'at': sidecar['at'], 'allDone': True, 'dests': sidecar['dests']})
    pending = ledger.meta.get('미완조각')
    if pending and pending.pop(part.name, None):
        ledger.save_meta()
    part.unlink(missing_ok=True)
    Path(str(part) + '.json').unlink(missing_ok=True)
    return True


def temp_parts(ctx, bundle):
    """임시 자리 어디에 있든 이 묶음의 조각을 찾는다."""
    return [part for folder in ctx.temp.folders(bundle.name) if folder.is_dir() for part in sorted(folder.glob('*.enc'))]


def temp_backlog(ctx, bundle):
    return sum(part.stat().st_size for part in temp_parts(ctx, bundle))


def requeue_lost_parts(bundle, ledger, present):
    """장부에 적었는데 막힌 목적지로 보낼 임시 조각이 없어졌다(폴더 정리, 디스크 교체 등). 그 파일을 장부에서 되돌려 다음 조각이 양쪽으로 다시 가게 한다 — 안 그러면 그 목적지에 영영 안 간다."""
    pending = ledger.meta.get('미완조각') or {}
    lost = [name for name in pending if name not in present]
    if not lost:
        return []
    for name in lost:
        pending.pop(name)
        for arc in [arc for arc, row in ledger.files.items() if row[3] == name]:
            del ledger.files[arc]
    if bundle.mode == 'whole':
        ledger.meta.pop('fingerprint', None)  # 안 바뀐 판으로 치지 않게
        ledger.meta.pop('wholeAt', None)
    write_json(ledger.state_file, ledger.files)
    ledger.save_meta()
    return ['BUNDLE_PART_REQUEUED']  # 저절로 회복되지만 한 번은 알린다 — 왜 없어졌는지 사람이 볼 수 있게


def flush_leftovers(ctx, bundle, ledger):
    """지난 회차가 끊겨 남았거나 한 목적지를 기다리는 조각부터 처리한다. (문제 목록, 아직 남은 조각 수, 새 조각을 막을지).
    막는 것은 어느 곳에도 못 간 조각이 있을 때(같은 파일이 또 묶인다)와 임시가 너무 쌓였을 때뿐이다."""
    for folder in ctx.temp.folders(bundle.name):
        if folder.is_dir():
            for leftover in sorted(folder.glob('*.part')):
                leftover.unlink(missing_ok=True)  # 암호화 도중 끊긴 것(복호화할 수 없다). 묶음 잠금 안이라 다른 회차의 것이 아니다
    errors, waiting, blocked, present = [], 0, False, set()
    for part in temp_parts(ctx, bundle):
        sidecar = read_json(Path(str(part) + '.json'))
        if not sidecar:
            part.unlink(missing_ok=True)  # 사이드카를 쓰기 전에 끊겼다 — 다음 회차가 다시 만든다
            continue
        errors += deliver(ctx, bundle, part, sidecar)
        record_part(bundle, ledger, part, sidecar)
        if not retire_part(bundle, ledger, part, sidecar):
            present.add(part.name)
            waiting += 1
            blocked = blocked or not sidecar.get('committed')
    errors += requeue_lost_parts(bundle, ledger, present)
    if temp_backlog(ctx, bundle) > TEMP_BACKLOG_BYTES:
        blocked = True
        errors.append('BUNDLE_TEMP_BACKLOG')
    return errors, waiting, blocked


def make_and_send(ctx, bundle, ledger, rows, generated, temp_dir, seq, at, fingerprint=None, *, select_meta=None, held=None):
    """held(list)를 주면 온전하지 않아 판을 버렸을 때 못 담은 파일(앞 10개)의 경로와 사유를 넣는다(Fable P2-2)."""
    name = f'{bundle.name}-{at}-{seq:03}-{secrets.token_hex(3)}.tar.zst.enc'
    part = temp_dir / name
    select_meta = select_meta or {}
    prev_sizes = skip_reasons = None
    if bundle.mode == 'whole':
        prev_sizes = {arc: row[0] for arc, row in ledger.files.items() if isinstance(row, (list, tuple)) and row}
        skip_reasons = {}
    info, captured, skipped = seal(rows, generated, part, ctx.public_key, whole_live_retry=(bundle.mode == 'whole'),
                                   max_files=select_meta.get('max_file'), root_links=select_meta.get('root_links'), prev_sizes=prev_sizes,
                                   skip_reasons=skip_reasons)
    if bundle.mode == 'whole' and skipped:
        # 온전하지 않은 열쇠 판은 올리지 않는다 — 복원은 가장 새 판 하나만 받으므로 빠진 열쇠가 그대로 빠진다. 옛 판은 그대로 둔다.
        part.unlink(missing_ok=True)
        # 무엇이 왜 막았는지 경로와 사유 코드만 남긴다 — 파일 내용 · 비밀값은 찍지 않는다(Fable P2-2)
        ctx.log(json.dumps({'묶음': bundle.name, '보류': [{'파일': a, '사유': skip_reasons.get(a, '미상')} for a in skipped[:10]]},
                           ensure_ascii=False))
        if held is not None:
            held.extend({'file': a, 'reason': skip_reasons.get(a, '미상')} for a in skipped[:10])
        return ['WHOLE_BUNDLE_INCOMPLETE'], len(skipped), None, False
    if bundle.mode == 'whole' and sum(r[1] for r in captured) > KEYS_RAW_LIMIT:
        part.unlink(missing_ok=True)  # select 뒤에 커져 상한을 넘었다 — 엉뚱한 것이 끌려온 판으로 본다
        return ['BUNDLE_WHOLE_TOO_BIG'], len(skipped), None, False
    if bundle.mode == 'whole' and fingerprint is not None:
        # 실제로 담긴 판으로 지문을 다시 낸다 — 다음 회차가 같은 파일을 보면 바뀜 없음으로 친다
        fingerprint = fingerprint_of([(None, arc, sz, mt) for arc, sz, mt in sorted(captured)], generated)
    # 암호흐름.cjs inherits SYNK_CORTEX_NATIVE. Only the native stream returns
    # the MD5 of the entire envelope (including header and tag).
    md5 = info.get('encryptedMd5') or 드라이브.file_hashes(part)[0]
    sidecar = {'at': at, 'rows': captured, 'raw': sum(r[1] for r in captured), 'zst': info['bytes'], 'enc': part.stat().st_size, 'md5': md5, 'sha256': info['sha256'],
               'keyId': info.get('keyId'), 'skipped': len(skipped), 'fingerprint': fingerprint, 'fileCount': len(rows) if bundle.mode == 'whole' else None, 'dests': {}}
    write_json(Path(str(part) + '.json'), sidecar)
    errors = deliver(ctx, bundle, part, sidecar)
    record_part(bundle, ledger, part, sidecar)
    waiting = not retire_part(bundle, ledger, part, sidecar)
    return errors, len(skipped), sidecar, waiting


def fingerprint_of(rows, generated):
    digest = hashlib.sha256()
    for _, arc, size, mtime in rows:
        digest.update(f'{arc}\0{size}\0{mtime}\n'.encode('utf-8'))
    for arc in sorted(generated or {}):
        digest.update(arc.encode('utf-8') + b'\0' + hashlib.sha256(generated[arc]).digest())
    return digest.hexdigest()


def whole_keep(names, keep, days=WHOLE_DAILY_DAYS):
    """최근 keep판과, 최근 days일의 그날 첫 판을 남긴다(잘못된 열쇠를 며칠 뒤에 알아채도 되돌릴 판이 있게)."""
    kept = set(names[-keep:]) if keep else set(names)
    firsts = {}
    for name in names:
        firsts.setdefault(PART_NAME.match(name)['at'][:8], name)
    return kept | {firsts[day] for day in sorted(firsts)[-days:]}


def prune_whole(ctx, bundle):
    """whole 묶음의 옛 판을 치운다. 지우기는 휴지통으로 가고, 이름이 꼴에 맞는 것만 건드린다."""
    for dest in bundle.dests:
        names = sorted(n for n in ctx.dest(dest).listing(bundle.name) if PART_NAME.match(n) and PART_NAME.match(n)['bundle'] == bundle.name)
        keep = whole_keep(names, bundle.keep)
        for old in names:
            if old not in keep:
                ctx.dest(dest).remove(bundle.name, old)


def hours_since(moment):
    made = dt.datetime.strptime(moment, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc)
    return (utcnow() - made).total_seconds() / 3600


def key_id_of(pem_text):
    body = ''.join(line for line in pem_text.splitlines() if line and not line.startswith('-----'))
    return hashlib.sha256(base64.b64decode(body)).hexdigest()[:16]


def publish_key_files(ctx, bundle, ledger):
    """복호화에 쓰는 공개키 · 잠긴 비밀키를 목적지에 둔다(잠긴 비밀키는 유호님 암호 없이는 못 쓴다). 열쇠 번호가 붙은 판은 지우지 않아, 열쇠를 바꿔도 옛 암호문을 풀 수 있다."""
    keys = ctx.home / '.synk-backup-key'
    issues = []
    done = ledger.meta.setdefault('keyFiles', {})     # API로 올려 대조까지 끝난 것(77yuhbs)
    copies = ledger.meta.setdefault('keyCopies', {})  # G:로 넣은 때. unmet23은 끝 표시를 두지 않고 회차마다 원격 메타데이터를 본다
    public = keys / '공개키.pem'
    try:
        key_id = key_id_of(public.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return ['KEY_FILE_MISSING']
    for source, names in ((public, ('공개키.pem', f'공개키-{key_id}.pem')), (keys / '비밀키_잠금.json', ('비밀키_잠금.json', f'비밀키_잠금-{key_id}.json'))):
        if not source.is_file():
            issues.append('KEY_FILE_MISSING')
            continue
        md5, digest = 드라이브.file_hashes(source)
        size = source.stat().st_size
        for name in names:
            for dest_name in bundle.dests:
                key = f'{dest_name}:{name}'
                dest = ctx.dest(dest_name)
                try:
                    if not getattr(dest, 'needs_confirm', False):
                        if done.get(key) != digest:
                            dest.replace(source, bundle.name, name)  # 같은 이름 파일이 둘 생기지 않게 갈아 끼운다
                            done[key] = digest
                        continue
                    answer = confirm_unmet(dest, bundle.name, name, md5, size, issues)
                    if answer:
                        copies.pop(key, None)
                        continue
                    copied = copies.get(key)
                    if copied and copied.get('sha') == digest:
                        if hours_since(copied['at']) <= G_VERIFY_GRACE_HOURS:
                            continue  # 아직 올라가는 중이다
                        if answer is not None:
                            issues.append(f'{dest_name}:UNMET23_NOT_VERIFIED')
                    dest.put(source, bundle.name, name)
                    copies[key] = {'sha': digest, 'at': stamp()}
                except (OSError, RuntimeError) as error:
                    issues.append(f'{dest_name}:{error_code(error)}')
    ledger.save_meta()
    return issues


def run_bundle(ctx, bundle, heartbeat=lambda: None):
    report = {'bundle': bundle.name, 'mode': bundle.mode, 'made': 0, 'rawBytes': 0, 'encBytes': 0, 'files': 0, 'deferred': 0, 'skipped': 0,
              'issues': [], 'unchanged': False, 'waiting': 0}
    try:
        with BundleLock(ctx.temp.lock_file(bundle.name)):
            _run_locked(ctx, bundle, heartbeat, report)
            if report['waiting']:
                # 잠금 안에서 이 회차가 기다리는 조각을 적어 둔다. settle은 이 조각들이 장부에 모든 목적지 도착으로 적혔을 때만
                # 앞선 목적지 오류를 늦은 배달로 지운다(잠금 밖 대기 중에 다른 회차가 잃은 조각을 되돌렸으면 지우지 않는다)
                report['waitingParts'] = [part.name for part in temp_parts(ctx, bundle)]
    except BundleBusy:
        report['busy'] = True  # 다른 회차가 이 묶음을 돌고 있다 — 그 회차가 끝낸다
    return report


def _add_part(report, sidecar, skipped):
    if sidecar is None:  # 온전하지 않아 버린 판
        report['skipped'] += skipped
        return
    report['made'] += 1
    report['rawBytes'] += sidecar['raw']
    report['encBytes'] += sidecar['enc']
    report['files'] += len(sidecar['rows'])
    report['skipped'] += skipped


def _run_locked(ctx, bundle, heartbeat, report):
    ledger = Ledger(ctx.home, bundle.name)
    errors, waiting, blocked = flush_leftovers(ctx, bundle, ledger)
    report['issues'] += errors
    report['waiting'] = waiting
    if blocked:
        report['cutShort'] = True  # 새 조각을 못 만든 회차다 — 남은 조각이 나중에 올라가도 오늘 판은 덜 됐다(settle이 오류를 지우지 않는다)
        if bundle.name == '열쇠':
            report['issues'] += publish_key_files(ctx, bundle, ledger)
        return
    temp_dir = ctx.temp.root() / bundle.name  # 남은 조각을 보낸 뒤에 고른다 — 그것으로 자리가 날 수 있다
    temp_dir.mkdir(parents=True, exist_ok=True)
    now = time.time()
    list_problems = []
    select_meta = {}
    rows = select(bundle, ctx.home, list_problems, meta=select_meta)
    report['selected'] = len(rows)
    report['listErrors'] = len(list_problems)
    generated = bundle.generated(ctx.home) if bundle.generated else {}
    at = utcnow().strftime('%Y%m%dT%H%M%SZ')
    if bundle.mode == 'whole':
        last_count = ledger.meta.get('wholeFiles')
        if sum(r[2] for r in rows) > KEYS_RAW_LIMIT:
            report['issues'].append('BUNDLE_WHOLE_TOO_BIG')
        elif list_problems:
            # 못 걸은 폴더 · 빈 필수 폴더가 있으면 줄어든 판을 온전한 판으로 치지 않는다.
            report['issues'].append('WHOLE_BUNDLE_LIST_ERROR')
        elif last_count and len(rows) < last_count * (1 - WHOLE_SHRINK_LIMIT) and not ctx.allow_shrink:
            report['issues'].append('WHOLE_BUNDLE_SHRANK')
        else:
            fingerprint = fingerprint_of(rows, generated)
            if ledger.meta.get('fingerprint') == fingerprint:
                report['unchanged'] = True
            elif ledger.meta.get('wholeAt') and hours_since(ledger.meta['wholeAt']) < WHOLE_MIN_HOURS and not ctx.force_now:
                report['notDue'] = True
            else:
                held = []
                problems, skipped, sidecar, part_wait = make_and_send(ctx, bundle, ledger, rows, generated, temp_dir, 1, at, fingerprint,
                                                                      select_meta=select_meta, held=held)
                report['issues'] += problems
                if held:
                    report['skippedFiles'] = held  # 보류한 파일 경로와 사유 코드(앞 10개)
                _add_part(report, sidecar, skipped)
                report['waiting'] += int(part_wait)
                if sidecar is not None and not problems and not part_wait:
                    prune_whole(ctx, bundle)
        if bundle.name == '열쇠':
            report['issues'] += publish_key_files(ctx, bundle, ledger)
        return
    if list_problems:
        report['issues'].append('BUNDLE_LIST_ERROR')  # 올릴 수 있는 것은 올리고 알린다(못 걸은 곳은 다음 회차가 다시 본다)
    todo, deferred = changed_files(rows, ledger, bundle, now)
    report['deferred'] = deferred
    ledger.save_meta()
    plan = list(batches(todo))
    for seq, batch in enumerate(plan, 1):
        if ctx.stopped():
            report['issues'].append('BUNDLE_STOPPED')
            break
        problems, skipped, sidecar, part_wait = make_and_send(ctx, bundle, ledger, batch, None, temp_dir, seq, at, select_meta=select_meta)
        _add_part(report, sidecar, skipped)
        ctx.log(json.dumps({'묶음': bundle.name, '조각': seq, '원문MB': sidecar['raw'] >> 20, '암호문MB': sidecar['enc'] >> 20}, ensure_ascii=False))
        heartbeat()
        report['issues'] += problems
        report['waiting'] += int(part_wait)
        if not sidecar.get('committed'):  # 어느 곳에도 못 갔으면 멈춘다. 한쪽만 막혔으면 다음 조각을 잇는다
            if seq < len(plan):
                report['cutShort'] = True  # 남은 파일을 오늘 못 묶었다. 마지막 조각이면 묶을 것은 다 묶었으니 settle이 늦게 보내면 지울 수 있다
            break
        if part_wait and temp_backlog(ctx, bundle) > TEMP_BACKLOG_BYTES:
            report['issues'].append('BUNDLE_TEMP_BACKLOG')
            break


def settle(ctx, table, reports, tries=SETTLE_TRIES, wait=SETTLE_SECONDS):
    """회차 끝에 G:로 넣은 조각이 올라가기를 기다려 같은 회차에 끝낸다. 안 그러면 큰 조각은 다음 날까지 「대기」로 남아 영수증이 늘 대기다."""
    for _ in range(tries):
        names = [name for name, report in reports.items() if report.get('waiting')]
        if not names or ctx.stopped():
            return
        ctx.sleep(wait)
        for name in names:
            try:
                with BundleLock(ctx.temp.lock_file(name)):
                    ledger = Ledger(ctx.home, name)
                    errors, left, _ = flush_leftovers(ctx, table[name], ledger)
            except BundleBusy:
                continue
            except (OSError, RuntimeError, ValueError) as error:
                reports[name]['issues'] = list(dict.fromkeys(reports[name].get('issues', []) + [f'{name}:{error_code(error)}']))
                continue
            reports[name]['waiting'] = left
            reports[name]['issues'] = list(dict.fromkeys(reports[name].get('issues', []) + errors))
            if not left and not errors:
                parts = reports[name].get('waitingParts') or []
                if parts and not delivered_everywhere(table[name], ledger, parts):
                    # 기다리던 조각이 장부에 도착으로 적히지 않은 채 임시에서 사라졌다(다른 회차가 잃은 조각을 되돌렸다).
                    # 그 파일은 다음 회차가 다시 묶지만 오늘 판은 성공으로 치지 않는다(GPT 검수 backup-drive-403-b GA1)
                    reports[name]['issues'] = list(dict.fromkeys(reports[name]['issues'] + ['BUNDLE_PART_REQUEUED']))
                else:
                    clear_late_deliveries(ctx, table[name], reports[name], ledger)


INDEX_WAIT, INDEX_LIMIT = 600, 1800  # 초. 전송 잠금을 기다릴 시간과, 기다림까지 더한 전체 시간


def refresh_restore_index(home):
    """창고장부가 나가기 직전에 복원 목록(원본_복원목록 · 서버_복원목록)을 새로 쓴다. 원본창고의 대조는 12-24부터 이 목록을 다시 쓰지 않아서,
    여기서 부르지 않으면 하루 전 목록이 나간다. 못 써도 장부는 그대로 내보낸다: 어느 파일이 어디에 올라갔는지의 원본(upload-done.jsonl)은 같은
    묶음에 들어 있고, 서른 시간 넘게 못 쓰면 원본창고의 다음 대조가 스스로 쓴다. 전송 잠금은 정한 시간만 기다린다(11-08 조용히 멈춘 일)."""
    tool = home / 'Documents' / 'SYNK_원본창고' / '창고.py'
    if not tool.is_file():
        return None
    try:
        done = subprocess.run([sys.executable, '-X', 'utf8', '-B', str(tool), '복원목록', str(INDEX_WAIT)], cwd=tool.parent,
                              stdin=subprocess.DEVNULL, capture_output=True, timeout=INDEX_LIMIT, creationflags=CREATE_NO_WINDOW)
        fresh = done.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        fresh = False
    print(json.dumps({'복원목록': '새로 씀' if fresh else '못 씀, 있던 목록으로 나감'}, ensure_ascii=False), flush=True)
    return fresh


# G:가 늦게 대조된 일은 조각이 끝내 올라가도 알린다(G: 동기화가 밀리는 신호다). 나머지 목적지 오류만 늦은 배달로 지운다.
LATE_KEEP = ('UNMET23_NOT_VERIFIED', 'UNMET23_METADATA_UNAVAILABLE', 'DRIVE_OAUTH_INVALID')


def delivered_everywhere(bundle, ledger, names):
    """장부에서 이 조각들의 마지막 줄이 모든 목적지 도착(allDone이거나 목적지마다 done)인가. 임시에서 없어져 되돌린 조각
    (requeue_lost_parts)은 그런 줄이 없다 — 조각이 남지 않았다는 것만으로는 배달됐다고 보지 않는다(GPT 검수 backup-drive-403 GA1)."""
    wanted, latest = set(names), {}
    for row in ledger.parts():
        if row.get('name') in wanted:
            latest[row['name']] = row
    def done(row):
        return bool(row.get('allDone')) or all(((row.get('dests') or {}).get(d) or {}).get('done') for d in bundle.dests)
    return all(name in latest and done(latest[name]) for name in wanted)


def clear_late_deliveries(ctx, bundle, report, ledger=None):
    """같은 회차 안에서 남은 조각이 모두 올라갔으면, 그 조각들이 앞서 받은 목적지 오류(예: 77yuhbs:DRIVE_UPLOAD_HTTP_403)를 지우고
    lateDelivered에 옮겨 적는다. 자료는 다 올라갔는데 영수증만 실패로 남던 일(12-04 05:30~05:53 403, 05:55 같은 조각 배달)을 막는다.
    회차가 끊겨 새 조각을 덜 만든 날(cutShort)과, settle이 다시 보내지 않는 열쇠 파일 오류가 섞이는 열쇠 묶음은 그대로 둔다.
    회차 끝에 기다리던 조각(waitingParts)이 장부에 모든 목적지 도착으로 적혀 있어야 지운다."""
    if report.get('cutShort') or bundle.name == '열쇠':
        return
    late = [i for i in report.get('issues', []) if str(i).partition(':')[0] in bundle.dests and str(i).partition(':')[2] not in LATE_KEEP]
    if not late:
        return
    parts = report.get('waitingParts') or []
    if not parts or not delivered_everywhere(bundle, ledger or Ledger(ctx.home, bundle.name), parts):
        return
    report['issues'] = [i for i in report['issues'] if i not in late]
    report['lateDelivered'] = list(dict.fromkeys(report.get('lateDelivered', []) + late))
    ctx.log(json.dumps({'묶음': bundle.name, '늦게배달': report['lateDelivered']}, ensure_ascii=False))


def confirm_zip(ctx, state, report):
    """지난 회차에 G:로 넣은 zip이 올라갔는지 본다. 올라가기 전에는 끝난 것으로 치지 않고, 48시간이 지나면 알리고 다시 넣는다."""
    pending = state.get('unmet23Pending')
    if not pending:
        return
    answer = True
    if getattr(ctx.unmet23, 'needs_confirm', False):
        answer = confirm_unmet(ctx.unmet23, '작업방식', '작업방식-최신.zip', pending['md5'], pending['size'], report['issues'])
    if answer:
        state.setdefault('dests', {})['unmet23'] = stamp()
        state['unmet23Head'] = pending['head']
        state.pop('unmet23Pending', None)
        state.pop('unmet23PendingSince', None)
        return
    # 새 판이 3시간마다 나와 pending이 계속 바뀌어도, 대조가 한 번도 안 된 기간을 따로 잰다.
    if answer is False and hours_since(state.get('unmet23PendingSince') or pending['at']) > G_VERIFY_GRACE_HOURS:
        report['issues'].append('unmet23:UNMET23_NOT_VERIFIED')
    if hours_since(pending['at']) > G_VERIFY_GRACE_HOURS:
        state.pop('unmet23Pending', None)  # 같은 판이어도 다시 넣는다


def publish_workmethod(ctx, mirror, keep_daily=14, keep_monthly=12, run=subprocess.run, interval=3 * 3600):
    """거울 저장소의 지금 판을 unmet23(평문 zip)과 77yuhbs(암호 tar)에 둔다. 판이 그대로거나 지난 올림에서 interval이 안 지났으면 아무것도 안 한다."""
    mirror = Path(mirror)
    state_file = state_root(ctx.home) / '작업방식_드라이브.json'
    state = read_json(state_file, {}) or {}
    head = run(['git', '-C', str(mirror), 'rev-parse', 'HEAD'], capture_output=True, text=True, creationflags=CREATE_NO_WINDOW, check=True).stdout.strip()
    report = {'head': head, 'issues': [], 'unchanged': False, 'dests': {}}
    temp_dir = ctx.temp.root() / '작업방식'
    temp_dir.mkdir(parents=True, exist_ok=True)
    try:
        lock = BundleLock(temp_dir / '.묶음잠금')
        lock.__enter__()
    except BundleBusy:
        report['busy'] = True
        return report
    try:
        confirm_zip(ctx, state, report)
        same_head = state.get('head') == head
        dests = dict(state.get('dests', {})) if same_head else {}
        if state.get('unmet23Head') == head and state.get('dests', {}).get('unmet23'):
            dests['unmet23'] = state['dests']['unmet23']
        waiting_same_head = (state.get('unmet23Pending') or {}).get('head') == head
        if dests.get('unmet23') and dests.get('77yuhbs'):
            report['unchanged'] = True
            report['dests'] = dests
            write_json(state_file, {**state, 'dests': dests})
            return report
        last = state.get('at')
        since = (utcnow() - dt.datetime.strptime(last, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=dt.timezone.utc)).total_seconds() if last else None
        if not same_head and since is not None and since < interval:
            # 판은 30분마다 바뀌지만 드라이브에는 3시간마다만 보낸다(같은 판의 재시도는 바로 한다). GitHub에는 이미 올라갔다.
            report['notDue'] = True
            write_json(state_file, state)
            return report
        if same_head and waiting_same_head and dests.get('77yuhbs'):
            report['waiting'] = True  # 넣어 둔 zip이 올라가기를 기다린다
            write_json(state_file, state)
            return report
        day = utcnow().astimezone(dt.timezone(dt.timedelta(hours=9))).strftime('%Y%m%d')
        zip_file, zip_enc = temp_dir / '작업방식-최신.zip', temp_dir / '작업방식-최신.zip.enc'
        run(['git', '-C', str(mirror), '-c', 'core.quotepath=false', 'archive', '--format=zip', '--prefix=SYNK_복원시작/', '-o', str(zip_file), head],
            check=True, creationflags=CREATE_NO_WINDOW)
        report['zipBytes'] = zip_file.stat().st_size
        # unmet23 — 평문 zip. 암호를 잊어도 작업 방식은 여기와 GitHub에 남는다. 날짜 판은 그날 첫 올림에만 만든다(올리는 양을 줄인다).
        if not dests.get('unmet23') and not waiting_same_head:
            md5, _ = 드라이브.file_hashes(zip_file)
            try:
                ctx.unmet23.put(zip_file, '작업방식', '작업방식-최신.zip')
                if f'작업방식-{day}.zip' not in ctx.unmet23.listing('작업방식'):
                    ctx.unmet23.put(zip_file, '작업방식', f'작업방식-{day}.zip')
                prune_dated(ctx.unmet23, DATED_ZIP, keep_daily, keep_monthly)
                state['unmet23Pending'] = {'head': head, 'md5': md5, 'size': zip_file.stat().st_size, 'at': stamp()}
                state.setdefault('unmet23PendingSince', stamp())
                if not getattr(ctx.unmet23, 'needs_confirm', False):
                    confirm_zip(ctx, state, report)
                    if state.get('unmet23Head') == head:
                        dests['unmet23'] = state['dests']['unmet23']
            except (OSError, RuntimeError) as error:
                report['issues'].append(f'unmet23:{error_code(error)}')
        # 77yuhbs — 같은 zip을 잠근 것. 서버의 clasp 열쇠가 닿는 곳이라 평문으로 두지 않는다.
        if not dests.get('77yuhbs'):
            try:
                encrypt_file(zip_file, zip_enc, ctx.public_key, run)
                ctx.yuhbs.replace(zip_enc, '작업방식', '작업방식-최신.zip.enc')
                if f'작업방식-{day}.zip.enc' not in ctx.yuhbs.listing('작업방식'):
                    ctx.yuhbs.replace(zip_enc, '작업방식', f'작업방식-{day}.zip.enc')
                prune_dated(ctx.yuhbs, DATED_ENC, keep_daily, keep_monthly)
                dests['77yuhbs'] = stamp()
            except (OSError, RuntimeError, subprocess.SubprocessError) as error:
                report['issues'].append(f'77yuhbs:{error_code(error)}')
        zip_file.unlink(missing_ok=True)
        zip_enc.unlink(missing_ok=True)
        report['dests'] = dests
        # 실패한 회차는 시각을 안 남긴다 — 새 판이 나와도 3시간을 기다리지 않고 바로 다시 한다.
        write_json(state_file, {**state, 'head': head, 'dests': dests, 'at': state.get('at') if report['issues'] else stamp()})
        return report
    finally:
        lock.__exit__()


def encrypt_file(source, out, public_key, run=subprocess.run):
    out = Path(out)
    args = [node_path(), str(CODE / '암호흐름.cjs'), str(out), out.name[:-4]]
    if public_key:
        args += ['--공개키', str(public_key)]
    with open(source, 'rb') as stream:
        done = run(args, stdin=stream, capture_output=True, creationflags=CREATE_NO_WINDOW)
    if done.returncode != 0:
        out.unlink(missing_ok=True)
        raise RuntimeError('WORKMETHOD_ENCRYPT_FAILED')


def prune_dated(dest, pattern, keep_daily, keep_monthly):
    """일별 판은 최근 keep_daily개와 달마다 첫 판 keep_monthly개만 남긴다."""
    names = sorted(n for n in dest.listing('작업방식') if pattern.match(n))
    keep = set(names[-keep_daily:])
    months = {}
    for name in names:
        months.setdefault(pattern.match(name)[1][:6], name)
    keep |= set(months[m] for m in sorted(months)[-keep_monthly:])
    for name in names:
        if name not in keep:
            dest.remove('작업방식', name)


# 작업 기록 묶음의 OneDrive 사본(커밋 전 소스)은 새 노트북의 OneDrive 폴더에 풀지 않는다 — 풀면 OneDrive가 동기화를 시작한다.
RESTORE_REMAP = (('OneDrive/', 'SYNK복원_작업기록/'),)


def restore_name(name):
    for old, new in RESTORE_REMAP:
        if name.startswith(old):
            return new + name[len(old):]
    return name


def place_no_clobber(partial, target):
    """다 쓴 임시 파일을 제자리로. 그새 누가 만들었으면 FileExistsError다 — 윈도우 rename은 대상이 있으면 실패하고, 그 밖은 하드 링크로 같은 동작을 한다."""
    if os.name == 'nt':
        os.rename(partial, target)
    else:
        os.link(partial, target)
        os.unlink(partial)


def open_private(path):
    """복원 임시 파일을 처음부터 0600으로 새로 만든다(O_EXCL). POSIX umask 022에서도 비밀 · 토큰 파일이 0644로 보이는 순간이 없다."""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_BINARY', 0), 0o600)
    try:
        if hasattr(os, 'fchmod'):
            os.fchmod(fd, 0o600)
        return os.fdopen(fd, 'wb')
    except BaseException:
        os.close(fd)
        raise


def extract(archive, home):
    """복호화된 묶음을 집 아래에 푼다. 이미 있는 파일은 건너뛴다. 집 밖 경로 · 링크는 풀지 않는다.
    조각 끝의 sha256 목록과 다른 파일은 지워 더 옛 조각이 채우게 한다."""
    home = Path(home).resolve()
    counts = {'풀림': 0, '건너뜀': 0, '거절': 0, '실패': 0, '손상': 0, '바이트': 0, '손상이름': []}
    written, manifest = {}, None
    with tarfile.open(archive, mode='r:zst') as tar:
        for member in tar:
            if not member.isfile():
                if not member.isdir():
                    counts['거절'] += 1
                continue
            name = member.name.replace('\\', '/')
            parts = name.split('/')
            if name.startswith('/') or re.match(r'^[A-Za-z]:', name) or '..' in parts or '' in parts:
                counts['거절'] += 1
                continue
            if name.startswith(MANIFEST_DIR):
                manifest = json.load(tar.extractfile(member))
                continue
            target = home.joinpath(*restore_name(name).split('/'))
            try:
                target.resolve().relative_to(home)
            except ValueError:
                counts['거절'] += 1
                continue
            if os.path.lexists(target):
                counts['건너뜀'] += 1
                continue
            # 긴 파일 이름에 접미를 붙이면 ext4 255바이트 한도를 넘길 수 있어 고정 짧은 임시 이름을 쓴다.
            partial = target.with_name(f'.복원{os.getpid()}.{secrets.token_hex(4)}.part')
            try:
                target.parent.mkdir(parents=True, exist_ok=True)
            except OSError:  # 폴더 자리에 파일이 있는 경우 등
                counts['실패'] += 1
                continue
            created = False
            try:
                source = tar.extractfile(member)
                digest = hashlib.sha256()
                with open_private(partial) as out:
                    created = True
                    while block := source.read(1 << 20):
                        digest.update(block)
                        out.write(block)
                os.utime(partial, (member.mtime, member.mtime))
                place_no_clobber(partial, target)
            except FileExistsError:
                if created:
                    try:
                        partial.unlink(missing_ok=True)
                    except OSError:
                        pass
                    counts['건너뜀'] += 1
                else:
                    counts['실패'] += 1
                continue
            except OSError:
                if created:
                    try:
                        partial.unlink(missing_ok=True)
                    except OSError:
                        pass
                counts['실패'] += 1
                continue
            written[name] = (target, digest.hexdigest(), member.size)
            counts['풀림'] += 1
            counts['바이트'] += member.size
    for row in manifest or []:
        arc, _, want = row
        got = written.get(arc)
        if got and got[1] != want:
            got[0].unlink(missing_ok=True)
            counts['풀림'] -= 1
            counts['바이트'] -= got[2]
            counts['손상'] += 1  # 묶을 때 줄어든 파일(want가 None)도 센다 — 더 옛 조각이 채웠는지는 복원풀기가 끝에 다시 본다
            counts['손상이름'].append(restore_name(arc))
    return counts


def connect_yuhbs(home, rate=None):
    directory = home / '.synk-drive-77yuhbs'
    def read_credentials():
        return 드라이브.read_cred(directory / 'drive-oauth.json', directory / '.clasprc.json')

    return Yuhbs(드라이브.Drive(read_credentials(), EMAIL_20TB, rate=rate), read_credentials)


def fetch(yuhbs, names, folder):
    """묶음을 받을 때 복원 대상 집의 자격을 다시 본다. 열쇠가 풀렸으면 전용 토큰으로 갈아탄다."""
    folder = Path(folder)
    got = {}
    for name in names:
        yuhbs.refresh_credentials()
        parent = yuhbs.folder(name, make=False)
        rows = yuhbs.drive.children(parent) if parent else []
        rows = (r for r in rows if PART_NAME.match(r['name']))
        if name == '열쇠':
            latest = max(rows, key=lambda r: r['name'], default=None)
            rows = [latest] if latest is not None else []
        count = 0
        for row in rows:
            dest = folder / name / row['name']
            md5, size = row.get('md5Checksum'), row.get('size')
            if md5 and dest.is_file() and 드라이브.download_matches(dest, md5, size):
                count += 1
                continue
            yuhbs.drive.download(row['id'], dest, md5, size)
            count += 1
        got[name] = count
    return got


def make_context(home, public_key=None, big=True):
    """big=False(열쇠 회차, 1MB 남짓)면 핫스팟에서도 그대로 올린다 — 10-21 기준은 1GB 넘는 일만 미룸."""
    vault = home / 'Documents' / 'SYNK_원본창고'
    hold = 드라이브.on_hotspot if big else None
    rate = 드라이브.Rate(vault / 'upload.mbps', hold=hold)
    rate.holding = bool(hold and hold())
    rate.start()

    def unmet_drive():
        cred = 드라이브.read_cred(home / '.synk-drive-unmet23' / 'drive-oauth.json', home / '.clasprc.json')
        drive = 드라이브.Drive(cred, EMAIL_5TB)
        drive.check_account()
        return drive

    return Context(home=home, temp=Temp(home), unmet23=UnmetG(Path('G:/내 드라이브') / REMOTE_ROOT, unmet_drive), yuhbs=connect_yuhbs(home, rate),
                   stop_file=vault / 'upload.stop', public_key=public_key, hold=hold)


def running(prior):
    """도는 중인 회차의 영수증."""
    return {'schemaVersion': 1, 'status': 'running', 'pid': os.getpid(), 'startedAt': stamp(), 'heartbeatAt': stamp(),
            'lastSuccessAt': prior.get('lastSuccessAt'), 'bundles': {}, 'issues': []}


class Receipt:
    """통합 감시(tools/backup-health.py)가 읽는 영수증. 도는 동안 30초마다 숨소리를 남긴다."""

    def __init__(self, path):
        self.path = Path(path)
        self.body = running(read_json(self.path, {}) or {})
        self.stop = threading.Event()
        self.lock = threading.Lock()
        self.save()
        self.thread = threading.Thread(target=self._beat, daemon=True)
        self.thread.start()

    def save(self, quiet=True):
        """숨소리 쓰기는 한 번 못 써도 넘어간다 — 다음 숨소리가 다시 쓴다. 숨소리 스레드가 죽거나 묶음이 중간에 멈추면 멀쩡한 회차가 「중단」으로 보인다."""
        with self.lock:
            self.body['heartbeatAt'] = stamp()
            try:
                write_json(self.path, self.body)
            except OSError:
                if not quiet:
                    raise

    def _beat(self):
        while not self.stop.wait(30):
            self.save()

    def finish(self, issues, reports):
        self.stop.set()
        self.body['bundles'] = reports
        self.body['issues'] = [{'code': re.sub(r'[^A-Z0-9_]', '_', str(i).split(':')[-1].upper())[:90] or 'BUNDLE_FAILED'} for i in dict.fromkeys(issues)]
        unfinished = any(r.get('waiting') or r.get('busy') for r in reports.values())
        if issues and all('BUNDLE_STOPPED' in str(i) for i in issues):
            self.body['status'] = 'paused'
        elif issues:
            self.body['status'] = 'partial_failure'
        else:
            # 대조를 기다리거나 다른 회차가 잡은 묶음이 있으면 아직 끝이 아니다(한 목적지에는 갔어도 다른 곳은 임시 조각으로 남아 있다).
            self.body['status'] = 'pending' if unfinished else 'success'
        self.body['finishedAt'] = self.body['checkedAt'] = stamp()
        if self.body['status'] == 'success':
            self.body['lastSuccessAt'] = self.body['finishedAt']
        self.save(quiet=False)  # 끝 영수증은 못 쓰면 알려야 한다(감시가 낡은 「도는 중」을 보게 된다)


def up_seconds():
    """노트북을 켠 뒤 지난 초(잔 시간도 든다)."""
    if os.name != 'nt':
        return float('inf')
    clock = ctypes.WinDLL('kernel32').GetTickCount64
    clock.restype = ctypes.c_ulonglong
    return clock() / 1000


def wait_after_boot(ctx, receipt):
    """밤새 굳었던 노트북을 켜면 놓친 예약이 한꺼번에 시작한다. 12-23에는 열여섯 개가 겹쳐 이 묶음만 3.7시간이 걸렸다. 건너뛰지 않고 늦춘다.
    회차가 아무것도 살피기 전에 부른다. 두 시간 전에 본 것(핫스팟, 다른 PC, 묶을 자리)을 믿고 시작하지 않게."""
    body, mine = running(read_json(receipt, {}) or {}), None
    while (left := AFTER_BOOT_SECONDS - up_seconds()) > 0:
        if mine is None or read_json(receipt) == mine:  # 그새 손으로 돌린 회차의 영수증은 덮지 않는다
            beat = dict(body, heartbeatAt=stamp())
            try:
                write_json(receipt, beat)
                mine = beat
            except OSError:
                pass  # 다음 숨소리가 다시 쓴다
        ctx.sleep(min(left, 30))


def keep_breathing(path, every=60):
    """부른 쪽(작업방식.cjs)이 기다리는 동안 그 영수증에 숨소리를 남긴다. 통합 감시는 15분 끊기면 중단으로 본다."""
    def loop():
        while True:
            time.sleep(every)
            body = read_json(path)
            if isinstance(body, dict) and body.get('status') == 'running':
                body['heartbeatAt'] = stamp()
                try:
                    write_json(path, body)
                except OSError:
                    pass  # 다음 숨소리가 다시 쓴다
    threading.Thread(target=loop, daemon=True).start()


def command_list(home, names, show_names):
    table = define_bundles(home)
    for name in names or table:
        bundle = table[name]
        rows = select(bundle, home)
        ledger = Ledger(home, name)
        todo, deferred = changed_files(rows, ledger, bundle, time.time()) if bundle.mode == 'incremental' else (rows, 0)
        print(json.dumps({'묶음': name, '파일': len(rows), '원문MB': round(sum(r[2] for r in rows) / (1 << 20), 1),
                          '올릴파일': len(todo), '올릴MB': round(sum(r[2] for r in todo) / (1 << 20), 1), '미룸': deferred, '목적지': bundle.dests}, ensure_ascii=False))
        if show_names:
            for row in rows:
                print(f'  {row[2]:>12} {row[1]}')
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('명령', choices=['전부', '열쇠', '작업방식', '목록', '받기', '풀기', '묶음'])
    parser.add_argument('대상', nargs='*')
    parser.add_argument('--거울')
    parser.add_argument('--이름', action='store_true')
    parser.add_argument('--폴더')
    parser.add_argument('--집')
    parser.add_argument('--숨소리')
    parser.add_argument('--줄어듦허용', action='store_true')
    parser.add_argument('--지금', action='store_true')
    args = parser.parse_args(argv)
    home = Path(args.집 or os.environ.get('SYNK_복원_집') or Path.home())
    if args.명령 == '목록':
        return command_list(home, args.대상, args.이름)
    if args.명령 == '풀기':
        print(json.dumps(extract(args.대상[0], home), ensure_ascii=False))
        return 0
    if args.숨소리:
        keep_breathing(args.숨소리)
    if args.명령 == '받기':
        print(json.dumps(fetch(connect_yuhbs(home), args.대상, args.폴더), ensure_ascii=False))
        return 0
    ctx = make_context(home, big=args.명령 != '열쇠')
    ctx.allow_shrink = args.줄어듦허용
    ctx.force_now = args.지금
    root = state_root(home)
    if args.명령 == '전부' and not args.지금:
        wait_after_boot(ctx, root / '묶음.json')
    table = define_bundles(home)
    if (root / OTHER_PC_MARKER).exists():
        # 다른 노트북이 작업 방식을 먼저 올렸다. 이 PC가 옛 노트북이면 드라이브를 덮으면 안 된다(작업방식.cjs가 push 거절 때 쓴다).
        print(json.dumps({'issues': ['ANOTHER_PC_AHEAD']}), flush=True)
        return 1
    if args.명령 == '작업방식':
        if ctx.stopped():
            print(json.dumps({'stopped': True, 'issues': []}), flush=True)  # GitHub에는 올라갔다. 드라이브는 와이파이로 돌아온 뒤에
            return 0
        mirror = Path(args.거울) if args.거울 else home / 'AppData' / 'Local' / 'synk' / '작업방식'
        report = publish_workmethod(ctx, mirror)
        print(json.dumps(report, ensure_ascii=False))
        return 1 if report['issues'] else 0
    names = ['열쇠'] if args.명령 == '열쇠' else (args.대상 or list(DAILY))
    # 열쇠만 도는 30분 회차는 매일 회차의 영수증을 덮지 않는다.
    receipt = Receipt(root / ('열쇠.json' if args.명령 == '열쇠' else '묶음.json'))
    issues, reports = [], {}
    for name in names:
        if ctx.stopped():
            issues.append('BUNDLE_STOPPED')
            break
        if name == '창고장부':
            settle(ctx, table, reports)  # 다른 묶음의 대조가 끝난 장부가 오늘 판에 들어가게
            refresh_restore_index(home)
        try:
            report = run_bundle(ctx, table[name], receipt.save)
        except (OSError, RuntimeError, ValueError, KeyError) as error:
            report = {'bundle': name, 'issues': [f'{name}:{error_code(error)}']}
        reports[name] = report
        print(json.dumps(report, ensure_ascii=False), flush=True)
    if args.명령 != '열쇠':  # 열쇠는 작업방식.cjs가 기다리는 회차다. 대조는 다음 30분 회차가 한다
        settle(ctx, table, reports)
    for report in reports.values():
        issues += report.get('issues', [])
    receipt.finish(issues, reports)
    return 1 if issues and not all('BUNDLE_STOPPED' in str(i) for i in issues) else 0


if __name__ == '__main__':
    sys.exit(main())
