# 나눈 사진을 작업본 자산으로 옮기고(크기·WebP) 자료 모듈을 만든다.
# 사용: python install.py <작업본 루트>   예) C:/Users/q1212/Documents/SYNK-world-mascots
# 12-17: 튜터가 노야 · 유주 · 몽글로 바뀌었다. 퇴역한 친구(RETIRED)의 칸과 마스코트 이야기 사진은 표와 폴더에서 함께 걷는다.
import hashlib, json, os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = sys.argv[1]
OPEN = os.path.join(REPO, 'experiences/brand-opening')
DEST = os.path.join(OPEN, 'assets/tutor-photos')
TUTORS = ['mongle', 'noya', 'yuzu']
RETIRED = {'kkamong', 'marin', 'marine'}
PLACES = {'onb': 512, 'home': 288, 'life': 288, 'runner': 288, 'rhythm': 288, 'hangul': 288, 'first': 288}
# 계정 사진은 작은 동그라미라 얼굴 쪽으로 잘라 쓴다(칸 비율 x0,y0,x1,y1).
PROFILE = [('mongle', 'mongle-기본', None), ('noya', 'noya', (.06, .0, .96, .90)), ('yuzu', 'yuzu', (.10, .02, .92, .84)), ('default', 'mongle-기본', None)]
log = {'missing': [], 'kept': [], 'removed': []}
# 이번에 굽지 않은 칸은 지금 앱의 판을 그대로 둔다(11-04 — 두 친구만 다시 구웠을 때 몽글 판을 지우지 않게).
OLD = {}
try:
    for line in open(os.path.join(OPEN, 'tutor-photos-data.mjs'), encoding='utf-8'):
        if line.startswith('export const '):
            key, val = line[len('export const '):].split('=', 1)
            OLD[key] = json.loads(val.strip().rstrip(';'))
except FileNotFoundError:
    pass


def drop_retired(table):
    return {k: (drop_retired(v) if isinstance(v, dict) else v) for k, v in (table or {}).items() if k not in RETIRED}


def save(src, dest, size, quality=82, crop=None):
    if not os.path.exists(src):
        log['missing'].append(os.path.relpath(src, ROOT))
        return None
    im = Image.open(src).convert('RGB')
    if crop:
        w, h = im.size
        im = im.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)))
    if max(im.size) > size:
        im.thumbnail((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    im.save(dest, 'WEBP', quality=quality, method=6)
    data = open(dest, 'rb').read()
    rel = os.path.relpath(dest, DEST).replace('\\', '/')
    return f'{rel}?v={hashlib.sha256(data).hexdigest()[:12]}'


tutor = {}
for place, size in PLACES.items():
    for tid in TUTORS:
        d = os.path.join(ROOT, 'cut', f'{place}_{tid}')
        if not os.path.isdir(d):
            log['missing'].append(f'cut/{place}_{tid}')
            continue
        for f in sorted(os.listdir(d)):
            if f.endswith('.png') and not f.startswith('_'):
                emo = f[:-4]
                v = save(os.path.join(d, f), os.path.join(DEST, place, f'{tid}-{emo}.webp'), size)
                if v:
                    tutor.setdefault(place, {}).setdefault(tid, {})[emo] = v

profile = {}
# 몽글 계정 사진은 3D 방의 몽글과 같은 구슬 눈 칸(10-14 유호님 「계정 사진 몽글은 구슬 눈으로」)
for key, cell, crop in PROFILE:
    v = save(os.path.join(ROOT, 'cut/profile', cell + '.png'), os.path.join(DEST, 'profile', key + '.webp'), 256, crop=crop)
    if v:
        profile[key] = v

# 카페 방문 배경은 11-24부터 서하 · 지호 · 태오 사진(cafe/<자리>-people.webp)이고, 생활 이야기 여섯 팩도 사람 사진이다(life-content.mjs PEOPLE_STORY).
life = {'cafe': {}, 'welcome': save(os.path.join(ROOT, 'boards', 'welcome.png'), os.path.join(DEST, 'welcome', 'friends.webp'), 512)}

# 한글 무대 「몽글에게 가르쳐 주기」
teach = {}
for face in ['curious', 'smile']:
    src = os.path.join(ROOT, 'cut/teach_mongle', face + '.png')
    dest = os.path.join(REPO, 'experiences/hangul-stage/assets/brand', f'teach-{face}.webp')
    if os.path.exists(src):
        im = Image.open(src).convert('RGB'); im.thumbnail((320, 320), Image.LANCZOS); im.save(dest, 'WEBP', quality=82, method=6)
        teach[face] = os.path.basename(dest)
    else:
        log['missing'].append(f'cut/teach_mongle/{face}.png')


def keep(new, old, where):
    # new에 없는 칸을 old에서 채운다(파일이 실제로 있는 것만).
    for k, v in (old or {}).items():
        if isinstance(v, dict):
            keep(new.setdefault(k, {}), v, where + '.' + k)
        elif k not in new or new[k] is None:
            if v and os.path.exists(os.path.join(DEST, v.split('?')[0])):
                new[k] = v
                log['kept'].append(where + '.' + k)


keep(tutor, drop_retired(OLD.get('TUTOR_PHOTOS')), 'tutor')
keep(profile, drop_retired(OLD.get('PROFILE_PHOTOS')), 'profile')
keep(life, {k: v for k, v in drop_retired(OLD.get('LIFE_PHOTOS')).items() if k != 'story'}, 'life')


def ordered(table):
    return {k: table[k] for k in [*TUTORS, 'default'] if k in table}


tutor = {p: ordered(tutor[p]) for p in PLACES if p in tutor}
profile = ordered(profile)
js = ('// 자료: tools/world-mascot-photos/install.py가 만든다(손으로 고치지 않는다).\n'
      '// 경로는 brand-opening/assets/tutor-photos/ 기준, ?v=는 파일 sha256 앞 12자리.\n'
      f'export const TUTOR_PHOTOS={json.dumps(tutor, ensure_ascii=False, separators=(",", ":"))};\n'
      f'export const PROFILE_PHOTOS={json.dumps(profile, ensure_ascii=False, separators=(",", ":"))};\n'
      f'export const LIFE_PHOTOS={json.dumps(life, ensure_ascii=False, separators=(",", ":"))};\n')
open(os.path.join(OPEN, 'tutor-photos-data.mjs'), 'w', encoding='utf-8', newline='\n').write(js)


def files(table):
    for v in table.values():
        if isinstance(v, dict):
            yield from files(v)
        elif v:
            yield v.split('?')[0]


# 표에 없는 사진은 폴더에서도 걷는다(공개 사본에 옛 친구 사진이 남지 않게).
live = set(files(tutor)) | set(files(profile)) | set(files(life))
for dp, _, fs in os.walk(DEST):
    for f in fs:
        rel = os.path.relpath(os.path.join(dp, f), DEST).replace('\\', '/')
        if rel not in live:
            os.remove(os.path.join(dp, f)); log['removed'].append(rel)
for dp, ds, fs in os.walk(DEST, topdown=False):
    if not ds and not fs:
        os.rmdir(dp)
total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DEST) for f in fs)
print('튜터 자리', {p: {t: len(v) for t, v in d.items()} for p, d in tutor.items()})
print('계정', list(profile), '카페', life['cafe'], '환영', life['welcome'], '가르치기', teach)
print('크기 MB %.2f' % (total / 1048576), '없음', log['missing'])
print('지난 판 그대로', len(log['kept']), '걷은 사진', len(log['removed']), log['removed'])
