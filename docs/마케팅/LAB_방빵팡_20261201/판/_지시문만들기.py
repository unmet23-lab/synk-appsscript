# E55 「방 · 빵 · 팡」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 볼),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(꽃가루 · 색종이 · 눈송이도 점으로 보이니 쓰지 않는다), 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26).
# 무대 하나: 눈 쌓인 겨울 아침 골목의 작은 빵집 — 길로 난 큰 판매 창(창턱이 계산대)과 2층의 작은 민박 창. 사장님은 빵집과 위층 민박을 함께 한다.
# 바로 앞 영어 편 E54(12-03)가 카페 탁자 · 계산대 안쪽이라 이 편은 바깥 길에서 창 너머로 산다(조건 ⑶ 「무대를 E54와 다르게」).
# 사람은 둘: 사장님(50대 남자 · 흰 제빵 모자) · 친구(20대 남자 · 니트 모자 · 남색 패딩). 뿌리 그림(bk_root · fr_root)을 먼저 굽고 모든 칸에 참고로 넣는다.
# 참고 그림: 몽글 정본(.tmp/LAB_방빵팡/몽글.jpg — docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로) 한 장 + 뿌리 그림.
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
PLACE = """PLACE: a tiny Korean neighbourhood bakery on a snowy winter morning, as a felt diorama, seen from the little side street outside. The bakery has one big open serving window facing the street; its wide pale-wood window ledge is the counter. Behind the window, warm wooden shelves hold felt breads: long baguettes, round golden loaves, soft milk-bread rolls and croissants (all MATTE felt and wool, no glossy crust, no realistic food). Above the bakery, on the second floor, a small guesthouse window with cream curtains. The street has soft clean snow on the ground and on the window frame, a plain cream-and-mint felt awning with no writing. Absolutely no readable signs, menus or price tags (blank plain boards only). No falling snowflakes in the air."""
LIGHT_AM = "LIGHT: bright soft winter-morning light, warm golden glow from inside the bakery window."
LIGHT_PM = "LIGHT: early evening, the sky deep blue, the bakery window glowing warm yellow from inside, soft lamplight on the snow."
KEYBOARD = """Inside, on the wall beside the bread shelves, a small plain wooden key board with three big old-fashioned room keys hanging from wooden pegs, each key with a large blank pale-wood tag (no numbers, no writing) — the baker also runs the little guesthouse upstairs."""
BALLOON = """One single round red felt balloon (opening-day decoration) is tied with a cream string to the corner post of the serving window, floating at about Mongle's height just beside it."""
BAKER = """THE BAKER: a felt Korean man in his fifties — a round friendly face, rosy cheeks, a small neat grey moustache, a tall white felt baker's hat, a white felt apron over a mustard-yellow knit sweater with rolled-up sleeves. He is a felt adult with felt hands. He stands inside, behind the serving window."""
FRIEND = """THE FRIEND: a felt Korean man in his twenties — short black hair under a soft oatmeal knit beanie, kind bright eyes, a puffy navy-blue felt padded jacket with a cream scarf. He is a felt adult with felt hands."""
MONGLE = """MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat proportions exactly: a soft round dome about as wide as it is tall (not a tall bell). At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round with nothing sticking out. It moves only by hopping, leaning and squashing its whole dome body. Mongle is small: its dome reaches just above the window ledge when it stands on the step outside."""
TISSUE = """THE TISSUE: one single thin white tissue, held by THE FRIEND pinched at its top corner between finger and thumb, hanging straight down a hand's width in front of Mongle's face."""
LAYOUT = "LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus sky, awning or wall) — titles will be added there later."
TAIL = """
Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (no writing on signs, tags, bags, boxes or clothes). No real brand, no logos. No confetti, no falling snow, no rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no sesame seeds, no perforated panels, no bubbles, no key rings). Keep open bead eyes plain glossy black with no whites."""
MG = "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only)."


def refs(*who):
    s = "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only)"
    for i, w in enumerate(who, start=2):
        s += f", ({i}) {w}"
    return s + "."


BK = "the baker close-up panel — copy his face, moustache, hat, apron, sweater and felt look exactly, and copy the bakery"
FR = "the friend close-up panel — copy his face, beanie, padded jacket, scarf and felt look exactly"

PANELS = {
  # 뿌리 그림 — 사람 얼굴이 크고 정면
  "bk_root": ([PLACE, LIGHT_AM, KEYBOARD, BAKER], MG,
    """CLOSE portrait of THE BAKER alone, camera at his face height, straight in front of the serving window: he leans his forearms on the window ledge and smiles warmly at the viewer, eyes friendly and open. Behind him the warm bread shelves and the little key board. Snow on the window frame in the foreground edges. No other characters."""),
  "fr_root": ([PLACE, LIGHT_AM, FRIEND], MG,
    """CLOSE portrait of THE FRIEND alone on the snowy street in front of the bakery, camera at his face height, facing the viewer: a gentle, encouraging, slightly amused smile, eyes bright. The warm bakery window softly out of focus behind him. No other characters."""),
  # 칸 1 — 넓게: 빵을 보며 「방 주세요!」
  "s1": ([PLACE, LIGHT_AM, BAKER, BALLOON, MONGLE], refs(BK),
    """WIDE shot from across the little street, camera low at Mongle's height: the whole bakery front with its glowing serving window fills the upper middle. MONGLE stands on the snowy step right below the window in the lower middle, its dome tipped up toward the bread shelves, eyes shining with hunger, a small open speaking mouth (it is ordering, a little nervous). THE BAKER leans in the window above with a polite listening face. The red balloon floats on its string beside the window post on the right."""),
  # 칸 2 — 가깝게: 사장님이 방 열쇠를 내민다
  "s2": ([PLACE, LIGHT_AM, KEYBOARD, BAKER], refs(BK),
    """MEDIUM-CLOSE shot from just outside the window, camera at ledge height: THE BAKER, beaming helpfully, holds out one big old-fashioned room key with its large blank pale-wood tag toward the camera across the window ledge in his felt hand — the key is big and clear in the front middle of the frame. Behind him the key board now has an empty peg where that key hung, and the warm bread shelves. At the bottom edge, just the very top of MONGLE's coral dome, small."""),
  # 칸 3 — 아주 가깝게: 열쇠를 내려다보는 몽글
  "s3": ([PLACE, LIGHT_AM, MONGLE], MG,
    """VERY CLOSE shot of MONGLE's face from the front, camera at its eye level just above the window ledge: the big room key with its blank wooden tag lies on the ledge in the front bottom of the frame, softly in focus. Mongle stares down at the key, its bead eyes very round and puzzled, one small felt sweat drop on the side of its dome, a tiny flat confused mouth (its feeling has changed: confused). Its sides are smooth and round. The warm window glow behind."""),
  # 칸 4 — 가깝게: 볼을 부풀려 세게 「팡 주세요!!」
  "s4": ([PLACE, LIGHT_AM, BALLOON, MONGLE], refs(BK),
    """CLOSE side shot at Mongle's height beside the serving window: MONGLE on the left faces right, its whole dome puffed up round and tight with effort, eyes squeezed into determined arcs, a small round pursed mouth blowing out hard (its feeling has changed: trying really hard). Just in front of its mouth on the right, the red balloon on its string bends away in the gust. The bakery window and THE BAKER's apron are softly out of focus behind."""),
  # 칸 5 — 넓게: 풍선이 터진 뒤 — 납작해진 몽글, 기운 제빵 모자
  "s5": ([PLACE, LIGHT_AM, BAKER, MONGLE], refs(BK),
    """WIDE shot from slightly above the step: the red balloon is gone — only its limp cream string hangs from the window post with two small torn red felt scraps on the snow. MONGLE is squashed flat like a soft pancake on the snowy step, its dome pressed wide and low, eyes squeezed shut into two short curved lines, a dazed wavy mouth (its feeling has changed: stunned). Its sides are smooth. THE BAKER in the window jumps back startled, eyes wide, his tall white hat knocked crooked, both felt hands up near his cheeks."""),
  # 칸 6 — 가깝게: 친구가 휴지 한 장을 몽글 앞에 든다
  "s6": ([PLACE, LIGHT_AM, FRIEND, TISSUE, MONGLE], refs(FR),
    """CLOSE two-shot on the step outside the window, camera at Mongle's height: THE FRIEND crouches down on the right beside MONGLE (back to its normal round dome shape), looking at Mongle with a kind teaching smile, and holds THE TISSUE up in front of Mongle's face. Mongle on the left looks at the tissue, eyes round and curious, no mouth. The tissue hangs straight and still. The bakery window glows softly behind."""),
  # 칸 7 — 아주 가깝게: 입을 꽉 다문 몽글 — 휴지가 꼼짝 않는다
  "s7": ([PLACE, LIGHT_AM, TISSUE, MONGLE], refs(FR),
    """VERY CLOSE shot of MONGLE in three-quarter view, camera at its eye level: Mongle's dome stands firm and tall (NOT puffed, NOT inflated — its sides are straight and tense), its bead eyes narrowed in strong focus, a small mouth pressed tightly shut in a firm straight line, a light pink of effort on its cheek (its feeling has changed: focused and tense). THE TISSUE hangs perfectly straight and still a hand's width in front of its mouth, held from the top edge of the frame by THE FRIEND's felt fingers (only his fingers and navy cuff show). Warm bakery glow softly behind."""),
  # 칸 8 — 넓게: 반전 — 빵이 산처럼 쏟아진다
  "s8": ([PLACE, LIGHT_AM, BAKER, FRIEND, MONGLE], refs(BK, FR),
    """WIDE shot from across the street, camera low: THE BAKER, laughing with delight, tips a huge wicker basket over the serving window ledge, and a big cascade of felt breads — baguettes, round loaves, rolls, croissants — tumbles down over the ledge onto the snowy step, already piled high around MONGLE so only its upper dome shows, its eyes curved into joyful arcs, a big open happy mouth (its feeling has changed: overjoyed). THE FRIEND stands to the left, stepping back with a surprised laughing face. Every bread is a clear separate felt shape (no tiny crumbs)."""),
  # 칸 9 — 가깝게: 빵 산 속에서 눈만 내민 몽글
  "s9": ([PLACE, LIGHT_AM, MONGLE], MG,
    """CLOSE shot at Mongle's height: a big soft mountain of felt breads fills the lower two thirds of the frame. From the middle of the pile, only the top of MONGLE's coral dome and its two bead eyes peek out, eyes curved in blissful happy arcs, rosy blush on its cheeks (its feeling has changed: blissfully happy). A baguette leans across the front. The bakery window glows softly behind."""),
  # 칸 10 — 끝 새 사건: 저녁, 빵 산 위 졸린 몽글 「방 주세요…」 — 사장님이 열쇠를 살며시 얹는다
  "s10": ([PLACE, LIGHT_PM, KEYBOARD, BAKER, MONGLE], refs(BK),
    """MEDIUM-WIDE shot from the street at ledge height, the same bakery in the evening: a smaller, neat mound of felt breads now sits on the window ledge, and MONGLE lies on top of the mound — its dome a little rounder and fuller after eating, eyes heavy and half-closed into sleepy curves, a tiny sleepy yawning mouth (its feeling has changed: full and sleepy). THE BAKER leans out of the window with a soft fond smile and gently lays the big room key with its blank wooden tag on the bread right beside Mongle. The second-floor guesthouse window above glows warm. Its sides are smooth and round."""),
  # 12-01 s3 첫 판은 열쇠가 회색 펠트라 s2(금색 열쇠 · 빈 나무 꼬리표)와 이어지지 않았다 — s2를 참고로 같은 열쇠
  "s3v2": ([PLACE, LIGHT_AM, MONGLE],
    refs("the key panel — copy the big golden room key and its blank pale-wood tag exactly, and copy the bakery window"),
    """VERY CLOSE shot of MONGLE's face from the front, camera at its eye level just above the window ledge: the same big golden room key with its blank pale-wood tag (exactly as in the key panel) lies on the ledge in the front bottom of the frame, softly in focus. Mongle stares down at the key, its bead eyes very round and puzzled and set high on its dome exactly as in the mascot reference (in the upper third of its body, not the middle), one small felt sweat drop on the side of its dome, a tiny flat confused mouth (its feeling has changed: confused). Its sides are smooth and round. The warm window glow and bread shelves behind."""),
  # 12-01 장면 심사 v1 「넘김 · 2」 — 답 4 「청년이 말할 때 손과 빈 종이 대신 청년 얼굴을」 · 「빵이 쏟아져 인형이 파묻히는 순간을 화면 안에서」
  # s7b: 휴지를 든 친구 얼굴 가까이 — 「바로 그거야!」 하며 천천히 따라 말한다. 몽글 머리 끝이 아래 가장자리에
  "s7b": ([PLACE, LIGHT_AM, FRIEND, TISSUE, MONGLE], refs(FR),
    """CLOSE shot of THE FRIEND's face at his crouching height, camera just beside Mongle: the friend fills the upper middle of the frame, beaming with delight and pride as if saying "that's it!", eyebrows up, eyes bright, mouth open mid-word. He still holds THE TISSUE by its top corner in front of him with one felt hand, the tissue hanging perfectly straight and still in the right half of the frame. At the bottom-left edge, the top of MONGLE's coral dome, small and soft. The bakery window glows softly out of focus behind."""),
  # s8v2: 빵이 쏟아지기 시작하는 때 — 몽글 둘레에 아직 빵 더미가 없고, 바구니에서 첫 빵이 막 떨어진다(샷 안에서 쏟아져 덮이게)
  "s8v2": ([PLACE, LIGHT_AM, BAKER, FRIEND, MONGLE],
    refs(BK, FR, "the bread avalanche panel — copy the place, the big wicker basket, the breads and everyone's look exactly"),
    """WIDE shot from across the street, camera low: THE BAKER, laughing with delight, has just started to tip a huge wicker basket full of felt breads over the serving window ledge — the first three breads (a baguette, a round loaf, a croissant) are just sliding off the rim in mid-air. Below the ledge on the snowy step, MONGLE stands alone with NO bread around it yet, looking straight up at the basket with eyes wide open in joyful surprise and a big open happy mouth (its feeling has changed: amazed and overjoyed). THE FRIEND stands to the left, one step back, laughing, still holding the tissue. Every bread is a clear separate felt shape (no tiny crumbs)."""),
  # 12-01 장면 심사 v2 「넘김 · 2 — 빵이 3.8초에야 온다」 · 첫 컷 v2 「다시」(#29 몽글이 웃기 시작하는 순간을 건너뜀 · #32 친구가 앉았다 서 있음 · #41 휴지가 작아짐)
  # s8v3: 친구는 s6처럼 쪼그려 앉아 휴지를 그대로 들고, 몽글은 아직 단단한 얼굴, 사장님이 바구니를 막 기울이는 순간 — 샷 안에서 놀람 → 기쁨, 빵이 덮는다
  "s8v3": ([PLACE, LIGHT_AM, BAKER, FRIEND, TISSUE, MONGLE],
    refs(BK, "the tissue panel — copy the friend crouching on the right with the tissue, Mongle's place on the step and the camera exactly", "the bread avalanche panel — copy the big wicker basket and the breads exactly"),
    """WIDE shot from the street, camera low at Mongle's height, the same framing as the tissue panel but wide enough to show the whole serving window: on the snowy step MONGLE stands firm and tall in the lower middle, its tense focused face looking straight ahead (eyes narrowed, mouth pressed shut in a firm line — it has just said its word). THE FRIEND still crouches on the right beside Mongle, exactly as in the tissue panel, holding THE TISSUE hanging straight and still in front of Mongle, his face just starting to light up. Above them in the window, THE BAKER, beaming, has just lifted a huge wicker basket full of felt breads onto the ledge and tipped it a little — the first baguette is just sliding over the rim. No bread on the step yet. Every bread is a clear separate felt shape (no tiny crumbs)."""),
  # 12-02 첫 컷 v3 「다시」 — s9에서 빵 너머로 눈만 보여 몽글이 천천히 다시 말하는 입이 안 보였다(#26 · 눈 모양도 그대로). 얼굴 전체와 말하는 입이 빵 위로 보이게
  "s9v2": ([PLACE, LIGHT_AM, MONGLE],
    refs("the bread avalanche panel — copy the felt breads, their colours and shapes, and the warm bakery window exactly"),
    """CLOSE shot at Mongle's eye level, a step closer than the bread avalanche panel: a big soft heap of felt breads fills the lower third of the frame and rises around MONGLE, who sits snugly in the middle of the heap so its WHOLE face shows clearly above the breads — its two bead eyes set high on its dome exactly as in the mascot reference, softly curved in happy arcs, a rosy blush on both cheeks, and a small open happy mouth in the middle of saying a word (its feeling has changed: blissfully happy). A baguette, two round loaves and a croissant lean against its smooth round sides. The bakery window glows warm and soft out of focus behind."""),
  # 12-02 장면 심사 v3(Opus 「멈춤 · 3」 답 4)와 첫 컷 v3 흠 #33이 같이 짚음 — 빵이 쏟아질 때 몽글 얼굴이 바뀌는 순간이 넓은 샷에 작다. 넓은 샷 뒤에 몽글 얼굴 가까이
  "s8b": ([PLACE, LIGHT_AM, BAKER, MONGLE],
    refs("the focus panel — copy Mongle's tense focused face (narrowed bead eyes, mouth pressed shut) and its coral wool exactly", "the bread avalanche panel — copy the felt breads, the wicker basket and the bakery exactly"),
    """CLOSE shot of MONGLE at its eye level on the snowy step, Mongle filling the lower middle of the frame: its face is still tense and focused exactly as in the focus panel (narrowed glossy black bead eyes with NO whites, mouth pressed shut in a firm line) — it has not noticed yet. Above it, out of focus at the top of the frame, THE BAKER's two felt hands and mustard sleeves hold the big wicker basket tipped over the window ledge (the basket rests on the ledge, firmly held — it is not floating), and the first felt breads (a croissant, a round roll, a baguette) are tumbling down in mid-air toward Mongle; two breads have already landed on the step beside it. Its sides are smooth and round. Every bread is a clear separate felt shape (no tiny crumbs)."""),
  # 12-02 첫 컷 v3b 「다시」 — s8b에서 친구가 든 휴지가 사라짐(#41), s8b → s9 사이 빵 배치가 한꺼번에 바뀜(#39). s8b와 s9를 한 샷으로 합치고 친구 손과 휴지를 오른쪽 끝에 둔다
  "s8c": ([PLACE, LIGHT_AM, BAKER, FRIEND, TISSUE, MONGLE],
    refs("the falling-bread panel — copy this exact frame: the camera, Mongle's tense face and place, the baker's hands tipping the basket and the falling breads", "the focus panel — copy the friend's felt fingers, navy cuff and the single white tissue exactly"),
    """The same CLOSE shot as the falling-bread panel, camera at Mongle's eye level on the snowy step: MONGLE in the lower middle with its tense focused face (narrowed glossy black bead eyes with NO whites, mouth pressed shut in a firm line). Above it, out of focus at the top of the frame, THE BAKER's two felt hands and mustard sleeves hold the big wicker basket tipped over the window ledge, and the first felt breads (a croissant, a round roll, a baguette) tumble down in mid-air toward Mongle; two breads have already landed on the step beside it. At the RIGHT EDGE of the frame, THE FRIEND (crouching just out of frame) still holds THE TISSUE: only his felt fingers, navy cuff and the single white tissue hanging straight and still show at the right edge, beside Mongle. Its sides are smooth and round. Every bread is a clear separate felt shape (no tiny crumbs)."""),
  # 끝 칸 — s10 다음, 같은 저녁: 열쇠를 곁에 두고 빵 위에서 잠든 몽글을 가까이
  "s11": ([PLACE, LIGHT_PM, MONGLE],
    refs("the evening panel — copy the evening light, the bread mound on the ledge, the golden room key with its blank tag, and Mongle's place on top exactly"),
    """CLOSE shot at the window ledge in the evening, camera at Mongle's eye level: MONGLE sleeps peacefully on top of the soft mound of felt breads, its bead eyes closed into calm sleepy curves, a soft rosy blush, a tiny content smile (its feeling has changed: happily asleep). The golden room key with its blank pale-wood tag rests on the bread right beside it. Warm yellow light from inside the bakery, deep blue evening behind. No other characters. Its sides are smooth and round."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        world, ref, scene = PANELS[n]
        text = HEAD + "\n" + "\n".join(world) + "\n" + LAYOUT + "\n\n" + ref + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print(n)


if __name__ == "__main__":
    main()
