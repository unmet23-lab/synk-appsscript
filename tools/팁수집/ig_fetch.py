"""공유된 게시물 하나를 받아 분석 재료(본문·받아쓰기·장면·그림)로 정리한다.

사용: python ig_fetch.py <URL 또는 영상 파일 경로> [--keep-video]
마지막 줄에 JSON 요약을 출력한다. 인스타그램은 로그인 없이 공개 게시물만 받는다.
인스타는 공개 임베드 화면의 게시물 정보로 카드뉴스·여러 영상 묶음의 모든 장을 장 번호대로 받고,
공유 링크의 img_index(유호님이 보던 장)를 pointed로 알려 준다.
yt-dlp가 아는 다른 곳(YouTube Shorts, TikTok, X 영상)도 같은 방식으로 받는다.
"""

import html
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request

BIN = pathlib.Path.home() / ".local" / "bin"
YTDLP = str(BIN / "yt-dlp.exe")
WHISPER = str(BIN / "whisper-ctranslate2.exe")
FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
CACHE = pathlib.Path(
    os.environ.get("SYNK_TIP_CACHE")
    or pathlib.Path(os.environ.get("LOCALAPPDATA", pathlib.Path.home())) / "synk" / "tip-cache"
)
# 브라우저 전체 UA를 보내면 인스타가 스크립트 화면을 줘서 본문이 HTML에 없다.
UA = "Mozilla/5.0"
IG_POST = re.compile(r"instagram\.com/(?:[^/?#]+/)?(p|reel|reels|tv)/([A-Za-z0-9_-]+)")
UTF8_ENV = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
MAX_FRAMES = 12       # 영상 한 편
MAX_ITEMS = 20        # 인스타 카드뉴스 최대 장 수
MAX_ITEM_VIDEOS = 10  # 여러 장 묶음에서 받는 영상 수(넘는 영상은 표지 그림만)
ITEM_FRAMES = 4       # 묶음 속 영상 한 편의 장면 수
# small(CPU)은 한국어 속 영어 용어를 자주 틀렸다(「기터브」「발칵 지집했어요」). 이 PC에 받아 둔 large-v3-turbo를
# CPU로 쓴다(38.8초 영상에 27초, 10-21). GPU는 cublas64_12.dll이 없어 안 된다. 낱말 목록은 용어 표기만 돕고,
# 음악만 있는 영상은 그대로 빈 받아쓰기다.
WHISPER_MODELS = ("large-v3-turbo", "small")
WHISPER_PROMPT = ("Claude, ChatGPT, GitHub, Codex, Gemini, Cursor, Figma, Notion, Midjourney, Runway, Kling, "
                  "ElevenLabs, 프롬프트, 릴스, 훅, 트랜지션")


def run(cmd, timeout):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=timeout, env=UTF8_ENV)


def http_get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.geturl(), res.read()


def resolve(url):
    """instagram.com/share/... 같은 짧은 공유 주소를 실제 게시물 주소로 푼다."""
    if IG_POST.search(url):
        return url
    try:
        final, _ = http_get(url)
        return final
    except Exception:
        return url


def pointed_index(url):
    """공유 링크의 img_index(카드뉴스에서 보던 장, 1부터)를 읽는다."""
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
    try:
        n = int((q.get("img_index") or [""])[0])
    except ValueError:
        return None
    return n if n >= 1 else None


def post_id(url):
    m = IG_POST.search(url)
    if m:
        return m.group(2)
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


def clear_material(out):
    """다시 받을 때 옛 재료(그림·장면·영상·받아쓰기·본문)를 지운다. intake.json·claude_review.json은 둔다."""
    for name in ("images", "frames", "_stt"):
        shutil.rmtree(out / name, ignore_errors=True)
    for p in out.iterdir():
        if p.is_file() and re.match(r"(video[.-]|audio\.|transcript\.txt$|caption\.txt$)", p.name):
            p.unlink(missing_ok=True)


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
    if ytdlp_err:
        result["errors"].append(ytdlp_err)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print("사용: python ig_fetch.py <URL 또는 영상 파일 경로> [--keep-video]")
        sys.exit(2)
    sys.stdout.reconfigure(encoding="utf-8")
    keep = "--keep-video" in sys.argv
    target = args[0].strip()
    local = pathlib.Path(target)
    if local.is_file():
        # 직접 받은 영상 파일: 장면과 받아쓰기만 만든다.
        out = CACHE / re.sub(r"[^A-Za-z0-9_-]", "_", local.stem)[-60:]
        out.mkdir(parents=True, exist_ok=True)
        duration = probe_duration(local)
        texts, err = transcribe([local], out)
        print(json.dumps({"url": None, "dir": str(out), "type": "영상", "duration": duration,
                          "transcript": write_transcript(out, [(None, texts.get(local, ""))]),
                          "frames": extract_frames(local, duration, out / "frames"),
                          "errors": [err] if err else []}, ensure_ascii=False))
        return
    url = resolve(target)
    out = CACHE / post_id(url)
    out.mkdir(parents=True, exist_ok=True)
    result = {"url": url, "dir": str(out), "type": None, "uploader": None, "caption": "", "duration": None,
              "pointed": pointed_index(target) or pointed_index(url), "items": [],
              "transcript": None, "frames": [], "images": [], "errors": []}
    m = IG_POST.search(url)
    post = None
    if m:
        try:
            post = instagram_post(m.group(2))
        except Exception as e:
            result["errors"].append(f"임베드 화면 실패: {e}")
    if post and post["kind"] in ("GraphSidecar", "GraphImage") and post["items"]:
        fetch_items(post, out, result, keep)
    else:
        fetch_single(url, post, out, result, keep)
    if result["caption"]:
        (out / "caption.txt").write_text(result["caption"], encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
