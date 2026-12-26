# 문장 녹음을 문장마다 작은 파일(sound/talk/<이름>.mp3)로 다듬고 길이표(sound/talk.json)를 쓴다: { 문장: 초 }. 앱은 곧 말할 것만 받는다
# python -X utf8 pack-talk.py <계획 talk.json> <녹음 폴더,…> <나갈 폴더> [kbps=48]
import json, os, shutil, subprocess, sys, tempfile, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

plan, dirs, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
kbps = sys.argv[4] if len(sys.argv) > 4 else '48'
SR, MANY = 24000, 40          # ffmpeg 하나가 마흔 줄씩 맡는다. 줄마다 띄우면 바쁜 컴퓨터에서 몇 분이 걸린다
rows = json.load(open(plan, encoding='utf-8'))
rows = next(v for v in rows.values() if isinstance(v, list)) if isinstance(rows, dict) else rows


def find(i):
    for d in dirs:
        for tail in ('.mp3', '.wav'):
            if os.path.exists(f'{d}/{i}{tail}'):
                return f'{d}/{i}{tail}'


def ffmpeg(inputs, outputs):
    args = ['ffmpeg', '-y', '-v', 'error', '-nostdin']
    for q in inputs:
        args += ['-i', q]
    for k, q in enumerate(outputs):
        args += ['-map', f'{k}:a', *q]
    subprocess.run(args, check=True)


def trim(path):
    """앞뒤의 빈 소리를 덜어 움직임과 함께 시작하고, 크기를 맞추고, 끝을 닫는다"""
    with wave.open(path) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(float) / 32768
    n = int(SR * .01)
    e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))
    on = np.nonzero(e > e.max() * .025)[0]
    x = x[max(0, on[0] - int(.03 * SR)):on[-1] + int(.12 * SR)]
    loud = np.sqrt((x[np.abs(x) > .01] ** 2).mean())
    x = x * min(10 ** (-19 / 20) / loud, .92 / np.abs(x).max())
    k = int(.03 * SR)
    x[-k:] *= np.linspace(1, 0, k)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).round().astype('<i2').tobytes())
    return len(x) / SR


def batch(part, new):
    with tempfile.TemporaryDirectory() as tmp:
        wavs = [f'{tmp}/{r["id"]}.wav' for r, _ in part]
        ffmpeg([p for _, p in part], [['-ac', '1', '-ar', str(SR), '-c:a', 'pcm_s16le', q] for q in wavs])
        long = [trim(q) for q in wavs]
        ffmpeg(wavs, [['-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', f'{new}/{r["id"]}.mp3'] for r, _ in part])
    return [(r['text'].rstrip('.'), round(s, 2)) for (r, _), s in zip(part, long)]


found = [(r, find(r['id'])) for r in rows]
none = [r['text'] for r, p in found if not p]
if none:
    sys.exit(f'녹음이 없는 문장 {len(none)}개라 아무것도 고치지 않고 멈췄다: {none[:12]}')
with tempfile.TemporaryDirectory() as new, ThreadPoolExecutor(3) as p:          # 모두 다듬은 다음에 한꺼번에 옮긴다
    marks = dict(q for part in p.map(lambda part: batch(part, new), [found[i:i + MANY] for i in range(0, len(found), MANY)]) for q in part)
    os.makedirs(f'{out}/talk', exist_ok=True)
    keep = set(os.listdir(new))
    for f in keep:
        shutil.copyfile(f'{new}/{f}', f'{out}/talk/{f}')
left = sorted(set(os.listdir(f'{out}/talk')) - keep)
if left:
    print(f'이번 말 표에 없는 파일 {len(left)}개는 그대로 두었다. 쓰지 않으면 손으로 지운다:', *left[:12])
json.dump(marks, open(f'{out}/talk.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
size = sum(os.path.getsize(f'{out}/talk/{f}') for f in keep)
print('문장', len(marks), '크기', round(size / 1024), 'KB', '모두', round(sum(marks.values())), '초')
