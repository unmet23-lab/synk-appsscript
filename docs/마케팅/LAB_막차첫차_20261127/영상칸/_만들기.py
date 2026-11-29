# E53 「막차 · 첫차」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글 몸 문장을 몽글이 나오는 샷마다 붙인다. tremble · shake · shudder는 쓰지 않는다. 양머리 수건은 몽글 머리 위 모자다(팔다리 아님).
import json
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; it moves only by hopping, leaning and squashing its whole dome, "
         "and when it lands the scalloped bottom edge of its felt hem rests flat on the floor with nothing ever showing under it.")
TOWEL = "The small pale-pink felt sheep-head towel stays on top of Mongle's dome like a hat the whole time and keeps its two round rolled buns."
CROWD = ("The passengers are felt adults in the same apricot-orange felt sauna clothes, each with a pale-pink felt sheep-head towel: their faces, towels and clothes stay exactly the same in every frame; "
         "nobody new comes in.")
STILL = "No signs, no screens, no writing appear anywhere. Nothing is drawn over the picture."

SHOTS = [
  ('e1', 3, 'e1', 'hops down the last three steps in a hurry',
   f"Wide shot of the night subway platform from the start frame. ACTION: from 0 to 1.6 s Mongle hops down the last three steps in a hurry, its eyes wide and a felt sweat drop on its dome; from 1.6 s to the end it lands on the platform and leans hard toward the open train doors on the right. The train stays standing with its doors open the whole time. {MBODY} {STILL}"),
  ('e2', 3, 'e2', 'the glass screen doors slide shut',
   f"Medium shot on the platform from the start frame. ACTION: from 0 to 1.0 s Mongle makes one more big hop toward the open door; from 1.0 to 2.2 s the glass screen doors slide shut right in front of it, and Mongle stays on the platform outside; from 2.2 s to the end Mongle freezes, eyes wide, its small mouth open in dismay. {MBODY} {STILL}"),
  ('e3', 3, 'e3', 'glides away to the right, faster and faster',
   f"Medium shot from behind Mongle on the platform, from the start frame. ACTION: from 0 to 2.4 s behind the closed glass screen doors the silver train with the green stripe glides away to the right, faster and faster, until only the empty dark tunnel wall is left; Mongle stays on the platform the whole time; from 1.2 s to the end its dome slowly slumps lower. {MBODY} {STILL}"),
  ('e4', 4, 'e4', 'sits alone on the long wooden bench',
   f"Wide high shot of the empty night platform from the start frame. ACTION: Mongle sits alone on the long wooden bench; from 0 to 2.0 s its eyes droop lower under little felt lids and its small sad mouth wobbles; from 2.0 s to the end its whole dome sinks a little lower with a slow sigh. The platform stays empty; no train comes. {MBODY} {STILL}"),
  ('e5', 3, 'e5', 'wiggles happily on its felt mat',
   f"Wide shot of the warm jjimjilbang resting hall from the start frame. ACTION: from 0 to 2.0 s Mongle wiggles happily on its felt mat, its eyes curved into happy arcs and a small happy smile, a soft blush; from 2.0 s to the end it settles down cosily. Around it the sauna guests rest and sleep, breathing slowly; nobody gets up. {TOWEL} {MBODY} The guests wear apricot-orange felt sauna clothes and pale-pink sheep-head towels; nobody new comes in. {STILL}"),
  ('e6', 3, 'e6', 'its dome rises and falls slowly',
   f"Extreme close-up of Mongle asleep on its mat from the start frame. ACTION: from 0 to 1.8 s its dome rises and falls slowly as it breathes, eyes closed as short curved stitched lines; at 1.8 s its eyes pop open, big and round, and from 2.0 s to the end its whole dome springs upright, wide awake. {TOWEL} {MBODY} {STILL}"),
  ('e7', 5, 'e7', 'bounces twice on the spot with excitement',
   f"Medium-wide shot of the early-morning platform from the start frame. ACTION: from 0 to 2.0 s Mongle, first in line at the closed glass screen doors, bounces twice on the spot with excitement, eyes bright; from 2.0 s to the end it leans proudly toward the tunnel side and waits, face at rest. The platform stays empty apart from Mongle. {TOWEL} {MBODY} {STILL}"),
  # 11-29 첫 컷 v6: e8은 반쯤 열린 문(안은 빈 좌석) → 다음 칸 활짝 열린 문 · 손님 가득으로 건너뜀(41), e9는 손님이 굳음(26) — e8은 문이 열리며 손님 가득이 드러나게, e9는 앞줄 손님이 움직이게
  ('e8', 3, 'e8', 'the carriage behind them is packed with sleepy passengers',
   f"Close-up from beside Mongle on the platform, from the start frame. ACTION: from 0 to 1.6 s the glass screen doors and the train doors slide fully open, and the carriage behind them is packed with sleepy passengers in apricot-orange felt sauna clothes, each with a pale-pink felt sheep-head towel, who slowly lift their drowsy faces toward Mongle; from 1.2 s to the end Mongle's eyes grow wide and its small mouth drops open in surprise. {TOWEL} {MBODY} {STILL}"),
  # 11-29 07시 회차: 11-27 19:21 이 글(key 「hops forward once over the gap through the open doorway」)은 unmet23 「비정상적인 활동」으로 못 받아 낱말과 key를 바꿨다
  # 11-29 e9r10 · e9r11(「springs forward in one small hop across the gap」 · 「bounces across the gap into the carriage」)은 높이 뛰어 치마 아래 발 같은 돌기가 보였고,
  # 몽글이 문턱에 내려앉아 다음 칸(차 안 바닥)과 이어지지 않았고, 뛰는 동안 손님이 굳었다(첫 컷 v3 「다시」) — 낮고 납작하게 튀어 차 안 깊숙이, 앞줄 손님은 움찔
  ('e9', 3, 'e9', 'yawn widely and lift their heads',
   f"Medium shot from the platform into the open carriage, from the start frame. ACTION: from 0 to 1.0 s the passengers in front yawn widely and lift their heads, rubbing their sleepy eyes, and the whole crowd sways a little as they look at Mongle; from 1.0 to 1.5 s Mongle, seen from behind, floats up off the platform in one low bounce toward the open doorway, its felt hem smooth and clean underneath; from 1.5 s to the end the passengers in front keep blinking and nodding at it. The doors stay open. {CROWD} {TOWEL} {MBODY} {STILL}"),
  ('e9p', 3, 'e9p', 'hops up onto the bench into the gap and settles between them',
   f"Medium close-up inside the carriage at floor level from the start frame. ACTION: from 0 to 0.6 s Mongle, just inside the door, un-squashes after its landing; from 0.6 to 1.4 s the two sleepy passengers on the bench beside the door, eyes still closed, shuffle a little apart, widening the free gap between them; from 1.4 to 2.4 s Mongle hops up onto the bench into the gap and settles between them; from 2.4 s to the end its eyes slowly close as it dozes off with them. The doors stay open. {CROWD} {TOWEL} {MBODY} {STILL}"),
  ('e10', 4, 'e10', 'sway gently together with the moving train',
   f"Wide shot inside the carriage from the start frame. ACTION: from 0 s to the end all the passengers and Mongle sway gently together with the moving train, heads nodding sleepily at the same time; from 1.5 s Mongle's happy arc eyes slowly close into short curved stitched lines as it dozes off, blushing. The doors stay closed. {CROWD} {TOWEL} {MBODY} {STILL}"),
]

plan = {'_예산': 180, '_배우는말': [
  {'말': '막차', '한글': '막차', '읽기': 'mak-cha', '뜻': 'the last train', '초': 3.8, '칸': ['e4'], '음성': ['m3', 'm3b']},
  {'말': '첫차', '한글': '첫차', '읽기': 'cheot-cha', '뜻': 'the first train', '초': 4.0, '칸': ['e7'], '음성': ['m5', 'm5b']},
]}
for sid, sec, start, key, text in SHOTS:
    assert key in text, sid
    plan[sid] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'E53 막차 · 첫차 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[4]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes). python -I -X utf8 _만들기.py b
# e8 a는 1.5초부터 몽글 옆구리에 팔이 나와 못 쓴다 — b는 몽글이 제자리에서 눈 · 입만 바뀌게. e9 a는 손님들이 거의 안 움직였다 — b는 한꺼번에 고개를 돌린다.
import sys
B = {
  'e1': ('landing on the platform with a soft squash', f"Wide shot of the night subway platform from the start frame. ACTION: from 0 to 1.4 s Mongle bounces down the last steps, landing on the platform with a soft squash, eyes wide and a felt sweat drop on its dome; from 1.4 s to the end it hops twice to the right toward the open train doors. The train stays standing with its doors open. {MBODY} {STILL}"),
  'e2': ('stops short and squashes flat', f"Medium shot on the platform from the start frame. ACTION: from 0 to 1.0 s Mongle lands one last hop near the open door; from 1.0 to 2.0 s the glass screen doors slide shut right in front of it; Mongle stops short and squashes flat on the platform, eyes wide, small mouth open in dismay, and stays outside the doors to the end. {MBODY} {STILL}"),
  'e3': ('disappears into the dark tunnel', f"Medium shot from behind Mongle on the platform, from the start frame. ACTION: from 0 to 2.4 s behind the closed glass screen doors the silver train with the green stripe slides away to the right and disappears into the dark tunnel; Mongle stays on the platform the whole time and its dome sinks a little lower. {MBODY} {STILL}"),
  'e4': ('droops lower with a long sigh', f"Wide high shot of the empty night platform from the start frame. ACTION: Mongle sits alone on the long wooden bench; from 0 to 2.4 s it droops lower with a long sigh, its eyes half-closed under little felt lids and its small sad mouth wobbling; from 2.4 s to the end it stays slumped. The platform stays empty. {MBODY} {STILL}"),
  'e5': ('rocks happily side to side on its mat', f"Wide shot of the warm jjimjilbang resting hall from the start frame. ACTION: from 0 to 2.2 s Mongle rocks happily side to side on its mat, eyes curved into happy arcs, a soft blush, a small smile; from 2.2 s it snuggles down. The sauna guests around it sleep peacefully, breathing slowly; nobody gets up. {TOWEL} {MBODY} The guests wear apricot-orange felt sauna clothes and pale-pink sheep-head towels; nobody new comes in. {STILL}"),
  'e6': ('its eyes snap open wide and it pops upright', f"Extreme close-up of Mongle asleep on its mat from the start frame. ACTION: from 0 to 1.6 s it sleeps, its dome rising and falling slowly, eyes as short curved stitched lines; at 1.6 s its eyes snap open wide and it pops upright, round again, wide awake to the end. {TOWEL} {MBODY} {STILL}"),
  'e7': ('hops twice proudly at the front of the line', f"Medium-wide shot of the early-morning platform from the start frame. ACTION: from 0 to 2.2 s Mongle hops twice proudly at the front of the line by the closed glass screen doors, eyes bright; from 2.2 s to the end it stands still facing the doors, face at rest. The platform stays empty apart from Mongle. {TOWEL} {MBODY} {STILL}"),
  'e8': ('a wall of drowsy sauna guests appears behind the opening doors', f"Close-up from beside Mongle on the platform, from the start frame. ACTION: from 0 to 1.6 s the glass screen doors and the train doors glide open and a wall of drowsy sauna guests appears behind the opening doors, all in apricot-orange felt sauna clothes with pale-pink felt sheep-head towels, blinking out at Mongle; from 1.2 s to the end Mongle stays on the spot, only its eyes grow round and its small mouth opens in surprise. {TOWEL} {MBODY} {STILL}"),
  'e9p': ('lean apart from each other in their sleep', f"Medium close-up inside the carriage at floor level from the start frame. ACTION: from 0 to 1.0 s Mongle bounces once on the spot just inside the door, as if it has just landed from a hop; from 1.0 to 2.2 s the two sleeping passengers on the bench beside it lean apart from each other in their sleep, leaving a wider free gap between them; from 2.2 s to the end Mongle looks at the gap with round glossy eyes. The doors stay open. {CROWD} {TOWEL} {MBODY} {STILL}"),
  # 11-29: e9 낮은 튐의 둘째 판 — 손님이 먼저 함께 고개를 돌리고, 몽글은 바닥에 붙은 채 미끄러지듯 한 번 튀어 차 안 깊숙이 앉는다
  'e9': ('stretch their arms and blink at Mongle', f"Medium shot from the platform into the open carriage, from the start frame. ACTION: from 0 to 1.0 s the passengers in front stretch their arms and blink at Mongle, two of them nod sleepily and one yawns, and the crowd behind sways gently; from 1.0 to 1.5 s Mongle, seen from behind, rises off the platform in one low smooth bounce toward the doorway, nothing at all showing under its felt hem; from 1.5 s to the end the passengers in front keep blinking at it. The doors stay open. {CROWD} {TOWEL} {MBODY} {STILL}"),
  'e10': ('heads droop onto their neighbours', f"Wide shot inside the carriage from the start frame. ACTION: from 0 s to the end the passengers and Mongle sway gently together with the train; from 1.2 s several sleepy heads droop onto their neighbours; Mongle snuggles in, its closed eyes curved into content sleeping lines, blushing. The doors stay closed. {CROWD} {TOWEL} {MBODY} {STILL}"),
}
if len(sys.argv) > 1 and sys.argv[1] == 'b':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    for c in 지['클립']:
        if c['id'] in B:
            key, text = B[c['id']]
            assert key in text, c['id']
            c['prompt'] = text
            계[c['id']]['key'] = key
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('둘째 판(b) 글로 바꿈', len(B))
