# E55 「방 · 빵 · 팡」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py  (둘째 판 글: _만들기.py b)
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글 몸 문장을 몽글이 나오는 샷마다 붙인다. tremble · shake · shudder는 쓰지 않는다(흰 떨림 선 — 11-26). 색종이 · 눈송이 없음(빽빽한 점).
# 몽글은 팔이 없다 — 열쇠는 사장님이, 휴지는 친구가 든다. 몽글은 기울기 · 부풀기 · 납작해지기 · 들썩이기로만.
# 굽는 영상 안의 카메라는 고정한다. 앵글은 칸을 바꿔서 움직인다.
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; it moves only by leaning, puffing, squashing and stretching its whole dome, "
         "and the scalloped bottom edge of its felt hem rests flat on the step, ledge or bread with nothing ever showing under it.")
PEOPLE = ("The felt people keep exactly the same faces, hair, clothes and size in every frame, every felt hand keeps its fingers and never melts into another, "
          "and nobody new comes in.")
STILL = "The camera does not move. No confetti, no falling snow, no sparkles flying, no signs, no writing appear anywhere. Nothing is drawn over the picture."

SHOTS = [
  ('s1', 3, 's1', 'tips its dome up toward the bread shelves',
   f"Wide shot of the snowy bakery front from the start frame. ACTION: from 0 to 1.2 s Mongle on the step tips its dome up toward the bread shelves, eyes shining with hunger, and its small felt mouth opens and closes once as if ordering; the baker in the window leans forward a little, listening politely; from 1.2 s to the end the baker nods, smiles and turns his head toward the key board inside. The red balloon floats gently on its string. {PEOPLE} {MBODY} {STILL}"),
  ('s2', 3, 's2', 'holds the big golden room key out over the ledge',
   f"Medium-close shot at the window ledge from the start frame. ACTION: from 0 s to the end the baker, beaming helpfully, holds the big golden room key out over the ledge toward the camera and lays it down gently on the ledge at 1.6 s, then lifts his hand away with a proud little nod. The key stays one single key with its blank wooden tag the whole time. The top of Mongle's dome at the bottom edge stays still. {PEOPLE} {MBODY} {STILL}"),
  ('s3', 3, 's3v3',  # 12-01 그림 검사 「눈 자리가 정본보다 낮다」로 s3v2를 다시 구운 판
   'stares down at the key without moving',
   f"Very close shot of Mongle from the start frame. ACTION: from 0 to 1.5 s Mongle stares down at the key without moving, its bead eyes round and puzzled; from 1.5 s it tilts its whole dome slowly to one side in confusion, and the small felt sweat drop slides a little down its side. MONGLE is alone in this shot; nobody else comes in. The key on the ledge does not move. {MBODY} {STILL}"),
  ('s4', 3, 's4', 'puffs its whole dome up round and blows out hard',
   f"Close side shot from the start frame. ACTION: from 0 to 0.8 s Mongle draws back a little and puffs its whole dome up round and blows out hard toward the balloon, its small round felt mouth pushing out a strong gust; from 0.8 s to the end the red balloon on its string swings far away in the gust and wobbles. Mongle stays on the step. {MBODY} {STILL}"),
  ('s5', 3, 's5', 'stays squashed flat like a soft pancake',
   f"Wide shot from the start frame, right after the balloon burst. ACTION: from 0 s to the end Mongle stays squashed flat like a soft pancake on the snowy step, its eyes squeezed shut, and slowly puffs back up a little at 2.0 s; the baker in the window keeps both felt hands up near his cheeks, startled, then slowly lowers them at 1.8 s; the limp balloon string sways and the two small red scraps stay still on the snow. {PEOPLE} {MBODY} {STILL}"),
  ('s6', 4, 's6', 'holds the single white tissue up in front of Mongle',
   f"Close two-shot on the step from the start frame. ACTION: from 0 s to the end the friend, crouching beside Mongle, holds the single white tissue up in front of Mongle by its top corner and talks kindly, his mouth moving as he explains, nodding once at 1.5 s; Mongle looks at the tissue with round curious eyes and gives one small nod at 2.5 s. The tissue hangs straight down and stays still. {PEOPLE} {MBODY} {STILL}"),
  ('s7', 5, 's7', 'tissue hangs perfectly still the whole time',
   f"Very close shot of Mongle from the start frame. ACTION: from 0 to 0.8 s Mongle firms up its whole dome, standing straight and tense, eyes narrowed in focus; from 0.8 to 2.0 s its small felt mouth opens once, firmly and crisply, then presses shut again — with no puff of air at all; from 2.0 s to the end it stays firm and proud, a light pink of effort on its cheek. The tissue hangs perfectly still the whole time, it does not flutter or swing at all. Only the friend's felt fingers holding the tissue show at the top edge, and they stay still. {MBODY} {STILL}"),
  # 12-01 장면 심사 v1 「넘김 · 2」 답 4 — 「휴지를 든 청년 얼굴」 칸(s7b)을 더하고, 빵이 쏟아져 몽글을 덮는 과정이 한 샷 안에 보이게 빵 더미가 없는 그림(s8v2)부터
  ('s7b', 3, 's7b', 'beams and nods once proudly as he repeats the word',
   f"Close shot of the friend from the start frame. ACTION: from 0 to 0.6 s the friend beams at Mongle with delight; from 0.6 to 2.4 s he says one short word slowly and warmly, his mouth moving clearly, and beams and nods once proudly as he repeats the word; the tissue in his hand hangs straight and perfectly still the whole time. The top of Mongle's dome at the bottom-left edge stays still. {PEOPLE} {MBODY} {STILL}"),
  ('s8', 4, 's8v2', 'tumbles softly down onto the step and piles up around Mongle',
   f"Wide shot of the bakery front from the start frame. ACTION: from 0 to 3.0 s the laughing baker tips the huge wicker basket all the way over the ledge and a big avalanche of felt breads tumbles softly down onto the step and piles up around Mongle, higher and higher, until at 3.0 s only Mongle's upper dome and happy eyes show above the breads; Mongle keeps looking up with eyes wide in joy and a big open happy mouth; the friend steps back laughing. Each bread is one clear separate felt shape and they land and stay. No crumbs, no flying bits. {PEOPLE} {MBODY} {STILL}"),
  ('s9', 3, 's9', 'its eyes curve into blissful arcs and its blush glows',
   f"Close shot of the bread mountain from the start frame. ACTION: from 0 to 1.0 s only the top of Mongle's dome and its eyes peek out of the bread pile, still; from 1.0 s to the end its eyes curve into blissful arcs and its blush glows pinker as it sinks a tiny bit deeper into the soft breads, cosy and happy. The breads stay where they are. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  ('s10', 5, 's10', 'lays the golden room key down beside the sleepy Mongle',
   f"Medium-wide evening shot of the bakery window from the start frame. ACTION: from 0 to 1.5 s Mongle on top of the bread mound lets its heavy eyes droop, very sleepy and full, and its small felt mouth opens in a tiny sleepy murmur; from 1.5 to 3.5 s the baker smiles fondly and lays the golden room key down beside the sleepy Mongle on the bread, then takes his hand away; from 3.5 s to the end Mongle's eyes close slowly into calm sleepy curves. The key stays one single key with its blank wooden tag. {PEOPLE} {MBODY} {STILL}"),
  ('s11', 4, 's11', 'its dome rising and falling slowly with each sleepy breath',
   f"Close evening shot from the start frame. ACTION: from 0 s to the end Mongle sleeps peacefully on the bread mound, its dome rising and falling slowly with each sleepy breath, a tiny content smile; the golden room key with its blank tag rests beside it and does not move. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
]

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes)
B = {
  's1': ('lifts its dome toward the warm bread shelves', 'tips its dome up toward the bread shelves'),
  's2': ('offers the big golden room key across the ledge', 'holds the big golden room key out over the ledge'),
  's3': ('gazes down at the key, frozen', 'stares down at the key without moving'),
  # 12-01 점검표 #29(상태가 바뀌는 순간을 건너뛰지 않는다) — 첫 판은 풍선이 휘청이기만 해 「펑」이 컷 사이에서 일어났다. 둘째 판은 샷 안에서 터지고 몽글이 납작해진다
  's4': ('the red balloon bursts with a pop and vanishes', 'from 0.8 s to the end the red balloon on its string swings far away in the gust and wobbles. Mongle stays on the step.', 'from 0.8 to 1.1 s the red balloon bends away in the gust, and at 1.1 s the red balloon bursts with a pop and vanishes, leaving only its limp cream string and two small red felt scraps falling to the snow; from 1.2 s to the end Mongle is blown backward and squashes down flat like a soft pancake on the step, eyes squeezed shut.'),
  's5': ('lies flattened like a soft pancake', 'stays squashed flat like a soft pancake'),
  's6': ('lifts the single white tissue in front of Mongle', 'holds the single white tissue up in front of Mongle'),
  's7': ('tissue does not move even a little', 'tissue hangs perfectly still the whole time'),
  's7b': ('grins and nods once with pride as he repeats the word', 'beams and nods once proudly as he repeats the word'),
  's8': ('rolls softly down onto the step and heaps up around Mongle', 'tumbles softly down onto the step and piles up around Mongle'),
  's9': ('its eyes melt into blissful arcs and its blush grows pinker', 'its eyes curve into blissful arcs and its blush glows'),
  's10': ('sets the golden room key down beside the sleepy Mongle', 'lays the golden room key down beside the sleepy Mongle'),
  's11': ('its dome gently rising and falling with each sleepy breath', 'its dome rising and falling slowly with each sleepy breath'),
}

LEARN = [
  {'말': '빵 주세요', '한글': '빵 주세요!', '읽기': 'ppang ju-se-yo', '뜻': 'Bread, please!', '초': 3.8, '칸': ['s7', 's7b'], '음성': ['m3', 'f2']},
]

if len(sys.argv) > 1 and sys.argv[1] == 'b':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    ids = sys.argv[2:] or list(B)
    for c in 지['클립']:
        if c['id'] in ids and c['id'] in B:
            new, old, *rest = B[c['id']]
            assert old in c['prompt'], c['id']
            c['prompt'] = c['prompt'].replace(old, rest[0] if rest else new)
            assert new in c['prompt'], c['id']
            계[c['id']]['key'] = new
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('둘째 판(b) 글로 바꿈', ids)
    sys.exit(0)

plan = {'_예산': 140, '_배우는말': LEARN}
for sid, sec, start, key, text in SHOTS:
    assert key in text, sid
    for bad in ('tremble', 'shake', 'shudder'):
        assert bad not in text, (sid, bad)
    plan[sid] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'E55 방 · 빵 · 팡 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[4]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')
