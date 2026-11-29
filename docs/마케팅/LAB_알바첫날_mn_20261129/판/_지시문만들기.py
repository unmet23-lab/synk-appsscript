# M75 「알바 첫날 세 마디」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 볼),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(유호님 11-20 — 안경 · 컵라면 위 · 둥근 구멍 없음), 그림 속 글자 없음(간판 · 상품 · 이름표 모두 빈 판),
# 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26), 점장은 뿌리 그림 하나를 모든 칸 얼굴 · 옷 참고로(장부 조건 ⑵ — 밤 편의점 한 곳 · 한 인물),
# 「다시 한번 말씀해 주세요」는 몽글이 묻는 얼굴로(조건 ⑴ — 판을 점장이 들지 않는다).
# 참고 그림 차례: 점장 뿌리(판/점장뿌리_*.png) → 몽글 정본(참고/몽글.jpg — docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로).
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
WORLD = """WORLD (same in every panel): a small Korean neighbourhood convenience store, all needle-felt. A warm-lit felt counter with a chunky felt cash register and a dark felt hand-held barcode scanner on a short cord, felt shelves of colourful plain felt snack packets and drink bottles (all blank, no writing), a felt coffee machine, a tall glass front door. At night the street outside the glass door is dark blue with soft warm blurred lights; at dawn it is pale pink-and-blue.
CHARACTERS (keep identical in every panel they appear in):
- THE MANAGER: the needle-felted Korean convenience-store manager in the manager reference image — keep his round friendly face, black bead eyes, thick short black felt eyebrows, short neat black wool hair, mustard-yellow felt staff vest over a white felt shirt and a plain blank cream name badge (no letters) EXACTLY. No glasses. He has real little felt arms and hands. His face must stay clearly visible.
- MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat soft dome shape. At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands and NO neck, ever. It wears nothing.
LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus ceiling lights or shelves) — titles will be added there later.
"""
TAIL = """
Only the characters named in this panel, nobody else. Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, price tags, barcodes, question marks, speech bubbles, emoji or watermarks anywhere (no writing on the shelves, the packets, the register, the name badge, the door or the walls). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no glasses, no round holes, no cup tops seen from above). Keep open bead eyes plain glossy black with no whites.
"""
MA = "the manager reference (his face, eyebrows, hair, vest, badge and build)"
MG = "the mascot reference (body shape, wool, hem stitch and bead eyes only)"

PANELS = {
  "점장뿌리": ("No attached images.",
    """ROOT PORTRAIT of THE MANAGER alone: a needle-felted Korean convenience-store manager doll in his forties, medium close-up from the chest up, facing the camera straight on at eye level, face big and sharp in the centre, standing behind the felt counter of the store at night with the shelves softly blurred behind him. Round friendly face, black bead eyes, thick short black felt eyebrows, short neat black wool hair, a mustard-yellow felt staff vest over a white felt shirt, a plain blank cream felt name badge on the vest (no letters). No glasses. A cheerful closed-mouth smile. His little felt hands rest on the counter at the bottom edge."""),
  "a1": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """WIDE shot at EYE LEVEL from the shop floor at night, looking at the counter: MONGLE stands stiffly behind the counter on the left, only its dome showing above the counter top, nervous on its first day — eyes wide and round, one small felt sweat drop on its side, face otherwise at rest (no mouth). THE MANAGER stands behind the counter on the right, cheerful, both hands resting on the counter. Behind them, felt shelves of colourful blank snack packets and a felt coffee machine. On the far left edge the tall glass door with the dark blue night street and soft warm blurred lights."""),
  "a2": (f"Attached images in order: (1) {MG}, (2) {MA}.",
    """CLOSE shot from a slightly LOW angle behind the counter: MONGLE big in the centre bows its whole soft dome deeply forward toward the right, eager and polite — eyes curved into happy upside-down arcs, a small eager felt smile, soft pink felt blush. THE MANAGER is behind on the right, slightly out of focus but his face clear, smiling warmly and looking down at Mongle. Warm store lights above."""),
  "a3": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """MEDIUM two-shot at EYE LEVEL behind the counter at night: THE MANAGER on the right talks very fast and busily — both little felt hands raised mid-gesture, one pointing at the cash register, the other at the shelves, his mouth open mid-word, eyebrows up, full of energy. MONGLE on the left looks up at him, overwhelmed — eyes huge and perfectly round, one felt sweat drop, a tiny wobbly open felt mouth. The register and the dark felt barcode scanner on the counter between them."""),
  "a4": (f"Attached images in order: (1) {MG}.",
    """EXTREME CLOSE-UP of MONGLE's face from a slightly HIGH angle, filling the frame, behind the counter at night: pleading and a bit lost — its two glossy black bead eyes big and round with small worried felt lids tilted down at the outer ends, a small open felt mouth as if asking politely, one felt sweat drop on its side. The background is soft blurred warm store lights and colourful shelves."""),
  "a5": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """MEDIUM shot from the OTHER side, over the back of MONGLE's dome blurred in the lower-left foreground: THE MANAGER faces the camera behind the counter, patient now — he holds up the dark felt barcode scanner in one hand and a plain blank felt snack packet in the other, showing them slowly, with a calm patient smile, mouth half open mid-word. Shelves and the coffee machine behind him."""),
  "a6": (f"Attached images in order: (1) {MG}, (2) {MA}.",
    """CLOSE shot at EYE LEVEL from the side of the counter: MONGLE leans its dome forward toward the right, asking again, apologetic and embarrassed, NOT laughing and NOT smiling — eyes squeezed shut as two short tight stitched lines slanting down toward the outer ends like a wince, small felt brows tilted up in the middle, a small wavy worried felt mouth, pink felt blush, one small felt sweat drop. On the right edge, a blurred bit of the manager's mustard vest and one hand holding the barcode scanner. Warm store light."""),
  "a7": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """WIDE shot from a LOW angle at counter height at night: THE MANAGER in a big exaggerated slow-motion pose behind the counter — he raises the dark felt barcode scanner high above a plain blank felt snack packet in one big slow arc, his mouth wide open in a big slow round shape as if stretching one word very long, eyebrows high, eyes wide. MONGLE beside him on the left, smaller, looks up with a delighted understanding face — eyes curved into happy arcs, small open smile. Shelves behind."""),
  "a8": (f"Attached images in order: (1) {MG}, (2) {MA}.",
    """VERY WIDE shot from a HIGH angle over the whole store at DAWN: pale pink-and-blue morning light pours through the tall glass door on the left; the felt shelves are perfectly neat and full. MONGLE stands proudly in the middle aisle beside a neat tower of stacked plain blank felt snack boxes, glowing — eyes curved into happy arcs, a small proud smile, blush. THE MANAGER is small behind the counter on the right, stretching with a big sleepy yawn."""),
  "a7n": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """WIDE shot from a LOW angle at counter height at night: THE MANAGER in a big exaggerated slow-motion pose behind the counter — he raises the dark felt barcode scanner high above a plain blank felt snack packet lying on the counter, his mouth wide open in a big slow round shape as if stretching one word very long, eyebrows high, eyes wide. MONGLE beside him on the left, smaller, stares up at him blankly, frozen — its two glossy black bead eyes wide open and perfectly round, face at rest with NO mouth, NOT smiling, one small felt sweat drop. Shelves behind."""),
  "a9": (f"Attached images in order: (1) {MG}.",
    """CLOSE shot at EYE LEVEL by the tall glass front door at DAWN: MONGLE stands just inside the open glass door, bowing its dome forward politely toward the counter on the right, eyes curved into happy arcs, a small polite felt smile. Behind it through the glass, the quiet street in pale pink-and-blue morning light. Soft warm store light on its side."""),
  "a10": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """MEDIUM two-shot at EYE LEVEL at DAWN, from beside the door: THE MANAGER behind the counter in the middle distance waves one hand cheerily, mouth open in a happy goodbye, eyes crinkled. MONGLE is in the near foreground on the left by the glass door, seen from behind at three-quarters, its dome turned back toward him. Pale morning light from the door on the left."""),
  "a11": (f"Attached images in order: (1) {MG}.",
    """EXTREME CLOSE-UP of MONGLE's face from a slightly LOW angle at the glass door at DAWN, pale pink morning light rimming its dome from behind: the same pleading face again, by habit — its two glossy black bead eyes big and round with small worried felt lids tilted down at the outer ends, a small open felt mouth as if asking politely, one felt sweat drop. Behind it, the soft blurred pale-blue street through the glass."""),
  "a12": (f"Attached images in order: (1) {MA}, (2) {MG}.",
    """WIDE shot from the doorway at DAWN looking back into the store: THE MANAGER behind the counter in a big exaggerated slow-motion goodbye — both little felt hands raised high in one big slow wave, his mouth wide open in a big slow round shape as if stretching each word very long, eyebrows high. MONGLE small in the near foreground at the bottom, looking back at him from the door, eyes curved into happy arcs, a small smile. Pale pink-and-blue morning light on everything."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        refs, scene = PANELS[n]
        text = HEAD + "\n" + (WORLD if n != "점장뿌리" else WORLD.split("CHARACTERS")[0]) + "\n" + refs + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print("썼다", n)


if __name__ == "__main__":
    main()
