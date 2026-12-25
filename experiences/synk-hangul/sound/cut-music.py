"""배경음악 한 고리: python -X utf8 cut-music.py <따뜻_118.wav> [나갈 폴더]
유호님이 몽글의 곡으로 고르신 「따뜻_118」(Suno, docs/홍보물/BGM/)에서 빈 마디(62.25~63.75초) 앞까지만 쓴다.
9.51초부터 틀기 시작해 61.58초에 닿으면 28.47초로 돌아가 열두 마디를 끝없이 돈다. 앞뒤 한 마디의 화음이 가장 닮은 자리다.
돌아가는 마디는 두 대목을 통째로 겹쳐 넘긴다. 짧게 이으면 단출한 대목에서 온 악기로 갑자기 넘어가, 이름을 가리고 들은 귀가 끊긴 자리를 짚었다."""
import json, os, subprocess, sys
import numpy as np

SR, PAD, BAR, START, END = 24000, 0.30, 55.182 / 20, 9.506, 61.58
src, out = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.abspath(__file__)))
x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)


def beats(a, long=1.4, hop=24):
    """a초 앞뒤의 때림: 1밀리초마다 소리의 결이 얼마나 뛰는가"""
    i = int((a - long) * SR); y = np.diff(x[i:i + int(2 * long * SR) + 1]); e = np.log1p(300 * np.sqrt(np.convolve(y * y, np.ones(192) / 192, 'same')[::hop])); return np.maximum(0, e[4:] - e[:-4])


mid, BACK = END - BAR / 2, END - 12 * BAR; p = beats(mid); BACK += max((float(np.dot(p, beats(BACK - BAR / 2 + d / 1000)[:len(p)])), d) for d in range(-45, 46))[1] / 1000      # 겹치는 마디에서 때리는 박이 가장 잘 포개지는 자리로 맞춘다
at = lambda s, long: x[int(round(s * SR)):int(round(s * SR)) + int(round(long * SR))]
f = int(BAR * SR); up, down = np.sin(np.linspace(0, np.pi / 2, f)), np.cos(np.linspace(0, np.pi / 2, f))
y = at(START - PAD, END - START + PAD); z = at(BACK - f / SR, f / SR + PAD * 2); y = np.r_[y[:-f], y[-f:] * down + z[:f] * up, z[f:]]      # 끝에 돌아갈 자리의 0.6초를 덧대 기기마다 앞 빈자리가 달라도 같은 소리로 이어진다
n = int(0.05 * SR); y[:n] *= np.linspace(0, 1, n); y *= 0.86 / np.abs(y).max(); mp3 = os.path.join(out, 'night.mp3')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '48k', '-write_xing', '0', '-id3v2_version', '0', mp3], input=y.astype(np.float32).tobytes(), check=True)
mark = [PAD, round(PAD + 0.2 + BACK - START, 4), round(END - BACK, 4)]; json.dump({'night': mark}, open(os.path.join(out, 'night.json'), 'w'))      # 트는 자리, 돌아갈 자리, 한 고리의 길이
rms = lambda v: 20 * np.log10(np.sqrt((v ** 2).mean()) + 1e-9); q = [rms(y[i:i + SR // 4]) for i in range(n, len(y) - SR // 4, SR // 4)]
print(f'돌아갈 자리 {BACK:.3f} 한 고리 {END - BACK:.3f}초({(END - BACK) / BAR:.3f}마디) 모두 {len(y) / SR:.1f}초 크기 {rms(y):.1f}dB 가장 조용한 0.25초 {min(q):.1f}dB {os.path.getsize(mp3) // 1024}KB')
