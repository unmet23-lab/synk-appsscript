# 종이와 우편함 소리의 후보를 받는다(일레븐랩스 효과음, 월정액 안). 음악은 만들지 않는다
#   python -X utf8 소리받기.py <받을 폴더> [이름,이름…] [판 수]
# 열쇠는 PC의 보안 폴더에서만 읽고 어디에도 적지 않는다
import sys, os, json, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

OUT = sys.argv[1]
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] != '-' else None
N = int(sys.argv[3]) if len(sys.argv) > 3 else 4
KEY = open(os.path.expanduser('~/SYNK_보안/elevenlabs.txt'), encoding='utf-8').read().strip().split()[-1]
API = 'https://api.elevenlabs.io/v1/'
DRY = ', close microphone, dry studio foley, no reverb, no music, no voice'
ASK = {   # 이름: (글, 초, 반복)
    'pick': ('One quick soft rustle of a single sheet of thick letter paper being picked up from a stack' + DRY, 0.7, False),
    'fold': ('Folding one sheet of thick paper in half once, a crisp crease pressed along with a finger' + DRY, 0.9, False),
    'air': ('A single sheet of thick paper moving gently through the air, continuous soft paper rustle' + DRY, 3.0, True),
    'felt': ('A light paper envelope landing softly on a thick wool plush toy, one muffled gentle pat' + DRY, 0.6, False),
    'toss': ('A paper envelope tossed and spinning through the air, one short light paper flutter' + DRY, 0.7, False),
    'slot': ('An envelope sliding through a brass mail slot, short smooth paper slide against metal' + DRY, 0.6, False),
    'box': ('A small brass mail slot flap snapping shut once with two tiny bounces, light metal clack on a small tin mailbox' + DRY, 0.8, False),
    'drop': ('An envelope dropping inside a small hollow tin mailbox, one soft low thud' + DRY, 0.6, False),
    'lid': ('A small brass hinge flap lifted open, one tiny delicate metal click' + DRY, 0.5, False),
    'flag': ('A small felt cloth flag popping up on a thin metal pole and fluttering twice, soft cloth flaps' + DRY, 0.8, False),
    'note': ('One single soft kalimba note, warm wooden thumb piano, gentle short decay, close microphone, dry, one note only', 1.2, False),
    'pat': ('One sheet of thick paper laid flat on a small stack of paper, one soft flop' + DRY, 0.6, False),
    'press': ('A finger pressing into a thick soft wool felt cushion, one muffled soft squish' + DRY, 0.6, False),
}


def call(path, body=None, q=''):
    r = urllib.request.Request(API + path + q, data=json.dumps(body).encode() if body else None, headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(r, timeout=90) as x:
        return x.read(), dict(x.headers)


def left():
    d = json.loads(call('user/subscription')[0])
    return d['character_count'], d['character_limit']


def one(job):
    name, i = job
    p = f'{OUT}/{name}_{i}.mp3'
    if os.path.exists(p):
        return f'{name}_{i} 있음'
    text, sec, loop = ASK[name]
    body = dict(text=text, duration_seconds=sec, prompt_influence=[0.35, 0.55, 0.7, 0.45, 0.6, 0.3][i % 6])
    if loop:
        body['loop'] = True
    for k in range(4):
        try:
            b, h = call('sound-generation', body, '?output_format=mp3_44100_192')
            open(p, 'wb').write(b)
            return f"{name}_{i} {len(b) // 1024}KB 값 {h.get('character-cost', h.get('Character-Cost', '?'))}"
        except urllib.error.HTTPError as e:
            msg = e.read()[:200].decode('utf-8', 'replace')
            if e.code in (429, 500, 502, 503) and k < 3:
                time.sleep(6 + 8 * k)
                continue
            return f'{name}_{i} 실패 {e.code} {msg}'


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    a = left()
    print('쓴 크레딧', a[0], '/', a[1])
    jobs = [(n, i) for n in ASK if not ONLY or n in ONLY for i in range(N)]
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(one, jobs):
            print(r)
    b = left()
    print('이번에 쓴 크레딧', b[0] - a[0])
