"""코랩 작업을 허깅페이스 비공개 Dataset 저장소로 주고받는다(드라이브 연결 팝업 없이).

- 공개 저장소는 절대 쓰지 않는다. 읽기 전에도, 올리기 전에도 private인지 다시 본다.
- 받은 작업은 상태 폴더의 hf_jobs/<저장소별 폴더>/<리비전 앞 12자>/<slug>/<job_id>에 통째로 바꿔 끼운다. 이 폴더를 그대로 job_specs.verify_result에 넘기면
  드라이브 작업과 똑같이 manifest와 산출물 SHA-256을 검증한다.
- 토큰은 코드나 기록에 적지 않는다. 오류 글에서도 가린다.
"""
import datetime as dt
import hashlib
import inspect
import os
import re
import shutil
import sys
import time
import uuid
from pathlib import Path

from . import common as c

DEFAULT_HF_REPO = "q121235/synk-colab-jobs"
REPO_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")
JOB_SUBPATH_RE = re.compile(r"^jobs/(radio|post|qa|pattern)/((?:radio|post|qa|pattern)_\d{8}_\d{6}_[0-9a-f]{8})/(.+)$")
JOB_RE = re.compile(r"^(radio|post|qa|pattern)_\d{8}_\d{6}_[0-9a-f]{8}$")
LOCK_NAME = ".running.lock"
TOKEN_RE = re.compile(r"hf_[A-Za-z0-9]{20,}")      # common.py의 열쇠 꼴과 같다. hf_transfer 같은 이름은 가리지 않는다
BEARER_RE = re.compile(r"(?i)bearer\s+\S+")


def validate_repo_id(repo_id):
    text = str(repo_id or "")
    if not REPO_ID_RE.match(text) or ".." in text:
        raise c.SafetyError("HF 저장소 이름 꼴이 잘못됐다")
    return text


def _known_token():
    """가릴 때만 쓰는 토큰. 없으면 None이고 절대 실패하지 않는다."""
    tok = os.environ.get("HF_TOKEN")
    if tok:
        return tok
    try:
        from huggingface_hub import get_token
        return get_token()
    except Exception:
        return None


def get_hf_token():
    tok = _known_token()
    if not tok:
        raise c.ColabError("허깅페이스 로그인 토큰이 없다(huggingface-cli login이나 HF_TOKEN 환경변수)")
    return tok


def _scrub(text, token=None):
    out = str(text)
    if token:
        out = out.replace(token, "[토큰 가림]")
    out = BEARER_RE.sub("[토큰 가림]", out)
    return TOKEN_RE.sub("[토큰 가림]", out)


def _make_api():
    try:
        from huggingface_hub import HfApi
    except ImportError:
        raise c.ColabError("huggingface_hub가 없다: python -m pip install huggingface_hub") from None
    return HfApi(token=get_hf_token())


def _not_found(e):
    if type(e).__name__ in ("RepositoryNotFoundError", "EntryNotFoundError", "RevisionNotFoundError"):
        return True
    response = getattr(e, "response", None)
    return getattr(response, "status_code", None) == 404


def _call(fn, *args, **kwargs):
    """허깅페이스 요청. 우리 오류는 그대로, 남의 오류는 토큰을 가린 ColabError로 바꾼다."""
    try:
        return fn(*args, **kwargs)
    except c.ColabError:
        raise
    except Exception as e:
        if _not_found(e):
            raise
        raise c.ColabError(_scrub(f"허깅페이스 요청 실패: {type(e).__name__}: {e}", _known_token())[:500]) from None


def _supported(fn, **kw):
    """fn이 받는 키워드만 고른다. 값이 None이면 넘기지 않는다(옛 huggingface_hub와 시험용 가짜 API 호환)."""
    kw = {k: v for k, v in kw.items() if v is not None}
    if not kw:
        return {}
    try:
        params = inspect.signature(fn).parameters
    except (TypeError, ValueError):
        return {}
    if any(p.kind is inspect.Parameter.VAR_KEYWORD for p in params.values()):
        return kw
    return {k: v for k, v in kw.items() if k in params}


def _check_private(info, repo_id):
    if getattr(info, "private", None) is not True:
        raise c.SafetyError(f"공개 허깅페이스 저장소({repo_id})는 코랩 작업에 쓰지 않는다. 비공개(private)만 허용한다")
    return info


def ensure_private_dataset(repo_id=None, api=None, create=True):
    """비공개 Dataset 저장소의 정보를 돌려준다. 없으면 만들거나(create) None. 공개면 끝 코드 2로 막는다."""
    repo_id = validate_repo_id(repo_id or DEFAULT_HF_REPO)
    api = api or _make_api()
    try:
        return _check_private(_call(api.dataset_info, repo_id), repo_id)
    except c.ColabError:
        raise
    except Exception as e:
        if not _not_found(e):
            raise
    if not create:
        return None
    _call(api.create_repo, repo_id, repo_type="dataset", private=True, exist_ok=True)
    try:
        info = _call(api.dataset_info, repo_id)
    except c.ColabError:
        raise
    except Exception:
        raise c.ColabError(f"허깅페이스 저장소를 만들었는데 읽을 수 없다: {repo_id}") from None
    return _check_private(info, repo_id)


def _no_links(folder):
    folder = Path(folder)
    if c.is_link(folder):
        raise c.SafetyError("올릴 작업 폴더가 링크나 정션이다")
    for root, dirs, files in os.walk(folder):
        for name in dirs + files:
            if c.is_link(Path(root) / name):
                raise c.SafetyError(f"올릴 작업 폴더 안에 링크나 정션이 있다: {name}")


def upload_job(local_job_dir, workflow_slug, job_id, repo_id=None, api=None):
    """manifest.json과 inputs/를 한 커밋으로 올린다. 노트북은 커밋이 끝난 뒤에야 작업을 볼 수 있다."""
    repo_id = validate_repo_id(repo_id or DEFAULT_HF_REPO)
    if workflow_slug not in c.SLUG_TO_WORKFLOW or not JOB_RE.match(str(job_id)) or not str(job_id).startswith(workflow_slug + "_"):
        raise c.SafetyError("작업 번호나 종류가 잘못됐다")
    api = api or _make_api()
    ensure_private_dataset(repo_id, api=api, create=True)
    local = Path(local_job_dir)
    if not (local / "manifest.json").is_file():
        raise c.ColabError("올릴 작업 폴더에 manifest.json이 없다")
    _no_links(local)
    path = f"jobs/{workflow_slug}/{job_id}"
    op_add = _commit_op_add() if callable(getattr(api, "create_commit", None)) else None
    if ensure_private_dataset(repo_id, api=api, create=False) is None:      # 올리기 바로 앞에서 다시 본다
        raise c.ColabError(f"허깅페이스 저장소가 없다: {repo_id}")
    if op_add is not None:                      # inputs/*와 manifest.json을 꼭 한 커밋으로: 노트북이 반쪽 작업을 볼 일이 없다
        files = sorted(p for p in local.rglob("*") if p.is_file())
        ops = [op_add(path_in_repo=f"{path}/{p.relative_to(local).as_posix()}", path_or_fileobj=str(p)) for p in files]
        _call(api.create_commit, repo_id=repo_id, repo_type="dataset", operations=ops, commit_message=f"stage {job_id}")
    else:
        _call(api.upload_folder, repo_id=repo_id, repo_type="dataset", folder_path=str(local), path_in_repo=path,
              commit_message=f"stage {job_id}")
    warnings = []
    _check_after_commit(api, repo_id, warnings)
    return {"repo_id": repo_id, "path_in_repo": path, **({"warnings": warnings} if warnings else {})}


def _check_after_commit(api, repo_id, warnings=None):
    """커밋 바로 뒤에 저장소가 아직 비공개인지 한 번 더 본다. 공개로 바뀐 것을 확인했을 때만 끝 코드 2로 알린다.

    커밋은 이미 끝났으니, 이 확인 요청만 망 오류로 실패하면 준비를 실패로 돌리지 않고 경고만 남긴다(다시 준비해 작업이 겹치지 않게).
    """
    try:
        info = _call(api.dataset_info, repo_id)
    except Exception as e:
        text = f"경고: 올린 뒤 허깅페이스 저장소({repo_id})가 비공개인지 다시 보지 못했다(커밋은 끝났다): {describe_error(e)}"
        print(text, file=sys.stderr)
        if warnings is not None:
            warnings.append(text)
        return None
    if getattr(info, "private", None) is False:
        raise c.SafetyError(f"올리는 사이 허깅페이스 저장소({repo_id})가 공개로 바뀌었다. 허깅페이스에서 즉시 비공개로 되돌리고 확인한다")
    return info


def _conflict(e):
    """parent_commit을 건 사이 남이 먼저 커밋했다(412나 409)."""
    code = getattr(getattr(e, "response", None), "status_code", None)
    return code in (409, 412) or any(k in str(e) for k in ("412", "Precondition Failed", "parent commit", "parent_commit"))


def _commit_op_add():
    try:
        from huggingface_hub import CommitOperationAdd
    except ImportError:
        return None
    return CommitOperationAdd


def _repo_dir_name(repo_id):
    """저장소마다 캐시를 나누는 폴더 이름: 안전한 글자만 남긴 이름과 sha256 앞 8자리."""
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", str(repo_id)).strip("._") or "repo"
    return f"{safe[:60]}_{hashlib.sha256(str(repo_id).encode('utf-8')).hexdigest()[:8]}"


REPO_DIR_RE = re.compile(r"^[A-Za-z0-9._-]+_[0-9a-f]{8}$")
REV_RE = re.compile(r"^[0-9a-f]{12}$")


def _guard_dir(p):
    """보호 폴더면, 또는 이미 있는 그 폴더 자체가 심볼릭 링크나 정션이면 막는다."""
    p = Path(p)
    if c._protected_hit(os.path.abspath(p)) or c._protected_hit(os.path.realpath(p)):
        raise c.SafetyError("보호 폴더에는 받지 않는다")
    if os.path.lexists(p):
        parent_real = os.path.realpath(os.path.dirname(os.path.abspath(p)))
        expect = os.path.join(parent_real, os.path.basename(os.path.abspath(p)))
        if os.path.islink(p) or c.is_link(p) or os.path.normcase(os.path.realpath(p)) != os.path.normcase(expect):
            raise c.SafetyError(f"받을 폴더가 링크나 정션이다: {p.name}")
    return p


def _files(api, repo_id, revision=None):
    fn = api.list_repo_files
    return list(_call(fn, repo_id=repo_id, repo_type="dataset", **_supported(fn, revision=revision)))


def _download(api, repo_id, remote, local_dir, revision=None):
    fn = getattr(api, "hf_hub_download", None) or getattr(api, "download_file", None)
    if fn is None:
        from huggingface_hub import hf_hub_download
        return Path(_call(hf_hub_download, repo_id=repo_id, repo_type="dataset", filename=remote, local_dir=str(local_dir),
                          force_download=True, token=get_hf_token(), **({"revision": revision} if revision else {})))
    return Path(_call(fn, repo_id=repo_id, repo_type="dataset", filename=remote, local_dir=str(local_dir), force_download=True,
                      **_supported(fn, revision=revision)))


def _read_remote_json(api, repo_id, remote):
    tmp = c.state_dir() / "hf_tmp" / uuid.uuid4().hex[:12]
    tmp.mkdir(parents=True)
    try:
        return c.read_json(_download(api, repo_id, remote, tmp))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _group(files):
    """{job_id: (slug, {작업 폴더 안 상대 경로})}"""
    jobs = {}
    for f in files:
        m = JOB_SUBPATH_RE.match(f)
        if m and m.group(2).startswith(m.group(1) + "_"):
            jobs.setdefault(m.group(2), (m.group(1), set()))[1].add(m.group(3))
    return {k: v for k, v in jobs.items() if "manifest.json" in v[1]}


def lock_expired(value, now=None):
    """원격 .running.lock이 끊겼나. expires_at이 없거나 읽을 수 없거나 지난 시각이면 끊긴 것이다.

    노트북은 expires_at을 UTC 기준 epoch 초로 쓴다. ISO 시각 글도 받는다.
    """
    now = time.time() if now is None else now
    raw = value.get("expires_at") if isinstance(value, dict) else None
    if isinstance(raw, bool) or raw is None:
        return True
    if isinstance(raw, (int, float)):
        when = float(raw)
    elif isinstance(raw, str):
        try:
            when = float(raw)
        except ValueError:
            try:
                parsed = dt.datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
            except ValueError:
                return True
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=dt.timezone.utc)
            when = parsed.timestamp()
    else:
        return True
    return not (when == when) or when <= now           # NaN도 끊긴 것으로 본다


def list_jobs(repo_id=None, api=None, limit=20):
    repo_id = validate_repo_id(repo_id or DEFAULT_HF_REPO)
    api = api or _make_api()
    if ensure_private_dataset(repo_id, api=api, create=False) is None:
        return []
    out = []
    rows = sorted(_group(_files(api, repo_id)).items(), key=lambda x: x[0].split("_", 1)[1], reverse=True)
    for job_id, (slug, names) in (rows if limit is None or limit <= 0 else rows[:limit]):      # limit None이나 0 이하면 모두
        if "result.json" in names:
            status = "done"
            try:
                value = _read_remote_json(api, repo_id, f"jobs/{slug}/{job_id}/result.json")
                if isinstance(value, dict) and isinstance(value.get("status"), str):
                    status = value["status"]
            except Exception:
                pass
        elif LOCK_NAME in names:              # 만료됐거나 읽을 수 없는 잠금은 돌고 있는 것과 구분해 stale_lock으로 알린다
            try:
                lock = _read_remote_json(api, repo_id, f"jobs/{slug}/{job_id}/{LOCK_NAME}")
            except Exception:
                lock = None
            status = "stale_lock" if lock_expired(lock) else "running"
        else:
            status = "waiting"
        out.append({"job_id": job_id, "workflow": slug, "status": status, "storage": "hf", "repo_id": repo_id})
    return out


def _wanted(rel, include_inputs):
    if rel in ("manifest.json", "result.json"):
        return True
    top = rel.split("/", 1)[0]
    return top == "outputs" or (include_inputs and top == "inputs")


def _swap_dir(new, target, root=None):
    """target을 new로 통째로 바꾼다. 도중에 실패해도 반쪽 폴더가 target 자리에 남지 않는다.

    root를 주면 밀려난 옛 폴더를 지우기 전에 그 위 모든 폴더가 안전한지(_safe_under) 보고, 아니면 남겨 둔다.
    """
    target.parent.mkdir(parents=True, exist_ok=True)
    old = target.with_name(f".{target.name}.old.{uuid.uuid4().hex[:8]}")
    had = target.exists()
    if had:
        os.replace(target, old)
    try:
        os.replace(new, target)
    except BaseException:
        if had:
            os.replace(old, target)
        raise
    if had and (root is None or _safe_under(root, old)):
        shutil.rmtree(old, ignore_errors=True)


def hf_cache_root():
    return c.state_dir() / "hf_jobs"


STALE_TEMP_SEC = 3600
REV_MARK = ".hf_rev"                    # 고정 리비전을 끝까지 받았다는 표식. 내용은 전체 리비전 글이다
INPUTS_MARK = ".hf_inputs"              # 입력까지 함께 받았다는 표식


def _safe_under(root, path):
    """root에서 path까지 내려가는 모든 폴더(root와 path 포함)가 링크·정션·보호 폴더가 아니고,
    path의 실제 자리가 root의 실제 자리 안쪽일 때만 참이다. 지우기 바로 앞에서 부른다."""
    try:
        root_abs, path_abs = Path(os.path.abspath(root)), Path(os.path.abspath(path))
        rel = path_abs.relative_to(root_abs)
    except (ValueError, OSError, TypeError):
        return False
    part = root_abs
    for name in ("", *rel.parts):
        part = part / name if name else part
        if c.is_link(part) or c._protected_hit(os.path.abspath(part)) or c._protected_hit(os.path.realpath(part)):
            return False
    real_root = os.path.normcase(os.path.realpath(root_abs))
    real = os.path.normcase(os.path.realpath(path_abs))
    if real == real_root:
        return False
    try:
        return os.path.commonpath([real, real_root]) == real_root
    except ValueError:                  # 다른 드라이브
        return False


def _newest_mtime(p):
    """폴더와 그 안 모든 파일·폴더 가운데 가장 늦은 수정 시각. 큰 파일을 아직 받는 중이면 지금에 가깝다.

    링크·정션·보호 폴더 안으로는 들어가지 않고, 링크인 파일의 시각도 재지 않는다.
    """
    newest = os.lstat(p).st_mtime
    for top, dirs, files in os.walk(p, followlinks=False):
        dirs[:] = [d for d in dirs if not c.is_link(Path(top) / d) and not c._protected_hit(os.path.abspath(Path(top) / d))]
        for name in dirs + [fn for fn in files if not c.is_link(Path(top) / fn)]:
            try:
                newest = max(newest, os.lstat(os.path.join(top, name)).st_mtime)
            except OSError:
                pass
    return newest


def _sweep_stale(root, max_age=STALE_TEMP_SEC, now=None):
    """끊긴 받기가 남긴 .tmp_*와 바꿔 끼우다 남은 .<id>.old.* 폴더 가운데 한 시간 넘게 아무것도 바뀌지 않은 것만 치운다."""
    now = time.time() if now is None else now
    for folder in _cache_dirs(root):
        if _unsafe(folder):
            continue
        try:
            names = list(folder.iterdir())
        except OSError:
            continue
        for p in names:
            if not (p.name.startswith(".tmp_") or (p.name.startswith(".") and ".old." in p.name)):
                continue
            try:
                if _unsafe(p) or now - _newest_mtime(p) < max_age:
                    continue
            except OSError:
                continue
            if _safe_under(root, p):            # 위로 거슬러 어느 폴더든 정션으로 바뀌었으면 지우지 않는다
                shutil.rmtree(p, ignore_errors=True)


def _unsafe(p):
    """링크나 정션, 또는 보호 폴더면 그 안으로 들어가지 않는다."""
    return c.is_link(p) or bool(c._protected_hit(os.path.abspath(p)) or c._protected_hit(os.path.realpath(p)))


def _subdirs(folder, pattern):
    """이름이 맞는 하위 폴더(링크·정션·보호 폴더는 뺀다)."""
    if _unsafe(folder):
        return []
    try:
        return [p for p in Path(folder).iterdir() if pattern.match(p.name) and p.is_dir() and not _unsafe(p)]
    except OSError:
        return []


def _repo_dirs(root):
    """캐시 루트 아래 저장소별 폴더(링크는 뺀다)."""
    return _subdirs(root, REPO_DIR_RE)


def _slug_parents(root):
    """[(잠금을 두는 폴더, 종류 폴더들의 부모)]: 옛 root, root/<저장소>, root/<저장소>/<리비전>."""
    root = Path(root)
    if _unsafe(root):
        return []
    out = [(root, root)]
    for repo_dir in _repo_dirs(root):
        out += [(repo_dir, repo_dir), *((repo_dir, rev) for rev in _subdirs(repo_dir, REV_RE))]
    return out


def _cache_dirs(root):
    """저장소별 폴더, 리비전 폴더와 그 아래 종류 폴더들. 옛 배치(root/<종류>, root/<저장소>/<종류>)도 함께 돈다."""
    return [d for _, parent in _slug_parents(root) for d in (parent, *(parent / s for s in c.SLUG_TO_WORKFLOW))]


def prune_cache(root=None, keep_latest=5, keep=(), max_age=STALE_TEMP_SEC, now=None):
    """받아 둔 작업 캐시를 저장소와 종류마다(리비전 폴더를 모두 합쳐) 최근 keep_latest개만 남긴다.

    한 시간 안에 받은 것과 keep(작업 번호나 폴더 경로)은 지우지 않는다. 링크·정션인 폴더는 어느 깊이든 들어가지 않는다. 지운 이름 목록.
    """
    now = time.time() if now is None else now
    root = Path(root) if root else hf_cache_root()
    removed, groups = [], {}
    for base, parent in _slug_parents(root):
        for s in c.SLUG_TO_WORKFLOW:
            groups.setdefault((base, s), []).extend(_subdirs(parent / s, JOB_RE))
    for (base, _), jobs in groups.items():
        jobs.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        for p in jobs[keep_latest:]:
            if p.name in keep or str(p) in keep or now - p.stat().st_mtime < max_age:
                continue
            lock = base / f".{p.name}.lock"
            with c.FileLock(lock):
                if not _safe_under(root, p):
                    continue
                shutil.rmtree(p, ignore_errors=True)
            removed.append(p.name)
    _prune_empty(root, max_age=max_age, now=now)
    return removed


def _prune_empty(root, max_age=STALE_TEMP_SEC, now=None):
    """빈 종류 폴더와 리비전 폴더를 치운다. 한 시간 넘게 바뀌지 않은 빈 폴더만, 저장소 폴더의 나무 잠금 안에서 지운다.

    받기는 같은 잠금 안에서 부모 폴더를 만들고 바꿔 끼우므로, 방금 만든 새 리비전 부모를 지워 이동을 깨뜨리지 않는다.
    """
    now = time.time() if now is None else now
    for repo_dir in _repo_dirs(root):
        for rev in _subdirs(repo_dir, REV_RE):
            with c.FileLock(repo_dir / TREE_LOCK):
                for empty in [*(rev / s for s in c.SLUG_TO_WORKFLOW), rev]:
                    try:
                        if (empty.is_dir() and not any(empty.iterdir()) and now - os.lstat(empty).st_mtime >= max_age
                                and _safe_under(root, empty)):
                            empty.rmdir()
                    except OSError:
                        pass


TREE_LOCK = ".tree.lock"


def _rev_complete(target, rev, include_inputs=False):
    """target이 같은 불변 리비전을 끝까지 받아 둔 폴더인가."""
    try:
        if not isinstance(rev, str) or not rev or c.is_link(target) or not (target / "manifest.json").is_file():
            return False
        if (target / REV_MARK).read_text(encoding="utf-8").strip() != rev:
            return False
        return not include_inputs or (target / INPUTS_MARK).is_file()
    except OSError:
        return False


def download_job(job_id, repo_id=None, api=None, cache_root=None, include_inputs=False):
    """비공개 저장소의 작업을 받아 로컬 작업 폴더(Path)를 돌려준다. 입력 영상과 소리는 기본으로 받지 않는다."""
    text = str(job_id)
    if not JOB_RE.match(text):
        raise c.SafetyError("job_id 꼴이 잘못됐다")
    slug = text.split("_", 1)[0]
    repo_id = validate_repo_id(repo_id or DEFAULT_HF_REPO)
    api = api or _make_api()
    info = ensure_private_dataset(repo_id, api=api, create=False)
    if info is None:
        raise c.ColabError(f"허깅페이스 저장소가 없다: {repo_id}")
    rev = getattr(info, "sha", None)           # 목록과 파일을 같은 커밋에서 받는다. 받는 사이 새 커밋이 와도 섞이지 않는다
    prefix = f"jobs/{slug}/{text}/"
    rels = [f[len(prefix):] for f in _files(api, repo_id, revision=rev) if f.startswith(prefix)]
    if "manifest.json" not in rels:
        raise c.ColabError(f"HF 저장소에 작업이 없다: {text}")
    rels = [r for r in rels if _wanted(r, include_inputs)]
    for r in rels:
        c.safe_relative(r)                      # 경로 탈출과 쓸 수 없는 이름을 받기 전에 모두 막는다
    root = Path(cache_root) if cache_root else hf_cache_root()
    repo_dir = root / _repo_dir_name(repo_id)          # 저장소마다 캐시를 나눈다: 다른 저장소의 같은 작업 번호와 섞이지 않는다
    rev_dir = repo_dir / rev[:12] if isinstance(rev, str) and REV_RE.match(rev[:12]) else repo_dir
    slug_dir = rev_dir / slug                          # 리비전마다 따로 받는다: 다른 커밋을 동시에 받아도 같은 폴더를 덮지 않는다
    target = slug_dir / text
    for p in (root, repo_dir, rev_dir, slug_dir, target):
        _guard_dir(p)
    _sweep_stale(root)
    fixed = rev_dir != repo_dir                        # 리비전이 고정돼 있으면 그 폴더는 불변이다: 다 받아 둔 것은 다시 받거나 덮지 않는다
    lock = repo_dir / f".{text}.lock"
    if fixed and _rev_complete(target, rev, include_inputs):
        with c.FileLock(lock):
            for p in (root, repo_dir, rev_dir, slug_dir, target):
                _guard_dir(p)
            if _rev_complete(target, rev, include_inputs):
                os.utime(target)                       # 방금 쓴 것으로 표시해 다른 정리가 검증 도중 지우지 않게 한다
                return target
    tmp = repo_dir / f".tmp_{uuid.uuid4().hex[:12]}"
    tmp.mkdir(parents=True)
    try:
        try:
            for r in rels:
                got = _download(api, repo_id, prefix + r, tmp, revision=rev)
                want = tmp / prefix / r
                if Path(os.path.realpath(got)) != Path(os.path.realpath(want)):
                    want.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(got, want)
            new = tmp / "jobs" / slug / text
            _no_links(new)
            if fixed:
                (new / REV_MARK).write_text(rev, encoding="utf-8")
                if include_inputs:
                    (new / INPUTS_MARK).write_text("1", encoding="utf-8")
            lock.parent.mkdir(parents=True, exist_ok=True)
            with c.FileLock(lock):
                for p in (repo_dir, rev_dir, slug_dir, target):      # 받는 사이 링크로 바꿔치기됐으면 바꿔 끼우지 않는다
                    _guard_dir(p)
                if fixed and _rev_complete(target, rev, include_inputs):
                    os.utime(target)                   # 다른 받기가 같은 커밋을 먼저 채웠다: 그 폴더를 검증 중일 수 있으니 덮지 않는다
                    return target
                with c.FileLock(repo_dir / TREE_LOCK):     # 빈 부모 폴더 정리와 엇갈리지 않게 부모 만들기와 바꿔 끼우기를 함께 묶는다
                    _swap_dir(new, target, root=root)
        except c.SafetyError:
            raise
        except BaseException:
            if fixed and _rev_complete(target, rev, include_inputs):
                return target                          # 받는 사이 다른 받기가 같은 커밋을 다 채웠다: 임시 폴더만 버린다
            raise
    finally:
        if _safe_under(root, tmp):
            shutil.rmtree(tmp, ignore_errors=True)
    try:
        prune_cache(root, keep=(str(target),))
    except OSError:
        pass                                   # 캐시 정리는 덤이다. 못 해도 받은 작업은 그대로 쓴다
    return target


def upload_notebooks(notebook_paths, repo_id=None, api=None, only_changed=True):
    """노트북을 notebooks/<이름>에 올린다. 이미 같은 바이트면 올리지 않는다. 올린 이름 목록을 돌려준다.

    올리기 전에 첫 칸을 STORAGE = "hf", HF_REPO_ID = repo_id로 맞춘다. 그래서 --hf레포로 다른 저장소를 골라도
    통합 노트북과 작업 노트북이 모두 그 저장소를 읽는다.
    """
    from .build_notebooks import ALL_NOTEBOOK, NOTEBOOKS, OUT_DIR, adapt_notebook_bytes
    repo_id = validate_repo_id(repo_id or DEFAULT_HF_REPO)
    api = api or _make_api()
    paths = list(map(Path, notebook_paths))
    names = {p.name for p in paths}
    if ALL_NOTEBOOK in names:                   # 00은 01~05의 해시를 품는다: 늘 다섯 개를 함께 다룬다
        paths += [OUT_DIR / n for n in NOTEBOOKS if n not in names]
    prepared = []
    for p in paths:
        if p.suffix.lower() != ".ipynb" or not p.is_file() or c.is_link(p):
            raise c.ColabError(f"노트북이 아니다: {p.name}")
        data = adapt_notebook_bytes(p.read_bytes(), storage="hf", hf_repo=repo_id)
        c.check_public_bytes(data, p.name, code=True)
        prepared.append((p.name, f"notebooks/{p.name}", data))
    op_add = _commit_op_add() if callable(getattr(api, "create_commit", None)) else None
    for n in range(3):
        head = getattr(ensure_private_dataset(repo_id, api=api, create=True), "sha", None)
        present = set(_files(api, repo_id, revision=head)) if only_changed else set()
        staged = []
        for name, remote, data in prepared:
            if only_changed and remote in present:
                tmp = c.state_dir() / "hf_tmp" / uuid.uuid4().hex[:12]
                tmp.mkdir(parents=True)
                try:
                    same = _download(api, repo_id, remote, tmp, revision=head).read_bytes() == data
                except Exception:
                    same = False
                finally:
                    shutil.rmtree(tmp, ignore_errors=True)
                if same:
                    continue
            staged.append((name, remote, data))
        if any(name == ALL_NOTEBOOK for name, _, _ in staged):
            staged = prepared                   # 00이 바뀌면 다섯 개를 한 커밋에: 00의 해시와 01~05가 한순간도 어긋나지 않는다
        if not staged:
            return []
        try:                                    # 읽은 머리 커밋에만 올린다. 그사이 남이 노트북을 바꿨으면(412) 다시 읽고 맞춘다
            if op_add is not None:
                ops = [op_add(path_in_repo=remote, path_or_fileobj=data) for _, remote, data in staged]
                api.create_commit(repo_id=repo_id, repo_type="dataset", operations=ops,
                                  commit_message="notebooks " + ", ".join(name for name, _, _ in staged),
                                  **_supported(api.create_commit, parent_commit=head))
            else:                               # create_commit이 없는 옛 판: 파일마다 바로 앞 커밋을 parent_commit으로 이어 건다
                cur_head = head                 # 그사이 남이 커밋하면 412로 멈추고 처음부터 다시 읽어 다섯 개를 다시 맞춘다
                for name, remote, data in staged:
                    res = api.upload_file(path_or_fileobj=data, path_in_repo=remote, repo_id=repo_id, repo_type="dataset",
                                          commit_message=f"notebook {name}",
                                          **_supported(api.upload_file, parent_commit=cur_head))
                    cur_head = getattr(res, "oid", None) or getattr(
                        ensure_private_dataset(repo_id, api=api, create=False), "sha", None)    # 커밋 번호를 돌려주지 않는 판은 머리를 다시 읽는다
            break
        except c.ColabError:
            raise
        except Exception as e:
            if n < 2 and _conflict(e):
                continue
            raise c.ColabError(_scrub(f"허깅페이스 요청 실패: {type(e).__name__}: {e}", _known_token())[:500]) from None
    _check_after_commit(api, repo_id)
    return [name for name, _, _ in staged]


def describe_error(e):
    """상태 표시용 한 줄. 토큰은 가린다."""
    return _scrub(f"{type(e).__name__}: {e}", _known_token())[:300]

