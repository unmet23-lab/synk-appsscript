"""코랩 도구가 함께 쓰는 규칙: 폴더 자리, 입력 안전 가드, 구독 응답 읽기, GPU 고르기, 안전한 파일 쓰기.

끝 코드: 0 됨 / 1 실패 / 2 안전 가드나 유료 조건 때문에 막음.
"""
import ast
import datetime as dt
import hashlib
import io
import json
import math
import os
import re
import shutil
import stat
import time
import tokenize
import unicodedata
import uuid
from pathlib import Path, PurePosixPath, PureWindowsPath

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DRIVE_ROOT = r"H:\내 드라이브\SYNK_Colab"
COLAB_DRIVE_ROOT = "/content/drive/MyDrive/SYNK_Colab"
DRIVE_SUBDIRS = ("notebooks", "jobs", "cache", "exports")
SCHEMA_VERSION = 1
KST = dt.timezone(dt.timedelta(hours=9))

EXIT_OK, EXIT_FAIL, EXIT_BLOCKED = 0, 1, 2

# 이 이름이 경로에 있으면 쓰지도 지우지도 않는다.
PROTECTED_DIRS = ("SYNK_원본창고", "SYNK_금고", "SYNK_복원", "SYNK_서버백업", "SYNK_보안")

FORBIDDEN_PATTERNS = (
    "학생", "고객", "개인정보", "주민", "여권", "신분증", "student", "client", "customer", "private_client",
    "SYNK_보안", "열쇠", "비밀키", ".env", "credential", "secret", "token", "id_rsa", ".pem", ".key",
    "SYNK_금고", "SYNK_복원", "SYNK_서버백업", "SYNK_원본창고",
)

WORKFLOWS = {
    "라디오": {"slug": "radio", "notebook": "01_synkbrief_radio_post.ipynb"},
    "후반공방": {"slug": "post", "notebook": "02_pulse_post_studio.ipynb"},
    "자동검수": {"slug": "qa", "notebook": "03_gpu_quality_gate.ipynb"},
    "패턴분석": {"slug": "pattern", "notebook": "05_synk_pattern_and_finetune.ipynb"},
}
SLUG_TO_WORKFLOW = {v["slug"]: k for k, v in WORKFLOWS.items()}


class ColabError(Exception):
    """일반 실패(끝 코드 1)."""
    exit_code = EXIT_FAIL


class SafetyError(ColabError):
    """안전 가드가 막음(끝 코드 2)."""
    exit_code = EXIT_BLOCKED


# ── 시각과 파일 ────────────────────────────────────────────────────────

def now_iso():
    return dt.datetime.now(KST).isoformat(timespec="seconds")


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def atomic_write_bytes(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.{uuid.uuid4().hex[:6]}.tmp")
    try:
        with open(tmp, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink()


def atomic_write_text(path, text):
    """줄끝은 어느 PC에서나 LF로 쓴다."""
    atomic_write_bytes(path, text.replace("\r\n", "\n").encode("utf-8"))


def atomic_write_json(path, value):
    atomic_write_text(path, json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n")


def read_json(path):
    with open(path, encoding="utf-8-sig") as f:
        return json.load(f)


def atomic_copy(src, dst):
    """옆에 임시로 복사한 뒤 한 번에 바꿔 끼운다. 복사한 바이트의 SHA-256을 돌려준다."""
    src, dst = Path(src), Path(dst)
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(f"{dst.name}.{os.getpid()}.{uuid.uuid4().hex[:6]}.tmp")
    try:
        shutil.copyfile(src, tmp)
        digest = sha256_file(tmp)
        os.replace(tmp, dst)
        return digest
    finally:
        if tmp.exists():
            tmp.unlink()


# ── 상태 폴더 ──────────────────────────────────────────────────────────

def state_dir():
    override = os.environ.get("SYNK_COLAB_STATE")
    base = Path(override) if override else (
        Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "synk" / "코랩")
    hit = _protected_hit(os.path.abspath(base)) or _protected_hit(os.path.realpath(base))
    if hit:
        raise SafetyError(f"보호 폴더는 상태 폴더로 쓸 수 없다: {hit}")
    base.mkdir(parents=True, exist_ok=True)
    return base


# ── 작업을 주고받는 곳(구글 드라이브 / 허깅페이스 비공개 저장소) ─────────

STORAGE_CHOICES = ("auto", "drive", "hf")
DEFAULT_HF_REPO = "q121235/synk-colab-jobs"


def load_storage_config():
    """상태 폴더의 config.json. 없거나 깨졌으면 빈 설정이다."""
    try:
        value = read_json(state_dir() / "config.json")
    except (OSError, ValueError):
        return {}
    if not isinstance(value, dict):
        return {}
    return {k: value[k] for k in ("storage", "hf_repo") if isinstance(value.get(k), str)}


def save_storage_config(storage=None, hf_repo=None, reset=False):
    """준 값만 바꿔 쓴다. reset이면 지운 뒤 준 값만 남긴다."""
    if storage is not None and storage not in ("drive", "hf"):
        raise ColabError("보관 설정은 drive나 hf다")
    if hf_repo is not None:
        from .hf_storage import validate_repo_id
        validate_repo_id(hf_repo)
    value = {} if reset else load_storage_config()
    if storage is not None:
        value["storage"] = storage
    if hf_repo is not None:
        value["hf_repo"] = hf_repo
    atomic_write_json(state_dir() / "config.json", value)
    return value


def resolve_storage(requested=None):
    """명시 인자 → SYNK_COLAB_STORAGE → config.json → 기본 drive. auto는 명시하지 않은 것과 같다."""
    for value, where in ((requested, "--보관"), (os.environ.get("SYNK_COLAB_STORAGE"), "SYNK_COLAB_STORAGE"),
                         (load_storage_config().get("storage"), "config.json")):
        if value in (None, "", "auto"):
            continue
        if value not in ("drive", "hf"):
            raise ColabError(f"{where}의 보관 설정은 drive나 hf다: {value}")
        return value
    return "drive"


def resolve_hf_repo(requested=None):
    for value in (requested, os.environ.get("SYNK_COLAB_HF_REPO"), load_storage_config().get("hf_repo")):
        if value:
            return value
    return DEFAULT_HF_REPO


def append_usage(record):
    """사용기록.jsonl에 한 줄을 더한다. 중간에 꺼져도 반쪽 줄이 남지 않게 통째로 바꿔 끼운다."""
    folder = state_dir()
    path = folder / "사용기록.jsonl"
    lock = folder / "사용기록.lock"
    with FileLock(lock):
        old = path.read_bytes() if path.exists() else b""
        if old and not old.endswith(b"\n"):
            old += b"\n"
        line = json.dumps({"at": now_iso(), **record}, ensure_ascii=False) + "\n"
        atomic_write_bytes(path, old + line.encode("utf-8"))


class FileLock:
    """한 PC에서 여러 프로세스가 같은 일을 못 하게 막는다.

    파일이 있느냐가 아니라 운영체제의 파일 잠금을 쓴다. 프로세스가 죽으면 잠금이 저절로 풀려서,
    「오래된 잠금 파일」을 나이로 어림해 지우다 남의 새 잠금을 깨는 일이 없다.
    """

    def __init__(self, path, wait=10):
        self.path, self.wait, self._fd = Path(path), wait, None

    def _try(self):
        try:
            fd = os.open(self.path, os.O_CREAT | os.O_RDWR | getattr(os, "O_BINARY", 0), 0o600)
        except PermissionError:          # 윈도우: 앞 프로세스가 막 지우는 중
            return False
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                held, now = os.fstat(fd), os.stat(self.path)
                if (held.st_dev, held.st_ino) != (now.st_dev, now.st_ino):      # 기다리는 사이 지워진 파일을 잡았다
                    raise OSError("바뀐 잠금 파일")
        except OSError:
            os.close(fd)
            return False
        self._fd = fd
        return True

    def __enter__(self):
        end = time.monotonic() + self.wait
        while not self._try():
            if time.monotonic() > end:
                raise ColabError(f"다른 작업이 쓰고 있어 멈췄다(잠금): {self.path.name}")
            time.sleep(0.05)
        return self

    def __exit__(self, *_):
        fd, self._fd = self._fd, None
        if fd is None:
            return
        if os.name == "nt":              # 윈도우는 다른 프로세스가 열고 있으면 못 지우므로 닫은 뒤 지워도 안전하다
            import msvcrt
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
            os.close(fd)
            try:
                self.path.unlink()
            except OSError:
                pass
        else:                            # POSIX는 쥔 채로 지워야 남의 새 잠금을 지우지 않는다
            try:
                self.path.unlink()
            except OSError:
                pass
            os.close(fd)


# ── 드라이브 경계 ──────────────────────────────────────────────────────

def _norm(text):
    """맥이나 드라이브에서 풀어쓴 한글, 전각 글자, 안 보이는 글자를 걷어 비교한다."""
    s = unicodedata.normalize("NFKC", str(text))
    s = "".join(c for c in s if unicodedata.category(c) != "Cf")
    return unicodedata.normalize("NFC", s).casefold()


def _components(path):
    return [c for c in re.split(r"[\\/]+", str(path)) if c]


def _protected_hit(path):
    for comp in _components(path):
        n = _norm(comp)
        for name in PROTECTED_DIRS:
            if n.startswith(_norm(name)):
                return name
    return None


def drive_root():
    root = Path(os.environ.get("SYNK_COLAB_DRIVE_ROOT") or DEFAULT_DRIVE_ROOT)
    if not root.is_absolute():
        raise SafetyError("드라이브 루트는 절대경로여야 한다")
    if ".." in _components(root):
        raise SafetyError("드라이브 루트에 상위 경로(..)를 쓸 수 없다")
    hit = _protected_hit(root) or _protected_hit(os.path.realpath(root))
    if hit:
        raise SafetyError(f"보호 폴더는 코랩 루트로 쓸 수 없다: {hit}")
    return root


def ensure_drive_layout():
    root = drive_root()
    if not root.parent.exists():
        raise ColabError(f"구글 드라이브 폴더가 없다: {root.parent} (드라이브 앱이 켜졌는지 확인)")
    for name in DRIVE_SUBDIRS:
        assert_drive_write_path(root / name).mkdir(parents=True, exist_ok=True)
    return root


def assert_drive_write_path(path):
    """드라이브 안에서 쓸 곳은 SYNK_Colab의 정해진 네 폴더 아래뿐이다."""
    root = drive_root()
    path = Path(path)
    if ".." in _components(path):
        raise SafetyError("드라이브 쓰기 경로에 상위 경로(..)가 있다")
    real_root, real = Path(os.path.realpath(root)), Path(os.path.realpath(path))
    try:
        rel = real.relative_to(real_root)
    except ValueError:
        raise SafetyError("SYNK_Colab 밖에는 쓰지 않는다") from None
    if _protected_hit(path) or _protected_hit(real):
        raise SafetyError("보호 폴더에는 쓰지 않는다")
    if not rel.parts or rel.parts[0] not in DRIVE_SUBDIRS:
        raise SafetyError(f"드라이브에는 {', '.join(DRIVE_SUBDIRS)} 아래에만 쓴다")
    return path


# ── 입력 안전 가드 ─────────────────────────────────────────────────────

def is_link(path):
    """심볼릭 링크와 윈도우 정션을 함께 본다."""
    try:
        st = os.lstat(path)
    except OSError:
        return False
    if stat.S_ISLNK(st.st_mode):
        return True
    return getattr(st, "st_reparse_tag", 0) == getattr(stat, "IO_REPARSE_TAG_MOUNT_POINT", 0xA0000003)


def forbidden_hit(path):
    for comp in _components(path):
        n = _norm(comp)
        for pat in FORBIDDEN_PATTERNS:
            if _norm(pat) in n:
                return pat
    return None


def assert_safe_input_path(path, base=None):
    """올려도 되는 경로인지 본다. 폴더면 안의 파일까지 모두 본다. 안 되면 SafetyError."""
    raw = str(path)
    if not raw.strip() or "\0" in raw:
        raise SafetyError("빈 경로는 받지 않는다")
    if ".." in _components(raw):
        raise SafetyError("상위 경로(..)가 든 입력은 받지 않는다")
    p = Path(raw)
    p = p if p.is_absolute() else Path.cwd() / p
    hit = forbidden_hit(p)
    if hit:
        raise SafetyError(f"올리면 안 되는 자료 이름이 경로에 있다: {hit}")
    for part in [p, *p.parents]:
        if is_link(part):
            raise SafetyError(f"링크나 정션을 거친 경로는 받지 않는다. 실제 경로를 준다: {part.name}")
    if not p.exists():
        raise SafetyError(f"입력이 없다: {p.name}")
    real = Path(os.path.realpath(p))
    hit = forbidden_hit(real)
    if hit:
        raise SafetyError(f"실제 경로에 올리면 안 되는 자료 이름이 있다: {hit}")
    if base is not None:
        try:
            real.relative_to(Path(os.path.realpath(base)))
        except ValueError:
            raise SafetyError("허용한 폴더 밖의 입력이다") from None
    if p.is_dir():
        for folder, dirs, files in os.walk(p):
            for name in dirs + files:
                child = Path(folder) / name
                if is_link(child):
                    raise SafetyError(f"폴더 안에 링크가 있다: {name}")
                hit = forbidden_hit(name)
                if hit:
                    raise SafetyError(f"폴더 안에 올리면 안 되는 자료가 있다: {hit}")
    elif not p.is_file():
        raise SafetyError("일반 파일이나 폴더만 받는다")
    return p


# 비밀값과 연락처. 여기 걸린 글은 코랩에 보내지 않는다.
SECRET_REGEXES = {
    "api_key": re.compile(
        r"(?<![A-Za-z0-9])(?:sk-[A-Za-z0-9_\-]{8,}|AIza[A-Za-z0-9_\-]{10,}|hf_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{8,}"
        r"|github_pat_[A-Za-z0-9_]{10,}|xox[abprs]-[A-Za-z0-9\-]{8,}|AKIA[A-Z0-9]{12,}|ya29\.[A-Za-z0-9_\-]{8,}"
        r"|GOCSPX-[A-Za-z0-9_\-]{8,}|eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,}\.[A-Za-z0-9_\-]*)"),
    "bearer": re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._\-]{12,}"),
    "private_key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)?"),
    "assigned_secret": re.compile(
        # 값이 따옴표 안에 있으면 공백이 있어도 닫는 따옴표까지 통째로 본다. 닫히지 않았으면 줄 끝까지 본다.
        r"(?im)\b(?:api[_-]?key|password|passwd|secret|access[_-]?token|refresh[_-]?token|비밀번호)\b\s*\\*[\"'”’]?\s*[:=]\s*"
        # 값이 없다는 뜻의 글자(null, None)만 있으면 비밀값이 아니다.
        r"(?!(?:null|none|nil|undefined)\s*(?:[,;#)}\]]|$))"
        # 환경변수에서 읽기만 하는 코드도 비밀값이 아니다. 기본값으로 글자를 적어 두었으면 그대로 걸린다.
        r"(?!(?:os\.)?(?:(?:getenv|environ\.get)\(\s*(?:\\*[\"'][^\"'\r\n]*[\"']|[A-Za-z_]\w*)\s*(?:,\s*(?:None|\"\"|'')\s*)?,?\s*\)"
        r"|environ\[\s*(?:\\*[\"'][^\"'\r\n]*[\"']|[A-Za-z_]\w*)\s*\])"
        r"(?:\.strip\(\))?(?:[ \t]+or[ \t]+(?:None|\"\"|''))?[ \t]*(?:[,;#)}\]\\]|$))"
        r"(?:\\+\"[^\"\r\n]{4,}\"|\\+'[^'\r\n]{4,}'|\"(?:\\.|[^\"\\\r\n]){4,}\"|'(?:\\.|[^'\\\r\n]){4,}'|“[^”\r\n]{4,}”|‘[^’\r\n]{4,}’"
        r"|\"[^\"\r\n]{4,}$|'[^'\r\n]{4,}$|[^\s\"'“”‘’\\,}][^\s\"',}]{3,})"),
    "resident_number": re.compile(r"(?<![\d.])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[-\s]?[1-8]\d{6}(?!\d)"),
}
PII_REGEXES = {
    "email": re.compile(r"[A-Za-z0-9._%+\-]+\s?(?:@|\(at\)|\[at\])\s?[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}"),
    "phone": re.compile(
        # 괄호로 묶은 지역번호: +1 (415) 555-0132, (+1) 415-555-0132, (415) 555-0132, (02) 1234-5678
        r"(?<![\d.])(?:\+\d{1,3}[-. ]?\(\d{1,4}\)[-. ]?\d{1,4}[-. ]?\d{3,4}(?:[-. ]?\d{2,4})?"
        r"|\(\+\d{1,3}\)[-. ]?\(?\d{1,4}\)?[-. ]?\d{2,4}[-. ]?\d{3,4}(?:[-. ]?\d{2,4})?"
        r"|\(\d{3}\)[-. ]?\d{3}[-. ]\d{4}|\(0(?:1[016789]|2|[3-6]\d|70|50\d)\)[-. ]?\d{3,4}[-. ]?\d{4}"
        r"|\+?82[-. ]?\(?0?\)?1[016789][-. ]?\d{3,4}[-. ]?\d{4}|01[016789][-. ]?\d{3,4}[-. ]?\d{4}"
        r"|0(?:2|[3-6]\d|70|50\d)[-. )]?\s?\d{3,4}[-. ]?\d{4}|\+\d{1,3}[-. ]?\d{1,4}[-. ]\d{2,4}[-. ]\d{3,4}(?:[-. ]\d{2,4})?|\+\d{10,14})(?!\d)"),
    "local_path": re.compile(
        r"(?i)(?:(?<![A-Za-z0-9])[A-Z]:[\\/]+[^\s\"'<>|,;)\]}]*(?: [^\s\"'<>|,;)\]}]*[\\/][^\s\"'<>|,;)\]}]*)*"
        r"|\\\\[A-Za-z0-9._\-]+\\[^\s\"'<>|,;)]*|(?<![A-Za-z0-9:/.])/(?:home|Users|root|mnt/[a-z]|c/Users|var|tmp|content)/[^\s\"'<>|,;)\]}]*"
        r"|%(?:USERPROFILE|LOCALAPPDATA|APPDATA)%[^\s\"'<>|,;)]*|(?<![A-Za-z0-9])~[\\/][^\s\"'<>|,;)]*)"),
}


def find_sensitive(text, include_pii=True):
    """걸린 종류와 횟수만 돌려준다. 걸린 글 자체는 돌려주지 않는다."""
    groups = dict(SECRET_REGEXES)
    if include_pii:
        groups.update(PII_REGEXES)
    return {k: n for k, rx in groups.items() if (n := len(rx.findall(text)))}


def mask_sensitive(text):
    counts = {}
    out = unicodedata.normalize("NFC", str(text))
    for kind, rx in {**SECRET_REGEXES, **PII_REGEXES}.items():
        out, n = rx.subn(f"[{kind} 가림]", out)
        if n:
            counts[kind] = counts.get(kind, 0) + n
    return out, counts


TEXT_SUFFIXES = {".txt", ".md", ".json", ".jsonl", ".srt", ".csv", ".vtt", ".html", ".yaml", ".yml"}
# 글이 아닌 것이 분명한 파일. 여기 없는 확장자는 앞부분을 열어 보고 글이면 모두 검사한다.
BINARY_SUFFIXES = {
    ".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi", ".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus",
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".heic", ".avif", ".ico",
    ".zip", ".gz", ".bz2", ".xz", ".7z", ".rar", ".tar", ".tgz",
    ".safetensors", ".gguf", ".pt", ".pth", ".ckpt", ".onnx", ".bin", ".npy", ".npz", ".task", ".tflite",
    ".ttf", ".otf", ".woff", ".woff2", ".pdf",
}


def _decode_text(data, name):
    """파일 바이트를 글로 바꾼다. 글이 아니면 None. 글인데 읽을 수 없으면 막는다."""
    head = data[:8192]
    if head.startswith((b"\xff\xfe", b"\xfe\xff")):
        encoding = "utf-16"
    elif b"\0" in head:
        if Path(name).suffix.lower() in TEXT_SUFFIXES:
            raise SafetyError(f"글 파일에 이상한 바이트가 있어 막는다: {name}")
        return None
    else:
        encoding = "utf-8-sig"
    try:
        return data.decode(encoding).replace("\r\n", "\n")
    except UnicodeError:
        raise SafetyError(f"UTF-8이 아닌 글 파일은 검사할 수 없어 막는다: {name}") from None


# %%가 붙어도 나머지 줄이 파이썬인 셀. 다른 %% 셀(%%bash 등)은 파이썬이 아니라 문법을 보지 않는다.
PYTHON_CELL_MAGICS = ("%%capture", "%%time", "%%timeit", "%%prun")
MAGIC_LINE = re.compile(r"^\s*(?:[!%?]|[A-Za-z_][\w.]*\?{1,2}\s*$)|^\s*[A-Za-z_][\w.,\s\[\]'\"]*=\s*[!%]\s*\S")


def python_view(src):
    """코랩 전용 줄(!pip, %matplotlib, %%capture)만 비운 파이썬 글. 줄 번호는 그대로다.

    파이썬이 아닌 셀이면 None, 문법이 틀리면 SyntaxError.
    """
    lines = src.split("\n")
    first = next((i for i, line in enumerate(lines) if line.strip()), 0)
    if lines[first].lstrip().startswith("%%"):
        if lines[first].split()[0] not in PYTHON_CELL_MAGICS:
            return None
        lines[first] = ""
    while True:
        try:
            ast.parse("\n".join(lines))
            return "\n".join(lines)
        except SyntaxError as e:
            # 걸린 자리가 코랩 전용 줄이면 그 줄만 비우고 다시 본다. 글자열 속 % 줄은 걸리지 않아 건드리지 않는다.
            i = (e.lineno or 0) - 1
            if not 0 <= i < len(lines) or not MAGIC_LINE.match(lines[i]):
                raise
            indent = lines[i][:len(lines[i]) - len(lines[i].lstrip())]
            while lines[i].rstrip().endswith("\\") and i + 1 < len(lines):       # 다음 줄로 이어지는 명령
                lines[i] = ""
                i += 1
            lines[i] = indent + "pass"


def _as_code(src):
    """코드에서 연락처로 오해받는 것은 장식자와 행렬 곱의 @ 연산자뿐이다.

    파이썬이 스스로 연산자로 읽은 @만 빼고, 글자열과 주석은 보내는 그대로 검사한다.
    """
    lines = src.split("\n")
    try:
        view = python_view(src)
        tokens = [] if view is None else list(tokenize.generate_tokens(io.StringIO(view).readline))
    except (SyntaxError, ValueError, RecursionError, tokenize.TokenError):
        tokens = []                          # 파이썬으로 못 읽으면 아무것도 빼지 않는다
    for t in tokens:
        if t.type == tokenize.OP and t.string in ("@", "@="):
            row, col = t.start
            line = lines[row - 1]
            if line[col:col + 1] == "@":
                lines[row - 1] = line[:col] + ";" + line[col + 1:]
    # 코랩 안의 경로는 내 PC 경로가 아니다.
    return re.sub(r"(?<![A-Za-z0-9:/.])/(?:content|tmp|var|root)(?=/)", "", "\n".join(lines))


def _notebook_texts(text, name):
    """노트북을 JSON으로 풀어 (종류, 글)로 낸다. 코드 셀은 실제로 보내는 글과 같다."""
    try:
        nb = json.loads(text)
    except (ValueError, RecursionError):
        raise SafetyError(f"노트북 JSON을 읽을 수 없어 막는다: {name}") from None

    def walk(value, key=""):
        if isinstance(value, str):
            yield "text", f"{key}: {value}" if key else value
        elif isinstance(value, list):
            if value and all(isinstance(x, str) for x in value):
                yield "text", "".join(value)
            else:
                for x in value:
                    yield from walk(x)
        elif isinstance(value, dict):
            for k, v in value.items():
                yield "text", k
                yield from walk(v, k)
        elif value is not None and not isinstance(value, bool):
            yield "text", f"{key}: {value}"
    if not isinstance(nb, dict) or not isinstance(nb.get("cells"), list):
        yield from walk(nb)
        return
    yield from walk({k: v for k, v in nb.items() if k != "cells"})
    for cell in nb["cells"]:
        if not isinstance(cell, dict):
            yield from walk(cell)
            continue
        src = cell.get("source")
        if isinstance(src, list) and all(isinstance(x, str) for x in src):
            src = "".join(src)
        if isinstance(src, str):
            yield ("code" if cell.get("cell_type") == "code" else "text"), src
            yield from walk({k: v for k, v in cell.items() if k != "source"})
        else:
            yield from walk(cell)


def check_public_text(text, name, code=False):
    """글 하나를 검사한다. 노트북은 풀어 쓴 글을 본다."""
    if Path(name).suffix.lower() == ".ipynb":
        parts = list(_notebook_texts(text, name))
    else:
        parts = [("code" if code else "text", text)]
    found = set()
    for kind, part in parts:
        found.update(find_sensitive(_as_code(part) if code and kind == "code" else part))
    if found:
        raise SafetyError(f"글 안에 비밀값이나 연락처가 있다: {name} ({', '.join(sorted(found))})")


def data_texts(value, key=""):
    """JSON 값 속의 글을 하나씩 낸다. 파일에 적힌 글은 역슬래시가 두 개로 늘어나 경로처럼 보이므로 실제 값을 본다."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield str(k)
            yield from data_texts(v, str(k))
    elif isinstance(value, (list, tuple)):
        for v in value:
            yield from data_texts(v, key)
    elif value is not None and not isinstance(value, bool):
        yield f"{key}: {value}" if key else str(value)


def find_sensitive_data(value):
    """JSON 값을 find_sensitive로 훑어 걸린 종류와 횟수를 모은다."""
    found = {}
    for text in data_texts(value):
        for k, n in find_sensitive(text).items():
            found[k] = found.get(k, 0) + n
    return found


def check_public_data(value, name):
    found = find_sensitive_data(value)
    if found:
        raise SafetyError(f"글 안에 비밀값이나 연락처가 있다: {name} ({', '.join(sorted(found))})")


def check_public_name(name):
    """파일 이름도 작업 기록에 적혀 드라이브에 올라간다. 연락처나 비밀값이 든 이름은 막는다."""
    found = find_sensitive(unicodedata.normalize("NFKC", name))
    if found:
        raise SafetyError(f"파일 이름에 비밀값이나 연락처가 있다. 이름을 바꾼다 ({', '.join(sorted(found))})")


def check_public_bytes(data, name, code=False):
    """이미 읽은 바이트를 검사한다. 글이 아니면 그냥 둔다."""
    text = _decode_text(data, name)
    if text is not None:
        check_public_text(text, name, code)


def check_public_file(path, name=None, code=False):
    """디스크의 파일을 검사한다. name은 알림에 쓸 원래 이름이다."""
    path = Path(path)
    if path.suffix.lower() in BINARY_SUFFIXES:
        return
    with open(path, "rb") as f:
        data = f.read(8192)
        if b"\0" not in data or data.startswith((b"\xff\xfe", b"\xfe\xff")):      # 글이 아닌 큰 파일은 끝까지 읽지 않는다
            data += f.read()
    check_public_bytes(data, name or path.name, code)


def validate_public_safety(paths, confirmed, base=None, code=False):
    """경로 가드, 사람의 확인, 글 파일 속 비밀값을 차례로 본다. code는 코랩에서 돌릴 코드일 때만 켠다."""
    checked = [assert_safe_input_path(p, base) for p in paths]
    if not confirmed:
        raise SafetyError("공개해도 되는 자료인지 확인한 뒤 --공개안전확인을 붙인다")
    for p in checked:
        files = [p] if p.is_file() else [f for f in p.rglob("*") if f.is_file()]
        for f in files:
            check_public_name(f.name)
            check_public_file(f, code=code)
    return checked


_RESERVED = re.compile(r"(?i)^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$")


def safe_relative(rel):
    """result.json에 적힌 산출물 경로를 검사해 조각으로 나눈다."""
    if not isinstance(rel, str) or not rel or "\0" in rel or any(ord(c) < 32 for c in rel):
        raise SafetyError("산출물 경로가 잘못됐다")
    if PurePosixPath(rel).is_absolute() or PureWindowsPath(rel).is_absolute() or PureWindowsPath(rel).drive or rel.startswith("\\"):
        raise SafetyError("산출물 경로가 절대경로다")
    parts = re.split(r"[\\/]", rel)
    for part in parts:
        if part in ("", ".", "..") or part != part.rstrip(" .") or re.search(r'[:*?"<>|]', part) or _RESERVED.match(part):
            raise SafetyError("산출물 경로가 작업 폴더 밖으로 나가거나 쓸 수 없는 이름이다")
    return parts


# ── 구독 응답 읽기 ─────────────────────────────────────────────────────

PAID_GPUS = ("A100", "H100", "G4", "L4")


def _gpu_list(value):
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise ValueError("GPU 목록이 글자 배열이 아니다")
    return list(dict.fromkeys(v.strip().upper() for v in value if v.strip()))


def _balance(value):
    try:
        if not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value) and value >= 0:
            return float(value)
    except OverflowError:                # 400자리 정수처럼 소수로 바꿀 수 없는 큰 수
        pass
    raise ValueError("잔액이 올바른 숫자가 아니다")


def parse_ccu_info(raw):
    """코랩 /tun/m/ccu-info 응답이나 JSON 객체를 읽는다. 못 읽으면 ok=False이고 절대 유료로 보지 않는다."""
    try:
        if isinstance(raw, (bytes, bytearray)):
            raw = bytes(raw).decode("utf-8-sig")
        if isinstance(raw, str):
            text = raw.lstrip("\ufeff").strip()
            if text.startswith(")]}'"):
                text = text[4:].strip()
            if not text:
                raise ValueError("빈 응답")
            raw = json.loads(text, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(f"허용하지 않는 숫자 {c}")))
        if isinstance(raw, list):
            if len(raw) < 5 or not isinstance(raw[3], list) or not isinstance(raw[4], list):
                raise ValueError("배열 칸이 모자라거나 GPU 목록이 없다")
            balance, ok_gpus, no_gpus, known = _balance(raw[0]), _gpu_list(raw[3]), _gpu_list(raw[4]), True
        elif isinstance(raw, dict):
            if "currentBalance" not in raw and "eligibleGpus" not in raw:
                raise ValueError("잔액과 GPU 칸이 모두 없다")
            balance = _balance(raw.get("currentBalance", 0))
            ok_gpus, no_gpus = _gpu_list(raw.get("eligibleGpus")), _gpu_list(raw.get("ineligibleGpus"))
            known = raw.get("eligibleGpus") is not None and raw.get("eligibleKnown") is not False
        else:
            raise ValueError("배열이나 객체가 아니다")
    except (ValueError, TypeError, OverflowError, UnicodeDecodeError, RecursionError) as e:
        return {"ok": False, "error": f"구독 응답을 못 읽었다: {e}", "currentBalance": 0.0,
                "eligibleGpus": [], "ineligibleGpus": [], "paidUnlocked": False}
    info = {"ok": True, "currentBalance": balance, "eligibleGpus": ok_gpus, "ineligibleGpus": no_gpus}
    if not known:                        # 목록이 아예 없던 응답. 빈 목록(허용된 GPU 없음)과 다르다
        info["eligibleKnown"] = False
    info["paidUnlocked"] = check_paid_unlocked(info)
    return info


def check_paid_unlocked(info):
    if not isinstance(info, dict) or info.get("ok") is False:
        return False
    try:
        balance, gpus = _balance(info.get("currentBalance", 0)), _gpu_list(info.get("eligibleGpus"))
    except ValueError:
        return False
    return balance > 0 or any(g in PAID_GPUS for g in gpus)


def save_ccu_snapshot(info):
    if not info.get("ok"):
        raise ColabError(info.get("error") or "잘못된 구독 응답은 저장하지 않는다")
    atomic_write_json(state_dir() / "ccu_snapshot.json", {"schema": SCHEMA_VERSION, "at": now_iso(), **info})


def load_ccu_snapshot(max_age_hours=24):
    """저장해 둔 구독 상태. 없거나 깨졌거나 오래되면 무료로 본다."""
    closed = {"ok": False, "currentBalance": 0.0, "eligibleGpus": [], "ineligibleGpus": [], "paidUnlocked": False}
    path = state_dir() / "ccu_snapshot.json"
    if not path.exists():
        return {**closed, "error": "아직 확인한 적 없음"}
    try:
        saved = read_json(path)
        info = parse_ccu_info(saved)
        at = dt.datetime.fromisoformat(saved["at"])
        age = (dt.datetime.now(KST) - at).total_seconds() / 3600
    except (ValueError, TypeError, KeyError, OverflowError, OSError) as e:
        return {**closed, "error": f"저장본을 못 읽음({type(e).__name__})"}
    if not info["ok"]:
        return info
    if age > max_age_hours or age < -1:
        return {**info, "paidUnlocked": False, "stale": True, "at": saved["at"], "error": "확인한 지 하루가 넘음"}
    return {**info, "at": saved["at"], "stale": False}


# ── GPU 고르기 ─────────────────────────────────────────────────────────

GPU_VRAM_GB = {"T4": 16, "L4": 24, "A100": 40, "H100": 80, "G4": 96}
# 시간당 단위는 실제로 재 보기 전이라 일부러 넉넉하게 잡은 어림값이다.
GPU_CCU_PER_HOUR = {"T4": 0.0, "L4": 5.0, "A100": 15.0, "H100": 30.0, "G4": 20.0}
GPU_CHOICES = ("auto", "t4", "l4", "a100", "h100", "g4")
AUTO_PAID_ORDER = ("A100", "H100", "G4")
# 단계: (T4에서 되나, 최소 VRAM GB, 예상 시간)
STEP_REQUIREMENTS = {
    "mask": (True, 8, 0.2), "color_grade": (True, 4, 0.1), "rife_blur": (True, 8, 0.3),
    "upscale_seedvr2": (False, 36, 0.6),
    "transcribe": (True, 8, 0.3), "diarize": (True, 4, 0.2), "align": (True, 6, 0.2),
    "face": (True, 4, 0.2), "speech": (True, 2, 0.1), "lip": (True, 2, 0.1),
    "pattern_analysis": (True, 6, 0.2), "finetune_prepare": (True, 2, 0.1),
    "finetune_unsloth": (True, 12, 0.5),
    "finetune_unsloth_8b": (False, 36, 2.0), "finetune_unsloth_14b": (False, 36, 3.0),
}


def resolve_gpu_plan(requested="auto", ccu=None, steps=(), estimated_ccu=None):
    """요청, 구독 상태, 할 단계를 보고 GPU를 정한다. 기다리거나 결제하지 않는다."""
    req = str(requested or "auto").strip().lower()
    if req not in GPU_CHOICES:
        raise ColabError(f"모르는 GPU: {requested}")
    steps = list(steps)
    unknown = [s for s in steps if s not in STEP_REQUIREMENTS]
    if unknown:
        raise ColabError(f"모르는 단계: {', '.join(unknown)}")
    ccu = ccu if isinstance(ccu, dict) else {}
    paid = ccu.get("paidUnlocked") is True and check_paid_unlocked(ccu)
    balance = float(ccu.get("currentBalance") or 0) if paid else 0.0
    # 목록이 없으면 제한을 모르는 것이고, 빈 목록이면 허용된 GPU가 없는 것이다.
    unknown_list = ccu.get("eligibleGpus") is None or ccu.get("eligibleKnown") is False
    eligible = None if unknown_list else _gpu_list(ccu["eligibleGpus"]) if paid else []
    blocked = _gpu_list(ccu.get("ineligibleGpus")) if paid else []

    def cost(gpu):
        hours = sum(STEP_REQUIREMENTS[s][2] for s in steps) or 0.5
        return round(float(estimated_ccu) if estimated_ccu is not None else GPU_CCU_PER_HOUR[gpu] * hours, 2)

    def why_not(gpu):
        if not paid:
            return "paid_locked"
        if gpu in blocked or (eligible is not None and gpu not in eligible):
            return "gpu_not_eligible"
        if balance < cost(gpu) or balance <= 0:
            return "insufficient_balance"
        return None

    def plan(gpu, reason):
        active, deferred = [], []
        for s in steps:
            t4_ok, vram, _ = STEP_REQUIREMENTS[s]
            fits = t4_ok if gpu == "T4" else GPU_VRAM_GB[gpu] >= vram
            if fits:
                active.append(s)
            else:
                deferred.append({"step": s, "reason": "requires_paid_gpu"})
        if deferred and not active:      # 돌릴 단계가 하나도 없는 작업은 만들지 않는다
            return {"status": "FALLBACK_LOCAL", "exit_code": EXIT_BLOCKED, "gpu": None, "requested": req, "reason": "requires_paid_gpu",
                    "paidUnlocked": paid, "vram_gb": 0, "estimated_ccu": 0.0, "active_steps": [], "deferred_steps": deferred}
        return {"status": "OK", "exit_code": EXIT_OK, "gpu": gpu, "requested": req, "reason": reason, "paidUnlocked": paid,
                "vram_gb": GPU_VRAM_GB[gpu], "estimated_ccu": cost(gpu) if gpu != "T4" else 0.0,
                "active_steps": active, "deferred_steps": deferred}

    if req not in ("auto", "t4"):
        gpu = req.upper()
        reason = why_not(gpu)
        if reason:
            return {"status": "FALLBACK_LOCAL", "exit_code": EXIT_BLOCKED, "gpu": None, "requested": req, "reason": reason,
                    "paidUnlocked": paid, "vram_gb": 0, "estimated_ccu": cost(gpu), "active_steps": [],
                    "deferred_steps": [{"step": s, "reason": reason} for s in steps]}
        return plan(gpu, "requested")
    if req == "auto" and any(not STEP_REQUIREMENTS[s][0] for s in steps):
        for gpu in AUTO_PAID_ORDER:
            if why_not(gpu) is None:
                return plan(gpu, "auto_paid")
        return plan("T4", "auto_free")
    return plan("T4", "auto_free" if req == "auto" else "requested")
