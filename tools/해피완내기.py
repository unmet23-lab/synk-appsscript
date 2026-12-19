#!/usr/bin/env python3
"""HappyWan Prime 꾸러미 제출. 기본은 오프라인 검사, --실행만 업로드와 결제를 허용한다."""
import argparse
import hashlib
import http.client
import ipaddress
import json
import math
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, redirect_stdout
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
PACK_TOOLS = TOOLS.parent / "docs/마케팅/PULSE_포트폴리오_제작준비_20261012/시댄스무제한"
sys.path[:0] = [str(TOOLS), str(PACK_TOOLS)]
from 크레딧내기 import (boards, have, PIC, 굽기전, 받은뒤, 무시쓰는법, 첫판계획, 첫판잠금, 첫판확인,
                   판소스, 컷표찾기, CHECKED_SOURCE, 기본받을곳, 손님자리, 손님확인)
from 오리지널5종제작 import (FAL_UPLOAD_URL, HAPPYWAN_URL, IMAGE_TYPES, ApiError, ToolError, atomic_write,
                       is_windows_reserved, parse_key_text)

RESOLUTIONS = ("480p", "720p", "1080p")
RATIOS = ("9:16", "16:9", "1:1", "4:3", "3:4", "4:5", "21:9")
AUDIO_TYPES = {".mp3": "audio/mpeg", ".wav": "audio/wav"}
JOBS, RECEIPTS = "_해피완.json", "_받음.json"
DONE = ("done", "completed")


class UsageError(ToolError):
    """제출 전에 확인할 명령 인자 오류."""


def build_happywan_prompt(text, image_count, allow_audio=False, audio_count=0):
    if not isinstance(text, str):
        raise ToolError("지시문은 문자열이어야 합니다.")
    if not allow_audio and (audio_count or re.search(r"@\s*오디오|<<<audio_", text, re.I)):
        raise ToolError("외부 오디오 참조는 --오디오참조허용 없이는 제출할 수 없습니다.")
    if not 1 <= image_count <= 50:
        raise ToolError("참조 이미지는 1~50장이어야 합니다.")
    if not 0 <= audio_count <= 10:
        raise ToolError("참조 오디오는 최대 10개입니다.")
    prompt = re.sub(r"@\s*이미지\s*(\d+)", r"Image \1", text.strip())
    if allow_audio:
        prompt = re.sub(r"@\s*오디오\s*(\d+)", r"Audio \1", prompt)
    if not 1 <= len(prompt) <= 4000:
        raise ToolError("지시문은 1~4000자여야 합니다.")
    for tag, count in (("Image", image_count), ("Audio", audio_count)):
        if any(not 1 <= int(n) <= count for n in re.findall(rf"{tag}\s+(\d+)", prompt, re.I)):
            raise ToolError(f"{tag} 번호가 실제 첨부 범위를 벗어났습니다.")
    return prompt


def resolve_audio_flag(option, board):
    if option not in ("켬", "끔", "자동"):
        raise ToolError("소리는 자동, 켬, 끔 중에서 선택하세요.")
    return option == "켬" or (option == "자동" and board.get("소리") is not False)


def check_duration(value):
    if type(value) not in (int, float) or not 0 < value < 46:
        raise ToolError("영상 길이는 2~45초여야 합니다.")
    duration = math.ceil(value - 1e-6)
    if not 2 <= duration <= 45:
        raise ToolError("영상 길이는 2~45초여야 합니다.")
    return duration


def digest(data):
    return hashlib.sha256(data).hexdigest()


def happywan_request_print(prompt, duration, resolution, aspect_ratio, audio, reference_shas):
    request = dict(prompt=prompt, duration=duration, resolution=resolution, aspect_ratio=aspect_ratio,
                   audio=audio, reference_shas=reference_shas)
    return digest(json.dumps(request, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode())


def local_name(value):
    if (not isinstance(value, str) or not value.strip() or value.endswith((" ", "."))
            or re.search(r'[<>:"/\\|?*\x00-\x1f]', value) or is_windows_reserved(value)):
        raise ToolError("판 이름과 첨부 이름은 경로가 없는 파일 이름이어야 합니다.")
    return value


def split_media(pack, b):
    folder = Path(pack, b["폴더"])
    files = sorted(b["파일"])
    images = [n for n in files if n.lower().endswith(PIC)]
    images.sort(key=lambda n: 0 if n.startswith("1_") else 1 if "끝" in n else 2)
    audio = [n for n in files if Path(n).suffix.lower() in AUDIO_TYPES]
    # 목록에서 빠진 TTS도 무심코 쓰지 않도록 폴더 전체를 확인한다.
    has_audio = any(p.suffix.lower() in AUDIO_TYPES for p in folder.iterdir())
    return images, audio, has_audio


def control_files(pack, table):
    paths = [Path(pack, "_순서.json"), Path(pack, "순서표.md")]
    found = table or 컷표찾기(pack)
    if found:
        paths.append(Path(found))
    return {p: digest(p.read_bytes()) if p.exists() else None for p in paths}


def prepare(pack, b, args, controls):
    folder = Path(pack, b["폴더"])
    if b.get("빠진 파일") or not folder.is_dir():
        raise ToolError("꾸러미에 빠진 파일이나 판 폴더가 있습니다.")
    if b.get("소리만") or b.get("방식") == "목소리 판" or re.match(r"pv[\d-]", b["id"]):
        raise ToolError("영상 지시문 검사를 생략하는 목소리 판과 프리비즈 판은 지원하지 않습니다.")
    images, audio, has_audio = split_media(pack, b)
    if has_audio and not args.오디오참조허용:
        raise ToolError("mp3, wav가 있습니다. 외부 음성은 --오디오참조허용 없이 제출할 수 없습니다.")
    if any(n.lower().endswith((".mp4", ".webm", ".mov")) for n in b["파일"]):
        raise ToolError("이 도구는 동영상 참조를 지원하지 않습니다.")
    duration = check_duration(b.get("길이"))
    ratio = b.get("비율", "9:16")
    if ratio not in RATIOS or args.해상도 not in RESOLUTIONS:
        raise ToolError("지원하지 않는 비율 또는 해상도입니다.")
    if ratio == "4:5":
        print("4:5는 fal 공개 사양에 없어 서버에서 거절될 수 있습니다.", file=sys.stderr)
    source = 판소스(pack, b)
    raw = (folder / "지시문.txt").read_bytes()
    if digest(raw) != source[0][1]:
        raise ToolError("지시문을 읽는 동안 파일이 바뀌었습니다.")
    prompt = build_happywan_prompt(raw.decode("utf-8-sig"), len(images), args.오디오참조허용, len(audio))
    fields = dict(prompt=prompt, duration=duration, resolution=args.해상도, aspect_ratio=ratio,
                  audio=resolve_audio_flag(args.소리, b))
    # 명시적으로 허용한 소리도 그림 뒤에 순서대로 묶어, 음성만 바뀐 요청을 구별한다.
    shas = dict(source)
    refs = [(folder / n, shas[n]) for n in images + audio]
    fingerprint = happywan_request_print(**fields, reference_shas=[sha for _, sha in refs])
    return dict(pack=pack, board=b, fields=fields, source=source, refs=refs, images=len(images),
                controls=controls, media=(images, audio, has_audio), request_print=fingerprint)


def verify(plan, table):
    pack, b = plan["pack"], plan["board"]
    checked = CHECKED_SOURCE.get((pack, b["id"], b["폴더"]))
    if not checked:   # 검사하지 않은 판은 파일을 읽기도 전에 멈춘다
        raise ToolError("굽기 전 검사를 지나지 않은 판입니다. 다시 검사하세요.")
    source = 판소스(pack, b)
    shas = dict(source)
    if (checked[0] != plan["source"] or control_files(pack, table) != plan["controls"]
            or split_media(pack, b) != plan["media"] or source != plan["source"]
            or any(shas.get(p.name) != sha for p, sha in plan["refs"])):
        raise ToolError("검사 후 지시문, 컷표 또는 참조 파일이 바뀌었습니다. 다시 검사하세요.")


def load_key(key_file):
    key = (os.environ.get("FAL_KEY") or "").strip()
    if not key:
        path = Path(key_file).expanduser() if key_file else Path.home() / ".ai-tools/secrets/fal_unmet23.txt"
        try:
            key = parse_key_text(path.read_text(encoding="utf-8"), "last")
        except (OSError, UnicodeError):
            raise ToolError("FAL_KEY 또는 --키파일을 확인하세요.") from None
    if not re.fullmatch(r"[!-~]+", key):
        raise ToolError("fal 키가 비었거나 형식이 맞지 않습니다.")
    return key


# 큐와 발급 주소에만 키를 붙인다. 서명된 업로드와 결과 CDN에는 인증 헤더를 주지 않는다.
def public_ip(address):
    ip = ipaddress.ip_address(address)
    if (not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback or ip.is_link_local
            or ip.is_unspecified or getattr(ip, "ipv4_mapped", None) or getattr(ip, "sixtofour", None)):
        raise ToolError("외부 공개 주소가 아닌 연결을 차단했습니다.")


def validate_download_url(value):
    if not isinstance(value, str) or not value.isascii() or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        raise ToolError("올바른 HTTPS 주소가 아닙니다.")
    try:
        u = urllib.parse.urlsplit(value)
        host = u.hostname
        if (u.scheme != "https" or not host or u.username is not None or u.port not in (None, 443)
                or "%" in u.netloc or u.fragment or host.rstrip(".").split(".")[-1] in ("localhost", "local")):
            raise ToolError("허용되지 않은 HTTPS 주소입니다.")
        try:
            ip = ipaddress.ip_address(host)
        except ValueError:
            if not re.fullmatch(r"[a-z0-9.-]+", host) or re.fullmatch(r"(?:0x[\da-f]+|\d+)(?:\.(?:0x[\da-f]+|\d+))*\.?", host):
                raise ToolError("호스트 이름이 올바르지 않습니다.")
        else:
            public_ip(ip)
    except ValueError:
        raise ToolError("주소 형식이 틀렸습니다.") from None
    return value


def queue_url(value):
    u = urllib.parse.urlsplit(validate_download_url(value))
    if u.netloc != "queue.fal.run" or not u.path.startswith("/") or u.path.startswith("//"):
        raise ToolError("fal 대기열 밖으로 키를 보낼 수 없습니다.")
    return value


def addresses(host, port):
    records = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not records:
        raise ToolError("주소를 확인하지 못했습니다.")
    for _, _, _, _, addr in records:
        public_ip(addr[0])
    return records


def connect_public(endpoint, timeout, source_address=None):
    # 검증한 sockaddr로만 연결한다. DNS를 다시 묻지 않으며 TLS SNI와 인증서는 원래 호스트 기준이다.
    for family, kind, proto, _, addr in addresses(*endpoint):
        sock = socket.socket(family, kind, proto)
        try:
            sock.settimeout(timeout)
            if source_address:
                sock.bind(source_address)
            sock.connect(addr)
            return sock
        except OSError:
            sock.close()
    raise ToolError("HTTPS 연결을 열 수 없습니다.")


class PublicConnection(http.client.HTTPSConnection):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._create_connection = connect_public


class PublicHTTPS(urllib.request.HTTPSHandler):
    def https_open(self, req):
        validate_download_url(req.full_url)
        return self.do_open(PublicConnection, req, context=self._context)


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.get_method() != "GET" or req.has_header("Authorization"):
            raise ToolError("인증 요청 또는 업로드의 리다이렉트를 차단했습니다.")
        validate_download_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def send(method, url, *, data=None, key=None, mime=None, timeout=60):
    validate_download_url(url)
    headers = {"Content-Type": mime} if mime else {}
    if key:
        if url != FAL_UPLOAD_URL:
            queue_url(url)
        headers["Authorization"] = f"Key {key}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), PublicHTTPS(), SafeRedirect())
    try:
        with opener.open(req, timeout=timeout) as response:
            return response.read()
    except urllib.error.HTTPError as exc:
        raise ApiError(f"fal 요청 실패(HTTP {exc.code})", status=exc.code) from None
    except (OSError, ValueError, http.client.HTTPException):
        raise ToolError("fal 전송이 끊겼습니다. 장부의 접수 상태를 확인하세요.") from None


def send_json(method, url, key, payload=None, timeout=60):
    data = json.dumps(payload, ensure_ascii=False).encode() if payload is not None else None
    answer = json.loads(send(method, url, data=data, key=key, mime="application/json", timeout=timeout))
    if not isinstance(answer, dict):
        raise ToolError("fal 응답이 JSON 객체가 아닙니다.")
    return answer


def public_url(value, key):
    url = validate_download_url(value)
    if key in urllib.parse.unquote(url):
        raise ToolError("비밀키가 포함된 외부 주소를 차단했습니다.")
    return url


def upload_references(plan, key):
    urls = []
    for p, sha in plan["refs"]:
        data = p.read_bytes()
        if digest(data) != sha:
            raise ToolError("업로드 직전 참조 파일이 바뀌었습니다.")
        ext = p.suffix.lower()
        mime = (IMAGE_TYPES | AUDIO_TYPES)[ext]
        ticket = send_json("POST", FAL_UPLOAD_URL, key, {"content_type": mime, "file_name": sha[:16] + ext})
        target = public_url(ticket.get("upload_url"), key)
        url = public_url(ticket.get("file_url"), key)
        addresses(urllib.parse.urlsplit(url).hostname, 443)
        send("PUT", target, data=data, mime=mime, timeout=180)
        urls.append(url)
    return urls


def job_urls(job):
    rid = job.get("request_id")
    if not isinstance(rid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", rid):
        raise ToolError("접수 번호가 올바르지 않습니다. 다시 결제하지 않았습니다.")
    base = f"{HAPPYWAN_URL}/requests/{rid}"
    return (queue_url(job.get("status_url", base + "/status")), queue_url(job.get("response_url", base)))


def wait_for_result(job, key, timeout):
    status, response = job_urls(job)
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        state = send_json("GET", status, key, timeout=min(60, max(1, deadline - time.monotonic()))).get("status")
        if state == "COMPLETED":
            video = send_json("GET", response, key).get("video")
            url = public_url(video.get("url") if isinstance(video, dict) else None, key)
            data = send("GET", url, timeout=600)
            if data[4:8] != b"ftyp":
                raise ToolError("결과 파일이 MP4가 아닙니다.")
            return data
        if state not in ("IN_QUEUE", "IN_PROGRESS"):
            raise ToolError("fal 작업 상태를 확인할 수 없습니다. 접수 번호를 보존했습니다.")
        time.sleep(min(10, max(0, deadline - time.monotonic())))
    raise ToolError("대기 시간이 지났습니다. 같은 명령으로 접수된 작업을 이어받으세요.")


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


class Ledger:
    """첫판잠금이 프로세스 사이를, 이 잠금이 같은 실행의 동시 제출을 맡는다."""
    def __init__(self, out):
        self.out = out
        self.lock = threading.Lock()
        self.taken = set()
        self.jobs = self.read(JOBS)
        self.receipts = self.read(RECEIPTS)
        for job in self.jobs.values():
            if (not isinstance(job, dict) or not re.fullmatch(r"[a-f0-9]{64}", str(job.get("request_print")))
                    or job.get("state") not in ("submitting", "submitted", "failed", *DONE)):
                raise ToolError("제출 장부가 손상되었습니다. 새로 결제하지 않았습니다.")

    def read(self, name):
        path = self.out / name
        rows = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {}
        if not isinstance(rows, dict) or not all(isinstance(row, dict) for row in rows.values()):
            raise ToolError("장부가 JSON 객체 형식이 아닙니다.")
        return rows

    def save(self, name, index, row, key):
        with self.lock:
            ledger = self.jobs if name == JOBS else self.receipts
            # 완료 시각이 달라도 삽입 순서가 제출 순서다. 재제출 시 이전 기록을 덮지 않는다.
            updated = {**ledger, index: row}
            text = json.dumps(updated, ensure_ascii=False, indent=2)
            if key in text:
                raise ToolError("장부에 키를 기록할 수 없습니다.")
            atomic_write(self.out / name, text.encode())
            ledger[index] = row

    def find_job(self, fingerprint, resubmit):
        if resubmit:
            return None
        for index, job in reversed(self.jobs.items()):
            if job["request_print"] != fingerprint or job["state"] == "failed":
                continue
            if job["state"] == "submitting":
                board_id = job["판"]
                raise ToolError(f"{board_id}: submitting 상태입니다. 결제 여부를 확인한 뒤 해당 판만 다시 내려면 "
                                f"python -X utf8 tools/해피완내기.py <꾸러미> {board_id} --실행 --다시제출")
            if job["state"] in DONE and not job.get("request_id") and have(self.out, job["판"]):
                return None  # 접수 번호 없는 구판은 아래에서 기존 파일을 보존한다.
            job_urls(job)  # 키 조회보다 먼저 장부의 두 주소를 모두 확인한다.
            return index, job
        return None

    def filenames(self, pid):
        with self.lock:
            i = 1
            while True:
                stem = pid if i == 1 else f"{pid}__{i}"
                pair = (self.out / f"{stem}.mp4", self.out / f"{stem}_raw.mp4")
                if all(p not in self.taken and not os.path.lexists(p) for p in pair):
                    self.taken.update(pair)
                    return pair
                i += 1

    def previous_file(self, index, plan, args):
        with self.lock:
            rows = [r for r in self.receipts.values() if r.get("해피완접수") == index
                    and r.get("판") == plan["board"]["id"] and r.get("소스") == plan["source"]
                    and r.get("보정") == args.보정 and r.get("크기") == args.크기]
        for row in reversed(rows):
            path = self.out / local_name(row.get("파일"))
            if path.is_file() and digest(path.read_bytes()) == row.get("sha256"):
                return path
        return None


def customer_check(plan):
    try:
        손님확인(plan["pack"])
    except RuntimeError as exc:
        raise ToolError(str(exc)) from None


def submit(plan, ledger, args, key):
    verify(plan, args.컷표)
    customer_check(plan)   # 올리는 것도 손님 자료가 나가는 일이라 올리기 전에, 올리는 사이 바뀔 수 있어 내기 직전에 한 번 더 묻는다
    urls = upload_references(plan, key)
    count = plan["images"]
    payload = {**plan["fields"], "reference_image_urls": urls[:count]}
    if urls[count:]:
        payload["reference_audio_urls"] = urls[count:]
    if key in json.dumps(payload, ensure_ascii=False):
        raise ToolError("요청 본문에 키가 들어 있습니다.")
    customer_check(plan)
    verify(plan, args.컷표)
    index = os.urandom(16).hex()
    job = {"판": plan["board"]["id"], "request_print": plan["request_print"], "state": "submitting",
           "startedAt": now(), **plan["reasons"]}
    ledger.save(JOBS, index, job, key)
    # POST 응답을 못 받으면 결제 여부가 불명확하므로 submitting을 그대로 남긴다.
    try:
        answer = send_json("POST", HAPPYWAN_URL, key, payload, timeout=120)
    except ApiError as exc:
        status = exc.status
        if status is not None and 400 <= status < 500 and status not in (408, 429):
            ledger.save(JOBS, index, {**job, "state": "failed", "error": f"HTTP {status}"}, key)
        raise
    status, response = job_urls(answer)
    job = {**job, "state": "submitted", "request_id": answer["request_id"], "submittedAt": now(),
           "status_url": status, "response_url": response}
    ledger.save(JOBS, index, job, key)
    return index, job


def receive(plan, data, index, job, ledger, args, key):
    b, fields = plan["board"], plan["fields"]
    verify(plan, args.컷표)
    final, raw = ledger.filenames(b["id"])
    if args.보정 == "없음":
        atomic_write(final, data)
    else:
        atomic_write(raw, data)
        # 보정 도중 끊겨도 미완성 파일을 첫 컷으로 인식하지 않는다.
        with tempfile.TemporaryDirectory(dir=ledger.out) as temp:
            target = Path(temp) / final.name
            cmd = [sys.executable, "-X", "utf8", str(TOOLS / "해피완60fps.py"), "smooth", str(raw), str(target),
                   "--모드", args.보정, "--크기", args.크기, "--검증"]
            env = {k: v for k, v in os.environ.items() if k.upper() != "FAL_KEY"}
            result = subprocess.run(cmd, capture_output=True, env=env)
            if result.returncode or not target.is_file() or not target.stat().st_size:
                raise ToolError(f"보정에 실패했습니다. 원본 {raw.name}을 보존했습니다.")
            os.replace(target, final)
    row = {"판": b["id"], "순서": b.get("순서", 0), "파일": final.name,
           "만든때": job.get("submittedAt", now()), "받은때": now(), "길이": fields["duration"],
           "비율": fields["aspect_ratio"], "화질": fields["resolution"], "소리": fields["audio"],
           "모델": "fal happy-wan prime", "길": "해피완내기", "지시문": fields["prompt"], "소스": plan["source"],
           "보정": args.보정, "크기": args.크기, "sha256": digest(final.read_bytes()), **plan["reasons"]}
    # 보정 모드나 크기를 바꿔도 기존 파일을 검증할 때 쓸 소스 지문을 보존한다.
    row["해피완접수"] = index
    ledger.save(RECEIPTS, os.urandom(16).hex(), row, key)
    ledger.save(JOBS, index, {**job, "state": "done", "file": final.name}, key)
    return final


def run_group(plans, previous, ledger, args, key):
    # 서로 다른 판 id라도 같은 입력이면 한 번만 결제하고 같은 영상을 받는다.
    if previous:
        for plan in plans:
            verify(plan, args.컷표)
    index, job = previous or submit(plans[0], ledger, args, key)
    data = None
    files = {}
    for plan in plans:
        path = ledger.previous_file(index, plan, args)
        if path is None:
            if data is None:
                data = wait_for_result(job, key, args.대기분 * 60)
            path = receive(plan, data, index, job, ledger, args, key)
        files[plan["board"]["id"]] = path
    return files


def arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("대상", nargs="+", help="꾸러미 폴더와 선택할 판 id")
    parser.add_argument("--받을곳", type=str)
    parser.add_argument("--해상도", choices=RESOLUTIONS, default="720p")
    parser.add_argument("--동시", type=int, default=2)
    parser.add_argument("--소리", choices=("자동", "켬", "끔"), default="자동")
    parser.add_argument("--오디오참조허용", action="store_true")
    parser.add_argument("--컷표")
    parser.add_argument("--보정", choices=("없음", "cinema24", "24fps", "30fps", "60fps"), default="없음")
    parser.add_argument("--크기", default="1080x1920")
    parser.add_argument("--걸림무시", help=무시쓰는법)
    parser.add_argument("--첫컷건너뜀", metavar="날짜와 유호님 말씀")
    parser.add_argument("--키파일")
    parser.add_argument("--대기분", type=float, default=30)
    for opt in ("다시제출", "실행", "json"):
        parser.add_argument("--" + opt, action="store_true")
    args = parser.parse_intermixed_args(argv)
    for opt in ("--걸림무시", "--컷표", "--첫컷건너뜀", "--키파일", "--받을곳"):
        value = getattr(args, opt[2:])
        if value is not None and not value.strip():
            parser.error(f"{opt} 값을 입력하세요.")
    if args.받을곳 is not None:
        args.받을곳 = Path(args.받을곳)
    if args.동시 < 1 or not math.isfinite(args.대기분) or args.대기분 <= 0:
        parser.error("동시와 대기분은 양수여야 합니다.")
    if not re.fullmatch(r"[1-9]\d*x[1-9]\d*", args.크기) or any(int(n) % 2 for n in args.크기.split("x")):
        parser.error("크기는 양의 짝수 해상도여야 합니다.")
    return args


def select_plans(args):
    packs = list(dict.fromkeys(str(Path(p).resolve()) for p in args.대상 if Path(p).is_dir()))
    wanted = [p for p in args.대상 if not Path(p).is_dir()]
    if args.다시제출 and not wanted:
        raise UsageError("--다시제출은 잠긴 판 id를 직접 지정해야 합니다: "
                         "python -X utf8 tools/해피완내기.py <꾸러미> <판 id> --실행 --다시제출")
    if not packs:
        raise ToolError("꾸러미 폴더가 없습니다.")
    적은 = [os.path.abspath(p) for p in args.대상 if Path(p).is_dir()]   # 링크를 풀지 않은 길로 본다 — 주문 폴더 아래의 링크는 풀면 안 보인다
    받을곳 = os.path.abspath(args.받을곳 or 기본받을곳(적은[0], args.컷표))
    손님자리(적은, args.컷표, 받을곳)
    out = Path(받을곳).resolve()
    plans, seen = {}, set()
    for pack in packs:
        controls = control_files(pack, args.컷표)
        for b in boards(pack):
            pid = local_name(b["id"])
            if pid.casefold() in seen:
                raise ToolError("같은 받을곳에서 판 id가 중복됩니다.")
            seen.add(pid.casefold())
            folder = Path(pack, local_name(b["폴더"]))
            if folder.resolve().parent != Path(pack):
                raise ToolError("꾸러미 밖의 판 폴더입니다.")
            names = b.get("파일")
            if not isinstance(names, list):
                raise ToolError("판의 파일 목록이 필요합니다.")
            for name in ["지시문.txt", *names]:
                if (folder / local_name(name)).resolve().parent != folder:
                    raise ToolError("판 폴더 밖의 첨부입니다.")
            if wanted and pid not in wanted:
                continue
            plans[pid] = prepare(pack, b, args, controls)
    if not plans or set(wanted) - plans.keys():
        raise ToolError("꾸러미에 해당 판이 없습니다.")
    return out, [plans[x] for x in dict.fromkeys(wanted or plans)], bool(wanted)


def execute(args, *, output=None):
    out, plans, direct = select_plans(args)
    todo = [(p["pack"], {**p["board"], "소리": p["fields"]["audio"]}) for p in plans]
    for pack, b in todo:
        CHECKED_SOURCE.pop((pack, b["id"], b["폴더"]), None)
    ignored = 굽기전(todo, args.걸림무시, args.컷표)
    preview = []
    for plan in plans:
        verify(plan, args.컷표)
        pid = plan["board"]["id"]
        reasons = {}
        if pid in ignored:
            reasons["걸림무시"] = ignored[pid]
        if args.첫컷건너뜀:
            reasons["첫컷건너뜀"] = args.첫컷건너뜀
        plan["reasons"] = reasons
        fields = plan["fields"]
        preview.append({"판": pid, "request_print": plan["request_print"], "그림": plan["images"],
                        **{k: v for k, v in fields.items() if k != "prompt"}, **reasons})
    if not args.실행:
        return {"dryRun": True, "판": preview}
    with 첫판잠금(out):
        ledger = Ledger(out)
        groups = {}
        for p in plans:
            groups.setdefault(p["request_print"], []).append(p)
        previous = {fp: ledger.find_job(fp, args.다시제출) for fp in groups}
        # 같은 접수의 재다운로드와 보정은 허용하되 새 요청으로 기존 결과를 다시 결제하지 않는다.
        if not args.다시제출:
            done = {}
            for job in ledger.jobs.values():
                if job["state"] in DONE:
                    done.setdefault(job.get("판"), set()).add(job["request_print"])
            skip = set()
            for p in plans:
                pid, fp = p["board"]["id"], p["request_print"]
                if previous[fp]:
                    continue
                if pid in done and fp not in done[pid]:
                    retry = f"<꾸러미> {pid} --실행 --다시제출"
                    if direct:
                        raise ToolError(f"{pid}: 기존 완료 기록과 현재 요청이 다릅니다. 새로 결제해 다시 내려면: "
                                        f"python -X utf8 tools/해피완내기.py {retry}")
                    print(f"건너뜀 {pid}: 이미 완료 기록/결과 파일 있음 (바뀐 요청으로 새로 내려면 {retry})", file=output)
                    skip.add(pid)
                elif (not direct or pid in done) and have(out, pid):
                    skip.add(pid)
            todo = [(pack, b) for pack, b in todo if b["id"] not in skip]
        selected, trials = set(), []
        for pack in dict.fromkeys(p for p, _ in todo):
            rows = [b for p, b in todo if p == pack]
            if not args.첫컷건너뜀:
                rows, trial = 첫판계획(pack, str(out), rows, args.컷표, direct)
                if trial:
                    trials.append(trial)
            selected.update(b["id"] for b in rows)
        batches = []
        for fp, group in groups.items():
            active = [p for p in group if p["board"]["id"] in selected]
            if active:
                for plan in active:
                    verify(plan, args.컷표)
                batches.append((active, previous[fp]))
        files = {}
        if batches:
            key = load_key(args.키파일)
            try:
                with ThreadPoolExecutor(args.동시) as pool:
                    work = [pool.submit(run_group, group, prev, ledger, args, key) for group, prev in batches]
                    for task in work:
                        files.update(task.result())
            except ToolError as exc:
                raise ToolError(str(exc).replace(key, "[비밀키]")) from None
        for pack in dict.fromkeys(p for p, _ in todo):
            받은뒤(pack, str(out), args.컷표, [b["id"] for p, b in todo if p == pack and b["id"] in files])
        for trial in trials:
            첫판확인(trial, files[trial[3]["id"]])
        return {"dryRun": False, "받을곳": str(out), "파일": {pid: p.name for pid, p in files.items()}}


@contextmanager
def progress(json_mode):
    # 첫컷검사가 띄우는 자식 프로세스도 표준 출력의 JSON에 진행 글을 섞지 않게 한다.
    if not json_mode or sys.stdout is not sys.__stdout__:
        with redirect_stdout(sys.stderr):
            yield
        return
    sys.stdout.flush()
    saved = os.dup(1)
    try:
        os.dup2(2, 1)
        with redirect_stdout(sys.stderr):
            yield
    finally:
        os.dup2(saved, 1)
        os.close(saved)


def main(argv=None):
    args = arguments(sys.argv[1:] if argv is None else argv)
    try:
        output = sys.stderr if args.json else sys.stdout
        with progress(args.json):
            result = execute(args, output=output)
    except ToolError as exc:
        print(f"멈춤: {exc}", file=sys.stderr)
        return 2 if isinstance(exc, UsageError) else 1
    except Exception as exc:
        # URL, fal 응답 본문, 인증 헤더가 담길 수 있는 외부 예외 원문은 내보내지 않는다.
        print(f"입력, 장부 또는 전송 결과를 확인하세요({type(exc).__name__}).", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    elif result["dryRun"]:
        for row in result["판"]:
            print(f"{row['판']}  {row['duration']}초  {row['aspect_ratio']}  {row['resolution']}  그림 {row['그림']}장")
        print("미리 보기만 했습니다. 제출하려면 --실행을 붙이세요.")
    else:
        for pid, name in result["파일"].items():
            print(f"{pid} 받음  {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
