# remotion/src/ig/timeline.ts에서 말 시각 · 길이 · 실제 화면 구간을 시안/_시간.json으로 뽑는다(게시묶음쓰기.py가 읽는다).
#   python -I -X utf8 시안/시간뽑기.py   (편 폴더에서)
import json, os, re
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(EP, 'remotion', 'src', 'ig', 'timeline.ts'), encoding='utf-8').read()
num = lambda name: float(re.search(rf'export const {name} = ([\d.]+);', src).group(1))
vo = {m.group(1): float(m.group(2)) for m in re.finditer(r"\{ id: '(\w+)', at: ([\d.]+) \}", src)}
t = {m.group(1): float(m.group(2)) for m in re.finditer(r'^\s+(\w+): ([\d.]+),', src, re.M)}
cap = [[t['before'], t['happy']], [t['send'], t['after']], [t['after'], t['freeze']], [t['same'], t['block']], [t['again'], t['cta']]]
out = {'VO': vo, 'LEN': num('LEN'), 'LEN_POST': num('LEN_POST'), '캡처구간': cap}
json.dump(out, open(os.path.join(EP, '시안', '_시간.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(out)
