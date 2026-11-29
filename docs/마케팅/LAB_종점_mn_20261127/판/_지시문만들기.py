# M79 「종점이에요」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 눈물),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(유호님 11-20 — 별 들판은 빽빽한 점 대신 은하수 띠 하나와 큰 별 몇 개),
# 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26), 기사님은 뿌리 그림 하나를 모든 칸 얼굴 · 옷 참고로(콧수염 · 모자 — 장부 「먼저」 ⑵),
# 착각 칸은 환한 얼굴, 눈물은 끝 영상통화 칸에서만(「먼저」 ⑴).
# 참고 그림 차례: 기사님 뿌리(판/기사뿌리_*.png) → 몽글 정본(참고/몽글.jpg — docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로) → 엄마(참고/엄마.jpg — LAB_동결건조_20261121 p20).
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
WORLD = """WORLD (same in every panel): late at night on a Korean city bus line. The bus is a felt city bus: inside, rows of navy-blue felt seats, mustard-yellow felt grab poles, a pale cream felt ceiling with warm soft lights, big dark windows. Outside, at the end of the line, a quiet grassy hillside on the edge of the city with one simple wooden bus-stop post and a small felt bench, under a deep navy night sky with ONE broad soft milky-way band of pale felt and a FEW big clear felt stars (no dense specks).
CHARACTERS (keep identical in every panel they appear in):
- THE DRIVER: the needle-felted Korean bus driver in the driver reference image — keep his face, black bead eyes, kind crinkly smile lines, small neat grey felt moustache, short grey hair, navy felt cap with a thin gold band, navy felt vest over a light-blue shirt with a plain dark tie EXACTLY. He has real little felt arms and hands. His face must stay clearly visible.
- MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat soft dome shape. At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands and NO neck, ever. It wears nothing.
LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus ceiling or night sky) — titles will be added there later.
"""
TAIL = """
Only the characters named in this panel, nobody else. Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, route numbers, question marks, speech bubbles, emoji or watermarks anywhere (no writing on the bus, the signs, the stop post, the phone or the walls). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no star-field of tiny dots, no bubbles, no round holes in grab handles — use plain straight felt straps). Keep open bead eyes plain glossy black with no whites.
"""
DR = "the driver reference (his face, moustache, cap, vest and build)"
MG = "the mascot reference (body shape, wool, hem stitch and bead eyes only)"
MO = "the mom reference (a bigger coral felt blob with a plain cream knitted shawl and a tiny felt flower pin — her look only)"

PANELS = {
  "기사뿌리": ("No attached images.",
    """ROOT PORTRAIT of THE DRIVER alone: a needle-felted Korean city-bus driver doll in his fifties, medium close-up from the chest up, facing the camera straight on at eye level, face big and sharp in the centre, sitting in the driver's seat of the felt bus with the big dark windscreen softly blurred behind him. Round friendly face, black bead eyes, kind crinkly smile lines, a small neat grey felt moustache, short grey wool hair under a navy felt cap with a thin gold band (no badge, no letters), navy felt vest over a light-blue felt shirt with a plain dark tie. A gentle closed-mouth smile. Real little felt arms and hands resting on a dark felt steering wheel at the bottom edge."""),
  "z1": (f"Attached images in order: (1) {MG}.",
    """WIDE shot at EYE LEVEL from the aisle, looking across the empty bus at night: MONGLE alone sits on a navy window seat in the middle of the frame, its dome tilted sleepily toward the dark window, eyes closed as two short curved dark stitched lines (asleep), face otherwise at rest (no mouth). Through the big window behind it, soft blurred warm city lights of shops and apartment windows (no readable signs). Rows of empty navy seats, yellow felt poles, warm ceiling lights. Calm, cosy, late-night."""),
  "z2": (f"Attached images in order: (1) {MG}.",
    """CLOSE-UP from slightly BELOW, from the seat in front, looking back at MONGLE: Mongle has slumped deeper — its soft dome now leans fully against the dark window glass, squashed a little where it touches, eyes closed as short curved dark stitched lines, face otherwise at rest. Outside the window it is now much darker: only two or three far-away warm lights, mostly dark night countryside. The seat back in front blurred in the near foreground at the bottom."""),
  "z3": (f"Attached images in order: (1) {DR}, (2) {MG}.",
    """LONG WIDE shot from the BACK of the bus looking forward down the empty aisle: in the near foreground on the left MONGLE has slid down and lies sideways across two navy seats, deeply asleep (eyes closed as curved stitched lines), its dome squashed against the seat cushion. Far down the aisle near the front, THE DRIVER has just stood up from his seat and walks toward the camera along the aisle, small in the frame, cap on. Outside every window: pitch dark night. Ceiling lights warm."""),
  "z4": (f"Attached images in order: (1) {DR}, (2) {MG}.",
    """CLOSE two-shot at a slightly HIGH angle beside the seats: THE DRIVER leans in from the right over the seat, big and close, one hand cupped softly beside his mouth, smiling kindly with crinkly eyes, gently calling the sleeping passenger. In the lower left, the top of MONGLE's sleeping dome on the seat, eyes still closed as curved stitched lines. Warm ceiling light on the driver's face. The driver's face is the clear centre of the image."""),
  "z5": (f"Attached images in order: (1) {MG}.",
    """EXTREME CLOSE-UP of MONGLE's face filling the frame, lying on the navy seat cushion: its two glossy black bead eyes have just popped wide open, big and perfectly round, face otherwise at rest (no mouth). A sliver of the dark window in the top corner."""),
  "z6": (f"Attached images in order: (1) {MG}.",
    """MEDIUM CLOSE shot from INSIDE the bus over Mongle's side, looking out of the big window: MONGLE on the right now sits upright pressed close to the window glass, its face turned three-quarters toward the window and the camera, glowing with joy — eyes curved into happy upside-down arcs, a big open happy felt mouth, soft pink felt blush. Through the window on the left: a wide dark grassy hillside under a deep navy sky with ONE broad soft pale milky-way band and a FEW big clear felt stars — it looks just like the wide Mongolian steppe at night. Bright, hopeful, no tears."""),
  "z7": (f"Attached images in order: (1) {MG}, (2) {DR}.",
    """WIDE shot at LOW grass level outdoors at night: the felt bus stands on the right edge of the frame with its front door open and warm light spilling out onto the grass; MONGLE has bounced out onto the dark grassy hillside in the middle of the frame and is rolling happily on its side in the soft felt grass, eyes curved into happy arcs, big open happy mouth. Above, the deep navy sky with ONE broad soft pale milky-way band and a FEW big felt stars. THE DRIVER stands small in the lit doorway of the bus, one hand on the door frame, watching, puzzled. No tears."""),
  "z8": (f"Attached images in order: (1) {MG}, (2) {DR}.",
    """MEDIUM two-shot at EYE LEVEL beside the open bus door at night: MONGLE (left, near the camera) bounces toward THE DRIVER, beaming with hope — eyes curved into happy arcs, small open smiling mouth, pink blush — as if asking a happy question. THE DRIVER (right) stands on the bottom step of the open door in warm light, looking down at Mongle with a blank, slightly awkward face, one hand scratching the back of his cap. Dark grass and a bit of the milky-way sky behind on the left."""),
  "z9": (f"Attached images in order: (1) {DR}.",
    """CLOSE-UP of THE DRIVER from a slightly LOW angle in the bus doorway, warm door light on his face: a flat, deadpan, slightly sorry face — eyebrows a little raised, mouth a straight line under the grey moustache — one hand pointing his thumb back over his shoulder toward the dark road behind him. Night sky dark blue behind."""),
  "z10": (f"Attached images in order: (1) {MG}.",
    """EXTREME CLOSE-UP of MONGLE's face from a slightly HIGH angle, filling the frame, standing on the dark grass at night: frozen in shock — its two black bead eyes huge and perfectly round, a tiny round open felt mouth, one felt sweat drop on its side, its coral dome stiff. The background is soft dark grass and night, a faint glow of the bus door light from the right."""),
  "z11": (f"Attached images in order: (1) {MG}, (2) {MO}.",
    """MEDIUM shot at EYE LEVEL at the empty bus stop at night: MONGLE sits on the right half of a small wooden felt bench beside a plain wooden bus-stop post (no sign, no writing); on the LEFT half of the bench, leaning upright against the bench back right next to Mongle, stands a BIG felt smartphone (about as tall as Mongle) whose bright screen clearly shows MONGLE'S MOM on a video call — a bigger coral felt blob with the plain cream knitted shawl and tiny felt flower pin, warmly smiling, in a cosy round felt ger home with a small lit window. Her face on the screen is big and easy to see. Mongle looks up at the sky with a soft, touched smile — eyes curved, a small smile — and ONE small felt teardrop on its cheek. Behind and above: dark grassy hills and the deep navy sky with ONE broad soft pale milky-way band and a FEW big felt stars. No city, no buildings, no towers, no skyline. Quiet, warm, a little homesick."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        refs, scene = PANELS[n]
        text = HEAD + "\n" + (WORLD if n != "기사뿌리" else WORLD.split("CHARACTERS")[0]) + "\n" + refs + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print("썼다", n)


if __name__ == "__main__":
    main()
