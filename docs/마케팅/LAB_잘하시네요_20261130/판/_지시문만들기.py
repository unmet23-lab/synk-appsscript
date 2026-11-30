# E54 「한국어 잘하시네요!」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 눈물 · 볼),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(유호님 11-20 — 꽃가루 · 색종이도 점으로 보이니 쓰지 않는다), 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26).
# 자리 셋: 첫날 공항 입국 심사대(심사관 · 줄 선 여행객) → 6개월 밤 포장마차(아주머니) → 2년 카페 탁자(한국 친구). 끝은 같은 카페로 새 여행객이 들어온다.
# 사람은 자리마다 같은 인물로 — 가까운 칸(a3 · b2 · c2)을 먼저 구워 뿌리 그림으로 삼고 넓은 칸에 참고로 넣는다(제작 절차 「사람이 나오는 그림」).
# 참고 그림: 몽글 정본(docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로) 한 장 + 뿌리 그림.
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
AIRPORT = """PLACE: the arrivals immigration hall of a Seoul airport as a felt diorama: a row of small pale-wood immigration booths with low glass panels, soft grey felt floor, a queue of felt travellers with rolling suitcases behind a simple rope line, big bright windows far behind. Absolutely no readable signs, screens or flags (blank plain panels only)."""
AIR_LIGHT = "LIGHT: bright clean daytime light, soft shadows."
OFFICER = """THE OFFICER: a felt Korean immigration officer in his fifties sitting in the booth — short grey hair, small round glasses whose thin frames are matte dark-brown felt-wrapped wire (no shiny metal, no glass glare), a navy-blue felt uniform jacket with plain shoulder boards and a navy cap with no badge or writing, kind round face. He is a felt adult with felt hands."""
TRAVELLERS = """THE QUEUE: five felt travellers of different ages and styles (a student with a backpack, a business woman, an old man in a flat cap, a young couple), each with a plain rolling suitcase."""
STALL = """PLACE: a Korean street-food tent (pojangmacha) at night as a felt diorama: an orange felt tarp roof, a long grey felt counter with a big wide pan of red tteokbokki rice cakes and skewers of folded fish cake in broth — the rice cakes, sauce and fish cake are all MATTE soft felt and wool (no wet shine, no glossy sauce, no realistic food), warm yellow bulbs hanging inside, a dark blue night street with soft blurred shop lights behind."""
AJUMMA = """THE AUNTIE: a felt Korean woman in her fifties running the stall — short dark brown permed hair, rosy cheeks, a red felt apron over a plum cardigan, rolled-up sleeves, a long wooden spatula. She is a felt adult with felt hands."""
CAFE = """PLACE: a cosy small felt café in Seoul: honey-wood tables, a mint-green felt wall, a few potted felt plants, warm afternoon window light, two felt coffee cups on the table. In the background a simple wooden counter with a felt barista and a few felt cups only (no machines, no glass jars). Absolutely no readable menus or signs."""
FRIEND = """THE FRIEND: a felt Korean man in his twenties — short neat black hair, calm sleepy-looking eyes, an oversized light-grey felt hoodie. He is a felt adult with felt hands. His face is calm and deadpan."""
NEWBIE = """THE NEW TRAVELLER: a felt young foreign tourist who just arrived — a big blue backpack, a beanie, a folded plain paper map with no writing, wide excited eyes."""
MONGLE = """MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat proportions exactly: a soft round dome about as wide as it is tall (not a tall bell). At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round. It moves only by hopping, leaning and squashing its whole dome body. Mongle is small: about knee-high to the felt adults."""
SUITCASE = "Beside Mongle stands its own tiny mint-green felt suitcase on little felt wheels with a felt-wrapped matte handle (no shiny metal parts; the suitcase just stands next to it — Mongle has no hands)."
LAYOUT = "LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus wall, ceiling or window) — titles will be added there later."
TAIL = """
Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (no writing on booths, signs, cups, suitcases or clothes). No real brand, no logos. No confetti, no rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""
MG = "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only)."
MG_ROOT = "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) {who} — copy {pron} face, hair, clothes and felt look exactly, and copy the place."

PANELS = {
  # 뿌리 그림 — 사람 얼굴이 크고 정면
  "a3": ([AIRPORT, AIR_LIGHT, OFFICER, MONGLE], MG,
    """CLOSE shot at the booth, camera at Mongle's height looking up a little: THE OFFICER fills the upper middle of the frame, leaning forward over the booth's low glass with a huge delighted smile, his eyebrows raised, clapping his felt hands together in front of his chest, deeply impressed. In the bottom-left foreground, the top of MONGLE's coral dome from behind-side, its bead eyes looking up at him, a soft pink blush on its cheek (its feeling has changed: shy and proud)."""),
  "b2": ([STALL, AJUMMA, MONGLE], MG,
    """VERY CLOSE shot across the counter: THE AUNTIE leans far forward over the steaming pan toward camera, her eyes wide open with surprise and admiration, eyebrows high, her mouth in an amazed little 'o', the wooden spatula paused in mid-air. At the bottom-right edge, the top of MONGLE's coral dome, small. Steam rises softly at the sides but never covers her face."""),
  "c2": ([CAFE, FRIEND, MONGLE], MG,
    """VERY CLOSE shot across the table: THE FRIEND sits facing camera holding a felt coffee cup near his chin with both felt hands, looking straight ahead with a totally flat, calm, deadpan expression — half-lidded eyes, straight mouth, one eyebrow very slightly raised. At the bottom-left edge, out of focus, the back of MONGLE's coral dome across the table."""),
  # 넓은 칸 · 이어지는 칸
  "a1": ([AIRPORT, AIR_LIGHT, OFFICER, TRAVELLERS, MONGLE, SUITCASE], MG_ROOT.format(who="the officer close-up panel", pron="his"),
    """WIDE shot from the side of the hall at a low angle: MONGLE has just reached the front of the queue and stands right in front of THE OFFICER's booth, bowing politely forward — its whole dome tipped toward him, eyes bright. Its tiny suitcase stands beside it. THE OFFICER looks down at Mongle from the booth with a neutral, curious face. Behind Mongle the queue of travellers waits calmly. The booth and the officer are on the right third, Mongle in the lower middle."""),
  "a2": ([AIRPORT, AIR_LIGHT, OFFICER, TRAVELLERS, MONGLE, SUITCASE], MG_ROOT.format(who="the officer close-up panel", pron="his"),
    """WIDE shot from behind the officer's booth, looking out over his shoulder at the queue: in the middle, small MONGLE stands at the booth with its tiny suitcase, eyes wide in surprise. Behind it the WHOLE queue of travellers has burst into a standing ovation — every traveller beams and claps their felt hands high, the old man lifts his flat cap, the student rises on tiptoe — every traveller keeps both feet on the floor. The officer's back and cap are in the near foreground on the right, his felt hands raised clapping too."""),
  # 첫 컷 v1(12-01): 박수 칸이 이미 손을 든 채 시작해 「손을 드는 동작」이 빠지고(32), 할아버지 가방 색이 첫 칸과 달랐다(51).
  # 그래서 박수 직전 — 모두 가만히, 모자는 머리 위, 심사관 손은 심사대 위 — 로 굽고, 줄 선 사람의 옷 · 가방 색은 첫 칸 그림을 그대로 따른다.
  "a2v2": ([AIRPORT, AIR_LIGHT, OFFICER, TRAVELLERS, MONGLE, SUITCASE],
    "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) the officer close-up panel — copy his face, glasses, cap and uniform exactly, (3) the wide queue panel — copy EVERY traveller in the queue exactly: the same people, the same clothes, the same suitcase colours, the same order, and Mongle's mint suitcase.",
    """WIDE shot from behind the officer's booth, looking out over his shoulder at the queue: in the middle, small MONGLE stands at the booth beside its tiny mint suitcase, having just finished its polite bow, eyes bright. Behind it the queue of travellers stands calmly in line, all of them looking at Mongle with surprised, delighted faces — their felt hands still down at their sides or on their suitcase handles, nobody clapping yet; the old man's flat cap is still on his head. The officer's back and cap are in the near foreground on the right, his felt hands resting flat on the booth. Every traveller keeps both feet on the floor."""),
  # 장면 심사 v1(12-01) 답 4 「0~1초 먼 고정 화면이 약하니 인사를 가깝게」 · 첫 컷 v1 「첫 칸 몽글 옆구리에 팔 같은 돌기」 — 첫 칸을 몽글 높이의 가까운 칸으로
  "a1v2": ([AIRPORT, AIR_LIGHT, OFFICER, TRAVELLERS, MONGLE, SUITCASE],
    "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) the officer close-up panel — copy his face, glasses, cap and uniform exactly, (3) the wide queue panel — copy the place, the booth and the queue behind.",
    """MEDIUM-CLOSE shot at Mongle's height, from the side of the booth: MONGLE fills the lower middle of the frame, standing right in front of the booth beside its tiny mint suitcase, its whole dome tipped forward in a polite bow toward the officer, eyes bright and a little nervous, a faint blush. Its sides are smooth and round with nothing sticking out. THE OFFICER sits behind the booth's low glass in the upper right, looking down at Mongle with a curious, neutral face, his felt hands resting on the booth. The queue of travellers waits calmly behind, softly out of focus."""),
  # 장면 심사 v1 · v2(12-01) 답 3 · 4 「칭찬을 들은 몽글의 반응 얼굴이 보고 싶다」 — 칭찬 뒤에 우쭐한 몽글 가까운 칸(위에 Beginner 알약이 떨어진다)
  "a4": ([AIRPORT, AIR_LIGHT, OFFICER, MONGLE],
    "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) the officer close-up panel — copy the place, the booth and the officer (seen softly out of focus behind).",
    """CLOSE shot of MONGLE from the front at its eye level, standing in front of the immigration booth: Mongle fills the middle of the frame, its dome stretched up a little taller with pride, its bead eyes curved into happy proud arcs, a big rosy blush, a small smug proud smile (its feeling has changed: proud and flattered). Its sides are smooth and round with nothing sticking out. Behind it, softly out of focus, the booth and the officer still clapping. Keep the TOP 22% calm (bright ceiling)."""),
  # 12-01: d1 첫 · 둘째 판 모두 공중에 뜬 몽글에서 시작해 옆구리에서 팔이 나왔다 — 의자에 앉은 채 환호하는 그림에서 시작
  "d1v2": ([CAFE, FRIEND, NEWBIE, MONGLE],
    "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) the friend close-up panel — copy his face, hair, hoodie and felt look exactly, (3) the wide café panel — copy the café, the counter, the barista and the new traveller exactly.",
    """WIDE shot of the whole café from a corner, a little above: at the wooden counter on the left, THE NEW TRAVELLER with the big blue backpack bows to the felt barista with a hopeful smile. At the table on the right, MONGLE sits on its chair cushion — its scalloped hem resting flat on the cushion — turned toward the traveller, its dome stretched up tall with excitement, eyes shining, a big open cheering mouth (its feeling has changed: thrilled). Its sides are smooth and round with nothing sticking out. THE FRIEND sits beside the table holding his cup, looking at Mongle with a flat, tired, deadpan face."""),
  "b1": ([STALL, AJUMMA, MONGLE], MG_ROOT.format(who="the auntie close-up panel", pron="her"),
    """WIDE shot from a little outside the tent at the counter's end: MONGLE sits on a small round felt stool at the steel counter, leaning confidently toward THE AUNTIE, eyes bright and proud as if ordering in fluent Korean. THE AUNTIE stands behind the pan of red tteokbokki stirring with the wooden spatula, listening with a neutral face. Warm bulbs, orange tarp, night street behind."""),
  "c1": ([CAFE, FRIEND, MONGLE], MG_ROOT.format(who="the friend close-up panel", pron="his"),
    """MEDIUM shot from the side of the table at table height: on the left MONGLE sits on a cushioned chair, leaning forward toward its friend, chatting with big animated energy, eyes curved in a happy smile, a little blush. On the right THE FRIEND listens holding his coffee cup, calm. Two coffee cups on the honey-wood table, warm window light."""),
  "c3": ([CAFE, MONGLE], MG,
    """CLOSE shot of MONGLE alone on its café chair, camera at its eye level. Keep Mongle's body EXACTLY like the mascot reference: a squat soft dome about as tall as it is wide, its sides falling softly straight down to the scalloped hem (not flared, not wider at the bottom). Its bead eyes have become huge and glistening with happy tears, two small felt tear drops on its cheeks, a big rosy blush, a small wobbly happy smiling mouth (its feeling has changed: deeply moved and happy). Soft warm window light behind, the table edge in the bottom foreground."""),
  "d1": ([CAFE, FRIEND, NEWBIE, MONGLE], MG_ROOT.format(who="the friend close-up panel", pron="his"),
    """WIDE shot of the whole café from a corner, a little above: at the wooden counter on the left, THE NEW TRAVELLER with the big blue backpack bows to the felt barista with a hopeful smile. At the table on the right, MONGLE has sprung up high off its chair in mid-hop, turned toward the traveller, eyes shining, a big open cheering mouth (its feeling has changed: thrilled). THE FRIEND sits beside the table holding his cup, looking at Mongle with a flat, tired, deadpan face."""),
  "d2": ([CAFE, FRIEND, MONGLE], MG_ROOT.format(who="the friend close-up panel", pron="his"),
    """CLOSE two-shot at table height: in the front left, MONGLE sits on its chair cushion — its scalloped hem resting flat on the cushion with no gap, its soft shadow joined to the cushion — cheering toward the off-screen traveller, eyes curved shut in joy, a big open happy mouth, a rosy blush (its feeling has changed: proud and thrilled). Nothing floats in the air around it. Behind it on the right, THE FRIEND slowly turns his deadpan face toward Mongle, half-lidded eyes, straight mouth, coffee cup in hand."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        world, refs, scene = PANELS[n]
        text = HEAD + "\n" + "\n".join(world) + "\n" + LAYOUT + "\n\n" + refs + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print("썼음", n)


if __name__ == "__main__":
    main()
