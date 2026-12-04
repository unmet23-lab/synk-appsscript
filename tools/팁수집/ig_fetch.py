"""공유된 게시물 하나를 받아 분석 재료(본문·받아쓰기·장면·그림)로 정리한다.

사용: python ig_fetch.py <URL 또는 영상 파일 경로> [--keep-video]
마지막 줄에 JSON 요약을 출력한다. 인스타그램은 로그인 없이 공개 게시물만 받는다.
인스타는 공개 임베드 화면의 게시물 정보로 카드뉴스·여러 영상 묶음의 모든 장을 장 번호대로 받고,
공유 링크의 img_index(유호님이 보던 장)를 pointed로 알려 준다.
yt-dlp가 아는 다른 곳(YouTube Shorts, TikTok, X 영상)도 같은 방식으로 받는다.
"""

import hashlib
import html
import json
import os
import pathlib
import re
import secrets
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BIN = pathlib.Path.home() / ".local" / "bin"


def _tool(env_name, name):
    """환경변수 → PC(Windows)는 늘 쓰던 ~/.local/bin → 그 밖(서버)은 PATH. PC의 PATH에는 다른 판이 먼저 잡혀 쓰지 않는다."""
    given = os.environ.get(env_name)
    pinned = str(BIN / f"{name}.exe")
    if given or os.name == "nt":
        return given or pinned
    return shutil.which(name) or pinned


YTDLP = _tool("SYNK_YTDLP_BIN", "yt-dlp")
WHISPER = _tool("SYNK_WHISPER_BIN", "whisper-ctranslate2")
FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
CACHE = pathlib.Path(
    os.environ.get("SYNK_TIP_CACHE")
    or pathlib.Path(os.environ.get("LOCALAPPDATA", pathlib.Path.home())) / "synk" / "tip-cache"
)
# 브라우저 전체 UA를 보내면 인스타가 스크립트 화면을 줘서 본문이 HTML에 없다.
UA = "Mozilla/5.0"
IG_POST = re.compile(r"instagram\.com/(?:(?!share/)[^/?#]+/)?(p|reel|reels|tv)/([A-Za-z0-9_-]+)")
YT_POST = re.compile(r"(?:youtu\.be/|youtube\.com/(?:shorts|live|embed)/|[?&]v=)([A-Za-z0-9_-]{4,80})")
IG_HOSTS = {"instagram.com", "www.instagram.com", "m.instagram.com"}
UTF8_ENV = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
MAX_FRAMES = 12       # 영상 한 편
MAX_ITEMS = 20        # 인스타 카드뉴스 최대 장 수
MAX_ITEM_VIDEOS = 10  # 여러 장 묶음에서 받는 영상 수(넘는 영상은 표지 그림만)
ITEM_FRAMES = 4       # 묶음 속 영상 한 편의 장면 수
MAX_STT_SECONDS = 180 # 3분 넘는 영상은 CPU 받아쓰기가 240초 제한을 넘기므로 본문 · 장면만 올린다
# small(CPU)은 한국어 속 영어 용어를 자주 틀렸다(「기터브」「발칵 지집했어요」). 이 PC에 받아 둔 large-v3-turbo를
# CPU로 쓴다(38.8초 영상에 27초, 10-21). GPU는 cublas64_12.dll이 없어 안 된다. 낱말 목록은 용어 표기만 돕고,
# 음악만 있는 영상은 그대로 빈 받아쓰기다.
WHISPER_MODELS = (tuple(m.strip() for m in os.environ.get("SYNK_WHISPER_MODELS", "").split(",") if m.strip())
                  or ("large-v3-turbo", "small"))
WHISPER_PROMPT = ("Claude, ChatGPT, GitHub, Codex, Gemini, Cursor, Figma, Notion, Midjourney, Runway, Kling, "
                  "ElevenLabs, 프롬프트, 릴스, 훅, 트랜지션")


def run(cmd, timeout):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=timeout, env=UTF8_ENV)


def http_get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.geturl(), res.read()


def resolve_detail(url):
    """instagram.com/share/... 같은 짧은 공유 주소를 실제 게시물 주소로 풀고 확정 삭제·만료 여부(404·410)를 함께 돌려준다(GPT GA3)."""
    if IG_POST.search(url) or YT_POST.search(url):
        return url, False
    orig_host = (urllib.parse.urlsplit(url).hostname or "").lower()
    try:
        final, _ = http_get(url)
        parsed = urllib.parse.urlsplit(final)
        final_host = (parsed.hostname or "").lower()
        if orig_host in IG_HOSTS and final_host not in IG_HOSTS:
            return url, False
        # 403 · 로그인 리다이렉트 등 일시 차단 가능성이 있는 응답은 permanent=False로 돌려 제한된 재시도를 허용한다.
        if orig_host in IG_HOSTS and parsed.path.startswith("/accounts/login"):
            return url, False
        return final, False
    except urllib.error.HTTPError as e:
        return url, e.code in (404, 410)
    except Exception:
        return url, False


def resolve(url):
    """instagram.com/share/... 같은 짧은 공유 주소를 실제 게시물 주소로 푼다."""
    final, _ = resolve_detail(url)
    return final


def pointed_index(url):
    """공유 링크의 img_index(카드뉴스에서 보던 장, 1부터)를 읽는다."""
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
    try:
        n = int((q.get("img_index") or [""])[0])
    except ValueError:
        return None
    return n if n >= 1 else None


def local_cache_id(local_path: pathlib.Path) -> str:
    """로컬 영상 파일의 캐시 폴더 이름을 URL 플랫폼(IG · yt_) 및 다른 경로·대소문자 파일과 물리적으로 분리한다(GPT GA2 · GA5)."""
    stem = re.sub(r"[^A-Za-z0-9_-]", "_", local_path.stem)[-40:] or "video"
    resolved = str(local_path.resolve())
    digest = hashlib.sha256(resolved.encode("utf-8")).hexdigest()[:10]
    return f"local_{stem}_{digest}"


def post_id(url):
    """캐시 폴더와 장부 게시물ID를 플랫폼별로 분리한다(인스타는 기존 호환 그대로, 유튜브는 yt_ 접두어로 충돌 차단, GPT GA2)."""
    m = IG_POST.search(url)
    if m:
        return m.group(2)
    ym = YT_POST.search(url)
    if ym:
        return f"yt_{ym.group(1)}"
    return re.sub(r"[^A-Za-z0-9_-]", "_", url.split("://")[-1])[-60:]


def ytdlp_meta(url):
    try:
        r = run([YTDLP, "-j", "--no-warnings", "--no-playlist", url], 90)
    except (OSError, subprocess.TimeoutExpired) as e:
        return None, f"yt-dlp 실행 실패: {e}"
    lines = [l for l in r.stdout.splitlines() if l.startswith("{")]
    if not lines:
        return None, (r.stderr.strip().splitlines() or ["yt-dlp 실패"])[-1]
    return json.loads(lines[-1]), None


def download_video(url, out):
    r = run([YTDLP, "-q", "--no-warnings", "--no-playlist", "-f", "b[filesize<80M]/b",
             "-o", str(out / "video.%(ext)s"), url], 300)
    vids = [p for p in out.glob("video.*") if p.suffix.lower() in (".mp4", ".webm", ".mkv", ".mov")]
    return (vids[0], None) if vids else (None, (r.stderr.strip().splitlines() or ["영상 받기 실패"])[-1])


def transcribe(videos, out):
    """영상들의 말소리를 한 번에 받아 적는다(모델은 한 번만 올린다). ({영상: 글}, 오류)를 돌려준다."""
    stt = out / "_stt"
    shutil.rmtree(stt, ignore_errors=True)
    stt.mkdir()
    wavs = {}
    for i, v in enumerate(videos, 1):
        wav = stt / f"a{i:02d}.wav"
        run([FFMPEG, "-loglevel", "error", "-y", "-i", str(v), "-vn", "-ac", "1", "-ar", "16000", str(wav)], 120)
        if wav.exists():
            wavs[v] = wav
    texts, err = {}, None if wavs else "소리 추출 실패(소리 없는 영상일 수 있음)"
    for model in WHISPER_MODELS if wavs else ():
        r = run([WHISPER, *map(str, wavs.values()), "--model", model, "--device", "cpu", "--compute_type", "int8",
                 "--vad_filter", "True", "--initial_prompt", WHISPER_PROMPT,
                 "--output_format", "txt", "--output_dir", str(stt)], 600)
        got = {v: stt / f"{w.stem}.txt" for v, w in wavs.items()}
        if all(p.exists() for p in got.values()):
            texts = {v: p.read_text(encoding="utf-8").strip() for v, p in got.items()}
            err = None
            break
        err = f"받아쓰기 실패({model}): " + r.stderr.strip()[-200:]
    shutil.rmtree(stt, ignore_errors=True)
    return texts, err


def write_transcript(out, pairs):
    """받아쓰기를 transcript.txt 하나로 모은다. 여러 영상이면 장 번호를 머리로 단다. 말소리가 없으면 None."""
    parts = [f"[{n}번 장]\n{t}" if n is not None else t for n, t in pairs if t]
    if not parts:
        return None
    path = out / "transcript.txt"
    path.write_text("\n\n".join(parts) + "\n", encoding="utf-8")
    return str(path)


def probe_duration(video):
    ffprobe = shutil.which("ffprobe") or "ffprobe"
    r = run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)], 30)
    try:
        return round(float(r.stdout.strip()), 1)
    except ValueError:
        return None


def extract_frames(video, duration, frames, prefix="", count=MAX_FRAMES):
    frames.mkdir(exist_ok=True)
    interval = max(2.0 if count == MAX_FRAMES else 1.0, (duration or 24) / count)
    run([FFMPEG, "-loglevel", "error", "-y", "-i", str(video), "-vf",
         f"fps=1/{interval:.2f},scale='min(720,iw)':-2", "-frames:v", str(count),
         str(frames / f"{prefix}%02d.jpg")], 180)
    return sorted(str(p) for p in frames.glob(f"{prefix}*.jpg"))


def instagram_post(code):
    """공개 임베드 화면에서 본문·작성자와 게시물의 모든 장(그림·영상 주소)을 읽는다.

    화면 전체에서 cdninstagram 그림 주소를 긁으면 아래에 붙은 그 계정의 다른 게시물 표지 두 장이 섞이고
    카드뉴스는 첫 장만 잡혔다(10-21 지난 팁 4건 모두). 모든 장은 화면 안 contextJSON에 있다.
    """
    _, raw = http_get(f"https://www.instagram.com/p/{code}/embed/captioned/")
    page = raw.decode("utf-8", errors="replace")
    post = {"kind": None, "uploader": None, "caption": "", "items": [], "video_url": None}
    m = re.search(r'class="Caption">(.*?)<div class="CaptionComments"', page, re.S)
    if m:
        body = re.sub(r"<br\s*/?>", "\n", m.group(1))
        caption = html.unescape(re.sub(r"<[^>]+>", " ", body))
        post["caption"] = "\n".join(" ".join(line.split()) for line in caption.splitlines()).strip()
    media = {}
    c = re.search(r'"contextJSON":("(?:[^"\\]|\\.)*")', page)
    if c:
        try:
            media = (json.loads(json.loads(c.group(1))).get("gql_data") or {}).get("shortcode_media") or {}
        except (ValueError, AttributeError):
            media = {}
    if media:
        post["kind"] = media.get("__typename")
        post["uploader"] = (media.get("owner") or {}).get("username")
        edges = (media.get("edge_media_to_caption") or {}).get("edges") or []
        text = ((edges[0] if edges else {}).get("node") or {}).get("text")
        if text:
            post["caption"] = text.strip()
        children = [e.get("node") or {} for e in (media.get("edge_sidecar_to_children") or {}).get("edges") or []]
        for i, node in enumerate(children or [media], 1):
            post["items"].append({"장": i, "영상": bool(node.get("is_video")),
                                  "그림주소": node.get("display_url"), "영상주소": node.get("video_url")})
    else:
        # 게시물 정보가 없으면 본 그림 한 장만 쓴다(화면 전체를 긁으면 다른 게시물 표지가 섞인다).
        img = re.search(r'class="EmbeddedMediaImage"[^>]*?src="([^"]+)"', page)
        if img:
            post["items"].append({"장": 1, "영상": False, "그림주소": html.unescape(img.group(1)), "영상주소": None})
    # 릴스 임베드에는 영상 주소가 JSON 안에 이스케이프된 채로 들어 있다.
    v = re.search(r'video_url\\*":\\*"(https:[^"]+?)\\*"', page)
    if v:
        post["video_url"] = v.group(1).replace("\\", "").replace("u0026", "&")
    return post


def save_url(url, path):
    try:
        _, data = http_get(url, timeout=120)
        path.write_bytes(data)
        return path
    except Exception:
        return None


def is_reparse_or_link(p: pathlib.Path) -> bool:
    """심볼릭 링크와 Windows NTFS 정션(FILE_ATTRIBUTE_REPARSE_POINT)을 모두 감지한다(GPT TIP-01)."""
    try:
        st = os.lstat(p)
    except OSError:
        return False
    if os.path.islink(p):
        return True
    return bool(getattr(st, "st_file_attributes", 0) & 0x400)


def assert_safe_inside(base: pathlib.Path, target: pathlib.Path) -> pathlib.Path:
    """base 아래의 모든 경로 구성요소에 링크·정션이 없고 실제 경로가 base 안쪽인지 검증한다."""
    base.mkdir(parents=True, exist_ok=True)
    if is_reparse_or_link(base):
        raise ValueError("캐시 뿌리가 심볼릭 링크 또는 정션입니다")
    base_real = os.path.realpath(base)
    base_abs = pathlib.Path(os.path.abspath(base))
    target_abs = pathlib.Path(os.path.abspath(target))
    try:
        rel = target_abs.relative_to(base_abs)
    except ValueError as e:
        raise ValueError("캐시 뿌리 밖 경로입니다") from e
    if not rel.parts:
        raise ValueError("캐시 뿌리 자체는 대상이 될 수 없습니다")
    cur = base_abs
    for part in rel.parts:
        cur = cur / part
        if is_reparse_or_link(cur):
            raise ValueError(f"안전하지 않은 링크 또는 정션 경로입니다: {part}")
    target_real = os.path.realpath(target_abs)
    if os.path.commonpath([base_real, target_real]) != base_real or target_real == base_real:
        raise ValueError("실제 경로가 캐시 뿌리를 벗어났습니다")
    return target_abs


def assert_no_nested_links(root: pathlib.Path):
    """root 자체와 모든 하위 디렉터리·파일에 심볼릭 링크나 NTFS 정션이 없는지 재귀 검사한다(GPT TIP-01)."""
    if not root.exists():
        return
    if is_reparse_or_link(root):
        raise ValueError(f"대상 경로가 심볼릭 링크 또는 정션입니다: {root.name}")
    for dirpath, dirs, filenames in os.walk(root, followlinks=False):
        base_dir = pathlib.Path(dirpath)
        for name in list(dirs) + list(filenames):
            p = base_dir / name
            if is_reparse_or_link(p):
                raise ValueError(f"대상 폴더 안에 안전하지 않은 링크 또는 정션이 있습니다: {name}")


def is_material_entry(p: pathlib.Path) -> bool:
    """교체 대상 재료(그림·장면·음성·영상·받아쓰기·본문)인지 판별한다(intake.json · claude_review.json 제외)."""
    if p.is_dir() and p.name in ("images", "frames", "_stt"):
        return True
    if p.is_file() and re.match(r"(video[.-]|audio\.|transcript\.txt$|caption\.txt$)", p.name):
        return True
    return False


def clear_material(out):
    """다시 받을 때 옛 재료(그림·장면·영상·받아쓰기·본문)를 지운다. intake.json·claude_review.json은 두고 정션·링크는 따라가지 않는다."""
    if not out.exists() or is_reparse_or_link(out):
        return
    assert_no_nested_links(out)
    for name in ("images", "frames", "_stt"):
        sub = out / name
        if sub.exists() and not is_reparse_or_link(sub):
            shutil.rmtree(sub, ignore_errors=True)
    for p in out.iterdir():
        if is_reparse_or_link(p):
            continue
        if p.is_file() and re.match(r"(video[.-]|audio\.|transcript\.txt$|caption\.txt$)", p.name):
            p.unlink(missing_ok=True)


def backup_dir_for(out: pathlib.Path, source_id: str = None) -> pathlib.Path:
    """대소문자 · 원본 경로가 다른 항목이 NTFS에서도 절대 같은 백업 폴더를 쓰지 않도록 SHA-256을 결합한다(GPT GA1 · GA6)."""
    key = source_id or out.name
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]
    return CACHE / f".backup-{out.name}-{digest}"


def _find_pending_backups(out: pathlib.Path, source_id: str = None):
    """이 대상(out, source_id)의 정확한 백업 폴더만 찾는다(GPT GA1 · GA6 · Fable CA2)."""
    exact = backup_dir_for(out, source_id)
    if exact.exists() or is_reparse_or_link(exact):
        return [exact]
    return []


def _cleanup_stale_stages(pid: str, max_age_sec: int = 3600):
    """강제 종료로 1시간 넘게 남은 옛 .stage-<pid>-* 임시 폴더를 정리한다(Fable CA3)."""
    now = time.time()
    for p in CACHE.glob(f".stage-{pid}-*"):
        try:
            if is_reparse_or_link(p) or not p.is_dir():
                continue
            if now - p.stat().st_mtime > max_age_sec:
                shutil.rmtree(p, ignore_errors=True)
        except OSError:
            pass


def _write_manifest(backup: pathlib.Path, data: dict):
    (backup / ".manifest.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def recover_backups(out: pathlib.Path, *, source_id: str = None):
    """미완료 교체로 남은 백업을 2단계(incoming 정리 → restoring 복원)로 안전하게 복구한다(GPT TIP-13 · GA1 · GA4 · GA6).
    이미 복원 단계(phase=restoring)에 진입한 뒤 일부 파일이 잠겨 실패해도, 다음 복구는 이미 제자리로 돌아간 파일을 절대 지우지 않는다."""
    assert_safe_inside(CACHE, out)
    backups = _find_pending_backups(out, source_id)
    if not backups:
        return
    expected_source = source_id or out.name
    out.mkdir(parents=True, exist_ok=True)
    assert_no_nested_links(out)
    for backup in backups:
        assert_safe_inside(CACHE, backup)
        if not backup.is_dir():
            continue
        assert_no_nested_links(backup)
        manifest = {}
        manifest_path = backup / ".manifest.json"
        if manifest_path.is_file() and not is_reparse_or_link(manifest_path):
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception:
                manifest = {}
        # 명세에 적힌 out_name · source_id가 다르면 다른 대상의 백업이므로 절대 덮어쓰지 않는다(GPT GA6).
        if manifest.get("out_name") and manifest.get("out_name") != out.name:
            raise ValueError(f"백업 대상 이름 불일치: {manifest.get('out_name')} != {out.name}")
        if manifest.get("source_id") and manifest.get("source_id") != expected_source:
            raise ValueError(f"백업 원본 불일치: {manifest.get('source_id')} != {expected_source}")
        restore_ok = True
        last_err = None
        phase = manifest.get("phase") or "replacing"
        # 1단계: 아직 복원 단계에 진입하지 않은 경우에만 부분 반영된 incoming 항목을 걷어 낸다(GPT GA1 · GA4).
        if phase != "restoring":
            clean_ok = True
            for name in manifest.get("incoming") or []:
                if not isinstance(name, str) or "/" in name or "\\" in name or name in ("", ".", ".."):
                    continue
                part = out / name
                if is_reparse_or_link(part):
                    raise ValueError(f"복원 대상에 안전하지 않은 링크 또는 정션이 있습니다: {name}")
                if part.exists():
                    try:
                        if part.is_dir():
                            shutil.rmtree(part)
                        else:
                            part.unlink()
                    except Exception as e:
                        clean_ok = False
                        restore_ok = False
                        last_err = e
            if clean_ok:
                manifest["phase"] = "restoring"
                _write_manifest(backup, manifest)
            else:
                raise OSError(f"미완료 교체 잔여 파일 정리에 실패해 백업을 보존했습니다: {last_err}")
        # 2단계: 백업에 남아 있는 원본 항목만 out으로 복원한다(이미 복원된 파일은 백업에 없으므로 다시 지워지지 않는다).
        for src in list(backup.iterdir()):
            if src.name == ".manifest.json":
                continue
            dest = out / src.name
            if is_reparse_or_link(dest):
                raise ValueError(f"복원 대상에 안전하지 않은 링크 또는 정션이 있습니다: {src.name}")
            try:
                if dest.exists():
                    if dest.is_dir():
                        shutil.rmtree(dest)
                    else:
                        dest.unlink()
                shutil.move(str(src), str(dest))
            except Exception as e:
                restore_ok = False
                last_err = e
        remaining = [p for p in backup.iterdir() if p.name != ".manifest.json"]
        if restore_ok and not remaining:
            shutil.rmtree(backup, ignore_errors=True)
        else:
            raise OSError(f"미완료 캐시 백업({backup.name}) 복원에 실패해 백업을 보존했습니다: {last_err}")


def commit_stage(stage: pathlib.Path, out: pathlib.Path, result: dict, *, source_id: str = None):
    """임시 폴더(stage)에 새로 만든 재료 항목만 out으로 안전하게 교체한다(GPT TIP-01 · TIP-13 · GA1 · GA4 · GA6 · GA7).
    - 이번에 stage가 만들지 않은 기존 보존 재료(video.mp4 · transcript.txt · caption.txt · intake.json)는 지우지 않는다.
    - 백업은 대소문자 · 원본 경로별 해시 폴더에 저장하며, 복원 단계(phase=restoring) 저장 뒤에만 원본을 되돌린다."""
    assert_safe_inside(CACHE, out)
    expected_source = source_id or out.name
    recover_backups(out, source_id=expected_source)
    out.mkdir(parents=True, exist_ok=True)
    assert_no_nested_links(out)
    assert_no_nested_links(stage)
    incoming_children = [c for c in stage.iterdir() if not is_reparse_or_link(c)]
    incoming_names = {c.name for c in incoming_children}
    backup = assert_safe_inside(CACHE, backup_dir_for(out, expected_source))
    backup.mkdir(parents=True, exist_ok=False)
    backed_up = []
    moved_in = []
    manifest = {
        "phase": "replacing",
        "out_name": out.name,
        "source_id": expected_source,
        "backed_up": [],
        "incoming": sorted(incoming_names),
    }
    try:
        # 1) 이번에 stage가 실제로 새로 만든 항목 이름과 같은 기존 재료만 백업으로 이동(안 만든 기존 video · transcript · caption은 보존, GPT GA7).
        for p in list(out.iterdir()):
            if p.name in incoming_names:
                shutil.move(str(p), str(backup / p.name))
                backed_up.append(p.name)
        manifest["backed_up"] = list(backed_up)
        _write_manifest(backup, manifest)
        # 2) 새 재료를 stage → out으로 이동.
        for child in incoming_children:
            dest = out / child.name
            if is_reparse_or_link(dest):
                raise ValueError(f"대상 경로에 안전하지 않은 링크가 있습니다: {child.name}")
            if dest.exists():
                if dest.is_dir():
                    shutil.rmtree(dest)
                else:
                    dest.unlink()
            shutil.move(str(child), str(dest))
            moved_in.append(child.name)
    except Exception:
        # 도중 오류가 나면 부분 반영된 새 파일을 걷어 낸 뒤 phase=restoring을 기록하고 기존 백업을 복원한다(GPT TIP-13 · GA1).
        clean_ok = True
        for name in moved_in:
            target = out / name
            if target.exists() and not is_reparse_or_link(target):
                try:
                    if target.is_dir():
                        shutil.rmtree(target)
                    else:
                        target.unlink()
                except Exception:
                    clean_ok = False
        if clean_ok:
            try:
                manifest["phase"] = "restoring"
                _write_manifest(backup, manifest)
            except Exception:
                clean_ok = False
        restore_ok = clean_ok
        if clean_ok:
            for name in backed_up:
                src = backup / name
                if not src.exists():
                    continue
                dest = out / name
                try:
                    if dest.exists() and not is_reparse_or_link(dest):
                        if dest.is_dir():
                            shutil.rmtree(dest)
                        else:
                            dest.unlink()
                    shutil.move(str(src), str(dest))
                except Exception:
                    restore_ok = False
        # 복원이 모두 끝나 백업에 남은 재료가 0개일 때만 백업을 삭제한다. 실패하면 백업을 보존한다!
        remaining = [p for p in backup.iterdir() if p.name != ".manifest.json"] if backup.exists() else []
        if restore_ok and not remaining:
            shutil.rmtree(backup, ignore_errors=True)
        raise
    shutil.rmtree(backup, ignore_errors=True)
    stage_prefix = str(stage)
    out_prefix = str(out)
    def rewrite(v):
        if isinstance(v, str) and v.startswith(stage_prefix):
            return out_prefix + v[len(stage_prefix):]
        if isinstance(v, list):
            return [rewrite(x) for x in v]
        if isinstance(v, dict):
            return {k: rewrite(val) for k, val in v.items()}
        return v
    rewritten = rewrite(result)
    result.clear()
    result.update(rewritten)
    result["dir"] = out_prefix


def fetch_items(post, out, result, keep):
    """카드뉴스·여러 영상 묶음(또는 사진 한 장)의 모든 장을 장 번호대로 받는다."""
    clear_material(out)
    result.update(type="여러 장" if post["kind"] == "GraphSidecar" else "사진",
                  uploader=post["uploader"], caption=post["caption"])
    videos = []
    for item in post["items"][:MAX_ITEMS]:
        n = item["장"]
        entry = {"장": n, "종류": "영상" if item["영상"] else "그림"}
        if item["영상"] and item["영상주소"] and len(videos) < MAX_ITEM_VIDEOS:
            v = save_url(item["영상주소"], out / f"video-{n:02d}.mp4")
            if v:
                d = probe_duration(v)
                entry.update(파일=str(v), 길이=d, 장면=extract_frames(v, d, out / "frames", f"{n:02d}-", ITEM_FRAMES))
                videos.append((n, v))
        if "파일" not in entry and item["그림주소"]:
            (out / "images").mkdir(exist_ok=True)
            p = save_url(item["그림주소"], out / "images" / f"{n:02d}.jpg")
            if p:
                entry["그림"] = str(p)
                result["images"].append(str(p))
        if "파일" not in entry and "그림" not in entry:
            result["errors"].append(f"{n}번 장을 받지 못함")
        result["items"].append(entry)
        result["frames"] += entry.get("장면", [])
    if not result["images"]:
        shutil.rmtree(out / "images", ignore_errors=True)
    if not result["frames"]:
        shutil.rmtree(out / "frames", ignore_errors=True)
    if videos:
        texts, err = transcribe([v for _, v in videos], out)
        result["transcript"] = write_transcript(out, [(n, texts.get(v, "")) for n, v in videos])
        result["duration"] = round(sum(e.get("길이") or 0 for e in result["items"]), 1) or None
        if err:
            result["errors"].append(err)
        if not keep:
            for _, v in videos:
                v.unlink(missing_ok=True)
            for e in result["items"]:
                e.pop("파일", None)


def fetch_single(url, post, out, result, keep):
    """영상 한 편(릴스·쇼츠 등). yt-dlp가 먼저, 막히면 임베드의 영상 주소, 사진이면 본 그림 한 장."""
    video, ytdlp_err = None, None
    meta, err = ytdlp_meta(url)
    if meta or (post and (post["items"] or post["video_url"])):
        clear_material(out)
    if meta:
        result["uploader"] = meta.get("uploader") or meta.get("channel")
        result["caption"] = meta.get("description") or meta.get("title") or ""
        result["duration"] = meta.get("duration")
        video, ytdlp_err = download_video(url, out)
    elif err and "no video" not in err:  # 사진 게시물은 아래 임베드 정보로 받는다.
        ytdlp_err = err
    if post:
        result["uploader"] = result["uploader"] or post["uploader"]
        result["caption"] = result["caption"] or post["caption"]
        if not video:
            video_url = next((i["영상주소"] for i in post["items"] if i["영상주소"]), None) or post["video_url"]
            if video_url:
                video = save_url(video_url, out / "video.mp4")
    if video:
        result["type"] = "영상"
        result["duration"] = result["duration"] or probe_duration(video)
        result["frames"] = extract_frames(video, result["duration"], out / "frames")
        if not result["frames"]:
            shutil.rmtree(out / "frames", ignore_errors=True)
        if result["duration"] and result["duration"] > MAX_STT_SECONDS:
            result["_stt_skipped"] = True
            result["errors"].append("3분 넘는 영상이라 음성 받아쓰기를 건너뛰었어요")
        else:
            texts, err2 = transcribe([video], out)
            result["transcript"] = write_transcript(out, [(None, texts.get(video, ""))])
            if err2:
                result["errors"].append(err2)
        if not keep:
            video.unlink(missing_ok=True)
        return
    first = next((i for i in (post or {}).get("items", []) if i["그림주소"]), None)
    if first:
        (out / "images").mkdir(exist_ok=True)
        p = save_url(first["그림주소"], out / "images" / "01.jpg")
        if p:
            result["type"] = "사진"
            result["images"].append(str(p))
            return
        shutil.rmtree(out / "images", ignore_errors=True)
    if ytdlp_err:
        result["errors"].append(ytdlp_err)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print("사용: python ig_fetch.py <URL 또는 영상 파일 경로> [--keep-video] [--resolve-only]")
        sys.exit(2)
    sys.stdout.reconfigure(encoding="utf-8")
    keep = "--keep-video" in sys.argv
    resolve_only = "--resolve-only" in sys.argv
    target = args[0].strip()
    if resolve_only:
        url, permanent = resolve_detail(target)
        print(json.dumps({"url": url, "post_id": post_id(url), "permanent": permanent}, ensure_ascii=False))
        return
    local = pathlib.Path(target)
    if local.is_file():
        # 직접 받은 영상 파일도 전용 경로(local_<stem>_<hash>)와 임시 폴더에서 작업해 URL·다른 경로 파일과 분리한다(GPT TIP-01 · GA2 · GA5 · GA6).
        pid = local_cache_id(local)
        local_source_id = f"local:{local.resolve()}"
        try:
            out = assert_safe_inside(CACHE, CACHE / pid)
            recover_backups(out, source_id=local_source_id)
        except (ValueError, OSError) as e:
            print(json.dumps({"url": None, "dir": None, "errors": [str(e)]}, ensure_ascii=False))
            sys.exit(1)
        _cleanup_stale_stages(pid)
        stage = CACHE / f".stage-{pid}-{os.getpid()}-{secrets.token_hex(4)}"
        stage.mkdir(parents=True, exist_ok=True)
        try:
            duration = probe_duration(local)
            texts, err = transcribe([local], stage)
            transcript_path = write_transcript(stage, [(None, texts.get(local, ""))])
            frames = extract_frames(local, duration, stage / "frames")
            if not frames:
                shutil.rmtree(stage / "frames", ignore_errors=True)
            has_transcript = bool(
                transcript_path and pathlib.Path(transcript_path).read_text(encoding="utf-8").strip()
            )
            result = {"url": None, "dir": str(stage), "type": "영상", "duration": duration,
                      "transcript": transcript_path,
                      "frames": frames,
                      "errors": [err] if err else []}
            # 추출된 장면이나 받아쓰기가 실제로 있을 때만 캐시를 교체한다(GPT TIP-16).
            if not (frames or has_transcript):
                result["dir"] = str(out)
                if not result["errors"]:
                    result["errors"].append("영상에서 장면과 음성을 모두 추출하지 못했어요")
                print(json.dumps(result, ensure_ascii=False))
                sys.exit(1)
            commit_stage(stage, out, result, source_id=local_source_id)
        except (ValueError, OSError) as e:
            print(json.dumps({"url": None, "dir": None, "errors": [str(e)]}, ensure_ascii=False))
            sys.exit(1)
        finally:
            shutil.rmtree(stage, ignore_errors=True)
        print(json.dumps(result, ensure_ascii=False))
        return
    url = resolve(target)
    pid = post_id(url)
    url_source_id = f"url:{pid}"
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", pid):
        print(json.dumps({"url": url, "dir": None, "errors": ["잘못된 게시물 ID"]}, ensure_ascii=False))
        sys.exit(1)
    try:
        out = assert_safe_inside(CACHE, CACHE / pid)
        recover_backups(out, source_id=url_source_id)
    except (ValueError, OSError) as e:
        print(json.dumps({"url": url, "dir": None, "errors": [str(e)]}, ensure_ascii=False))
        sys.exit(1)
    _cleanup_stale_stages(pid)
    # 임시 폴더에 먼저 받아 완료된 경우에만 새로 만든 항목을 기존 캐시와 교체해, 실패·중복·--keep-video 생략 시 기존 자료 손실을 막는다(GPT TIP-06 · GA7).
    stage = CACHE / f".stage-{pid}-{os.getpid()}-{secrets.token_hex(4)}"
    stage.mkdir(parents=True, exist_ok=True)
    result = {"url": url, "dir": str(stage), "type": None, "uploader": None, "caption": "", "duration": None,
              "pointed": pointed_index(target) or pointed_index(url), "items": [],
              "transcript": None, "frames": [], "images": [], "errors": []}
    try:
        m = IG_POST.search(url)
        post = None
        if m:
            try:
                post = instagram_post(m.group(2))
            except Exception as e:
                result["errors"].append(f"임베드 화면 실패: {e}")
        if post and post["kind"] in ("GraphSidecar", "GraphImage") and post["items"]:
            fetch_items(post, stage, result, keep)
        else:
            fetch_single(url, post, stage, result, keep)
        if result["caption"]:
            (stage / "caption.txt").write_text(result["caption"], encoding="utf-8")
        stt_skipped = bool(result.pop("_stt_skipped", False))
        has_material = bool(result["frames"] or result["images"] or result["caption"].strip() or result["transcript"])
        if has_material:
            commit_stage(stage, out, result, source_id=url_source_id)
            if stt_skipped and not result["transcript"] and (out / "transcript.txt").is_file():
                result["transcript"] = str(out / "transcript.txt")
        else:
            result["dir"] = str(out)
    except (ValueError, OSError) as e:
        print(json.dumps({"url": url, "dir": None, "errors": [str(e)]}, ensure_ascii=False))
        sys.exit(1)
    finally:
        shutil.rmtree(stage, ignore_errors=True)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
