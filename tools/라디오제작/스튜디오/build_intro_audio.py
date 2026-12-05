# SYNK 브리핑 인트로 사운드 아이덴트(정확히 7.200초, 48kHz 스테레오 16-bit, -17 LUFS · 트루피크 -1.5dBFS 이하)
#   python tools/라디오제작/스튜디오/build_intro_audio.py --out <ident.wav> [--ffmpeg <ffmpeg>] [--mp3 <미리듣기.mp3>]
# 구성: 0.12s 방송 릴레이 클릭 → 0.15~2.02s C2 아날로그 드론 + 다이얼 마이크로 틱 3회 → 2.05s 벨벳 서브 펄스(65.4→49Hz)
#       + C 펜타토닉 로즈 3음(C4 → G4 → D5) → 4.98s 3막 안착 톡 → 6.40~7.15s 테일 페이드.
# 결정적 난수(seed 20261205)라 매번 같은 소리가 나온다. 장작불과 목소리는 hearth_audio.mjs가 합친다.
import argparse, os, re, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
DUR = 7.2
N = int(round(SR * DUR))           # 345600


def synth():
    t = np.arange(N) / SR
    rng = np.random.default_rng(20261205)
    def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
    def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
    def bp(x, a, b, o=2): return sosfilt(butter(o, [a, b], 'band', fs=SR, output='sos'), x)
    def at(sec): return int(round(sec * SR))
    def place(dst, src, sec, gain=1.0):
        i = at(sec); n = min(src.shape[-1], dst.shape[-1] - i)
        dst[..., i:i + n] += gain * src[..., :n]
    def pan(mono, p):  # p: -1 왼쪽 ~ +1 오른쪽, 등전력
        a = (p + 1) * np.pi / 4
        return np.stack([mono * np.cos(a), mono * np.sin(a)])
    def tri(ph): return 2 / np.pi * np.arcsin(np.sin(ph))

    dry = np.zeros((2, N)); send = np.zeros((2, N))   # send → 룸 리버브

    # 1) 0.12s 방송 릴레이 스위치 클릭: 18ms 밴드패스 클릭 + 나무(1.18k)·금속(3.4k) 짧은 공명
    n = at(0.018); tt = np.arange(at(0.09)) / SR
    burst = np.zeros(len(tt)); burst[:n] = rng.standard_normal(n) * np.exp(-np.arange(n) / (SR * 0.0035))
    click = bp(burst, 1800, 6500, 2) * 0.9
    click += 0.22 * np.sin(2 * np.pi * 1180 * tt) * np.exp(-tt / 0.022) * (tt < 0.09)
    click += 0.10 * np.sin(2 * np.pi * 3420 * tt + 0.7) * np.exp(-tt / 0.012)
    click[:24] *= np.linspace(0, 1, 24)
    place(dry, pan(click, 0.0), 0.12, 0.55); place(send, pan(click, 0.0), 0.12, 0.10)

    # 2) 0.15~2.02s 아날로그 저역 드론 C2 + 약한 G2, 좌우 미세 디튠으로 폭
    a0, a1 = at(0.15), at(2.10)
    td = t[a0:a1] - 0.15; L = len(td)
    env = np.clip(td / 0.55, 0, 1) ** 2 * (3 - 2 * np.clip(td / 0.55, 0, 1))     # 부드러운 시작
    rel = np.clip((2.02 - 0.15 - td) / 0.14, 0, 1); env *= np.sin(rel * np.pi / 2) ** 2  # 2.02에서 임팩트로 넘김
    env *= 1 + 0.06 * np.sin(2 * np.pi * 0.7 * td)
    dl = np.sin(2 * np.pi * 65.41 * td) + 0.28 * np.sin(2 * np.pi * 98.00 * td + 0.3) + 0.08 * np.sin(2 * np.pi * 130.81 * td)
    dr = np.sin(2 * np.pi * 65.56 * td + 0.5) + 0.28 * np.sin(2 * np.pi * 97.86 * td + 1.1) + 0.08 * np.sin(2 * np.pi * 130.95 * td)
    drone = np.stack([lp(np.tanh(1.3 * dl) / 1.3, 380), lp(np.tanh(1.3 * dr) / 1.3, 380)]) * env * 0.30
    dry[:, a0:a1] += drone

    # 다이얼 마이크로 틱 3회: 0.65(왼쪽 앰버) 1.15(오른쪽 블루) 1.60(가운데)
    for sec, p in [(0.65, -0.45), (1.15, 0.45), (1.60, 0.0)]:
        m = at(0.03); tk = np.zeros(m); k = at(0.004)
        tk[:k] = rng.standard_normal(k) * np.exp(-np.arange(k) / (SR * 0.0008))
        tk = bp(tk, 2500, 9000, 2); tt2 = np.arange(m) / SR
        tk += 0.08 * np.sin(2 * np.pi * 2093 * tt2) * np.exp(-tt2 / 0.006)
        place(dry, pan(tk, p), sec, 0.16); place(send, pan(tk, p), sec, 0.05)

    # 3) 2.05s 시그니처: 벨벳 서브 펄스 65.4 → 49.0Hz
    ts = np.arange(at(2.2)) / SR
    f = 49.0 + (65.41 - 49.0) * np.exp(-ts / 0.18)
    ph = 2 * np.pi * np.cumsum(f) / SR
    atk = np.where(ts < 0.014, 0.5 - 0.5 * np.cos(np.pi * ts / 0.014), 1.0)
    sub = np.sin(ph) * atk * np.exp(-ts / 0.55)
    sub = lp(sub, 160)
    place(dry, pan(sub, 0.0), 2.05, 0.62)

    # 따뜻한 로즈/펠트 피아노 3음: C4 → G4 → D5 (사인 + 부드러운 트라이앵글 배음 + 짧은 틴 벨)
    def rhodes(f0, dur, tau, seed_ph):
        tt = np.arange(at(dur)) / SR
        a = np.clip(tt / 0.006, 0, 1); a = 0.5 - 0.5 * np.cos(np.pi * a)               # 펠트처럼 둥근 어택
        body = np.sin(2 * np.pi * f0 * tt + seed_ph) * np.exp(-tt / tau)
        body += 0.20 * tri(2 * np.pi * 2 * f0 * tt) * np.exp(-tt / (tau * 0.45))
        body += 0.06 * np.sin(2 * np.pi * 3 * f0 * tt) * np.exp(-tt / (tau * 0.25))
        tine = 0.09 * np.sin(2 * np.pi * 7.02 * f0 * tt) * np.exp(-tt / 0.045)          # 로즈 특유의 짧은 '팅'
        x = lp((body + tine) * a, 3600, 2)
        trem = 0.10 * np.sin(2 * np.pi * 4.2 * tt + seed_ph)                            # 은은한 스테레오 트레몰로
        return np.stack([x * (1 + trem), x * (1 - trem)])
    for f0, sec, tau, p, g in [(261.63, 2.05, 1.25, -0.18, 0.40), (392.00, 2.14, 1.05, 0.0, 0.33), (587.33, 2.24, 0.85, 0.20, 0.27)]:
        nt = rhodes(f0, 2.9, tau, f0 * 0.01)
        nt = np.stack([nt[0] * np.cos((p + 1) * np.pi / 4) * 1.41, nt[1] * np.sin((p + 1) * np.pi / 4) * 1.41])
        place(dry, nt, sec, g); place(send, nt, sec, g * 0.75)
    # 임팩트 순간 아주 작은 공기 숨(밝은 노이즈 스웰, 90ms)
    air = hp(rng.standard_normal(at(0.25)), 5000) * np.exp(-np.arange(at(0.25)) / (SR * 0.06)) * 0.03
    place(send, pan(air, 0.0), 2.05, 1.0)

    # 4) 4.98s 3막 안착: 부드러운 저역 셔터/종이 톡 1개
    m = at(0.12); tt3 = np.arange(m) / SR
    paper = lp(bp(rng.standard_normal(m), 400, 3200), 2400) * np.exp(-tt3 / 0.012) * np.clip(tt3 / 0.002, 0, 1)
    thump = np.sin(2 * np.pi * 110 * tt3) * np.exp(-tt3 / 0.035) * (0.5 - 0.5 * np.cos(np.pi * np.clip(tt3 / 0.004, 0, 1)))
    cue = 0.35 * paper + 0.55 * thump
    place(dry, pan(cue, 0.0), 4.98, 0.30); place(send, pan(cue, 0.0), 4.98, 0.08)

    # 벨벳 스테레오 룸 리버브: 18ms 프리딜레이 + 좌우 비상관 지수 감쇠 노이즈(RT60 ≈ 2.4s), 고역 감쇠
    irn = at(2.8); ti = np.arange(irn) / SR
    ir = np.zeros((2, irn))
    for c in range(2):
        nz = rng.standard_normal(irn) * np.exp(-6.91 * ti / 2.4)
        nz = lp(nz, 5200) * 0.6 + lp(nz, 1800) * 0.4
        ir[c] = np.concatenate([np.zeros(at(0.018)), nz])[:irn]
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    wet = np.stack([fftconvolve(send[c], ir[c])[:N] for c in range(2)])
    wet = hp(wet, 140)
    mix = dry + 0.55 * wet

    # 테일 페이드 6.40 ~ 7.15, 마지막 50ms 무음
    fade = np.ones(N); i0, i1 = at(6.40), at(7.15)
    x = np.linspace(0, 1, i1 - i0); fade[i0:i1] = np.cos(x * np.pi / 2) ** 2; fade[i1:] = 0
    mix *= fade
    return mix


def write_wav(path, x):
    x = np.clip(x, -1, 1); pcm = (x.T * 32767).astype('<i2').tobytes()
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm)


def lufs(path, ffmpeg):
    r = subprocess.run([ffmpeg, '-hide_banner', '-nostats', '-protocol_whitelist', 'file,pipe', '-i', path,
                        '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1]); tp = float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', r)[-1])
    return I, tp


def build(out, ffmpeg='ffmpeg', target_lufs=-17.0, tp_ceiling=-1.5):
    mix = synth()
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    tmp = out + '.tmp.wav'
    mix *= 0.5 / np.max(np.abs(mix)); write_wav(tmp, mix)
    I, tp = lufs(tmp, ffmpeg); os.remove(tmp)
    g = 10 ** ((target_lufs - I) / 20)
    if tp + 20 * np.log10(g) > tp_ceiling:             # 트루피크 상한을 넘으면 그만큼만 낮춘다
        g = 10 ** ((tp_ceiling - tp) / 20)
    write_wav(out, mix * g)
    return lufs(out, ffmpeg)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='SYNK 브리핑 인트로 사운드 아이덴트(7.2초) 생성')
    ap.add_argument('--out', required=True, help='출력 WAV 경로')
    ap.add_argument('--ffmpeg', default=os.environ.get('FFMPEG') or 'ffmpeg')
    ap.add_argument('--mp3', default=None, help='미리듣기 MP3(선택)')
    a = ap.parse_args()
    I, tp = build(a.out, a.ffmpeg)
    if a.mp3:
        subprocess.run([a.ffmpeg, '-v', 'error', '-y', '-protocol_whitelist', 'file,pipe', '-i', a.out,
                        '-c:a', 'libmp3lame', '-b:a', '192k', a.mp3], check=True)
    print(f'{os.path.basename(a.out)}  {N / SR:.3f}s  I={I:.1f} LUFS  TP={tp:.1f} dBFS')
    sys.exit(0)
