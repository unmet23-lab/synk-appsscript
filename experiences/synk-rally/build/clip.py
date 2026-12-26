# 효과음 한 조각을 읽고 다듬고 한 장으로 잇는 함수들. build/foley.py와 level/build/foley.py가 함께 쓴다.
import json, os, subprocess
from fractions import Fraction
import numpy as np
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, resample_poly, sosfiltfilt

R = 44100


def pcm(path): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(R), '-'], check=True, capture_output=True).stdout, np.float32).astype(np.float64)


def cut(x, low=0, top=0, rate=1):
    """rate만큼 빠르게 돌려 높이를 옮기고, low 아래와 top 위를 자른다"""
    if rate != 1: q = Fraction(1 / rate).limit_denominator(60); x = resample_poly(x, q.numerator, q.denominator)
    if low: x = sosfiltfilt(butter(2, low, 'high', fs=R, output='sos'), x)
    return sosfiltfilt(butter(2, top, 'low', fs=R, output='sos'), x) if top else x


def even(x, k):
    """크기의 들쭉날쭉을 k만큼 다듬는다(0 그대로, 1 납작하게)"""
    e = np.sqrt(uniform_filter1d(x * x, int(.09 * R))) + 1e-5; return x * (np.sqrt((x ** 2).mean()) / e) ** k


def layer(parts, sec):
    """진짜 소리 여럿을 겹쳐 하나로: [(소리, 크기), …]"""
    n = int(sec * R); return sum(g * np.tile(x, n // len(x) + 2)[int(.2 * R):int(.2 * R) + n] / np.sqrt((x ** 2).mean()) for x, g in parts)


def around(x, n, f=int(R * .5)):
    """이어 도는 소리: 가장 고른 자리를 골라 끝을 처음에 겹친다. 짧으면 겹치는 폭을 줄인다"""
    n = min(n, len(x) - int(R * .15)); f = min(f, len(x) - n - 1); e = np.sqrt(uniform_filter1d(x * x, R // 4)); best = min(range(0, max(1, len(x) - n - f), R // 20), key=lambda i: e[i:i + n + f].std() / e[i:i + n + f].mean())
    y = x[best:best + n + f].copy(); u = np.linspace(0, np.pi / 2, f); y[:f] = y[:f] * np.sin(u) + y[n:n + f] * np.cos(u); return y[:n]


def once(x, sec, rms):
    """한 번 나는 소리: 빈 앞을 자르고, 소리가 나는 동안의 크기를 맞추고, 끝을 부드럽게 닫는다"""
    pk = np.abs(x).max(); i = max(0, int(np.argmax(np.abs(x) > pk * .06)) - int(.004 * R)); x = x[i:i + int(sec * R)]; e = np.sqrt((x ** 2)[np.abs(x) > pk * .05].mean()); x = x * rms / e; t = int(min(.25, sec * .35) * R); t = min(t, len(x)); x[-t:] *= np.linspace(1, 0, t) ** 1.6; return x


def soft(x): pk = np.abs(x).max(); return x if pk < .95 else np.tanh(x / pk * 1.2) * .95 / np.tanh(1.2)


class Sheet:
    """조각을 한 장으로 잇고 자리표를 적는다. 이어 도는 소리는 앞뒤로 한 숨씩 더 담아, 압축이 만든 이음매를 비켜 간다"""
    def __init__(self): self.mark, self.parts, self.at = {}, [], 0

    def put(self, name, x, loop=False):
        pad = int(R * .06) if loop else 0; y = soft(np.concatenate([x[-pad:], x, x[:pad]]) if loop else x); self.mark[name] = {'t': round((self.at + pad) / R, 4), 'd': round(len(x) / R, 4), **({'loop': 1} if loop else {})}; self.parts += [y, np.zeros(int(.08 * R))]; self.at += len(y) + int(.08 * R)
        S = np.abs(np.fft.rfft(x[:R * 2])) ** 2; q = np.fft.rfftfreq(len(x[:R * 2]), 1 / R); s = S.sum(); print(f'{name:7s} {len(x) / R:5.2f}s 봉우리 {np.abs(y).max():.2f} 무게중심 {(S * q).sum() / s:6.0f}Hz 200아래 {S[q < 200].sum() / s:.2f} 휴대폰이 내는 자리(400~5000) {S[(q > 400) & (q < 5000)].sum() / s:.2f}')

    def save(self, folder):
        a = np.concatenate(self.parts).astype(np.float32); p = os.path.join(folder, 'sfx.mp3'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k', '-map_metadata', '-1', p], input=a.tobytes(), check=True)
        json.dump(self.mark, open(os.path.join(folder, 'sfx.json'), 'w', encoding='utf8', newline='\n'), separators=(',', ':')); print('길이', round(len(a) / R, 1), '초', os.path.getsize(p) // 1024, 'KB', len(self.mark), '가지')
