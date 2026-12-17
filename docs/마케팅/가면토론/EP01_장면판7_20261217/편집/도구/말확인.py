"""받은 판에서 들리는 말과 낱말 시각, 0.1초 소리 크기를 본다. 사용: python -X utf8 말확인.py <영상…>"""
import subprocess, sys
import numpy as np
from faster_whisper import WhisperModel
m = WhisperModel('small', device='cpu', compute_type='int8')
for v in sys.argv[1:]:
    a = np.frombuffer(subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', v, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout, np.int16).astype(np.float32) / 32768
    q = [20 * np.log10(np.sqrt((a[i:i + 800] ** 2).mean()) + 1e-6) for i in range(0, len(a) - 799, 800)]
    큰 = [i * .05 for i, x in enumerate(q) if x > -38]
    seg, _ = m.transcribe(a, language='ko', word_timestamps=True, vad_filter=False)
    print(v.split('/')[-1], '소리', f'{큰[0]:.2f}~{큰[-1] + .05:.2f}' if 큰 else '거의 없음', '|', ' '.join(f'{w.word.strip()}[{w.start:.2f}-{w.end:.2f}]' for s in seg for w in s.words))
