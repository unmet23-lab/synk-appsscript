# 물 한 그릇의 소리 후보를 받는다(일레븐랩스 효과음, 월정액 안). 음악은 만들지 않는다
#   python -X utf8 소리받기.py <받을 폴더> [이름,이름…] [판 수]
# 열쇠는 PC의 보안 폴더에서만 읽고 어디에도 적지 않는다
import sys, os, json, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

OUT = sys.argv[1]
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] != '-' else None
N = int(sys.argv[3]) if len(sys.argv) > 3 else 4
KEY = open(os.path.expanduser('~/SYNK_보안/elevenlabs.txt'), encoding='utf-8').read().strip().split()[-1]
API = 'https://api.elevenlabs.io/v1/'
DRY = ', extremely close microphone, quiet room, dry, no reverb, no music, no voice, no splashing, no dripping'
ASK = {   # 이름: (글, 초, 반복)
    'slosh': ('Water slowly swaying back and forth inside a wide shallow porcelain bowl held in two hands, smooth soft continuous liquid movement, gentle low watery swishing, calm and intimate' + DRY, 22, True),
    'thin': ('A thin sheet of water gliding smoothly over glazed ceramic, silky continuous fine water texture, very soft, airy, steady' + DRY, 22, True),
    'lap': ('One small soft lap of water touching the inside wall of a porcelain bowl, a single gentle rounded liquid sound' + DRY, 1.1, False),
    'tilt': ('Realistic foley recording of a small amount of water in a porcelain bowl being gently tilted left and right by hand, the water glides across and softly laps against the side about once every second, delicate, close, natural', 22, True),
    'cup': ('Water gently swirling inside a small ceramic cup held in the hand, light delicate lapping and tiny soft gurgles, realistic foley, close microphone, natural quiet room, nothing else', 22, True),
    'sway': ('Close foley recording of a little clear water in a small ceramic tea bowl held in two hands, the bowl is tilted very slowly about once every two seconds, each time one soft round swell of water slides across and settles into silence, smooth and gentle, no bubbles, no gurgling, no splashing, no pouring', 22, False),
    'swell': ('One single soft slosh of water inside a small ceramic bowl held in two hands, one smooth low swell that rises, touches the wall and settles, no bubbles, no gurgle, no splash, no drip, realistic close foley, quiet room', 2, False),
    'jwajong': ('One soft strike of a small brass temple bowl bell with a felt mallet, warm round low tone, long natural decay, realistic close recording in a quiet wooden room, one note only, no music', 6, False),
    'sagi': ('One gentle tap with a wooden stick on a small porcelain bowl filled with water, natural ceramic ring with a warm short decay, realistic foley recording, quiet room, one note only, no music', 4, False),
    'pungyeong': ('A single small temple wind bell ringing once very softly in still night air, natural metal tone, gentle long decay, realistic field recording, one note only, no music, no wind', 6, False),
    'jal': ('Jaltarang, a single soft note on a porcelain bowl filled with water struck by a thin bamboo stick, real acoustic recording, clear sweet ceramic ring with a long natural decay, quiet room, one note only, no melody', 5, False),
    'yugi': ('A single gentle strike with a wooden mallet on a thick handmade brass rice bowl, real acoustic recording, deep warm hum that slowly fades, quiet wooden room, one note only, no melody', 6, False),
    'bell': ('One single soft strike on the rim of a small porcelain bowl half filled with water, one pure clear warm tone, long gentle decay, close microphone, quiet room, no music, no voice, one note only', 5, False),
}


def call(path, body=None, q=''):
    r = urllib.request.Request(API + path + q, data=json.dumps(body).encode() if body else None, headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(r, timeout=120) as x:
        return x.read(), dict(x.headers)


def one(job):
    name, i = job
    p = f'{OUT}/{name}_{i}.mp3'
    if os.path.exists(p):
        return f'{name}_{i} 있음'
    text, sec, loop = ASK[name]
    body = dict(text=text, duration_seconds=sec, prompt_influence=[0.45, 0.6, 0.35, 0.7][i % 4], model_id='eleven_text_to_sound_v2')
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
    d = json.loads(call('user/subscription')[0])
    print('쓴 크레딧', d['character_count'], '/', d['character_limit'], flush=True)
    jobs = [(n, i) for n in ASK if not ONLY or n in ONLY for i in range(N)]
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(one, jobs):
            print(r, flush=True)
