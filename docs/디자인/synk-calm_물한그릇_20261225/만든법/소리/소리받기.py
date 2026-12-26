# 물 한 그릇의 소리 후보를 받는다(일레븐랩스 효과음, 월정액 안). 음악은 만들지 않는다
#   python -X utf8 소리받기.py <받을 폴더> [이름,이름…] [판 수] [글을 따르는 세기 0~1] [첫 번호]
#   물결은 세기 0.35에서 한 번만 길게 밀려왔다 빠지는 판이 잘 나왔다. 더 세게 따르게 하면 한 판에 물결이 둘씩 든다(2026-12-26)
# 열쇠는 PC의 보안 폴더에서만 읽고 어디에도 적지 않는다
import sys, os, json, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

OUT = sys.argv[1]
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] != '-' else None
N = int(sys.argv[3]) if len(sys.argv) > 3 else 4
HOW = float(sys.argv[4]) if len(sys.argv) > 4 else None
FROM = int(sys.argv[5]) if len(sys.argv) > 5 else 0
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
    # 숨 따라가기: 눈을 감으면 그릇의 물이 물가가 된다. 세찬 바다가 아니라 발치에 닿는 잔물결 하나
    'pado': ('One single small gentle wave at the edge of a calm sea at night, recorded very close to the ground: the water slowly swells in for five seconds, softly slides up over smooth sand and tiny pebbles, then slowly draws back for seven seconds and fades into silence. Natural field recording, intimate, no crashing, no wind, no birds, no voices, no music', 14, False),
    'deul': ('Shallow water slowly gliding up over smooth wet sand toward the microphone, one long soft swelling rush that grows out of silence and gently arrives, very quiet and intimate, close natural field recording at night, no crash, no splash, no wind, no birds, no music', 7, False),
    'nal': ('Shallow water slowly sliding back down through small smooth pebbles after a gentle wave, one long soft receding hush with a few tiny pebbles trickling, fading away into silence, close natural field recording at night, no crash, no wind, no birds, no music', 9, False),
    'ung': ('Sea water slowly breathing in and out of a small rock pool on a calm night, long soft swells that rise and drain away about once every ten seconds, close intimate natural field recording, no crashing, no wind, no birds, no voices, no music', 22, False),
    'gil': ('One extremely slow gentle ocean wave heard from very close to the sand on a calm night. For six seconds the water rises as one long smooth soft whoosh, growing gradually. Then for eight seconds it draws back as one long smooth fading hush over wet sand. Only one wave, slow, seamless, silky, relaxing sleep sound, natural recording, no bubbles, no crash, no splash, no wind, no birds, no music', 15, False),
    'mil': ('A single long slow swell of sea water and soft foam washing up a flat sandy beach, six seconds long, beginning from silence and growing smoothly and gradually to its fullest at the very end, silky continuous wash, relaxing sleep sound, natural recording, no bubbles, no crash, no splash, no wind, no birds, no music', 7, False),
    'ssa': ('A single long slow retreat of sea water and soft foam sliding back down a flat sandy beach, eight seconds long, beginning full and fading smoothly and gradually into complete silence, silky soft fizzing hush, relaxing sleep sound, natural recording, no bubbles, no crash, no wind, no birds, no music', 9, False),
    'bam': ('Night beach with very slow gentle waves on flat sand, each wave takes ten seconds, a long slow smooth rise and then a long slow smooth fall, deep quiet between the waves, close intimate relaxing sleep sound, natural field recording, no crash, no wind, no birds, no voices, no music', 22, False),
    'jan': ('Soft calm ocean swell on a warm still night heard from an open window some distance away, slow warm waves that rise and fall like quiet breathing, one long smooth low whoosh about every ten seconds, never fully silent between waves, velvety, gentle, muffled, deep relaxation sleep sound, no crash, no foam crackle, no bubbles, no splashing, no wind, no birds, no music', 22, False),
    'sum': ('Very gentle ocean waves breathing slowly, each wave swells in smoothly for five seconds and drifts out smoothly for six seconds, soft rounded airy whoosh, warm and close, even and steady, no sharp attack, no crackling foam, no bubbles, no splashing, no crash, no wind, no birds, no music, sleep meditation sound', 22, False),
    'hosu': ('Calm wide sheltered bay at night, long slow soft swells sliding far up over fine flat sand and slowly sinking back, silky smooth hush, very soft and even, no crash, no crackle, no bubbles, no drips, no wind, no birds, no music, relaxing sleep sound', 22, False),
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
    body = dict(text=text, duration_seconds=sec, prompt_influence=[0.45, 0.6, 0.35, 0.7][i % 4] if HOW is None else HOW, model_id='eleven_text_to_sound_v2')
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
    jobs = [(n, i) for n in ASK if not ONLY or n in ONLY for i in range(FROM, FROM + N)]
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(one, jobs):
            print(r, flush=True)
