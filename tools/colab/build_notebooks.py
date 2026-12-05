"""코랩 노트북(작업 노트북 4종과 통합 노트북 00)을 같은 입력이면 늘 같은 바이트로 만들고, 문법과 꼴을 검사한다.

작업은 기본으로 허깅페이스 비공개 저장소(STORAGE = "hf")에서 받아 돌린다. 이때는 구글 드라이브를 연결하지 않아
「Google Drive에 연결」 팝업이 뜨지 않는다. STORAGE = "drive"로 바꾸면 예전처럼 드라이브를 연결해 쓴다.

노트북을 고치려면 .ipynb가 아니라 이 파일을 고치고 `python -X utf8 tools/코랩.py 노트북빌드`를 돌린다.
셀 표시: setup(준비) / deps(설치) / pure(계산만, 시험이 로컬에서 실제로 돌린다) / pipeline(GPU 작업) / finalize(결과 기록)
"""
import ast
import hashlib
import json
import re
from pathlib import Path

from .common import COLAB_DRIVE_ROOT, DEFAULT_HF_REPO, ColabError, SafetyError, atomic_write_bytes, check_public_text

OUT_DIR = Path(__file__).resolve().parent / "notebooks"
JOB_ID_RE = re.compile(r"^(radio|post|qa|pattern)_\d{8}_\d{6}_[0-9a-f]{8}$")      # 작업 번호 꼴(job_specs.JOB_RE와 같다)

# ── 네 노트북이 함께 쓰는 셀 ────────────────────────────────────────────

SETUP = r'''
# 같은 런타임에서 이 칸을 다시 돌렸으면 앞선 실행의 심장박동과 허깅페이스 잠금부터 정리한다(앞선 설정 그대로 푼다).
if callable(globals().get("HF_STOP_BEAT")):
    try:
        HF_STOP_BEAT()
    except Exception:
        pass
if callable(globals().get("hf_abort")) and globals().get("HF_JOB_ID"):
    try:
        hf_abort()
    except Exception as _e:
        print("앞선 실행의 허깅페이스 잠금을 풀지 못했다(30분 뒤 저절로 풀린다):", type(_e).__name__)
if globals().get("HF_API_OWNED"):      # 앞선 실행이 스스로 만든 연결과 토큰은 버린다: 보안 비밀을 바꾼 뒤 다시 돌리면 새 토큰을 읽는다
    HF_API, _HF_STORE_TOKEN, HF_API_OWNED = None, None, False

# 환경 설정: 보통은 그대로 두고 실행한다. 특정 작업을 고르려면 JOB_ID에 작업 번호를 넣는다.
STORAGE = "hf"                # "hf": 허깅페이스 비공개 저장소(드라이브 연결 팝업 없음) / "drive": 구글 드라이브 마운트
HF_REPO_ID = "@@HF_REPO@@"
DRIVE_ROOT = "@@DRIVE_ROOT@@"
JOB_ID = ""
AUTO_PICK_LATEST = True
ALLOW_RERUN = False            # 끝난 작업을 다시 돌리려면 JOB_ID를 넣고 True로 바꾼다. 드라이브는 옛 결과를 outputs_prev_*에 남기고, 허깅페이스는 원격의 옛 outputs/를 새 결과로 바꾼다.
AUTO_UNMOUNT = False           # STORAGE="drive"일 때만 쓰인다. True면 다 끝난 뒤 드라이브에 모두 올라갈 때까지 기다리고 연결을 푼다.
WORKFLOW = "@@WORKFLOW@@"

import gc, hashlib, inspect, json, math, os, re, shutil, subprocess, sys, threading, time, traceback, uuid
from pathlib import Path

STARTED = time.time()
EXPLICIT_JOB_ID = bool(str(JOB_ID or "").strip())      # 사람이 고른 작업인가. 저절로 고른 작업은 ALLOW_RERUN이어도 끝난 것을 다시 돌리지 않는다
if STORAGE not in ("hf", "drive"):
    raise ValueError('STORAGE는 "hf"나 "drive"로 쓴다')
if not DRIVE_ROOT.startswith("/content/drive"):
    STORAGE = "local"          # DRIVE_ROOT를 드라이브 밖 폴더로 바꿨으면 연결 없이 그 폴더를 그대로 쓴다(시험과 로컬 실행)
_drive = None
if STORAGE != "hf":            # 허깅페이스를 쓸 때는 드라이브 모듈을 아예 부르지 않는다. 그래서 연결 팝업이 뜰 일이 없다
    try:
        from google.colab import drive as _drive
    except ImportError:
        _drive = None
    if _drive is not None and STORAGE == "drive":
        _drive.mount("/content/drive")


def detect_gpu():
    info = {"name": "CPU", "vram_gb": 0.0, "tier": "none"}
    try:
        q = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=30)
        if q.returncode == 0 and q.stdout.strip():
            name, mib = q.stdout.strip().splitlines()[0].rsplit(",", 1)
            info.update(name=name.strip(), vram_gb=round(float(mib) / 1024, 1))
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    try:
        import torch
        info["cuda"] = bool(torch.cuda.is_available())
        if info["cuda"]:
            info.update(name=torch.cuda.get_device_name(0),
                        vram_gb=round(torch.cuda.get_device_properties(0).total_memory / 2**30, 1))
    except ImportError:
        info["cuda"] = False
    if info["vram_gb"]:
        info["tier"] = "free" if "T4" in info["name"] else "paid"
    return info


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def write_text(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    os.replace(tmp, path)


def write_json(path, value):
    write_text(path, json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n")


SECRET_ENV_KEYS = ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HUGGINGFACEHUB_API_TOKEN", "SYNK_COLAB_HF_TOKEN", "HF_MODEL_TOKEN")


def safe_job_path(rel, job=None):
    """manifest가 가리키는 입력 경로를 작업 폴더의 inputs/ 안으로만 푼다. 절대 경로, 상위 경로(..), 링크는 막는다."""
    job = Path(job if job is not None else JOB)
    text = str(rel) if isinstance(rel, (str, Path)) else ""
    parts = Path(text).parts
    if not text or "\\" in text or Path(text).is_absolute() or text.startswith("/") or ".." in parts or not parts or parts[0] != "inputs":
        raise ValueError(f"허용되지 않은 입력 경로: {rel}")
    cur = job
    for part in parts:
        cur = cur / part
        if cur.is_symlink():
            raise ValueError(f"허용되지 않은 입력 경로: {rel}")
    try:
        (job / text).resolve().relative_to((job / "inputs").resolve())
    except ValueError:
        raise ValueError(f"허용되지 않은 입력 경로: {rel}") from None
    return job / text


def check_option_paths(value, job=None):
    """options 안에서 inputs/로 시작하는 글을 모두 safe_job_path로 미리 검사한다(첫 칸 검증)."""
    if isinstance(value, dict):
        for v in value.values():
            check_option_paths(v, job)
    elif isinstance(value, list):
        for v in value:
            check_option_paths(v, job)
    elif isinstance(value, str) and (value.startswith(("inputs/", "inputs\\", "../"))):
        safe_job_path(value, job)


def clean_env():
    """바깥 프로그램(pip, git 등)에 넘길 환경. 토큰이 든 변수는 뺀다."""
    return {k: v for k, v in os.environ.items() if k not in SECRET_ENV_KEYS}


class NotebookStop(Exception):
    """정상적으로 멈춘다. 코랩 화면에는 긴 오류 대신 안내 한 줄만 나온다."""

    def _render_traceback_(self, *args, **kwargs):
        return [f"멈춤: {self}"]


LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 120, 1800, 5


def runtime_id():
    """이 컴퓨터(런타임)를 가리키는 값. 새 런타임이면 달라지고, 커널만 다시 켜면 그대로다."""
    import socket
    try:
        boot = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
    except OSError:
        boot = f"{uuid.getnode():x}"
    return f"{boot}-{socket.gethostname()}"              # 한 기계 위의 다른 컨테이너와 헷갈리지 않게 이름도 붙인다


RUNTIME_ID, LOCK_TOKEN = runtime_id(), uuid.uuid4().hex


def read_lock(path):
    """잠금 내용. 없으면 None, 막 만들어져 비었거나 깨졌으면 {}."""
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        return {}


def pid_alive(pid):
    """이 컴퓨터에서 그 프로세스가 살아 있나. 알 수 없으면 살아 있다고 본다."""
    if os.name != "posix" or type(pid) is not int or pid <= 0:      # 윈도우의 os.kill은 뜻이 달라 쓰지 않는다
        return True
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        pass
    return True


def lock_alive(job):
    """다른 런타임이 지금 돌리고 있는 작업인가. 30분 넘게 소식이 없으면 끊긴 것으로 본다."""
    path = Path(job) / ".running.lock"
    info = read_lock(path)
    if info is None:
        return False
    if info.get("runtime_id") == RUNTIME_ID and info.get("pid") == os.getpid():
        return False                                     # 이 노트북이 앞서 만든 잠금
    if info.get("runtime_id") == RUNTIME_ID and not pid_alive(info.get("pid")):
        return False                                     # 같은 런타임에서 커널이 다시 켜져 죽은 잠금
    try:
        beat = max(float(info.get("beat") or 0), path.stat().st_mtime)
    except (OSError, TypeError, ValueError):
        return True
    return time.time() - beat < LOCK_STALE_SEC


def lock_bytes():
    return json.dumps({"token": LOCK_TOKEN, "runtime_id": RUNTIME_ID, "pid": os.getpid(), "beat": time.time(),
                       "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(STARTED))}).encode("utf-8")


def take_over(path):
    """끊긴 잠금을 하나만 넘겨받는다. 못 하면 False.

    잠금마다 이름이 다른 경매 파일을 먼저 만든 쪽만 바꿔 끼울 수 있다. 잠금 파일은 한순간도 사라지지 않아서,
    그사이 남이 새로 잡은 잠금을 지우는 일이 없다.
    """
    seen = read_lock(path)
    if seen is None:
        return False
    token = str(seen.get("token") or f"broken-{path.stat().st_mtime_ns}")
    name = f".running.takeover.{hashlib.sha256(token.encode()).hexdigest()[:16]}"
    for n in range(50):                                  # 경매에 이긴 런타임이 그대로 꺼졌으면 다음 번호로 다시 연다
        auction = path.with_name(f"{name}.{n}.lock")
        try:
            os.close(os.open(auction, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            break
        except FileExistsError:
            try:
                if time.time() - auction.stat().st_mtime < LOCK_STALE_SEC:
                    return False                         # 다른 런타임이 지금 넘겨받는 중
            except OSError:
                return False                             # 막 끝났다
    else:
        return False
    spare = path.with_name(f".running.takeover.{uuid.uuid4().hex}.tmp")
    try:
        if read_lock(path) != seen or lock_alive(path.parent):      # 기다리는 사이 새 주인이 생겼거나 다시 살아났다
            return False
        spare.write_bytes(lock_bytes())
        os.replace(spare, path)
        return True
    finally:
        spare.unlink(missing_ok=True)
        auction.unlink(missing_ok=True)


def settle(path):
    if _drive is not None:                               # 드라이브 동기화가 늦을 수 있어 잠깐 뒤에 내 것인지 다시 본다
        time.sleep(LOCK_SETTLE_SEC)
    for _ in range(5):                                   # 남이 읽는 순간이라 잠깐 못 읽었으면 다시 본다
        info = read_lock(path)
        if info is None or info.get("token"):
            break
        time.sleep(0.1)
    if (read_lock(path) or {}).get("token") != LOCK_TOKEN:
        raise NotebookStop(f"다른 런타임이 이 작업을 먼저 잡았다: {path.parent.name}")
    return path


def own_lock(path):
    """잠금에 아직 내 열쇠가 적혀 있나. 드라이브가 잠깐 끊겨 못 읽으면 다섯 번까지 다시 본다."""
    for n in range(5):
        info = read_lock(path)
        if info is None or info.get("token"):
            break
        time.sleep(min(1.0, LOCK_BEAT_SEC / 10))
    return (info or {}).get("token") == LOCK_TOKEN


def acquire_lock(job):
    path = Path(job) / ".running.lock"
    for _ in range(3):
        try:
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            if lock_alive(job):
                raise NotebookStop(f"다른 런타임이 이 작업을 돌리고 있다: {Path(job).name} "
                                   "(정말 끊긴 런타임이면 30분 뒤 다시 실행하거나 작업 폴더의 .running.lock을 지운다)") from None
            try:
                if take_over(path):
                    return settle(path)
            except OSError:
                pass
            time.sleep(0.2)
            continue
        with os.fdopen(fd, "wb") as f:
            f.write(lock_bytes())
            f.flush()
            os.fsync(f.fileno())
        return settle(path)
    raise NotebookStop(f"작업 잠금을 잡지 못했다: {Path(job).name}")


def start_heartbeat(path):
    """돌고 있다는 표시를 2분마다 새로 쓴다. 돌려준 함수를 부르면 멈추고 잠금을 푼다."""
    stop, token = threading.Event(), LOCK_TOKEN          # 같은 노트북을 다시 실행하면 전역 값이 바뀌므로 붙잡아 둔다
    spare = path.with_name(f".running.lock.{token}.beat")

    def owner():
        """잠금에 적힌 열쇠. 드라이브가 잠깐 끊겨 못 읽으면 다섯 번까지 다시 읽고, 그래도 모르면 None."""
        for n in range(5):
            try:
                value = json.loads(Path(path).read_text(encoding="utf-8"))
                if isinstance(value, dict) and value.get("token"):
                    return value["token"]
            except (OSError, ValueError):
                pass
            if stop.wait(min(1.0, LOCK_BEAT_SEC / 10)):
                break
        return None

    def beat():
        while not stop.wait(LOCK_BEAT_SEC):
            try:
                now = owner()
                if token != LOCK_TOKEN or now not in (None, token):
                    return                               # 정말로 남의 열쇠를 읽었을 때만 그만둔다
                if now is None:
                    continue                             # 못 읽었으면 남의 것을 덮지 않게 쉬고 다음 번에 다시 본다
                spare.write_bytes(lock_bytes())
                if not stop.is_set() and owner() == token:
                    os.replace(spare, path)
            except OSError:
                pass                                     # 드라이브가 잠깐 끊겨도 다음 번에 다시 쓴다
    thread = threading.Thread(target=beat, daemon=True)
    thread.start()

    def finish():
        stop.set()
        thread.join(timeout=30)
        try:
            if (read_lock(path) or {}).get("token") == token:
                path.unlink()
            spare.unlink(missing_ok=True)
        except OSError:
            pass
    return finish


def pick_job():
    base = Path(DRIVE_ROOT) / "jobs" / WORKFLOW
    if JOB_ID:
        if not re.fullmatch(r"[a-z]+_\d{8}_\d{6}_[0-9a-f]{8}", JOB_ID):
            raise ValueError("JOB_ID 꼴이 다르다")
        job = base / JOB_ID
        if not (job / "manifest.json").exists():
            raise FileNotFoundError(f"작업이 없다: {JOB_ID}")
        if (job / "result.json").exists() and not ALLOW_RERUN:
            raise NotebookStop(f"이미 끝난 작업이다: {JOB_ID}. 다시 돌리려면 맨 위의 ALLOW_RERUN을 True로 바꾼다")
        if lock_alive(job):
            raise NotebookStop(f"다른 런타임이 이 작업을 돌리고 있다: {JOB_ID}")
        return job
    if not AUTO_PICK_LATEST:
        raise ValueError("JOB_ID를 넣거나 AUTO_PICK_LATEST를 True로 둔다")
    jobs = [p.parent for p in base.glob("*/manifest.json")]
    if not jobs:
        raise FileNotFoundError("준비된 작업이 없다. PC에서 tools/코랩.py 준비를 먼저 돌린다")
    waiting = [j for j in jobs if not (j / "result.json").exists()]
    free = [j for j in waiting if not lock_alive(j)]
    if not free:                                         # 끝난 작업을 저절로 다시 돌리지 않는다
        raise NotebookStop("남은 작업을 모두 다른 런타임이 돌리고 있다" if waiting else
                           "새로 돌릴 작업이 없다. 방금 준비했으면 드라이브 동기화를 기다린다. "
                           "끝난 작업을 다시 돌리려면 JOB_ID에 작업 번호를 넣고 ALLOW_RERUN을 True로 바꾼다")
    return max(free, key=lambda j: json.loads((j / "manifest.json").read_text(encoding="utf-8"))["created_at"])


# ── 허깅페이스 비공개 저장소(STORAGE = "hf") ─────────────────────────────
# 작업의 manifest.json과 inputs/만 이 런타임의 로컬 폴더로 받아, 아래 코드가 드라이브 작업과 똑같이 돌린다.
# 결과(result.json과 outputs/)는 마지막 칸에서 한 커밋으로 올린다. 공개 저장소는 쓰지 않는다.
# 다시 돌리면(ALLOW_RERUN) 원격의 옛 outputs/는 새 결과로 통째로 바뀐다(드라이브처럼 outputs_prev_*를 원격에 남기지 않는다).
HF_LOCAL_ROOT = "/content/synk_work"
HF_LOCK_SEC, HF_LOCK_BEAT_SEC, HF_LOCK_SETTLE_SEC = 1800, 600, 3
HF_TOKEN_KEYS = ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HUGGINGFACEHUB_API_TOKEN")
HF_API = globals().get("HF_API")         # 통합 노트북이 미리 만들어 넘긴 연결(이나 앞선 실행이 검증해 둔 연결)은 그대로 쓴다
HF_API_INJECTED = HF_API is not None and not globals().get("HF_API_OWNED")
HF_JOB_ID, HF_LOCK_ID = None, uuid.uuid4().hex
HF_STOP_BEAT = lambda: None
HF_MAX_BEAT_SEC = 4 * 3600               # 심장박동은 길어도 네 시간 뒤 저절로 멈춘다(잊고 둔 런타임이 잠금을 영영 쥐지 않게)


class HfLockReadError(Exception):
    """원격 잠금을 망 오류로 읽지 못했다. 잠금이 없다는 뜻이 아니다."""


class HfKeptResult(RuntimeError):
    """다시 돌린 작업이 산출물 없이 실패해, 원격의 앞선 성공 결과를 덮지 않고 멈췄다."""


def hf_token():
    """원격 실행이 넣어 준 환경변수나 코랩 보안 비밀 HF_TOKEN. 값은 찍지 않고, 바깥 프로그램이 물려받지 않게 환경에서 뺀다.

    환경변수는 HF_TOKEN, HUGGING_FACE_HUB_TOKEN, HUGGINGFACEHUB_API_TOKEN 차례로 앞의 것이 이긴다. 셋 다 환경에서 뺀다.
    """
    tok = ""
    for key in HF_TOKEN_KEYS:
        val = os.environ.pop(key, None)
        if val and not tok:
            tok = val
    tok = tok or globals().get("_HF_STORE_TOKEN")
    why = None
    if not tok:
        try:
            from google.colab import userdata as _userdata
            tok = _userdata.get("HF_TOKEN")
        except Exception as e:
            tok, why = None, type(e).__name__
    if not tok:
        if why == "NotebookAccessError":
            raise NotebookStop("보안 비밀 HF_TOKEN은 있는데 이 노트북의 「노트북 액세스」가 꺼져 있다. 코랩 왼쪽 열쇠 아이콘에서 "
                               "HF_TOKEN 줄의 노트북 액세스 토글을 켠 뒤 다시 실행한다")
        raise NotebookStop("HF_TOKEN이 없다. 코랩 왼쪽 열쇠 아이콘(보안 비밀)에 이름 HF_TOKEN으로 토큰을 한 번 넣고, 이 노트북의 "
                           "「노트북 액세스」 토글을 켠 뒤 다시 실행한다. 드라이브에 준비한 작업이면 맨 위를 STORAGE = \"drive\"로 바꾼다")
    globals()["_HF_STORE_TOKEN"] = tok
    return tok


def hf_api():
    """허깅페이스 연결. 새로 만든 연결은 저장소가 비공개인지 확인한 뒤에야 HF_API에 담아 둔다.

    그래서 토큰이 틀렸거나 저장소를 못 읽어 멈췄으면, 보안 비밀을 고친 뒤 첫 칸을 다시 돌릴 때 새 토큰을 읽는다.
    """
    global HF_API, HF_API_OWNED
    if HF_API is None:
        tok = hf_token()                                 # 토큰을 환경에서 먼저 빼 둔 뒤에야 설치 프로그램을 부른다
        try:
            from huggingface_hub import HfApi
        except ImportError:
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub"], capture_output=True, env=clean_env())
            from huggingface_hub import HfApi
        api = HfApi(token=tok)
        hf_ensure_private(api)                           # 실패하면 담지 않는다
        HF_API, HF_API_OWNED = api, True
    return HF_API


def hf_supported(fn, **kw):
    """fn이 받는 키워드만 넘긴다(옛 huggingface_hub 호환). 값이 None이면 넘기지 않는다."""
    kw = {k: v for k, v in kw.items() if v is not None}
    try:
        params = inspect.signature(fn).parameters
    except (TypeError, ValueError):
        return {}
    if any(p.kind is inspect.Parameter.VAR_KEYWORD for p in params.values()):
        return kw
    return {k: v for k, v in kw.items() if k in params}


def hf_ensure_private(api=None):
    """저장소가 아직 비공개인지 본다. 공개면 멈추고, 망 오류는 그대로 올려 부른 쪽이 다시 하게 둔다. 저장소 정보를 돌려준다."""
    info = (api or hf_api()).dataset_info(HF_REPO_ID)
    if getattr(info, "private", None) is not True:
        raise NotebookStop("공개 허깅페이스 저장소는 쓰지 않는다(private=True 필요)")
    return info


def hf_forget_api():
    """검증에 실패한 연결과 토큰을 버린다. 통합 노트북이 넘겨준 토큰은 그 노트북 것이라 그대로 둔다."""
    global HF_API, HF_API_OWNED
    HF_API, HF_API_OWNED = None, False
    if not HF_API_INJECTED:
        globals().pop("_HF_STORE_TOKEN", None)


def hf_check_private():
    try:
        return hf_ensure_private()
    except NotebookStop:
        hf_forget_api()
        raise
    except Exception as e:
        hf_forget_api()
        raise NotebookStop(f"허깅페이스 저장소를 읽지 못했다: {HF_REPO_ID} ({type(e).__name__}). "
                           "PC에서 준비 --보관 hf를 먼저 돌렸는지, HF_TOKEN에 이 저장소 읽기와 쓰기 권한이 있는지 본다") from None


def hf_missing(e):
    return isinstance(e, FileNotFoundError) or type(e).__name__ in ("EntryNotFoundError", "RemoteEntryNotFoundError") \
        or getattr(getattr(e, "response", None), "status_code", None) == 404


def hf_conflict(e):
    """parent_commit을 걸고 쓴 사이 남이 먼저 커밋했다(412 Precondition Failed나 409 Conflict)."""
    code = getattr(getattr(e, "response", None), "status_code", None)
    return code in (409, 412) or any(k in str(e) for k in ("412", "Precondition Failed", "parent commit", "parent_commit"))


def hf_get(remote, local_dir, revision=None):
    api = hf_api()
    fn = getattr(api, "hf_hub_download", None)
    if fn is None:                                       # 옛 huggingface_hub
        from huggingface_hub import hf_hub_download
        return Path(hf_hub_download(repo_id=HF_REPO_ID, repo_type="dataset", filename=remote, local_dir=str(local_dir),
                                    force_download=True, token=globals().get("_HF_STORE_TOKEN") or hf_token(),
                                    **({"revision": revision} if revision else {})))
    return Path(fn(repo_id=HF_REPO_ID, repo_type="dataset", filename=remote, local_dir=str(local_dir), force_download=True,
                   **hf_supported(fn, revision=revision)))


def hf_list_files(revision=None):
    """저장소 파일 목록. revision을 주면 그 커밋의 목록이다(같은 머리 커밋에서 보고 판단한다)."""
    fn = hf_api().list_repo_files
    return list(fn(HF_REPO_ID, repo_type="dataset", **hf_supported(fn, revision=revision)))


def hf_read_json(remote, revision=None):
    """원격 JSON 하나. 깨졌으면 {}를 돌려준다. 파일이 없거나 망 오류면 그대로 올린다."""
    tmp = Path(HF_LOCAL_ROOT) / ".reads" / uuid.uuid4().hex
    try:
        raw = hf_get(remote, tmp, revision).read_text(encoding="utf-8")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    try:
        value = json.loads(raw)
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def hf_jobs(workflow=None):
    """{job_id: {작업 폴더 안 파일}}. manifest.json이 올라간 작업만 센다."""
    workflow, jobs = workflow or WORKFLOW, {}
    pre = f"jobs/{workflow}/"
    for f in hf_list_files():
        if f.startswith(pre):
            parts = f[len(pre):].split("/", 1)
            if len(parts) == 2 and re.fullmatch(rf"{workflow}_\d{{8}}_\d{{6}}_[0-9a-f]{{8}}", parts[0]):
                jobs.setdefault(parts[0], set()).add(parts[1])
    return {k: v for k, v in jobs.items() if "manifest.json" in v}


def hf_lock_path(job_id):
    return f"jobs/{WORKFLOW}/{job_id}/.running.lock"


def hf_read_lock(job_id, revision=None):
    """원격 잠금. 파일이 없을(404) 때만 None, 읽었는데 깨졌으면 {}. 망 오류는 세 번 다시 해 보고 HfLockReadError로 올린다.

    revision을 주면 그 커밋에서 읽는다. 머리 커밋 하나를 정해 두고 그 커밋 기준으로 판단할 때 쓴다.
    """
    last = None
    for n in range(3):
        tmp = Path(HF_LOCAL_ROOT) / ".locks" / uuid.uuid4().hex
        try:
            raw = hf_get(hf_lock_path(job_id), tmp, revision).read_text(encoding="utf-8")
        except Exception as e:
            if hf_missing(e):
                return None
            last = e
            time.sleep(min(2.0, HF_LOCK_SETTLE_SEC))
            continue
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        try:
            value = json.loads(raw)
        except ValueError:
            return {}
        return value if isinstance(value, dict) else {}
    raise HfLockReadError(f"허깅페이스 잠금을 읽지 못했다: {job_id} ({type(last).__name__})")


def hf_lock_alive(info):
    """남이 30분 안에 새로 쓴 잠금인가. 깨진 잠금은 끊긴 것으로 본다."""
    try:
        return bool(info) and info.get("lock_id") != HF_LOCK_ID and float(info.get("expires_at") or 0) > time.time()
    except (TypeError, ValueError):
        return False


def hf_busy(job_id):
    """남이 돌리고 있나. 잠금을 망 오류로 못 읽었으면 남의 것일 수 있어 돌리고 있다고 본다."""
    try:
        return hf_lock_alive(hf_read_lock(job_id))
    except HfLockReadError:
        return True


def hf_write_lock(job_id, base_sha=None):
    """잠금을 쓴다. base_sha를 주면 parent_commit으로 걸어, 그사이 남이 커밋했으면 서버가 412로 거절한다."""
    api = hf_api()
    body = {"lock_id": HF_LOCK_ID, "runtime_id": RUNTIME_ID, "job_id": job_id, "expires_at": time.time() + HF_LOCK_SEC,
            "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(STARTED))}
    api.upload_file(path_or_fileobj=json.dumps(body).encode("utf-8"), path_in_repo=hf_lock_path(job_id), repo_id=HF_REPO_ID,
                    repo_type="dataset", commit_message=f"lock {job_id}", **hf_supported(api.upload_file, parent_commit=base_sha))


def pick_hf_job():
    jobs = hf_jobs()
    if JOB_ID:
        if not re.fullmatch(r"[a-z]+_\d{8}_\d{6}_[0-9a-f]{8}", JOB_ID):
            raise ValueError("JOB_ID 꼴이 다르다")
        if JOB_ID not in jobs:
            raise NotebookStop(f"허깅페이스 저장소에 작업이 없다: {JOB_ID}")
        if "result.json" in jobs[JOB_ID] and not ALLOW_RERUN:
            raise NotebookStop(f"이미 끝난 작업이다: {JOB_ID}. 다시 돌리려면 맨 위의 ALLOW_RERUN을 True로 바꾼다")
        if ".running.lock" in jobs[JOB_ID] and hf_busy(JOB_ID):
            raise NotebookStop(f"다른 런타임이 이 작업을 돌리고 있다: {JOB_ID}")
        return JOB_ID
    if not AUTO_PICK_LATEST:
        raise ValueError("JOB_ID를 넣거나 AUTO_PICK_LATEST를 True로 둔다")
    waiting = sorted((k for k, v in jobs.items() if "result.json" not in v), key=lambda k: k.split("_", 1)[1], reverse=True)
    for k in waiting:                                    # 끝난 작업은 저절로 다시 돌리지 않는다
        if ".running.lock" not in jobs[k] or not hf_busy(k):
            return k
    raise NotebookStop("남은 작업을 모두 다른 런타임이 돌리고 있다" if waiting else
                       "새로 돌릴 작업이 없다. PC에서 준비 --보관 hf를 먼저 돌린다(드라이브에 준비했으면 맨 위를 STORAGE = \"drive\"로 바꾼다). "
                       "끝난 작업을 다시 돌리려면 JOB_ID에 작업 번호를 넣고 ALLOW_RERUN을 True로 바꾼다")


def hf_take_lock(job_id):
    """저장소 머리 커밋(sha)을 읽고, 잠금이 비었거나 끊겼을 때만 parent_commit=그 sha로 잠금을 쓴다.

    두 런타임이 같은 빈 잠금을 보고 함께 써도 서버는 먼저 온 커밋 하나만 받고 나머지는 412로 거절한다.
    남의 다른 작업 커밋 때문에 거절됐으면 머리를 새로 읽어 세 번까지 다시 한다.
    잠그기 바로 앞에서 같은 머리 커밋의 result.json도 본다. 그사이 다른 런타임이 끝냈으면 여기서 멈추고,
    끝낸 커밋이 잠금 쓰기와 엇갈리면 412가 나서 다음 차례에 새 머리의 result.json을 보고 멈춘다.
    """
    global HF_JOB_ID
    for n in range(3):
        info = hf_ensure_private()
        head = getattr(info, "sha", None)
        if not (ALLOW_RERUN and EXPLICIT_JOB_ID) and f"jobs/{WORKFLOW}/{job_id}/result.json" in hf_list_files(revision=head):
            raise NotebookStop(f"이미 다른 런타임이 완료한 작업이다: {job_id}")
        try:
            lock = hf_read_lock(job_id, revision=head)
        except HfLockReadError:
            raise NotebookStop(f"잠금을 읽지 못해 다른 런타임이 돌리고 있을 수 있다: {job_id}. 잠시 뒤 다시 실행한다") from None
        if hf_lock_alive(lock):
            raise NotebookStop(f"다른 런타임이 이 작업을 먼저 잡았다: {job_id}")
        try:
            HF_JOB_ID = job_id                           # 쓰다 끊겨도 내 잠금이면 hf_release가 지운다
            hf_write_lock(job_id, head)
            break
        except Exception as e:
            if not hf_conflict(e):
                raise
            if n == 2:
                HF_JOB_ID = None
                raise NotebookStop(f"다른 런타임과 동시에 잡으려 해 잠금을 얻지 못했다: {job_id}. 잠시 뒤 다시 실행한다") from None
            time.sleep(min(2.0, HF_LOCK_SETTLE_SEC) * (n + 1))
    time.sleep(HF_LOCK_SETTLE_SEC)                       # parent_commit을 못 쓰는 옛 판이면 나중에 쓴 쪽만 남으니 한 번 더 본다
    if (hf_read_lock(job_id) or {}).get("lock_id") != HF_LOCK_ID:
        HF_JOB_ID = None
        raise NotebookStop(f"다른 런타임이 이 작업을 먼저 잡았다: {job_id}")


def hf_start_beat(job_id):
    """10분마다 잠금 만료를 뒤로 미룬다. 돌려준 함수를 부르면 멈춘다.

    망이 잠깐 끊겨 잠금을 못 읽거나 못 쓰면 스레드를 끝내지 않고 다음 주기에 다시 한다.
    잠금을 실제로 읽었는데 남의 것(또는 지워짐)으로 확인됐을 때와, 시작한 지 HF_MAX_BEAT_SEC가 지났을 때 멈춘다.
    """
    stop, began = threading.Event(), time.time()

    def beat():
        while not stop.wait(HF_LOCK_BEAT_SEC):
            if time.time() - began > HF_MAX_BEAT_SEC:
                print("심장박동이 최대 시간을 넘겨 멈췄다(잠금은 30분 뒤 끊긴 것으로 본다)", flush=True)
                return
            try:
                info = hf_ensure_private()
                if (hf_read_lock(job_id) or {}).get("lock_id") != HF_LOCK_ID:
                    return                               # 남에게 넘어갔으면 덮지 않는다
                if not stop.is_set():
                    hf_write_lock(job_id, getattr(info, "sha", None))
            except NotebookStop:
                return                                   # 저장소가 공개로 바뀌었다
            except Exception:
                pass                                     # 망 오류와 412는 다음 주기에 다시 한다
    thread = threading.Thread(target=beat, daemon=True)
    thread.start()

    def finish():
        stop.set()
        thread.join(timeout=60)
    return finish


def hf_release():
    """내 잠금일 때만 지운다. 머리 커밋을 읽어 그 커밋에서 내 잠금인지 보고, parent_commit=그 커밋으로 지운다.

    그사이 남이 커밋하면(412) 새 머리에서 내 잠금인지 다시 본다. 남의 잠금은 절대 지우지 않는다. 못 지워도 30분 뒤면 끊긴 것으로 본다.
    """
    global HF_JOB_ID
    job_id, HF_JOB_ID = HF_JOB_ID, None
    if job_id is None:
        return
    for n in range(3):
        try:
            api = hf_api()
            head = getattr(api.dataset_info(HF_REPO_ID), "sha", None)
            lock = hf_read_lock(job_id, revision=head)
            if not lock or lock.get("lock_id") != HF_LOCK_ID:
                return
            api.delete_file(hf_lock_path(job_id), HF_REPO_ID, repo_type="dataset", commit_message=f"unlock {job_id}",
                            **hf_supported(api.delete_file, parent_commit=head))
            return
        except Exception as e:
            if hf_missing(e):
                return                                   # 이미 없다
            if n == 2:
                print("허깅페이스 잠금을 못 풀었다(30분 뒤 저절로 풀린다):", type(e).__name__)
            else:
                time.sleep(min(2.0, HF_LOCK_SETTLE_SEC))


def hf_abort():
    """멈추거나 실패했을 때 심장박동과 원격 잠금을 함께 정리한다."""
    try:
        HF_STOP_BEAT()
    finally:
        hf_release()


def hf_download(job_id):
    """manifest.json과 inputs/만 받는다. 코랩 로컬 디스크라 드라이브보다 빠르다."""
    job = Path(DRIVE_ROOT) / "jobs" / WORKFLOW / job_id
    outs = job / "outputs"
    made = (job / "result.json").exists() or (outs.is_dir() and any(p.is_file() and p.stat().st_size > 0 for p in outs.rglob("*")))
    if made and not (job / ".hf_synced").exists():
        # 앞서 이 런타임에서 만들었는데 허깅페이스에 못 올린 결과나 중간 산출물이다. 지우지 않고 옆에 옮겨 둔다.
        backup = Path(HF_LOCAL_ROOT) / "unsynced_backup" / f"{job_id}_{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
        backup.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(job), str(backup))
        print("허깅페이스에 못 올린 앞선 결과를 옮겨 두었다:", backup)
    shutil.rmtree(job, ignore_errors=True)               # 같은 런타임에서 앞서 돌려 이미 올린 흔적은 지우고 새로 받는다
    prefix = f"jobs/{WORKFLOW}/{job_id}/"
    api = hf_api()
    fn = getattr(api, "snapshot_download", None)
    if fn is not None:
        fn(repo_id=HF_REPO_ID, repo_type="dataset", local_dir=DRIVE_ROOT, allow_patterns=[prefix + "manifest.json", prefix + "inputs/*"])
    else:
        for f in api.list_repo_files(HF_REPO_ID, repo_type="dataset"):
            if f == prefix + "manifest.json" or f.startswith(prefix + "inputs/"):
                hf_get(f, DRIVE_ROOT)
    if not (job / "manifest.json").exists():
        raise NotebookStop(f"허깅페이스 저장소에서 작업을 받지 못했다: {job_id}")
    manifest = json.loads((job / "manifest.json").read_text(encoding="utf-8"))
    for rec in manifest["inputs"]:
        staged = safe_job_path(rec["staged"], job)
        if not staged.is_file() or sha256_file(staged) != rec["sha256"]:
            raise ValueError(f"받은 입력 파일이 준비 때와 다르다: {rec['staged']}")
    return job


def hf_commit_ops(api):
    """(CommitOperationAdd, CommitOperationDelete). 이 판이나 연결이 create_commit을 못 쓰면 None."""
    if not callable(getattr(api, "create_commit", None)):
        return None
    try:
        from huggingface_hub import CommitOperationAdd, CommitOperationDelete
    except ImportError:
        return None
    return CommitOperationAdd, CommitOperationDelete


def hf_local_results():
    """올릴 로컬 파일: {저장소 안 상대 경로: 로컬 경로}. result.json과 outputs/ 아래 모든 파일(*.tmp, *.part 뺌)."""
    files = {"result.json": JOB / "result.json"}
    out = JOB / "outputs"
    if out.is_dir():
        for p in sorted(out.rglob("*")):
            if p.is_file() and not p.name.endswith((".tmp", ".part")):
                files["outputs/" + p.relative_to(out).as_posix()] = p
    return files


def hf_publish(result):
    """result.json과 outputs/를 한 커밋으로 올린다.

    올리기 바로 앞에서 저장소가 아직 비공개인지, 잠금이 아직 내 것인지 다시 보고, 그때 읽은 머리 커밋을 parent_commit으로 건다.
    create_commit을 쓸 수 있으면 옛 outputs/ 지우기와 새 파일 넣기를 create_commit 한 번에 담는다(큰 파일도 커밋이 나뉘지 않는다).
    다시 돌린 작업이 산출물 없이 실패했고 원격에 앞선 성공 결과가 있으면, 그 결과를 지우거나 덮지 않고 멈춘다.
    세 번 다 실패하면 원격 잠금은 풀되(마지막 칸의 release_lock) 이 런타임의 결과는 지우지 않고 남긴다.
    """
    api = hf_api()
    ops = hf_commit_ops(api)
    prefix = f"jobs/{WORKFLOW}/{HF_JOB_ID}"
    for n in range(3):
        try:
            info = hf_ensure_private()                   # 도는 사이 공개로 바뀌었으면 여기서 멈춘다(NotebookStop). 망 오류는 다시 한다
            head = getattr(info, "sha", None)
            try:
                mine = (hf_read_lock(HF_JOB_ID, revision=head) or {}).get("lock_id") == HF_LOCK_ID
            except HfLockReadError:
                mine = None
            if mine is False:
                raise NotebookStop(f"허깅페이스 작업 잠금이 내 것이 아니라 결과를 올리지 않았다: {HF_JOB_ID}. 결과는 이 런타임의 {JOB}에 남아 있다")
            if mine is None:
                raise HfLockReadError("잠금을 읽지 못했다")
            remote = [f for f in hf_list_files(revision=head) if f.startswith(prefix + "/")]
            if ALLOW_RERUN and result.get("status") == "failed" and not result.get("outputs") and f"{prefix}/result.json" in remote:
                prev = hf_read_json(f"{prefix}/result.json", revision=head)
                if prev.get("status") in ("completed", "partial") or bool(prev.get("outputs")):
                    print("재실행이 실패(산출물 없음)해 기존의 성공 결과를 그대로 보존했다")
                    raise HfKeptResult(f"재실행 실패로 기존 성공 결과를 보존했다: {HF_JOB_ID}")
            message = f"finish {HF_JOB_ID} ({result['status']})"
            if ops is not None:
                add, delete = ops
                local = hf_local_results()
                changes = [delete(path_in_repo=f) for f in remote
                           if f.startswith(prefix + "/outputs/") and f[len(prefix) + 1:] not in local]
                changes += [add(path_in_repo=f"{prefix}/{rel}", path_or_fileobj=str(p)) for rel, p in local.items()]
                hf_ensure_private()                      # 목록을 읽고 묶는 사이 공개로 바뀌었으면 쓰기 바로 앞에서 멈춘다
                api.create_commit(repo_id=HF_REPO_ID, repo_type="dataset", operations=changes, commit_message=message,
                                  **hf_supported(api.create_commit, parent_commit=head))
            else:                                        # 옛 huggingface_hub: upload_folder 한 번
                hf_ensure_private()                      # 쓰기 바로 앞에서 비공개를 한 번 더 본다
                api.upload_folder(repo_id=HF_REPO_ID, repo_type="dataset", folder_path=str(JOB), path_in_repo=prefix,
                                  allow_patterns=["result.json", "outputs/**"], ignore_patterns=["*.tmp", "*.part"], commit_message=message,
                                  **hf_supported(api.upload_folder, parent_commit=head, delete_patterns=["outputs/**"]))
            try:                                         # 커밋 바로 뒤 비공개를 다시 본다. 망 오류면 커밋은 끝났으니 다시 올리지 않는다
                after = api.dataset_info(HF_REPO_ID)
            except Exception as e:
                print("경고: 결과 커밋은 성공했으나 비공개 사후 확인이 망 오류로 실패해 로컬 결과도 함께 보존했다:", type(e).__name__)
                return                                   # 비공개를 확인하지 못했으니 .hf_synced를 쓰지 않는다
            if getattr(after, "private", None) is not True:
                raise NotebookStop(f"결과를 올리는 사이 저장소가 공개로 바뀌었다({HF_REPO_ID}). 허깅페이스에서 즉시 비공개로 되돌리고 확인한다")
            write_text(JOB / ".hf_synced", HF_REPO_ID + "\n")
            print("허깅페이스 비공개 저장소에 결과를 올렸다:", HF_REPO_ID)
            return
        except (NotebookStop, HfKeptResult):
            raise
        except Exception as e:
            if n == 2:
                print("허깅페이스에 결과를 올리지 못했다. 결과는 이 런타임의", JOB, "에 남아 있다(다시 돌리면 unsynced_backup에 옮겨 둔다)")
                raise
            print("결과 올리기 실패, 다시 한다:", type(e).__name__)
            time.sleep(5 * (n + 1))


if STORAGE == "hf":
    DRIVE_ROOT = HF_LOCAL_ROOT
    Path(DRIVE_ROOT).mkdir(parents=True, exist_ok=True)
    hf_check_private()
    JOB_ID = pick_hf_job()
    try:
        hf_take_lock(JOB_ID)
        HF_STOP_BEAT = hf_start_beat(JOB_ID)             # 큰 입력을 받느라 30분을 넘겨도 잠금이 살아 있게 받기 전에 켠다
        hf_download(JOB_ID)
    except BaseException:
        hf_abort()
        raise

try:                                                     # 여기서 멈추거나 실패하면 허깅페이스 잠금과 심장박동도 함께 정리한다
    GPU = detect_gpu()
    JOB = pick_job()
    MANIFEST_SHA256 = sha256_file(JOB / "manifest.json")
    MANIFEST = json.loads((JOB / "manifest.json").read_text(encoding="utf-8"))
    OPT, PLAN = MANIFEST["options"], MANIFEST["gpu_plan"]
    if MANIFEST["workflow"] != WORKFLOW:
        raise ValueError("이 노트북의 작업이 아니다")
    for rec in MANIFEST["inputs"]:
        if sha256_file(safe_job_path(rec["staged"])) != rec["sha256"]:
            raise ValueError(f"입력 파일이 준비 때와 다르다: {rec['staged']} (드라이브 동기화가 끝났는지 본다)")
    ORIGINAL = {rec["staged"]: rec["original_name"] for rec in MANIFEST["inputs"]}
    check_option_paths(OPT)                              # options가 가리키는 파일은 모두 inputs/ 안이어야 한다

    OUT, WORK = JOB / "outputs", Path("/content/synk_work" if Path("/content").exists() else JOB / "work") / JOB.name
    release_lock = start_heartbeat(acquire_lock(JOB))
except BaseException:
    if STORAGE == "hf":
        hf_abort()
    raise
if STORAGE == "hf":                                      # 잠금을 풀 때 허깅페이스 잠금도 함께 푼다
    def release_lock(_local=release_lock):
        try:
            _local()
        finally:
            hf_abort()
try:
    for _moving in JOB.glob("result_moving_*.json"):     # 옛 결과를 옮기다 끊긴 자리를 마저 옮긴다
        _prev = JOB / f"outputs_prev_{_moving.stem.rsplit('_', 1)[1]}"
        if not _prev.exists():
            OUT.rename(_prev) if OUT.exists() else _prev.mkdir()
        os.replace(_moving, _prev / "result_prev.json")
    _done = (JOB / "result.json").exists()
    if _done and not (ALLOW_RERUN and EXPLICIT_JOB_ID):  # 잠금을 기다리는 사이 다른 런타임이 끝냈다
        raise NotebookStop(f"이미 끝난 작업이다: {JOB.name}")
    if OUT.exists() or _done:
        _stamp = time.time_ns()
        _prev, _moving = JOB / f"outputs_prev_{_stamp}", JOB / f"result_moving_{_stamp}.json"
        # 옛 산출물과 결과 기록은 지우지 않고 함께 옆에 둔다. 기록부터 빼 두어, 끊겨도 다음 실행이 짝을 맞춘다.
        if _done:
            os.replace(JOB / "result.json", _moving)
        if OUT.exists():
            OUT.rename(_prev)
        else:
            _prev.mkdir()
        if _done:
            os.replace(_moving, _prev / "result_prev.json")
    OUT.mkdir(parents=True)
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir(parents=True)
except BaseException:
    release_lock()
    raise

STEPS = []


class SkipStep(Exception):
    """이 단계는 조건이 안 맞아 건너뛴다."""


class PartialStep(Exception):
    """이 단계는 일부만 됐다."""


def release_memory():
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except ImportError:
        pass


def run_step(name, fn):
    """한 단계가 실패해도 다음 단계와 결과 기록은 이어 간다."""
    t0, rec, value = time.time(), {"name": name}, None
    print(f"[{name}] 시작", flush=True)
    try:
        value = fn()
        rec["status"] = "completed"
    except SkipStep as e:
        rec.update(status="skipped", reason=str(e))
    except PartialStep as e:
        rec.update(status="partial", reason=str(e)[:500])
    except Exception as e:
        text = f"{type(e).__name__}: {e}"
        oom = "out of memory" in text.lower()
        rec.update(status="failed", reason="out_of_memory" if oom else text[:500])
        traceback.print_exc()
    rec["elapsed_sec"] = round(time.time() - t0, 1)
    STEPS.append(rec)
    release_memory()
    print(f"[{name}] {rec['status']} {rec.get('reason', '')} ({rec['elapsed_sec']}초)", flush=True)
    return value


def pipeline_error(name, e):
    """단계 밖의 코드가 터져도 셀을 멈추지 않고 실패로 적는다. 그래야 마지막 칸이 결과를 쓰고 잠금을 푼다."""
    traceback.print_exc()
    STEPS.append({"name": name, "status": "failed", "reason": f"{type(e).__name__}: {e}"[:500], "elapsed_sec": 0.0})


def run_pipeline(fn):
    """준비가 실패했으면 단계를 돌리지 않는다."""
    if any(s["name"] == "pipeline_prepare" for s in STEPS):
        return
    try:
        fn()
    except Exception as e:
        pipeline_error("pipeline", e)


def sh(*args, **kw):
    kw.setdefault("env", clean_env())                    # 바깥 프로그램은 토큰 환경변수를 물려받지 않는다
    r = subprocess.run([str(a) for a in args], capture_output=True, **kw)
    if r.returncode:
        raise RuntimeError(f"{args[0]} 실패: {r.stderr.decode('utf-8', 'replace')[-500:]}")
    return r.stdout


print("작업", JOB.name, "| GPU", GPU["name"], GPU["vram_gb"], "GB |", {"free": "무료", "paid": "유료", "none": "GPU 없음"}[GPU["tier"]])
'''

DEPS = r'''
# 설치: 모델은 DRIVE_ROOT의 cache에 둔다(드라이브면 다음에 다시 받지 않고, 허깅페이스 보관이면 이 런타임의 로컬 디스크다).
CACHE = Path(DRIVE_ROOT) / "cache"
for env, sub in (("HF_HOME", "huggingface"), ("TORCH_HOME", "torch"), ("INSIGHTFACE_HOME", "insightface")):
    (CACHE / sub).mkdir(parents=True, exist_ok=True)
    os.environ[env] = str(CACHE / sub)
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
# 토큰은 이 변수에만 둔다. 환경 변수에 넣으면 pip, git, ffmpeg 같은 바깥 프로그램까지 물려받는다.
# 모델 받기(승인제 모델 포함)는 보안 비밀 HF_MODEL_TOKEN을 먼저 쓰고, 없으면 HF_TOKEN(첫 칸이 받아 둔 저장소 토큰)을 쓴다.
_env_token = ""
for _key in ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HUGGINGFACEHUB_API_TOKEN"):
    _val = os.environ.pop(_key, None)
    if _val and not _env_token:
        _env_token = _val
_model_token = os.environ.pop("HF_MODEL_TOKEN", None)


def _secret(name):
    """코랩 보안 비밀에 넣었을 때만 읽는다. 값은 찍지 않는다."""
    try:
        from google.colab import userdata as _userdata
        return _userdata.get(name)
    except Exception:
        return None


# 통합 노트북이 작업마다 넘긴 모델 토큰은 그 표식이 있을 때만 쓴다. 단독 노트북은 보안 비밀에서 읽은 값을 전역에 남기지 않아,
# 비밀 액세스를 끄고 이 칸을 다시 돌리면 바로 저장소 토큰으로 넘어간다.
_model_token = (_model_token or _secret("HF_MODEL_TOKEN")
                or (globals().get("_HF_MODEL_TOKEN") if globals().get("_HF_MODEL_TOKEN_FROM_RUNNER") else None))
HF_TOKEN = _model_token or _secret("HF_TOKEN") or _env_token or globals().get("_HF_STORE_TOKEN")
del _env_token, _model_token


def hf_auth(fn):
    """이 함수가 받는 이름(token이나 use_auth_token)으로 토큰을 건넨다. 받지 않으면 건네지 않는다."""
    if not HF_TOKEN:
        return {}
    try:
        names = inspect.signature(fn).parameters
    except (TypeError, ValueError):
        return {}
    return next(({k: HF_TOKEN} for k in ("token", "use_auth_token") if k in names), {})


INSTALL_ERRORS = {}


def pip_install(*packages):
    """설치가 안 되면 멈추지 않고 적어 둔다. 그 패키지를 쓰는 단계가 실패나 대체 방법으로 기록된다."""
    if _drive is None and not Path("/content").exists():
        return                               # 코랩이 아닌 곳의 파이썬은 건드리지 않는다
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", *packages], capture_output=True, text=True, env=clean_env())
    if r.returncode:
        INSTALL_ERRORS[" ".join(packages)] = r.stderr[-300:]
        print("설치 실패:", packages)


def fetch(url, path, sha256=None):
    import urllib.request
    path = Path(path)
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(f"{path.name}.{os.getpid()}.{uuid.uuid4().hex[:8]}.part")      # 다른 작업과 같은 이름을 쓰지 않는다
        try:
            urllib.request.urlretrieve(url, tmp)
            if sha256 and sha256_file(tmp) != sha256:
                raise RuntimeError("받은 모델의 해시가 다르다")
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)
    if sha256 and sha256_file(path) != sha256:
        path.unlink(missing_ok=True)
        raise RuntimeError("받은 모델의 해시가 다르다")
    return path


def clone_pinned(url, commit, dst):
    """정해 둔 커밋만 받는다. 커밋을 비워 두면 최신을 받되 크게 알린다."""
    dst = Path(f"{dst}_{uuid.uuid4().hex[:8]}")          # 앞서 받은 것이 손대졌을 수 있어 늘 새 폴더에 받는다
    dst.mkdir(parents=True)
    if not commit:
        print(f"[주의] 커밋을 정하지 않아 최신 코드를 받는다: {url}")
    sh("git", "init", "-q", dst)
    sh("git", "-C", dst, "fetch", "-q", "--depth", "1", url, commit or "HEAD")
    sh("git", "-C", dst, "checkout", "-q", "--detach", "FETCH_HEAD")
    got = sh("git", "-C", dst, "rev-parse", "HEAD").decode().strip()
    if commit and got != commit:
        raise RuntimeError("받은 코드의 커밋이 정해 둔 것과 다르다")
    return dst


@@PACKAGES@@
'''

FINALIZE = r'''
# 결과 기록: 산출물마다 SHA-256을 재고 result.json을 맨 마지막에 한 번에 쓴다.
def check_owner():
    """잠금을 남에게 넘겨줬으면 남의 결과를 덮지 않고 멈춘다."""
    if not own_lock(JOB / ".running.lock"):
        raise NotebookStop(f"이 작업의 잠금이 내 것이 아니라 결과를 쓰지 않았다: {JOB.name}. "
                           "다른 런타임이 이어받았거나, 이미 결과를 쓴 칸을 다시 돌렸거나, 드라이브 연결이 끊긴 것이다")


def finalize():
    check_owner()
    outputs = []
    for p in sorted(OUT.rglob("*")):
        if p.is_file() and not p.name.endswith((".tmp", ".part")):
            outputs.append({"path": "outputs/" + p.relative_to(OUT).as_posix(), "sha256": sha256_file(p), "size": p.stat().st_size})
    states = [s["status"] for s in STEPS]
    if not {"completed", "partial"} & set(states) or not outputs:
        status = "failed"
    else:
        status = "completed" if all(s == "completed" for s in states) else "partial"
    result = {"schema": 1, "workflow": WORKFLOW, "job_id": MANIFEST["job_id"], "manifest_sha256": MANIFEST_SHA256,
              "status": status, "gpu": GPU, "elapsed_sec": round(time.time() - STARTED, 1), "steps": STEPS,
              "install_errors": INSTALL_ERRORS, "outputs": outputs,
              "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    tmp = JOB / f"result.json.{LOCK_TOKEN}.tmp"          # 다른 런타임과 같은 이름을 쓰지 않는다
    try:
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        check_owner()                                    # 해시를 재는 사이 넘어갔을 수 있어 쓰기 바로 앞에서 다시 본다
        os.replace(tmp, JOB / "result.json")
    finally:
        tmp.unlink(missing_ok=True)
    return result


try:
    RESULT = finalize()
    if STORAGE == "hf":
        hf_publish(RESULT)
finally:
    release_lock()
if _drive is not None and AUTO_UNMOUNT:
    try:
        _drive.flush_and_unmount()
        print("드라이브에 모두 올렸다.")
    except Exception as e:
        print("드라이브 마무리 실패:", type(e).__name__, "| 드라이브 웹에서 result.json과 산출물을 확인한다")
elif _drive is not None:
    print("연결을 끊기 전에 drive.google.com에서 이 작업의 result.json과 산출물이 다 보이는지 확인한다(저절로 기다리려면 첫 칸의 AUTO_UNMOUNT = True).")
print("끝:", {"completed": "ok", "partial": "partial(일부 단계를 건너뛰거나 실패함)"}.get(RESULT["status"], RESULT["status"]),
      "| 산출물", len(RESULT["outputs"]), "개 | 다 썼으면 런타임 메뉴에서 연결을 끊는다")
'''

# 1번과 3번이 함께 쓰는 계산
ALIGN_PURE = r'''
LANG_NAMES = {"ko": "Korean", "en": "English", "ja": "Japanese", "zh": "Chinese", "yue": "Cantonese", "fr": "French",
              "de": "German", "it": "Italian", "pt": "Portuguese", "ru": "Russian", "es": "Spanish"}
ALIGN_MAX_SEC = 300.0


def plan_chunks(words, total_sec, limit=ALIGN_MAX_SEC):
    """[(시작초, 끝초)] 조각을 만든다. 한 조각은 limit초를 넘지 않고, 앞 조각 뒤쪽에서 가장 긴 쉼에서 자른다."""
    chunks, start = [], 0.0
    while total_sec - start > limit:
        lo, hi = start + limit * 0.5, start + limit
        gaps = [(b["start"] - a["end"], (a["end"] + b["start"]) / 2) for a, b in zip(words, words[1:])
                if lo <= (a["end"] + b["start"]) / 2 <= hi and b["start"] > a["end"]]
        cut = max(gaps)[1] if gaps else hi
        chunks.append((start, cut))
        start = cut
    if total_sec > start:
        chunks.append((start, total_sec))
    return chunks


ALIGN_MIN_MATCH = 0.6


def no_space(tokens):
    """일본어, 중국어처럼 띄어쓰기로 낱말을 나누지 않는 글인가. 짧은 문장은 글자 종류로 안다."""
    letters = [ch for t in tokens for ch in t if ch.isalnum()]
    cjk = sum("\u3040" <= ch <= "\u30ff" or "\u3400" <= ch <= "\u9fff" or "\uf900" <= ch <= "\ufaff" for ch in letters)
    return bool(letters) and (sum(map(len, tokens)) / len(tokens) > 20 or cjk / len(letters) > 0.5)


def split_script_report(script, words, chunks):
    """대본을 받아쓴 낱말과 맞대어 조각마다 나누고, 얼마나 믿을 만한지 함께 돌려준다.

    맞는 낱말 사이에 조각 경계가 있으면 시간에 비례해 나눈다. 하나도 안 맞으면 조각 길이에 비례해 나눈다.
    띄어쓰기가 없는 대본은 글자로 나눈다. 대본은 빠지거나 겹치지 않는다.
    """
    import difflib
    norm = lambda s: re.sub(r"[\W_]+", "", s).lower()
    tokens, sep = script.split(), " "
    heard = [(norm(w["word"]), (w["start"] + w["end"]) / 2) for w in words]
    if no_space(tokens):
        tokens, sep = list(" ".join(tokens)), ""
        heard = [(ch, w["start"] + (w["end"] - w["start"]) * (k + 0.5) / len(norm(w["word"])))
                 for w in words for k, ch in enumerate(norm(w["word"]))]
    a, b = [norm(t) for t in tokens], [h[0] for h in heard]
    anchors = []
    for m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        anchors += [(m.a + k, heard[m.b + k][1]) for k in range(m.size) if a[m.a + k]]
    out, pos = [], 0
    for i, (_, end) in enumerate(chunks):
        if i == len(chunks) - 1:
            nxt = len(tokens)
        else:
            k0, t0 = next(((k, t) for k, t in reversed(anchors) if t < end), (-1, chunks[0][0]))
            k1, t1 = next(((k, t) for k, t in anchors if t >= end), (len(tokens), chunks[-1][1]))
            share = (end - t0) / (t1 - t0) if t1 > t0 else 1.0
            nxt = k0 + 1 + round(max(0, k1 - k0 - 1) * min(1.0, max(0.0, share)))
            nxt = max(pos, min(len(tokens), nxt))
        out.append(sep.join(tokens[pos:nxt]))
        pos = nxt
    usable, spoken = sum(1 for x in a if x), sum(1 for x in b if x)
    # 받아쓴 말이 없으면 맞는지 알 수 없다. 대본이 짧아 말의 일부만 덮어도 낮게 나오도록 긴 쪽으로 나눈다.
    match = round(len(anchors) / max(usable, spoken), 4) if usable and spoken else None
    warning = "alignment_unverified" if match is None else ("low_alignment_confidence" if match < ALIGN_MIN_MATCH else None)
    report = {"chunks": len(chunks), "anchors": len(anchors), "match": match, "unverified": match is None,
              "method": "single" if len(chunks) <= 1 else ("anchored" if anchors else "proportional"), "warning": warning}
    return out, report


def split_script(script, words, chunks):
    return split_script_report(script, words, chunks)[0]


def map_to_script(text, items):
    """정렬기가 쪼갠 조각(학교, 에서)을 대본의 어절(학교에서.)로 되돌린다. 어절의 시각은 첫 조각 시작부터 마지막 조각 끝까지다."""
    import difflib
    tokens = text.split()
    if no_space(tokens):                                 # 띄어쓰기가 없는 말은 정렬기의 낱말에 문장부호만 붙인다
        tokens, pos = [], 0
        for it in items:
            at = text.find(it["word"], pos)
            if at < 0:
                return [dict(it) for it in items]
            end = at + len(it["word"])
            while end < len(text) and not text[end].isalnum():
                end += 1
            tokens.append(text[at:end].strip())
            pos = end
    flat = [(ch.lower(), k) for k, it in enumerate(items) for ch in it["word"] if ch.isalnum()]
    want = [(ch.lower(), i) for i, t in enumerate(tokens) for ch in t if ch.isalnum()]
    spans = {}
    for m in difflib.SequenceMatcher(None, [x[0] for x in want], [x[0] for x in flat], autojunk=False).get_matching_blocks():
        for k in range(m.size):
            spans.setdefault(want[m.a + k][1], []).append(flat[m.b + k][1])
    out = []
    for i, token in enumerate(tokens):
        if i in spans:
            out.append({"word": token, "start": items[min(spans[i])]["start"], "end": items[max(spans[i])]["end"]})
        elif out and not any(ch.isalnum() for ch in token):
            out[-1]["word"] += token                     # 홀로 선 문장부호는 앞말에 붙인다
        elif items:
            at = out[-1]["end"] if out else items[0]["start"]
            out.append({"word": token, "start": at, "end": at})
    return out
'''

ALIGN_RUN = r'''
def decode_audio(path, sr=16000, timeline=False, skip_sec=0.0):
    """timeline이면 파일 안의 시각대로 소리를 놓는다. skip_sec은 영상 첫 장보다 먼저 나오는 소리의 길이다."""
    import numpy as np
    flt = ["-af", f"aresample={sr}:async=1:min_hard_comp=0.001:first_pts=0"] if timeline else []
    raw = sh("ffmpeg", "-v", "error", "-nostdin", "-i", path, "-vn", *flt, "-ac", "1", "-ar", sr, "-f", "f32le", "-")
    return np.frombuffer(raw, np.float32)[round(skip_sec * sr):]


def load_aligner():
    import torch
    from qwen_asr import Qwen3ForcedAligner
    cuda = torch.cuda.is_available()
    # T4는 bfloat16을 흉내만 내서 float16을 쓴다.
    native_bf16 = cuda and torch.cuda.get_device_capability(0)[0] >= 8
    dtype = torch.bfloat16 if native_bf16 else (torch.float16 if cuda else torch.float32)
    return Qwen3ForcedAligner.from_pretrained("Qwen/Qwen3-ForcedAligner-0.6B", dtype=dtype, device_map="cuda" if cuda else "cpu", **({"token": HF_TOKEN} if HF_TOKEN else {}))


def align_audio(aligner, audio, script, words, language, sr=16000):
    code = language.split("-")[0].lower()
    if code not in LANG_NAMES:
        raise SkipStep(f"aligner_language_not_supported:{code}")
    chunks = plan_chunks(words, len(audio) / sr)
    parts, report = split_script_report(script, words, chunks)
    out = []
    for (s, e), text in zip(chunks, parts):
        if not text.strip():
            continue
        items = []
        for it in aligner.align(audio=(audio[int(s * sr):int(e * sr)], sr), text=text, language=LANG_NAMES[code])[0]:
            a, b = float(it.start_time) + s, float(it.end_time) + s
            items.append({"word": it.text, "start": round(a, 3), "end": round(max(a, b), 3)})
        out += map_to_script(text, items)
    if not out:
        raise RuntimeError("정렬된 낱말이 없다")
    return out, report
'''

# ── 1번 라디오 ─────────────────────────────────────────────────────────

RADIO_PURE = r'''
F0_MIN_GAP_HZ = 15.0


def assign_hosts(f0_by_speaker):
    """저음은 host_left, 고음은 host_right. 차이가 15Hz보다 작거나 혼자면 모두 host_shared."""
    known = {k: float(v) for k, v in f0_by_speaker.items() if v and math.isfinite(float(v))}
    if len(f0_by_speaker) != 2 or len(known) != 2:
        return {k: "host_shared" for k in f0_by_speaker}
    (lo, lo_hz), (hi, hi_hz) = sorted(known.items(), key=lambda kv: kv[1])
    if hi_hz - lo_hz < F0_MIN_GAP_HZ:
        return {lo: "host_shared", hi: "host_shared"}
    return {lo: "host_left", hi: "host_right"}


def speaker_at(turns, t):
    for s, e, who in turns:
        if s <= t < e:
            return who
    return min(turns, key=lambda x: min(abs(x[0] - t), abs(x[1] - t)))[2] if turns else None


LAW_JOSA = ("으로부터|으로써|으로서|으로|에서|에게|에|이라는|이라고|이라도|이라며|이라면|이라|이란|이나|이며|이고|이다|입니다|인데|"
            "은|는|이|가|을|를|의|과|와|도|만|까지|부터|조차|마저|보다|처럼|만큼|대로|상|엔|로|들")
LAW_SUFFIX = "기본법|특별법|법률안|시행령|시행규칙|개정안|법안|조례|법률|법"
# 앞말이 한 글자인 법(상법, 민법)은 홀로 선 낱말일 때만 본다.
LAW_RE = re.compile(rf"(?:[가-힣A-Za-z0-9]{{2,}}(?:{LAW_SUFFIX})|(?<![가-힣A-Za-z0-9])[가-힣]법)(?=(?:{LAW_JOSA}){{0,3}}(?![가-힣]))")
# 앞말이 붙어도 법 이름이 아닌 것(사용방법, 문제해결법)
NOT_LAW_TAIL = re.compile(r"(?<!소)방법$|(?:사용|활용|해결|요리|공부|작성|학습|풀이|대처|촬영|편집)법$")
NOT_LAW = {"방법", "문법", "불법", "합법", "편법", "화법", "기법", "위법", "마법", "요법", "어법", "용법", "활용법", "사용법", "해법", "비법",
           "수법", "악법", "사법", "입법", "준법", "적법", "필법", "주법", "도법", "검법", "권법", "보법", "심법", "전법", "병법",
           "제법", "무법", "탈법", "산법", "타법", "창법", "작법", "술법", "국법", "율법", "예법", "묘법", "설법", "농법", "침법", "공법", "맥법", "곡법",
           "이법", "그법", "저법", "본법", "동법", "새법", "구법", "현법", "신법", "옛법", "한법", "두법", "각법"}
LAW_MODS = 3                         # 띄어 쓴 법 이름은 앞 세 어절까지 이어 본다(중대 재해 처벌법)
# 법 이름에 들지 않는 앞말
LAW_CONTEXT = {"및", "또는", "그리고", "등", "이", "그", "저", "새", "현행", "개정", "우리", "해당", "관련", "이번", "오늘", "어제", "내일", "올해", "작년", "내년", "최근",
               "지금", "바로", "역시", "다시", "모든", "각", "먼저", "특히", "결국", "물론", "국회", "정부", "한국", "미국", "일본", "중국", "유럽"}
# 조사나 풀이말로 끝난 어절은 법 이름의 앞부분이 아니다. 같은 글자로 끝나는 흔한 이름씨는 뺀다.
LAW_BREAK = re.compile(r"(?:은|는|을|를|의|에|에서|에게|으로|와|과|도|만|까지|부터|보다|처럼|지만|다|요|죠|니까|고|며|면|서|한|된|할|될|던|든|런|로운|다른|지난|나온|려고|[가-힣]{2}(?:이|가|로))$")
LAW_NOUN = re.compile(r"(?:제도|속도|철도|지도|고속도|회의|주의|정의|합의|동의|결과|효과|교과|성과|광고|사고|창고|재해|피해|문서|도서|제한|북한|남한|권한|기한|국가|전문가|작가|평가|"
                      r"허가|인가|물가|주가|어린이|아이|놀이|도로|진로|통로|비만|불만|화면|측면|서면|시설|은행|관광|기은|고도|온도|군도|부도|양도|안전도|의료|원로|신고|보고|권고|참고|해고|"
                      r"수요|중요|필요|가요|탄소|보건의)$")
KO_DIGIT = {"영": 0, "공": 0, "일": 1, "이": 2, "삼": 3, "사": 4, "오": 5, "육": 6, "칠": 7, "팔": 8, "구": 9}
KO_SMALL, KO_BIG = {"십": 10, "백": 100, "천": 1000}, {"만": 10**4, "억": 10**8, "조": 10**12}
PPOINT = r"(?:퍼센트|프로|%)\s?(?:포인트|[pP](?![A-Za-z]))"
UNIT = rf"{PPOINT}|퍼센트|프로|%|포인트|달러|유로|엔|원|개월|년|월|일|명|개|배|건|곳|시간|분|초|조|억|만|위|호"
# 단위 뒤에는 조사나 흔한 꼬리만 올 수 있다. 「3 프로그램」의 「프로」, 「조사 위원회」의 「위」는 단위가 아니다.
TAIL_WORD = ("으로부터|에서부터|이라고|이라는|이라도|이라며|이라면|이라|입니다|이에요|이었[가-힣]{0,4}|였[가-힣]{0,4}|이[다고며면던자]|인데[가-힣]{0,2}|인지|인가|"
             "까지|부터|조차|마저|보다|처럼|만큼|대로|이나|으로|에서|에게|에는|에도|에만|에|은|는|이|가|을|를|의|과|와|다|도|만|로|나|씩|당|쯤|째|간|동안|"
             "정도|가량|이상|이하|미만|초과|이내|이후|이전|짜리|어치|마다|여|대|들|차")
UNIT_END = rf"(?=(?:{TAIL_WORD}){{0,3}}(?![가-힣]))"
BIG = r"[십백천]?[만억조]|[십백천]"
# 음수: 「마이너스 12」나 앞이 빈 자리에 붙은 「-12」. 「10-12」와 「A-12」의 줄표는 부호가 아니다.
SIGN = r"(?P<sign>마이너스\s*|(?<![^\s(\[\"'“‘])[-−–](?=[\d영공일이삼사오육칠팔구십백천]))?"
NUM_RE = re.compile(rf"{SIGN}(?P<n>\d[\d,]*(?:\.\d+)?)(?:\s*(?P<big>{BIG})(?=\s*(?:{UNIT}){UNIT_END}|{UNIT_END}|\s*\d))?(?:\s*(?P<u>{UNIT}){UNIT_END})?")
KO_NUM_RE = re.compile(rf"(?:(?<![가-힣])(?P<sign>마이너스\s*))?(?<![가-힣0-9])(?<![0-9] )(?P<n>[영공일이삼사오육칠팔구십백천만억조]+)(?P<gap>\s*)(?P<u>{UNIT}){UNIT_END}")
_SEC = "(?:[일이삼사오육칠팔구]?천)?(?:[일이삼사오육칠팔구]?백)?(?:[일이삼사오육칠팔구]?십)?[일이삼사오육칠팔구]?"
KO_GRAMMAR = re.compile(rf"(?:(?!조){_SEC}조)?(?:(?!억){_SEC}억)?(?:{_SEC}만)?{_SEC}")
KO_DIGITS = re.compile(r"[영공일이삼사오육칠팔구]{4,}")               # 이공이육년처럼 숫자를 하나씩 읽은 것
# 숫자 글자로만 된 흔한 낱말
KO_NOT_NUM = {"구조", "일조", "이조", "공조", "사조", "오조", "천일", "만일", "만사", "천사", "백사", "백일", "백조", "만조", "천조", "일만", "사이", "이사", "조사", "공사"}
MONEY = ("원", "달러", "유로", "엔")
# 한 글자 수에 단위가 바로 붙으면 다른 낱말이 되는 것(사건, 조건, 천일, 오일)
KO_ONE_WORD = {*(("일" + u) for u in "명원개건분초위호일배곳"), *(("이" + u) for u in "명원개건분초위호일배곳월조만년"), "이시간", "이프로", "이엔", "삼원",
               *(("사" + u) for u in "건원명위초분호배개조"), *(("오" + u) for u in "명일호만조원배"), "육원", "칠원", "팔원", "구분", "구원", "구호", "구명", "구배", "구조", "구위", "구개",
               "십분", "십일", "백일", "백호", "백분", "백조", "백엔", "천일", "천호", "천분", "천만", "천조", "만일", "만분", "만월", "만개", "만조", "사엔", "오엔", "구엔"}
KO_THIS = {"퍼센트", "%", "달러", "유로", "개월", "년", "월"}          # 「이 분」 「이 일」은 「이 사람」 「이 일」이라 이 단위만 2로 읽는다


NATIVE_TEN = {"열": 10, "스물": 20, "스무": 20, "서른": 30, "마흔": 40, "쉰": 50, "예순": 60, "일흔": 70, "여든": 80, "아흔": 90}
NATIVE_ONE = {"한": 1, "두": 2, "세": 3, "네": 4, "다섯": 5, "여섯": 6, "일곱": 7, "여덟": 8, "아홉": 9}
# 서른 명, 스물다섯 개, 백서른 명. 「두세 명」처럼 어림한 수와 낱말 속의 한, 두는 앞뒤가 이어져 걸리지 않는다.
NATIVE_RE = re.compile(rf"(?<![가-힣0-9])(?P<h>[일이삼사오육칠팔구십백천만]*[백천만]\s?)?(?:(?P<t>{'|'.join(NATIVE_TEN)})(?:\s?(?P<o>{'|'.join(NATIVE_ONE)}))?|(?P<o2>{'|'.join(NATIVE_ONE)}))"
                       rf"(?P<gap>\s*)(?P<u>명|개월|개|배|건|곳|시간){UNIT_END}")
NATIVE_NOT = {"한곳", "세배"}        # 붙여 쓰면 다른 낱말이 되는 것
BIG_BEFORE = re.compile(r"(?<![가-힣])(?:수|몇|여러)?\s?[\d,영공일이삼사오육칠팔구십백천만억조]*[십백천만억조]\s*$")      # 앞에 큰 수가 이어진다


def native_tokens(text):
    """고유어로 적은 수와 단위. ko_tokens와 같은 꼴로 낸다."""
    for m in NATIVE_RE.finditer(text):
        h, word, one = (m["h"] or "").strip(), m["t"] or m["o2"], m["o"]
        if (not h and not one and not m["gap"] and word + m["u"] in NATIVE_NOT) or (word == "한" and m["u"] == "배"):
            continue
        if h and not KO_GRAMMAR.fullmatch(h) or BIG_BEFORE.search(text[:m.start()]):
            continue
        value = NATIVE_TEN.get(word, 0) + NATIVE_ONE.get(one or word, 0)
        yield m.start(), m.end(), (ko_number(h) if h else 0) + value, m["u"], False


def ko_tokens(text):
    """한글로 적은 수와 단위. 진짜 수로 읽히는 것만 (시작, 끝, 수, 단위, 음수)로 낸다."""
    for m in KO_NUM_RE.finditer(text):
        n, u = m["n"], m["u"]
        # 「오월 오일」 「이월 삼일」처럼 달과 날이 이어지면 낱말(오일, 이월)이 아니라 날짜다.
        dated = (u == "일" and re.search(r"월\s*$", text[:m.start("n")])) or (u == "월" and re.match(r"\s*(?:\d{1,2}|[일이삼사오육칠팔구십]{1,3})\s*일", text[m.end():]))
        if len(n) == 1 and not dated:
            if n in "영공" or not m["gap"] and n + u in KO_ONE_WORD:
                continue
            if m["gap"] and (n == "이" and u not in KO_THIS and not re.match(PPOINT, u) or n + u == "일일"):
                continue
            if n == "조" and (u not in MONEY or not m["gap"]):      # 조건, 조명, 조원
                continue
            if u in KO_BIG and KO_BIG[u] <= KO_BIG.get(n, 0):
                continue
            if re.search(r"(?:몇|수|여러)\s*$", text[:m.start("n")]):  # 몇 천 명은 정해진 수가 아니다
                continue
        elif len(n) > 1 and n in KO_NOT_NUM and not (n[-1] == "조" and u in MONEY):    # 백조는 새지만 백조 원은 돈이다
            continue
        elif len(n) > 1 and not (KO_DIGITS.fullmatch(n) or (re.search("[십백천만억조]", n) and KO_GRAMMAR.fullmatch(n))):
            continue
        yield m.start(), m.end(), ko_number(n), u, bool(m["sign"])


def ko_numbers(text):
    return [(-v if neg else v, u) for _, _, v, u, neg in sorted([*ko_tokens(text), *native_tokens(text)])]


def exact(value):
    """반올림하지 않은 십진 글. 1234561과 1234562를 다르게, 3.50과 3.5를 같게 적는다."""
    s = format(value, "f")
    s = s.rstrip("0").rstrip(".") if "." in s else s
    return "0" if s == "-0" else s


def ko_number(text):
    total = section = digit = 0
    for ch in text:
        if ch in KO_DIGIT:
            digit = digit * 10 + KO_DIGIT[ch] if digit else KO_DIGIT[ch]
        elif ch in KO_SMALL:
            section, digit = section + (digit or 1) * KO_SMALL[ch], 0
        else:
            total, section, digit = total + ((section + digit) or 1) * KO_BIG[ch], 0, 0
    return total + section + digit


def unit_name(u):
    return "%p" if re.fullmatch(PPOINT, u or "") else {"프로": "%", "퍼센트": "%"}.get(u, u or "")


ISO_DATE = re.compile(r"(?<![\d.\-/])(\d{4})\s?([-./])\s?(\d{1,2})\s?\2\s?(\d{1,2})(?![\d])")
DATE_UNITS = ("년", "월", "일")
# 큰 수를 이어 읽을 때 마지막에 올 수 있는 단위. 「1억 2026년」은 잇지 않는다.
CHAIN_UNITS = ("", "원", "달러", "유로", "엔", "명", "개", "건", "배", "곳")


def date_fact(y, m, d):
    """있는 칸만 순서대로 이은 날짜. 말이 안 되면 None."""
    if (y is not None and not 1000 <= y <= 2999) or (m is not None and not 1 <= m <= 12) or (d is not None and not 1 <= d <= 31):
        return None
    parts = [f"{y:04d}"] if y is not None else []
    return ("date", "-".join(parts + [f"{x:02d}" for x in (m, d) if x is not None]), "")


def number_spans(text):
    """[(시작, 끝, 사실)] 숫자, 금액, 날짜. 날짜는 한 덩어리로, 이어 읽은 큰 수는 더한 하나로 낸다."""
    from decimal import Decimal
    out, taken = [], []
    for m in ISO_DATE.finditer(text):
        fact = date_fact(int(m[1]), int(m[3]), int(m[4]))
        if fact:
            out.append((m.start(), m.end(), fact))
            taken.append((m.start(), m.end()))
    free = lambda s, e: all(e <= a or s >= b for a, b in taken)
    toks = []
    for m in NUM_RE.finditer(text):
        if free(m.start(), m.end()):
            big, u = m["big"] or "", m["u"] or ""
            if not big and u in KO_BIG:
                big, u = u, ""
            sign = m["sign"] if m["sign"] and not (m["sign"].startswith("마") and re.search(r"[가-힣]$", text[:m.start()])) else None
            toks.append({"s": m.start() if sign or not m["sign"] else m.start("n"), "e": m.end(), "n": Decimal(m["n"].replace(",", "")), "neg": bool(sign), "u": u,
                         "small": next((ch for ch in big if ch in KO_SMALL), ""), "big": next((ch for ch in big if ch in KO_BIG), "")})
    for s, e, v, u, neg in [*ko_tokens(text), *native_tokens(text)]:
        if free(s, e) and all(e <= t["s"] or s >= t["e"] for t in toks):
            toks.append({"s": s, "e": e, "n": Decimal(v), "neg": neg, "u": "" if u in KO_BIG else u, "small": "", "big": u if u in KO_BIG else ""})
    toks.sort(key=lambda t: t["s"])

    def joined(a, b):
        return not text[a["e"]:b["s"]].strip(" ") and not b["neg"]
    merged, i = [], 0
    while i < len(toks):
        t = toks[i]
        total, section, j = Decimal(0), t["n"] * KO_SMALL.get(t["small"], 1), i
        floor = KO_SMALL.get(t["small"], 1)                  # 다음 조각은 이보다 작아야 한 수로 이어진다
        if t["big"]:
            total, section, floor = section * KO_BIG[t["big"]], Decimal(0), KO_BIG[t["big"]]
        in_section = bool(t["small"]) and not t["big"]
        while not toks[j]["u"] and (toks[j]["small"] or toks[j]["big"]) and j + 1 < len(toks) and joined(toks[j], toks[j + 1]):
            nxt = toks[j + 1]
            part = nxt["n"] * KO_SMALL.get(nxt["small"], 1)
            gap = nxt["s"] > toks[j]["e"]
            if nxt["u"] not in CHAIN_UNITS or (gap and not nxt["u"] and not nxt["small"] and not nxt["big"]):
                break
            worth = part if in_section else part * KO_BIG.get(nxt["big"], 1)
            if worth >= floor:
                break
            section += part
            floor = KO_SMALL.get(nxt["small"], 1)
            in_section = not nxt["big"]
            if nxt["big"]:
                total, section, floor = total + section * KO_BIG[nxt["big"]], Decimal(0), KO_BIG[nxt["big"]]
            j += 1
        value = total + section
        merged.append({"s": t["s"], "e": toks[j]["e"], "v": -value if t["neg"] else value, "u": toks[j]["u"], "int": value == int(value) and i == j and not (t["small"] or t["big"] or t["neg"])})
        i = j + 1
    i = 0
    while i < len(merged):
        # 년월일, 월일, 년월처럼 이어진 것은 날짜 하나다.
        run = [merged[i]]
        while (len(run) < 3 and i + len(run) < len(merged) and merged[i + len(run)]["u"] in DATE_UNITS and run[-1]["u"] in DATE_UNITS
               and DATE_UNITS.index(merged[i + len(run)]["u"]) == DATE_UNITS.index(run[-1]["u"]) + 1
               and not text[run[-1]["e"]:merged[i + len(run)]["s"]].strip(" ")):
            run.append(merged[i + len(run)])
        if len(run) > 1 and all(t["int"] for t in run):
            part = {t["u"]: int(t["v"]) for t in run}
            fact = date_fact(part.get("년"), part.get("월"), part.get("일"))
            if fact:
                out.append((run[0]["s"], run[-1]["e"], fact))
                i += len(run)
                continue
        t = merged[i]
        out.append((t["s"], t["e"], ("num", exact(t["v"]), unit_name(t["u"]))))
        i += 1
    return sorted(out)


def law_spans(text):
    """[(시작, 끝, 어절들)] 법 이름. 띄어 쓴 앞말(민간 투자법)까지 어절로 담는다."""
    out = []
    for m in LAW_RE.finditer(text):
        base = m.group(0)
        if base in NOT_LAW or NOT_LAW_TAIL.search(base):
            continue
        words, start = [base], m.start()
        while len(base) > 2 and len(words) <= LAW_MODS:      # 상법, 민법은 그 자체가 온 이름이라 앞말을 붙이지 않는다
            w = re.search(r"(?<![^\s\"'“‘(「『])([가-힣A-Za-z0-9]+) $", text[:start])
            if not w:
                break
            word = w.group(1)
            if (word in LAW_CONTEXT or re.search(r"\d", word) or LAW_RE.fullmatch(word) or (len(word) == 1 and not word.isascii())
                    or (LAW_BREAK.search(word) and not LAW_NOUN.search(word))):
                break
            words.insert(0, word)
            start = w.start(1)
        out.append((start, m.end(), tuple(words)))
    return out


def fact_spans(text):
    """[(시작, 끝, 사실, 법 이름의 어절들 또는 None)] 나온 차례대로."""
    out = [(s, e, f, None) for s, e, f in number_spans(text)]
    laws = law_spans(text)
    out += [(s, e, ("law", "".join(w), ""), w) for s, e, w in laws]
    return sorted(out, key=lambda x: x[:2])


def extract_facts(text):
    """숫자, 금액, 날짜, 퍼센트, 법안명을 비교할 꼴로 뽑는다. 법안명은 띄어쓰기를 없앤 한 낱말이다."""
    return {f for _, _, f, _ in fact_spans(text)}


def law_stem(name):
    return len(re.sub(rf"(?:{LAW_SUFFIX})$", "", name))


def same_law(heard, brief):
    """띄어쓰기만 다른 같은 법 이름인가. 앞말이 서로 다르면(민간 투자법, 외국인 투자법) 다른 법이다."""
    tails = {"".join(brief[k:]): k for k in range(len(brief))}
    for i in range(len(heard)):
        name = "".join(heard[i:])
        if name in tails:
            mine, theirs = heard[:i], brief[:tails[name]]
            if mine and theirs:
                return False                                 # 둘 다 앞말이 더 있는데 다르다
            # 들린 쪽에만 앞말이 더 있으면, 짧은 이름(투자법)은 다른 법일 수 있어 같다고 하지 않는다.
            return not mine or law_stem(name) >= 3
    return False


def known_dates(facts):
    """브리프의 날짜에서 따라 나오는 짧은 꼴(12월 4일, 2026년 12월, 2026년 …)."""
    out = set()
    for kind, v, _ in facts:
        if kind != "date":
            continue
        p = v.split("-")
        y = p.pop(0) if len(p[0]) == 4 else None
        mo, d = p[0], p[1] if len(p) > 1 else None
        if y:
            out |= {("num", str(int(y)), "년"), ("date", f"{y}-{mo}", "")}
        if d:
            out |= {("date", f"{mo}-{d}", ""), ("num", str(int(d)), "일")}
        out.add(("num", str(int(mo)), "월"))
    return out


def is_protected(text):
    """자동으로 바꾸면 안 되는 글: 숫자, 금액, 날짜, 퍼센트, 법안명, 기관명."""
    if re.search(r"\d|%|퍼센트", text) or extract_facts(text):
        return True
    return bool(re.search(r"(?:위원회|진흥원|연구원|연구소|부처|정보통신부|기획재정부|공사|공단|청|법원|국회)$", text))


JOSA = ("으로서는", "으로는", "에서는", "이라는", "에게서", "으로", "에서", "에게", "이라", "라는", "까지", "부터", "처럼", "보다", "이나",
        "은", "는", "이", "가", "을", "를", "의", "에", "로", "와", "과", "도", "만", "나", "랑", "야")


def apply_glossary(words, glossary):
    """발음 오타만 고친다. 여러 낱말이 합쳐지면 첫 낱말 시작과 마지막 낱말 끝을 그대로 둔다."""
    squash = lambda s: re.sub(r"[\s.,!?…\"'“”‘’()]+", "", s)
    table = []
    for right, variants in glossary.items():
        for v in variants:
            if squash(v) and squash(v) != squash(right) and not is_protected(v) and not is_protected(right):
                table.append((squash(v), right))
    table.sort(key=lambda x: -len(x[0]))
    out, log, i = [], [], 0
    while i < len(words):
        hit = None
        for size in range(min(4, len(words) - i), 0, -1):
            group = words[i:i + size]
            if len({(w.get("host"), w.get("corner")) for w in group}) > 1:
                continue                                 # 진행자나 코너가 바뀌는 자리는 잇지 않는다
            if any(re.search(r"[.?!…][\"'”’)]*$", w["word"]) for w in group[:-1]):
                continue                                 # 문장이 끝난 뒤의 낱말은 잇지 않는다
            joined = squash("".join(w["word"] for w in group))
            for variant, right in table:
                if joined.startswith(variant):
                    tail = joined[len(variant):]
                    if size > 1 and tail and tail == squash(group[-1]["word"]):
                        continue                         # 「이 기능은」의 「이」처럼 홀로 선 낱말은 조사로 붙이지 않는다
                    if tail == "" or (tail in JOSA and not tail.isascii()):
                        hit = (size, right, tail, group)
                        break
            if hit:
                break
        if not hit:
            out.append(words[i])
            i += 1
            continue
        size, right, tail, group = hit
        before = " ".join(w["word"] for w in group)
        end_mark = re.search(r"[.,!?…]+$", before)
        new = {**group[0], "word": right + tail + (end_mark.group(0) if end_mark else ""), "end": group[-1]["end"]}
        if is_protected(before):
            out.extend(group)
        else:
            out.append(new)
            if before != new["word"]:
                log.append({"from": before, "to": new["word"], "startMs": round(new["start"] * 1000), "endMs": round(new["end"] * 1000)})
        i += size
    return out, log


def fact_mismatches(words, brief, window=14):
    """받아쓰기에 있는 수치와 법안명 가운데 브리프에 없는 것. 고치지 않고 알리기만 한다.

    낱말을 한 글로 이어 한 번만 훑는다. 떨어진 단위(삼십 퍼센트)도 이어 읽고, 같은 사실을 두 번 알리지 않는다.
    """
    if not brief or not brief.strip():
        return {"status": "not_checked", "reason": "no_brief", "hold_publish": True, "items": []}
    brief = re.sub(r"[ \t]+", " ", brief)
    spans = fact_spans(brief)
    facts, laws = {f for _, _, f, _ in spans}, [w for _, _, _, w in spans if w]
    units = {}
    for kind, v, u in facts | known_dates(facts):
        units.setdefault((kind, v), set()).add(u)
    text, owner = "", []
    for i, w in enumerate(words):
        prev = words[i - 1] if i else None
        # 진행자나 코너가 바뀌는 자리는 한 수나 한 이름으로 잇지 않는다.
        sep = "" if prev is None else (" " if (w.get("host"), w.get("corner")) == (prev.get("host"), prev.get("corner")) else " | ")
        text += sep + w["word"]
        owner += [max(0, i - 1)] * len(sep) + [i] * len(w["word"])
    items = []
    for s, e, (kind, v, u), law in fact_spans(text):
        if law:
            if any(same_law(law, x) for x in laws):
                continue
        else:
            have = units.get((kind, v))
            if have is not None and (u in have or not u):      # 단위를 말했으면 브리프에도 같은 단위로 있어야 한다
                continue
            if kind == "date" and len(v) == 10 and ("date", v[5:], "") in facts and ("num", str(int(v[:4])), "년") in facts:
                continue                                       # 브리프가 해와 월일을 따로 적은 것
        first, last = owner[s], owner[e - 1]
        ctx = " ".join(w["word"] for w in words[max(0, first - window // 2):first + window // 2])
        items.append({"kind": kind, "value": v + u, "startMs": round(words[first]["start"] * 1000), "endMs": round(words[last]["end"] * 1000), "context": ctx})
    return {"status": "fact_mismatch" if items else "ok", "hold_publish": bool(items), "items": items}


def group_sentences(words, gap=0.6):
    out, cur = [], []
    for w in words:
        if cur and (w.get("host") != cur[-1].get("host") or w["start"] - cur[-1]["end"] > gap or w.get("corner") != cur[-1].get("corner")
                    or re.search(r"[.!?…]$", cur[-1]["word"])):
            out.append(cur)
            cur = []
        cur.append(w)
    if cur:
        out.append(cur)
    return [{"start": s[0]["start"], "end": s[-1]["end"], "host": s[0].get("host"), "corner": s[0].get("corner"),
             "text": " ".join(w["word"] for w in s)} for s in out]


SIGNAL_RE = re.compile(r"\?|왜|정말|과연|그런데|하지만|반대로|그렇지만|아니|반박|문제는|그럼")


def shorts_candidates(sentences, top=5, lo=35.0, hi=55.0):
    """문장과 화자가 바뀌는 자리에서만 자른 35~55초 구간 가운데 점수 높은 것부터 겹치지 않게 고른다."""
    cands = []
    for i, first in enumerate(sentences):
        for j in range(i, len(sentences)):
            last = sentences[j]
            dur = last["end"] - first["start"]
            if last["corner"] != first["corner"] or dur > hi:
                break
            if dur < lo:
                continue
            part = sentences[i:j + 1]
            turns = sum(a["host"] != b["host"] for a, b in zip(part, part[1:]))
            nums = sum(len(extract_facts(s["text"])) for s in part)
            signals = sum(len(SIGNAL_RE.findall(s["text"])) for s in part)
            score = turns / dur * 60 + min(nums, 8) * 0.8 + min(signals, 8) * 0.7 + (1.5 if SIGNAL_RE.search(part[0]["text"]) else 0)
            cands.append({"startSec": round(first["start"], 3), "endSec": round(last["end"], 3), "durationSec": round(dur, 3),
                          "corner": first["corner"], "score": round(score, 3), "speakerTurns": turns, "keyFigures": nums,
                          "signals": signals, "preview": part[0]["text"][:80]})
    picked = []
    for cand in sorted(cands, key=lambda x: (-x["score"], x["startSec"])):
        if all(cand["endSec"] <= p["startSec"] or cand["startSec"] >= p["endSec"] for p in picked):
            picked.append(cand)
        if len(picked) == top:
            break
    return picked


def srt_time(sec):
    ms = max(0, round(sec * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def make_srt(words, max_sec=6.0, max_chars=42):
    blocks, cur = [], []
    for w in words:
        if cur and (w.get("host") != cur[0].get("host") or w["start"] - cur[-1]["end"] > 0.7 or w["end"] - cur[0]["start"] > max_sec
                    or len(" ".join(x["word"] for x in cur + [w])) > max_chars or re.search(r"[.!?…]$", cur[-1]["word"])):
            blocks.append(cur)
            cur = []
        cur.append(w)
    if cur:
        blocks.append(cur)
    out = []
    for i, b in enumerate(blocks, 1):
        end = max(b[-1]["end"], b[0]["start"] + 0.2)
        if i < len(blocks):
            end = max(b[0]["start"] + 0.001, min(end, blocks[i][0]["start"]))
        out.append(f"{i}\n{srt_time(b[0]['start'])} --> {srt_time(end)}\n{' '.join(x['word'] for x in b)}\n")
    return "\n".join(out)


def frame_levels(samples, sr, fps=30):
    """프레임마다 RMS. 크기는 나중에 전체 기준으로 맞춘다."""
    import numpy as np
    n = max(1, round(len(samples) / sr * fps))
    edges = np.round(np.arange(n + 1) * sr / fps).astype(int).clip(0, len(samples))
    power = np.concatenate([[0.0], np.cumsum(np.asarray(samples, np.float64) ** 2)])
    width = np.maximum(edges[1:] - edges[:-1], 1)
    return np.sqrt(np.maximum(power[edges[1:]] - power[edges[:-1]], 0) / width)


def build_waveform(corners, total_samples, fps=30):
    """corners: [(시작 샘플, 프레임별 크기, [(시작초, 끝초, 패널)])]. 세 패널의 값은 0~1."""
    import numpy as np
    total = max(1, round(total_samples / 48000.0 * fps))
    tracks = {k: np.zeros(total) for k in ("host_left", "host_right", "host_shared")}
    loud = np.concatenate([lv for _, lv, _ in corners]) if corners else np.zeros(1)
    ref = float(np.percentile(loud[loud > 1e-5], 95)) if (loud > 1e-5).any() else 1.0
    for start, levels, turns in corners:
        base = round(start / 48000 * fps)
        for i, v in enumerate(levels):
            if base + i < total:
                host = next((h for s, e, h in turns if s <= (i + 0.5) / fps < e), None)
                if host:
                    tracks[host][base + i] = min(1.0, v / ref)
    return {"fps": fps, "totalFrames": total, **{k: [round(float(x), 4) for x in v] for k, v in tracks.items()}}
'''

RADIO_RUN = r'''
DATA = {}
try:
    CORNERS = OPT["chapters"]["corners"]
    LANGUAGE = OPT["language"]
except Exception as _e:
    pipeline_error("pipeline_prepare", _e)


def step_transcribe():
    from faster_whisper import WhisperModel
    cuda, model, last = GPU.get("cuda"), None, None
    for name, compute in ([("large-v3-turbo", "float16"), ("large-v3-turbo", "int8_float16")] if cuda else [("large-v3-turbo", "int8")]):
        try:
            model = WhisperModel(name, device="cuda" if cuda else "cpu", compute_type=compute, download_root=str(CACHE / "huggingface" / "whisper"))
            for corner in CORNERS:
                segs, _ = model.transcribe(str(safe_job_path(corner["wav"])), language=LANGUAGE.split("-")[0], word_timestamps=True,
                                           vad_filter=True, condition_on_previous_text=False)
                words = [{"word": w.word.strip(), "start": float(w.start), "end": max(float(w.start), float(w.end)), "prob": round(float(w.probability), 3)}
                         for s in segs for w in (s.words or []) if w.word.strip()]
                DATA[corner["id"]] = {"words": words}
            break
        except RuntimeError as e:
            if "out of memory" not in str(e).lower():
                raise
            last, model = e, None
            DATA.clear()
            release_memory()
    if last is not None and not DATA:
        raise last
    if not any(d["words"] for d in DATA.values()):
        DATA.clear()
        raise RuntimeError("받아쓴 낱말이 없다")


def pyannote_turns(path):
    import torch
    from pyannote.audio import Pipeline
    if not HF_TOKEN:
        raise RuntimeError("HF_TOKEN 없음")
    pipe = Pipeline.from_pretrained("pyannote/speaker-diarization-3.1", **hf_auth(Pipeline.from_pretrained))
    if GPU.get("cuda"):
        pipe.to(torch.device("cuda"))
    out = pipe(str(path), num_speakers=2)
    ann = getattr(out, "speaker_diarization", out)
    return [(float(t.start), float(t.end), str(who)) for t, _, who in ann.itertracks(yield_label=True)]


def cluster_turns(y, sr, words):
    """대체 방법: 말 토막마다 소리 빛깔(MFCC)과 높이를 재서 두 무리로 나눈다."""
    import librosa
    import numpy as np
    from sklearn.cluster import KMeans
    spans = []
    for w in words:
        if spans and w["start"] - spans[-1][1] < 0.35 and w["end"] - spans[-1][0] < 6.0:
            spans[-1][1] = w["end"]
        else:
            spans.append([w["start"], w["end"]])
    feats, keep = [], []
    for s, e in spans:
        seg = y[int(s * sr):int(e * sr)]
        if len(seg) < sr * 0.4:
            continue
        f0 = librosa.yin(seg, fmin=65, fmax=400, sr=sr)
        feats.append(np.r_[librosa.feature.mfcc(y=seg, sr=sr, n_mfcc=13).mean(axis=1)[1:], 12 * np.log2(np.median(f0))])
        keep.append((s, e))
    if len(feats) < 4:
        return [(s, e, "S0") for s, e in spans]
    X = np.array(feats)
    X = (X - X.mean(0)) / (X.std(0) + 1e-6)
    X[:, -1] *= 3
    labels = KMeans(2, n_init=10, random_state=0).fit_predict(X)
    known = [(s, e, f"S{k}") for (s, e), k in zip(keep, labels)]
    return [(s, e, speaker_at(known, (s + e) / 2)) for s, e in spans]


def speaker_f0(y, sr, turns):
    """화자마다 목소리가 또렷한 자리만 골라 기본 주파수의 가운데 값을 낸다."""
    import librosa
    import numpy as np
    out = {}
    for who in sorted({t[2] for t in turns}):
        vals, used = [], 0.0
        for s, e, w in sorted((t for t in turns if t[2] == who), key=lambda t: t[0] - t[1]):
            seg = y[int(s * sr):int(e * sr)][: sr * 12]
            if len(seg) < sr * 0.3:
                continue
            f0 = librosa.yin(seg, fmin=65, fmax=400, sr=sr, frame_length=2048, hop_length=512)
            rms = librosa.feature.rms(y=seg, frame_length=2048, hop_length=512)[0]
            n = min(len(f0), len(rms))
            ok = (rms[:n] > np.percentile(rms, 50)) & (f0[:n] > 70) & (f0[:n] < 390)
            vals += f0[:n][ok].tolist()
            used += len(seg) / sr
            if used > 90:
                break
        out[who] = float(np.median(vals)) if len(vals) >= 10 else None
    return out


def step_diarize():
    import librosa
    if not DATA:
        raise SkipStep("no_transcript")
    for corner in CORNERS:
        d = DATA[corner["id"]]
        if not d["words"]:
            d.update(turns=[], f0={}, method="none")
            continue
        y, sr = librosa.load(str(safe_job_path(corner["wav"])), sr=16000, mono=True)
        try:
            turns, method = pyannote_turns(safe_job_path(corner["wav"])), "pyannote"
        except Exception as e:
            print("pyannote 대신 대체 방법을 쓴다:", type(e).__name__)
            turns, method = cluster_turns(y, sr, d["words"]), "mfcc_kmeans"
        f0 = speaker_f0(y, sr, turns)
        hosts = assign_hosts(f0)
        d.update(method=method, f0=f0, hosts=hosts, turns=[(s, e, hosts[w]) for s, e, w in turns])


def step_align():
    if not DATA:
        raise SkipStep("no_transcript")
    if not OPT["align"]:
        raise SkipStep("not_requested")
    todo = [c for c in CORNERS if c.get("script") and DATA[c["id"]]["words"]]
    if not todo:
        raise SkipStep("no_script")
    aligner = load_aligner()
    for corner in todo:
        d = DATA[corner["id"]]
        script = safe_job_path(corner["script"]).read_text(encoding="utf-8-sig")
        aligned, report = align_audio(aligner, decode_audio(safe_job_path(corner["wav"])), script, d["words"], LANGUAGE)
        d["alignReport"] = report
        if report["warning"]:                            # 대본과 녹음이 안 맞으면 어긋난 시각 대신 받아쓴 시각을 그대로 쓴다
            print("정렬을 믿기 어려워 받아쓴 시각을 쓴다:", corner["id"], report)
            continue
        d["raw_asr_words"] = d["words"]                  # 실제로 말한 것. 사실 대조는 늘 이쪽으로 한다
        d["words"], d["aligned"] = aligned, True


def step_outputs():
    import numpy as np
    import soundfile as sf
    if not DATA:
        raise SkipStep("no_transcript")
    glossary = json.loads(safe_job_path("inputs/glossary.json").read_text(encoding="utf-8"))
    brief = safe_job_path(OPT["brief"]).read_text(encoding="utf-8-sig") if OPT["brief"] else ""
    merged, raw, changes, wave, corner_info = [], [], [], [], []
    for corner in CORNERS:
        d, offset = DATA[corner["id"]], corner["audioStartSample"] / 48000
        # 화자 나누기가 실패하면 좌우를 어림하지 않고 가운데 통합 파형으로 둔다.
        turns = d.get("turns") or [(0.0, corner["audioSamples"] / 48000, "host_shared")]
        for target, source in ((merged, d["words"]), (raw, d.get("raw_asr_words", d["words"]))):
            for w in source:
                target.append({**w, "start": w["start"] + offset, "end": w["end"] + offset, "corner": corner["id"],
                               "host": speaker_at(turns, (w["start"] + w["end"]) / 2)})
        samples, sr = sf.read(str(safe_job_path(corner["wav"])), dtype="float32", always_2d=True)
        wave.append((corner["audioStartSample"], frame_levels(samples.mean(axis=1), sr), turns))
        corner_info.append({"id": corner["id"], "audioStartSec": offset, "diarization": d.get("method", "failed"),
                            "f0Hz": d.get("f0", {}), "aligned": bool(d.get("aligned")), "alignReport": d.get("alignReport")})
    merged, changes = apply_glossary(merged, glossary)
    for w in merged:
        w["startMs"], w["endMs"] = round(w["start"] * 1000), round(w["end"] * 1000)
    write_json(OUT / "transcript_merged.json", {"language": LANGUAGE, "corners": corner_info, "words": merged, "raw_asr_words": raw, "glossaryChanges": changes})
    write_json(OUT / "fact_mismatch.json", fact_mismatches(raw, brief))      # 대본이 아니라 실제로 받아쓴 말로 견준다
    write_text(OUT / f"subtitles-{LANGUAGE}.srt", make_srt(merged))
    write_json(OUT / "shorts_candidates.json", {"candidates": shorts_candidates(group_sentences(merged))})
    write_json(OUT / "waveform.json", build_waveform(wave, OPT["chapters"]["totalSamples"]))
    write_json(OUT / "chapters.json", OPT["chapters"])


def run_all():
    run_step("transcribe", step_transcribe)
    run_step("diarize", step_diarize)
    if OPT["align"]:
        run_step("align", step_align)
    run_step("outputs", step_outputs)


run_pipeline(run_all)
'''

# ── 2번 후반공방 ───────────────────────────────────────────────────────

POST_PURE = r'''
MASK_WARN_OVERLAP = 0.95
BLOB_MIN_RATIO, BLOB_MAX_RATIO, BLOB_MIN_PIXELS = 0.05, 0.95, 20000
BLOB_MIN_SEGMENTS = 3                # 나타났다 사라지기를 이만큼 되풀이해야 들락날락으로 본다
SAM_SIZE = 1024                      # SAM 2.1이 안에서 쓰는 크기. 미리 줄여서 넣으면 메모리가 크게 준다
SAM_FRAME_BYTES = SAM_SIZE * SAM_SIZE * 3 * 8      # 한 장에 원본 1 + 묶음 사본 1 + float32 4 + float16 2
RAM_SHARE = 0.6


def available_ram(default=12 * 2**30):
    """지금 쓸 수 있는 램. 못 재면 무료 런타임의 12GB로 본다."""
    try:
        for line in Path("/proc/meminfo").read_text(encoding="ascii").splitlines():
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) * 1024
    except (OSError, ValueError, NameError):
        pass
    return default


def mask_ram_bytes(frames, h, w):
    """마스크 단계가 한꺼번에 쥐는 배열의 합. 프레임마다 SAM 입력, 마스크, 정리용 마스크 사본이 남고, 라벨은 두 장치만 남는다."""
    return frames * (h * w * 2 + SAM_FRAME_BYTES) + h * w * 16


def uncovered_boxes(mask, boxes, min_cover=0.15):
    """이미 잡은 마스크가 거의 덮지 않은 상자. 나중에 들어온 손이 여기에 걸린다."""
    out = []
    for box in boxes:
        x0, y0, x1, y1 = (max(0, int(round(v))) for v in box)
        part = mask[y0:y1, x0:x1]
        if part.size and float(part.mean()) < min_cover:
            out.append(box)
    return out


def mask_metrics(masks):
    """프레임마다 넓이와 앞 프레임과의 겹침률(IoU)."""
    import numpy as np
    areas = [int(m.sum()) for m in masks]
    overlaps = []
    for a, b in zip(masks, masks[1:]):
        union = int(np.logical_or(a, b).sum())
        overlaps.append(1.0 if union == 0 else round(float(np.logical_and(a, b).sum()) / union, 4))
    low = min(overlaps) if overlaps else 1.0
    return {"frames": len(masks), "areas": areas, "overlaps": overlaps, "overlap_min": low, "overlap_threshold": MASK_WARN_OVERLAP,
            "warning": "overlap_below_threshold" if low < MASK_WARN_OVERLAP else None, "empty_frames": sum(a == 0 for a in areas)}


def drop_intermittent_blobs(masks, min_pixels=BLOB_MIN_PIXELS):
    """깜빡이듯 들락날락하는 큰 덩어리(잘못 잡은 다른 쪽 팔 등)만 뺀다.

    한 번 들어와 이어지는 손은 크기와 상관없이 남긴다. 같은 자리에서 나타났다 사라지기를 세 번 넘게 되풀이하며
    잠깐씩만 보이거나, 넓이가 프레임마다 널뛰며 앞 장과 거의 안 겹칠 때만 뺀다.
    """
    import cv2
    import numpy as np
    total = len(masks)
    if total == 0:
        return [], []

    def label(m):
        return cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)[:3]

    # 라벨 그림은 앞 장과 지금 장 둘만 쥔다.
    owner, tracks, prev, prev_lab = [], [], {}, None
    for t, m in enumerate(masks):
        n, lab, stats = label(m)
        mine, taken, inter = {}, set(), {}
        if prev:
            both, base = (lab > 0) & (prev_lab > 0), max(prev) + 1
            code, count = np.unique(lab[both].astype(np.int64) * base + prev_lab[both], return_counts=True)
            inter = {(int(v) // base, int(v) % base): int(k) for v, k in zip(code, count)}
        for (k, pk), _ in sorted(inter.items(), key=lambda x: -x[1]):
            if k not in mine and prev[pk] not in taken:
                mine[k] = prev[pk]
                taken.add(prev[pk])
        label_of, now = {tid: pk for pk, tid in prev.items()}, {}
        for k in range(1, n):
            x, y, w, h, area = (int(v) for v in stats[k])
            tid = mine.get(k)
            if tid is None:
                tid = len(tracks)
                tracks.append({"frames": [], "area": 0, "jumps": 0, "max": 0, "sum": 0, "first": (x, y, w, h)})
            tr = tracks[tid]
            if tr["area"]:
                got = inter.get((k, label_of[tid]), 0)
                tr["jumps"] += got / (area + tr["area"] - got) < 0.2 and min(area, tr["area"]) / max(area, tr["area"]) < 0.25
            tr["frames"].append(t)
            tr.update(area=area, max=max(tr["max"], area), sum=tr["sum"] + area, last=(x, y, w, h))
            now[k] = tid
        owner.append(now)
        prev, prev_lab = now, lab

    def near(a, b):                          # 상자를 반씩 키워 닿으면 같은 자리로 본다
        (ax, ay, aw, ah), (bx, by, bw, bh) = a, b
        return abs((ax + aw / 2) - (bx + bw / 2)) <= 0.75 * (aw + bw) and abs((ay + ah / 2) - (by + bh / 2)) <= 0.75 * (ah + bh)

    # 사라졌다 같은 자리에 다시 나온 줄을 한 식구로 묶는다.
    main = max(range(len(tracks)), key=lambda i: tracks[i]["sum"]) if tracks else None
    families = []
    for i in sorted((i for i in range(len(tracks)) if i != main), key=lambda i: tracks[i]["frames"][0]):
        tr = tracks[i]
        fam = next((f for f in reversed(families) if tracks[f[-1]]["frames"][-1] < tr["frames"][0] and near(tracks[f[-1]]["last"], tr["first"])), None)
        if fam is None:
            families.append([i])
        else:
            fam.append(i)
    bad, removed = set(), []
    for fam in families:
        frames = [t for i in fam for t in tracks[i]["frames"]]
        biggest, share = max(tracks[i]["max"] for i in fam), len(frames) / total
        if biggest <= min_pixels or not BLOB_MIN_RATIO <= share <= BLOB_MAX_RATIO:
            continue
        segments = 1 + sum(q - p > 1 for p, q in zip(frames, frames[1:]))
        flicker = segments >= BLOB_MIN_SEGMENTS and len(frames) / segments <= max(3, total * 0.15)
        jumpy = sum(tracks[i]["jumps"] for i in fam) >= max(2, (len(frames) - 1) * 0.5)
        if flicker or jumpy:
            bad |= set(fam)
            removed.append({"max_pixels": biggest, "presence": round(share, 4), "segments": segments})
    out = []
    for m, own in zip(masks, owner):
        drop = [k for k, tid in own.items() if tid in bad]
        out.append(m & ~np.isin(label(m)[1], drop) if drop else m)
    return out, removed


def smooth_alpha(alphas, i):
    """이웃 프레임과 1:2:1로 섞어 깜빡임을 없앤다."""
    a, b, c = alphas[max(0, i - 1)], alphas[i], alphas[min(len(alphas) - 1, i + 1)]
    return (a + 2 * b + c) / 4


def feather(mask, px):
    import cv2
    import numpy as np
    m = mask.astype(np.float32)
    return m if px <= 0 else cv2.GaussianBlur(m, (0, 0), px / 2)


def grade_frame(bgr, alpha, stops):
    """마스크 안만 선형 빛에서 밝기를 바꾼다. 마스크가 0인 자리는 원래 화소 그대로다."""
    import numpy as np
    x = bgr.astype(np.float32) / 255
    lin = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    lin = np.clip(lin * (1 + alpha[..., None] * (2.0 ** stops - 1)), 0, 1)
    out = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-8) ** (1 / 2.4) - 0.055)
    out = np.clip(np.rint(out * 255), 0, 255).astype(np.uint8)
    out[alpha <= 0] = bgr[alpha <= 0]
    return out


def rife_plan(fps, mode):
    """240fps로 채울 배수와 출력 설정. 24, 30, 60fps가 아니면 None."""
    for base, mult in ((24, 10), (30, 8), (60, 4)):
        if abs(fps - base) < 0.1:
            break
    else:
        return None
    rate = fps * mult                                    # 23.976이면 239.76
    if mode == "24fps_shutter_blur":
        return {"mult": mult, "in_rate": rate, "out_rate": rate / 10, "filter": r"tmix=frames=5,select=eq(mod(n\,10)\,2)", "suffix": "shutter24"}
    step = 8 if mode == "30fps" else 4
    return {"mult": mult, "in_rate": rate, "out_rate": rate / step, "filter": rf"select=not(mod(n\,{step}))", "suffix": mode}
'''

POST_RUN = r'''
try:
    import cv2
    import numpy as np

    CUTS = {c["cut"]: c for c in OPT["cuts"]}
except Exception as _e:
    pipeline_error("pipeline_prepare", _e)
SAM_ID, DINO_ID = "facebook/sam2.1-hiera-large", "IDEA-Research/grounding-dino-tiny"
TARGET_TEXT = {"face": "a human face.", "skin_hand": "a human face. a human hand. a human arm.", "person": "a person."}
MASK_INFO, LATEST = {}, {}


def probe(path):
    v = json.loads(sh("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                      "-of", "json", path))["streams"][0]
    a, b = v["r_frame_rate"].split("/")
    return int(v["width"]), int(v["height"]), float(a) / float(b), v["r_frame_rate"]


def prepare_cut(cut):
    """영상이든 프레임 폴더든 ASCII 이름의 영상 한 개와 PNG 프레임으로 맞춘다."""
    spec = CUTS[cut]
    folder = WORK / cut / "frames"
    if not folder.exists():
        folder.mkdir(parents=True)
        if spec["kind"] == "frames":
            base = safe_job_path(spec["path"])           # manifest에 적혀 해시를 맞춘 파일만 읽는다
            files = sorted(f for f in (safe_job_path(rec["staged"]) for rec in MANIFEST["inputs"]) if f.parent == base)
            size = None
            for i, f in enumerate(files, 1):
                img = cv2.imread(str(f))
                if img is None:
                    raise RuntimeError(f"프레임을 못 읽었다: {f.name}")
                if size and img.shape[:2] != size:
                    raise RuntimeError("프레임 크기가 서로 다르다")
                size = img.shape[:2]
                cv2.imwrite(str(folder / f"{i:06d}.png"), img)
            spec.update(fps=float(spec["fps"]), rate=str(spec["fps"]), audio=None)
        else:
            src = safe_job_path(spec["path"])
            _, _, fps, rate = probe(src)
            sh("ffmpeg", "-v", "error", "-y", "-i", src, "-fps_mode", "cfr", "-r", rate, folder / "%06d.png")
            spec.update(fps=fps, rate=rate, audio=str(src))
    frames = sorted(folder.glob("*.png"))
    if not frames:
        raise RuntimeError("프레임이 없다")
    return spec, frames


class VideoWriter:
    """임시 파일에 다 쓴 뒤에만 이름을 바꾼다. 원본 소리가 있으면 그대로 붙인다."""

    def __init__(self, path, w, h, rate, audio=None, vf=None, out_rate=None):
        self.path, self.tmp = Path(path), Path(path).with_name("_tmp_" + Path(path).name)
        cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(rate), "-i", "-"]
        if audio:
            cmd += ["-i", audio, "-map", "0:v", "-map", "1:a?", "-c:a", "aac", "-b:a", "256k"]
        filters = [vf, f"setpts=N/({out_rate}*TB)"] if vf else []
        filters.append("pad=ceil(iw/2)*2:ceil(ih/2)*2")
        cmd += ["-vf", ",".join(filters)] + (["-r", str(out_rate)] if out_rate else [])
        self.log = open(str(self.tmp) + ".log", "wb+")
        self.p = subprocess.Popen(cmd + ["-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(self.tmp)],
                                  stdin=subprocess.PIPE, stderr=self.log)

    def error_text(self):
        self.log.seek(0)
        return self.log.read().decode("utf-8", "replace").strip()[-300:]

    def write(self, frame):
        try:
            self.p.stdin.write(np.ascontiguousarray(frame).tobytes())
        except OSError as e:                             # ffmpeg가 먼저 죽었다(BrokenPipeError). 왜 죽었는지를 알린다
            try:
                code = self.p.wait(timeout=30)
            except subprocess.TimeoutExpired:
                self.p.kill()
                code = self.p.wait()
            raise RuntimeError(f"영상 쓰기 실패({type(e).__name__}, ffmpeg 끝 코드 {code}): {self.error_text() or '적힌 까닭 없음'}") from e

    def __enter__(self):
        return self

    def __exit__(self, kind, *_):
        try:
            self.p.stdin.close()
        except OSError:
            pass
        code = self.p.wait()
        err = self.error_text()
        self.log.close()
        os.unlink(self.log.name)
        if kind or code:
            self.tmp.unlink(missing_ok=True)
            if not kind:
                raise RuntimeError(f"영상 쓰기 실패: {err}")
        else:
            os.replace(self.tmp, self.path)


def each_cut(fn):
    """컷 하나가 실패해도 나머지 컷을 이어 하고, 끝에 실패를 알린다."""
    bad, done = {}, 0
    for cut in CUTS:
        try:
            fn(cut)
            done += 1
        except SkipStep:
            raise
        except Exception as e:
            bad[cut] = f"{type(e).__name__}: {e}"[:200]
            release_memory()
    if bad:
        raise RuntimeError(f"컷 {done}개 됨, 실패 {bad}")


_MODELS = {}


def detect_boxes(bgr, text):
    """한 장에서 대상 상자를 찾는다. 손과 팔은 둘까지, 나머지는 하나씩."""
    import torch
    from PIL import Image
    from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor
    if "dino" not in _MODELS:
        auth = {"token": HF_TOKEN} if HF_TOKEN else {}
        _MODELS["dino"] = (AutoProcessor.from_pretrained(DINO_ID, **auth), AutoModelForZeroShotObjectDetection.from_pretrained(DINO_ID, **auth).to("cuda"))
    proc, model = _MODELS["dino"]
    pil = Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
    inputs = proc(images=pil, text=text, return_tensors="pt").to("cuda")
    with torch.inference_mode():
        out = model(**inputs)
    r = proc.post_process_grounded_object_detection(out, inputs.input_ids, threshold=0.35, text_threshold=0.25, target_sizes=[pil.size[::-1]])[0]
    best = {}
    for box, score, label in zip(r["boxes"].tolist(), r["scores"].tolist(), r.get("text_labels", r["labels"])):
        best.setdefault(str(label), []).append((score, box))
    boxes = []
    for label, items in best.items():
        items.sort(key=lambda x: -x[0])
        boxes += [b for _, b in items[: 2 if ("hand" in label or "arm" in label) else 1]]
    return boxes


MAX_SEEDS = 4


def find_seeds(files, text, every):
    """[(장 번호, 상자들)]. 손은 뒤늦게 들어올 수 있어 끝까지 보고, 나머지는 처음 찾은 장에서 멈춘다."""
    found = []
    for i in range(0, len(files), 6):
        boxes = detect_boxes(cv2.imread(str(files[i])), text)
        if boxes:
            found.append((i, boxes))
            if not every:
                break
    if not found:
        raise RuntimeError("대상을 찾지 못했다. --프롬프트로 대상을 영어로 적어 본다")
    return found


def track_seeds(found, masks, track):
    """첫 대상을 따라간 뒤, 마스크가 덮지 않은 새 대상이 나온 장에서 다시 잡는다."""
    seeds = []
    for i, boxes in found:
        fresh = uncovered_boxes(masks[i], boxes) if seeds else boxes
        if not fresh:
            continue
        if len(seeds) >= MAX_SEEDS:
            print("새로 나온 대상이 너무 많아 더는 잡지 않는다:", i)
            seeds.append({"frame": i, "boxes": len(fresh), "skipped": True})
            break
        track(i, fresh)
        seeds.append({"frame": i, "boxes": len(fresh)})
    return seeds


def make_masks(cut):
    import torch
    from transformers import Sam2VideoModel, Sam2VideoProcessor
    spec, files = prepare_cut(cut)
    h, w = cv2.imread(str(files[0])).shape[:2]
    if mask_ram_bytes(len(files), h, w) > available_ram() * RAM_SHARE:
        raise RuntimeError("컷이 너무 길어 메모리가 모자란다. 더 짧게 나눠 준비한다")
    text = (OPT["prompt"].strip().rstrip(".") + ".") if OPT["prompt"] else TARGET_TEXT[OPT["target"]]
    found = find_seeds(files, text, OPT["target"] == "skin_hand")
    if "sam" not in _MODELS:
        # T4도 추적할 수 있게 bfloat16 흉내 대신 float16을 쓴다.
        native = torch.cuda.get_device_capability(0)[0] >= 8
        dt, auth = torch.bfloat16 if native else torch.float16, {"token": HF_TOKEN} if HF_TOKEN else {}
        _MODELS["sam"] = (Sam2VideoProcessor.from_pretrained(SAM_ID, **auth), Sam2VideoModel.from_pretrained(SAM_ID, **auth).to("cuda", dtype=dt), dt)
    proc, model, dt = _MODELS["sam"]
    masks = [np.zeros((h, w), bool) for _ in files]
    # 한 장씩 읽어 SAM 크기로 줄인 것만 쥔다. 마스크는 아래에서 원래 크기로 되돌린다.
    rgb = [cv2.cvtColor(cv2.resize(cv2.imread(str(f)), (SAM_SIZE, SAM_SIZE), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB) for f in files]

    def track(start, boxes):
        scaled = [[x0 * SAM_SIZE / w, y0 * SAM_SIZE / h, x1 * SAM_SIZE / w, y1 * SAM_SIZE / h] for x0, y0, x1, y1 in boxes]
        for reverse in ([False, True] if start else [False]):
            sess = proc.init_video_session(video=rgb, inference_device="cuda", processing_device="cpu", video_storage_device="cpu", dtype=dt)
            # 4.56은 상자를 한 번에 여럿 받지 못한다. 다음 대상을 넣으면 앞 대상의 새 입력 표시가 지워져, 넣을 때마다 모델을 돌린다.
            for k, box in enumerate(scaled, 1):
                proc.add_inputs_to_inference_session(inference_session=sess, frame_idx=start, obj_ids=k, input_boxes=[[box]])
                model(inference_session=sess, frame_idx=start)
            for out in model.propagate_in_video_iterator(sess, start_frame_idx=start, reverse=reverse):
                m = proc.post_process_masks([out.pred_masks], original_sizes=[[h, w]], binarize=False)[0]
                masks[out.frame_idx] |= (m > 0).any(dim=0)[0].cpu().numpy()
            del sess
            release_memory()
    with torch.inference_mode():
        seeds = track_seeds(found, masks, track)
    del rgb
    removed = []
    if OPT["target"] == "skin_hand":
        masks, removed = drop_intermittent_blobs(masks)
    info = {**mask_metrics(masks), "start_frame": seeds[0]["frame"], "boxes": seeds[0]["boxes"], "seeds": seeds, "removed_blobs": removed}
    if not any(info["areas"]):
        raise RuntimeError("마스크가 모두 비었다")
    folder = WORK / cut / "masks"
    folder.mkdir(exist_ok=True)
    with VideoWriter(OUT / f"{cut}_mask.mp4", w, h, spec["rate"]) as vw:
        for i, m in enumerate(masks):
            img = m.astype(np.uint8) * 255
            if not cv2.imwrite(str(folder / f"{i:06d}.png"), img):
                raise RuntimeError("마스크를 쓰지 못했다")
            vw.write(cv2.cvtColor(img, cv2.COLOR_GRAY2BGR))
    MASK_INFO[cut] = info


def step_mask():
    if not GPU.get("cuda"):
        raise SkipStep("skipped_requires_gpu")
    try:
        each_cut(make_masks)
    finally:
        _MODELS.clear()
        if MASK_INFO:
            write_json(OUT / "mask_metrics.json", {"cuts": MASK_INFO})


def grade_cut(cut):
    spec, files = prepare_cut(cut)
    alphas = {}

    def alpha(i):
        i = min(max(i, 0), len(files) - 1)
        if i not in alphas:
            alphas[i] = feather(cv2.imread(str(WORK / cut / "masks" / f"{i:06d}.png"), 0) > 127, OPT["feather_px"])
            for old in [k for k in alphas if k < i - 2]:
                del alphas[old]
        return alphas[i]
    h, w = cv2.imread(str(files[0])).shape[:2]
    with VideoWriter(OUT / f"{cut}_graded.mp4", w, h, spec["rate"], spec["audio"]) as vw:
        for i, f in enumerate(files):
            a = smooth_alpha([alpha(i - 1), alpha(i), alpha(i + 1)], 1)
            vw.write(grade_frame(cv2.imread(str(f)), a, OPT["exposure_stops"]))
    LATEST[cut] = OUT / f"{cut}_graded.mp4"


def step_color_grade():
    if not MASK_INFO:
        raise SkipStep("no_mask")

    def one(cut):
        if cut not in MASK_INFO:
            raise RuntimeError("이 컷은 마스크가 없다")
        grade_cut(cut)
    each_cut(one)


# 검증한 커밋과 해시로 못 박는다. 바꿀 때는 이 값을 함께 바꾼다(커밋을 비우면 최신을 받고 경고한다).
RIFE_REPO, RIFE_COMMIT = "https://github.com/Fannovel16/ComfyUI-Frame-Interpolation.git", "26545cc2dd95bc3d27f056016300673bdeee78f5"
RIFE_WEIGHT, RIFE_REVISION = ("Isi99999/Frame_Interpolation_Models", "rife49.pth"), "bfbc870b7155e71d1ec2255f8dd800d065650e3d"
RIFE_SHA256 = "e55fd00f3cc184e3c65961f4bb827a9da022e78eed36b055242c0ac30000d533"


def load_rife():
    import types
    import torch
    from huggingface_hub import hf_hub_download
    src = clone_pinned(RIFE_REPO, RIFE_COMMIT, WORK.parent / "rife_src")
    stub = types.ModuleType("comfy.model_management")
    stub.get_torch_device = lambda: torch.device("cuda")
    sys.modules["comfy"], sys.modules["comfy.model_management"] = types.ModuleType("comfy"), stub
    sys.path.insert(0, str(src / "vfi_models" / "rife"))
    from rife_arch import IFNet
    model = IFNet(arch_ver="4.7")
    weight = hf_hub_download(*RIFE_WEIGHT, revision=RIFE_REVISION, token=HF_TOKEN)
    if sha256_file(weight) != RIFE_SHA256:
        raise RuntimeError("받은 보간 모델의 해시가 다르다")
    model.load_state_dict(torch.load(weight, map_location="cpu", weights_only=True))
    return model.eval().cuda()


def between(model, a, b, mult):
    """두 장 사이를 채운다. 메모리가 모자라면 한 번에 만드는 장수를 줄인다."""
    import torch
    h, w = a.shape[2:]
    ts = [k / mult for k in range(1, mult)]
    for size in (9, 3, 1):
        try:
            out = []
            for k in range(0, len(ts), size):
                t = torch.tensor(ts[k:k + size], device="cuda").view(-1, 1, 1, 1)
                n = t.shape[0]
                m = model(a.expand(n, -1, -1, -1), b.expand(n, -1, -1, -1), t, [8, 4, 2, 1], training=False, fastmode=True, ensemble=False)
                out.append(m[:, :, :h, :w].clamp(0, 1).mul(255).round().byte().permute(0, 2, 3, 1).cpu().numpy())
            return np.concatenate(out)
        except torch.OutOfMemoryError:
            torch.cuda.empty_cache()
            if size == 1:
                raise


def step_rife():
    if not GPU.get("cuda"):
        raise SkipStep("skipped_requires_gpu")
    import torch
    model = load_rife()

    def one(cut):
        spec, files = prepare_cut(cut)
        plan = rife_plan(spec["fps"], OPT["interpolation"])
        if plan is None:
            raise RuntimeError(f"24, 30, 60fps만 보간한다(이 컷 {spec['fps']:.2f})")
        src = LATEST.get(cut)
        if src:
            files = []
            folder = WORK / cut / "graded_frames"
            folder.mkdir(exist_ok=True)
            sh("ffmpeg", "-v", "error", "-y", "-i", src, "-fps_mode", "passthrough", folder / "%06d.png")
            files = sorted(folder.glob("*.png"))
        tensor = lambda img: torch.from_numpy(img.copy()).permute(2, 0, 1).float().div(255).unsqueeze(0).cuda()
        prev = cv2.imread(str(files[0]))
        h, w = prev.shape[:2]
        dst = OUT / f"{cut}_{plan['suffix']}.mp4"
        with torch.inference_mode(), VideoWriter(dst, w, h, plan["in_rate"], spec["audio"], plan["filter"], plan["out_rate"]) as vw:
            for f in files[1:]:
                cur = cv2.imread(str(f))
                vw.write(prev)
                for mid in between(model, tensor(prev), tensor(cur), plan["mult"]):
                    vw.write(mid)
                prev = cur
            for _ in range(plan["mult"]):       # 마지막 장도 제 길이만큼 남겨 소리와 끝을 맞춘다
                vw.write(prev)
        LATEST[cut] = dst
    each_cut(one)


SEEDVR_REPO, SEEDVR_COMMIT = "https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler.git", "f7362118d67db1045f4374428a0f5c814c7d0b7a"


def step_upscale():
    if GPU["vram_gb"] < 36:
        raise SkipStep("skipped_requires_paid_gpu")
    src_dir = clone_pinned(SEEDVR_REPO, SEEDVR_COMMIT, WORK.parent / "seedvr2")
    sh(sys.executable, "-m", "pip", "install", "-q", "-r", src_dir / "requirements.txt")

    def one(cut):
        spec, files = prepare_cut(cut)
        src = LATEST.get(cut) or (safe_job_path(spec["path"]) if spec["kind"] == "video" else None)
        if src is None:
            h, w = cv2.imread(str(files[0])).shape[:2]
            src = WORK / f"{cut}_plain.mp4"
            with VideoWriter(src, w, h, spec["rate"]) as vw:
                for f in files:
                    vw.write(cv2.imread(str(f)))
        tmp = WORK / f"{cut}_up_silent.mp4"
        w, h, *_ = probe(src)
        sh(sys.executable, "inference_cli.py", src, "--output", tmp, "--output_format", "mp4", "--video_backend", "ffmpeg",
           "--resolution", min(2160, min(w, h) * 2), "--batch_size", "33", "--temporal_overlap", "4", "--model_dir", CACHE / "seedvr2", cwd=str(src_dir))
        final = OUT / f"{cut}_upscaled.mp4"
        part = WORK / f"{cut}_up_final.mp4"
        sh("ffmpeg", "-v", "error", "-y", "-i", tmp, "-i", src, "-map", "0:v", "-map", "1:a?", "-c", "copy", part)
        shutil.move(str(part), str(final))
        LATEST[cut] = final
    each_cut(one)


def video_duration(path):
    """영상 스트림의 길이. 소리가 더 길어도 마지막 장을 넘겨 찾지 않게 한다."""
    ask = lambda *a: sh("ffprobe", "-v", "error", *a, "-of", "csv=p=0", path).decode("utf-8", "replace").strip().split("\n")[0].strip().rstrip(",")
    try:
        return float(ask("-select_streams", "v:0", "-show_entries", "stream=duration"))
    except ValueError:                       # mkv처럼 스트림 길이를 적지 않는 파일
        return max(0.0, float(ask("-show_entries", "format=duration")) - 0.2)


def step_before_after():
    rows = []
    for cut in CUTS:
        if cut not in LATEST:
            continue
        _, files = prepare_cut(cut)
        dur = video_duration(LATEST[cut])
        for k in (0.15, 0.5, 0.85):
            a = cv2.imread(str(files[min(len(files) - 1, int(len(files) * k))]))
            raw = sh("ffmpeg", "-v", "error", "-ss", f"{dur * k:.3f}", "-i", LATEST[cut], "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-")
            b = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
            fit = lambda im: cv2.resize(im, (640, round(im.shape[0] * 640 / im.shape[1])))
            a, b = fit(a), fit(b)
            hh = min(a.shape[0], b.shape[0])
            rows.append(np.hstack([a[:hh], b[:hh]]))
    if not rows:
        raise SkipStep("nothing_to_compare")
    wide = max(r.shape[1] for r in rows)
    sheet = np.vstack([cv2.copyMakeBorder(r, 0, 6, 0, wide - r.shape[1], cv2.BORDER_CONSTANT) for r in rows])
    if not cv2.imwrite(str(OUT / "before_after.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 92]):
        raise RuntimeError("비교 시트를 쓰지 못했다")


def run_all():
    deferred = {d["step"] for d in PLAN["deferred_steps"]}
    for name, fn in (("mask", step_mask), ("color_grade", step_color_grade), ("rife_blur", step_rife), ("upscale_seedvr2", step_upscale)):
        if name in deferred:
            STEPS.append({"name": name, "status": "skipped", "reason": "skipped_requires_paid_gpu", "elapsed_sec": 0.0})
        elif name in PLAN["active_steps"]:
            run_step(name, fn)
    run_step("before_after", step_before_after)


run_pipeline(run_all)
'''

# ── 3번 자동검수 ───────────────────────────────────────────────────────

QA_PURE = r'''
SPEECH_CUT_JOIN, SPEECH_CUT_SEC = 0.05, 0.45      # tools/최종본검사.py와 같은 값
VAD_IN, VAD_OUT, VAD_HOP, VAD_MIN = 0.5, 0.35, 0.032, 0.1
LIP_STUCK_SEC = 0.85                             # tools/입모양검사.py와 같은 값
FACE_MEAN_FAIL, FACE_MIN_CHECK, FACE_DROP = 0.35, 0.35, 0.2   # 얼굴 값은 처음 잡은 어림이라 실제 편으로 맞춰 간다


FACE_MIN_COVERAGE = 0.5                          # 얼굴을 이 비율보다 적게 찾았으면 통과라고 하지 않는다


def merge_cuts(found, given):
    """자동으로 찾은 컷과 사람이 적은 컷을 합친다. 0.1초 안에서 겹치면 사람이 적은 시각을 남긴다."""
    return sorted(set(given) | {f for f in found if not any(abs(f - g) <= 0.1 + 1e-9 for g in given)})


def video_offset(stream_start, format_start):
    """영상 첫 장이 파일 시작보다 얼마나 늦은가(초). 소리에서 이만큼 앞을 잘라야 영상의 0초와 맞는다."""
    def num(v):
        try:
            v = float(v)
            return v if math.isfinite(v) else None
        except (TypeError, ValueError):
            return None
    a, b = num(stream_start), num(format_start)
    return max(0.0, a - b) if a is not None and b is not None else 0.0


def vad_probs(model, x):
    """faster-whisper 판마다 1차원이나 2차원을 달라고 해서 되는 쪽으로 부른다."""
    import numpy as np
    padded = np.pad(np.asarray(x, np.float32), (0, 512 - len(x) % 512))
    try:
        out = model(padded)
    except (AssertionError, ValueError, IndexError, TypeError):
        out = model(padded.reshape(1, -1))
    return np.asarray(out, np.float32).ravel()


def face_verdict(s):
    """얼굴 요약 → (판정, 항목, 값)."""
    coverage = s["detected"] / s["sampled"] if s["sampled"] else 0.0
    if s["mean"] is None:
        return "확인", "face_not_detected", {}
    if s["mean"] < FACE_MEAN_FAIL:
        return "걸림", "face_identity", {"mean": s["mean"], "threshold": FACE_MEAN_FAIL}
    if coverage < FACE_MIN_COVERAGE:
        return "확인", "low_face_coverage", {"coverage": round(coverage, 3), "threshold": FACE_MIN_COVERAGE, "mean": s["mean"]}
    if s["min"] < FACE_MIN_CHECK or s["drops"]:
        return "확인", "face_identity_drop", {"min": s["min"], "atSec": s["minSec"], "drops": s["drops"]}
    return "통과", "face_identity", {"mean": s["mean"]}


def lip_verdict(stuck, sync, voiced, opening, soft):
    """입 검사 → (판정, 항목, 값). 재지 못한 것은 통과라고 하지 않는다."""
    talk = [o is not None for o, v in zip(opening, voiced) if v]
    coverage = sum(talk) / len(talk) if talk else 0.0
    if stuck is None or not talk:
        return "확인", "lip_not_measured", {}
    if stuck["stuck"]:
        return "확인" if soft else "걸림", "lip_stuck", stuck
    if sync is None:
        return "확인", "insufficient_lip_frames", {"faceFrames": sum(o is not None for o in opening)}
    if coverage < FACE_MIN_COVERAGE:
        return "확인", "low_face_coverage", {"coverage": round(coverage, 3), "threshold": FACE_MIN_COVERAGE}
    if sync["best"] - (sync["corr"] or 0) > 0.2 and abs(sync["lagSec"]) > 0.12:
        return "확인", "lip_sync_shift", sync
    return "통과", "lip", {}


def speech_runs(probs, hop=VAD_HOP, join=SPEECH_CUT_JOIN):
    """말 확률을 말 구간으로 바꾼다. join초보다 짧은 쉼만 잇는다."""
    runs, start = [], None
    for i, p in enumerate(probs):
        if start is None and p > VAD_IN:
            start = i * hop
        elif start is not None and p < VAD_OUT:
            runs.append([start, i * hop])
            start = None
    if start is not None:
        runs.append([start, len(probs) * hop])
    out = []
    for s, e in runs:
        if out and s - out[-1][1] < join:
            out[-1][1] = e
        else:
            out.append([s, e])
    return [(s, e) for s, e in out if e - s >= VAD_MIN]


def speech_cut_hits(cuts, runs):
    """컷이 바뀐 뒤에도 같은 말이 0.45초 넘게 이어지는 자리(확인 항목)."""
    hits = []
    for cut in cuts:
        for s, e in runs:
            if s < cut and e - cut > SPEECH_CUT_SEC + 1e-9:
                hits.append({"item": "speech_cut_boundary", "level": "SOFT", "cutSec": round(cut, 3), "speechStartSec": round(s, 3),
                             "speechEndSec": round(e, 3), "overSec": round(e - cut, 3), "thresholdSec": SPEECH_CUT_SEC})
                break
    return hits


def sample_times(duration, cuts, per_sec=2):
    """초당 두 장에 컷마다 시작, 가운데, 끝을 더한다."""
    edges = [0.0] + [c for c in cuts if 0 < c < duration] + [duration]
    times = {round(i / per_sec, 3) for i in range(int(duration * per_sec) + 1)}
    for a, b in zip(edges, edges[1:]):
        pad = min(0.05, (b - a) / 4)
        times |= {round(a + pad, 3), round((a + b) / 2, 3), round(b - pad, 3)}
    return sorted(t for t in times if 0 <= t < duration)


def face_summary(samples):
    """[(초, 유사도 또는 None)] → 평균, 최저, 급락 자리."""
    seen = [(t, s) for t, s in samples if s is not None]
    if not seen:
        return {"mean": None, "min": None, "minSec": None, "drops": [], "detected": 0, "sampled": len(samples)}
    vals = [s for _, s in seen]
    drops = [{"sec": t2, "from": round(s1, 3), "to": round(s2, 3)} for (t1, s1), (t2, s2) in zip(seen, seen[1:]) if s1 - s2 >= FACE_DROP]
    low = min(seen, key=lambda x: x[1])
    return {"mean": round(sum(vals) / len(vals), 4), "min": round(low[1], 4), "minSec": low[0], "drops": drops,
            "detected": len(seen), "sampled": len(samples)}


def rank_videos(rows):
    """얼굴 유사도, 선명도, 안정성을 합쳐 순위를 낸다. 못 잰 항목은 0점이고, 아무것도 못 잰 후보는 순위에서 뺀다."""
    blind = [r for r in rows if all(r.get(k) is None for k in ("face", "sharpness", "stability"))]
    rows = [r for r in rows if not any(r is b for b in blind)]
    use_face = any(r.get("face") is not None for r in rows)

    def norm(key):                                       # 못 잰 값은 0점
        seen = [r[key] for r in rows if r.get(key) is not None]
        lo, hi = min(seen, default=0.0), max(seen, default=0.0)
        return [0.0 if r.get(key) is None else (1.0 if hi == lo else (r[key] - lo) / (hi - lo)) for r in rows]
    sharp, stable = norm("sharpness"), norm("stability")
    out = []
    for r, s, t in zip(rows, sharp, stable):
        face = max(0.0, min(1.0, r.get("face") or 0.0))
        score = 0.6 * face + 0.25 * s + 0.15 * t if use_face else 0.625 * s + 0.375 * t
        out.append({**r, "score": round(score, 4)})
    out.sort(key=lambda r: (-r["score"], r["video"]))
    return ([{**r, "rank": i} for i, r in enumerate(out, 1)]
            + [{**r, "score": None, "rank": None, "unranked": True} for r in sorted(blind, key=lambda r: r["video"])])      # 아무것도 못 쟀으면 순위를 매기지 않는다


def longest_stuck(opening, voiced, fps, window=0.2, move=0.06):
    """목소리가 나오는데 입 벌림이 거의 안 변하는 가장 긴 구간. opening의 None은 얼굴을 못 본 장이다."""
    half = max(1, round(window * fps / 2))
    seen = sorted(v for v in opening if v is not None)
    if len(seen) < fps * 0.5:
        return None
    span = max(seen[int(len(seen) * 0.95)] - seen[int(len(seen) * 0.05)], 0.02)
    best, start = (0.0, 0.0), None
    for i in range(len(opening) + 1):
        stuck = False
        if i < len(opening) and i < len(voiced) and voiced[i] and opening[i] is not None:
            near = [v for v in opening[max(0, i - half):i + half + 1] if v is not None]
            stuck = max(near) - min(near) < move * span + 0.002
        if stuck and start is None:
            start = i
        elif not stuck and start is not None:
            if (i - start) / fps > best[1] - best[0]:
                best = (start / fps, i / fps)
            start = None
    return {"startSec": round(best[0], 3), "endSec": round(best[1], 3), "sec": round(best[1] - best[0], 3),
            "stuck": best[1] - best[0] >= LIP_STUCK_SEC}


def best_lag(mouth, sound, fps, max_sec=0.6):
    """입과 소리의 상관이 가장 높은 밀림. +면 입이 소리보다 이르다."""
    import numpy as np
    n = min(len(mouth), len(sound))
    m = np.array([np.nan if v is None else v for v in mouth[:n]], float)
    s = np.asarray(sound[:n], float)
    best, zero = None, None
    for lag in range(-round(max_sec * fps), round(max_sec * fps) + 1):
        a, b = (m[: n - lag], s[lag:]) if lag >= 0 else (m[-lag:], s[: n + lag])
        ok = ~np.isnan(a)
        if ok.sum() < fps or np.std(a[ok]) < 1e-6 or np.std(b[ok]) < 1e-6:
            continue
        r = float(np.corrcoef(a[ok], b[ok])[0, 1])
        if lag == 0:
            zero = r
        if best is None or r > best[0]:
            best = (r, lag / fps)
    if best is None:
        return None
    return {"corr": None if zero is None else round(zero, 3), "best": round(best[0], 3), "lagSec": round(best[1], 3)}


def sound_at_frames(env, frames, hop_sec, fps=30):
    """소리 크기열을 영상 장마다 하나씩으로 바꾼다. i번째 장은 정확히 i/fps초다. 소리가 먼저 끝나면 남은 장은 가장 작은 값이다."""
    import numpy as np
    env = np.asarray(env, float)
    if not len(env):
        return np.zeros(frames)
    return np.interp(np.arange(frames) / fps, np.arange(len(env)) * hop_sec, env, right=float(env.min()))


def words_document(source, digest, words):
    """tools/최종본검사.py --받아쓰기가 읽는 꼴."""
    return {"source": source, "source_sha256": digest, "timebase": "video",
            "words": [{"word": w["word"], "start": w["start"], "end": w["end"]} for w in words]}
'''

QA_RUN = r'''
try:
    import tempfile

    import cv2
    import numpy as np

    VIDEOS = OPT["videos"]
    REPORT = {v: {"video": ORIGINAL[v], "staged": v, "sha256": sha256_file(safe_job_path(v)), "걸림": [], "확인": [], "통과": [], "metrics": {}} for v in VIDEOS}
except Exception as _e:
    pipeline_error("pipeline_prepare", _e)
INFO = {}


def add(v, level, item, **kw):
    REPORT[v][level].append({"item": item, **kw})


STAGE = {"name": None, "reached": False}


def run_qa_step(name, fn):
    """영상을 하나도 보기 전에 단계가 실패해도(설치, 모델 내려받기) 영상마다 「확인」에 남긴다."""
    STAGE.update(name=name, reached=False)
    run_step(name, fn)
    if STEPS[-1]["status"] == "failed" and not STAGE["reached"]:
        for v in VIDEOS:
            add(v, "확인", "step_failed", step=name, reason=STEPS[-1]["reason"])


def each_video(fn):
    STAGE["reached"] = True
    bad, skips, done = {}, [], 0
    for v in VIDEOS:
        try:
            fn(v)
            done += 1
        except SkipStep as e:
            skips.append(str(e))
            add(v, "확인", "not_measured", step=STAGE["name"], reason=str(e))
        except Exception as e:
            bad[v] = f"{type(e).__name__}: {e}"[:200]
            add(v, "확인", "not_measured", step=STAGE["name"], reason=bad[v])
            release_memory()
    if bad:
        raise RuntimeError(f"영상 {done}개 됨, 실패 {bad}")
    if skips and not done:
        raise SkipStep(skips[0])
    if skips:
        raise PartialStep(f"{', '.join(sorted(set(skips)))}: 영상 {len(VIDEOS)}개 가운데 {len(skips)}개를 재지 못했다")


def read_video(path, width):
    """30fps로 맞춘 장을 하나씩 낸다. 시각은 영상의 첫 장을 0초로 세고, 소리도 get_audio에서 같은 기준으로 맞춘다."""
    meta = json.loads(sh("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,duration:format=duration", "-of", "json", path))
    s = meta["streams"][0]
    h = max(2, round(int(s["height"]) * width / int(s["width"]) / 2) * 2)
    # 세로로 돌려 찍은 영상도 화면에 보이는 꼴로 읽으려고 크기를 ffmpeg에 맡기고 첫 장에서 잰다.
    one = sh("ffmpeg", "-v", "error", "-i", path, "-map", "0:v:0", "-frames:v", "1", "-vf", f"scale={width}:-2", "-f", "image2pipe", "-c:v", "png", "-")
    img = cv2.imdecode(np.frombuffer(one, np.uint8), cv2.IMREAD_COLOR)
    if img is not None:
        h = img.shape[0]
    log = tempfile.TemporaryFile()           # 파이프로 받으면 오류가 많을 때 서로 기다리다 멈춘다
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", str(path), "-map", "0:v:0", "-an", "-vf", f"setpts=PTS-STARTPTS,fps=30,scale={width}:{h}",
                          "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE, stderr=log)
    size = width * h * 3
    try:
        i = 0
        while True:
            b = p.stdout.read(size)
            if len(b) < size:
                break
            yield i / 30, np.frombuffer(b, np.uint8).reshape(h, width, 3)
            i += 1
        # 여기까지 왔으면 ffmpeg가 스스로 끝낸 것이다. 부르는 쪽이 중간에 그만두면 아래 finally로 바로 간다.
        code = p.wait()
        log.seek(0)
        tail = log.read()[-300:].decode("utf-8", "replace").strip()
        if code or b:
            raise RuntimeError(f"영상 디코딩이 중간에 끊겼다(끝 코드 {code}, {i}장까지): {tail}")
        # 손상된 파일에서 ffmpeg가 오류를 적고도 0으로 끝나는 일이 있어, 적힌 길이보다 짧은지도 본다.
        try:
            expected = float(s.get("duration") or meta.get("format", {}).get("duration"))
        except (TypeError, ValueError):
            expected = None
        if tail and expected and i / 30 < expected - 0.5:
            raise RuntimeError(f"영상이 적힌 길이({expected:.2f}초)보다 짧게 풀렸다({i / 30:.2f}초): {tail}")
    finally:
        p.stdout.close()
        p.kill()
        p.wait()
        log.close()


def step_video_basics():
    def one(v):
        prev, found, luma, sharp, n, last_t = None, [], [], [], 0, 0.0
        for t, f in read_video(safe_job_path(v), 640):
            g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
            small = cv2.resize(g, (96, 54)).astype(np.int16)
            if prev is not None and np.mean(np.abs(small - prev) > 25) > 0.3 and (not found or t - found[-1] > 0.2):
                found.append(round(t, 3))
            prev = small
            luma.append(float(g.mean()))
            if n % 15 == 0:
                lap = float(cv2.Laplacian(g, cv2.CV_64F).var())
                mid = cv2.GaussianBlur(g, (0, 0), 2)
                fine = float(np.mean((g.astype(np.float32) - mid) ** 2)) / (float(np.mean((mid.astype(np.float32) - cv2.GaussianBlur(g, (0, 0), 6)) ** 2)) + 1e-6)
                sharp.append((lap, fine))
            n, last_t = n + 1, t
        if n < 2:
            raise RuntimeError("프레임이 모자란다")
        cuts = merge_cuts(found, OPT["cuts"])
        y = np.array(luma)
        jitter = np.abs(y[2:] - 2 * y[1:-1] + y[:-2]) if n > 2 else np.zeros(1)
        # 컷 경계의 밝기 튐은 깜빡임으로 치지 않는다.
        keep = np.array([not any(abs((i + 1) / 30 - c) < 0.1 for c in cuts) for i in range(len(jitter))])
        flick = float(jitter[keep].mean()) if keep.any() else 0.0
        INFO[v] = {"duration": last_t + 1 / 30, "cuts": [c for c in cuts if c < last_t]}
        REPORT[v]["metrics"].update(durationSec=round(INFO[v]["duration"], 3), cuts=INFO[v]["cuts"], laplacian=round(float(np.median([s[0] for s in sharp])), 2),
                                    fineDetail=round(float(np.median([s[1] for s in sharp])), 4), flicker=round(flick, 4), stability=round(1 / (1 + flick), 4))
    each_video(one)


def step_face():
    if not OPT["face_refs"]:
        raise SkipStep("no_reference_face")
    from insightface.app import FaceAnalysis
    app = FaceAnalysis(name="buffalo_l", root=str(CACHE / "insightface"), allowed_modules=["detection", "recognition"])
    app.prepare(ctx_id=0 if GPU.get("cuda") else -1, det_size=(640, 640))
    refs = []
    for r in OPT["face_refs"]:
        faces = app.get(cv2.imread(str(safe_job_path(r))))
        if faces:
            refs.append(max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])).normed_embedding)
    if not refs:
        raise RuntimeError("참조 그림에서 얼굴을 못 찾았다")
    refs = np.stack(refs)

    def one(v):
        if v not in INFO:
            raise RuntimeError("영상 길이를 재지 못했다")
        want = sample_times(INFO[v]["duration"], INFO[v]["cuts"])
        samples, k = [], 0
        for t, f in read_video(safe_job_path(v), 1280):
            while k < len(want) and t + 1 / 60 >= want[k]:
                # 사람이 여럿이면 참조와 가장 닮은 얼굴로 본다.
                sims = [float(np.max(refs @ face.normed_embedding)) for face in app.get(f)]
                samples.append((want[k], max(sims) if sims else None))
                k += 1
            if k >= len(want):
                break
        s = face_summary(samples)
        REPORT[v]["metrics"]["face"] = s
        level, item, values = face_verdict(s)
        add(v, level, item, **values)
    each_video(one)


SPEECH, AUDIO = {}, {}


def get_audio(v):
    if v not in AUDIO:
        streams = json.loads(sh("ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "json", safe_job_path(v)))["streams"]
        if not streams:
            raise SkipStep("no_audio")
        meta = json.loads(sh("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=start_time:format=start_time", "-of", "json", safe_job_path(v)))
        skip = video_offset((meta.get("streams") or [{}])[0].get("start_time"), (meta.get("format") or {}).get("start_time"))
        AUDIO[v] = decode_audio(safe_job_path(v), timeline=True, skip_sec=skip)      # 영상 첫 장을 0초로 맞춘 소리
    if not len(AUDIO[v]):
        raise SkipStep("no_audio_under_video")
    return AUDIO[v]


def step_speech():
    from faster_whisper.vad import get_vad_model
    model = get_vad_model()

    def one(v):
        x = get_audio(v)
        SPEECH[v] = speech_runs(vad_probs(model, x))
        if v not in INFO:
            raise RuntimeError("컷을 재지 못했다")
        hits = speech_cut_hits(INFO[v]["cuts"], SPEECH[v])
        REPORT[v]["metrics"]["speechRuns"] = [[round(a, 3), round(b, 3)] for a, b in SPEECH[v]]
        REPORT[v]["확인"] += hits
        if not hits:
            add(v, "통과", "speech_cut_boundary", cuts=len(INFO[v]["cuts"]))
    each_video(one)


def step_lip():
    import librosa
    import mediapipe as mp
    from mediapipe.tasks import python as mpt
    from mediapipe.tasks.python import vision
    task = fetch("https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", CACHE / "mediapipe" / "face_landmarker.task",
                 sha256="64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff")
    strips = []

    def one(v):
        x = get_audio(v)
        lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=mpt.BaseOptions(model_asset_buffer=task.read_bytes()), running_mode=vision.RunningMode.VIDEO, num_faces=2))
        opening, crops, several = [], [], 0
        try:
            for t, f in read_video(safe_job_path(v), 1280):
                rgb = np.ascontiguousarray(f[..., ::-1])
                faces = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(round(t * 1000))).face_landmarks
                if not faces:
                    opening.append(None)
                    continue
                several += len(faces) > 1
                p = max(faces, key=lambda q: abs(q[152].y - q[10].y))
                H, W = f.shape[:2]
                if abs(p[152].y - p[10].y) * H < 90:          # 얼굴이 너무 작으면 재지 않는다
                    opening.append(None)
                    continue
                opening.append(float(abs(p[14].y - p[13].y) / max(abs(p[152].y - p[10].y), 1e-6)))
                if len(opening) % 5 == 0 and len(crops) < 400:
                    cx, cy, r = int(p[13].x * W), int(p[13].y * H), max(20, int(abs(p[291].x - p[61].x) * W))
                    crop = f[max(0, cy - r):cy + r, max(0, cx - r):cx + r]
                    if crop.size:
                        crops.append((t, cv2.resize(crop, (120, 120))))
        finally:
            lm.close()
        mel = librosa.power_to_db(librosa.feature.melspectrogram(y=np.asarray(x), sr=16000, n_fft=1024, hop_length=533, n_mels=26, fmin=200, fmax=4000), ref=1.0)
        raw = mel.mean(axis=0)
        env = sound_at_frames(raw, len(opening), 533 / 16000)   # 소리 칸(30.02fps)을 영상 장(30fps)에 맞춘다
        heard = min(len(opening), math.ceil(len(x) / 16000 * 30))
        runs = SPEECH.get(v, [])
        voiced = [any(a <= i / 30 < b for a, b in runs) for i in range(len(opening))]
        if OPT["kind"] == "노래":                             # 노래는 VAD가 놓쳐서 소리 크기로 본다(반주가 섞이면 덜 정확하다)
            voiced = [i < heard and env[i] > np.percentile(raw, 40) for i in range(len(opening))]
        stuck, sync = longest_stuck(opening, voiced, 30), best_lag(opening, env[:heard].tolist(), 30)
        REPORT[v]["metrics"]["lip"] = {"stuck": stuck, "sync": sync, "faceFrames": sum(o is not None for o in opening), "multiFaceFrames": several}
        # 얼굴이 여럿이거나 노래면 누가 부르는지 모르니 확인까지만 낸다.
        soft = OPT["kind"] == "노래" or several > 0.1 * max(1, len(opening))
        level, item, values = lip_verdict(stuck, sync, voiced, opening, soft)
        add(v, level, item, **values)
        if crops:
            pick = [crops[int(k)] for k in np.linspace(0, len(crops) - 1, min(12, len(crops)))]
            row = np.full((140, 1440, 3), 30, np.uint8)
            for i, (t, im) in enumerate(pick):
                row[:120, i * 120:(i + 1) * 120] = im
                cv2.putText(row, f"{t:.2f}s", (i * 120 + 4, 136), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
            strips.append(row)
    try:
        each_video(one)
    finally:
        if strips:
            cv2.imwrite(str(OUT / "lip_strip.jpg"), np.vstack(strips))


WHISPER = []


def rough_words(x):
    """영상이 실제로 한 말. 대본과 맞는지 견주고, 5분이 넘으면 나눌 자리도 찾는다. 못 받아쓰면 빈 목록이고 「확인」으로 남는다."""
    try:
        if not WHISPER:
            from faster_whisper import WhisperModel
            WHISPER.append(WhisperModel("large-v3-turbo", device="cuda" if GPU.get("cuda") else "cpu", compute_type="int8_float16" if GPU.get("cuda") else "int8",
                                        download_root=str(CACHE / "huggingface" / "whisper")))
        segs, _ = WHISPER[0].transcribe(x, language=OPT["language"].split("-")[0], word_timestamps=True, vad_filter=True)
        return [{"word": w.word.strip(), "start": w.start, "end": w.end} for s in segs for w in (s.words or []) if w.word.strip()]
    except Exception as e:
        print("받아쓰기를 못 해 대본과 맞는지 확인하지 못했다:", type(e).__name__)
        release_memory()
        return []


def step_align():
    if not OPT["script"]:
        raise SkipStep("no_script")
    script = safe_job_path(OPT["script"]).read_text(encoding="utf-8-sig")
    aligner, used = load_aligner(), set()

    def one(v):
        x = get_audio(v)
        rough = rough_words(x)
        words, report = align_audio(aligner, x, script, rough, OPT["language"])
        REPORT[v]["metrics"]["alignment"] = report
        stem = Path(ORIGINAL[v]).stem
        while stem in used:
            stem += "_2"
        used.add(stem)
        # 믿기 어려운 시각은 최종본검사가 그대로 읽지 않게 이름을 다르게 둔다.
        write_json(OUT / f"{stem}.words{'.unverified' if report['warning'] else ''}.json", words_document(ORIGINAL[v], REPORT[v]["sha256"], words))
        if report["warning"]:
            add(v, "확인", "word_alignment_unverified" if report["unverified"] else "word_alignment_low_confidence", match=report["match"], method=report["method"])
        else:
            add(v, "통과", "word_alignment", words=len(words))
    each_video(one)


def step_report():
    rows = [{"video": r["video"], "face": (r["metrics"].get("face") or {}).get("mean"), "sharpness": r["metrics"].get("fineDetail"),
             "laplacian": r["metrics"].get("laplacian"), "stability": r["metrics"].get("stability")} for r in REPORT.values()]
    flat = lambda level: [{"video": r["video"], **x} for r in REPORT.values() for x in r[level]]
    write_json(OUT / "qa_report.json", {"걸림": flat("걸림"), "확인": flat("확인"), "통과": flat("통과"),
                                        "ranking": rank_videos(rows) if len(rows) > 1 else [],
                                        "metrics": {r["staged"]: {"video": r["video"], "sha256": r["sha256"], **r["metrics"]} for r in REPORT.values()},
                                        "steps": [{k: s.get(k) for k in ("name", "status", "reason")} for s in STEPS]})


def run_all():
    run_qa_step("video_basics", step_video_basics)
    if OPT["face_refs"]:
        run_qa_step("face", step_face)
    run_qa_step("speech", step_speech)
    run_qa_step("lip", step_lip)
    if OPT["script"]:
        run_qa_step("align", step_align)
    run_step("report", step_report)


run_pipeline(run_all)
'''

# ── 5번 패턴분석 ───────────────────────────────────────────────────────

PATTERN_PURE = r'''
def simple_kmeans(X, k, seed=0, rounds=60):
    """scikit-learn이 없을 때 쓰는 작은 KMeans."""
    import numpy as np
    rng = np.random.default_rng(seed)
    centers = [X[rng.integers(len(X))]]
    while len(centers) < k:
        d = np.min([((X - c) ** 2).sum(1) for c in centers], axis=0)
        centers.append(X[rng.choice(len(X), p=d / d.sum())] if d.sum() > 0 else X[rng.integers(len(X))])
    C = np.array(centers)
    for _ in range(rounds):
        lab = ((X[:, None] - C[None]) ** 2).sum(2).argmin(1)
        new = np.array([X[lab == j].mean(0) if (lab == j).any() else C[j] for j in range(k)])
        if np.allclose(new, C):
            break
        C = new
    return lab


def hash_embedding(texts, dim=512):
    """모델을 못 받을 때 쓰는 글자 세 개짜리 조각 해시. 뜻까지는 못 보므로 결과에 낮은 품질로 적는다."""
    import numpy as np
    X = np.zeros((len(texts), dim), np.float32)
    for i, t in enumerate(texts):
        for k in range(len(t) - 1):
            for n in (2, 3):
                h = int.from_bytes(hashlib.md5(t[k:k + n].encode()).digest()[:4], "little")
                X[i, h % dim] += 1
    return X / np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-9)


def median(values):
    s = sorted(v for v in values if v is not None)
    return None if not s else round((s[len(s) // 2] + s[(len(s) - 1) // 2]) / 2, 4)


def summarize_clusters(records, labels):
    """무리마다 성과를 모은다. 흠 자료는 편과 직접 이어져 있지 않아, 같은 무리에 든 흠 기록의 비율로만 본다."""
    out = []
    for k in sorted(set(labels) - {-1}):                 # -1은 어느 무리에도 안 든 기록이라 무리로 세지 않는다
        rows = [r for r, l in zip(records, labels) if l == k]
        posts, flaws = [r for r in rows if r["type"] == "post"], [r for r in rows if r["type"] == "flaw"]
        m = lambda key: median([p["metrics"].get(key) for p in posts])
        out.append({"cluster": int(k), "size": len(rows), "posts": len(posts), "flaw_records": len(flaws),
                    "related_flaw_rate": round(len(flaws) / len(rows), 4), "multiple_median": median([p.get("multiple") for p in posts]),
                    "views_median": m("views"), "early_retention_3s_median": m("earlyRetention3sPct"), "completion_median": m("completionRatePct"),
                    "top_verdict_share": round(sum(p.get("verdict") == "상위 25%" for p in posts) / len(posts), 4) if posts else None,
                    "examples": [p.get("topic") for p in posts if p.get("topic")][:5],
                    "brands": sorted({p["brand"] for p in posts if p.get("brand")})})
    return out


def flaw_frequency(records):
    count = {}
    for r in records:
        if r["type"] == "flaw" and r.get("source") == "slop_check":
            key = r.get("group") or "none"
            count.setdefault(key, {"group": key, "category": r.get("category"), "count": 0})["count"] += 1
    return sorted(count.values(), key=lambda x: (-x["count"], x["group"]))


def check_chatml(lines):
    """ChatML 꼴이 맞는 줄만 고른다. (맞는 것, [(줄 번호, 까닭)])"""
    good, bad = [], []
    for i, line in enumerate(lines, 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            msgs = row["messages"]
            roles = [m["role"] for m in msgs]
            if any(not isinstance(m["content"], str) or not m["content"].strip() for m in msgs):
                raise ValueError("빈 글")
            body = roles[1:] if roles[:1] == ["system"] else roles
            if not body or len(body) % 2 or any(r != ("user", "assistant")[k % 2] for k, r in enumerate(body)):
                raise ValueError("차례가 틀림")
            good.append({"messages": [{"role": m["role"], "content": m["content"]} for m in msgs]})
        except (ValueError, KeyError, TypeError) as e:
            bad.append((i, f"{type(e).__name__}: {e}"))
    return good, bad


def question_key(row):
    """첫 질문을 띄어쓰기와 대소문자에 상관없이 견주는 열쇠."""
    return " ".join(next(m["content"] for m in row["messages"] if m["role"] == "user").split()).casefold()


def split_train_val(rows, ratio=0.1):
    """같은 첫 질문은 늘 같은 쪽에 간다. 학습 쪽은 절대 비지 않고, 질문이 두 가지 이상이면 검증 쪽도 비지 않는다."""
    groups = {}
    for r in rows:
        groups.setdefault(question_key(r), []).append(r)
    hashed = {k: int(hashlib.sha256(k.encode()).hexdigest()[:8], 16) % 1000 for k in groups}
    val_keys = {k for k, h in hashed.items() if h < ratio * 1000}
    if len(groups) > 1 and not val_keys:
        val_keys = {min(groups, key=lambda k: (len(groups[k]), hashed[k], k))}
    if groups and len(val_keys) == len(groups):
        val_keys.discard(max(groups, key=lambda k: (len(groups[k]), hashed[k], k)))
    return [r for r in rows if question_key(r) not in val_keys], [r for r in rows if question_key(r) in val_keys]


def find_gguf(base, since):
    """작업 폴더 안에서 이번에 새로 만든 GGUF. q4_k_m, 다른 양자화, 나머지 차례로 고르고 같으면 큰 것을 고른다. 드라이브나 다른 폴더는 보지 않는다."""
    found = [p for p in base.rglob("*.gguf") if p.is_file() and not p.is_symlink() and "llama.cpp" not in p.parts and p.stat().st_mtime >= since]

    def rank(p):
        name = p.name.lower()
        return (2 if "q4_k_m" in name else 1 if re.search(r"(?<![a-z0-9])i?q\d(?:_|(?![a-z0-9]))", name) else 0, p.stat().st_size)
    return max(found, key=rank, default=None)


def place_file(src, dst):
    """옆에 임시로 다 복사한 뒤 이름을 바꾼다. 복사가 끊겨도 잘린 파일이 최종 이름으로 남지 않는다."""
    import shutil
    tmp = dst.with_name(dst.name + ".tmp")
    try:
        shutil.copyfile(src, tmp)
        os.replace(tmp, dst)
    finally:
        tmp.unlink(missing_ok=True)


def good_clusters(clusters):
    """평소보다 잘된 무리: 네 편이 넘고 가운데 값이 평소(1.0배)를 넘는다."""
    return sorted((c for c in clusters if c["multiple_median"] is not None and c["multiple_median"] > 1.0 and c["posts"] >= 4), key=lambda c: -c["multiple_median"])
'''

PATTERN_RUN = r'''
try:
    import numpy as np
except Exception as _e:
    pipeline_error("pipeline_prepare", _e)

RECORDS = []                                             # 패턴 분석에서만 읽는다. 학습 모드는 이 파일이 없어도 된다


def jsonl_lines(path):
    """줄바꿈에서만 끊는다. splitlines는 글 속의 U+2028 같은 글자에서도 끊어 한 줄을 둘로 찢는다."""
    return Path(path).read_text(encoding="utf-8").split("\n")


def embed(texts):
    errors = []
    if GPU.get("cuda") or _drive is not None:
        for name, prefix in (("intfloat/multilingual-e5-large", "passage: "), ("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2", "")):
            try:
                from sentence_transformers import SentenceTransformer
                model = SentenceTransformer(name, device="cuda" if GPU.get("cuda") else "cpu", **hf_auth(SentenceTransformer))
                X = model.encode([prefix + t for t in texts], batch_size=32, normalize_embeddings=True, show_progress_bar=False)
                return np.asarray(X, np.float32), name, errors
            except Exception as e:
                errors.append(f"{name}: {type(e).__name__}")
                release_memory()
    return hash_embedding(texts), "char_ngram_hash(낮은 품질)", errors


def cluster(X):
    try:
        from sklearn.cluster import HDBSCAN, KMeans
        from sklearn.decomposition import PCA
        Y = PCA(min(30, len(X) - 1, X.shape[1]), random_state=0).fit_transform(X)
        lab = HDBSCAN(min_cluster_size=max(5, len(X) // 60)).fit_predict(Y)
        if len(set(lab) - {-1}) >= 3 and (lab == -1).mean() < 0.4:
            return lab.tolist(), "hdbscan"
        return KMeans(min(12, max(2, round(math.sqrt(len(X) / 12)))), n_init=10, random_state=0).fit_predict(Y).tolist(), "kmeans"
    except ImportError:
        return simple_kmeans(X, min(12, max(2, round(math.sqrt(len(X) / 12))))).tolist(), "simple_kmeans"


def charts(clusters, flaws):
    """질문 하나에 답하는 가로 막대. 답이 되는 줄만 색을 주고 나머지는 회색."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    HOT, GRAY = "#E08A00", "#B8BEC8"

    def bars(path, rows, label, value, title, base=None):
        fig, ax = plt.subplots(figsize=(9, max(2.5, 0.42 * len(rows) + 1.4)))
        vals = [r[value] for r in rows]
        ax.barh(range(len(rows)), vals, color=[HOT if i == 0 else GRAY for i in range(len(rows))])
        ax.set_yticks(range(len(rows)), [r[label] for r in rows])
        ax.invert_yaxis()
        for i, v in enumerate(vals):
            ax.text(v, i, f" {v:g}", va="center")
        if base is not None:
            ax.axvline(base, color="#555", lw=1)
            ax.text(base, -0.75, "usual = 1.0", ha="center", fontsize=8)
        ax.set_title(title, loc="left")
        for s in ("top", "right", "bottom"):
            ax.spines[s].set_visible(False)
        ax.set_xticks([])
        fig.tight_layout()
        fig.savefig(path, dpi=140)
        plt.close(fig)
    rows = sorted(({**c, "name": f"cluster {c['cluster']} (n={c['posts']})"} for c in clusters if c["multiple_median"] is not None), key=lambda c: -c["multiple_median"])
    bars(OUT / "cluster_performance.png", rows, "name", "multiple_median", "Views vs usual, by cluster (median)", 1.0)
    bars(OUT / "flaw_frequency.png", flaws[:15], "group", "count", "Flaw groups by number of notes")
    pts = [(r["metrics"]["earlyRetention3sPct"], r["multiple"], r["brand"]) for r in RECORDS
           if r["type"] == "post" and r.get("multiple") is not None and r["metrics"].get("earlyRetention3sPct") is not None]
    fig, ax = plt.subplots(figsize=(8, 5))
    top = np.percentile([p[1] for p in pts], 75) if pts else 0
    ax.scatter([p[0] for p in pts], [p[1] for p in pts], s=16, c=[HOT if p[1] >= top else GRAY for p in pts])
    ax.set_xlabel("3s retention (%)")
    ax.set_ylabel("views vs usual (x)")
    ax.set_title(f"3s retention and views (n={len(pts)}, colored = top 25%)", loc="left")
    fig.tight_layout()
    fig.savefig(OUT / "retention_scatter.png", dpi=140)
    plt.close(fig)


def step_pattern():
    RECORDS[:] = [json.loads(line) for line in jsonl_lines(safe_job_path("inputs/dataset.jsonl")) if line.strip()]
    rows = [r for r in RECORDS if r.get("text")]
    if len(rows) < 10:
        raise SkipStep("not_enough_records")
    X, model, errors = embed([r["text"] for r in rows])
    labels, method = cluster(X)
    clusters, flaws = summarize_clusters(rows, labels), flaw_frequency(rows)
    noise = sum(x == -1 for x in labels)
    write_json(OUT / "insights.json", {"embedding": model, "embedding_errors": errors, "clustering": method, "records": len(rows), "noise_count": noise,
                                       "clusters": clusters, "flaws": flaws,
                                       "note": "related_flaw_rate는 같은 무리에 든 흠 기록의 비율이다. 편마다 실제로 난 흠의 비율이 아니다."})
    good = good_clusters(clusters)
    num = lambda v, u="": "자료 없음" if v is None else f"{v:g}{u}"
    md = ["# 성과 패턴 보고", "", f"기록 {len(rows)}건을 {method} 방식으로 {len(clusters)}무리로 나눴다(어느 무리에도 안 든 기록 {noise}건). 글 비교는 {model}을 썼다.", "",
          "## 평소보다 잘된 무리", "", "네 편이 안 되는 무리는 우연일 수 있어 뺐다.", ""]
    for c in good[:5]:
        md.append(f"- {c['cluster']}번 무리({c['posts']}편): 평소의 {num(c['multiple_median'], '배')}, 3초 유지 {num(c['early_retention_3s_median'], '%')}, "
                  f"완주 {num(c['completion_median'], '%')}. 예: {', '.join(c['examples'][:3]) or '없음'}")
    if not good:
        md.append("평소보다 잘된 무리가 없다.")
    md += ["", "## 자주 나온 흠", ""] + [f"- {f['group']} {f['category'] or ''}: {f['count']}건" for f in flaws[:10]]
    md += ["", "흠 비율은 같은 무리에 든 흠 기록의 몫이다. 편마다 실제로 난 흠의 비율은 이 자료로 알 수 없다."]
    write_text(OUT / "insights_report.md", "\n".join(md) + "\n")
    return clusters, flaws


SPLIT = {}


def step_prepare():
    good, bad = check_chatml(jsonl_lines(safe_job_path("inputs/chatml.jsonl")))
    if len(good) < 2:
        raise RuntimeError("쓸 수 있는 학습 대화가 두 개보다 적다")
    train, val = split_train_val(good)
    for name, rows in (("train", train), ("val", val)):
        write_text(OUT / f"{name}.jsonl", "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
    write_json(OUT / "finetune_check.json", {"good": len(good), "bad": bad, "train": len(train), "val": len(val)})
    SPLIT.update(train=train, val=val)


def step_unsloth():
    model_key = OPT["model"]
    big = model_key in ("qwen3-8b", "qwen3-14b")
    if not GPU.get("cuda"):
        raise SkipStep("skipped_requires_gpu")
    if big and GPU["vram_gb"] < 36:
        raise SkipStep("skipped_requires_paid_gpu")
    if not SPLIT:
        raise SkipStep("no_training_data")
    from unsloth import FastLanguageModel
    import torch
    from datasets import Dataset
    from trl import SFTConfig, SFTTrainer
    dry = GPU["vram_gb"] < 36                            # T4와 L4에서는 길이 열리는지만 보는 짧은 연습
    name = {"qwen3-4b": "unsloth/Qwen3-4B", "qwen3-8b": "unsloth/Qwen3-8B", "qwen3-14b": "unsloth/Qwen3-14B"}[model_key]
    model, tok = FastLanguageModel.from_pretrained(name, max_seq_length=1024 if dry else 2048, load_in_4bit=True, **hf_auth(FastLanguageModel.from_pretrained))
    model = FastLanguageModel.get_peft_model(model, r=16, lora_alpha=16, lora_dropout=0, use_gradient_checkpointing="unsloth", random_state=0,
                                             target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"])
    text = lambda rows: Dataset.from_list([{"text": tok.apply_chat_template(r["messages"], tokenize=False)} for r in rows])
    bf16 = torch.cuda.is_bf16_supported(including_emulation=False)
    args = dict(output_dir=str(WORK / "ft"), dataset_text_field="text", per_device_train_batch_size=1 if dry else 4, gradient_accumulation_steps=4,
                learning_rate=2e-4, logging_steps=1, optim="adamw_8bit", seed=0, report_to="none", bf16=bf16, fp16=not bf16, save_strategy="no")
    args.update({"max_steps": 10} if dry else {"num_train_epochs": 2})
    trainer = SFTTrainer(model=model, processing_class=tok, train_dataset=text(SPLIT["train"]), args=SFTConfig(**args))
    stats = trainer.train()
    model.save_pretrained(str(OUT / "lora"))
    tok.save_pretrained(str(OUT / "lora"))
    write_json(OUT / "finetune_metrics.json", {"model": name, "dry_run": dry, "train_loss": round(float(stats.training_loss), 4), "steps": int(stats.global_step)})
    if not dry:
        here = os.getcwd()
        os.chdir(WORK)                                   # 현재 폴더에 쓰는 판의 도구도 작업 폴더 안에만 쓰게 한다
        try:
            model.save_pretrained_gguf(str(WORK / "gguf"), tok, quantization_method="q4_k_m")
        finally:
            os.chdir(here)
        found = find_gguf(WORK, STARTED)
        if found is None:
            raise RuntimeError("GGUF 파일이 안 나왔다")
        place_file(found, OUT / f"synk-{model_key}.gguf")
        write_text(OUT / "Modelfile", f"FROM ./synk-{model_key}.gguf\nPARAMETER temperature 0.3\n")


def run_all():
    if OPT["mode"] == "pattern_analysis":
        found = run_step("pattern_analysis", step_pattern)
        if found:
            run_step("charts", lambda: charts(*found))
        return
    run_step("finetune_prepare", step_prepare)
    if OPT["mode"] == "finetune_unsloth":
        if any(d["step"].startswith("finetune_unsloth") for d in PLAN["deferred_steps"]):
            STEPS.append({"name": "finetune_unsloth", "status": "skipped", "reason": "skipped_requires_paid_gpu", "elapsed_sec": 0.0})
        else:
            run_step("finetune_unsloth", step_unsloth)


run_pipeline(run_all)
'''

# ── 짜임 ───────────────────────────────────────────────────────────────

INTRO = {
    "01_synkbrief_radio_post.ipynb": """# 1번 라디오 후반 작업

전처리를 마친 코너 WAV를 받아쓰고, 두 진행자를 나누고, 자막과 파형과 쇼츠 후보를 만든다.

**쓰는 법:** PC에서 `tools/코랩.py 준비 라디오 …`를 돌린 뒤 「런타임 → 모두 실행」을 누른다.

**무료 T4:** 모든 기능이 돈다. **유료 A100:** 같은 결과가 더 빨리 나온다.

**입력:** 코너 WAV, 브리프(수치 대조용), 용어사전, 챕터, 대본(낱말 정렬용)

**출력:** `transcript_merged.json`, `subtitles-<언어>.srt`, `fact_mismatch.json`, `waveform.json`, `shorts_candidates.json`, `chapters.json`

이미 끝난 작업은 저절로 다시 돌리지 않는다. 다시 돌리려면 첫 칸에 JOB_ID를 넣고 ALLOW_RERUN을 True로 바꾼다.

`fact_mismatch.json`의 `hold_publish`가 true면 사람이 들어 보기 전에는 올리지 않는다. HF_TOKEN을 코랩 보안 비밀에 넣으면 pyannote로 화자를 나누고, 없으면 간단한 방법으로 나눈다.""",
    "02_pulse_post_studio.ipynb": """# 2번 영상 후반 공방

대상 마스크, 마스크 안 밝기 보정, 움직임 보간, 업스케일을 차례로 한다.

**쓰는 법:** PC에서 `tools/코랩.py 준비 후반공방 …`을 돌린 뒤 「런타임 → 모두 실행」을 누른다.

**무료 T4:** 마스크, 밝기 보정, 보간까지 돈다. 업스케일은 메모리가 모자라 건너뛰고 기록한다. **유료 A100, H100, G4:** 업스케일까지 돈다.

**입력:** 컷 영상이나 프레임 폴더

**출력:** `<컷>_mask.mp4`, `mask_metrics.json`, `<컷>_graded.mp4`, `<컷>_shutter24.mp4`, `<컷>_upscaled.mp4`, `before_after.jpg`""",
    "03_gpu_quality_gate.ipynb": """# 3번 자동 검수

얼굴이 같은 사람인지, 말이 컷을 넘어가는지, 입이 굳었는지를 재고 후보 컷의 순위를 낸다.

**쓰는 법:** PC에서 `tools/코랩.py 준비 자동검수 …`를 돌린 뒤 「런타임 → 모두 실행」을 누른다.

**무료 T4:** 모든 검사가 돈다. **유료 A100:** 후보가 많을 때 더 빠르다.

**입력:** 영상, 참조 얼굴, 대본, 컷 시각

**출력:** `qa_report.json`(걸림, 확인, 통과, ranking, metrics), `lip_strip.jpg`, `<영상>.words.json`(대본과 말이 안 맞거나 확인하지 못하면 `<영상>.words.unverified.json`)

얼굴 기준값은 처음 잡은 어림이다. 이 결과는 독립 검수를 대신하지 않는다. InsightFace의 기본 얼굴 모델은 연구용 라이선스라 내부 검사에만 쓰고 결과물에 담지 않는다.""",
    "05_synk_pattern_and_finetune.ipynb": """# 5번 성과 패턴과 작은 모델 학습

익명으로 바꾼 게시 성과와 흠 기록을 비슷한 것끼리 묶어, 무엇이 잘됐는지 본다. 원하면 작은 언어 모델도 학습한다.

**쓰는 법:** PC에서 `tools/코랩.py 준비 패턴분석 …`을 돌린 뒤 「런타임 → 모두 실행」을 누른다.

**무료 T4:** 패턴 분석과 4B 모델의 10걸음 연습이 돈다. **유료 A100, H100, G4:** 8B와 14B 본학습과 GGUF 내보내기까지 돈다.

**입력:** `dataset.jsonl`(익명), `chatml.jsonl`(학습 모드)

**출력:** `insights.json`, `insights_report.md`, 차트 PNG 3장, `train.jsonl`, `val.jsonl`, LoRA, GGUF""",
}

# faster-whisper(ctranslate2)는 CUDA 12 라이브러리를 찾는다. 코랩 기본 CUDA가 더 새 판이면 libcublas.so.12가 없어 받아쓰기가 멈추므로, pip 판 CUDA 12 라이브러리를 깔고 프로세스에 미리 올린다.
CUDA12_LIBS = ('pip_install("nvidia-cublas-cu12", "nvidia-cudnn-cu12>=9,<10")\n'
               'import ctypes as _ct, glob as _gl, importlib.util as _iu, os as _os\n'
               'for _pkg, _pats in (("nvidia.cublas", ("libcublasLt.so.12", "libcublas.so.12")), ("nvidia.cudnn", ("libcudnn*.so.9",))):\n'
               '    try:\n'
               '        _spec = _iu.find_spec(_pkg)\n'
               '    except Exception:\n'
               '        _spec = None\n'
               '    for _base in (list(_spec.submodule_search_locations) if _spec and _spec.submodule_search_locations else []):\n'
               '        for _pat in _pats:\n'
               '            for _f in sorted(_gl.glob(_os.path.join(_base, "lib", _pat))):\n'
               '                try:\n'
               '                    _ct.CDLL(_f, mode=_ct.RTLD_GLOBAL)\n'
               '                except OSError:\n'
               '                    pass')

PACKAGES = {
    "radio": CUDA12_LIBS + '\n' + 'pip_install("faster-whisper>=1.2", "av>=11,<14", "soundfile", "librosa", "scikit-learn")\nif HF_TOKEN:\n    pip_install("pyannote.audio>=3.3")\n'
             'if OPT["align"]:\n    pip_install("qwen-asr==0.0.6")',
    "post": 'pip_install("transformers>=4.56", "accelerate", "einops", "opencv-python-headless")',
    "qa": CUDA12_LIBS + '\n' + 'pip_install("faster-whisper>=1.2", "av>=11,<14", "librosa", "mediapipe", "opencv-python-headless")\nif OPT["face_refs"]:\n    pip_install("insightface", "onnxruntime-gpu")\n'
          'if OPT["script"]:\n    pip_install("qwen-asr==0.0.6")',
    "pattern": 'if OPT["mode"] == "pattern_analysis":\n    pip_install("sentence-transformers", "scikit-learn>=1.3", "matplotlib")\n'
               'elif OPT["mode"] == "finetune_unsloth" and not any(d["step"].startswith("finetune_unsloth") for d in PLAN["deferred_steps"]):\n'
               '    pip_install("unsloth", "trl", "datasets")',
}

NOTEBOOKS = {
    "01_synkbrief_radio_post.ipynb": ("radio", [("pure", ALIGN_PURE), ("pure", RADIO_PURE), ("pipeline", ALIGN_RUN), ("pipeline", RADIO_RUN)]),
    "02_pulse_post_studio.ipynb": ("post", [("pure", POST_PURE), ("pipeline", POST_RUN)]),
    "03_gpu_quality_gate.ipynb": ("qa", [("pure", ALIGN_PURE), ("pure", QA_PURE), ("pipeline", ALIGN_RUN), ("pipeline", QA_RUN)]),
    "05_synk_pattern_and_finetune.ipynb": ("pattern", [("pure", PATTERN_PURE), ("pipeline", PATTERN_RUN)]),
}

ALL_NOTEBOOK = "00_synk_colab_all.ipynb"

ALL_INTRO = """# SYNK 코랩 한 번에 돌리기 (드라이브 연결 없음)

허깅페이스 비공개 저장소에서 기다리는 작업(5번 패턴분석, 2번 후반공방, 3번 자동검수, 1번 라디오)을 차례대로 모두 돌린다.
구글 드라이브를 연결하지 않으므로 「Google Drive에 연결」 창이 뜨지 않는다.

**처음 한 번만:** 코랩 왼쪽 열쇠 아이콘(보안 비밀)에 이름 `HF_TOKEN`으로 허깅페이스 토큰을 한 번 저장하고(이 비공개 Dataset만 읽고 쓰는 Fine-grained 토큰을 권한다),
이 노트북에서 그 줄의 「노트북 액세스」 토글을 한 번 켠다. 이 노트북 한 장만 켜 두면 된다.

**쓰는 법:** PC에서 `tools/코랩.py 준비 … --보관 hf`로 작업을 올린 뒤, 이 노트북에서 「런타임 → 모두 실행」을 누른다.
한 작업이 실패해도 결과를 남기고 다음 작업으로 넘어가며, 마지막에 작업마다 결과를 표로 보여 준다. 하나라도 실패하면 표 뒤에 셀이 오류로 끝난다.
받은 작업 노트북은 같은 판의 SHA-256과 맞을 때만 돌린다. 다르면 「노트북 무결성 검증 실패」로 그 노트북을 돌리지 않는다.

**결과 가져오기:** PC에서 `tools/코랩.py 회수 <job_id> --받을곳 <폴더> --보관 hf`나 `오리진반영`, `라디오적용`, `검수적용`에 job_id만 준다."""

ALL_RUNNER = r'''
# 설정: 보통은 그대로 두고 실행한다. 허깅페이스 비공개 저장소에서 기다리는 작업을 모두 차례대로 돌린다.
STORAGE = "hf"                 # 이 노트북은 허깅페이스 비공개 저장소만 쓴다(드라이브 연결 팝업 없음)
HF_REPO_ID = "@@HF_REPO@@"
WORKFLOWS_ORDER = ["pattern", "post", "qa", "radio"]
ONLY_JOB_IDS = []              # 특정 작업만 돌리려면 작업 번호를 넣는다. 비워 두면 기다리는 작업을 모두 돌린다.
ALLOW_RERUN = False            # ONLY_JOB_IDS에 넣은 끝난 작업을 다시 돌리려면 True로 바꾼다. 원격의 옛 outputs/는 새 결과로 바뀐다.
NOTEBOOK_FOR = @@NOTEBOOK_FOR@@
# 같은 판에서 만든 작업 노트북의 SHA-256(HF_REPO_ID 한 줄만 자리표시자로 맞춘 바이트). 받은 노트북이 1바이트라도 다르면 돌리지 않는다.
EXPECTED_NOTEBOOK_SHA256 = @@NOTEBOOK_SHA@@

import gc, hashlib, json, os, re, shutil, subprocess, sys, time, traceback, uuid
from pathlib import Path

HF_LOCAL_ROOT = "/content/synk_work"
HF_TOKEN_KEYS = ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HUGGINGFACEHUB_API_TOKEN")
SECRET_ENV_KEYS = (*HF_TOKEN_KEYS, "SYNK_COLAB_HF_TOKEN", "HF_MODEL_TOKEN")
if globals().get("HF_API_OWNED"):      # 앞선 실행이 스스로 만든 연결과 토큰은 버린다: 보안 비밀을 바꾼 뒤 다시 돌리면 새 토큰을 읽는다
    HF_API, _HF_STORE_TOKEN, HF_API_OWNED = None, None, False
HF_API = globals().get("HF_API")
HF_API_INJECTED = HF_API is not None and not globals().get("HF_API_OWNED")
_HF_MODEL_TOKEN = os.environ.pop("HF_MODEL_TOKEN", None) or globals().get("_HF_MODEL_TOKEN")      # 작업마다 새 이름공간이라 한 번 꺼내 넘긴다
SKIPPED_LOCKED, FOUND_JOB_IDS = [], set()
JOB_NAME = re.compile(r"(radio|post|qa|pattern)_\d{8}_\d{6}_[0-9a-f]{8}")
REPO_LINE = re.compile(rb'"HF_REPO_ID = \\"[A-Za-z0-9._/-]*\\"')
REPO_PLACEHOLDER = b'"HF_REPO_ID = \\"-\\"'


class NotebookStop(Exception):
    """정상적으로 멈춘다. 코랩 화면에는 긴 오류 대신 안내 한 줄만 나온다."""

    def _render_traceback_(self, *args, **kwargs):
        return [f"멈춤: {self}"]


def clean_env():
    """바깥 프로그램(pip)에 넘길 환경. 토큰이 든 변수는 뺀다."""
    return {k: v for k, v in os.environ.items() if k not in SECRET_ENV_KEYS}


def hf_token():
    """원격 실행이 넣어 준 환경변수나 코랩 보안 비밀 HF_TOKEN. 값은 찍지 않고 환경에서 뺀다. 환경변수는 HF_TOKEN이 가장 앞선다."""
    tok = ""
    for key in HF_TOKEN_KEYS:
        val = os.environ.pop(key, None)
        if val and not tok:
            tok = val
    tok = tok or globals().get("_HF_STORE_TOKEN")
    why = None
    if not tok:
        try:
            from google.colab import userdata as _userdata
            tok = _userdata.get("HF_TOKEN")
        except Exception as e:
            tok, why = None, type(e).__name__
    if not tok:
        if why == "NotebookAccessError":
            raise NotebookStop("보안 비밀 HF_TOKEN은 있는데 이 노트북의 「노트북 액세스」가 꺼져 있다. 코랩 왼쪽 열쇠 아이콘에서 "
                               "HF_TOKEN 줄의 노트북 액세스 토글을 켠 뒤 다시 실행한다")
        raise NotebookStop("HF_TOKEN이 없다. 코랩 왼쪽 열쇠 아이콘(보안 비밀)에 이름 HF_TOKEN으로 토큰을 한 번 넣고, "
                           "이 노트북의 「노트북 액세스」 토글을 켠 뒤 다시 실행한다")
    globals()["_HF_STORE_TOKEN"] = tok
    return tok


def private_info(api):
    info = api.dataset_info(HF_REPO_ID)
    if getattr(info, "private", None) is not True:
        raise NotebookStop("공개 허깅페이스 저장소는 쓰지 않는다(private=True 필요)")
    return info


def hf_api():
    """새로 만든 연결은 저장소가 비공개인지 확인한 뒤에야 HF_API에 담는다(실패하면 다시 돌릴 때 새 토큰을 읽는다)."""
    global HF_API, HF_API_OWNED
    if HF_API is None:
        tok = hf_token()                                 # 토큰을 환경에서 먼저 빼 둔 뒤에야 설치 프로그램을 부른다
        try:
            from huggingface_hub import HfApi
        except ImportError:
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub"], capture_output=True, env=clean_env())
            from huggingface_hub import HfApi
        api = HfApi(token=tok)
        private_info(api)
        HF_API, HF_API_OWNED = api, True
    return HF_API


def hf_get(remote, local_dir, revision=None):
    api = hf_api()
    fn = getattr(api, "hf_hub_download", None)
    rev = {"revision": revision} if revision else {}
    if fn is None:
        from huggingface_hub import hf_hub_download
        return Path(hf_hub_download(repo_id=HF_REPO_ID, repo_type="dataset", filename=remote, local_dir=str(local_dir),
                                    force_download=True, token=globals().get("_HF_STORE_TOKEN") or hf_token(), **rev))
    return Path(fn(repo_id=HF_REPO_ID, repo_type="dataset", filename=remote, local_dir=str(local_dir), force_download=True, **rev))


def check_private():
    """저장소 정보(머리 커밋 sha 포함)를 돌려준다. 실패하면 연결과 토큰을 버려, 고친 뒤 다시 돌릴 때 새로 읽는다."""
    global HF_API, HF_API_OWNED
    try:
        return private_info(hf_api())
    except Exception as e:
        HF_API, HF_API_OWNED = None, False
        if not HF_API_INJECTED:
            globals().pop("_HF_STORE_TOKEN", None)
        if isinstance(e, NotebookStop):
            raise
        raise NotebookStop(f"허깅페이스 저장소를 읽지 못했다: {HF_REPO_ID} ({type(e).__name__}). "
                           "PC에서 준비 --보관 hf를 먼저 돌렸는지, HF_TOKEN에 이 저장소 권한이 있는지 본다") from None


def lock_alive(wf, job_id, head=None):
    """같은 머리 커밋에서 읽은 .running.lock의 expires_at(UTC epoch 초)이 아직 미래인가. 망 오류로 못 읽으면 돌고 있다고 본다."""
    tmp = Path(HF_LOCAL_ROOT) / ".locks" / uuid.uuid4().hex
    try:
        raw = hf_get(f"jobs/{wf}/{job_id}/.running.lock", tmp, head).read_text(encoding="utf-8")
    except Exception as e:
        missing = type(e).__name__ in ("EntryNotFoundError", "RemoteEntryNotFoundError") or isinstance(e, FileNotFoundError) \
            or getattr(getattr(e, "response", None), "status_code", None) == 404
        return not missing
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    try:
        value = json.loads(raw)
        return float(value.get("expires_at") or 0) > time.time()
    except (ValueError, TypeError, AttributeError):
        return False                                     # 깨진 잠금은 끊긴 것으로 본다


def waiting_jobs(files, head=None):
    """[(workflow, job_id)]. 종류는 WORKFLOWS_ORDER 차례, 같은 종류는 먼저 준비한 작업부터.

    다른 런타임이 실행 중인(유효한 잠금이 있는) 작업은 빼서 SKIPPED_LOCKED에 적는다. 저장소에 있는 작업 번호는 FOUND_JOB_IDS에 모은다.
    """
    plan = []
    SKIPPED_LOCKED.clear()
    FOUND_JOB_IDS.clear()
    for wf in WORKFLOWS_ORDER:
        if wf not in NOTEBOOK_FOR:
            raise ValueError(f"모르는 작업 종류: {wf}")
        jobs, pre = {}, f"jobs/{wf}/"
        for f in files:
            if f.startswith(pre):
                parts = f[len(pre):].split("/", 1)
                if len(parts) == 2 and JOB_NAME.fullmatch(parts[0]) and parts[0].startswith(wf + "_"):
                    jobs.setdefault(parts[0], set()).add(parts[1])
        FOUND_JOB_IDS.update(jobs)
        ids = [k for k, v in jobs.items() if "manifest.json" in v
               and ("result.json" not in v or (ALLOW_RERUN and k in ONLY_JOB_IDS))]
        if ONLY_JOB_IDS:
            ids = [k for k in ids if k in ONLY_JOB_IDS]
        for k in sorted(ids, key=lambda k: k.split("_", 1)[1]):
            if ".running.lock" in jobs[k] and lock_alive(wf, k, head):
                SKIPPED_LOCKED.append(k)
            else:
                plan.append((wf, k))
    return plan


def canonical_sha256(data):
    """HF_REPO_ID 한 줄만 자리표시자로 바꾼 바이트의 SHA-256. PC의 build_notebooks.canonical_notebook_sha256과 같은 계산이다."""
    return hashlib.sha256(REPO_LINE.sub(lambda m: REPO_PLACEHOLDER, data)).hexdigest()


class IntegrityError(RuntimeError):
    """받은 작업 노트북이 이 판에서 만든 것과 다르다."""


def load_notebook(name):
    """PC의 노트북동기화나 준비가 올려 둔 작업 노트북을 받는다. 코드를 한 줄도 돌리기 전에 해시부터 맞춘다."""
    tmp = Path(HF_LOCAL_ROOT) / ".notebooks" / uuid.uuid4().hex
    try:
        data = hf_get(f"notebooks/{name}", tmp).read_bytes()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    want = EXPECTED_NOTEBOOK_SHA256.get(name)
    if not want or canonical_sha256(data) != want:
        raise IntegrityError(f"노트북 무결성 검증 실패(해시 불일치): {name}")
    return json.loads(data.decode("utf-8"))


def job_cells(nb, job_id):
    """작업 노트북의 코드 칸. 첫 칸의 설정 줄만 이 작업에 맞게 바꾼다."""
    cells = []
    for cell in nb["cells"]:
        if cell.get("cell_type") != "code":
            continue
        src = cell["source"] if isinstance(cell["source"], str) else "".join(cell["source"])
        if "setup" in ((cell.get("metadata") or {}).get("tags") or []):
            # 다시 돌리기는 ONLY_JOB_IDS에 적은 작업에만: 저절로 고른 작업은 다른 런타임이 먼저 끝냈으면 덮지 않는다
            rerun = bool(ALLOW_RERUN and job_id in ONLY_JOB_IDS)
            for name, value in (("STORAGE", "hf"), ("HF_REPO_ID", HF_REPO_ID), ("JOB_ID", job_id), ("ALLOW_RERUN", rerun)):
                src, n = re.subn(rf"(?m)^{name} = .*$", f"{name} = {value!r}", src, count=1)
                if n != 1:
                    raise NotebookStop(f"작업 노트북 첫 칸에 {name} 설정이 없다(옛 판). PC에서 노트북동기화 --보관 hf를 돌린다")
        cells.append(src)
    return cells


def free_memory():
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:                                    # 정리가 실패해도 뒤 작업은 이어 간다
        pass


def run_job(wf, job_id, nb):
    """작업 하나를 새 이름공간에서 처음부터 끝까지 돌린다. 실패해도 다음 작업으로 넘어간다."""
    ns = {"__name__": "__main__", "HF_API": hf_api(), "_HF_STORE_TOKEN": hf_token(), "_HF_MODEL_TOKEN": _HF_MODEL_TOKEN,
          "_HF_MODEL_TOKEN_FROM_RUNNER": True}
    t0, status, note = time.time(), "error", ""
    try:
        for i, src in enumerate(job_cells(nb, job_id)):
            exec(compile(src, f"{NOTEBOOK_FOR[wf]}#{i}", "exec"), ns)
        status = (ns.get("RESULT") or {}).get("status", "error")
    except Exception as e:
        if type(e).__name__ == "NotebookStop":
            status, note = "stopped", str(e)[:300]
            if any(k in note for k in ("이미 다른 런타임이 완료한 작업", "이미 끝난 작업", "다른 런타임이 이 작업을")):
                status = "skipped"                       # 다른 런타임에 정상으로 양보했다(실패 아님)
        else:
            status, note = "error", f"{type(e).__name__}: {e}"[:300]
            traceback.print_exc()
    finally:
        if "RESULT" not in ns and callable(ns.get("release_lock")):
            try:
                ns["release_lock"]()                     # 중간에 멈췄으면 잠금을 풀어 다음 런타임이 이어받게 한다
            except Exception:
                pass
        for name in ("HF_STOP_BEAT", "hf_release"):      # 첫 칸에서 멈췄어도 원격 잠금과 심장박동은 꼭 정리한다(이미 풀었으면 아무 일 없다)
            if callable(ns.get(name)):
                try:
                    ns[name]()
                except Exception:
                    pass
        ns.clear()
        free_memory()
    return {"job_id": job_id, "workflow": wf, "status": status, "sec": round(time.time() - t0, 1), "note": note}


if STORAGE != "hf":
    raise NotebookStop("이 노트북은 허깅페이스 비공개 저장소 전용이다. 드라이브를 쓰려면 01~05 작업 노트북을 연다")
HEAD = getattr(check_private(), "sha", None)          # 목록과 잠금을 같은 머리 커밋에서 본다
PLAN = waiting_jobs(list(hf_api().list_repo_files(HF_REPO_ID, repo_type="dataset", **({"revision": HEAD} if HEAD else {}))), HEAD)
MISSING = [k for k in ONLY_JOB_IDS if k not in FOUND_JOB_IDS]
if MISSING:
    raise RuntimeError(f"지정한 작업을 저장소에서 찾지 못했다: {', '.join(MISSING)}")
SUMMARY, NOTEBOOKS = [], {}
if SKIPPED_LOCKED:
    print("다른 런타임이 실행 중이라 건너뜀:", ", ".join(SKIPPED_LOCKED), flush=True)
print(f"기다리는 작업 {len(PLAN)}개:", ", ".join(k for _, k in PLAN) or "없음", flush=True)
for wf, job_id in PLAN:
    print(f"\n===== {job_id} ({NOTEBOOK_FOR[wf]}) =====", flush=True)
    if wf not in NOTEBOOKS:
        try:
            NOTEBOOKS[wf] = load_notebook(NOTEBOOK_FOR[wf])
        except IntegrityError as e:
            NOTEBOOKS[wf] = ("integrity_failed", f"{e}. 코랩에 열어 둔 00 노트북이 옛 판이거나 저장소 노트북이 어긋났다. "
                                                 "최신 00 노트북을 다시 열거나 PC에서 노트북동기화 --보관 hf를 돌린다")
        except Exception as e:
            NOTEBOOKS[wf] = ("no_notebook", f"노트북을 못 받았다({type(e).__name__}). PC에서 노트북동기화 --보관 hf를 돌린다")
    if isinstance(NOTEBOOKS[wf], tuple):                 # 받지 못했거나 변조된 노트북은 한 줄도 돌리지 않는다
        SUMMARY.append({"job_id": job_id, "workflow": wf, "status": NOTEBOOKS[wf][0], "sec": 0.0, "note": NOTEBOOKS[wf][1]})
        continue
    SUMMARY.append(run_job(wf, job_id, NOTEBOOKS[wf]))

print("\n작업별 결과")
print(f"{'작업':<34} {'상태':<16} {'초':>8}  알림")
for row in SUMMARY:
    print(f"{row['job_id']:<34} {row['status']:<16} {row['sec']:>8}  {row['note']}")
OK = sum(row["status"] == "completed" for row in SUMMARY)
print(f"끝: 작업 {len(SUMMARY)}개 가운데 {OK}개가 완료됐다 | 다 썼으면 런타임 메뉴에서 연결을 끊는다")
if SKIPPED_LOCKED:
    print("다른 런타임이 실행 중이라 건너뛴 작업(실패 아님):", ", ".join(SKIPPED_LOCKED))
FAILED = [row for row in SUMMARY if row["status"] not in ("completed", "skipped")]      # partial도 실패로 센다. 양보(skipped)는 실패가 아니다
if FAILED:                                               # 원격 실행과 CLI가 실패(끝 코드 1)로 알 수 있게 셀을 실패로 끝낸다
    raise RuntimeError(f"실패한 작업 {len(FAILED)}건: " + ", ".join(f"{row['job_id']}({row['status']})" for row in FAILED))
'''


def _lines(text):
    return text.strip("\n").splitlines(keepends=True)


REPO_LINE_RE = re.compile(rb'"HF_REPO_ID = \\"[A-Za-z0-9._/-]*\\"')
REPO_PLACEHOLDER = b'"HF_REPO_ID = \\"-\\"'


def canonical_notebook_sha256(data):
    """노트북 바이트에서 HF_REPO_ID 한 줄만 자리표시자로 바꾼 뒤의 SHA-256. 통합 노트북의 canonical_sha256과 같은 계산이다.

    저장소 이름만 다르고 나머지가 같은 판이면 같은 값이 나온다. 그래서 --hf레포로 다른 저장소에 올려도 검증이 통한다.
    """
    return hashlib.sha256(REPO_LINE_RE.sub(lambda m: REPO_PLACEHOLDER, bytes(data))).hexdigest()


def _setting_cells(nb):
    """설정 줄이 있는 칸: setup이나 runner 표시가 붙은 칸, 없으면 첫 코드 칸."""
    code = [c for c in nb.get("cells") or [] if isinstance(c, dict) and c.get("cell_type") == "code"]
    tagged = [c for c in code if {"setup", "runner"} & set((c.get("metadata") or {}).get("tags") or [])]
    return tagged or code[:1]


def adapt_notebook_dict(nb, storage=None, hf_repo=None, strict=True, only_job_ids=None, allow_rerun=None):
    """첫 칸(과 통합 노트북의 runner 칸)의 STORAGE와 HF_REPO_ID 줄을 바꾼 새 노트북을 돌려준다. 원본은 건드리지 않는다.

    strict면 바꿀 줄이 없을 때 ColabError다. 통합 노트북은 허깅페이스 전용이라 storage="drive"를 받지 않는다.
    only_job_ids(작업 번호 목록)와 allow_rerun(bool)은 주었을 때만 통합 노트북의 ONLY_JOB_IDS = []와 ALLOW_RERUN = False 줄을
    JSON 리터럴로 바꾼다(자동실행이 메모리 사본에만 쓴다).
    """
    if storage is not None and storage not in ("hf", "drive"):
        raise ColabError('노트북 보관 설정은 "hf"나 "drive"다')
    if hf_repo is not None:
        from .hf_storage import validate_repo_id
        validate_repo_id(hf_repo)
    if only_job_ids is not None:
        if isinstance(only_job_ids, (str, bytes)):
            raise SafetyError("작업 번호 꼴이 잘못됐다(글 하나가 아니라 목록으로 준다)")
        items = list(only_job_ids)          # 제너레이터도 한 번만 꺼내 검사한 값 그대로 쓴다
        if not items:
            raise ValueError("ONLY_JOB_IDS가 비어 있다")
        if not all(isinstance(j, str) and JOB_ID_RE.fullmatch(j) for j in items):      # 끝 줄바꿈도 받지 않는다
            raise SafetyError("작업 번호 꼴이 잘못됐다")
        only_job_ids = list(dict.fromkeys(items))
    if allow_rerun is not None and not isinstance(allow_rerun, bool):
        raise ColabError("allow_rerun은 True나 False다")
    nb = json.loads(json.dumps(nb))
    cells = _setting_cells(nb)
    if storage == "drive" and any("runner" in ((c.get("metadata") or {}).get("tags") or []) for c in cells):
        raise ColabError(f"{ALL_NOTEBOOK}은 허깅페이스 전용이라 드라이브용으로 바꾸지 않는다")
    extra = []
    # 값 뒤로는 공백과 # 주석만 올 수 있게 줄 끝까지 고정한다. 「[] + [...]」나 「False or ...」 같은 변형 식을 반쪽만 바꾸지 않는다
    if only_job_ids is not None:
        extra.append(("ONLY_JOB_IDS", r"(?m)^ONLY_JOB_IDS = \[\](?=[ \t]*(?:#[^\r\n]*)?\r?$)",
                      f"ONLY_JOB_IDS = {json.dumps(only_job_ids, ensure_ascii=False)}"))
    if allow_rerun is not None:
        extra.append(("ALLOW_RERUN", r"(?m)^ALLOW_RERUN = False(?=[ \t]*(?:#[^\r\n]*)?\r?$)", f"ALLOW_RERUN = {bool(allow_rerun)!r}"))
    if extra:
        hits = {name: 0 for name, _, _ in extra}
        for cell in cells:
            src = cell["source"] if isinstance(cell["source"], str) else "".join(cell["source"])
            for name, pattern, line in extra:
                src, n = re.subn(pattern, lambda m, v=line: v, src, count=1)
                hits[name] += n
            cell["source"] = src.splitlines(keepends=True) if isinstance(cell["source"], list) else src
        missing = [name for name, n in hits.items() if not n]
        if strict and missing:
            raise ColabError(f"노트북 설정 칸에 {', '.join(missing)} 줄이 없다(통합 노트북 옛 판이거나 직접 고친 노트북). 노트북빌드를 다시 돌린다")
    found = {"STORAGE": 0, "HF_REPO_ID": 0}
    for cell in cells:
        src = cell["source"] if isinstance(cell["source"], str) else "".join(cell["source"])
        for name, value in (("STORAGE", storage), ("HF_REPO_ID", hf_repo)):
            if value is None:
                continue
            src, n = re.subn(rf'(?m)^({name} = )"[^"\n]*"', lambda m, v=value: m.group(1) + json.dumps(v), src, count=1)
            found[name] += n
        cell["source"] = src.splitlines(keepends=True) if isinstance(cell["source"], list) else src
    for name, value in (("STORAGE", storage), ("HF_REPO_ID", hf_repo)):
        if strict and value is not None and not found[name]:
            raise ColabError(f"노트북 첫 칸에 {name} 줄이 없다(옛 판이거나 직접 고친 노트북). 노트북빌드를 다시 돌린다")
    return nb


def adapt_notebook_bytes(data, storage=None, hf_repo=None, strict=True):
    """노트북 바이트를 받아 설정 줄을 바꾸고, 빌드와 같은 정규화된 JSON(LF 줄끝) 바이트를 돌려준다."""
    try:
        nb = json.loads(bytes(data).decode("utf-8-sig"))
    except ValueError:
        raise ColabError("노트북 JSON이 깨졌다") from None
    if not isinstance(nb, dict):
        raise ColabError("노트북이 객체가 아니다")
    return notebook_bytes(adapt_notebook_dict(nb, storage, hf_repo, strict))


def build_notebook(name):
    if name == ALL_NOTEBOOK:
        slug = "all"
        mapping = "{" + ", ".join(f"{s!r}: {n!r}" for n, (s, _) in sorted(NOTEBOOKS.items(), key=lambda x: x[1][0])) + "}"
        hashes = "{" + ", ".join(f"{n!r}: {canonical_notebook_sha256(notebook_bytes(build_notebook(n)))!r}" for n in sorted(NOTEBOOKS)) + "}"
        parts = [("markdown", ALL_INTRO), ("runner", ALL_RUNNER.replace("@@HF_REPO@@", DEFAULT_HF_REPO).replace("@@NOTEBOOK_FOR@@", mapping)
                                                    .replace("@@NOTEBOOK_SHA@@", hashes))]
    else:
        slug, body = NOTEBOOKS[name]
        setup = SETUP.replace("@@DRIVE_ROOT@@", COLAB_DRIVE_ROOT).replace("@@WORKFLOW@@", slug).replace("@@HF_REPO@@", DEFAULT_HF_REPO)
        parts = [("markdown", INTRO[name]), ("setup", setup), ("deps", DEPS.replace("@@PACKAGES@@", PACKAGES[slug])), *body, ("finalize", FINALIZE)]
    cells = []
    for i, (tag, src) in enumerate(parts):
        cell = {"id": f"{slug}-{i:02d}", "metadata": {"tags": [tag]}, "source": _lines(src)}
        if tag == "markdown":
            cell["cell_type"] = "markdown"
        else:
            cell.update(cell_type="code", execution_count=None, outputs=[])
        cells.append(cell)
    return {"cells": cells, "metadata": {"accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": []},
                                         "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                                         "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 5}


def notebook_bytes(nb):
    return (json.dumps(nb, ensure_ascii=False, indent=1, sort_keys=True) + "\n").encode("utf-8")


def _writes_result(src):
    """이 코드가 finalize를 부르고, 그 안에서 result.json을 제자리에 놓는가. 주석이나 설명 글은 세지 않는다."""
    try:
        body = ast.parse(src).body
    except (SyntaxError, ValueError, RecursionError):
        return False
    fn = next((n for n in body if isinstance(n, ast.FunctionDef) and n.name == "finalize"), None)
    if fn is None:
        return False
    plain = [n for n in body if not isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
    called = any(isinstance(x, ast.Call) and isinstance(x.func, ast.Name) and x.func.id == "finalize" for n in plain for x in ast.walk(n))
    placed = any(isinstance(x, ast.Call) and isinstance(x.func, ast.Attribute) and x.func.attr == "replace" and len(x.args) == 2
                 and any(isinstance(y, ast.Constant) and y.value == "result.json" for y in ast.walk(x.args[1])) for x in ast.walk(fn))
    return called and placed


def validate_notebook(nb, require_result=True):
    """nbformat 4.5 꼴과 파이썬 문법을 본다. 문제 목록을 돌려준다. 통합 노트북은 결과를 작업 노트북이 쓰므로 require_result=False다."""
    if not isinstance(nb, dict):
        return ["노트북이 객체가 아니다"]
    bad, seen = [], set()
    if nb.get("nbformat") != 4 or nb.get("nbformat_minor") != 5 or not isinstance(nb.get("metadata"), dict):
        bad.append("nbformat 4.5가 아니다")
    cells = nb.get("cells")
    if not isinstance(cells, list) or not cells:
        return bad + ["셀이 없다"]
    for i, cell in enumerate(cells):
        if not isinstance(cell, dict):
            bad.append(f"셀 {i}: 객체가 아니다")
            continue
        cid, kind = cell.get("id"), cell.get("cell_type")
        if not isinstance(cid, str) or not cid or cid in seen:
            bad.append(f"셀 {i}: id가 없거나 겹친다")
        if isinstance(cid, str):
            seen.add(cid)
        src = cell.get("source")
        if not (isinstance(src, str) or isinstance(src, list) and all(isinstance(x, str) for x in src)):
            bad.append(f"셀 {i}: source 꼴이 다르다")
            continue
        src = src if isinstance(src, str) else "".join(src)
        if not isinstance(cell.get("metadata"), dict):
            bad.append(f"셀 {i}: metadata가 없다")
        if kind == "code":
            if cell.get("outputs") != [] or cell.get("execution_count") is not None:
                bad.append(f"셀 {i}: 실행 흔적이 남아 있다")
            try:
                ast.parse(src)
                compile(src, "<cell>", "exec")       # 바깥의 return처럼 구문 나무에는 들어가도 돌릴 수 없는 것을 잡는다
            except SyntaxError as e:
                bad.append(f"셀 {i}: 문법 오류 {e.lineno}줄 {e.msg}")
            except (ValueError, RecursionError) as e:
                bad.append(f"셀 {i}: 컴파일할 수 없다({type(e).__name__})")
        elif kind != "markdown":
            bad.append(f"셀 {i}: 모르는 셀 종류 {kind}")
    if not isinstance(cells[0], dict) or cells[0].get("cell_type") != "markdown":
        bad.append("첫 셀은 설명이어야 한다")
    last = cells[-1].get("source") if isinstance(cells[-1], dict) else None
    last = last if isinstance(last, str) else "".join(x for x in last if isinstance(x, str)) if isinstance(last, list) else ""
    if not isinstance(cells[-1], dict) or cells[-1].get("cell_type") != "code" or (require_result and not _writes_result(last)):
        bad.append("마지막 셀이 result.json을 쓰지 않는다")
    return bad


def build_all(out_dir=None, check_only=False):
    """만들거나(check_only=False), 디스크의 노트북이 지금 원고와 바이트까지 같은지 본다."""
    out_dir = Path(out_dir or OUT_DIR)
    report = []
    for name in [*NOTEBOOKS, ALL_NOTEBOOK]:
        nb, need = build_notebook(name), name != ALL_NOTEBOOK
        data, bad, path = notebook_bytes(nb), validate_notebook(nb, need), out_dir / name
        try:
            check_public_text(data.decode("utf-8"), name, code=True)      # 공개 저장소와 허깅페이스에 올라가도 되는 글인가
        except SafetyError as e:
            bad.append(str(e))
        if check_only:
            if not path.exists():
                bad.append("파일이 없다")
            else:
                disk = path.read_bytes()
                try:
                    bad += validate_notebook(json.loads(disk.decode("utf-8")), need)
                except ValueError:
                    bad.append("JSON이 깨졌다")
                if disk != data and disk.replace(b"\r\n", b"\n") == data:
                    bad.append("줄끝이 LF가 아니다(CRLF). 노트북빌드를 다시 돌린다")
                elif disk != data:
                    bad.append("원고와 다르다. 노트북빌드를 다시 돌린다")
        elif not bad:
            atomic_write_bytes(path, data)
        report.append({"notebook": name, "cells": len(nb["cells"]), "problems": sorted(set(bad))})
    if any(r["problems"] for r in report) and not check_only:
        raise ColabError("노트북 검사에 걸렸다: " + json.dumps(report, ensure_ascii=False))
    return report
