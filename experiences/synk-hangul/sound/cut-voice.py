# 구운 목소리를 한 장의 소리와 자리표로 묶는다: python -X utf8 cut-voice.py <나갈 앞이름> <kbps> <폴더> [<폴더> …]
# 자리표의 열쇠는 파일 이름이다. 맨 앞 0.02초에 딱 소리를 심어 기기마다 다른 앞 빈자리를 찾게 한다.
import glob, json, os, subprocess, sys, wave
import numpy as np

OUT, KBPS, DIRS = sys.argv[1], sys.argv[2], sys.argv[3:]
SR = 24000


def read(f):
    with wave.open(f) as w:
        sr, x = w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float64) / 32768
    if sr != SR:                                                      # 두 배수는 걸러서 줄인다
        k = np.sinc(np.arange(-48, 49) * SR / sr) * np.hamming(97) * SR / sr
        x = np.convolve(x, k, 'same')
        x = np.interp(np.arange(int(len(x) * SR / sr)) * sr / SR, np.arange(len(x)), x)
    return x


def trim(x):
    n = int(SR * .008)
    e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))
    on, off = np.argmax(e > e.max() * .03), len(e) - np.argmax(e[::-1] > e.max() * .02)
    y = x[max(0, on - int(.012 * SR)):min(len(x), off + int(.05 * SR))].copy()
    a, b = int(.004 * SR), int(.045 * SR)
    y[:a] *= np.linspace(0, 1, a)
    y[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    m = int(SR * .05)
    loud = np.sqrt(np.convolve(y * y, np.ones(m) / m, 'same')).max()  # 짧은 소리는 가장 큰 0.05초로 크기를 맞춘다
    y *= .20 / max(loud, 1e-4)
    p = np.abs(y).max()
    return y * min(1, .92 / p)


parts, marks = [np.zeros(int(.06 * SR))], {}
parts[0][int(.02 * SR)] = .9
at = len(parts[0])
for d in DIRS:
    for f in sorted(glob.glob(f'{d}/*.wav')):
        y = trim(read(f))
        marks[os.path.basename(f)[:-4]] = [round(at / SR, 4), round(len(y) / SR, 4)]
        parts += [y, np.zeros(int(.04 * SR))]
        at += len(y) + int(.04 * SR)
x = np.concatenate(parts)
raw = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', f'{OUT}.mp3'], input=raw, check=True)
json.dump(marks, open(f'{OUT}.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print(os.path.basename(OUT), len(marks), '소리', round(at / SR), '초', round(os.path.getsize(f'{OUT}.mp3') / 1024), 'KB')
