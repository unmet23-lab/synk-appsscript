"""바탕 잡음 재기 — 편에 까는 긴 소리 파일이 고르게 쉬익거리는 잡음(화이트 · 핑크 노이즈 꼴)인지 잰다(2026-11-27).

    python -X utf8 tools/바탕잡음.py <소리 파일…>

11-27 유호님 「화이트노이즈 소리랑 … 마지막에 이해가 잘 안가」 — LAB E64 「서비스」에 분식집 바탕으로 깐 sfx/bunsik.wav가
실제 식당 녹음이 아니라 고른 잡음이었다(1~12kHz 평탄도 0.36, 1초 음량 흔들림 0.5dB). 섞은 소리의 6kHz 위가 거의 다 이 파일이라
말이 없는 끝 5초에 쉬익 소리만 남았다. 음악(bgm.wav)은 평탄도 0.08~0.18이다.

파일마다 1초 칸으로 1~12kHz 스펙트럼 평탄도(기하 평균 ÷ 산술 평균, 잡음 1에 가깝고 음악 · 말 0.1 안팎)의 가운데값,
평탄도 0.30 넘는 칸의 비율(잡음초비율), 1초 음량(dB)의 표준편차를 낸다. 영상(mp4)을 주면 섞인 소리를 잰다.
판정은 tools/lib/바탕소리관문.js(올리기 전 검사 ㉔)가 한다. 11-27 실측: 잡음 바탕을 깐 최종본은 잡음초비율 0.21~0.59 ·
가운데 0.20~0.32(E64 v6 · v7, 드세요, 아까워, 이잔주세요), 음악 · 말만 있거나 바탕이 아주 작은 LAB 최종본 18편은 0.12 이하 · 0.18 이하.

직접 실행하면(12-09 Wave 4) 같은 셈의 synk-media-gate bg-noise(Rust + SIMD, 파일 넷까지 동시에)를 먼저 쓰고,
--python · SYNK_BG_NOISE_ENGINE=python · 미설치 · 실패 · 형식 오류면 아래 measure()로 잰다.
Rust 행이 오디오 트랙 여럿이거나 트랙 길이보다 1초 넘게 짧으면 measure()로 다시 재고, measure()는 FFmpeg가 실제로 고른
트랙보다 1초 넘게 짧으면(잘린 MP4) 그 행을 못잼으로 낸다.
"""
import json
import math
import os
import re
import subprocess
import sys

import numpy as np

SR = 32000


def _decode(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                       capture_output=True)
    return np.frombuffer(r.stdout, dtype=np.float32).astype(np.float64), r.returncode, r.stderr.decode('utf-8', 'replace')


def load(path):
    return _decode(path)[0]


def _오디오트랙들(path):
    """모든 오디오 스트림 [(index, 길이 또는 None), …] — ffprobe가 실패하거나 streams가 목록이 아니면 None."""
    try:
        r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index,duration',
                            '-of', 'json', path], capture_output=True, timeout=60)
        if r.returncode != 0:
            return None
        data = json.loads(r.stdout.decode('utf-8', 'replace'))
    except Exception:  # noqa: BLE001 — 확인 못 하면 None
        return None
    streams = data.get('streams') if isinstance(data, dict) else None
    if not isinstance(streams, list):
        return None
    out = []
    for st in streams:
        if not isinstance(st, dict):
            continue
        try:
            d = float(st.get('duration'))
            d = d if math.isfinite(d) else None
        except (TypeError, ValueError):
            d = None
        try:
            out.append((int(st['index']), d or None))
        except (KeyError, TypeError, ValueError):
            continue
    return out


def _고른트랙길이(path, stderr):
    """ffmpeg가 실제로 디코딩한 오디오 스트림(Stream #0:N -> #0:0)의 길이 — 모르면 None."""
    tracks = _오디오트랙들(path)
    if not tracks:
        return None
    m = re.search(r'Stream #0:(\d+)\s*->\s*#0:0', stderr or '')
    if m:
        idx = int(m.group(1))
        return next((d for i, d in tracks if i == idx), None)
    return tracks[0][1] if len(tracks) == 1 else None


def measure(path):
    x, code, err = _decode(path)
    out = {'파일': path, '길이': round(len(x) / SR, 2)}
    if code != 0 and len(x) > 0:
        # 앞부분만 읽다 FFmpeg가 실패하면 부분 수치를 내지 않는다(Rust bg-noise와 같다).
        out['못잼'] = f'소리를 끝까지 읽지 못했다(ffmpeg 종료 {code})'
        return out
    if len(x) > 0 and os.path.isfile(path):
        # 잘린 MP4는 FFmpeg가 종료 0으로 앞부분만 낸다 — 실제로 고른 트랙 길이보다 1초 넘게 짧으면 못잼.
        adur = _고른트랙길이(path, err)
        if adur is not None and adur > 1.0 and len(x) / SR < adur - 1.0:
            out['못잼'] = '소리를 끝까지 읽지 못했다(길이 부족)'
            return out
    if not np.all(np.isfinite(x)):
        out['못잼'] = '비유한 오디오 표본(NaN/Inf)'
        return out
    if len(x) < SR:
        out['못잼'] = '1초보다 짧거나 읽지 못했다'
        return out
    n, hop = 2048, 1024
    w = np.hanning(n)
    f = np.fft.rfftfreq(n, 1 / SR)
    band = (f >= 1000) & (f <= 12000)
    flats, levels = [], []
    for s in range(0, len(x) - SR + 1, SR):
        seg = x[s:s + SR]
        rms = float(np.sqrt(np.mean(seg ** 2)))
        db = 20 * np.log10(rms + 1e-12)
        if db < -60:
            continue
        levels.append(db)
        fl = []
        for i in range(0, len(seg) - n + 1, hop):
            p = np.abs(np.fft.rfft(seg[i:i + n] * w))[band] ** 2 + 1e-18
            fl.append(np.exp(np.mean(np.log(p))) / np.mean(p))
        flats.append(float(np.mean(fl)))
    if not flats:
        out['못잼'] = '소리가 거의 없다(1초 칸이 모두 −60dB 아래)'
        return out
    out['평탄도'] = round(float(np.median(flats)), 3)
    out['잡음초비율'] = round(float(np.mean(np.array(flats) >= 0.30)), 2)
    out['초수'] = len(flats)
    out['흔들림dB'] = round(float(np.std(levels)), 2)
    out['음량dB'] = round(float(np.median(levels)), 1)
    return out


def media_gate_bin():
    env = os.environ
    if env.get('SYNK_MEDIA_GATE_BIN'):
        return os.path.abspath(env['SYNK_MEDIA_GATE_BIN'])
    if os.name == 'nt':
        base = env.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')
        return os.path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe')
    xdg = env.get('XDG_DATA_HOME') or os.path.join(os.path.expanduser('~'), '.local', 'share')
    return os.path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate')


def _수(v):
    try:
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    except OverflowError:
        return False


_성공키 = ('평탄도', '잡음초비율', '초수', '흔들림dB', '음량dB')


def 형식맞음(m):
    """bg-noise 한 행 — tools/lib/바탕소리관문.js 형식맞음()과 같은 조건."""
    if not isinstance(m, dict) or not _수(m.get('길이')):
        return False
    if '못잼' in m:
        return (isinstance(m['못잼'], str) and m['못잼'].strip() != '' and m['길이'] >= 0
                and not any(k in m for k in _성공키))
    초수 = m.get('초수')
    return (m['길이'] >= 1
            and isinstance(초수, int) and not isinstance(초수, bool) and 1 <= 초수 <= int(m['길이'])
            and all(_수(m.get(k)) for k in ('평탄도', '잡음초비율', '흔들림dB', '음량dB'))
            and 0 <= m['평탄도'] <= 1 and 0 <= m['잡음초비율'] <= 1 and m['흔들림dB'] >= 0)


def _폴백(사유):
    """실행기가 있는데 못 써서 파이썬으로 넘어갈 때만 stderr에 한 줄 남긴다."""
    print(f'[media-gate] 바탕잡음 폴백: {사유}', file=sys.stderr)


def measure_rust(files):
    """synk-media-gate bg-noise — 못 쓰면 None(measure()로)."""
    exe = media_gate_bin()
    if not os.path.isfile(exe):
        return None
    try:
        r = subprocess.run([exe, 'bg-noise', '--', *files], capture_output=True, timeout=600)
        if r.returncode != 0:
            _폴백(f'종료 {r.returncode}')
            return None
        out = json.loads(r.stdout.decode('utf-8'))
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 파이썬으로 잰다
        _폴백(type(e).__name__)
        return None
    if not isinstance(out, list) or len(out) != len(files):
        _폴백('파일 수 다름')
        return None
    for m, f in zip(out, files):
        if not 형식맞음(m) or m.get('파일') != f:
            _폴백('행 형식 오류')
            return None
    for m in out:
        if '못잼' in m:
            continue
        tracks = _오디오트랙들(m['파일'])
        if tracks and len(tracks) > 1:
            _폴백('오디오 트랙 여럿(실제 고른 트랙으로 다시 잰다)')
            return None
        adur = tracks[0][1] if tracks else None
        if adur is not None and adur > 1.0 and m['길이'] < adur - 1.0:
            _폴백('길이 부족(파이썬으로 다시 잰다)')
            return None
    return out


if __name__ == '__main__':
    files = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not files:
        print(__doc__)
        sys.exit(2)
    out = None
    if '--python' not in sys.argv[1:] and os.environ.get('SYNK_BG_NOISE_ENGINE', '').lower() != 'python':
        out = measure_rust(files)
    if out is None:
        out = [measure(p) for p in files]
    print(json.dumps(out, ensure_ascii=False))
