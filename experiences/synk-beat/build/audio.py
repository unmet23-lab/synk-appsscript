"""떼어 낸 목소리와 반주를 게임이 트는 MP3 둘로 만든다. 맨 앞 0.1초에 짧은 표시음을, 0.3초부터 노래를 둔다. 게임은 표시음을 찾아 인코더가 앞에 붙인 빈 소리를 뺀다.

python -X utf8 build/audio.py <곡 폴더> --목소리 <wav> --반주 <wav>
"""
import argparse, json, os, subprocess, tempfile, wave
import numpy as np

MARK, LEAD = .1, .2


def main():
    p = argparse.ArgumentParser(); p.add_argument('곡'); p.add_argument('--목소리', required=True); p.add_argument('--반주', required=True); q = p.parse_args(); out = {}
    for name, src, ch, rate in (('vocal', q.목소리, 1, '72k'), ('back', q.반주, 2, '128k')):
        w = wave.open(src); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).astype(np.float32)
        if ch == 1: x = x.mean(1, keepdims=True)
        head = np.zeros((int(round((MARK + LEAD) * sr)), x.shape[1]), np.float32); k = int(round(MARK * sr)); n = int(sr * .004); head[k:k + n] = (15000 * np.hanning(n) * np.sign(np.sin(np.arange(n) * 2 * np.pi * 1000 / sr)))[:, None]; y = np.clip(np.concatenate([head, x]), -32768, 32767).astype(np.int16)
        with tempfile.TemporaryDirectory() as d:
            t = os.path.join(d, 'a.wav'); o = wave.open(t, 'wb'); o.setnchannels(y.shape[1]); o.setsampwidth(2); o.setframerate(sr); o.writeframes(y.tobytes()); o.close(); f = os.path.join(q.곡, f'{name}.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t, '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', f], check=True); out[name] = f'{name}.mp3'; print(name, os.path.getsize(f))
    json.dump({**out, 'mark': MARK, 'lead': LEAD}, open(os.path.join(q.곡, 'audio.json'), 'w', encoding='utf-8'))


main()
