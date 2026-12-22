# 드리미나 시댄스와 HappyWan — 꾸러미 판을 공식 CLI(dreamina-canvas)로 내고 받는다(2026-11-04, 유호님 「필요하면 cli 설치하고 진행해도돼」).
#   python -X utf8 드리미나내기.py <꾸러미 폴더> [<판 id>…] [--받을곳 <폴더>] [--상한 크레딧] [--동시 3] [--계정 ultra] [--해상도 720p] [--모델 seedance_2.5_flash] [--컷표 <컷순서.json>] [--걸림무시 "<판 id>,…: <까닭>"] [--실행]
#   내기 전에 낼 판의 지시문을 스스로 검사한다(11-10, 크레딧내기.py의 굽기전) — 사람을 굳히는 낱말 · 손 없이 움직이는 물건 · 실내의 눈이 걸리면 --실행이어도 내지 않는다.
#   컷표(--컷표, 안 주면 꾸러미 폴더나 그 한 층 위의 컷표.json)가 있으면 표 검사 · 빛 문장 대조도 돈다. 그래도 내야 하면 --걸림무시 "<판 id>,<판 id>: <까닭>"(그 판만) · "모두: <까닭>"
#   — _드리미나.json 그 판 줄의 「걸림무시」 칸에 남는다. _순서.json 판의 "컷" · "소리만" · "인물" 칸은 크레딧내기.py 머리 설명과 같다.
#   --계정은 CLI 로그인 칸(--profile)이다. --캔버스 <ID>로 편 전용 캔버스를 지정한다. 생략 시 기본은 캔버스.txt, 계정 지정 시 캔버스_<칸>.txt(git 밖)를 쓴다. PULSE 손님 편은 생략하지 못한다(12-19).
#   기본은 미리 보기(낼 판 · 초 · 크레딧 · 잔액)만 찍는다. --실행일 때만 낸다. 견적이 --상한(안 주면 잔액)을 넘으면 내지 않는다.
# 판 읽기는 크레딧내기.py의 boards()와 같다(_순서.json 또는 순서표.md). 판을 안 주면 받을곳에 아직 없는 판 전부(판 수만큼), 판을 주면 판마다 한 번씩만 낸다.
# 입력: 소리 · 끝 외 참고 · 두 샷이 없으면 first_last_frame(시작 · 끝 프레임을 서버가 프레임으로 받음),
#   소리나 참고 그림이 있으면 m2v(옴니 레퍼런스) — 이때 시작 그림은 참고일 뿐 프레임으로 고정되지 않는다(CLI · 웹 모두 첫 프레임과 소리를 함께 받는 칸이 없다).
#   지시문의 @이미지 N · @오디오 N은 올린 파일의 {{res:<id>}}로 바꾼다. 비율은 판대로(CLI 필수), 720p, 소리 끄는 칸은 없다 — 소리 끔 판도 소리가 붙어 나오면 쓸 때 뺀다.
# 받은 파일: 계정 설정 「AI 워터마크 삭제」가 꺼져 있으면 왼쪽 위에 「AI」 표시가 박힌다 — 11-04 켰고, 이미 구운 판도 같은 resourceId로 다시 받으면 표시 없는 파일이 온다(크레딧 0, README 「드리미나 비교(11-04)」). 첫 프레임 판은 크기가 시작 그림 비율을 따른다(2752x1536 → 1284x716).
#   이 설정은 계정마다 따로다 — 11-05 울트라 계정에서도 켰다(그 전에 받은 첫 판은 표시가 있어 같은 resourceId로 다시 받았다).
#   파일 머리의 프레임률이 60으로 적혀 재기.py 등이 장을 겹쳐 읽는다 — 실제 97장 · 24fps라 잴 때는 fps=24로 옮겨 잰다.
# 값: 모델과 해상도별 단가를 우선하고, 실측이 없는 조합은 기존 계정별 단가를 쓴다. m2v는 15%를 더 잡고 판에 적힌 상한이 있으면 그대로 쓴다.
#   받은 뒤 잔액으로 다시 잰다. 영상 받은 것은 받을곳/<판>.mp4(둘째부터 __2), 기록은 받을곳/_드리미나.json.
#   받은 판은 받을곳/_받음.json(받기.py와 같은 꼴)에도 적는다(11-05) — 견본떼기.py · 웹꾸러미.py의 끝 프레임(rs-C53b · hg-F6) · 재기.py가 그 장부로 판을 찾는다.
# 받은 파일마다 왼쪽 위 「AI」 표시를 잰다(11-05, 유호님 「표시 지우긱는 꼭 지워줘」) — 장 평균 높은 결을 표시 견본과 견줌, 표시 있음 0.86~1.00 · 없음 0.09~0.22로
#   갈려 0.5 넘으면 같은 resourceId로 두 번까지 다시 받고, 그래도 있으면 알린다. 견본은 받음/_드리미나비교/hs-S07-B_dr.mp4(표시 있는 판)에서 한 번 떠 둔다.
# 끊기면 다시 내지 않는다 — 기록에 submitId가 있으니 그 id로 `dreamina-canvas operation wait <submitId> --project-id <캔버스>`를 본다.
import json, math, os, re, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from typing import NamedTuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from 크레딧내기 import boards, PIC, 굽기전, 받은뒤, 인자값, 무시쓰는법, 첫판계획, 첫판잠금, 첫판확인, 굳힌사본, 기본받을곳, 손님자리, 손님확인, 멈춤끝, 잰판들

IGNORED = {}   # 판 id → 까닭 — --걸림무시로 지시문 걸림을 넘겨 낸 판(장부의 「걸림무시」 칸)
캔버스쓸주문 = None   # 이번 실행의 주문 번호(우리 편은 빈 글) — 첫 첨부를 올리기 직전에 이 이름으로 캔버스의 주인을 적는다
SKIP_FIRST = None   # --첫컷건너뜀 까닭 — 유호님이 그 회차의 첫 컷 판정을 건너뛰라고 하신 때만(장부의 「첫컷건너뜀」 칸, 11-24 「gpt 판정 이번엔 스킵해」)
HOME = os.path.join(os.path.expanduser("~"), ".ai-tools", "dreamina-canvas")
EXE = os.path.join(HOME, "dreamina-canvas.exe") if os.name == "nt" else "dreamina-canvas"
DAY = "C:/Users/q1212/Documents/synk-vendor/pulse-seedance-day-20261028"
PROFILE = None   # CLI 로그인 칸 — main()의 --계정이 정한다
PROJECT = None   # --캔버스 또는 계정별 기존 캔버스로 실행할 때 정한다.
PER_SEC_OF = {None: 37, "ultra": 19, "unmet23": 37}   # unmet23 = Advanced 분기(11-17 CLI 720p 초당 22 → 11-26 01:40 `node quote` 4초 148 · 5초 185로 초당 37)
PER_SEC_RES = {("unmet23", "480p"): 17}   # 11-18 CLI 상한 1로 물은 최소 상한: 480p 6초 102 · 7초 119
# 2026-12-22 unmet23 node quote, t2v 5초 minimumCreditCeiling 기준 초당 단가. 2.5의 480p는 기존 실측.
PER_SEC_MODEL_DEFAULT = {
    ("720p", "seedance_2.6_flash"): 10, ("1080p", "seedance_2.6_flash"): 25,
    ("720p", "seedance_2.6"): 37, ("1080p", "seedance_2.6"): 91, ("4k", "seedance_2.6"): 145,
    ("480p", "seedance_2.5"): 17, ("720p", "seedance_2.5"): 29,
    ("1080p", "seedance_2.5"): 53, ("4k", "seedance_2.5"): 145,
    ("480p", "seedance_2.5_flash"): 8, ("720p", "seedance_2.5_flash"): 24,
    ("480p", "seedance_2.5_draft"): 13,
    ("480P", "dreamina_happywan"): 7, ("720P", "dreamina_happywan"): 15, ("1080P", "dreamina_happywan"): 29,
    ("480P", "dreamina_happywan_prime"): 9, ("720P", "dreamina_happywan_prime"): 20, ("1080P", "dreamina_happywan_prime"): 40,
}
PER_SEC_MODEL = {("unmet23", res, model): rate for (res, model), rate in PER_SEC_MODEL_DEFAULT.items()}
PER_SEC_MODEL.update({
    ("ultra", "720p", "seedance_2.5"): 19,  # 11-05 울트라 실측 초당 18, 요금표 상한 19
    (None, "720p", "seedance_2.5"): 37,     # 11-04 기본 칸 실제 차감
    ("ultra", "480p", "seedance_2.5_flash"): 8,
})
MODEL = "seedance_2.5"
RES = "720p"
lock = threading.Lock()
우리편 = "자사"   # 캔버스 주인 기록에서 손님 주문이 아닌 편
TAKEN = []   # 이번 실행에서 받으려고 잡아 둔 파일 이름


MODEL_ALIASES = {
    "seedance2.6": "seedance_2.6",
    "seedance2.6_flash": "seedance_2.6_flash", "seedance2.6flash": "seedance_2.6_flash",
    "seedance2.5": "seedance_2.5",
    "seedance2.5_flash": "seedance_2.5_flash", "seedance2.5flash": "seedance_2.5_flash",
    "seedance2.5_draft": "seedance_2.5_draft", "seedance2.5draft": "seedance_2.5_draft",
    "happywan": "dreamina_happywan",
    "happywan_prime": "dreamina_happywan_prime", "happywanprime": "dreamina_happywan_prime",
}


class ModelSpec(NamedTuple):
    resolutions: tuple
    min_sec: int
    max_sec: int
    max_refs: int


MODEL_SPECS = {
    "seedance_2.6": ModelSpec(("720p", "1080p", "4k"), 4, 30, 50),
    "seedance_2.6_flash": ModelSpec(("720p", "1080p"), 4, 30, 20),
    "seedance_2.5": ModelSpec(("480p", "720p", "1080p", "4k"), 4, 30, 50),
    "seedance_2.5_flash": ModelSpec(("480p", "720p"), 4, 30, 50),
    "seedance_2.5_draft": ModelSpec(("480p",), 4, 30, 50),
    "dreamina_happywan": ModelSpec(("480P", "720P", "1080P"), 4, 45, 70),
    "dreamina_happywan_prime": ModelSpec(("480P", "720P", "1080P"), 4, 45, 70),
}


def normalize_model(model):
    s = model.strip()
    key = s.lower()
    return key if key in MODEL_SPECS else MODEL_ALIASES.get(key, s)


def normalize_resolution(model, res):
    s = res.strip()
    spec = MODEL_SPECS.get(model)
    if not spec:
        return s
    key = s.lower()
    for allowed in spec.resolutions:
        if allowed.lower() == key:
            return allowed
    if model in ("seedance_2.6", "seedance_2.6_flash") and key == "480p":
        raise SystemExit("시댄스 2.6은 480p를 지원하지 않는다 — 초안 시험은 `--모델 seedance_2.6_flash --해상도 720p`(초당 10크레딧)를 쓴다")
    raise SystemExit(f"{model}에서 해상도 {s}를 쓸 수 없다. 지원 해상도: {', '.join(spec.resolutions)}")


def credit_rate(profile, res, model):
    return (PER_SEC_MODEL.get((profile, res, model))
            or PER_SEC_MODEL_DEFAULT.get((res, model))
            or PER_SEC_RES.get((profile, res))
            or PER_SEC_OF.get(profile, PER_SEC_OF[None]))


PER_SEC = credit_rate(PROFILE, RES, MODEL)


def cli(*args, check=True, timeout=3000):
    prof = ["--profile", PROFILE] if PROFILE else []
    r = subprocess.run([EXE, *prof, "--format", "json", "--non-interactive", *args], capture_output=True, text=True, encoding="utf-8", timeout=timeout)
    try:
        j = json.loads(r.stdout or r.stderr)
    except ValueError:
        raise RuntimeError(f"CLI 답을 못 읽음: {(r.stdout or r.stderr)[:300]}")
    if check and not j.get("ok"):
        raise RuntimeError(json.dumps(j.get("error") or j, ensure_ascii=False)[:600])
    return j


def 캔버스주인(주문, 적기=False):
    """캔버스는 주인 하나의 것이다 — 손님 주문마다 따로, 우리 편은 우리 편끼리만 쓴다. 다른 주인의 것이거나 손님 편인데 우리 기본 캔버스면 아무것도 올리기 전에 멈춘다.
    주문이 빈 글이면 우리 편이다. 적기는 판마다 사본과 승인을 다 본 뒤 첨부를 올리기 직전에만 준다(한 번도 안 쓴 캔버스를 차지해 두지 않게)."""
    주인 = 주문 or 우리편
    if not re.fullmatch(r"[\w-]{1,128}", PROJECT, re.A):
        if 주문:
            raise SystemExit(f"--캔버스 ID의 꼴이 아니다: {PROJECT}")
        return
    폴더, 기본들 = os.path.join(HOME, "캔버스주인"), []
    for 이름 in os.listdir(HOME) if os.path.isdir(HOME) else []:
        if re.fullmatch(r"캔버스(_.+)?\.txt", 이름):
            with open(os.path.join(HOME, 이름), encoding="utf-8") as f:
                기본들.append(f.read().strip())
    if 주문 and PROJECT in 기본들:
        raise SystemExit("멈춤: 손님 편은 기본 캔버스에 올리지 않는다 — 이 주문만 쓰는 캔버스의 ID를 --캔버스로 준다")
    자리 = os.path.join(폴더, f"{PROJECT}.txt")
    if 적기:
        os.makedirs(폴더, exist_ok=True)
        try:
            with open(자리, "x", encoding="utf-8") as f:
                f.write(주인)
        except FileExistsError:
            pass
    if os.path.exists(자리):
        with open(자리, encoding="utf-8") as f:
            적힌 = f.read().strip()
        if 적힌 != 주인:
            raise SystemExit(f"멈춤: 이 캔버스는 {'우리 편이 쓰던 것' if 적힌 == 우리편 else f'다른 손님 주문({적힌 or chr(63)})의 것'}이다 — {'이 주문만 쓰는 새' if 주문 else '우리 편의'} 캔버스 ID를 --캔버스로 준다")


def balance():
    return int(float(cli("auth", "account")["data"]["availableCredits"]))


def split_media(pack, b):   # 크레딧내기와 같은 차례 — 시작 · 끝 · 그 밖의 그림 · 소리
    files = sorted(b["파일"])
    start = [f for f in files if f.startswith("1_") and f.lower().endswith(PIC)]
    end = [f for f in files if "끝" in f and f.lower().endswith(PIC)]
    refs = [f for f in files if f.lower().endswith(PIC) and f not in start + end]
    audio = [f for f in files if f.lower().endswith((".mp3", ".wav"))]
    video = [f for f in files if f.lower().endswith(".mp4")]   # 동작 참고 영상(11-23 AI IDOL 마네킹 프리비즈) — 지시문에서 @영상 N
    return start, end, refs, audio, video


def 판상한(b, mode=None):
    # 동작 참고 영상이 든 판은 서버 견적이 초당 값보다 크다(11-23 480p 5초 + 5초 mp4 = 140) — _순서.json 판의 "상한"이 있으면 그 값
    if b.get("상한") is not None:
        return int(b["상한"])
    base = PER_SEC * b["길이"]
    if mode == "m2v" or b.get("video") or any(f.lower().endswith(".mp4") for f in b.get("파일", ())):
        return math.ceil(base * 1.15)
    return int(base)


def mode_of(start, end, refs, audio, video=()):
    return "m2v" if (audio or refs or video or not start) else "first_last_frame"


def validate_board_for_model(model, b, start, end, refs, audio, video):
    spec = MODEL_SPECS.get(model)
    if not spec:
        return
    pid, duration = b.get("id", "판"), b.get("길이")
    if isinstance(duration, bool) or not isinstance(duration, (int, float)) or not spec.min_sec <= duration <= spec.max_sec:
        raise SystemExit(f"{pid} 길이 {duration}초는 {model}의 허용 범위({spec.min_sec}~{spec.max_sec}초)를 벗어난다.")
    if mode_of(start, end, refs, audio, video) == "m2v":
        count = sum(map(len, (start, end, refs, audio, video)))
        if count > spec.max_refs:
            raise SystemExit(f"{pid}의 m2v 레퍼런스 합계 {count}개가 {model}의 상한 {spec.max_refs}개를 넘는다.")


def upload(pack, b, name):
    made = cli("resource", "upload", "--file", os.path.join(pack, b["폴더"], name), "--project-id", PROJECT, "--name", f"{b['id']}_{os.path.splitext(name)[0]}")
    return made["data"]["resourceId"]


def build_prompt(pack, b, images, audios, videos=()):
    t = open(os.path.join(pack, b["폴더"], "지시문.txt"), encoding="utf-8").read().replace("\r\n", "\n").strip()
    def sub(m):
        kinds = {"이미지": images, "오디오": audios, "영상": videos}.get(m.group(1))
        n = int(m.group(2))
        if not kinds or n > len(kinds):
            raise RuntimeError(f"{b['id']} 지시문의 {m.group(0)}에 맞는 파일이 없다")
        return "{{res:%s}}" % kinds[n - 1]
    return re.sub(r"@\s*(이미지|오디오|영상)\s*(\d+)", sub, t)


def have(out, pan):
    return sum(1 for f in os.listdir(out) if re.fullmatch(re.escape(pan) + r"(__\d+)?\.mp4", f)) if os.path.isdir(out) else 0


def pick_name(out, pid):
    """디스크에도 없고 이번 실행에서 잡지도 않은 첫 이름 — CLI는 있는 파일에 받지 않으니 빈 파일로 자리를 잡지 않고 이름만 메모리에 잡는다.
    예전엔 판 수(파일 + 잡은 수)로 셌더니 먼저 받은 판이 두 번 세어져 __2 대신 __3이 붙었다(11-05)."""
    with lock:
        k = 1
        while True:
            name = f"{pid}.mp4" if k == 1 else f"{pid}__{k}.mp4"
            if name not in TAKEN and not os.path.exists(os.path.join(out, name)):
                TAKEN.append(name)
                return name
            k += 1


def save(out, key, row, name="_드리미나.json"):
    # 다른 세션도 같은 장부에 쓴다(11-05 — 1번 오미톡 판) — 잠금 파일로 프로세스 사이도 막고, 쓰기 직전에 다시 읽어 바꿔치기한다. 30초 넘게 남은 잠금은 주인이 죽은 것으로 본다.
    p = os.path.join(out, name)
    os.makedirs(out, exist_ok=True)
    guard = p + ".잠금"
    with lock:
        t0 = time.time()
        while True:
            try:
                os.close(os.open(guard, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
                break
            except FileExistsError:
                try:
                    if time.time() - os.path.getmtime(guard) > 30:
                        os.remove(guard)
                except OSError:
                    pass
                if time.time() - t0 > 120:
                    raise RuntimeError(f"장부 잠금을 못 잡음: {guard}")
                time.sleep(0.2)
        try:
            led = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
            led[key] = row
            tmp = f"{p}.{os.getpid()}.tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(led, f, ensure_ascii=False, indent=1)
            for k in range(10):   # 윈도우에서 다른 프로세스가 읽는 중이면 바꿔치기가 잠깐 막힌다
                try:
                    os.replace(tmp, p)
                    break
                except PermissionError:
                    if k == 9:
                        raise
                    time.sleep(0.3)
        finally:
            os.remove(guard)


MARK_SRC = os.path.join(DAY, "받음", "_드리미나비교", "hs-S07-B_dr.mp4")   # 표시가 박힌 판(11-04 기본 계정)
MARK_TPL = os.environ.get("SYNK_DREAMINA_WATERMARK_TEMPLATE") or os.path.join(DAY, "받음", "_표시견본.npy")
MARK_AT = 0.5


def corner_hp(path, n=16):
    """왼쪽 위 200×140의 장 평균 높은 결 — 겹쳐 박힌 표시는 같은 자리에 쌓이고 움직이는 화면은 흐려진다."""
    import numpy as np, cv2
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path], capture_output=True, text=True, encoding="utf-8")
    dur = float(json.loads(r.stdout)["format"]["duration"])
    acc = []
    for k in range(n):
        rr = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{dur * (k + 0.5) / n:.3f}", "-i", path, "-frames:v", "1", "-vf", "crop=200:140:0:0",
                             "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True)
        a = np.frombuffer(rr.stdout, np.uint8)
        if a.size >= 200 * 140:
            f = a[:200 * 140].reshape(140, 200).astype(np.float32)
            acc.append(f - cv2.GaussianBlur(f, (0, 0), 6))
    return np.mean(acc, axis=0)


def mark_score(path):
    import numpy as np, cv2
    with lock:
        if not os.path.exists(MARK_TPL):
            np.save(MARK_TPL, corner_hp(MARK_SRC, 24)[6:48, 6:58].copy())
        tpl = np.load(MARK_TPL)
    r = cv2.matchTemplate(corner_hp(path).astype(np.float32), tpl.astype(np.float32), cv2.TM_CCOEFF_NORMED)
    return round(float(r[:40, :40].max()), 3)   # 표시는 6~58px 자리 — 조금 어긋나도 잡게 40px 안을 찾는다


def result_of(data):   # 정상 답은 data.node · data.submission, 끊긴 답은 partialData.items[0]
    it = (data.get("items") or [data])[0]
    sub = it.get("submission") or it
    res = sub.get("resources") or []
    rid = next((r.get("resourceId") for r in res if r.get("state") == "succeeded"), None)
    return (it.get("node") or {}).get("nodeId") or it.get("nodeId"), sub.get("submitId"), rid, sub.get("state"), it


def run_one(pack, out, b):
    t0 = time.time()
    with 굳힌사본(pack, b) as (사본, 소스):   # 앞 판을 기다리는 동안 바뀐 그림 · 지시문은 내지 않고, 올리는 것은 검사한 바이트 그대로다(12-19). 소스는 첫 컷 검사가 받은 영상을 판정할 지문이다(11-18)
        return 낸다(pack, out, b, 사본, 소스, t0)


def 낸다(pack, out, b, 사본, 소스, t0):
    start, end, refs, audio, video = split_media(pack, b)
    mode = mode_of(start, end, refs, audio, video)
    ceiling = 판상한(b, mode)
    with lock:
        print(f"냄 {b['id']:<14} {mode} {b['길이']}초 상한 {ceiling}", flush=True)
    for k_try in range(3):   # 올린 그림의 크기를 서버가 아직 못 읽으면 견적 단계에서 끝난다(11-05 p7-1-32-새로 VIDEO_FIRST_FRAME_UNAVAILABLE, 12-06 PATH 면접관 E는 끝 그림의 VIDEO_LAST_FRAME_UNAVAILABLE, 차감 없음) — 잠시 뒤 다시 올려 다시 낸다
        손님확인(pack)   # 올리는 것도 손님 자료가 나가는 일이라 올리기 전에, 올리는 사이 바뀔 수 있어 내기 직전에 한 번 더 묻는다
        if 캔버스쓸주문 is not None:   # 사본과 승인을 다 본 뒤에만 적는다 — 한 판도 올리지 못한 캔버스를 차지해 두지 않게
            with lock:
                캔버스주인(캔버스쓸주문, 적기=True)
        image_ids = [upload(사본, b, f) for f in start + end + refs]
        audio_ids = [upload(사본, b, f) for f in audio]
        video_ids = [upload(사본, b, f) for f in video]
        prompt = build_prompt(사본, b, image_ids, audio_ids, video_ids)
        손님확인(pack)
        ref_args = [x for i in image_ids + video_ids + audio_ids for x in ("--ref", f"res:{i}")]
        made = cli("node", "create", "video", "--model", MODEL, "--mode", mode, *ref_args, "--prompt", prompt, "--ratio", b["비율"],
                   "--resolution", RES, "--duration", str(b["길이"]), "--title", b["id"], "--project-id", PROJECT,
                   "--run", "--credit-ceiling", str(ceiling), "--wait", "--timeout", "45m", check=False)
        data = made.get("data") or made.get("partialData") or {}
        node, submit, rid, state, raw = result_of(data)
        if not ((raw.get("validation") or {}).get("reasonCode") in ("VIDEO_FIRST_FRAME_UNAVAILABLE", "VIDEO_LAST_FRAME_UNAVAILABLE") and k_try < 2):
            break
        time.sleep(60)
    row = {"판": b["id"], "길": "드리미나 CLI", "모드": mode, "길이": b["길이"], "비율": b["비율"], "nodeId": node, "submitId": submit, "resourceId": rid,
           "모델": MODEL, "해상도": RES,
           "상태": state, "상한": ceiling, "걸린초": round(time.time() - t0), "지시문": prompt, "오류": made.get("error"), "답": raw if not rid else None}
    if b["id"] in IGNORED:   # 지시문 걸림을 --걸림무시로 넘겨 낸 판 — 까닭을 그 판 줄에 남긴다(11-10)
        row["걸림무시"] = IGNORED[b["id"]]
    if SKIP_FIRST:
        row["첫컷건너뜀"] = SKIP_FIRST
    key = submit or f"{b['id']}-{int(t0)}"
    if state == "failed" and submit:   # 실패 코드(11-05 20114 등)를 기록에 남긴다
        try:
            st = cli("operation", "wait", submit, "--project-id", PROJECT, "--timeout", "20s", check=False, timeout=60)
            row["실패코드"] = [r.get("serviceCode") for r in ((st.get("data") or {}).get("resources") or [])]
        except Exception:
            pass
    if not made.get("ok") or not rid:
        save(out, key, row)
        with lock:
            print(f"  ⚠ {b['id']} 안 끝남: {json.dumps(made.get('error') or state, ensure_ascii=False)[:300]} — 다시 내지 않음(기록의 submitId로 확인)", flush=True)
        return b["id"]
    save(out, key, row)   # 받기가 막혀도 구운 판의 id는 남긴다
    name = pick_name(out, b["id"])
    os.makedirs(out, exist_ok=True)
    dst = os.path.join(out, name)
    for mark_try in range(3):   # 표시가 있으면 같은 resourceId로 다시 받는다(크레딧 0)
        if os.path.exists(dst):
            os.remove(dst)
        for n_try in range(3):   # 11-04 일곱 판 동시 받기에서 한 번이 30분 넘게 멈췄다 — 끊고 다시 받는다(다시 받기는 크레딧이 나가지 않는다)
            try:
                cli("resource", "download", rid, "--project-id", PROJECT, "-o", dst, timeout=180)
                break
            except subprocess.TimeoutExpired:
                if n_try == 2:
                    raise
        try:
            row["표시"] = mark_score(dst)
        except Exception as e:   # 재기가 막혀도 받은 파일은 남기고 알린다
            row["표시"] = f"못 잼: {e}"[:200]
            break
        if row["표시"] < MARK_AT:
            break
        time.sleep(20)
    row["파일"], row["걸린초"] = name, round(time.time() - t0)
    save(out, key, row)
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    save(out, key, {"판": b["id"], "순서": b.get("순서", 0), "파일": name, "만든때": now, "받은때": now, "길이": b["길이"], "비율": b["비율"], "화질": RES,
                    "소리": True, "모델": f"dreamina {MODEL}", "길": f"드리미나 CLI({PROFILE or '기본'})", "지시문": prompt, "소스": 소스}, "_받음.json")
    mark = row["표시"]
    warn = f"  ⚠ 표시가 남음({mark}) — 계정 설정 「워터마크 삭제」를 보고 같은 resourceId로 다시 받는다" if not isinstance(mark, float) or mark >= MARK_AT else ""
    with lock:
        print(f"받음 {b['id']:<14} → {name} · {row['걸린초']}초 걸림 · 표시 {mark}{warn}", flush=True)


def safe(*a):
    try:
        return run_one(*a)
    except Exception as e:
        print(f"  ⚠ {a[2]['id']} 못 냄: {e}", flush=True)
        return a[2]["id"]


def main():
    with ExitStack() as 정리:
        return 실행(정리)


def 실행(정리):
    a = sys.argv[1:]
    opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    global PROFILE, PROJECT, PER_SEC, RES, MODEL, SKIP_FIRST, 캔버스쓸주문
    cap, conc, go, out = opt("--상한", None), int(opt("--동시", "3")), "--실행" in a, opt("--받을곳", None)
    PROFILE = opt("--계정", None)
    PROJECT = 인자값(a, "--캔버스")
    if PROJECT is not None:
        PROJECT = PROJECT.strip()
        if not PROJECT:
            raise SystemExit("--캔버스에는 편 전용 캔버스 ID가 필요합니다.")
    model, res = 인자값(a, "--모델"), 인자값(a, "--해상도")
    if model is not None and not model.strip():
        raise SystemExit("--모델 뒤에 모델 이름을 적는다.")
    if res is not None and not res.strip():
        raise SystemExit("--해상도 뒤에 해상도를 적는다.")
    MODEL = normalize_model(model or "seedance_2.5")
    RES = normalize_resolution(MODEL, res or "720p")
    PER_SEC = credit_rate(PROFILE, RES, MODEL)
    ignore, table = 인자값(a, "--걸림무시"), 인자값(a, "--컷표")
    if ignore is not None and not ignore.strip():
        raise SystemExit(f"--걸림무시에는 까닭을 적는다: {무시쓰는법}")
    if table is not None and not (table and os.path.exists(table)):
        raise SystemExit(f"--컷표 파일이 없다: {table or '(경로 없음)'}")
    skip = 인자값(a, "--첫컷건너뜀")
    if skip is not None and not skip.strip():
        raise SystemExit('--첫컷건너뜀에는 유호님 말씀과 날짜를 까닭으로 적는다: --첫컷건너뜀 "11-24 유호님 「…」"')
    SKIP_FIRST = skip.strip() if skip else None
    vals = {a.index(k) + 1 for k in ("--상한", "--동시", "--받을곳", "--계정", "--캔버스", "--걸림무시", "--컷표", "--해상도", "--모델", "--첫컷건너뜀") if k in a}
    pos = [x for i, x in enumerate(a) if not x.startswith("--") and i not in vals]
    if not pos:
        raise SystemExit('쓰는 법: python -X utf8 드리미나내기.py <꾸러미> [<꾸러미>…] [<판>…] [--받을곳 폴더] [--상한 크레딧] [--동시 3] [--계정 ultra] [--컷표 컷순서.json] [--걸림무시 "판 id,…: 까닭"] [--첫컷건너뜀 "날짜 · 유호님 말씀"] [--실행]')
    # 꾸러미를 여럿 줄 수 있다(11-05) — 폴더인 인자는 꾸러미, 나머지는 판 id. 한 프로세스로 내야 장부(_드리미나.json · _받음.json)를 두 프로세스가 덮어쓰지 않는다
    packs = [os.path.abspath(x) for x in pos if os.path.isdir(x)]
    want = [x for x in pos if not os.path.isdir(x)]
    if not packs:
        raise SystemExit(f"꾸러미 폴더가 없다: {pos[0]}")
    pack0 = packs[0]
    out = out or (os.path.join(DAY, "받음", "_드리미나비교") if pack0.replace("\\", "/").startswith(DAY) else 기본받을곳(pack0, table))
    손님들 = 손님자리(packs, table, out)
    주문들 = {os.path.basename(os.path.dirname(os.path.dirname(os.path.realpath(표)))) for 표 in 손님들.values()}   # <번호>/편_<날짜>/컷표.json
    if 손님들 and (len(주문들) > 1 or len(손님들) != len(set(packs))):
        raise SystemExit("멈춤: 손님 편은 한 번에 한 주문의 꾸러미만 낸다 — 다른 주문이나 우리 편의 꾸러미와 같은 캔버스에 섞이지 않게")
    주문 = next(iter(주문들), "")
    if 주문 and PROJECT is None:   # 기본 캔버스에는 다른 손님이나 우리 편의 그림이 이미 있을 수 있다
        raise SystemExit("멈춤: 손님 편은 기본 캔버스에 올리지 않는다 — 이 주문만 쓰는 캔버스의 ID를 --캔버스로 준다")
    if PROJECT is None:
        이름 = f"캔버스_{PROFILE}.txt" if PROFILE else "캔버스.txt"
        with open(os.path.join(HOME, 이름), encoding="utf-8") as f:
            PROJECT = f.read().strip()
    캔버스주인(주문)   # 기본 캔버스든 적어 준 캔버스든 같은 자리에서 본다
    if go:
        정리.enter_context(첫판잠금(out))
    bs = [(p, b) for p in packs for b in boards(p)]
    if len(packs) > 1:
        주인 = {}
        for p, b in bs:
            if b["id"] in 주인 and 주인[b["id"]] != p:
                raise SystemExit(f"같은 받을곳에서 {b['id']}을 여러 꾸러미가 쓴다. 각각 다른 --받을곳으로 내야 첫 컷 파일을 구별할 수 있다.")
            주인[b["id"]] = p
    ids = {b["id"] for _, b in bs}
    miss = [w for w in want if w not in ids]
    if miss:
        raise SystemExit(f"꾸러미에 없는 판: {miss}")
    todo, held = [], []
    for p, b in (bs if not want else [next(x for x in bs if x[1]["id"] == w) for w in want]):
        lost = list(b.get("빠진 파일") or []) + [f for f in b["파일"] if not os.path.exists(os.path.join(p, b["폴더"], f))]
        if lost:
            held.append(f"{b['id']}(빠짐 {', '.join(sorted(set(lost)))})")
            continue
        count = 1 if want else max(0, b["판 수"] - have(out, b["id"]))
        if count:
            validate_board_for_model(MODEL, b, *split_media(p, b))
            todo.extend([(p, b)] * count)
    첫시험 = []
    if go and SKIP_FIRST:   # 첫 컷 판정을 건너뛴다 — 장부 판 줄마다 까닭이 남는다. 지시문 검사는 그대로 돈다
        print(f"첫 컷 판정 건너뜀 · 까닭: {SKIP_FIRST}", flush=True)
    elif go:
        낼판 = []
        for p in dict.fromkeys(p for p, _ in todo):
            판들, 첫판 = 첫판계획(p, out, [b for q, b in todo if q == p], table, bool(want))
            낼판.extend((p, b) for b in 판들)
            if 첫판:
                첫시험.append(첫판)
        todo = 낼판
    bal = balance()
    print(f"잔액 {bal} · 칸 {PROFILE or '기본'} · 모델 {MODEL} · {RES} · 받을곳 {out}")
    total = 0
    for p, b in todo:
        s, e, r, au, vd = split_media(p, b)
        mode = mode_of(s, e, r, au, vd)
        ceiling = 판상한(b, mode)
        total += ceiling
        print(f"  {b['id']:<18} {b['길이']}초 {b['비율']} · {ceiling}크레딧 · {mode} · 시작 {len(s)} 끝 {len(e)} 참고 {len(r)} 영상 {len(vd)} 소리 {len(au)} · {os.path.basename(p)}")
        if (vd or b.get("video")) and b.get("상한") is None:
            print(f'  ! {b["id"]}: 동작 참고 영상이 들어 있어 15% 여유만으로 서버 견적에 모자랄 수 있다 — _순서.json에 "상한"을 명시한다')
    print(f"낼 것 {len(todo)}판 · {sum(b['길이'] for _, b in todo)}초 · {total}크레딧" + (f" · 건너뜀 {len(held)}: {' · '.join(held)}" if held else ""))
    if todo:   # 지시문 검사 — 미리 보기에서도 찍고, 걸림이면 --실행이어도 여기서 멈춘다(--걸림무시 "<판 id>,…: <까닭>"이면 그 판만 지나가고 장부에 남는다)
        IGNORED.update(굽기전(todo, ignore, table))
    limit = min(float(cap) if cap else bal, bal)
    if total > limit:
        raise SystemExit(f"멈춤: 견적 {total}크레딧이 상한 {cap or '-'} · 잔액 {bal}을 넘는다.")
    if not go or not todo:
        print("미리 보기만 했다 — 내려면 --실행" if todo else "낼 판이 없다")
        return
    캔버스쓸주문 = 주문
    with ThreadPoolExecutor(conc) as ex:
        bad = [x for x in ex.map(lambda pb: safe(pb[0], out, pb[1]), todo) if x]
    print(f"\n끝 · 잔액 {bal} → {balance()} (견적 {total})" + (f" · 못 낸 판 {bad}" if bad else ""))
    for p in dict.fromkeys(p for p, _ in todo):   # 받은 판을 바로 잰다(크레딧내기.받은뒤 — 컷표 틀 2가 있는 꾸러미만)
        받은뒤(p, out, table, 잰판들([b for q, b in todo if q == p], bad))
    for 첫판 in 첫시험:
        첫판확인(첫판)
    멈춤끝()


if __name__ == "__main__":
    main()
