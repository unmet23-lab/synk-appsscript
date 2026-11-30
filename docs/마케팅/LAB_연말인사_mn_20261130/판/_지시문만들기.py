# M70 「연말에 사장님께 네 마디」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 볼 · 눈물),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(안경 · 도넛 구멍 · 둥근 구멍 없음), 그림 속 글자 · 숫자 없음(달력 · 근무표 · 간판 · 빵 이름표 모두 빈 판 — 숫자는 화면 글로),
# 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26), 사장님은 뿌리 그림 하나를 모든 칸 얼굴 · 옷 참고로(장부 조건 ⑶ — 한 인물),
# 전날 21:00 「알바 첫날」(밤 편의점 · 점장)과 다른 무대 — 12월 31일 밤 동네 빵집, 사장님은 50대 여자 제빵사.
# 반응(감동 · 눈물 · 반전의 반짝이는 눈)은 시작 그림부터 그 표정으로 굽는다(교훈 L24). 사장님을 웃음거리로 가까이 잡지 않는다(P36) — 우는 칸은 따뜻한 감동으로.
# 참고 그림 차례: 사장님 뿌리(판/사장님뿌리_*.png) → 몽글 정본(참고/몽글.jpg — docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로).
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
WORLD = """WORLD (same in every panel): a small cosy Korean neighbourhood bakery, all needle-felt, on New Year's Eve night. A warm-lit wooden felt counter with a chunky felt cash register (drawer open with plain felt coins and plain blank felt notes), a glass display case of felt breads and cream cakes, wooden felt shelves of round felt bread loaves and baguettes behind, a small felt pine garland with tiny warm fairy lights along the shelf edge, a big front window with soft snow falling outside in the dark blue night. Bread shapes are plain loaves, croissants, baguettes and cream cakes only (no doughnuts, no ring shapes).
CHARACTERS (keep identical in every panel they appear in):
- THE OWNER: the needle-felted Korean bakery owner in the owner reference image — keep her round warm face, black bead eyes, soft rosy cheeks, short curly permed dark-brown wool hair, a plain white felt baker's apron (blank, no writing) over a soft sage-green felt cardigan EXACTLY. No glasses, no hat. She has real little felt arms and hands. Her face must stay clearly visible.
- MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat soft dome shape. At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands and NO neck, ever. It wears nothing. Mongle sits ON TOP of the felt counter so its eyes are at the owner's face height.
LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus shelves, garland lights or ceiling) — titles will be added there later.
"""
TAIL = """
Only the characters named in this panel, nobody else. Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, price tags, calendars with digits, clocks with digits, question marks, speech bubbles, emoji or watermarks anywhere (no writing on the shelves, the bread, the cakes, the register, the apron, the window or the walls). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no sprinkles, no glasses, no doughnut holes, no round holes). Keep open bead eyes plain glossy black with no whites.
"""
OW = "the owner reference (her face, hair, apron, cardigan and build)"
MG = "the mascot reference (body shape, wool, hem stitch and bead eyes only)"

PANELS = {
  "사장님뿌리": ("No attached images.",
    """ROOT PORTRAIT of THE OWNER alone: a needle-felted Korean bakery owner doll in her fifties, medium close-up from the chest up, facing the camera straight on at eye level, face big and sharp in the centre, standing behind the felt counter of her bakery at night with the bread shelves and warm garland lights softly blurred behind her. Round warm face, black bead eyes, soft rosy cheeks, short curly permed dark-brown wool hair, a plain white felt baker's apron (no writing) over a soft sage-green felt cardigan. No glasses, no hat. A kind closed-mouth smile. Her little felt hands rest on the counter at the bottom edge."""),
  "y1": (f"Attached images in order: (1) {OW}, (2) {MG}.",
    """WIDE shot at EYE LEVEL from the shop floor near the front window at night, closing time: the whole cosy bakery. THE OWNER stands behind the counter on the right, busy counting plain felt coins from the open register drawer, looking down at them, not at Mongle. MONGLE sits on top of the counter on the left, turned toward her, nervous — eyes wide and round, one small felt sweat drop on its side, face otherwise at rest (no mouth). The display case of felt breads glows below them; snow falls outside the dark window on the far left edge."""),
  "y2": (f"Attached images in order: (1) {MG}, (2) {OW}.",
    """CLOSE shot from a slightly LOW angle on the counter: MONGLE big in the centre bows its whole soft dome deeply forward toward the right, earnest and polite — eyes curved into gentle upside-down arcs, a small sincere felt smile, soft pink felt blush. THE OWNER is behind on the right, slightly out of focus but her face clear, pausing over the register and looking at Mongle. Warm garland lights above."""),
  "y3": (f"Attached images in order: (1) {OW}.",
    """CLOSE shot of THE OWNER at EYE LEVEL from across the counter: she has stopped counting — a few plain felt coins still in one hand — and looks up toward the camera-left with a soft touched surprise: eyebrows lifted, a warm open smile, her other little felt hand resting on her rosy cheek. Bread shelves and garland lights softly blurred behind her."""),
  "y4": (f"Attached images in order: (1) {MG}, (2) {OW}.",
    """MEDIUM two-shot from a slightly HIGH angle over the counter: MONGLE on the left bows its dome very deeply forward toward the owner, eyes closed as two gentle curved stitched lines, a small polite felt smile, blush. THE OWNER on the right, both little felt hands pressed over her heart, moved, her eyes shining and a little wet, a trembling happy smile. The open register and a cream cake in the display case between them."""),
  "y5": (f"Attached images in order: (1) {OW}.",
    """EXTREME CLOSE-UP of THE OWNER's face from a slightly LOW angle, filling the frame: deeply touched — her black bead eyes glistening with two small felt tear drops welling at the corners, eyebrows tilted up in the middle, lips pressed into a wobbly happy smile, rosy cheeks. Warm blurred garland lights behind."""),
  "y6": (f"Attached images in order: (1) {MG}.",
    """CLOSE shot from a LOW angle on the counter top, looking up at MONGLE: its whole dome leans a little forward, earnest and caring — eyes big, round and shining, a small kind open felt mouth as if saying something warm, soft pink felt blush. Behind it, the warm bakery shelves with round felt loaves and the garland lights softly blurred."""),
  "y7": (f"Attached images in order: (1) {OW}, (2) {MG}.",
    """MEDIUM shot at EYE LEVEL from beside the display case: THE OWNER behind the counter cries happy tears — she dabs her eyes with a corner of her white felt apron held in one hand, her other hand pressed to her chest, felt tear drops on both cheeks, a big wobbly grateful smile, her face fully visible above the apron corner. The back of MONGLE's dome is blurred in the lower-left foreground on the counter. Warm light, snow in the window behind."""),
  "y8": (f"Attached images in order: (1) {MG}, (2) {OW}.",
    """MEDIUM shot from the SIDE at counter height: MONGLE on the left in profile bows its dome all the way forward in a very deep polite bow toward the owner, eyes shut as gentle curved stitched lines, determined. THE OWNER on the right, slightly out of focus, still dabbing a happy tear, looking down at Mongle. Felt breads in the display case below."""),
  "y9": (f"Attached images in order: (1) {OW}.",
    """EXTREME CLOSE-UP of THE OWNER from a LOW angle, lit warmly: the tears are suddenly gone — her black bead eyes now bright and sparkling with excitement, eyebrows high, a huge delighted open-mouth grin. With both little felt hands she holds up a plain blank cream felt clipboard (a work schedule with empty blank grid squares only — no letters, no numbers, no dots) right toward the camera, beside her face. Garland lights blurred behind."""),
  "y8o": (f"Attached images in order: (1) {OW}, (2) the reversal start panel to match (same extreme close-up framing from a low angle, same light and background).",
    """EXTREME CLOSE-UP of THE OWNER from a LOW angle, the same framing as attached image 2: she is still crying happy tears — eyes squeezed into wet happy arcs, felt tear drops on both rosy cheeks, a trembling grateful smile — and she dabs one eye with a corner of her white felt apron held up in one little felt hand. Her face stays fully visible. Nothing else in her hands. Garland lights blurred behind."""),
  "y9s": (f"Attached images in order: (1) {OW}, (2) the reversal panel to match (same framing, light and background — but WITHOUT the clipboard).",
    """EXTREME CLOSE-UP of THE OWNER from a LOW angle, lit warmly, the same framing as attached image 2: the tears are suddenly gone — her black bead eyes now bright and sparkling with a sudden idea, eyebrows shooting up, a huge delighted open-mouth grin. Both of her little felt hands are LOW, just at the bottom edge of the frame, as if about to whip something up from under the counter. NOTHING in her hands is visible yet — no clipboard, no paper, no board anywhere in the picture. Garland lights blurred behind."""),
  "y11n": (f"Attached images in order: (1) {OW}, (2) {MG}.",
    """WIDE shot from the SIDE of the counter, near a small felt bread oven, at very early DAWN on New Year's Day inside the bakery: through the window behind, the sky is deep blue just turning pale, with soft snow. THE OWNER behind the counter, bright and full of energy, pulls a tray of fresh golden round felt loaves out of the little felt oven with felt oven mitts, beaming at Mongle. MONGLE sits on the counter in the foreground, very sleepy — its eyes two short droopy curved stitched lines, a tiny felt yawn mouth, a few melting felt snowflakes on top of its dome, its dome slumped. A plain blank cream felt clipboard (empty grid only) hangs on the wall hook behind them. No other people."""),
  "y10": (f"Attached images in order: (1) {MG}.",
    """EXTREME CLOSE-UP of MONGLE's face from a slightly HIGH angle, filling the frame, on the counter: frozen in shock — its two glossy black bead eyes wide open and perfectly round, a small round open felt mouth, two felt sweat drops on its side, its dome stiff. Warm blurred bakery lights behind."""),
  "y11": (f"Attached images in order: (1) {OW}, (2) {MG}.",
    """WIDE shot at EYE LEVEL from across the quiet snowy street at very early DAWN on New Year's Day: deep blue sky just turning pale at the bottom, snow on the ground and on the bakery's little felt awning, the warm-lit bakery door just opening. MONGLE sits in the snow on the doorstep in front, sleepy — eyes as two short droopy curved stitched lines, a little pile of snow on top of its dome, a tiny felt yawn mouth. THE OWNER leans out of the open door above it, beaming, waving cheerfully with one hand and holding a felt tray of fresh round loaves in the other."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        refs, scene = PANELS[n]
        text = HEAD + "\n" + (WORLD if n != "사장님뿌리" else WORLD.split("CHARACTERS")[0]) + "\n" + refs + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print("썼다", n)


if __name__ == "__main__":
    main()
