"""1, 2, 3, 5번 작업의 준비(파일 담기), 익명 자료 만들기, 결과 회수."""
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import struct
import uuid
from pathlib import Path

from . import common as c

VIDEO = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}
IMAGE = {".png", ".jpg", ".jpeg", ".webp"}
TEXT = {".txt", ".md", ".json"}
POST_STEPS = ("mask", "color_grade", "rife_blur", "upscale_seedvr2")
NOTEBOOK_DIR = Path(__file__).resolve().parent / "notebooks"
JINGLE_SAMPLES = 86400            # 1.800초 @ 48kHz
MODELS = ("qwen3-4b", "qwen3-8b", "qwen3-14b")
LANG_RE = re.compile(r"^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$")
JOB_RE = re.compile(r"^(radio|post|qa|pattern)_\d{8}_\d{6}_[0-9a-f]{8}$")
ALL_NOTEBOOK = "00_synk_colab_all.ipynb"      # 허깅페이스 저장소의 대기 작업을 모두 차례대로 돌리는 노트북


def new_job_id(workflow):
    return f"{c.WORKFLOWS[workflow]['slug']}_{dt.datetime.now(c.KST):%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:8]}"


# ── 준비 공통 ──────────────────────────────────────────────────────────

class JobBuilder:
    """작업 폴더를 채우고 manifest.json을 맨 마지막에 쓴다. 노트북은 manifest가 있는 폴더만 집는다."""

    def __init__(self, workflow, stage_root=None):
        self.workflow = workflow
        self.job_id = new_job_id(workflow)
        if stage_root is None:
            root = c.ensure_drive_layout()
            self.dir = c.assert_drive_write_path(root / "jobs" / c.WORKFLOWS[workflow]["slug"] / self.job_id)
        else:                                  # 허깅페이스로 올리기 전에 상태 폴더에 같은 꼴로 담는다
            self.dir = Path(stage_root) / "jobs" / c.WORKFLOWS[workflow]["slug"] / self.job_id
        self.dir.parent.mkdir(parents=True, exist_ok=True)
        self.dir.mkdir()
        self.inputs, self._n = [], 0

    def add(self, src, role, staged=None):
        src = Path(src)
        self._n += 1
        rel = "inputs/" + (staged or f"input_{self._n:03d}{src.suffix.lower()}")
        if not rel.isascii():
            raise c.ColabError("작업 폴더 이름은 ASCII여야 한다")
        c.check_public_name(src.name)
        if src.suffix.lower() in c.BINARY_SUFFIXES:
            before = c.sha256_file(src)
            digest = c.atomic_copy(src, self.dir / rel)
            if digest != before:
                raise c.ColabError(f"복사하는 동안 원본이 바뀌었다: {src.name}")
        else:
            # 글은 한 번만 읽어, 검사를 통과한 바로 그 바이트를 쓴다. 검사하지 않은 글은 드라이브에 잠깐도 놓이지 않는다.
            data = src.read_bytes()
            c.check_public_bytes(data, src.name)
            digest = c.sha256_bytes(data)
            c.atomic_write_bytes(self.dir / rel, data)
        if c.sha256_file(self.dir / rel) != digest:
            raise c.ColabError(f"담는 동안 복사본이 바뀌었다: {src.name}")
        rec = {"staged": rel, "original_name": src.name, "sha256": digest, "size": (self.dir / rel).stat().st_size, "role": role}
        self.inputs.append(rec)
        return rec

    def add_generated(self, name, text, role, value=None):
        rel = f"inputs/{name}"
        if role != "report":                 # 보고서는 우리가 쓴 숫자와 해시뿐이라 해시가 번호처럼 걸리지 않게 뺀다
            c.check_public_text(text, name) if value is None else c.check_public_data(value, name)
        c.atomic_write_text(self.dir / rel, text)
        rec = {"staged": rel, "original_name": name, "sha256": c.sha256_file(self.dir / rel),
               "size": (self.dir / rel).stat().st_size, "role": role, "generated": True}
        self.inputs.append(rec)
        return rec

    def finish(self, plan, options):
        manifest = {"schema": c.SCHEMA_VERSION, "workflow": c.WORKFLOWS[self.workflow]["slug"], "job_id": self.job_id,
                    "created_at": dt.datetime.now(c.KST).isoformat(timespec="microseconds"), "gpu_plan": plan, "options": options, "inputs": self.inputs}
        c.atomic_write_json(self.dir / "manifest.json", manifest)
        return manifest


def drive_notebook_bytes(nb):
    """드라이브에 둘 노트북 바이트. 작업 노트북은 STORAGE = "drive"로 맞춰 드라이브에 준비한 작업을 열자마자 돌게 한다.
    통합 노트북(00)은 허깅페이스 전용이라 STORAGE = "hf"와 지금 설정한 허깅페이스 저장소로 맞춘다."""
    from .build_notebooks import adapt_notebook_bytes
    nb = Path(nb)
    if nb.name == ALL_NOTEBOOK:
        return adapt_notebook_bytes(nb.read_bytes(), storage="hf", hf_repo=c.resolve_hf_repo())
    return adapt_notebook_bytes(nb.read_bytes(), storage="drive")


def write_drive_notebook(nb, dst, data=None):
    """드라이브용으로 맞춘 노트북 바이트를 dst에 통째로 바꿔 끼운다. 상태 폴더에 먼저 쓰고 atomic_copy로 옮긴다."""
    data = drive_notebook_bytes(nb) if data is None else data
    tmp = c.state_dir() / "nb_tmp" / uuid.uuid4().hex[:12] / Path(nb).name
    tmp.parent.mkdir(parents=True)
    try:
        tmp.write_bytes(data)
        c.atomic_copy(tmp, dst)
    finally:
        shutil.rmtree(tmp.parent, ignore_errors=True)
    return dst


def copy_notebook(nb, update=False):
    """노트북을 드라이브에 놓는다. 이미 있으면 사용자가 고쳐 저장했을 수 있어 update일 때만 덮는다. (자리, 새 판과 다른가)"""
    dst = c.assert_drive_write_path(c.drive_root() / "notebooks" / nb.name)
    data = drive_notebook_bytes(nb)
    if update or not dst.exists():
        write_drive_notebook(nb, dst, data)
    return dst, c.sha256_file(dst) != c.sha256_bytes(data)


def _notebook_sources(names):
    sources = [NOTEBOOK_DIR / n for n in names]
    for nb in sources:
        if not nb.is_file():
            raise c.ColabError(f"노트북이 없다: {nb.name} (python -X utf8 tools/코랩.py 노트북빌드를 먼저 돌린다)")
    return sources


def sync_notebooks_info(storage=None, hf_repo=None):
    """노트북을 새 판으로 덮고 {"storage": 실제로 올린 곳, "notebooks": 자리 목록, "hf_repo": 저장소나 None}을 돌려준다.

    드라이브에는 네 작업 노트북을 STORAGE = "drive"로 맞춰 둔다. 통합 노트북(00)은 드라이브 연결 없이 도는 허깅페이스 전용이라
    허깅페이스에만 올리고, 이때 다섯 노트북 모두 STORAGE = "hf"와 고른 저장소로 맞춘다.
    """
    backend = c.resolve_storage(storage)
    if backend == "hf":
        from . import hf_storage
        repo = c.resolve_hf_repo(hf_repo)
        names = [ALL_NOTEBOOK, *(w["notebook"] for w in c.WORKFLOWS.values())]
        hf_storage.upload_notebooks(_notebook_sources(names), repo_id=repo)
        return {"storage": "hf", "hf_repo": repo, "notebooks": [f"hf://datasets/{repo}/notebooks/{n}" for n in names]}
    c.ensure_drive_layout()
    sources = _notebook_sources(w["notebook"] for w in c.WORKFLOWS.values())
    return {"storage": "drive", "hf_repo": None, "notebooks": [str(copy_notebook(nb, True)[0]) for nb in sources]}


def sync_notebooks(storage=None, hf_repo=None):
    """노트북을 새 판으로 덮는다. 사용자가 직접 시킬 때만 부른다. 자리 목록을 돌려준다(옛 호출 호환)."""
    return sync_notebooks_info(storage, hf_repo)["notebooks"]


def _build_hf(workflow, plan, fill, hf_repo=None):
    """상태 폴더에 작업을 담고 검사를 모두 마친 뒤, 노트북과 작업을 비공개 허깅페이스 저장소에 올린다."""
    from . import hf_storage
    slug = c.WORKFLOWS[workflow]["slug"]
    repo = c.resolve_hf_repo(hf_repo)
    hf_storage.validate_repo_id(repo)
    nbs = _notebook_sources([ALL_NOTEBOOK] + [w["notebook"] for w in c.WORKFLOWS.values()])     # 00이 기대하는 다섯 장을 한 판으로
    stage = c.state_dir() / "hf_stage" / uuid.uuid4().hex[:12]
    try:
        b = JobBuilder(workflow, stage_root=stage)
        options = fill(b)
        manifest = b.finish(plan, options)     # 아직 상태 폴더 안이라 아무도 못 본다
        api = hf_storage._make_api()
        hf_storage.upload_notebooks(nbs, repo_id=repo, api=api)       # 작업이 보이기 전에 맞는 노트북부터 둔다
        hf_storage.upload_job(b.dir, slug, b.job_id, repo_id=repo, api=api)
        # 올리기에 성공한 뒤에만 적는다. 실패했는데 준비 기록이 남으면 없는 작업을 센다.
        c.append_usage({"kind": "준비", **_usage_workflow(slug), "job_id": b.job_id, "gpu": plan["gpu"], "inputs": len(b.inputs),
                        "storage": "hf", "hf_repo": repo})
    finally:
        shutil.rmtree(stage, ignore_errors=True)
    return {"ok": True, "exit_code": 0, "job_id": b.job_id, "job_dir": f"hf://datasets/{repo}/jobs/{slug}/{b.job_id}",
            "notebook": ALL_NOTEBOOK, "notebook_differs": False, "gpu_plan": plan, "manifest": manifest, "storage": "hf", "hf_repo": repo}


def _build(workflow, plan, fill, update_notebook=False, storage=None, hf_repo=None):
    """중간에 실패하면 이번에 만든 작업 폴더만 치운다."""
    if plan["status"] != "OK":
        return {"ok": False, **plan}
    if c.resolve_storage(storage) == "hf":
        return _build_hf(workflow, plan, fill, hf_repo)
    nb = NOTEBOOK_DIR / c.WORKFLOWS[workflow]["notebook"]
    if not nb.is_file():
        raise c.ColabError(f"노트북이 없다: {nb.name} (python -X utf8 tools/코랩.py 노트북빌드를 먼저 돌린다)")
    b = JobBuilder(workflow)
    try:
        options = fill(b)
        dst, differs = copy_notebook(nb, update_notebook)
        # manifest가 생기는 순간 노트북이 작업을 집을 수 있어, 실패할 수 있는 일을 모두 앞에 두고 맨 마지막에 쓴다.
        c.append_usage({"kind": "준비", **_usage_workflow(c.WORKFLOWS[workflow]["slug"]), "job_id": b.job_id, "gpu": plan["gpu"], "inputs": len(b.inputs)})
        manifest = b.finish(plan, options)
    except BaseException:
        if not (b.dir / "manifest.json").exists():     # 이미 공개했으면 노트북이 쓰고 있을 수 있어 건드리지 않는다
            shutil.rmtree(b.dir, ignore_errors=True)
        raise
    return {"ok": True, "exit_code": 0, "job_id": b.job_id, "job_dir": str(b.dir), "notebook": str(dst),
            "notebook_differs": differs, "gpu_plan": plan, "manifest": manifest}


def _usage_workflow(slug):
    """사용기록에는 늘 영문 slug와 한글 이름을 함께 적는다."""
    return {"workflow": slug, "workflow_label": c.SLUG_TO_WORKFLOW.get(slug, slug)}


def natural_key(path):
    """frame_2가 frame_10보다 앞에 오게 숫자는 숫자로 견준다."""
    parts = re.split(r"([0-9]+)", path.name.casefold())
    return [(1, int(x), "") if x.isdigit() and x.isascii() else (0, 0, x) for x in parts], path.name


def _suffix(paths, allowed, what):
    for p in paths:
        if not p.is_file() or p.suffix.lower() not in allowed:
            raise c.ColabError(f"{what}에는 {', '.join(sorted(allowed))} 파일만 쓴다: {p.name}")


def _json_input(path, what):
    try:
        return c.read_json(path)
    except (ValueError, OSError) as e:
        raise c.ColabError(f"{what} JSON을 못 읽었다({type(e).__name__})") from None


def _need_text(path):
    if not path.read_text(encoding="utf-8-sig").strip():
        raise c.ColabError(f"대본이 비었다: {path.name}")


def _ccu(ccu):
    return c.load_ccu_snapshot() if ccu is None else ccu


# ── 1번 라디오 ─────────────────────────────────────────────────────────

def _wav_header(path):
    """WAV 머리글을 직접 읽고 적힌 소리 길이가 실제 바이트와 맞는지 본다. 안 맞거나 못 읽으면 ValueError.

    표준 wave 모듈은 본문이 잘려도 머리글 값을 그대로 돌려주고 32비트 float도 못 읽어서 쓰지 않는다.
    """
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        head = f.read(12)
        if len(head) < 12 or head[:4] != b"RIFF" or head[8:] != b"WAVE":
            raise ValueError("RIFF WAVE가 아니다")
        fmt = None
        while True:
            chunk = f.read(8)
            if len(chunk) < 8:
                raise ValueError("data 칸이 없다")
            name, length = chunk[:4], struct.unpack("<I", chunk[4:])[0]
            if name == b"data":
                if fmt is None:
                    raise ValueError("fmt 칸이 없다")
                tag, channels, rate, align, bits = fmt
                if tag not in (1, 3) or bits not in (8, 16, 24, 32, 64) or not channels or align != channels * bits // 8 or not rate:
                    raise ValueError(f"모르는 소리 꼴(format {tag}, {bits}bit)")
                left = size - f.tell()
                if length == 0xFFFFFFFF:                           # 흘려 쓴 파일은 크기 칸을 비워 둔다
                    return {"rate": rate, "frames": left // align}
                if length > left:
                    raise ValueError(f"소리가 중간에 잘렸다(머리글 {length}바이트, 실제 {left}바이트)")
                if length % align:
                    raise ValueError("소리 길이가 샘플 크기와 맞지 않는다")
                return {"rate": rate, "frames": length // align}
            if name == b"fmt ":
                body = f.read(length)
                if len(body) < 16:
                    raise ValueError("fmt 칸이 짧다")
                tag, channels, rate, _, align, bits = struct.unpack("<HHIIHH", body[:16])
                if tag == 0xFFFE and len(body) >= 26:              # 확장 꼴은 진짜 번호가 뒤에 있다
                    tag = struct.unpack("<H", body[24:26])[0]
                fmt = (tag, channels, rate, align, bits)
                f.seek(length % 2, os.SEEK_CUR)
            else:
                f.seek(length + length % 2, os.SEEK_CUR)


def wav_info(path):
    try:
        info = _wav_header(path)
    except (ValueError, OSError) as e:
        raise c.ColabError(f"WAV를 못 읽었다: {Path(path).name} ({e})") from None
    rate, frames = info["rate"], info["frames"]
    if rate <= 0 or frames <= 0:
        raise c.ColabError(f"WAV를 못 읽었다: {Path(path).name} (빈 소리)")
    return {"rate": rate, "frames": frames}


def build_chapters(infos):
    """입력 차례대로 코너를 놓고 사이마다 1.800초 징글 자리를 둔다."""
    corners, pos = [], 0
    for i, info in enumerate(infos):
        samples = info["frames"] if info["rate"] == 48000 else round(info["frames"] * 48000 / info["rate"])
        jingle = None
        if i:
            jingle, pos = pos, pos + JINGLE_SAMPLES
        corners.append({"id": f"corner_{i + 1:02d}", "jingleStartSample": jingle,
                        "jingleStartSec": None if jingle is None else jingle / 48000,
                        "audioStartSample": pos, "audioStartSec": pos / 48000, "audioSamples": samples})
        pos += samples
    return {"sampleRate": 48000, "jingleSamples": JINGLE_SAMPLES, "totalSamples": pos, "corners": corners}


def check_chapters(value, infos):
    corners = value.get("corners") if isinstance(value, dict) else value
    if not isinstance(corners, list) or len(corners) != len(infos):
        raise c.ColabError("chapters의 코너 수와 WAV 수가 다르다")
    rate = value.get("sampleRate", 48000) if isinstance(value, dict) else 48000
    if type(rate) is not int or rate <= 0:
        raise c.ColabError("chapters의 sampleRate는 0보다 큰 정수다")
    at48 = lambda n: n if rate == 48000 else round(n * 48000 / rate)      # 안에서는 모두 48kHz 자리로 맞춰 쓴다
    slack = 0 if rate == 48000 else 1                                     # 반올림으로 생긴 한 샘플은 겹친 것으로 보지 않는다
    base, out, floor = build_chapters(infos), [], 0
    for mine, got in zip(base["corners"], corners):
        given = got.get("audioStartSample") if isinstance(got, dict) else None
        if type(given) is not int or given < 0 or at48(given) < floor - slack:
            raise c.ColabError("chapters의 audioStartSample이 없거나 앞 코너와 겹친다")
        start, jingle = max(at48(given), floor), got.get("jingleStartSample")
        if jingle is not None and (type(jingle) is not int or jingle < 0 or at48(jingle) < floor - slack or at48(jingle) + JINGLE_SAMPLES > start + slack):
            raise c.ColabError("chapters의 징글(1.8초)이 앞 코너나 제 코너의 소리와 겹친다")
        out.append({**mine, "audioStartSample": start, "audioStartSec": given / rate, "jingleStartSample": None if jingle is None else at48(jingle),
                    "jingleStartSec": None if jingle is None else jingle / rate})
        floor = start + mine["audioSamples"]
    total = value.get("totalSamples") if isinstance(value, dict) else None
    base.update(corners=out, totalSamples=max(floor, at48(total) if type(total) is int else 0))
    return base


def check_glossary(value):
    """{"바른 말": ["틀린 말"]}이나 {"틀린 말": "바른 말"}을 {바른 말: [틀린 말]}로 맞춘다."""
    if not isinstance(value, dict):
        raise c.ColabError("용어사전은 객체여야 한다")
    out = {}
    for k, v in value.items():
        variants, right = (v, k) if isinstance(v, list) else ([k], v)
        if not isinstance(right, str) or not right.strip() or not all(isinstance(x, str) and x.strip() for x in variants):
            raise c.ColabError("용어사전 값은 글자나 글자 배열이어야 한다")
        out.setdefault(right.strip(), []).extend(x.strip() for x in variants)
    return out


def prepare_radio(wavs, brief=None, glossary=None, chapters=None, scripts=(), language="ko", align=False,
                  confirmed=False, gpu="auto", ccu=None, update_notebook=False, storage=None, hf_repo=None):
    if not wavs:
        raise c.ColabError("WAV가 하나 이상 필요하다")
    if not LANG_RE.match(language or ""):
        raise c.ColabError("언어는 ko, en, es-419 같은 BCP-47 꼴로 쓴다")
    scripts = list(scripts or ())
    safe = c.validate_public_safety([*wavs, *(p for p in (brief, glossary, chapters) if p), *scripts], confirmed)
    wav_paths = safe[:len(wavs)]
    _suffix(wav_paths, {".wav"}, "라디오")
    rest = iter(safe[len(wavs):])
    brief_p, gloss_p, chap_p = (next(rest) if p else None for p in (brief, glossary, chapters))
    script_ps = list(rest)
    _suffix([p for p in (brief_p, *script_ps) if p], TEXT, "브리프와 대본")
    _suffix([p for p in (gloss_p, chap_p) if p], {".json"}, "용어사전과 챕터")
    if script_ps and len(script_ps) != len(wav_paths):
        raise c.ColabError("대본은 WAV와 같은 수로 차례대로 준다")
    for p in script_ps:
        _need_text(p)
    infos = [wav_info(p) for p in wav_paths]
    chap = check_chapters(_json_input(chap_p, "챕터"), infos) if chap_p else build_chapters(infos)
    gloss = check_glossary(_json_input(gloss_p, "용어사전")) if gloss_p else {}
    plan = c.resolve_gpu_plan(gpu, _ccu(ccu), ["transcribe", "diarize"] + (["align"] if align else []))

    def fill(b):
        corners = []
        for i, p in enumerate(wav_paths):
            rec = b.add(p, "corner")
            corners.append({**chap["corners"][i], "wav": rec["staged"], "wavSha256": rec["sha256"],
                            "script": b.add(script_ps[i], "script")["staged"] if script_ps else None})
        opts = {"language": language, "align": bool(align), "chapters": {**chap, "corners": corners},
                "brief": b.add(brief_p, "brief")["staged"] if brief_p else None}
        b.add_generated("glossary.json", json.dumps(gloss, ensure_ascii=False, indent=2) + "\n", "glossary", gloss)
        return opts
    return _build("라디오", plan, fill, update_notebook, storage, hf_repo)


# ── 2번 후반공방 ───────────────────────────────────────────────────────

def prepare_post(sources, steps=None, target="person", prompt=None, exposure=0.25, feather=18,
                 interpolation="24fps_shutter_blur", frame_fps=24, confirmed=False, gpu="auto", ccu=None,
                 update_notebook=False, storage=None, hf_repo=None):
    steps = list(POST_STEPS) if steps is None else list(steps)
    if not sources or not steps or any(s not in POST_STEPS for s in steps):
        raise c.ColabError(f"작업은 {','.join(POST_STEPS)} 가운데 고른다")
    if target not in ("face", "skin_hand", "person"):
        raise c.ColabError("대상은 face, skin_hand, person 가운데 하나다")
    if interpolation not in ("24fps_shutter_blur", "30fps", "60fps"):
        raise c.ColabError("보간은 24fps_shutter_blur, 30fps, 60fps 가운데 하나다")
    if not -3 <= exposure <= 3 or not 0 <= feather <= 200 or not 1 <= frame_fps <= 120:
        raise c.ColabError("노출은 -3~3, 흐림은 0~200, 프레임 속도는 1~120이다")
    if prompt and (len(prompt) > 300 or c.find_sensitive(prompt)):
        raise c.SafetyError("프롬프트가 너무 길거나 비밀값이 들어 있다")
    if "color_grade" in steps and "mask" not in steps:
        steps.append("mask")               # 색 보정은 마스크가 있어야 한다
    steps = [s for s in POST_STEPS if s in steps]
    safe = c.validate_public_safety(sources, confirmed)
    frames = {}
    for p in safe:
        if p.is_dir():
            frames[p] = sorted((f for f in p.iterdir() if f.is_file() and f.suffix.lower() in IMAGE), key=natural_key)
            if not frames[p]:
                raise c.ColabError(f"프레임 폴더가 비었다: {p.name}")
        else:
            _suffix([p], VIDEO, "후반공방")
    plan = c.resolve_gpu_plan(gpu, _ccu(ccu), steps)

    def fill(b):
        cuts = []
        for i, p in enumerate(safe, 1):
            if p in frames:
                folder = f"frames_{i:03d}"
                for k, f in enumerate(frames[p], 1):
                    b.add(f, "frame", f"{folder}/{k:06d}{f.suffix.lower()}")
                cuts.append({"cut": folder, "kind": "frames", "path": f"inputs/{folder}", "fps": frame_fps})
            else:
                rec = b.add(p, "video", f"input_{i:03d}{p.suffix.lower()}")
                cuts.append({"cut": f"input_{i:03d}", "kind": "video", "path": rec["staged"]})
        return {"cuts": cuts, "steps": steps, "target": target, "prompt": prompt, "exposure_stops": exposure,
                "feather_px": feather, "interpolation": interpolation}
    return _build("후반공방", plan, fill, update_notebook, storage, hf_repo)


# ── 3번 자동검수 ───────────────────────────────────────────────────────

def parse_cuts(text):
    if not text:
        return []
    try:
        values = [float(x) for x in str(text).split(",") if x.strip()]
    except ValueError:
        raise c.ColabError("컷초는 3.9,5.87처럼 쓴다") from None
    if any(not 0 < v < 1e6 for v in values):
        raise c.ColabError("컷초는 0보다 큰 초다")
    return sorted(set(values))


def prepare_qa(videos, face_ref=None, script=None, cuts=None, kind="말", language="ko", confirmed=False, gpu="auto", ccu=None, update_notebook=False,
               storage=None, hf_repo=None):
    if not videos:
        raise c.ColabError("영상이 하나 이상 필요하다")
    if kind not in ("말", "노래"):
        raise c.ColabError("종류는 말이나 노래다")
    if not LANG_RE.match(language or ""):
        raise c.ColabError("언어 코드가 잘못됐다")
    cut_list = parse_cuts(cuts)
    safe = c.validate_public_safety([*videos, *(p for p in (face_ref, script) if p)], confirmed)
    vids = safe[:len(videos)]
    _suffix(vids, VIDEO, "자동검수")
    rest = iter(safe[len(videos):])
    ref_p, script_p = (next(rest) if p else None for p in (face_ref, script))
    refs = []
    if ref_p:
        refs = sorted((f for f in ref_p.iterdir() if f.suffix.lower() in IMAGE), key=natural_key) if ref_p.is_dir() else [ref_p]
        if not refs:
            raise c.ColabError("참조 얼굴 폴더에 그림이 없다")
        _suffix(refs, IMAGE, "참조 얼굴")
    if script_p:
        _suffix([script_p], TEXT, "대본")
        _need_text(script_p)
    plan = c.resolve_gpu_plan(gpu, _ccu(ccu), (["face"] if refs else []) + ["speech", "lip"] + (["align"] if script_p else []))

    def fill(b):
        return {"videos": [b.add(p, "video")["staged"] for p in vids], "face_refs": [b.add(p, "face_ref")["staged"] for p in refs],
                "script": b.add(script_p, "script")["staged"] if script_p else None, "cuts": cut_list, "kind": kind, "language": language}
    return _build("자동검수", plan, fill, update_notebook, storage, hf_repo)


# ── 5번 패턴분석 ───────────────────────────────────────────────────────

METRICS = ("views", "likes", "comments", "shares", "saves", "reach", "earlyRetention3sPct", "stayedToWatchPct",
           "averageWatchSeconds", "averageViewPct", "completionRatePct", "follows")
BRANDS = {"lab", "synkbrief", "yuhobuilds", "pulse", "synk"}
POINT_ORDER = {"24h": 1, "72h": 2, "7d": 3}
# 사람 이름으로 보이는 「○○님, ○○씨」. 흔한 부르는 말은 뺀다.
JOSA = ("에게서|한테서|으로부터|로부터|입니다|이라고|이라는|이라도|이라며|이라서|이에요|예요|이다|이며|이고|인데|라고|라는|라며|"
        "께서|께선|에게|에겐|한테|으로|로는|과는|와는|이랑|이나|부터|까지|처럼|만큼|보다|라도|마저|조차|에서|"
        "들|은|는|이|가|을|를|의|에|도|만|와|과|로|께|야|랑|나")
# 「님」이 이름에 바로 붙으면 뒤에 무엇이 와도 이름으로 본다. 나머지 부르는 말은 뒤에 조사만 올 때 이름으로 본다.
NAME_RE = re.compile(
    r"(?<![가-힣])([가-힣]{2,4}?)(?="
    r"(?:(?:\s?(?:대표|강사|원장|선생))?님)"
    rf"|\s(?:대표|강사|원장|선생)?님(?:{JOSA}){{0,4}}(?![가-힣])"
    rf"|(?P<title>\s?(?:씨|군|대표|강사|원장))(?:{JOSA}){{0,4}}(?![가-힣]))")
NAME_OK = {"선생", "고객", "여러분", "시청자", "작가", "감독", "사용자", "청취자", "대표", "원장", "강사", "사장", "회장", "팀장", "교수", "기자",
           "학생", "학부모", "부모", "어머", "아버", "하느", "하나", "스승", "구독자", "독자", "회원", "손님", "주인", "담임", "국가", "회사", "업체",
           "기업", "한국", "우리", "저희", "부서", "팀원", "지역", "학교", "학원", "업계", "미국", "중국", "일본", "요즘",
           "화면", "캐스팅", "한국어", "갑자기", "웃는", "놓으면", "컷과", "컷을"}
# 이름처럼 보이지만 낱말인 것(날씨, 솜씨, 글씨, 해군 …)
NAME_WORD_TAIL = ("날씨", "솜씨", "글씨", "말씨", "불씨", "맘씨", "마음씨", "아저씨", "아가씨",
                  "해군", "공군", "육군", "국군", "장군", "아군", "적군", "연합군", "국가대표",
                  "대조군", "실험군", "후보군", "직업군", "제품군", "증후군")


# 계정 이름. 이메일을 먼저 가린 뒤에 보므로 남은 @는 앞에 무엇이 붙었든 계정으로 본다.
HANDLE_RE = re.compile(r"[@＠][\w.\-]{2,}")


def _clean(text, counts, limit=300):
    """비밀값, 연락처, 경로, 이름, 계정 이름을 가린 한 줄 글로 바꾼다."""
    if not isinstance(text, str):
        return None
    out, found = c.mask_sensitive(re.sub(r"\s+", " ", text))

    def name(m):
        word = m.group(1) + (m.group("title") or "").strip()
        if m.group(1) in NAME_OK or word.endswith(NAME_WORD_TAIL):
            return m.group(0)
        found["name"] = found.get("name", 0) + 1
        return "[이름 가림]"
    out = NAME_RE.sub(name, out)
    out, n = HANDLE_RE.subn("[계정 가림]", out)
    if n:
        found["handle"] = n
    for k, v in found.items():
        counts[k] = counts.get(k, 0) + v
    return out.strip()[:limit].strip() or None


def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v) < 1e12 and v == v else None


def _topic(folder, brand, counts):
    if not isinstance(folder, str):
        return None
    s = re.sub(r"_?\d{6,8}$", "", folder.replace("\\", "/").rstrip("/").split("/")[-1])
    s = re.sub(rf"^{re.escape(brand)}_", "", s, flags=re.I) if brand else s
    # 이메일의 밑줄까지 풀어 버리지 않게 먼저 가린 뒤 밑줄을 푼다.
    masked = _clean(s, counts, 120)
    return _clean(masked.replace("_", " "), counts, 80) if masked else None


def _repo_file(repo, *parts):
    """저장소 안의 읽을 파일. 실제 자리가 저장소 밖이면(정션, 링크) 막는다."""
    path = Path(repo).joinpath(*parts)
    try:
        Path(os.path.realpath(path)).relative_to(Path(os.path.realpath(repo)))
    except ValueError:
        raise c.SafetyError(f"저장소 밖을 가리키는 자료는 읽지 않는다: {path.name}") from None
    if c.is_link(path):
        raise c.SafetyError(f"링크로 된 자료는 읽지 않는다: {path.name}")
    if c._protected_hit(os.path.realpath(path)):
        raise c.SafetyError(f"보호 폴더의 자료는 읽지 않는다: {path.name}")
    return path


def _post_parts(path, rows):
    parts = {}
    result = []
    for row in rows:
        kind = row.get("kind")
        if not isinstance(kind, str) or not kind.startswith("synk-perf-part"):
            result.append(row)
            continue
        sha = row.get("sha256")
        first, end, count = (row.get(k) for k in ("from", "to", "count"))
        if (kind != "synk-perf-part/v1" or not isinstance(sha, str) or not re.fullmatch("[0-9a-f]{64}", sha)
                or not all(type(v) is int for v in (first, end, count)) or not 0 <= first < end <= count):
            raise c.SafetyError("게시 성과 조각의 참조 형식 오류")
        if sha not in parts:
            folder = path.parent / "게시성과_보관"
            part = _repo_file(path.parent, folder.name, sha + ".jsonl")
            if c.is_link(folder) or not part.is_file() or part.stat().st_size > 4 * 1024 * 1024:
                raise c.SafetyError("게시 성과 조각 누락 또는 크기 오류")
            data = part.read_bytes().replace(b"\r\n", b"\n")
            if hashlib.sha256(data).hexdigest() != sha or not data.endswith(b"\n"):
                raise c.SafetyError("게시 성과 조각 해시 오류")
            records = [json.loads(s.decode("utf8")) for s in data[:-1].split(b"\n")]
            if any(not isinstance(v, dict) or str(v.get("kind")).startswith("synk-perf-part") for v in records):
                raise c.SafetyError("게시 성과 조각 내부 형식 오류")
            parts[sha] = (records, 0)
        records, offset = parts[sha]
        if len(records) != count or offset != first:
            raise c.SafetyError("게시 성과 조각의 범위 오류")
        result.extend(records[first:end])
        parts[sha] = (records, end)
    if any(len(records) != offset for records, offset in parts.values()):
        raise c.SafetyError("게시 성과 조각의 끝 누락")
    return result


def _read_jsonl(path, report):
    rows = []
    if not path.exists():
        report["missing_sources"].append(path.name)
        return rows
    for line in path.read_text(encoding="utf-8-sig").split("\n"):      # splitlines는 글 속의 U+2028에서도 끊는다
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            if path.name == "게시성과.jsonl" and "synk-perf-part" in line:
                raise c.SafetyError("게시 성과 참조 JSON 오류") from None
            row = None
        if isinstance(row, dict):
            rows.append(row)
        else:
            report["skipped_lines"] += 1
    return _post_parts(path, rows) if path.name == "게시성과.jsonl" else rows


# 판정 시점마다 함께 쓸 수 있는 화면 기록의 나이(시간). 시점 사이의 가운데에서 나눈다.
SCREEN_AGE = {"24h": (0, 48, 24), "72h": (48, 120, 72), "7d": (120, float("inf"), 168)}


def _screen_age(row, published):
    age = _num(row.get("ageHours"))
    if age is not None:
        return age
    try:
        at = dt.datetime.fromisoformat(str(row.get("at")).replace("Z", "+00:00"))
        return ((at if at.tzinfo else at.replace(tzinfo=dt.timezone.utc)) - published).total_seconds() / 3600
    except ValueError:
        return None


def _screen_metrics(rows, point, published):
    """이 판정과 같은 시점에 잰 화면 지표만 모은다. 시점에 가까운 기록이 먼저이고, 언제 쟀는지 모르는 기록은 시점이 있는 판정에 쓰지 않는다."""
    lo, hi, mid = SCREEN_AGE.get(point, (0, float("inf"), float("inf")))
    usable = []
    for i, row in enumerate(rows):
        if row.get("point") is not None:
            if row["point"] != point:
                continue
            rank = (0, 0.0)
        else:
            age = _screen_age(row, published)
            if (age is None and point in SCREEN_AGE) or (age is not None and not lo <= age < hi):
                continue
            rank = (2, 0.0) if age is None else (1, -age if mid == float("inf") else abs(age - mid))
        usable.append(((*rank, -i), row["metrics"]))
    out = {}
    for _, metrics in sorted(usable, key=lambda x: x[0]):
        for k, v in metrics.items():
            if _num(v) is not None:          # 못 잰 칸이 다른 기록의 실제 값을 가리지 않게 한다
                out.setdefault(k, v)
    return out


def _post_records(rows, since, counts):
    best, screens = {}, {}
    for r in rows:
        post = r.get("post")
        if not isinstance(post, str):
            continue
        if r.get("kind") == "화면" and isinstance(r.get("metrics"), dict):
            screens.setdefault(post, []).append(r)
        elif r.get("kind") == "판정":
            rank = (POINT_ORDER.get(r.get("point"), 0), str(r.get("at") or ""))
            if post not in best or rank >= best[post][0]:
                best[post] = (rank, r)
    out = []
    for _, (_, r) in sorted(best.items()):
        try:
            when = dt.datetime.fromisoformat(str(r.get("publishedAt")).replace("Z", "+00:00"))
            when = when if when.tzinfo else when.replace(tzinfo=dt.timezone.utc)
        except ValueError:
            continue
        if when < since:
            continue
        # 판정이 잰 값이 먼저다. 화면 지표는 같은 시점의 것으로 빈 칸만 채운다.
        merged = _screen_metrics(screens.get(r["post"], []), r.get("point"), when)
        merged.update({k: v for k, v in (r.get("metrics") if isinstance(r.get("metrics"), dict) else {}).items() if _num(v) is not None})
        metrics = {k: v for k in METRICS if (v := _num(merged.get(k))) is not None}
        watch, pct = metrics.get("averageWatchSeconds"), metrics.get("averageViewPct")
        mult = r.get("multiple") if isinstance(r.get("multiple"), dict) else {}
        raw_brand = r.get("brand") if isinstance(r.get("brand"), str) else ""
        brand = raw_brand if raw_brand.lower() in BRANDS else ("other" if raw_brand else None)
        topic, hook = _topic(r.get("folder"), raw_brand, counts), _clean(r.get("hook"), counts, 120)
        rec = {"type": "post", "brand": brand, "platform": _clean(r.get("platform"), counts, 30),
               "channel_type": _clean(r.get("format"), counts, 40), "role": _clean(r.get("role"), counts, 20),
               "point": _clean(r.get("point"), counts, 8), "published_month": f"{when:%Y-%m}",
               "duration_sec_est": round(watch / pct * 100, 1) if watch and pct else None,
               "metrics": metrics, "multiple": _num(mult.get("value")), "verdict": _clean(r.get("verdict"), counts, 20),
               "topic": topic, "hook": hook}
        rec["text"] = " ".join(str(x) for x in (brand, rec["channel_type"], rec["role"], topic, hook) if x)
        out.append(rec)
    return out


def _flaw_records(repo, counts, report):
    out = []
    for name in ("흠갈래.json", "슬롭점검_모음.json"):
        path = _repo_file(repo, "docs", "마케팅", "제작양식", name)
        if not path.exists():
            report["missing_sources"].append(name)
            continue
        data = _json_input(path, name)
        if not isinstance(data, dict):
            raise c.ColabError(f"{name} 꼴이 다르다")
        if name == "흠갈래.json":
            groups = {k: _clean(v, counts, 120) for k, v in (data.get("묶음") or {}).items()}
            for row in data.get("줄") or []:
                g = row.get("묶음")
                out.append({"type": "flaw", "source": "flaw_index", "flaw_no": _num(row.get("번호")), "group": _clean(g, counts, 8),
                            "category": groups.get(g), "measurable": _clean(row.get("잴수"), counts, 20), "text": groups.get(g) or ""})
            continue
        for key, kind in (("지적", "flaw"), ("통과", "approved")):
            for row in data.get(key) or []:
                # 말씀 원문과 출처 세션 이름은 옮기지 않는다.
                q, cat = _clean(row.get("질문"), counts, 400), _clean(row.get("갈래"), counts, 40)
                out.append({"type": kind, "source": "slop_check", "flaw_no": _num(row.get("점검표행")),
                            "group": _clean(row.get("묶음"), counts, 8), "category": cat, "medium": _clean(row.get("매체"), counts, 20),
                            "question": q, "text": " ".join(x for x in (cat, _clean(row.get("자리"), counts, 120), q) if x)})
    return out


def _card_records(files, counts):
    out = []
    for path in files:
        data = _json_input(path, "수집 카드")
        cards = data.get("cards") if isinstance(data, dict) else data
        if not isinstance(cards, list):
            raise c.ColabError(f"수집 카드 꼴이 아니다: {path.name}")
        for card in cards:
            if not isinstance(card, dict):
                continue
            debate = card.get("debate") if isinstance(card.get("debate"), dict) else {}
            title, summary = _clean(card.get("title"), counts, 160), _clean(card.get("summary"), counts, 400)
            rec = {"type": "card", "section": _clean(card.get("section"), counts, 20), "topic": title, "summary": summary,
                   "motion": _clean(debate.get("motion"), counts, 200), "fit": _clean(debate.get("fit"), counts, 10)}
            rec["text"] = " ".join(x for x in (title, summary, rec["motion"]) if x)
            out.append(rec)
    return out


def _or_unknown(value, unknown):
    text = "" if value is None else str(value).strip()
    return unknown if text.casefold() in ("", "none", "null") else text


def make_chatml(records):
    """숫자, 판정, 점검 질문만으로 만든 학습 대화. 사람 말 원문은 쓰지 않는다."""
    system = "SYNK 콘텐츠 성과와 제작 흠을 짧고 정확하게 정리한다."
    out = []
    for r in records:
        if r["type"] == "post" and r.get("verdict") not in (None, "자료 부족") and r["metrics"]:
            if not any(_or_unknown(r.get(k), "") for k in ("channel_type", "brand", "topic")):
                continue                   # 무엇에 대한 물음인지 알 수 없는 자료는 배우지 않는다
            user = (f"형식 {_or_unknown(r.get('channel_type'), '미분류')}, 브랜드 {_or_unknown(r.get('brand'), '알 수 없음')}, "
                    f"주제 {_or_unknown(r.get('topic'), '알 수 없음')}. 성과는?")
            nums = ", ".join(f"{k} {v}" for k, v in list(r["metrics"].items())[:6])
            mult = f" 평소 대비 {r['multiple']}배." if r["multiple"] is not None else ""
            ans = f"판정은 {r['verdict']}이다.{mult} {nums}."
        elif r["type"] == "flaw" and r.get("question"):
            user = f"{_or_unknown(r.get('medium'), '콘텐츠')}에서 {_or_unknown(r.get('category'), '미분류')} 흠을 볼 때 무엇을 묻나?"
            ans = r["question"]
        else:
            continue
        out.append({"messages": [{"role": "system", "content": system}, {"role": "user", "content": user},
                                 {"role": "assistant", "content": ans}]})
    return out


def export_sanitized_analytics_dataset(repo=None, cards=(), days=90, out_dir=None, now=None, mode="pattern_analysis"):
    """공개 성과 칸만 골라 담는다. 다 만든 글을 다시 훑어 민감한 것이 하나라도 있으면 쓰지 않는다."""
    repo = Path(repo or c.REPO_ROOT)
    if type(days) is not int or not 1 <= days <= 3650:
        raise c.ColabError("최근일수는 1~3650이다")
    since = (now or dt.datetime.now(c.KST)) - dt.timedelta(days=days)
    counts, report = {}, {"missing_sources": [], "skipped_lines": 0}
    records = _post_records(_read_jsonl(_repo_file(repo, "docs", "_ops", "게시성과.jsonl"), report), since, counts)
    records += _flaw_records(repo, counts, report) + _card_records([Path(p) for p in cards], counts)
    records = [r for r in records if r.get("text")]
    if not records:
        raise c.ColabError("담을 공개 자료가 없다")
    for i, r in enumerate(records, 1):
        r["id"] = f"r{i:06d}"
    dataset = "".join(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n" for r in records)
    chat = make_chatml(records) if mode != "pattern_analysis" else []
    chatml = "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in chat)
    left = c.find_sensitive_data([records, chat])
    if n := sum(len(HANDLE_RE.findall(x)) for x in c.data_texts([records, chat])):
        left["handle"] = n
    if left:
        raise c.SafetyError(f"익명화 뒤에도 민감한 글이 남았다: {', '.join(sorted(left))}")
    types = {}
    for r in records:
        types[r["type"]] = types.get(r["type"], 0) + 1
    report.update(schema=c.SCHEMA_VERSION, at=c.now_iso(), records=len(records), by_type=types, masked=dict(sorted(counts.items())),
                  remaining_sensitive=0, plain_name_note="호칭 없는 일반 이름은 자동 가림 한계로 사람 확인 필요", days=days, dataset_sha256=c.sha256_bytes(dataset.encode("utf-8")), chat_examples=len(chat))
    if out_dir:
        out = Path(out_dir)
        c.atomic_write_text(out / "dataset.jsonl", dataset)
        c.atomic_write_json(out / "anonymization_report.json", report)
        if chatml:
            c.atomic_write_text(out / "chatml.jsonl", chatml)
    return {"dataset": dataset, "chatml": chatml, "report": report, "records": records, "chat": chat}


def prepare_pattern(mode="pattern_analysis", repo=None, cards=(), days=90, model="qwen3-4b", gpu="auto", confirmed=False, ccu=None, update_notebook=False,
                    storage=None, hf_repo=None):
    if mode not in ("pattern_analysis", "finetune_prepare", "finetune_unsloth"):
        raise c.ColabError("모드는 pattern_analysis, finetune_prepare, finetune_unsloth 가운데 하나다")
    if model not in MODELS:
        raise c.ColabError(f"모델은 {', '.join(MODELS)} 가운데 하나다")
    if repo is not None:                   # 저장소 전체가 아니라 실제로 읽을 폴더만 본다
        if ".." in c._components(repo) or not Path(repo).is_dir():
            raise c.SafetyError("저장소 루트가 없거나 상위 경로(..)가 들어 있다")
        real = os.path.realpath(repo)      # 상위 폴더가 정션이면 실제 자리가 보호 폴더일 수 있다
        if c.forbidden_hit(os.path.abspath(repo)) or c.forbidden_hit(real) or c._protected_hit(real) or c.is_link(repo):
            raise c.SafetyError("이 저장소 경로는 쓰지 않는다")
    card_paths = c.validate_public_safety(cards, confirmed) if cards else []
    _suffix(card_paths, {".json"}, "수집 카드")
    steps = [mode]
    if mode == "finetune_unsloth":
        steps = ["finetune_prepare", {"qwen3-4b": "finetune_unsloth", "qwen3-8b": "finetune_unsloth_8b",
                                      "qwen3-14b": "finetune_unsloth_14b"}[model]]
    plan = c.resolve_gpu_plan(gpu, _ccu(ccu), steps)
    if plan["status"] != "OK":
        return {"ok": False, **plan}
    data = export_sanitized_analytics_dataset(repo, card_paths, days, mode=mode)
    if mode != "pattern_analysis" and data["report"]["chat_examples"] < 2:       # 노트북도 두 개부터 배운다
        raise c.ColabError(f"학습할 대화가 {data['report']['chat_examples']}개뿐이라 작업을 만들지 않았다(두 개부터). 기간을 늘리거나 자료를 더한다")

    def fill(b):
        b.add_generated("dataset.jsonl", data["dataset"], "dataset", data["records"])
        b.add_generated("anonymization_report.json", json.dumps(data["report"], ensure_ascii=False, indent=2) + "\n", "report")
        if mode != "pattern_analysis":
            b.add_generated("chatml.jsonl", data["chatml"], "chatml", data["chat"])
        return {"mode": mode, "model": model, "days": days}
    return _build("패턴분석", plan, fill, update_notebook, storage, hf_repo)


# ── 회수 ───────────────────────────────────────────────────────────────

def _drive_job(text, fallback=True):
    """드라이브의 작업 폴더. 없으면 None.

    fallback(보관 auto)이면 드라이브 앱이 꺼졌거나 자리를 정할 수 없을 때도 None을 돌려 허깅페이스로 넘어간다.
    드라이브만 고른 회수(fallback=False)는 그 오류를 그대로 올려 까닭을 알 수 있게 한다. 안전 막음(SafetyError)은 늘 올린다.
    """
    try:
        job = c.drive_root() / "jobs" / text.split("_", 1)[0] / text
        return job if job.is_dir() else None
    except c.SafetyError:
        raise
    except (c.ColabError, OSError):
        if not fallback:
            raise
        return None


def find_job(ref, storage=None, hf_repo=None):
    """job_id나 작업 폴더. storage가 drive면 드라이브만, hf면 허깅페이스만, auto(또는 설정이 hf)면 드라이브에 없을 때 허깅페이스에서 받는다."""
    text = str(ref)
    if storage not in (None, *c.STORAGE_CHOICES):
        raise c.ColabError(f"보관 설정은 {', '.join(c.STORAGE_CHOICES)} 가운데 하나다")
    if JOB_RE.match(text):
        mode = storage if storage in ("drive", "hf", "auto") else ("auto" if c.resolve_storage(None) == "hf" else "drive")
        job = None if mode == "hf" else _drive_job(text, fallback=mode == "auto")
        if job is None and mode in ("hf", "auto"):
            from . import hf_storage
            job = hf_storage.download_job(text, repo_id=c.resolve_hf_repo(hf_repo))
        if job is None:
            raise c.ColabError(f"작업이 없다: {text}")
    else:
        if ".." in c._components(text):
            raise c.SafetyError("작업 폴더에 상위 경로(..)를 쓸 수 없다")
        job = Path(text)
        if not job.is_dir():
            raise c.ColabError("작업 폴더나 job_id가 아니다")
    if c.is_link(job) or c._protected_hit(os.path.realpath(job)):
        raise c.SafetyError("링크나 보호 폴더에서는 회수하지 않는다")
    return job


def _check_job_id(ref, job, manifest):
    """달라고 한 작업 번호와 폴더 이름이 기록 속 번호와 같아야 한다."""
    for want in (str(ref), Path(job).name):
        if JOB_RE.match(want) and manifest["job_id"] != want:
            raise c.ColabError(f"달라고 한 작업({want})과 폴더 안의 기록({manifest['job_id']})이 다르다")


def _failure_reason(result):
    steps = result.get("steps") if isinstance(result.get("steps"), list) else []
    why = [f"{s.get('name')}: {str(s.get('reason') or '까닭 없음')[:120]}" for s in steps if isinstance(s, dict) and s.get("status") == "failed"]
    if isinstance(result.get("error"), str):
        why.insert(0, result["error"][:200])
    return f" ({'; '.join(why[:3])})" if why else ""


def verify_result(job):
    """(manifest, result, [(원본, 상대 조각, sha256)]). 하나라도 어긋나면 예외."""
    job = Path(job)
    for name in ("manifest.json", "result.json"):
        if c.is_link(job / name):
            raise c.SafetyError(f"{name}이 링크다")
    try:
        manifest, result = c.read_json(job / "manifest.json"), c.read_json(job / "result.json")
    except FileNotFoundError as e:
        raise c.ColabError(f"아직 끝나지 않았거나 파일이 없다: {Path(e.filename).name}") from None
    except (ValueError, OSError) as e:
        raise c.ColabError(f"작업 기록을 못 읽었다({type(e).__name__})") from None
    if not isinstance(manifest, dict) or not isinstance(result, dict):
        raise c.ColabError("작업 기록 꼴이 다르다")
    for key in ("job_id", "workflow"):
        if not manifest.get(key) or manifest.get(key) != result.get(key):
            raise c.ColabError(f"result.json이 이 작업의 것이 아니다({key})")
    if result.get("status") not in ("completed", "partial"):      # 실패한 작업은 산출물을 따지기 전에 까닭부터 알린다
        raise c.ColabError(f"작업이 성공하지 않았다: {result.get('status')}{_failure_reason(result)}")
    outputs = result.get("outputs")
    if not isinstance(outputs, list) or not outputs:
        raise c.ColabError("산출물이 없다")
    real_job, items, seen = Path(os.path.realpath(job)), [], set()
    for o in outputs:                      # 경로 공격은 파일 검사보다 먼저 모두 본다
        parts = c.safe_relative(o.get("path") if isinstance(o, dict) else None)
        if parts[0] != "outputs" or len(parts) < 2:
            raise c.SafetyError("산출물은 outputs 폴더 안에 있어야 한다")
        key = c._norm("/".join(parts))
        if key in seen:
            raise c.SafetyError("같은 산출물 경로가 두 번 적혀 있다")
        seen.add(key)
        cur = job
        for part in parts:
            cur = cur / part
            if c.is_link(cur):
                raise c.SafetyError("산출물 경로에 링크가 있다")
        try:
            Path(os.path.realpath(cur)).relative_to(real_job)
        except ValueError:
            raise c.SafetyError("산출물이 작업 폴더 밖을 가리킨다") from None
        items.append((cur, parts[1:], o.get("sha256")))
    if result.get("manifest_sha256") != c.sha256_file(job / "manifest.json"):
        raise c.ColabError("결과를 만든 뒤 manifest가 바뀌었다")
    for src, parts, digest in items:
        rel = "/".join(parts)
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise c.ColabError(f"산출물 SHA-256이 없거나 잘못됐다: {rel}")
        if not src.is_file():
            raise c.ColabError(f"산출물이 없다: {rel}")
        if c.sha256_file(src) != digest:
            raise c.ColabError(f"산출물 해시가 다르다: {rel}")
    return manifest, result, items


def _target_paths(items, dest, overwrite):
    if ".." in c._components(dest):
        raise c.SafetyError("받을 곳에 상위 경로(..)를 쓸 수 없다")
    dest = Path(os.path.abspath(dest))
    if c._protected_hit(dest) or c._protected_hit(os.path.realpath(dest)):
        raise c.SafetyError("보호 폴더로는 회수하지 않는다")
    if any(c.is_link(p) for p in (dest, *dest.parents)):
        raise c.SafetyError("받을 곳이 링크나 정션을 거친다")
    targets = []
    for src, parts, digest in items:
        cur, rel = dest, "/".join(parts)
        for part in parts:
            cur = cur / part
            if c.is_link(cur):
                raise c.SafetyError("받을 곳 안에 링크가 있다")
        if c._protected_hit(cur) or c._protected_hit(os.path.realpath(cur)):
            raise c.SafetyError("보호 폴더로는 회수하지 않는다")
        if cur.is_dir():
            raise c.ColabError(f"같은 이름의 폴더가 있다: {rel}")
        if cur.exists() and not overwrite:
            raise c.ColabError(f"이미 있는 파일이라 멈췄다(--덮어쓰기 필요): {rel}")
        targets.append((src, cur, digest, rel))
    return targets


def _place(tmp, dst, overwrite):
    """덮어쓰기를 허락하지 않았으면 그사이 생긴 파일도 덮지 않는다."""
    if overwrite:
        os.replace(tmp, dst)
    elif os.name == "nt":
        os.rename(tmp, dst)              # 윈도우의 rename은 이미 있으면 실패한다
    else:
        os.link(tmp, dst)
        os.unlink(tmp)


def _recover_key(folder):
    """받을 곳마다 하나. 윈도우에서는 대소문자만 다른 같은 폴더를 같게 본다."""
    return c.sha256_bytes(os.path.normcase(os.path.realpath(folder)).encode("utf-8"))


def recover_lock_path(folder):
    """회수 잠금. 받을 곳에는 아무것도 만들지 않고 상태 폴더에 둔다."""
    path = c.state_dir() / "locks" / f"{_recover_key(folder)}.lock"
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def recover_journal_path(folder):
    """회수 중에 무엇을 옮기고 있는지 적는 기록. 컴퓨터가 꺼져도 다음 회수가 이것을 보고 되돌린다."""
    return c.state_dir() / "recover" / _recover_key(folder) / "recover_journal.json"


def _undo(item):
    """한 파일을 처음 상태로. 어느 줄에서 끊겼든 파일이 있는 모양만 보고 되돌린다."""
    tmp, dst, backup = (Path(item[k]) for k in ("tmp", "dst", "backup"))
    ours = dst.is_file() and (not tmp.exists() or os.path.samefile(tmp, dst)) and c.sha256_file(dst) == item["sha256"]
    if backup.exists():
        if dst.exists() and not ours:    # 그사이 사람이 새로 둔 파일은 덮지 않는다. 옛 파일은 옆에 이름을 바꿔 남긴다
            os.replace(backup, dst.with_name(f"{dst.stem}.이전본_{item['tag']}{dst.suffix}"))
        else:
            os.replace(backup, dst)
    elif ours and not item["had_old"]:
        dst.unlink()
    tmp.unlink(missing_ok=True)


def _rollback(journal, path):
    """기록대로 되돌린다. 다 되돌렸을 때만 기록을 지운다."""
    ok = True
    for item in reversed(journal["items"]):
        try:
            if journal["phase"] == "staging":
                Path(item["tmp"]).unlink(missing_ok=True)
            else:
                _undo(item)
        except OSError:
            ok = False                   # 하나를 못 되돌려도 나머지는 되돌린다
    if ok:
        path.unlink(missing_ok=True)
    return ok


def _finish_journal(journal, path):
    """다 옮긴 회수의 백업을 치운다. 못 치운 것이 있으면 기록을 남겨 다음 회수 때 마저 치운다."""
    for item in journal["items"]:
        try:
            Path(item["backup"]).unlink(missing_ok=True)
        except OSError:
            return
    path.unlink(missing_ok=True)


def _recover_unfinished(folder):
    """앞선 회수가 끊겨 남은 기록이 있으면 먼저 정리한다."""
    path = recover_journal_path(folder)
    if not path.exists():
        return
    try:
        journal = c.read_json(path)
        if journal["phase"] not in ("staging", "placing", "committed"):
            raise ValueError
        for item in journal["items"]:
            for key in ("tmp", "dst", "backup", "sha256", "tag"):
                if not isinstance(item[key], str):
                    raise ValueError
            item["had_old"]
    except (ValueError, TypeError, KeyError, OSError):
        raise c.ColabError(f"앞선 회수가 남긴 기록을 읽을 수 없어 멈췄다. 확인한 뒤 옮긴다: {path}") from None
    if journal["phase"] == "committed":
        _finish_journal(journal, path)
    elif not _rollback(journal, path):
        raise c.ColabError("앞선 회수가 끊겨 되돌리는 중인데 파일이 잠겨 있다. 그 파일을 쓰는 프로그램을 닫고 다시 한다")


def job_source(job):
    """받은 작업 폴더가 어디서 왔나: hf(허깅페이스에서 받은 것)나 drive."""
    try:
        Path(os.path.realpath(job)).relative_to(Path(os.path.realpath(c.state_dir() / "hf_jobs")))
        return "hf"
    except ValueError:
        return "drive"


def recover(ref, dest=None, overwrite=False, verify_only=False, storage=None, hf_repo=None):
    job = find_job(ref, storage, hf_repo)
    manifest, result, items = verify_result(job)
    _check_job_id(ref, job, manifest)
    info = {"ok": True, "exit_code": 0, "job_id": manifest["job_id"], "workflow": manifest["workflow"],
            "job_status": result["status"], "files": len(items), "copied": []}
    if job_source(job) == "hf":
        info["storage"] = "hf"
    if verify_only:
        return info
    if not dest:
        raise c.ColabError("--받을곳이 필요하다")
    _target_paths(items, dest, True)           # 안 되는 자리면 폴더나 잠금을 만들기 전에 멈춘다. 겹치는 파일은 끊긴 회수를 정리한 뒤에 본다
    folder = Path(os.path.abspath(dest))
    folder.mkdir(parents=True, exist_ok=True)
    with c.FileLock(recover_lock_path(folder), wait=30):
        _recover_unfinished(folder)
        _copy_outputs(_target_paths(items, dest, overwrite), overwrite, manifest, result, info, recover_journal_path(folder))
    return info


def _copy_outputs(targets, overwrite, manifest, result, info, journal_path):
    tag = uuid.uuid4().hex[:8]
    items = [{"tmp": str(dst.with_name(f".{dst.name}.{tag}.tmp")), "dst": str(dst), "backup": str(dst.with_name(f".{dst.name}.{tag}.bak")),
              "sha256": digest, "tag": tag, "had_old": dst.exists()} for _, dst, digest, _ in targets]
    journal = {"schema": c.SCHEMA_VERSION, "job_id": manifest["job_id"], "phase": "staging", "items": items}

    def mark(phase):
        c.atomic_write_json(journal_path, {**journal, "phase": phase})
        journal["phase"] = phase
    try:
        mark("staging")                  # 파일을 하나라도 만들기 전에 적는다. 바로 다음 줄에서 꺼져도 되돌릴 수 있다
        for (src, dst, digest, rel), item in zip(targets, items):
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, item["tmp"])
            if c.sha256_file(item["tmp"]) != digest:
                raise c.ColabError(f"복사한 파일의 해시가 다르다: {rel}")
        mark("placing")
        for (_, dst, _, rel), item in zip(targets, items):
            if dst.exists():
                if not overwrite:
                    raise c.ColabError(f"그사이 파일이 생겨 멈췄다: {rel}")
                if dst.is_dir():         # 복사하는 사이 같은 이름의 폴더가 생겼다
                    raise c.ColabError(f"그사이 같은 이름의 폴더가 생겨 멈췄다: {rel}")
                os.replace(dst, item["backup"])
                if Path(item["backup"]).is_dir():      # 바로 앞 확인과 이름 바꾸기 사이에 폴더로 바뀌었으면 되돌린다
                    raise c.ColabError(f"그사이 같은 이름의 폴더가 생겨 멈췄다: {rel}")
            try:
                _place(Path(item["tmp"]), dst, overwrite)
            except FileExistsError:
                raise c.ColabError(f"그사이 파일이 생겨 멈췄다: {rel}") from None
            info["copied"].append(rel)
        gpu_info = result.get("gpu")
        gpu_name = gpu_info.get("name") if isinstance(gpu_info, dict) else (gpu_info if isinstance(gpu_info, str) else None)
        c.append_usage({"kind": "회수", **_usage_workflow(manifest["workflow"]), "job_id": manifest["job_id"], "files": len(targets),
                        "status": result["status"], "gpu": gpu_name,
                        "elapsed_sec": result.get("elapsed_sec")})
        mark("committed")
    except BaseException:
        try:
            committed = c.read_json(journal_path)["phase"] == "committed"
        except (OSError, ValueError, KeyError, TypeError):
            committed = False
        if not committed:                # 반쯤 바뀐 상태로 두지 않는다
            _rollback(journal, journal_path)
        raise
    _finish_journal(journal, journal_path)
