# remotion/public/aud의 넣은 녹음(before) · 도구가 낸 목소리(voice) · 지운 소리(bg)를 40ms 칸 봉우리로 재어 src/ig/wave.ts를 만든다(12-03 Y103).
# 화면의 파형은 이 값을 그대로 그린다(꾸민 모양이 아니다). 값은 0~1(−60dBFS → 0, −6dBFS → 1).
#   python -I 시안/파형표.py   (편 폴더에서)
import json, os, subprocess
import numpy as np
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR, BIN = 48000, 0.04
def load(p):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)
out = {}
for k in ['before', 'voice', 'bg']:
    x = load(os.path.join(EP, 'remotion', 'public', 'aud', f'{k}.wav'))
    n = int(BIN * SR); m = len(x) // n
    pk = np.array([np.max(np.abs(x[i * n:(i + 1) * n])) for i in range(m)])
    d = 20 * np.log10(pk + 1e-9)
    out[k] = [round(float(v), 3) for v in np.clip((d + 60) / 54, 0, 1)]
words = {}
for f in sorted(os.listdir(os.path.join(EP, 'remotion', 'public', 'vo'))):
    if f.endswith('.json') and f != 'vo.json':
        j = json.load(open(os.path.join(EP, 'remotion', 'public', 'vo', f), encoding='utf-8'))
        words[j['id']] = {'dur': j['dur'], 'w': [[w['text'], w['start']] for w in j['words']]}
ts = ("// 넣은 녹음 · 도구가 낸 목소리 · 지운 소리의 40ms 칸 봉우리(0~1, −60 → −6dBFS) — 시안/파형표.py가 remotion/public/aud에서 잰 값 그대로.\n"
      "// 녹음(6.4초): 내 목소리 0.25~1.79초 「오늘은 동네 카페에 왔어요」 · 옆자리 통화 2.0~5.86초(6dB 작게) · 카페 소리는 처음부터 끝까지.\n"
      f"export const BIN = {BIN};\n"
      f"export const WAVE = {json.dumps(out)} as const;\n"
      "export const SPAN = { me: [0.25, 1.79], nb: [2.0, 5.86], len: 6.4 } as const;\n")
open(os.path.join(EP, 'remotion', 'src', 'ig', 'wave.ts'), 'w', encoding='utf-8').write(ts)
for k, v in words.items(): print(k, round(v['dur'], 2), ' '.join(f'{t}@{s}' for t, s in v['w']))
