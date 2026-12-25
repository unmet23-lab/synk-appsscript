# 한 숨에 이어 센 녹음(하나, 둘, 셋 …)을 낱말마다 갈라 세는 말 여덟 개로 쓴다.
#   python bake/count.py <이어 센 .wav> <손님 이름> <끝 글자부호> <자를 자리 아홉 개(초, 첫머리와 끝까지)>
# 한 낱말씩 따로 구우면 높이가 저마다 달라 딴사람이 세는 것처럼 들린다. 이어 센 한 벌은 한 사람의 가락이다.
import json, os, subprocess, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '.work', 'vo', 'out')
SR, WORDS = 48000, ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟']
src, who, mark = sys.argv[1:4]
x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).copy()
at = [float(v) for v in sys.argv[4:]]; assert len(at) == 9, '자를 자리는 아홉 개다'
h = SR // 200; e = np.array([np.sqrt((x[i:i + 2 * h] ** 2).mean()) for i in range(0, len(x) - 2 * h, h)]); db = 20 * np.log10(e / e.max() + 1e-6)
cut = [min(len(db) - 1, round(t * 200)) for t in at]


def room(y, sec=.17, wet=-19):
    """이어 센 말은 다음 낱말이 바로 붙어 있어 끝이 툭 잘린다. 작은 방의 짧은 여운을 얹어 끝을 자연스럽게 놓는다"""
    n = int(sec * SR); r = np.random.default_rng(7).standard_normal(n) * np.exp(-np.arange(n) / SR / .036); r[:int(.007 * SR)] = 0
    r = np.convolve(r, np.hanning(9) / np.hanning(9).sum(), 'same'); r /= np.sqrt((r ** 2).sum()); o = np.concatenate([y, np.zeros(n)]); w = np.convolve(y, r)[:len(o)]; o[:len(w)] += w * 10 ** (wet / 20)
    return o.astype(np.float32)


for n, (a, b) in enumerate(zip(cut, cut[1:])):
    s = db[a:b]; on = np.flatnonzero(s > max(s.max() - 34, -46)); i, j = max(0, a + on[0] - 2) * h, min(len(x), (a + on[-1] + 7) * h); y = x[i:j].copy()
    f, g = int(.006 * SR), min(int(.055 * SR), len(y) // 3); y[:f] *= np.linspace(0, 1, f); y[-g:] *= np.cos(np.linspace(0, np.pi / 2, g)) ** 2
    y *= min(10 ** (-17.5 / 20) / np.sqrt(np.sort(y ** 2)[len(y) // 2:].mean()), .86 / np.abs(y).max())   # 다른 말과 같은 크기
    end = len(y) / SR; y = room(y)
    p = os.path.join(OUT, f'{who}.n{n + 1}')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', p + '.wav'], input=y.tobytes(), check=True)
    json.dump({'id': f'{who}.n{n + 1}', 'text': WORDS[n] + mark, 'words': [{'text': WORDS[n] + mark, 'start': .01, 'end': round(end, 2)}], 'from': os.path.basename(src)}, open(p + '.json', 'w', encoding='utf-8'), ensure_ascii=False)
    print(WORDS[n], f'{len(y) / SR:.2f}초', f'{20 * np.log10(np.sqrt((y ** 2).mean())):.0f}dB')
