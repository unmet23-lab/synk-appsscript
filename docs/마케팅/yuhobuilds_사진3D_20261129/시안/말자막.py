# 범수 목소리 줄(음성/계획.json · remotion/public/vo)과 시간표의 말 시각으로 게시/말.srt · 말_게시글판.srt를 쓴다.
#   python -X utf8 시안/말자막.py   (편 폴더에서)
import json
import re
import subprocess

def dur(f):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout)

plan = json.load(open('음성/계획.json', encoding='utf-8'))
text = {l['id']: l['text'] for l in plan['lines']}
tl = open('remotion/src/ig/timeline.ts', encoding='utf-8').read()
vo = re.findall(r"\{ id: '(\w+)', at: ([\d.]+) \}", tl)
p2g = float(re.search(r'export const P2G_AT = ([\d.]+);', tl).group(1))
LEN = float(re.search(r'export const LEN = ([\d.]+);', tl).group(1))
LEN_POST = float(re.search(r'export const LEN_POST = ([\d.]+);', tl).group(1))

def fmt(t):
    h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    ms = int(round((s - int(s)) * 1000))
    if ms == 1000:
        s, ms = int(s) + 1, 0
    return f"{h:02d}:{m:02d}:{int(s):02d},{ms:03d}"

for name, post in [('말.srt', False), ('말_게시글판.srt', True)]:
    seq = [(k, float(a)) for k, a in vo]
    if post:
        seq = [('P2G', p2g) if k == 'P2' else (k, a) for k, a in seq]
    out = []
    for i, (k, at) in enumerate(seq, 1):
        d = dur(f'remotion/public/vo/{k}.wav')
        out.append(f"{i}\n{fmt(at)} --> {fmt(at + d)}\n{text[k]}\n")
    end = (LEN_POST if post else LEN) - 2.2
    out.append(f"{len(seq) + 1}\n{fmt(end + 0.07)} --> {fmt(end + 0.07 + 1.89)}\nAI로 만드는 건, yuhobuilds에서\n")
    open('게시/' + name, 'w', encoding='utf-8').write('\n'.join(out))
print(open('게시/말.srt', encoding='utf-8').read())
