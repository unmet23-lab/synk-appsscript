"""위스퍼의 귀(인코더)가 소리의 때마다 무엇을 들었는지를 뽑는다. 정렬기(align.py)가 홀소리와 닿소리를 가르는 데 쓴다.

python -X utf8 build/hear.py <곡 폴더> --목소리 <wav> -o <귀.npz> [--장치 cuda|cpu]
칸은 20ms인데 소리를 5ms씩 밀어 네 번 들려 5ms 칸으로 촘촘하게 만든다. 1280가지 값을 60가지로 줄여 담는다.
"""
import argparse, json, os
import numpy as np


def main():
    p = argparse.ArgumentParser(); p.add_argument('곡'); p.add_argument('--목소리', required=True); p.add_argument('-o', required=True); p.add_argument('--장치', default='cuda'); p.add_argument('--모델', default='large-v3'); q = p.parse_args()
    import ctranslate2
    from faster_whisper import WhisperModel, decode_audio
    m = WhisperModel(q.모델, device=q.장치, compute_type='float16' if q.장치 == 'cuda' else 'int8', local_files_only=True); x = decode_audio(q.목소리, sampling_rate=16000); ts, ys = [], []
    for c in json.load(open(os.path.join(q.곡, 'cuts.json'), encoding='utf-8')):
        a = max(0, c['from'] - .5); b = c['to'] + .4; n = int((b - a) / .02); grid = np.zeros((n * 4, 1280), np.float32)
        for k in range(4):                                     # 앞에서 0, 5, 10, 15ms씩 뒤로 민다
            s = int(round((a + k * .005) * 16000)); y = x[s:s + int((b - a) * 16000)]; f = m.feature_extractor(y, padding=True)[:, :3000]; f = np.pad(f, ((0, 0), (0, max(0, 3000 - f.shape[-1])))) if f.shape[-1] < 3000 else f
            e = m.encode(f); e = np.array(e.to(ctranslate2.DataType.float32).to_device(ctranslate2.Device.cpu)) if hasattr(e, 'to_device') else np.array(e); grid[k::4] = e.reshape(-1, 1280)[:n]
        ts.append(a + np.arange(n * 4) * .005 + .010); ys.append(grid); print(c['sec'], n * 4, flush=True)
    y = np.concatenate(ys); mu = y.mean(0); z = y - mu; w, v = np.linalg.eigh(z.T @ z / len(z)); v = v[:, ::-1][:, :60]; w = w[::-1][:60]; print('줄인 뒤 남은 몫', round(float(w.sum() / z.var(0).sum()), 3)); out = z @ v / np.sqrt(w)
    np.savez_compressed(q.o, t=np.concatenate(ts).astype(np.float64), y=out.astype(np.float16), at=np.cumsum([0] + [len(t) for t in ts]), w=w)


main()
