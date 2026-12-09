"""목소리 엉킴 재기 — TTS 원본의 모음에서 배음이 엇갈려 흩뿌려진(지지직 깨지는) 프레임 비율을 잰다(2026-10-28).

    python -X utf8 tools/목소리엉킴.py [--python] [--no-pitch] [--json] [--문턱 0.35] [--] <wav…>

--json은 synk-media-gate voice-check와 같은 JSON 배열을, --no-pitch는 48kHz 최고 음높이를 건너뛴다(null · 「-」).

모음(유성) 프레임마다 기본 주파수를 자기상관으로 잡고, 0.08~5kHz 에너지 가운데 배음(기본 주파수의 정수배 ±12%) 밖에 있는
비율을 센다. 깨끗한 모음은 배음 줄에 모여 0.0x, Typecast 「하나」의 감탄사 결함(「Nope!」 첫머리)은 0.35~0.5까지 오른다.
파일마다 「엉킨 프레임」(문턱 넘은 비율) · 최악 세 프레임 평균 · 중앙값을 낸다.
최고 음높이(YIN, 48kHz)도 낸다 — 감정 세기 1.3 · toneup 1.2는 여자 목소리를 600Hz 넘게 끌어올려 목소리가 뒤집혀 깨진다
(10-28 소진 「Three!」 세기 1.3 · 1.2 638Hz 깨짐 ↔ 세기 1.0 498Hz 괜찮음, 하나 「Nope!」 650Hz 안팎 깨짐 — 유호님 귀). 560Hz를 넘으면 ⚠.
같은 글을 목소리 · 설정끼리 견줄 때만 쓴다 — 자음이 많은 줄이나 낮은 남자 목소리는 결함 없이도 높게 나올 수 있고, 귀로 듣기를 대신하지 않는다.

12-10 Wave 5: 같은 셈의 synk-media-gate voice-check(Rust + SIMD, 파일 넷까지 동시에)를 먼저 쓰고,
--python · SYNK_VOICE_ENGINE=python · 미설치 · 실패 · 형식 오류면 아래 analyse() · top_pitch()로 잰다(출력 글자는 같다).
"""
import json
import math
import os
import stat
import subprocess
import sys

SR = 16000
_np = None


def _numpy():
    """numpy는 파이썬으로 잴 때만 들인다 — Rust 실행기가 있으면 numpy 없는 파이썬에서도 돈다."""
    global _np
    if _np is None:
        import numpy
        _np = numpy
    return _np

DECODE_TIMEOUT = 120


def _decode_timeout():
    """SYNK_MEDIA_GATE_TIMEOUT_SEC(Rust common::timeout과 같은 이름)가 양수 유한 수면 그 값, 아니면 120초."""
    try:
        v = float(os.environ.get('SYNK_MEDIA_GATE_TIMEOUT_SEC', ''))
    except ValueError:
        return DECODE_TIMEOUT
    return v if math.isfinite(v) and v > 0 else DECODE_TIMEOUT


def _실제경로(path):
    """심볼릭 링크를 엄격하게(strict=True) 풀어 커널이 실제로 여는 절대 경로만 돌려준다.
    링크 대상 디렉터리가 사라진 「link/../take.wav」 · 끊긴 링크 · 순환 링크 · 없는 파일은 다른 경로로 접지 않고 RuntimeError."""
    try:
        return os.path.realpath(path, strict=True)
    except OSError as e:
        raise RuntimeError(f'ffmpeg 실패(경로 확인 불가) — {e}') from None


def check_wav_header(path):
    """RIFF/WAVE면 data 청크 길이를 파일 길이와 맞춰 본다(빈 data · 잘린 파일 · data 청크 없음은 RuntimeError).
    RIFF/WAVE가 아니면(RF64 · MP3 등) 그냥 넘긴다 — Rust voice_check.rs check_wav_header()와 같은 셈.
    일반 파일이 아니면(FIFO · 디렉터리 · 장치) open() 전에 RuntimeError — POSIX FIFO는 열면 끝없이 기다린다."""
    # realpath(strict=True) — 심볼릭 링크를 먼저 풀어 「link/../take.wav」를 커널이 실제로 여는 파일과 같은 경로로 본다(abspath는 ..를 먼저 접는다)
    abs_path = _실제경로(path)
    try:
        st = os.stat(abs_path)
    except OSError as e:
        raise RuntimeError(f'ffmpeg 실패(경로 확인 불가) — {e}') from None
    if not stat.S_ISREG(st.st_mode):
        raise RuntimeError('일반 파일이 아니다')
    try:
        f = open(abs_path, 'rb')
    except OSError as e:
        raise RuntimeError(f'ffmpeg 실패(열기 실패) — {e}') from None
    with f:
        file_len = os.fstat(f.fileno()).st_size
        if file_len < 12:
            return
        head = f.read(12)
        if head[0:4] != b'RIFF' or head[8:12] != b'WAVE':
            return
        pos = 12
        while True:
            if pos + 8 > file_len:
                raise RuntimeError('WAV 헤더가 잘렸거나 data 청크가 없다')
            f.seek(pos)
            ch = f.read(8)
            if len(ch) < 8:
                raise RuntimeError('WAV 헤더가 잘렸거나 data 청크가 없다')
            size = int.from_bytes(ch[4:8], 'little')
            if ch[0:4] == b'data':
                if size == 0:
                    raise RuntimeError('WAV 오디오 표본이 없다(빈 오디오)')
                if size != 0xFFFF_FFFF and pos + 8 + size > file_len:
                    raise RuntimeError('WAV 헤더 길이보다 파일이 짧다(잘린 오디오)')
                return
            pos += 8 + size + (size & 1)
            if pos > file_len:
                raise RuntimeError('WAV 헤더가 잘렸거나 data 청크가 없다')


def _decode(path, sr):
    """ffmpeg로 mono f32le을 풀어 float64로. 비정상 종료(부분 PCM 포함) · 표본 경계 어긋남 · NaN/Inf · 빈 오디오 ·
    잘린 WAV · 시간 초과는 RuntimeError."""
    # 절대 경로로 넘긴다 — POSIX 상대 경로 「file:take.wav」를 ffmpeg가 프로토콜로 읽지 않게.
    # realpath(strict=True)는 심볼릭 링크를 먼저 풀어 「link/../take.wav」에서도 헤더 검사와 ffmpeg가 커널이 여는 같은 파일을 본다.
    abs_path = _실제경로(path)
    check_wav_header(abs_path)
    timeout = _decode_timeout()
    try:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-err_detect', 'explode', '-xerror', '-i', abs_path,
                            '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'],
                           capture_output=True, stdin=subprocess.DEVNULL, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f'ffmpeg 시간 초과({timeout:g}초)') from None
    if r.returncode != 0:
        tail = r.stderr.decode('utf-8', 'replace').strip().splitlines()[-1:] or ['']
        raise RuntimeError(f'ffmpeg 실패(종료 {r.returncode}, 표본 {len(r.stdout) // 4}개 받음) — {tail[0][:200]}')
    if len(r.stdout) % 4:
        raise RuntimeError('f32 표본 경계가 맞지 않는다(부분 PCM)')
    np = _numpy()
    x = np.frombuffer(r.stdout, dtype=np.float32).astype(np.float64)
    if len(x) == 0:
        raise RuntimeError('오디오 표본이 없다(빈 오디오)')
    if not np.isfinite(x).all():
        raise RuntimeError('비유한 오디오 표본(NaN/Inf)')
    return x


def load(path):
    return _decode(path, SR)


def frames(x, n=640, hop=160):
    np = _numpy()
    w = np.hanning(n)
    for i in range(0, len(x) - n, hop):
        yield i, x[i:i + n] * w


def f0_of(seg, fmin=90, fmax=600):
    np = _numpy()
    ac = np.correlate(seg, seg, 'full')[len(seg) - 1:]
    ac = ac / (ac[0] + 1e-12)
    lo, hi = int(SR / fmax), int(SR / fmin)
    k = lo + int(np.argmax(ac[lo:hi]))
    return SR / k, ac[k]


def analyse(x):
    """[(초, 배음 밖 비율, 기본 주파수)] — 큰 소리의 모음 프레임만."""
    np = _numpy()
    if not len(x):
        return []
    pk = np.abs(x).max() + 1e-9
    nfft = 4096
    fq = np.fft.rfftfreq(nfft, 1 / SR)
    band = (fq > 80) & (fq < 5000)
    out = []
    for i, seg in frames(x):
        if np.sqrt((seg ** 2).mean()) < pk * 0.12:
            continue
        f0, r = f0_of(seg)
        if r < 0.3:
            continue
        P = np.abs(np.fft.rfft(seg, nfft)) ** 2
        k = fq / f0
        near = (np.abs(k - np.round(k)) < 0.12) & (np.round(k) >= 1)
        out.append((i / SR, 1 - P[band & near].sum() / P[band].sum(), f0))
    return out


PITCH_WARN = 560


def top_pitch(path, sr=48000, fmin=120, fmax=850, w=1920, hop=480, th=0.1):
    """YIN 음높이(포물선 보간)로 이어진 세 프레임(30ms)이 2반음 안에서 고른 자리의 가장 높은 값(Hz). 없으면 None.
    프레임 하나만 튄 값과 850Hz 위(실제 음의 두 배로 잘못 읽은 것)는 세지 않는다 — tools/나레이션굽기.mjs topPitch와 같은 셈."""
    np = _numpy()
    x = _decode(path, sr)
    tmin, tmax = sr // fmax, sr // fmin
    if not len(x):
        return None
    pk = np.abs(x).max() + 1e-9
    if pk < 1e-4:
        return None
    track = []
    for i in range(0, len(x) - w - tmax - 2, hop):
        track.append(None)
        f = x[i:i + w]
        if np.sqrt((f ** 2).mean()) < pk * 0.12:
            continue
        d = np.array([np.sum((f - x[i + t:i + t + w]) ** 2) for t in range(tmax + 2)])
        dn = np.r_[1, d[1:] * np.arange(1, len(d)) / (np.cumsum(d[1:]) + 1e-12)]
        cand = np.where(dn[tmin:tmax] < th)[0]
        if len(cand) == 0:
            continue
        t = tmin + cand[0]
        while t + 1 < tmax and dn[t + 1] < dn[t]:
            t += 1
        a, b, c = dn[t - 1], dn[t], dn[t + 1]
        track[-1] = sr / (t + 0.5 * (a - c) / (a - 2 * b + c + 1e-12))
    best = None
    for k in range(1, len(track) - 1):
        trio = track[k - 1:k + 2]
        if None in trio or max(trio) / min(trio) > 2 ** (2 / 12):
            continue
        mid = sorted(trio)[1]
        best = mid if best is None else max(best, mid)
    return best


def media_gate_bin():
    env = os.environ
    if env.get('SYNK_MEDIA_GATE_BIN'):
        return os.path.abspath(env['SYNK_MEDIA_GATE_BIN'])
    if os.name == 'nt':
        base = env.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')
        return os.path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe')
    xdg_raw = env.get('XDG_DATA_HOME') or ''
    # XDG 명세: 상대 경로는 무시한다
    xdg = xdg_raw if os.path.isabs(xdg_raw) else os.path.join(os.path.expanduser('~'), '.local', 'share')
    return os.path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate')


def _no_dup_pairs(pairs):
    d = {}
    for k, v in pairs:
        if k in d:
            raise ValueError(f'중복 키 {k}')
        d[k] = v
    return d


def _수(v):
    if not isinstance(v, (int, float)) or isinstance(v, bool):
        return False
    try:
        return math.isfinite(v)
    except OverflowError:  # float으로 못 바꾸는 거대 정수
        return False


_수치키 = ('프레임', '엉킨비율', '최악3', '중앙', '중앙기본음', '최고음높이')


# f64 반올림 허용 오차 — 0~1 범위 필드(중앙 · 최악3) 전용. 「3*fl((fl(v1+v2)+v3)/3) - 2*fl((v1+v2)/2)」의 해석적 최악 오차는
# 6*u(u = 2^-53) ≈ 1.33e-15 이하라 2e-15 안에 든다(실측 최대 4.44e-16). 1e-9처럼 크면 계산된 최댓값이 문턱을 넘는 모순 행(최악3=0.1500000001 등)이 통과한다. tools/올리기전검사.js EPS와 같은 값.
_EPS = 2e-15
# 엉킨비율 허용 오차 — summarise()와 Rust(100.0 * (over as f64 / n as f64))와 같은 연산 순서 100 * (over / n)으로 다시 계산하면
# 100 근처 1 ULP = 1.42e-14이니 2 ULP 여유인 3e-14로 둔다. 1e-11이면 12.50000000001(프레임 8) 같은 값이 통과한다.
_PCT_EPS = 3e-14
# 프레임 수 상한 — Rust MAX_HOURS = 4는 최대 약 144만 프레임이라 10^12면 300년 넘는 여유이고,
# float 변환과 곱셈이 넘치지 않으며 f64가 정확히 담는다(JS Number.isSafeInteger 범위 안). tools/올리기전검사.js와 같은 값.
_최대프레임 = 10**12
# f0_of()는 SR 16000에서 지연 k ∈ [26, 176]만 고르니 중앙 기본음은 이 범위 안에만 나온다.
_F0_MIN = SR / 176 - 1e-6
_F0_MAX = SR / 26 + 1e-6
# 중앙기본음 이산 격자 — f0_of()는 SR / k(정수 k ∈ [26, 176])만 내니 중앙값은 홀수 프레임이면 SR / k 하나,
# 짝수 프레임이면 두 격자값의 평균이다. tools/올리기전검사.js 기본음맞음()과 같은 조건.
# _F0_EPS는 615Hz 근처 1 ULP(1.14e-13)의 약 90배 여유다.
_F0_SR, _F0_LO, _F0_HI, _F0_EPS = 16000, 26, 176, 1e-11
# top_pitch()는 sr 48000에서 지연 t ∈ [56, 400]에 포물선 보간(±0.5)을 더하니 최고음높이는 이 범위 안에만 나온다.
_P_SR, _P_TMIN, _P_TMAX = 48000, 56, 400
_PITCH_MIN = _P_SR / (_P_TMAX + 0.5)
_PITCH_MAX = _P_SR / (_P_TMIN - 0.5)


def _기본음맞음(f0, n):
    """중앙기본음이 n개 프레임의 f0_of() 격자값 중앙값으로 나올 수 있는지."""
    S, E = _F0_SR, _F0_EPS
    if not (S / _F0_HI - E <= f0 <= S / _F0_LO + E):
        return False
    if n % 2 == 1:
        k = round(S / f0)
        return _F0_LO <= k <= _F0_HI and abs(S / k - f0) <= E
    for k1 in range(_F0_LO, _F0_HI + 1):
        rem = 2 * f0 - S / k1
        if rem <= 0:
            continue
        k2 = round(S / rem)
        if k1 <= k2 <= _F0_HI and abs(0.5 * (S / k1 + S / k2) - f0) <= E:
            return True
    return False


def _수치맞물림(m, limit):
    """엉킨비율 · 중앙 · 최악3이 summarise() 산식(100·over/n, 중앙값, 큰 셋 평균)으로 함께 나올 수 있는 값인지.
    정렬한 비율 v[0..n-1]이 [lo(i), hi(i)] 안(문턱 넘은 over개는 맨 위)에 있을 때를 n마다 정확히 본다.
    tools/올리기전검사.js 엉킴수치맞물림()과 같은 조건."""
    n = m['프레임']
    # 거대 정수는 pct * n · 100 * over / n에서 OverflowError가 나니 산식에 넣기 전에 거른다.
    if not isinstance(n, int) or isinstance(n, bool) or not (1 <= n <= _최대프레임):
        return False
    pct, med, w3 = m['엉킨비율'], m['중앙'], m['최악3']
    over = round(pct * n / 100)
    if not (0 <= over <= n) or abs(pct - 100 * (over / n)) > _PCT_EPS:
        return False
    if not _수(limit):
        # 문턱을 모르면 over 구간 없이 [0, 1]만 본다
        return _구간맞음(n, med, w3, lambda i: 0, lambda i: 1)
    if limit < 0 and over != n:
        return False
    if limit >= 1 and over != 0:
        return False
    lim = min(1, max(0, limit))

    def lo(i):
        return lim if i >= n - over else 0

    def hi(i):
        return lim if i < n - over else 1

    return _구간맞음(n, med, w3, lo, hi)


def _구간맞음(n, med, w3, lo, hi):
    E = _EPS
    if n == 1:
        return abs(med - w3) <= E and lo(0) - E <= med <= hi(0) + E
    if n == 2:
        return abs(med - w3) <= E and lo(0) + lo(1) - E <= 2 * med <= hi(0) + hi(1) + E
    if n == 3:
        s = 3 * w3 - med
        return (lo(1) - E <= med <= hi(1) + E
                and lo(0) + max(med, lo(2)) - E <= s <= min(med, hi(0)) + hi(2) + E)
    if n == 4:
        v3 = 3 * w3 - 2 * med
        return (max(med, lo(3)) - E <= v3 <= hi(3) + E
                and lo(1) <= min(med, hi(1)) + E
                and max(med, lo(2)) <= min(v3, hi(2)) + E
                and lo(1) + max(med, lo(2)) - E <= 2 * med <= min(med, hi(1)) + min(v3, hi(2)) + E)
    if n == 5:
        s = 3 * w3 - med
        return (lo(2) - E <= med <= hi(2) + E
                and max(med, lo(3)) + max(med, lo(4)) - E <= s <= hi(3) + hi(4) + E)
    if n == 6:
        a = max(med, lo(3), 2 * med - hi(2))
        b = min(hi(3), 2 * med - lo(2))
        return a <= b + E and a + max(a, lo(4)) + max(a, lo(5)) - E <= 3 * w3 <= b + hi(4) + hi(5) + E
    if n % 2 == 1:
        mid = (n - 1) // 2
        if not (lo(mid) - E <= med <= hi(mid) + E):
            return False
        a = med
    else:
        m1, m2 = n // 2 - 1, n // 2
        a = max(med, lo(m2), 2 * med - hi(m1))
        b = min(hi(m2), 2 * med - lo(m1))
        if not a <= b + E:
            return False
    return (max(a, lo(n - 3)) + max(a, lo(n - 2)) + max(a, lo(n - 1)) - E
            <= 3 * w3 <= hi(n - 3) + hi(n - 2) + hi(n - 1) + E)


def 형식맞음(m, file, limit=0.35, pitch=True):
    """voice-check 한 행 — tools/올리기전검사.js 엉킴행맞음()과 같은 조건. pitch가 거짓(--no-pitch)이면 최고음높이는 null만 받는다."""
    if not isinstance(m, dict) or m.get('파일') != file:
        return False
    if '모음없음' in m:
        return m['모음없음'] is True and set(m) == {'파일', '모음없음'}
    if set(m) != {'파일', *_수치키}:
        return False
    프레임 = m['프레임']
    hz = m['최고음높이']
    return (isinstance(프레임, int) and not isinstance(프레임, bool) and 1 <= 프레임 <= _최대프레임
            and all(_수(m[k]) for k in ('엉킨비율', '최악3', '중앙', '중앙기본음'))
            and 0 <= m['엉킨비율'] <= 100 and 0 <= m['최악3'] <= 1 and 0 <= m['중앙'] <= 1 and _F0_MIN <= m['중앙기본음'] <= _F0_MAX
            and _기본음맞음(m['중앙기본음'], 프레임)
            and (hz is None or (pitch and _수(hz) and _PITCH_MIN <= hz <= _PITCH_MAX))
            and _수치맞물림(m, limit))


def _폴백(사유):
    """실행기가 있는데 못 써서 파이썬으로 넘어갈 때만 stderr에 한 줄 남긴다."""
    print(f'[media-gate] 목소리엉킴 폴백: {사유}', file=sys.stderr)


def measure_rust(files, limit, pitch=True):
    """synk-media-gate voice-check — 못 쓰면 None(analyse() · top_pitch()로)."""
    exe = media_gate_bin()
    if not os.path.isfile(exe):
        return None
    try:
        r = subprocess.run([exe, 'voice-check', '--문턱', repr(float(limit)), *([] if pitch else ['--no-pitch']), '--', *files],
                           capture_output=True, timeout=600, stdin=subprocess.DEVNULL)
        if r.returncode != 0:
            tail = r.stderr.decode('utf-8', 'replace').strip().splitlines()[-1:] or ['']
            _폴백(f'종료 {r.returncode} {tail[0][:160]}'.rstrip())
            return None
        out = json.loads(r.stdout.decode('utf-8'), object_pairs_hook=_no_dup_pairs)
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 파이썬으로 잰다
        _폴백(f'{type(e).__name__} {e}'[:200])
        return None
    if not isinstance(out, list) or len(out) != len(files):
        _폴백('파일 수 다름')
        return None
    for m, f in zip(out, files):
        if not 형식맞음(m, f, limit, pitch):
            _폴백('행 형식 오류')
            return None
    return out


def 줄(path, pct, worst3, median, frames, hz, f0):
    high = f'{hz:.0f}Hz' + (' ⚠ 높아 뒤집힐 수 있음' if hz and hz > PITCH_WARN else '') if hz else '-'
    return f'{path}\t엉킨 프레임 {pct:5.1f}% · 최악 3프레임 {worst3:.2f} · 중앙 {median:.2f} · 프레임 {frames} · 최고 음높이 {high} · 중앙 기본음 {f0:.0f}Hz'


def measure_python(path, limit, pitch=True):
    """analyse() · top_pitch()로 voice-check와 같은 꼴의 한 행."""
    np = _numpy()
    a = analyse(load(path))
    if not a:
        return {'파일': path, '모음없음': True}
    v = np.array([x[1] for x in a])
    hz = top_pitch(path) if pitch else None
    # 중앙 기본음 — 엉킴 비율은 기본음이 낮은 남자 목소리에서 결함 없이도 높게 나온다(범수 45~65%). tools/올리기전검사.js는 이 값이
    # 165Hz 이상인 목소리만 엉킴으로 가른다(10-28)
    f0 = np.median([x[2] for x in a])
    return {'파일': path, '프레임': int(len(v)), '엉킨비율': float(100 * (v > limit).mean()), '최악3': float(np.sort(v)[-3:].mean()),
            '중앙': float(np.median(v)), '중앙기본음': float(f0), '최고음높이': None if hz is None else float(hz)}


def parse_args(argv):
    """--python · --no-pitch · --json은 스위치, --문턱은 값 하나, -- 뒤는 모두 파일. 그 밖의 인자는 파일."""
    o = {'python': False, 'pitch': True, 'json': False, 'limit': 0.35, 'files': []}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--':
            o['files'].extend(argv[i + 1:])
            break
        if a == '--python':
            o['python'] = True
        elif a == '--no-pitch':
            o['pitch'] = False
        elif a == '--json':
            o['json'] = True
        elif a == '--문턱':
            if i + 1 >= len(argv):
                raise SystemExit('--문턱 값이 없다')
            o['limit'] = float(argv[i + 1])
            i += 1
        else:
            o['files'].append(a)
        i += 1
    return o


def main(argv):
    o = parse_args(argv)
    limit, files = o['limit'], o['files']
    if not files:
        if o['json']:
            print('오류: 검사할 파일이 없다', file=sys.stderr)
            return 2
        print(__doc__)
        return 0
    python_only = o['python'] or os.environ.get('SYNK_VOICE_ENGINE', '').lower() == 'python'
    out = None if python_only else measure_rust(files, limit, o['pitch'])
    if out is None:
        if o['json']:
            out = [measure_python(path, limit, o['pitch']) for path in files]
        else:
            # 글자 출력은 한 줄씩 바로 내어, 뒤 파일이 실패해도 앞 파일 값이 남게 한다
            for path in files:
                _줄찍기(measure_python(path, limit, o['pitch']))
            return 0
    if o['json']:
        print(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
        return 0
    for m in out:
        _줄찍기(m)
    return 0


def _줄찍기(m):
    if m.get('모음없음'):
        print(f'{m["파일"]}\t모음 없음', flush=True)
    else:
        print(줄(m['파일'], m['엉킨비율'], m['최악3'], m['중앙'], m['프레임'], m['최고음높이'], m['중앙기본음']), flush=True)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
