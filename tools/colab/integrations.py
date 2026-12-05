"""코랩 결과를 SYNK의 세 흐름에 잇는 다리: 오리진 기획, synkbrief 라디오 회차 폴더, 영상 편 폴더.

  오리진반영  5번 패턴분석 결과(insights.json)를 기획이 30초 안에 읽는 한 쪽 요약(latest.md, latest.json)으로 바꾼다.
  라디오준비  회차 폴더(episode_state.json, chapters.json, brief.json, glossary.json)를 읽어 1번 작업을 드라이브에 놓는다.
  라디오적용  1번 결과를 코너별 Scribe v2 호환 받아쓰기(transcripts/)와 colab_post/ 보관본으로 들인다.
  편준비      편 폴더의 대표 영상과 컷표 경계로 3번 자동검수나 2번 후반공방 작업을 놓는다.
  검수적용    3번 결과를 게시/코랩검수/로 들인다. 영상 지문과 맞는 낱말 시각만 최종본검사에 넘길 수 있다고 알린다.

적용하는 명령은 모두 --실행이 없으면 아무것도 쓰지 않고 미리 보기만 돌려준다.
기존 라디오 제작기와 최종본검사 코드는 건드리지 않고, 그 파일 꼴만 맞춘다.
"""
import datetime
import hashlib
import ipaddress
import json
import math
import os
import re
import shutil
import unicodedata
import urllib.parse
import uuid
from pathlib import Path

from . import common as c
from . import job_specs as j

ORIGIN_SCHEMA = "synk-origin-colab-pattern/v1"
ORIGIN_NOTE = "이 요약은 참고 곁자료이며 RSI 근거 관문의 외부 출처 요건을 대신하지 않는다"
# tools/라디오제작/lib/허깅페이스연동.mjs의 PRIVATE_WORDS와 같은 목록. 이 낱말이 든 회차는 밖으로 보내지 않는다.
PRIVATE_WORDS = ("yuho", "유호", "학생", "student", "고객", "customer", "녹음", "실사", "실존")
# tools/라디오제작/lib/자막.mjs의 SCRIBE_SETTINGS와 칸 차례가 같다. model_id만 달라 scribe_v2 캐시와 섞이지 않는다.
SCRIBE_SETTINGS = {"model_id": "scribe_v2", "language_code": "kor", "diarize": True, "num_speakers": 2, "timestamps_granularity": "word"}
COLAB_SETTINGS = {"model_id": "colab_whisper_diarize", "language_code": "kor", "diarize": True, "num_speakers": 2, "timestamps_granularity": "word"}
RADIO_POST_FILES = ("transcript_merged.json", "fact_mismatch.json", "shorts_candidates.json", "waveform.json")
SUBTITLE_RE = re.compile(r"subtitles-[A-Za-z0-9\-]+\.srt")
HEX64 = re.compile(r"^[0-9a-f]{64}$")
QA_DIR = ("게시", "코랩검수")
SKIP_DIRS = {".git", "__pycache__", "node_modules"}
# 공용 검사가 놓치는 해외 전화번호 꼴. 날짜(2026-12-04, 2026.12.04), 시각(21:53:36), 소수, 버전(3.13.15)은 자릿수 묶음이 달라 걸리지 않는다.
EXTRA_PHONE_RES = (
    # 북미: 415-555-0132, 415.555.0132, 415 555 0132, 앞에 국가 번호 1을 붙인 1-415-555-0132
    re.compile(r"(?<![\d.\-])(?:1[-. ])?\d{3}[-. ]\d{3}[-. ]\d{4}(?![\d.\-])"),
    # 영국과 유럽처럼 0으로 시작하는 지역 번호를 띄어 쓴 꼴: 020 7946 0958, 020-7946-0958, 0117 496 0123, 03 1234 5678
    re.compile(r"(?<![\d.\-])0\d{1,3}[-. ]\d{3,4}[-. ]\d{4}(?![\d.\-])"),
    # 국가 번호를 붙여 띄어 쓴 국제 번호: +33 1 23 45 67 89, +44 20 7946 0958. 숫자가 모두 9~15자리일 때만 센다.
    re.compile(r"(?<![\d.\-])\+\d{1,3}(?:[-. ]\d{1,4}){3,5}(?![\d.\-])"),
)
INTL_PHONE_DIGITS = (9, 15)
# PowerShell 파서가 작은따옴표로 읽는 글자. ASCII 작은따옴표와 곡선 작은따옴표 넷.
PS_SINGLE_QUOTES = ("'", "‘", "’", "‚", "‛")
QA_META = "colab_qa_import_meta.json"
QA_META_SCHEMA = "synk-qa-colab-import/v1"
# tools/라디오제작/lib/브리프.mjs의 HOST_RE, COMMUNITY_DOMAINS와 같다. 브리프 사실은 같은 출처 기준으로 거른다.
HOST_RE = re.compile(r"^(?=.{1,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.?$", re.I)
URL_SHAPE_RE = re.compile(r"^https?://[^\s/?#]\S*$", re.I)
COMMUNITY_DOMAINS = ("reddit.com", "redd.it", "x.com", "twitter.com", "threads.net", "threads.com", "youtube.com", "youtu.be", "tiktok.com",
                     "instagram.com", "facebook.com", "dcinside.com", "fmkorea.com", "clien.net", "blind.com", "teamblind.com", "news.ycombinator.com")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


# ── 경로 ───────────────────────────────────────────────────────────────

def shared_repo(root=None):
    """연결 워크트리(운영 사본 등)면 메인 작업본, 아니면 받은 폴더. tools/허깅페이스자동.py의 공용작업본과 같은 방식."""
    root = Path(root or c.REPO_ROOT)
    git = root / ".git"
    try:
        if not git.is_file():
            return root
        m = re.match(r"gitdir:\s*(.+)", git.read_text(encoding="utf-8").strip())
        if not m:
            return root
        mine = (root / m.group(1).strip()).resolve()
        common_dir = (mine / (mine / "commondir").read_text(encoding="utf-8").strip()).resolve()
        return common_dir.parent if common_dir.name.lower() == ".git" else root
    except OSError:
        return root


def default_origin_dir():
    override = os.environ.get("SYNK_ORIGIN_COLAB_DIR")
    if override:
        return Path(override), None
    base = shared_repo()
    return base / ".tmp" / "오리진" / "코랩패턴", base


def _no_dotdot(raw, what):
    raw = str(raw)
    if not raw.strip() or "\0" in raw:
        raise c.SafetyError(f"{what} 경로가 비었다")
    if ".." in c._components(raw):
        raise c.SafetyError(f"{what}에 상위 경로(..)를 쓸 수 없다")
    return Path(os.path.abspath(raw))


def _no_links(path, what):
    for part in [path, *path.parents]:
        if c.is_link(part):
            raise c.SafetyError(f"{what}이 링크나 정션을 거친다. 실제 경로를 준다: {part.name}")


def _no_protected(path, what):
    if c._protected_hit(path) or c._protected_hit(os.path.realpath(path)):
        raise c.SafetyError(f"보호 폴더는 {what}로 쓰지 않는다")


def resolve_dir(raw, what):
    """읽고 쓸 폴더. 상위 경로, 링크와 정션, 보호 폴더를 막는다."""
    path = _no_dotdot(raw, what)
    _no_links(path, what)
    _no_protected(path, what)
    if not path.is_dir():
        raise c.ColabError(f"{what}가 없다: {path.name}")
    return path


def inside(base, *parts, what="파일"):
    """base 안의 자리. 한 칸씩 링크를 보고, 실제 자리가 base 밖이면 막는다."""
    cur = Path(base)
    for part in parts:
        if part in ("", ".", "..") or "/" in part or "\\" in part:
            raise c.SafetyError(f"{what} 경로가 폴더 밖으로 나간다")
        cur = cur / part
        if c.is_link(cur):
            raise c.SafetyError(f"{what} 경로에 링크나 정션이 있다: {part}")
    try:
        Path(os.path.realpath(cur)).relative_to(Path(os.path.realpath(base)))
    except ValueError:
        raise c.SafetyError(f"{what}이 폴더 밖을 가리킨다") from None
    return cur


def inside_rel(base, rel, what="파일"):
    """회차 기록에 적힌 상대 경로(corners/corner_01.wav)를 base 안의 자리로 바꾼다."""
    if not isinstance(rel, str):
        raise c.ColabError(f"{what} 경로가 글자가 아니다")
    try:
        parts = c.safe_relative(rel)
    except c.SafetyError:
        raise c.SafetyError(f"{what} 경로가 폴더 밖으로 나가거나 절대경로다") from None
    return inside(base, *parts, what=what)


def private_hit(path):
    """학생, 고객, 녹음 같은 개인 자료 낱말이나 금지 이름이 경로(실제 경로 포함)에 있으면 그 낱말."""
    for form in (os.path.abspath(path), os.path.realpath(path)):
        hit = c.forbidden_hit(form)
        if hit:
            return hit
        text = unicodedata.normalize("NFC", str(form)).casefold()
        for word in PRIVATE_WORDS:
            if word in text:
                return word
    return None


def read_json_in(base, *parts, what=None, default=None):
    path = inside(base, *parts, what=what or parts[-1])
    if not path.exists():
        return default
    if not path.is_file():
        raise c.ColabError(f"{parts[-1]}이 파일이 아니다")
    try:
        return c.read_json(path)
    except (ValueError, OSError) as e:
        raise c.ColabError(f"{parts[-1]}을 못 읽었다({type(e).__name__})") from None


def _finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _num_text(v):
    """숫자나 숫자 글자를 float로. 아니면 None."""
    if _finite(v):
        return float(v)
    if isinstance(v, str) and v.strip():
        try:
            x = float(v)
        except ValueError:
            return None
        return x if math.isfinite(x) else None
    return None


# ── 코랩 결과 읽기 ─────────────────────────────────────────────────────

def load_outputs(ref, slug, required=(), storage=None, hf_repo=None):
    """job_id나 드라이브 작업 폴더면 해시까지 검증하고, 이미 회수한 폴더면 링크와 탈출만 막고 읽는다.

    job_id가 드라이브에 없고 보관 설정이 hf(또는 auto)면 비공개 허깅페이스 저장소에서 받아 똑같이 검증한다.

    files는 outputs/ 아래 상대 경로(빗금) → 실제 파일이다.
    """
    text = str(ref)
    p = Path(text)
    drive = bool(j.JOB_RE.match(text)) or (".." not in c._components(text) and p.is_dir()
                                           and (p / "manifest.json").exists() and (p / "result.json").exists())
    if drive:
        job = j.find_job(text, storage=storage, hf_repo=hf_repo)
        manifest, result, items = j.verify_result(job)
        j._check_job_id(text, job, manifest)
        if manifest["workflow"] != slug:
            raise c.ColabError(f"{c.SLUG_TO_WORKFLOW.get(slug, slug)} 결과가 아니다({manifest['workflow']})")
        files = {"/".join(parts): src for src, parts, _ in items}
        out = {"job_id": manifest["job_id"], "status": result["status"], "verified": True, "source": j.job_source(job),
               "files": files, "manifest": manifest, "sha256": {"/".join(parts): d for _, parts, d in items}}
    else:
        folder = resolve_dir(text, "회수 폴더")
        real, files = Path(os.path.realpath(folder)), {}
        for root, dirs, names in os.walk(folder):
            for name in dirs + names:
                child = Path(root) / name
                if c.is_link(child):
                    raise c.SafetyError(f"회수 폴더 안에 링크나 정션이 있다: {name}")
            for name in names:
                child = Path(root) / name
                try:
                    rel = Path(os.path.realpath(child)).relative_to(real)
                except ValueError:
                    raise c.SafetyError("회수 폴더 밖을 가리키는 파일이 있다") from None
                files[rel.as_posix()] = child
        out = {"job_id": folder.name if j.JOB_RE.match(folder.name) else None, "status": "recovered", "verified": False,
               "source": "local", "files": files, "manifest": None, "sha256": {}}
    missing = [n for n in required if n not in out["files"]]
    if missing:
        raise c.ColabError(f"코랩 결과에 꼭 있어야 할 파일이 없다: {', '.join(missing)}")
    return out


def _read_output_json(files, name):
    try:
        return c.read_json(files[name])
    except (ValueError, OSError) as e:
        raise c.ColabError(f"{name}을 못 읽었다({type(e).__name__})") from None


def _read_verified_bytes(r, name):
    """결과 파일을 한 번만 읽어 (바이트, 해시). 드라이브 작업이면 검증 때 잰 해시와 같아야 한다."""
    try:
        data = r["files"][name].read_bytes()
    except OSError as e:
        raise c.ColabError(f"{name}을 못 읽었다({type(e).__name__})") from None
    digest = c.sha256_bytes(data)
    if r["verified"] and r["sha256"].get(name) != digest:
        raise c.ColabError(f"{name}이 검증한 뒤 바뀌었다")
    return data, digest


def _json_bytes(data, name):
    try:
        return json.loads(data.decode("utf-8-sig"))
    except (ValueError, UnicodeError) as e:
        raise c.ColabError(f"{name}을 못 읽었다({type(e).__name__})") from None


def _check_conflicts(targets, overwrite):
    """(쓸 곳, 무엇) 목록. 폴더 자리이거나 이미 있으면 덮어쓰기 허락이 있어야 한다."""
    conflicts = []
    for dst, rel in targets:
        if dst.is_dir():
            raise c.ColabError(f"같은 이름의 폴더가 있다: {rel}")
        if dst.exists():
            conflicts.append(rel)
    return conflicts


def _side(dst, kind):
    return dst.with_name(f".{dst.name}.{os.getpid()}.{uuid.uuid4().hex[:6]}.{kind}")


def _exclusive_copy(tmp, s, placed):
    """하드링크 없이 dst를 새로 만든다(O_CREAT|O_EXCL). 이미 있으면 덮지 않고 멈춘다. 만든 자리는 placed에 올려 실패 때 지운다."""
    flags = os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0)
    try:
        fd = os.open(s["dst"], flags, 0o600)
    except FileExistsError:
        raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {s['rel']}") from None
    placed.append(s["dst"])
    try:
        out_f = os.fdopen(fd, "wb")
    except BaseException:
        os.close(fd)
        raise
    with out_f, open(tmp, "rb") as in_f:
        shutil.copyfileobj(in_f, out_f, 1 << 20)
        out_f.flush()
        os.fsync(out_f.fileno())


def _lock_paths(lock_dir):
    """적용 대상 폴더마다 하나인 잠금 파일과 그 옆의 커밋 저널."""
    lock_path = c.state_dir() / "적용잠금" / f"{c.sha256_bytes(os.path.realpath(lock_dir).encode('utf-8'))[:16]}.lock"
    return lock_path, lock_path.with_suffix(".journal.json")


def _write_journal(path, record):
    """저널을 옆 파일에 쓰고 fsync한 뒤 한 번에 바꿔 끼운다. 어느 순간 꺼져도 저널은 옛 판이나 새 판 하나다."""
    part = path.with_name(f"{path.name}.{os.getpid()}.{uuid.uuid4().hex[:6]}.part")
    try:
        with open(part, "wb") as f:
            f.write((json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
            f.flush()
            os.fsync(f.fileno())
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)


def _side_file(value):
    """저널에 적힌 임시본이나 복사본 경로. 우리가 지은 꼴(.이름.pid.xxxxxx.tmp/.bak)이 아니면 None이라 지우지 않는다."""
    if not isinstance(value, str) or not value:
        return None
    p = Path(value)
    return p if p.name.startswith(".") and p.suffix in (".tmp", ".bak") else None


def _is_ours(dst, sha, size, tmp):
    """끊긴 적용이 만든 파일인가. 비었거나, 기대한 바이트와 같거나, 임시본의 앞부분(쓰다 끊긴 복사)이면 참."""
    try:
        st = dst.stat()
    except OSError:
        return False
    if not dst.is_file():
        return False
    if st.st_size == 0:
        return True
    if type(size) is int and st.st_size == size and isinstance(sha, str) and c.sha256_file(dst) == sha:
        return True
    if tmp is not None and tmp.is_file() and st.st_size <= tmp.stat().st_size:
        with open(dst, "rb") as a, open(tmp, "rb") as b:
            while True:
                x = a.read(1 << 20)
                if not x:
                    return True
                if b.read(len(x)) != x:
                    return False
    return False


def _file_sha(p):
    """일반 파일이면 sha256, 아니거나 못 읽으면 None."""
    try:
        return c.sha256_file(p) if p.is_file() and not c.is_link(p) else None
    except OSError:
        return None


def _recover_journal(journal_path):
    """앞선 적용이 커밋 도중 강제로 끊겼으면(저널이 남았으면) 그 적용 전 상태로 되돌린다. 잠금 안에서만 부른다.

    되돌렸으면 저널의 단계(staging, creating, replacing)를, 저널이 없으면 None을 돌려준다.
    """
    if not journal_path.exists():
        return None
    try:
        rec = c.read_json(journal_path)
    except (ValueError, OSError) as e:
        raise c.ColabError(f"끊긴 적용의 커밋 저널을 못 읽었다({type(e).__name__}). 쓸 폴더를 확인한 뒤 저널을 지운다: {journal_path}") from None
    if not isinstance(rec, dict) or rec.get("schema") != 1 or not isinstance(rec.get("items"), list):
        raise c.ColabError(f"끊긴 적용의 커밋 저널 꼴이 다르다. 쓸 폴더를 확인한 뒤 저널을 지운다: {journal_path}")
    items = [x for x in rec["items"] if isinstance(x, dict)]
    removes = [x for x in rec.get("removes") or [] if isinstance(x, dict)]
    state, mode = rec.get("state"), rec.get("mode")
    path = lambda v: Path(v) if isinstance(v, str) and v else None
    if mode == "overwrite" and state == "replacing":
        # 옛 파일은 복사본으로, 원래 없던 자리는 끊긴 적용이 만든 것일 때만 지워 적용 전으로 돌린다.
        # 저널에 옛 지문과 새 지문이 있으면, 지금 파일이 둘 가운데 하나일 때만 손댄다. 끊긴 뒤 사람이 고친 파일은 그대로 둔다.
        for it in items:
            dst, bak = path(it.get("dst")), _side_file(it.get("bak"))
            if dst is None:
                continue
            hashed = "old_sha256" in it or "new_sha256" in it
            new_sha = it.get("new_sha256") or it.get("sha256")
            if it.get("existed"):
                if bak is not None and bak.exists():
                    if hashed and dst.exists() and _file_sha(dst) not in {x for x in (it.get("old_sha256"), new_sha) if x}:
                        continue          # 사람이 고친 파일. 복사본은 아래에서 치운다
                    os.replace(bak, dst)
            elif hashed:
                if isinstance(new_sha, str) and dst.exists() and _file_sha(dst) == new_sha:
                    dst.unlink()
            elif _is_ours(dst, it.get("sha256"), it.get("size"), _side_file(it.get("tmp"))):
                dst.unlink()
        for it in removes:
            dst, bak = path(it.get("dst")), _side_file(it.get("bak"))
            if dst is not None and bak is not None and bak.exists():
                if "old_sha256" in it and dst.exists() and _file_sha(dst) != it.get("old_sha256"):
                    continue              # 지운 자리에 사람이 새로 둔 파일
                os.replace(bak, dst)
    elif mode == "create" and state == "creating":
        # 덮어쓰지 않는 적용은 저널을 쓰기 전에 모든 자리가 비어 있음을 잠금 안에서 확인했다. 남은 것은 끊긴 적용이 만든 빈 파일이나 반쪽 파일이다.
        for it in items:
            dst = path(it.get("dst"))
            if dst is not None and _is_ours(dst, it.get("sha256"), it.get("size"), _side_file(it.get("tmp"))):
                dst.unlink()
    for it in items + removes:
        for k in ("tmp", "bak"):
            p = _side_file(it.get(k))
            if p is not None:
                p.unlink(missing_ok=True)
    journal_path.unlink()
    return state if isinstance(state, str) else "unknown"


def _recover_pending(lock_dir):
    """적용하기 전에 잠금을 잡고 끊긴 적용을 되돌린다. 되돌린 단계나 None."""
    lock_path, journal_path = _lock_paths(lock_dir)
    if not journal_path.exists():
        return None
    with c.FileLock(lock_path):
        return _recover_journal(journal_path)


def _pending_journal(lock_dir):
    """미리 보기용. 상태 폴더를 만들지 않고 읽기만 해서 끊긴 적용의 저널이 남았는지 본다."""
    override = os.environ.get("SYNK_COLAB_STATE")
    base = Path(override) if override else (
        Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "synk" / "코랩")
    lock_parent = base / "적용잠금"
    if not lock_parent.is_dir():
        return False
    name = f"{c.sha256_bytes(os.path.realpath(lock_dir).encode('utf-8'))[:16]}.journal.json"
    return (lock_parent / name).exists()


def _commit_files(lock_dir, specs, overwrite=False, remove_if_overwrite=()):
    """여러 파일을 한꺼번에 놓는다. 다 놓거나 하나도 바꾸지 않는다. 프로세스가 강제로 끊겨도 다음 적용이 되돌린다.

    specs: [{"dst", "rel", "data"}] 또는 [{"dst", "rel", "src", "expected_sha256"}].
    remove_if_overwrite: (경로, 표시이름) 목록이거나 잠금 안에서 그 목록을 돌려주는 함수.
    잠금을 잡으면 먼저 남은 커밋 저널로 끊긴 적용을 되돌린다. 그다음 모두 임시 파일로 쓰고 해시를 맞추고(덮어쓸 때는
    옛 파일의 복사본도 만들고), 최종 자리를 건드리기 직전에 저널(어디에 무엇을 놓고 무엇으로 되돌릴지)을 fsync해 둔다.
    덮어쓰지 않을 때는 os.link로 배타적으로 만들고, 하드링크가 안 되는 볼륨에서는 O_CREAT|O_EXCL로 만들어 남의 파일을
    덮지 않는다. 덮어쓸 때는 새 파일을 원자적으로 바꿔 끼운 뒤 옛 관리 파일을 지운다. 저널을 지우는 순간이 확정이다.
    실패하면 그 자리에서 되돌리고, 되돌리기마저 실패하면 저널을 남겨 다음 적용이 되돌린다.
    지운 옛 파일(remove_if_overwrite)의 표시 이름 목록을 돌려준다.
    """
    lock_path, journal_path = _lock_paths(lock_dir)
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    dsts = {os.path.normcase(os.path.abspath(s["dst"])) for s in specs}
    with c.FileLock(lock_path):
        _recover_journal(journal_path)
        raw_removes = remove_if_overwrite() if callable(remove_if_overwrite) else remove_if_overwrite
        removes = [(Path(p), rel) for p, rel in raw_removes if os.path.normcase(os.path.abspath(p)) not in dsts]
        for dst, rel in [(s["dst"], s["rel"]) for s in specs] + removes:
            dst.parent.mkdir(parents=True, exist_ok=True)
            _no_links(dst.parent, "쓸 폴더")
            if c.is_link(dst):
                raise c.SafetyError(f"쓸 자리가 링크나 정션이다: {rel}")
            if dst.is_dir():
                raise c.ColabError(f"같은 이름의 폴더가 있다: {rel}")
        if not overwrite:
            hit = [s["rel"] for s in specs if s["dst"].exists()] + [rel for p, rel in removes if p.exists()]
            if hit:
                raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {', '.join(hit)}")
        # 임시본과 복사본 이름은 미리 지어 저널에 올린다. 어디서 끊겨도 반쪽 파일까지 찾아 치울 수 있다.
        items = [{"spec": s, "dst": s["dst"], "rel": s["rel"], "tmp": _side(s["dst"], "tmp"), "bak": None, "existed": False,
                  "sha256": None, "size": None, "old_sha256": None} for s in specs]
        gone = [{"dst": p, "rel": rel, "bak": None, "old_sha256": None} for p, rel in removes if p.exists()] if overwrite else []
        if overwrite:
            for it in items:
                if it["dst"].exists():
                    it["existed"], it["bak"] = True, _side(it["dst"], "bak")
            for it in gone:
                it["bak"] = _side(it["dst"], "bak")

        def journal(state):
            rec = {"schema": 1, "mode": "overwrite" if overwrite else "create", "state": state, "lock_dir": str(lock_dir), "written_at": c.now_iso(),
                   "items": [{"dst": str(it["dst"]), "rel": it["rel"], "tmp": str(it["tmp"]), "bak": str(it["bak"]) if it["bak"] else None,
                              "existed": it["existed"], "sha256": it["sha256"], "size": it["size"]} for it in items]}
            if overwrite:
                # 되돌릴 때 끊긴 뒤 사람이 고친 파일을 가려내려고 옛 지문과 새 지문을 함께 적는다.
                for x, it in zip(rec["items"], items):
                    x["old_sha256"], x["new_sha256"] = it["old_sha256"], it["sha256"]
                rec["removes"] = [{"dst": str(it["dst"]), "rel": it["rel"], "bak": str(it["bak"]), "old_sha256": it["old_sha256"]} for it in gone]
            _write_journal(journal_path, rec)

        phase, placed, removed = "staging", [], []
        try:
            journal("staging")
            # 1단계: 임시 파일에 모두 쓰고 해시를 맞춘다. 덮어쓸 때는 옛 파일의 복사본도 만든다. 최종 자리는 아직 하나도 건드리지 않는다.
            for it in items:
                s, tmp = it["spec"], it["tmp"]
                if "data" in s:
                    with open(tmp, "wb") as f:
                        f.write(s["data"])
                        f.flush()
                        os.fsync(f.fileno())
                    it["sha256"], it["size"] = c.sha256_bytes(s["data"]), len(s["data"])
                else:
                    shutil.copyfile(s["src"], tmp)
                    if c.sha256_file(tmp) != s["expected_sha256"]:
                        raise c.ColabError(f"복사하는 동안 파일이 바뀌었다: {s['rel']}")
                    it["sha256"], it["size"] = s["expected_sha256"], tmp.stat().st_size
            for it in items + gone:
                if it["bak"]:
                    # 복사본 이름은 이미 저널과 목록에 있어, 디스크가 차서 반쪽만 써도 아래 finally와 다음 적용이 지운다.
                    shutil.copy2(it["dst"], it["bak"])
                    it["old_sha256"] = c.sha256_file(it["bak"])
            # 2단계: 최종 자리를 건드리기 직전에 되돌릴 방법을 저널에 확정해 둔다.
            phase = "replacing" if overwrite else "creating"
            journal(phase)
            if not overwrite:
                for it in items:
                    s = {"dst": it["dst"], "rel": it["rel"]}
                    try:
                        os.link(it["tmp"], it["dst"])
                    except FileExistsError:
                        raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {it['rel']}") from None
                    except (NotImplementedError, OSError):
                        # 하드링크가 안 되는 볼륨. 바꿔 끼우기로 물러서면 그사이 생긴 남의 파일을 덮으니 커널 배타 생성으로만 쓴다.
                        _exclusive_copy(it["tmp"], s, placed)
                        continue
                    placed.append(it["dst"])
            else:
                for it in items:
                    os.replace(it["tmp"], it["dst"])
                    if not it["existed"]:
                        placed.append(it["dst"])
                # 새 파일을 모두 놓은 뒤에야 이번 결과에 없는 옛 관리 파일을 지운다.
                for it in gone:
                    if it["dst"].exists():
                        it["dst"].unlink()
                        removed.append(it["rel"])
            journal_path.unlink()             # 확정. 이 뒤로는 끊겨도 새 판이 남는다.
            phase = "done"
        except BaseException:
            if phase in ("creating", "replacing"):
                ok = True
                for p in reversed(placed):
                    try:
                        p.unlink(missing_ok=True)
                    except OSError:
                        ok = False
                for it in reversed(items + gone):
                    if it["bak"] and it["bak"].exists():
                        try:
                            os.replace(it["bak"], it["dst"])
                        except OSError:
                            ok = False
                if ok:
                    journal_path.unlink(missing_ok=True)
            else:
                journal_path.unlink(missing_ok=True)
            raise
        finally:
            # 되돌리기가 끝났거나 확정된 뒤에만 곁 파일을 치운다. 저널이 남았으면 다음 적용이 그 복사본으로 되돌린다.
            if not journal_path.exists():
                for it in items + gone:
                    for p in (it.get("tmp"), it["bak"]):
                        if p is not None:
                            try:
                                p.unlink(missing_ok=True)
                            except OSError:
                                pass
    return removed


def _log_usage(record):
    """사용기록을 남긴다. 결과 파일은 이미 놓였으니 기록에 실패해도 적용을 실패로 뒤집지 않고 경고 글만 돌려준다."""
    try:
        c.append_usage(record)
        return None
    except (c.ColabError, OSError) as e:
        return f"사용기록 저장 건너뜀: {e}"


# ── 1. 오리진 기획 ─────────────────────────────────────────────────────

CLUSTER_NUMS = ("posts", "size", "multiple_median", "views_median", "early_retention_3s_median", "completion_median", "top_verdict_share")


def _cluster_row(cl):
    keep = ("cluster",) + CLUSTER_NUMS
    row = {k: cl.get(k) for k in keep if k in cl}
    row["examples"] = [x for x in (cl.get("examples") or []) if isinstance(x, str)][:3] if isinstance(cl.get("examples"), list) else []
    row["brands"] = [x for x in (cl.get("brands") or []) if isinstance(x, str)] if isinstance(cl.get("brands"), list) else []
    row["small_sample"] = not (type(cl.get("posts")) is int and cl["posts"] >= 4)
    return row


def _label_ok(v):
    return v is None or (isinstance(v, (str, int)) and not isinstance(v, bool))


def _check_insights(value):
    if not isinstance(value, dict) or not isinstance(value.get("clusters"), list) or not isinstance(value.get("flaws", []), list):
        raise c.ColabError("insights.json 꼴이 다르다(clusters 목록이 없다)")
    for cl in value["clusters"]:
        if not isinstance(cl, dict):
            raise c.ColabError("insights.json의 무리 항목이 객체가 아니다")
        name = cl.get("cluster")
        if not ((type(name) is int) or (isinstance(name, str) and name.strip())):
            raise c.ColabError("insights.json의 무리 항목에 무리 이름(cluster)이 없다")
        for k in CLUSTER_NUMS:
            if cl.get(k) is not None and not _finite(cl[k]):
                raise c.ColabError(f"insights.json의 {k}이 숫자가 아니다")
    for f in value.get("flaws", []):
        if not isinstance(f, dict) or not _finite(f.get("count")):
            raise c.ColabError("insights.json의 흠 항목에 count가 없다")
        if not _label_ok(f.get("group")) or not _label_ok(f.get("category")):
            raise c.ColabError("insights.json의 흠 묶음(group)이나 갈래(category)가 글자가 아니다")


def _md_cell(v):
    """표 칸에 넣을 글. 줄바꿈은 빈칸으로, 세로줄은 빗금으로 바꿔 표가 깨지지 않게 한다."""
    return str(v).replace("\r", " ").replace("\n", " ").replace("|", "/")


def build_origin_summary(insights, job_id, source_sha256, charts, generated_at=None):
    """기획(origin-plan) 1단계 곁자료. 평소보다 잘된 무리(multiple_median > 1.0)와 반복 흠 상위 다섯."""
    _check_insights(insights)
    all_top = sorted((cl for cl in insights["clusters"] if _finite(cl.get("multiple_median")) and cl["multiple_median"] > 1.0),
                     key=lambda cl: -cl["multiple_median"])
    top_total, top = len(all_top), all_top[:5]
    flaws = sorted(insights.get("flaws", []), key=lambda f: (-f["count"], str(f.get("group"))))[:5]
    count = lambda v: v if type(v) is int else None
    value = {"schema": ORIGIN_SCHEMA, "job_id": job_id, "generated_at": generated_at or c.now_iso(),
             "records_count": count(insights.get("records")), "noise_count": count(insights.get("noise_count")),
             "top_clusters": [_cluster_row(cl) for cl in top], "top_clusters_total": top_total,
             "watch_flaws": [{"group": f.get("group"), "category": f.get("category"), "count": f["count"]} for f in flaws],
             "source_sha256": source_sha256, "charts": list(charts), "note": ORIGIN_NOTE}
    num = lambda v, u="": "자료 없음" if not _finite(v) else f"{v:g}{u}"
    md = ["# 코랩 성과 패턴 요약", "",
          f"만든 때 {value['generated_at']}, 코랩 작업 {job_id or '번호 모름(로컬 회수 폴더)'}. 기록 {num(value['records_count'], '건')}, "
          f"어느 무리에도 들지 않은 기록 {num(value['noise_count'], '건')}.", "", "## 결론", ""]
    if top:
        best = value["top_clusters"][0]
        head = f"평소보다 잘된 무리가 {top_total}개 있다" + (f"(아래 표는 상위 {len(top)}개)" if top_total > len(top) else "")
        md.append(f"{head}. 가장 잘된 것은 {_md_cell(best['cluster'])}번 무리로 평소의 {num(best.get('multiple_median'), '배')}였다"
                  + (" (네 편이 안 되는 작은 무리라 우연일 수 있다)." if best["small_sample"] else "."))
    else:
        md.append("평소보다 잘된 무리가 없다. 이번 자료로는 옮길 방법을 고르지 않는다.")
    if flaws:
        f0 = flaws[0]
        md.append(f"가장 자주 지적된 흠은 {_md_cell(' '.join(str(x) for x in (f0.get('group'), f0.get('category')) if x not in (None, '')))}({num(f0['count'])}건)이다.")
    md += ["", "## 평소보다 잘된 무리", ""]
    if top:
        md += ["| 무리 | 편 수 | 평소 대비 | 3초 유지 | 완주 | 예 |", "| --- | --- | --- | --- | --- | --- |"]
        for r in value["top_clusters"]:
            ex = ", ".join(r["examples"]) or "없음"
            md.append(f"| {_md_cell(r['cluster'])}{' (작은 무리)' if r['small_sample'] else ''} | {num(r.get('posts'))} | {num(r.get('multiple_median'), '배')} | "
                      f"{num(r.get('early_retention_3s_median'), '%')} | {num(r.get('completion_median'), '%')} | {_md_cell(ex)} |")
    else:
        md.append("없음")
    md += ["", "## 반복 흠 주의", ""]
    if flaws:
        md += ["| 묶음 | 갈래 | 지적 수 |", "| --- | --- | --- |"]
        md += [f"| {_md_cell(f.get('group') if f.get('group') is not None else '')} | {_md_cell(f.get('category') if f.get('category') is not None else '')} | {num(f['count'])} |"
               for f in value["watch_flaws"]]
    else:
        md.append("없음")
    if charts:
        md += ["", "차트: " + ", ".join(charts)]
    md += ["", f"{ORIGIN_NOTE}. 장의 근거는 수집함에서 주소를 열어 확인한 줄로 댄다.", ""]
    return value, "\n".join(md)


def _sensitive_in_summary(value, md):
    """민감정보를 찾는다. 우리가 계산한 해시는 숫자 줄이 번호처럼 걸릴 수 있어 값만 뺀다(이름 칸은 본다)."""
    rest = {k: v for k, v in value.items() if k != "source_sha256"}
    found = c.find_sensitive_data(rest)
    for k, n in c.find_sensitive(md).items():
        found[k] = found.get(k, 0) + n
    # 공용 검사가 놓치는 해외 전화번호 꼴도 본다. 두 꼴에 함께 걸린 한 번호는 한 번만 센다.
    def phones(text):
        spans = {m.span() for rx in EXTRA_PHONE_RES for m in rx.finditer(text)
                 if not m.group().startswith("+") or INTL_PHONE_DIGITS[0] <= sum(ch.isdigit() for ch in m.group()) <= INTL_PHONE_DIGITS[1]}
        # 같은 번호의 꼬리(+1 415 555 0132 안의 415 555 0132)를 북미 꼴이 따로 잡으면 한 번만 센다.
        spans = {sp for sp in spans if not any(o != sp and o[0] <= sp[0] and sp[1] <= o[1] for o in spans)}
        return len(spans)
    hits = sum(phones(t) for t in c.data_texts(rest)) + phones(md)
    if hits:
        found["phone"] = found.get("phone", 0) + hits
    return found


def _check_out_dir(dest, base):
    dest = _no_dotdot(dest, "출력 폴더")
    _no_protected(dest, "출력 폴더")
    _no_links(dest, "출력 폴더")
    if base is not None:
        try:
            Path(os.path.realpath(dest)).relative_to(Path(os.path.realpath(base)))
        except ValueError:
            raise c.SafetyError("출력 폴더가 공용 작업본 밖을 가리킨다") from None
    if dest.exists() and not dest.is_dir():
        raise c.ColabError("출력 자리가 폴더가 아니다")
    return dest


def reflect_origin(ref, out_dir=None, execute=False, overwrite=False, now=None, storage=None, hf_repo=None):
    r = load_outputs(ref, "pattern", required=("insights.json", "insights_report.md"), storage=storage, hf_repo=hf_repo)
    files = r["files"]
    raw, source_sha = _read_verified_bytes(r, "insights.json")
    insights = _json_bytes(raw, "insights.json")
    report, _ = _read_verified_bytes(r, "insights_report.md")
    try:
        if not report.decode("utf-8-sig").strip():
            raise c.ColabError("insights_report.md가 비었다")
    except UnicodeError:
        raise c.ColabError("insights_report.md가 UTF-8 글이 아니다") from None
    charts = sorted(rel for rel in files if "/" not in rel and rel.lower().endswith(".png"))
    chart_sha = {n: r["sha256"][n] if r["verified"] else c.sha256_file(files[n]) for n in charts}
    value, md = build_origin_summary(insights, r["job_id"], source_sha, charts, now)
    found = _sensitive_in_summary(value, md)
    if found:
        raise c.SafetyError(f"요약에 민감정보가 있어 쓰지 않는다: {', '.join(sorted(found))}")
    dest, base = (Path(out_dir), None) if out_dir else default_origin_dir()
    dest = _check_out_dir(dest, base)
    # 앞선 적용이 커밋 도중 끊겼으면 충돌을 세기 전에 그 적용 전 상태로 되돌린다. 미리 보기는 알리기만 한다.
    recovered = _recover_pending(dest) if execute else None
    targets = [(dest / n, n) for n in (*charts, "latest.json", "latest.md")]
    conflicts = _check_conflicts(targets, overwrite)
    info = {"ok": True, "exit_code": c.EXIT_OK, "dry_run": not execute, "job_id": r["job_id"], "verified": r["verified"],
            "source": r["source"], "out_dir": str(dest), "files": [n for _, n in targets], "conflicts": conflicts,
            "summary": value, "markdown": md, "recovered_journal": recovered, "pending_journal": not execute and _pending_journal(dest)}
    if not execute:
        return info
    if conflicts and not overwrite:
        raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {', '.join(conflicts)}")
    dest.mkdir(parents=True, exist_ok=True)
    _no_links(dest, "출력 폴더")
    specs = [{"dst": dest / n, "rel": n, "src": files[n], "expected_sha256": chart_sha[n]} for n in charts]
    specs += [{"dst": dest / "latest.json", "rel": "latest.json",
               "data": (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")},
              {"dst": dest / "latest.md", "rel": "latest.md", "data": md.replace("\r\n", "\n").encode("utf-8")}]
    _commit_files(dest, specs, overwrite)
    warn = _log_usage({"kind": "오리진반영", "workflow": "pattern", "job_id": r["job_id"], "verified": r["verified"],
                       "top_clusters": len(value["top_clusters"]), "charts": len(charts)})
    if warn:
        info["usage_warning"] = warn
    return info


# ── 2. synkbrief 라디오 회차 ───────────────────────────────────────────

def resolve_episode(raw):
    path = _no_dotdot(raw, "회차 폴더")
    hit = private_hit(path)
    if hit:
        raise c.SafetyError(f"개인 자료로 보이는 경로라 코랩에 보내지 않는다: {hit}")
    return resolve_dir(path, "회차 폴더")


def episode_corners(ep):
    """정규화된 코너 WAV를 합본 차례대로. [{index, rel, wav, chapter}]. 챕터는 chapters.json이 있을 때만."""
    state = read_json_in(ep, "episode_state.json")
    chapters = read_json_in(ep, "chapters.json")
    if state is None and chapters is None:
        raise c.ColabError("회차 폴더에 episode_state.json도 chapters.json도 없다. 노트북과 합본 단계부터 마친다")
    state_corners = state.get("corners") if isinstance(state, dict) else None
    if state is not None and not isinstance(state_corners, list):
        raise c.ColabError("episode_state.json에 corners 목록이 없다")
    state_list = [x for x in state_corners or [] if isinstance(x, dict)]
    by_index = {x.get("index"): x for x in state_list}
    if chapters is not None:
        ch = chapters.get("corners") if isinstance(chapters, dict) else None
        if not isinstance(ch, list) or not ch or not all(isinstance(x, dict) for x in ch):
            raise c.ColabError("chapters.json에 corners 목록이 없다")
        order = [(x.get("index", i + 1), x) for i, x in enumerate(ch)]
    else:
        order = [(x.get("index"), None) for x in state_list]
        if not order:
            raise c.ColabError("episode_state.json에 코너가 없다")
    indices = [index for index, _ in order]
    if any(type(i) is not int or i < 1 for i in indices) or len(set(indices)) != len(indices):
        raise c.ColabError("코너 번호(index)가 없거나 겹친다")
    if state is not None:
        if len(state_corners) != len(state_list) or len(state_list) != len(by_index) or any(type(x.get("index")) is not int for x in state_list):
            raise c.ColabError("episode_state.json의 코너 목록이 깨졌거나 번호가 겹친다")
        if chapters is not None and sorted(indices) != sorted(x["index"] for x in state_list):
            raise c.ColabError("episode_state.json과 chapters.json의 코너 목록이 다르다. 합본 단계부터 다시 마친다")
        # 상태가 normalized가 아니면 옛 wavPath가 남아 있어도 다시 만드는 중인 코너다.
        unfinished = [str(i) for i in indices if (by_index.get(i) or {}).get("state") != "normalized" or not (by_index.get(i) or {}).get("wavPath")]
        if unfinished:
            raise c.ColabError(f"정규화 안 된 코너: {', '.join(unfinished)}. 노트북 단계부터 마친다")
    out = []
    for index, chapter in order:
        st = by_index.get(index) or {}
        chapter_rel = (chapter or {}).get("wavPath")
        rel = st.get("wavPath") or chapter_rel or f"corners/corner_{index:02d}.wav"
        wav = inside_rel(ep, rel, "코너 소리")
        if st.get("wavPath") and chapter_rel:
            other = inside_rel(ep, chapter_rel, "코너 소리")
            if os.path.normcase(os.path.realpath(wav)) != os.path.normcase(os.path.realpath(other)):
                raise c.SafetyError(f"코너 {index}부의 episode_state.json과 chapters.json이 다른 WAV를 가리킨다. 합본 단계부터 다시 마친다")
        if not wav.is_file() or wav.suffix.lower() != ".wav":
            raise c.ColabError(f"{index}부 코너 WAV가 없다: {rel}")
        hit = private_hit(wav)
        if hit:
            raise c.SafetyError(f"개인 자료로 보이는 코너 소리라 보내지 않는다: {hit}")
        state_sha, chapter_sha = st.get("wavSha256"), (chapter or {}).get("wavSha256")
        for v in (state_sha, chapter_sha):
            if v is not None and not (isinstance(v, str) and HEX64.match(v.lower())):
                raise c.ColabError(f"코너 {index}부의 지문(wavSha256) 꼴이 잘못됐다")
        state_sha, chapter_sha = (v.lower() if v else None for v in (state_sha, chapter_sha))
        if state_sha and chapter_sha and state_sha != chapter_sha:
            raise c.SafetyError(f"코너 {index}부의 episode_state.json과 chapters.json 지문(wavSha256)이 다르다. 합본 단계부터 다시 마친다")
        out.append({"index": index, "rel": Path(rel).as_posix(), "wav": wav, "chapter": chapter,
                    "stateWavSha256": state_sha, "chapterWavSha256": chapter_sha, "wavSha256": state_sha or chapter_sha,
                    "stateSamples": st.get("samples"), "chapterSamples": (chapter or {}).get("samples")})
    return out, chapters


def _verify_corner_wavs(ep, corners, chapters):
    """코너 WAV의 실제 지문과 길이를 회차 기록과 맞춘다. 어긋나면 합본 뒤 바뀐 소리라 막는다. x["sha256"], x["frames48"]을 채운다."""
    for x in corners:
        x["sha256"] = c.sha256_file(x["wav"])
        x["frames48"] = _frames48(j.wav_info(x["wav"]))
        for key, what in (("stateWavSha256", "episode_state.json"), ("chapterWavSha256", "chapters.json")):
            if x.get(key) and x[key] != x["sha256"]:
                raise c.SafetyError(f"{x['index']}부 코너 소리가 {what}의 지문(wavSha256)과 다르다. 합본 단계부터 다시 마친다")
        for key, what in (("stateSamples", "episode_state.json"), ("chapterSamples", "chapters.json")):
            if type(x.get(key)) is int and x[key] != x["frames48"]:
                raise c.SafetyError(f"{x['index']}부 코너 소리의 길이가 {what} 기록(samples)과 다르다. 합본 단계부터 다시 마친다")
    if isinstance(chapters, dict):
        full_sha = chapters.get("episodeWavSha256") or chapters.get("wavSha256")
        full = inside(ep, "episode_full.wav", what="합본 소리")
        if isinstance(full_sha, str) and full_sha and full.is_file() and c.sha256_file(full) != full_sha.lower():
            raise c.SafetyError("episode_full.wav가 chapters.json 기록과 다르다. 합본 단계부터 다시 마친다")
    return corners


def glossary_for_colab(value):
    """glossary.json의 pronunciationMap({변형어: 정규어})을 1번 노트북 사전({정규어: [변형어…]})으로 뒤집는다.

    이미 {정규어: [변형어…]} 꼴로 적힌 항목은 그대로 둔다.
    """
    pm = value.get("pronunciationMap", {}) if isinstance(value, dict) and ("pronunciationMap" in value or "schema" in value) else value
    if not isinstance(pm, dict):
        raise c.ColabError("glossary.json의 pronunciationMap이 객체가 아니다")
    out = {}
    for k, v in pm.items():
        if isinstance(v, str):
            right, variants = v, [k]
        elif isinstance(v, list):
            right, variants = k, v
        else:
            raise c.ColabError("pronunciationMap 값은 글자나 글자 배열이어야 한다")
        if not isinstance(right, str) or not right.strip() or not all(isinstance(x, str) and x.strip() for x in variants):
            raise c.ColabError("pronunciationMap에 빈 낱말이 있다")
        bucket = out.setdefault(right.strip(), [])
        for x in variants:
            if x.strip() not in bucket:
                bucket.append(x.strip())
    return out


def _url_host(value):
    """브리프.mjs의 isSourceUrl(new URL())과 같은 기준으로 열 수 있는 원문 주소면 호스트(소문자 ASCII), 아니면 None.

    new URL()처럼 포트는 0~65535의 숫자만 받고, 호스트의 퍼센트 인코딩(%6dsit.go.kr)은 풀어서 본다.
    """
    if not isinstance(value, str) or not URL_SHAPE_RE.match(value.strip()):
        return None
    try:
        url = urllib.parse.urlsplit(value.strip())
        host = url.hostname
        port = url.port                       # 숫자가 아니거나 65535를 넘으면 ValueError
    except ValueError:
        return None
    if url.scheme.lower() not in ("http", "https") or not host:
        return None
    if port is not None and not 0 <= port <= 65535:
        return None
    if "%" in host:
        try:
            host = urllib.parse.unquote_to_bytes(host).decode("utf-8")
        except UnicodeError:
            return None
        if not host or any(ch.isspace() or unicodedata.category(ch) == "Cc" or ch in "/\\?#@:%[]<>^|" for ch in host):
            return None
        host = host.lower()
    try:
        ipaddress.ip_address(host)
        return host
    except ValueError:
        pass
    try:
        ascii_host = host.encode("idna").decode("ascii")      # new URL()처럼 한글 도메인은 퓨니코드로 본다
    except UnicodeError:
        return None
    ascii_host = ascii_host.lower()
    # new URL()은 끝 라벨이 숫자(10진이나 0x 16진)인 호스트를 IPv4로만 읽는다. 192.168.0.999처럼 IPv4로 못 읽으면 실패다.
    labels = ascii_host.split(".")
    if len(labels) > 1 and labels[-1] == "":
        labels = labels[:-1]
    if labels and (re.fullmatch(r"\d+", labels[-1]) or re.fullmatch(r"0[xX][0-9a-fA-F]*", labels[-1])):
        return ascii_host if _whatwg_ipv4(labels) else None
    return ascii_host if HOST_RE.match(ascii_host) else None


def _whatwg_ipv4(labels):
    """WHATWG URL 표준의 IPv4 파서(127.1, 0x7f.0.0.1, 0177.0.0.1도 받는다)로 읽히면 참."""
    if len(labels) > 4:
        return False
    nums = []
    for part in labels:
        if part == "":
            return False
        if part[:2] in ("0x", "0X"):
            digits, base = part[2:], 16
        elif len(part) > 1 and part[0] == "0":
            digits, base = part[1:], 8
        else:
            digits, base = part, 10
        if digits == "":
            nums.append(0)
            continue
        if not re.fullmatch({16: r"[0-9a-fA-F]+", 8: r"[0-7]+", 10: r"[0-9]+"}[base], digits):
            return False
        nums.append(int(digits, base))
    if any(n > 255 for n in nums[:-1]):
        return False
    return nums[-1] < 256 ** (5 - len(nums))


def _is_source_url(value):
    return _url_host(value) is not None


def _is_official_url(value):
    host = _url_host(value)
    if host is None:
        return False
    host = host.rstrip(".")
    return not any(host == d or host.endswith(f".{d}") for d in COMMUNITY_DOMAINS)


def _is_iso_date(value):
    if not isinstance(value, str) or not ISO_DATE_RE.match(value):
        return False
    try:
        datetime.date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _debate_items(items, mode):
    """브리프.mjs가 소스에 싣는 것과 같은 항목만. keyFacts는 공식 원문 주소와 발표일이, 나머지는 원문 주소가 있어야 한다."""
    out = []
    for it in items if isinstance(items, list) else []:
        if not (isinstance(it, dict) and isinstance(it.get("text"), str) and it["text"].strip()):
            continue
        if mode == "keyFacts":
            if not (_is_official_url(it.get("url")) and _is_iso_date(it.get("date"))):
                continue
        elif not _is_source_url(it.get("url")):
            continue
        head = " ".join(str(it[k]) for k in ("where", "date") if isinstance(it.get(k), str) and it[k].strip())
        out.append(f"{it['text'].strip()}{f' ({head})' if head else ''}")
    return out


def _fact_items(facts):
    """카드의 facts({name, value, sourceUrl, quote})를 「이름: 값」 글로. 값이 빈 항목과 주소는 옮기지 않는다."""
    out = []
    for f in facts if isinstance(facts, list) else []:
        if isinstance(f, dict):
            val = f.get("value")
            if isinstance(val, str):
                val = val.strip()
            elif _finite(val):
                val = f"{val:g}" if isinstance(val, float) else str(val)
            else:
                continue
            if not val:
                continue
            name = f.get("name")
            out.append(f"{name.strip()}: {val}" if isinstance(name, str) and name.strip() else val)
    return out


def _corner_brief(ep, entry):
    """(debate, facts). 코너 항목, 그 card, sourcesDir의 corner.json 차례로 찾는다."""
    card = entry.get("card") if isinstance(entry.get("card"), dict) else {}
    debate, facts = None, None
    for d in (entry.get("debate"), card.get("debate"), entry):
        if isinstance(d, dict) and any(isinstance(d.get(k), list) and d.get(k) for k in ("keyFacts", "policy", "sideA", "sideB")):
            debate = d
            break
    for f in (entry.get("facts"), card.get("facts")):
        if isinstance(f, list) and f:
            facts = f
            break
    rel = entry.get("sourcesDir")
    if (debate is None or facts is None) and isinstance(rel, str) and rel:
        corner = read_json_in(inside_rel(ep, rel, "브리프 폴더"), "corner.json", default=None)
        src = corner.get("card") if isinstance(corner, dict) else None
        if isinstance(src, dict):
            if debate is None and isinstance(src.get("debate"), dict):
                debate = src["debate"]
            if facts is None and isinstance(src.get("facts"), list) and src["facts"]:
                facts = src["facts"]
    return debate or {}, facts or []


def brief_markdown(ep, brief, indices):
    """brief.json의 코너별 keyFacts, 카드 facts, policy, sideA, sideB 글을 사실 대조용 한 장으로 합친다.

    출처는 브리프.mjs의 소스 파일과 같은 기준으로 거른다(keyFacts는 공식 원문 주소와 발표일, 나머지는 원문 주소). 주소는 옮기지 않는다.
    """
    corners = brief.get("corners") if isinstance(brief, dict) else None
    if not isinstance(corners, list):
        raise c.ColabError("brief.json에 corners 목록이 없다")
    md = []
    for entry in corners:
        if not isinstance(entry, dict) or entry.get("index") not in indices:
            continue
        d, facts = _corner_brief(ep, entry)
        parts = [("핵심 사실", _debate_items(d.get("keyFacts"), "keyFacts")), ("카드 사실", _fact_items(facts))]
        parts += [(head, _debate_items(d.get(key), key)) for key, head in (("policy", "정책"), ("sideA", "입장 A"), ("sideB", "입장 B"))]
        if not any(items for _, items in parts):
            continue
        md += [f"## {entry['index']}부 {entry.get('title') or ''}".rstrip(), ""]
        if isinstance(d.get("motion"), str) and d["motion"].strip():
            md += [f"안건: {d['motion'].strip()}", ""]
        for head, items in parts:
            if items:
                md += [f"### {head}", ""] + [f"- {x}" for x in items] + [""]
    return "\n".join(md).strip() + "\n" if md else None


def prepare_radio_episode(episode, gpu="auto", align=False, confirmed=False, update_notebook=False, ccu=None, scripts=(),
                          storage=None, hf_repo=None):
    scripts = list(scripts or ())
    if align and not scripts:
        raise c.ColabError("정렬(--정렬)을 쓰려면 코너 수와 같은 차례로 --대본 파일을 준다")
    ep = resolve_episode(episode)
    corners, chapters = episode_corners(ep)
    _verify_corner_wavs(ep, corners, chapters)
    brief = read_json_in(ep, "brief.json")
    glossary = read_json_in(ep, "glossary.json")
    staging = c.state_dir() / "스테이징" / uuid.uuid4().hex[:12]
    staging.mkdir(parents=True)
    try:
        brief_p = gloss_p = chap_p = None
        brief_md = brief_markdown(ep, brief, {x["index"] for x in corners}) if brief is not None else None
        if brief_md:
            c.check_public_text(brief_md, "brief.md")
            brief_p = staging / "brief.md"
            c.atomic_write_text(brief_p, brief_md)
        terms = glossary_for_colab(glossary) if glossary is not None else {}
        if terms:
            gloss_p = staging / "glossary.json"
            c.atomic_write_json(gloss_p, terms)
        if chapters is not None:
            # 해시나 제목은 빼고 노트북이 쓰는 샘플 자리만 넘긴다.
            slim = {"sampleRate": chapters.get("sampleRate", 48000), "corners": [
                {"audioStartSample": x["chapter"].get("audioStartSample"), "jingleStartSample": x["chapter"].get("jingleStartSample")} for x in corners]}
            if type(chapters.get("totalSamples")) is int:
                slim["totalSamples"] = chapters["totalSamples"]
            chap_p = staging / "chapters.json"
            c.atomic_write_json(chap_p, slim)
        r = j.prepare_radio([x["wav"] for x in corners], brief_p, gloss_p, chap_p, scripts, "ko", align, confirmed, gpu, ccu, update_notebook,
                            storage=storage, hf_repo=hf_repo)
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    r["episode"] = {"dir": str(ep), "corners": [{"index": x["index"], "wav": x["rel"]} for x in corners],
                    "brief": bool(brief_p), "glossary_terms": len(terms), "chapters": "chapters.json" if chapters is not None else "built",
                    "scripts": len(scripts)}
    return r


def scribe_cache_key(wav_sha256, settings=COLAB_SETTINGS):
    """tools/라디오제작/lib/자막.mjs의 scribeCacheKey와 같은 공식. 참거짓은 자바스크립트 글자(true)로 이어 붙인다."""
    s = settings
    text = f"{wav_sha256}{s['model_id']}{s['language_code']}{'true' if s['diarize'] is True else 'false' if s['diarize'] is False else s['diarize']}" \
           f"{s['num_speakers']}{s['timestamps_granularity']}"
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def transcript_name(index, key):
    return f"transcript_{index:02d}_{key}.json"


def usable_transcript(data):
    """자막.mjs의 usableTranscript와 같은 기준: 발화 낱말 하나 이상, 모두 유한한 시작과 끝, 끝 ≥ 시작."""
    words = data.get("words") if isinstance(data, dict) else None
    if not isinstance(words, list):
        return False
    spoken = [w for w in words if isinstance(w, dict) and (w.get("type") or "word") == "word" and str(w.get("text") or "").strip()]
    ok = lambda w: _num_text(w.get("start")) is not None and _num_text(w.get("end")) is not None and _num_text(w["end"]) >= _num_text(w["start"])
    return bool(spoken) and all(ok(w) for w in spoken)


def corner_words(words, corner_id, offset, job_id):
    """합본 시각의 낱말을 코너 0초 기준 Scribe v2 꼴로. 시각이 깨졌거나 코너 앞으로 빠지면 ColabError."""
    out = []
    for w in words:
        if not isinstance(w, dict) or w.get("corner") != corner_id:
            continue
        text = str(w.get("word", w.get("text")) or "").strip()
        if not text:
            continue
        s, e = w.get("start"), w.get("end")
        if not _finite(s) or not _finite(e) or e < s:
            raise c.ColabError(f"{corner_id}의 낱말 시각이 깨졌다: {text[:20]}")
        s, e = round(s - offset, 3), round(e - offset, 3)
        if s < -0.001:
            raise c.ColabError(f"{corner_id}의 낱말이 코너 시작보다 앞이다(오프셋이 맞지 않는다)")
        s, e = max(0.0, s), max(0.0, e)
        out.append({"text": text, "start": s, "end": max(s, e), "speaker_id": str(w.get("host") or w.get("speaker_id") or "speaker_0"), "type": "word"})
    data = {"words": out, "source": "colab_whisper_diarize", "job_id": job_id}
    if not usable_transcript(data):
        raise c.ColabError(f"{corner_id}에 쓸 만한 발화 낱말이 없다")
    return data


def _frames48(info):
    return info["frames"] if info["rate"] == 48000 else round(info["frames"] * 48000 / info["rate"])


def _expected_offsets(corners, chapters):
    """회차 합본의 코너 자리(48kHz 샘플). chapters.json이 있으면 그 기록, 없으면 기본 1.800초 징글로 계산한 자리.

    [{audioStartSample, jingleStartSample, audioStartSec, slack}]. slack은 다른 샘플레이트를 48kHz로 옮길 때 생기는 반올림 허용(샘플).
    """
    if isinstance(chapters, dict):
        rate = chapters.get("sampleRate", 48000)
        if type(rate) is not int or rate <= 0:
            raise c.ColabError("chapters.json의 sampleRate는 0보다 큰 정수다")
        at48 = lambda n: n if rate == 48000 else round(n * 48000 / rate)
        out = []
        for x in corners:
            ch = x["chapter"] or {}
            start, jingle = ch.get("audioStartSample"), ch.get("jingleStartSample")
            if type(start) is not int or start < 0 or (jingle is not None and (type(jingle) is not int or jingle < 0)):
                raise c.ColabError(f"chapters.json의 {x['index']}부 코너 시작 위치(audioStartSample, jingleStartSample)가 깨졌다")
            out.append({"audioStartSample": at48(start), "jingleStartSample": None if jingle is None else at48(jingle),
                        "audioStartSec": start / rate, "slack": 0 if rate == 48000 else 1})
        return out
    base = j.build_chapters([j.wav_info(x["wav"]) for x in corners])
    return [{"audioStartSample": b["audioStartSample"], "jingleStartSample": b["jingleStartSample"], "audioStartSec": b["audioStartSec"], "slack": 0}
            for b in base["corners"]]


def _same_offsets(got, expected):
    """코랩 쪽 코너 기록 목록이 회차의 기대 자리와 같은가."""
    if not isinstance(got, list) or len(got) != len(expected):
        return False
    for g, e in zip(got, expected):
        if not isinstance(g, dict):
            return False
        start, jingle = g.get("audioStartSample"), g.get("jingleStartSample")
        if type(start) is not int or abs(start - e["audioStartSample"]) > e["slack"]:
            return False
        if (jingle is None) != (e["jingleStartSample"] is None):
            return False
        if jingle is not None and (type(jingle) is not int or abs(jingle - e["jingleStartSample"]) > e["slack"]):
            return False
    return True


def _expected_total(corners, chapters, expected):
    """회차 합본 전체 길이(48kHz 샘플)와 허용 오차. job_specs.check_chapters가 작업에 싣는 값과 같은 공식이다."""
    if isinstance(chapters, dict):
        rate = chapters.get("sampleRate", 48000)
        at48 = lambda n: n if rate == 48000 else round(n * 48000 / rate)
        last_end = max(e["audioStartSample"] + x["frames48"] for x, e in zip(corners, expected))
        total = chapters.get("totalSamples")
        return max(last_end, at48(total) if type(total) is int else 0), 0 if rate == 48000 else 1
    return j.build_chapters([j.wav_info(x["wav"]) for x in corners])["totalSamples"], 0


def _same_total(got, want, slack):
    return type(got) is int and abs(got - want) <= slack


def apply_radio(episode, ref, execute=False, overwrite=False, storage=None, hf_repo=None):
    ep = resolve_episode(episode)
    recovered = _recover_pending(ep) if execute else None
    corners, chapters = episode_corners(ep)
    _verify_corner_wavs(ep, corners, chapters)
    r = load_outputs(ref, "radio", required=("transcript_merged.json",), storage=storage, hf_repo=hf_repo)
    files = r["files"]
    merged_bytes, _ = _read_verified_bytes(r, "transcript_merged.json")
    merged = _json_bytes(merged_bytes, "transcript_merged.json")
    if not isinstance(merged, dict) or not isinstance(merged.get("corners"), list) or not isinstance(merged.get("words"), list):
        raise c.ColabError("transcript_merged.json 꼴이 다르다")
    colab_corners = merged["corners"]
    if len(colab_corners) != len(corners):
        raise c.SafetyError(f"코랩 결과의 코너 수({len(colab_corners)})와 회차의 코너 수({len(corners)})가 다르다")
    # 같은 회차의 소리로 만든 결과인지 본다. 드라이브 작업은 올린 바이트의 해시로, 로컬 회수본은 chapters.json에 실린 코너 지문으로 견준다.
    # 코너 소리가 같아도 합본 안의 자리(오프셋)가 다르면 낱말 시각이 밀리므로 자리도 함께 맞춘다.
    expected = _expected_offsets(corners, chapters)
    want_total, total_slack = _expected_total(corners, chapters, expected)
    total_msg = "이 코랩 작업의 합본 전체 길이(totalSamples)가 회차와 다르다. 라디오준비부터 다시 한다"
    if r["manifest"] is not None:
        staged = [x["sha256"] for x in r["manifest"].get("inputs", []) if isinstance(x, dict) and x.get("role") == "corner"]
        if staged != [x["sha256"] for x in corners]:
            raise c.SafetyError("이 코랩 작업은 이 회차의 코너 소리로 만든 것이 아니다(해시가 다르다)")
        opts = r["manifest"].get("options") if isinstance(r["manifest"].get("options"), dict) else {}
        chap_opt = opts.get("chapters") if isinstance(opts.get("chapters"), dict) else {}
        if not _same_offsets(chap_opt.get("corners"), expected):
            raise c.SafetyError("이 코랩 작업의 합본 코너 시작 위치(chapters)가 회차와 다르다. 라디오준비부터 다시 한다")
        if not _same_total(chap_opt.get("totalSamples"), want_total, total_slack):
            raise c.SafetyError(total_msg)
    else:
        if "chapters.json" not in files:
            raise c.ColabError("로컬 회수 폴더에는 chapters.json이 있어야 회차와 견줄 수 있다")
        ch = _json_bytes(_read_verified_bytes(r, "chapters.json")[0], "chapters.json")
        got = ch.get("corners") if isinstance(ch, dict) else None
        if not isinstance(got, list) or len(got) != len(corners):
            raise c.SafetyError("로컬 회수 폴더의 chapters.json 코너 수가 이 회차와 다르다")
        for x, g in zip(corners, got):
            sha = g.get("wavSha256") if isinstance(g, dict) else None
            if not isinstance(sha, str) or not HEX64.match(sha.lower()):
                raise c.SafetyError("로컬 회수 폴더의 chapters.json에 코너 지문(wavSha256)이 없어 같은 소리로 만든 결과인지 확인할 수 없다. 드라이브 작업 번호로 적용한다")
            if sha.lower() != x["sha256"]:
                raise c.SafetyError(f"이 코랩 결과는 이 회차의 {x['index']}부 코너 소리로 만든 것이 아니다(지문이 다르다)")
            if g.get("audioSamples") is not None and g["audioSamples"] != x["frames48"]:
                raise c.SafetyError(f"이 코랩 결과는 이 회차의 {x['index']}부 코너 길이와 맞지 않는다")
        if not _same_offsets(got, expected):
            raise c.SafetyError("로컬 회수 폴더의 chapters.json 코너 시작 위치(audioStartSample, jingleStartSample)가 없거나 회차 합본과 다르다")
        if type(ch.get("totalSamples")) is not int:
            raise c.SafetyError("로컬 회수 폴더의 chapters.json에 합본 전체 길이(totalSamples)가 없어 회차와 견줄 수 없다")
        if not _same_total(ch["totalSamples"], want_total, total_slack):
            raise c.SafetyError(total_msg)
    for info, e in zip(colab_corners, expected):
        if isinstance(info, dict) and _finite(info.get("audioStartSec")) and abs(info["audioStartSec"] - e["audioStartSec"]) > 0.002:
            raise c.SafetyError("transcript_merged.json의 코너 시작 시각이 회차 합본 오프셋과 다르다")
    raw =merged.get("raw_asr_words") if isinstance(merged.get("raw_asr_words"), list) and merged["raw_asr_words"] else merged["words"]
    plan = []
    for x, info in zip(corners, colab_corners):
        if not isinstance(info, dict) or not isinstance(info.get("id"), str) or not _finite(info.get("audioStartSec")):
            raise c.ColabError("transcript_merged.json의 코너 정보가 깨졌다")
        key = scribe_cache_key(x["sha256"])
        if key == scribe_cache_key(x["sha256"], SCRIBE_SETTINGS):
            raise c.ColabError("코랩 캐시 키가 Scribe 캐시 키와 같다")
        data = corner_words(raw, info["id"], info["audioStartSec"], r["job_id"])
        plan.append({"index": x["index"], "corner": info["id"], "wavSha256": x["sha256"], "cacheKey": key, "words": len(data["words"]),
                     "file": f"transcripts/{transcript_name(x['index'], key)}",
                     "body": {"cacheKey": key, "settings": COLAB_SETTINGS, "wavSha256": x["sha256"], "receivedAt": c.now_iso(), **data}})
    post = [n for n in RADIO_POST_FILES if n in files] + sorted(n for n in files if "/" not in n and SUBTITLE_RE.fullmatch(n))
    digests, facts = {}, None
    for n in post:
        if n.endswith(".json"):
            data, digests[n] = _read_verified_bytes(r, n)
            value = _json_bytes(data, n)
            if n == "fact_mismatch.json":
                if not isinstance(value, dict) or not isinstance(value.get("hold_publish"), bool):
                    raise c.ColabError("fact_mismatch.json 꼴이 다르다(hold_publish가 참거짓이 아니다)")
                facts = value
        else:
            digests[n] = r["sha256"][n] if r["verified"] else c.sha256_file(files[n])
    meta = {"schema": "synkbrief-radio-colab-import/v1", "job_id": r["job_id"], "verified": r["verified"], "source": r["source"],
            "job_status": r["status"], "imported_at": c.now_iso(), "settings": COLAB_SETTINGS, "words_source": "raw_asr_words" if raw is not merged["words"] else "words",
            "corners": [{k: p[k] for k in ("index", "corner", "wavSha256", "cacheKey", "words", "file")} for p in plan],
            "files": digests,
            "missing": [n for n in (*RADIO_POST_FILES, "subtitles-ko.srt") if n not in files],
            "hold_publish": facts["hold_publish"] if facts is not None else None}
    tdir, pdir = inside(ep, "transcripts", what="받아쓰기 폴더"), inside(ep, "colab_post", what="보관 폴더")
    targets = [(inside(tdir, Path(p["file"]).name), p["file"]) for p in plan] + [(inside(pdir, n), f"colab_post/{n}") for n in (*post, "colab_import_meta.json")]
    conflicts = _check_conflicts(targets, overwrite)
    # 앞선 적용이 남긴 관리 파일 가운데 이번 결과에 없는 것. 덮어쓰기면 지우고, 아니면 충돌로 본다.
    stale = []
    if pdir.is_dir():
        stale = sorted(n for n in os.listdir(pdir) if n not in post and (n in RADIO_POST_FILES or SUBTITLE_RE.fullmatch(n)) and (pdir / n).is_file())
    conflicts += [f"colab_post/{n}" for n in stale]
    info = {"ok": True, "exit_code": c.EXIT_OK, "dry_run": not execute, "episode": str(ep), "job_id": r["job_id"], "verified": r["verified"],
            "corners": meta["corners"], "colab_post": [f"colab_post/{n}" for n in (*post, "colab_import_meta.json")], "conflicts": conflicts,
            "stale": [f"colab_post/{n}" for n in stale], "removed_stale": [],
            "hold_publish": meta["hold_publish"], "missing": meta["missing"],
            "recovered_journal": recovered, "pending_journal": not execute and _pending_journal(ep)}
    if not execute:
        return info
    if conflicts and not overwrite:
        raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {', '.join(conflicts)}")
    specs = [{"dst": inside(tdir, Path(p["file"]).name), "rel": p["file"],
              "data": (json.dumps(p["body"], ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")} for p in plan]
    specs += [{"dst": inside(pdir, n), "rel": f"colab_post/{n}", "src": files[n], "expected_sha256": digests[n]} for n in post]
    specs.append({"dst": inside(pdir, "colab_import_meta.json"), "rel": "colab_post/colab_import_meta.json",
                  "data": (json.dumps(meta, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")})
    def find_stale():
        if not pdir.is_dir():
            return []
        return [(inside(pdir, n), f"colab_post/{n}") for n in sorted(os.listdir(pdir))
                if n not in post and (n in RADIO_POST_FILES or SUBTITLE_RE.fullmatch(n)) and (pdir / n).is_file()]
    info["removed_stale"] = _commit_files(ep, specs, overwrite, find_stale)
    warn = _log_usage({"kind": "라디오적용", "workflow": "radio", "job_id": r["job_id"], "verified": r["verified"], "corners": len(plan)})
    if warn:
        info["usage_warning"] = warn
    return info


# ── 3. 영상 편 폴더 ────────────────────────────────────────────────────

def find_main_video(ep):
    """최종.mp4와 게시/*/video.mp4 가운데 가장 최근 것."""
    found = []
    top = inside(ep, "최종.mp4", what="대표 영상")
    if top.is_file():
        found.append(top)
    post = ep / "게시"
    if post.is_dir() and not c.is_link(post):
        for d in post.iterdir():
            if d.is_dir() and not c.is_link(d):
                v = inside(ep, "게시", d.name, "video.mp4", what="대표 영상")
                if v.is_file():
                    found.append(v)
    if not found:
        raise c.ColabError("편 폴더에서 대표 영상(최종.mp4, 게시/*/video.mp4)을 찾지 못했다. --영상으로 준다")
    return max(found, key=lambda p: (p.stat().st_mtime, str(p)))


CUT_LISTS = ("detail", "cuts", "shots", "장면", "컷")


def cut_seconds(value):
    """컷표에서 컷 경계(초)를 뽑는다. 시작 초(t, start, 시작)가 있으면 그것을, 없으면 길이(dur, duration, sec, 길이)를 쌓는다.

    행에 시작 초가 없으면 tools/영상관문판.py의 컷시간처럼 seq([[컷 이름, 시작 초]…])에서 찾고, 그래도 없으면
    앞 행의 시작 + 길이로 채운다. (경계 목록, 메타). 못 읽으면 빈 목록과 까닭.
    """
    items, key = None, None
    if isinstance(value, list):
        items, key = value, "(목록)"
    elif isinstance(value, dict):
        for k in CUT_LISTS:
            if isinstance(value.get(k), list) and any(isinstance(x, dict) for x in value[k]):
                items, key = value[k], k
                break
    if not items:
        return [], {"source": None, "error": "컷 목록(detail, cuts, shots, 장면)을 찾지 못했다"}
    rows = [x for x in items if isinstance(x, dict)]
    seq_map = {}
    if isinstance(value, dict) and isinstance(value.get("seq"), list):
        seq_map = {str(r[0]): _num_text(r[1]) for r in value["seq"] if isinstance(r, list) and len(r) > 1 and _num_text(r[1]) is not None}
    first = lambda x, keys: next((_num_text(x.get(k)) for k in keys if _num_text(x.get(k)) is not None), None)

    def own_start(x):
        s = first(x, ("t", "start", "시작"))
        if s is None:
            name = next((x.get(k) for k in ("cut", "id", "name") if x.get(k) is not None), None)
            s = seq_map.get(str(name)) if name is not None else None
        return s
    given = [own_start(x) for x in rows]
    durs = [first(x, ("dur", "duration", "sec", "길이")) for x in rows]
    if any(s is not None for s in given):
        starts, prev_end = [], None
        for i, (s, d) in enumerate(zip(given, durs)):
            if s is None:
                s = prev_end if prev_end is not None else (0.0 if i == 0 else None)
            if s is not None:
                starts.append(s)
            prev_end = s + d if s is not None and d is not None and d >= 0 else None
        cuts, how = starts, "start"
    else:
        if not durs or any(d is None or d < 0 for d in durs):
            return [], {"source": key, "error": "컷마다 시작이나 길이가 숫자로 적혀 있지 않다"}
        cuts, total = [], 0.0
        for d in durs[:-1]:                    # 마지막 컷의 끝은 영상의 끝이라 경계가 아니다
            total += d
            cuts.append(total)
        how = "duration"
    out = sorted({round(v, 3) for v in cuts if 0 < v < 1e6})
    return out, {"source": key, "method": how, "error": None}


def _fmt_sec(v):
    """컷 경계 초를 밀리초까지 잃지 않고 글로. 1234.567처럼 큰 값도 그대로 남는다."""
    return f"{v:.3f}".rstrip("0").rstrip(".")


def prepare_episode_video(episode, mode, videos=None, face_ref=None, script=None, target="person", exposure=0.25, feather=18,
                          interpolation="24fps_shutter_blur", kind="말", gpu="auto", confirmed=False, update_notebook=False, ccu=None,
                          language="ko", apply_cut_table=False, storage=None, hf_repo=None):
    """편 폴더로 3번 자동검수(qa)나 2번 후반공방(post) 작업을 놓는다.

    컷표.json은 --영상을 생략해 최종.mp4가 자동으로 골렸을 때만 기본 적용한다. 게시/*/video.mp4가 더 최근이라 골렸거나
    직접 고른 영상(videos)은 편집이나 타이밍이 다를 수 있어, 같은 타이밍일 때 apply_cut_table(--컷표적용)을 줄 때만 적용한다.
    """
    if mode not in ("qa", "post"):
        raise c.ColabError("--검수나 --후반 가운데 하나를 고른다")
    ep = resolve_dir(episode, "편 폴더")
    vids = [Path(v) for v in videos] if videos else [find_main_video(ep)]
    cut_meta = None
    if mode == "qa":
        is_main_final = False
        if not videos:              # 직접 고른 영상이면 최종.mp4는 보지 않는다(링크여도 상관없다)
            main_final = inside(ep, "최종.mp4", what="대표 영상")
            is_main_final = len(vids) == 1 and os.path.normcase(os.path.realpath(vids[0])) == os.path.normcase(os.path.realpath(main_final))
        use_cut_table = bool(apply_cut_table) or is_main_final
    if mode == "qa" and not use_cut_table:
        cuts = []
        cut_meta = {"source": None, "applied": False, "error": None,
                    "note": "게시본 영상이나 직접 고른 영상에는 컷표.json을 자동 적용하지 않았다(최종.mp4와 같은 타이밍이면 --컷표적용을 붙인다)"}
        r = j.prepare_qa(vids, face_ref, script, "", kind, language, confirmed, gpu, ccu, update_notebook, storage=storage, hf_repo=hf_repo)
        cut_meta["cuts"] = cuts
    elif mode == "qa":
        try:
            table = read_json_in(ep, "컷표.json")
        except c.SafetyError:
            raise                      # 링크나 정션으로 이은 컷표는 계속 막는다
        except c.ColabError as e:
            table, cuts, cut_meta = None, [], {"source": None, "error": str(e)}
        if table is not None:
            cuts, cut_meta = cut_seconds(table)
        elif cut_meta is None:
            cuts, cut_meta = [], {"source": None, "error": "컷표.json 없음"}
        r = j.prepare_qa(vids, face_ref, script, ",".join(_fmt_sec(v) for v in cuts), kind, language, confirmed, gpu, ccu, update_notebook,
                         storage=storage, hf_repo=hf_repo)
        cut_meta["applied"] = not cut_meta.get("error")
        cut_meta["cuts"] = cuts
    else:
        r = j.prepare_post(vids, None, target, None, exposure, feather, interpolation, 24, confirmed, gpu, ccu, update_notebook,
                           storage=storage, hf_repo=hf_repo)
    r["episode"] = {"dir": str(ep), "mode": mode, "videos": [str(v) for v in vids], "cut_table": cut_meta,
                    "language": language if mode == "qa" else None}
    return r


def _check_words_doc(doc, name):
    if not isinstance(doc, dict) or not isinstance(doc.get("words"), list) or not doc["words"]:
        raise c.ColabError(f"{name}에 낱말이 없다")
    if doc.get("timebase") != "video":
        raise c.SafetyError(f"{name}의 timebase가 video가 아니라 최종 영상 시각으로 믿을 수 없다")
    if not isinstance(doc.get("source_sha256"), str) or not HEX64.match(doc["source_sha256"]):
        raise c.SafetyError(f"{name}에 원본 영상 지문(source_sha256)이 없다")
    for w in doc["words"]:
        if not isinstance(w, dict) or not isinstance(w.get("word"), str) or not _finite(w.get("start")) or not _finite(w.get("end")) or w["end"] < w["start"]:
            raise c.ColabError(f"{name}의 낱말 시각이 깨졌다")


def episode_videos(ep):
    """지문을 견줄 편 폴더 영상. 하위 폴더까지 보되 링크, 검수 보관 폴더, 도구 폴더, 편 폴더 밖은 뺀다.

    얕은 자리부터, 같은 깊이면 경로 이름 차례로 돌려준다.
    """
    ep = Path(ep)
    real_ep = Path(os.path.realpath(ep))

    def within(p):
        try:
            Path(os.path.realpath(p)).relative_to(real_ep)
            return True
        except ValueError:
            return False
    out = []
    for root, dirs, names in os.walk(ep):
        here = Path(root)
        keep = []
        for d in dirs:
            child = here / d
            if d in SKIP_DIRS or c.is_link(child) or child.relative_to(ep).parts == QA_DIR or not within(child):
                continue
            keep.append(d)
        dirs[:] = sorted(keep)
        for n in names:
            child = here / n
            if child.suffix.lower() not in j.VIDEO or c.is_link(child) or not child.is_file() or not within(child):
                continue
            out.append(child)
    return sorted(out, key=lambda p: (len(p.relative_to(ep).parts), p.relative_to(ep).as_posix()))


def _same_name(a, b):
    norm = lambda s: unicodedata.normalize("NFC", s.replace("\\", "/").rsplit("/", 1)[-1]).casefold()
    return norm(a) == norm(b)


def _ps_quote(value):
    """PowerShell에서 $, 백틱, 빈칸을 펼치지 않는 작은따옴표 리터럴.

    PowerShell은 ASCII 작은따옴표뿐 아니라 곡선 작은따옴표(‘ ’ ‚ ‛)도 문자열을 여닫는 글자로 읽는다.
    그래서 다섯 글자 모두 두 번 겹쳐 적는다(PowerShell 5.1과 7에서 Today’s Cut, ‘quote’, O'Brien을 실제로 돌려 확인했다).
    """
    text = str(value)
    if any(ch in text for ch in ("\r", "\n", "\0")):
        raise c.SafetyError("경로에 줄바꿈이나 널 문자가 있어 명령을 만들지 않는다")
    return "'" + "".join(ch + ch if ch in PS_SINGLE_QUOTES else ch for ch in text) + "'"


def _alignment_ok(al):
    return isinstance(al, dict) and not al.get("warning") and not al.get("unverified")


def _name_key(name):
    return unicodedata.normalize("NFC", str(name)).casefold()


def _expected_word_files(metrics):
    """3번 노트북(build_notebooks.py step_align)이 metrics 차례대로 짓는 낱말 파일 이름.

    {이름 열쇠: {"name", "sha", "ok", "video"}}. 정렬 기록이 있는 영상만 스템을 차지하고, 같은 스템이면 _2를 붙인다.
    정렬이 통과한 영상은 <스템>.words.json, 아니면 <스템>.words.unverified.json이다.
    """
    used, out = set(), {}
    for m in (metrics or {}).values():
        if not isinstance(m, dict) or not isinstance(m.get("alignment"), dict):
            continue
        video = m.get("video")
        if not isinstance(video, str) or not video.strip():
            continue
        stem = Path(video.replace("\\", "/").rsplit("/", 1)[-1]).stem
        while stem in used:
            stem += "_2"
        used.add(stem)
        ok = _alignment_ok(m["alignment"])
        name = f"{stem}.words{'' if ok else '.unverified'}.json"
        sha = m.get("sha256").lower() if isinstance(m.get("sha256"), str) else None
        out[_name_key(name)] = {"name": name, "sha": sha, "ok": ok, "video": video}
    return out


def _qa_managed(dest):
    """앞선 검수적용이 colab_qa_import_meta.json에 적어 둔 관리 파일. 메타가 없으면 빈 목록(사람이 둔 파일로 본다).

    지금 판은 {이름: 들일 때의 sha256}을 돌려준다. 옛 판 메타는 이름 목록이라 들인 뒤 고쳤는지 알 수 없어 목록 그대로 돌려준다.
    """
    meta_path = dest / QA_META
    if not meta_path.exists() or c.is_link(meta_path):
        return {}
    try:
        meta = c.read_json(meta_path)
    except (ValueError, OSError) as e:
        raise c.ColabError(f"게시/코랩검수/{QA_META}를 못 읽었다({type(e).__name__}). 확인한 뒤 고치거나 지운다") from None
    names = meta.get("managed_files") if isinstance(meta, dict) and meta.get("schema") == QA_META_SCHEMA else None
    if not isinstance(names, (list, dict)):
        raise c.ColabError(f"게시/코랩검수/{QA_META} 꼴이 다르다(managed_files 목록이 없다)")
    good = lambda n: isinstance(n, str) and n and n not in (".", "..") and "/" not in n and "\\" not in n
    if isinstance(names, dict):
        return {n: h.lower() for n, h in names.items() if good(n) and isinstance(h, str) and HEX64.match(h.lower())}
    return [n for n in names if good(n)]


def apply_qa(episode, ref, execute=False, overwrite=False, storage=None, hf_repo=None):
    ep = resolve_dir(episode, "편 폴더")
    recovered = _recover_pending(ep) if execute else None
    r = load_outputs(ref, "qa", required=("qa_report.json",), storage=storage, hf_repo=hf_repo)
    files = r["files"]
    report_bytes, report_sha = _read_verified_bytes(r, "qa_report.json")
    report = _json_bytes(report_bytes, "qa_report.json")
    if not isinstance(report, dict):
        raise c.ColabError("qa_report.json 꼴이 다르다")
    verified = sorted(n for n in files if "/" not in n and n.endswith(".words.json"))
    # 대본과 말이 안 맞거나 확인하지 못한 낱말 시각. 이름을 바꿔 들이거나 최종본검사에 넘기지 않는다.
    unverified = sorted(n for n in files if "/" not in n and n.endswith(".words.unverified.json"))

    # 검수 결과가 가리키는 영상 지문. 대본이 없어 낱말 파일이 없어도 이 편의 지금 영상으로 만든 결과인지 늘 본다.
    metrics = report.get("metrics")
    if metrics is not None and not isinstance(metrics, dict):
        raise c.ColabError("qa_report.json의 metrics가 객체가 아니다")
    metric_shas, metrics_by_sha = set(), {}
    for m in (metrics or {}).values():
        sha = m.get("sha256") if isinstance(m, dict) else None
        if sha is not None:
            if not isinstance(sha, str) or not HEX64.match(sha.lower()):
                raise c.ColabError("qa_report.json의 영상 지문(metrics.*.sha256) 꼴이 잘못됐다")
            metric_shas.add(sha.lower())
            metrics_by_sha.setdefault(sha.lower(), []).append(m)
    if verified and r["manifest"] is not None:
        opts = r["manifest"].get("options") if isinstance(r["manifest"].get("options"), dict) else {}
        if opts.get("script") is None:
            raise c.SafetyError("대본 없이 돌린 검수인데 검증된 낱말(.words.json)이 들어 있다. 옛 파일이 섞였을 수 있어 들이지 않는다")
    sizes = None
    if r["manifest"] is not None:
        videos_in = [x for x in r["manifest"].get("inputs", []) if isinstance(x, dict) and x.get("role") == "video"]
        targets = {x["sha256"].lower() for x in videos_in if isinstance(x.get("sha256"), str) and HEX64.match(x["sha256"].lower())}
        if not targets:
            raise c.ColabError("이 작업의 manifest에 검수한 영상 지문이 없다")
        if metric_shas - targets:
            raise c.SafetyError("qa_report.json의 영상 지문이 이 작업에 올린 영상과 다르다")
        sizes = {x["size"] for x in videos_in} if videos_in and all(type(x.get("size")) is int for x in videos_in) else None
    else:
        if not isinstance(metrics, dict) or not metrics or any(not (isinstance(m, dict) and m.get("sha256")) for m in metrics.values()):
            raise c.SafetyError("로컬 회수 폴더의 qa_report.json에 영상 지문(metrics.*.sha256)이 없어 이 편의 결과인지 확인할 수 없다")
        targets = metric_shas
    hashes = {}
    for v in episode_videos(ep):
        if sizes and v.stat().st_size not in sizes:      # 드라이브 작업은 올린 크기와 다른 영상을 굳이 해시하지 않는다
            continue
        hashes.setdefault(c.sha256_file(v).lower(), []).append(v)
    if any(s not in hashes for s in targets):
        raise c.SafetyError("검수한 영상이 이 편 폴더의 지금 영상과 지문이 다르다(다시 구웠거나 다른 편이다). 결과를 들이지 않는다")

    # 낱말 파일이 믿을 만한지는 이름이 아니라 qa_report.json의 정렬 기록(metrics.*.alignment)으로 정한다.
    # 정렬이 통과한 영상의 .words.json만 들이고, 옆에 남은 옛 .words.unverified.json은 참고로만 적는다.
    expected = _expected_word_files(metrics)
    expected_verified_counts = {}
    for e in expected.values():
        if e["ok"] and e["sha"]:
            expected_verified_counts[e["sha"]] = expected_verified_counts.get(e["sha"], 0) + 1
    words, digests, docs = [], {"qa_report.json": report_sha}, {}
    if verified and not metrics:
        raise c.SafetyError("qa_report.json에 영상별 정렬 기록(metrics)이 없어 검증된 낱말(.words.json)을 믿을 수 없다. 들이지 않는다")
    for name in verified:
        data, digests[name] = _read_verified_bytes(r, name)
        doc = _json_bytes(data, name)
        _check_words_doc(doc, name)
        docs[name] = doc
    seen_counts = {}
    for name in verified:
        sha = docs[name]["source_sha256"].lower()
        seen_counts[sha] = seen_counts.get(sha, 0) + 1
    for sha, n in seen_counts.items():
        if n > expected_verified_counts.get(sha, 0) and expected_verified_counts.get(sha, 0) > 0:
            raise c.SafetyError("회수 폴더에 보고서의 검증된 영상 수보다 많은 낱말 파일이 섞여 있다. 새 폴더로 다시 회수하거나 옛 낱말 파일을 지운다")
    for name in verified:
        doc = docs[name]
        sha = doc["source_sha256"].lower()
        if r["manifest"] is not None and sha not in targets:
            raise c.SafetyError(f"{name}을 만든 영상이 이 작업에 올린 영상이 아니다. 최종본검사에 넘기지 않는다")
        declared = doc.get("source")
        e = expected.get(_name_key(name))
        if e is None or not e["ok"]:
            same_sha = metrics_by_sha.get(sha, [])
            if e is not None or not same_sha or not any(_alignment_ok(m.get("alignment")) for m in same_sha):
                raise c.SafetyError(f"{name}에 해당하는 영상의 qa_report.json 정렬 기록이 검증 통과가 아니다. 옛 낱말 파일이 섞였거나 대본 정렬이 확인되지 않았다")
            raise c.SafetyError(f"{name}이 qa_report.json의 어느 정렬 통과 영상 이름과도 맞지 않는다. 옛 낱말 파일이 섞였을 수 있어 들이지 않는다")
        if e["sha"] != sha:              # 보고서에 지문이 없으면 이름만으로는 믿지 않는다
            raise c.SafetyError(f"{name}의 원본 지문이 qa_report.json에 적힌 그 영상의 지문과 다르다. 옛 낱말 파일이 섞였을 수 있어 들이지 않는다")
        candidates = hashes.get(sha) or []
        if not candidates:
            raise c.SafetyError(f"{name}을 만든 영상이 이 편 폴더의 어느 영상과도 지문이 다르다. 최종본검사에 넘기지 않는다")
        video, compatible, note = candidates[0], True, None
        if isinstance(declared, str) and declared.strip():
            same = [v for v in candidates if _same_name(v.name, declared)]
            if same:
                video = same[0]
            else:
                compatible = False
                note = f"지문은 같지만 낱말의 원본 이름({declared})과 영상 이름({candidates[0].name})이 달라 최종본검사가 제외한다"
        words.append({"file": name, "video": video, "source": declared, "words": len(doc["words"]),
                      "final_check_compatible": compatible, "note": note})
    dest = inside(ep, *QA_DIR, what="검수 보관 폴더")
    names = ["qa_report.json", *verified]
    meta = {"schema": QA_META_SCHEMA, "job_id": r["job_id"], "verified": r["verified"], "source": r["source"],
            "imported_at": c.now_iso(), "managed_files": {n: digests[n] for n in names}}
    targets_out = [(inside(dest, n), "/".join((*QA_DIR, n))) for n in (*names, QA_META)]
    conflicts = _check_conflicts(targets_out, overwrite)

    # 앞선 검수적용이 메타에 관리 파일로 적어 둔 낱말 시각 가운데 이번 결과에 없고, 들인 뒤 아무도 고치지 않은 것만 치운다.
    # 메타가 없거나 메타에 없는 파일(사람이 고쳐 둔 수동교정.words.json 같은 것)은 보지 않는다. 들인 뒤 고친 파일과
    # 지문이 없는 옛 판 메타의 파일은 고쳤는지 알 수 없어 남기고 kept_modified로 알린다.
    def scan_stale():
        if not dest.is_dir():
            return [], []
        managed = _qa_managed(dest)
        drop, kept = [], []
        for n in sorted(managed):
            if not n.endswith(".words.json") or n in verified or c.is_link(dest / n) or not (dest / n).is_file():
                continue
            if isinstance(managed, dict) and c.sha256_file(dest / n).lower() == managed[n]:
                drop.append(n)
            else:
                kept.append(n)
        return drop, kept

    def stale_names():
        return scan_stale()[0]
    stale_now, kept_now = scan_stale()
    stale = ["/".join((*QA_DIR, n)) for n in stale_now]
    conflicts += stale
    ready = [w for w in words if w["final_check_compatible"]]
    command_argv = [["python", "-I", "-X", "utf8", "tools/최종본검사.py", str(w["video"]), "--받아쓰기", str(dest / w["file"])] for w in ready]
    commands = [f"python -I -X utf8 tools/최종본검사.py {_ps_quote(w['video'])} --받아쓰기 {_ps_quote(dest / w['file'])}" for w in ready]
    info = {"ok": True, "exit_code": c.EXIT_OK, "dry_run": not execute, "episode": str(ep), "job_id": r["job_id"], "verified": r["verified"],
            "dest": str(dest), "files": ["/".join((*QA_DIR, n)) for n in (*names, QA_META)], "conflicts": conflicts,
            "stale": stale, "removed_stale": [], "kept_modified": ["/".join((*QA_DIR, n)) for n in kept_now],
            "words": [{**w, "video": str(w["video"]), "dest": str(dest / w["file"])} for w in words],
            "unverified_words": [{"file": n, "note": "대본과 말이 안 맞거나 확인하지 못한 시각이라 들이지 않았다. 참고로만 본다"} for n in unverified],
            # 미리 보기에서는 파일이 아직 없으니 바로 돌릴 수 없다. 적용하면 넘길 수 있는지는 would_be_ready_for_final_check로 본다.
            "ready_for_final_check": bool(commands) and execute, "would_be_ready_for_final_check": bool(commands),
            "commands": commands, "command_argv": command_argv,
            "counts": {k: len(report.get(k) or []) if isinstance(report.get(k), list) else 0 for k in ("걸림", "확인", "통과")},
            "recovered_journal": recovered, "pending_journal": not execute and _pending_journal(ep)}
    if not execute:
        return info
    if conflicts and not overwrite:
        raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {', '.join(conflicts)}")

    def find_stale():
        return [(inside(dest, n), "/".join((*QA_DIR, n))) for n in stale_names()]
    specs = [{"dst": inside(dest, n), "rel": "/".join((*QA_DIR, n)), "src": files[n], "expected_sha256": digests[n]} for n in names]
    specs.append({"dst": inside(dest, QA_META), "rel": "/".join((*QA_DIR, QA_META)),
                  "data": (json.dumps(meta, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")})
    info["removed_stale"] = _commit_files(ep, specs, overwrite, find_stale)
    warn = _log_usage({"kind": "검수적용", "workflow": "qa", "job_id": r["job_id"], "verified": r["verified"], "words": len(words), "unverified": len(unverified)})
    if warn:
        info["usage_warning"] = warn
    return info
