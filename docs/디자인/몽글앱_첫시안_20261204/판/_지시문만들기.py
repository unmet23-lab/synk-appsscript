# -*- coding: utf-8 -*-
"""몽글 초보 앱 첫 시안의 그림 지시문을 짓는다(2026-12-04).

    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/판/_지시문만들기.py

참고 그림(커밋하지 않음 — 굽는 세션의 스크래치에 만든다):
  (1) 몽글 정본 docs/캐릭터/정본_4K/몽글_본체.png를 흰 바탕 1024 jpg로 줄인 것
  (2) 결 참고: LAB 방빵팡 s10(docs/마케팅/LAB_방빵팡_20261201/판/s10_173106.png) — 펠트 미니어처의 결 · 렌즈 · 빛만
굽기: node tools/그림굽기.js docs/디자인/몽글앱_첫시안_20261204 판/<이름>.txt <이름> <참고1> <참고2>
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one still for a Korean-learning phone app that lives in the same world as our short videos: a needle-felt miniature diorama photographed with a macro lens, {shape}, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults who are about to move to Korea)."""

MONGLE = """MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat proportions exactly: a soft round dome about as wide as it is tall (not a tall bell). At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round. It moves only by hopping, leaning and squashing its whole dome body."""

REFS = "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) a still from our short videos — match ONLY its needle-felt miniature craft, wool textures, macro lens and warm lighting quality; do not copy its place, objects, food or characters."

TAIL_NO_TEXT = """Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, clocks with digits, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every sign, window, board and tag is blank). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""

TAIL_SIGN = """Everything is needle-felt and wool craft, no glossy realistic surfaces. The ONLY writing anywhere in the image is the two Korean syllables 가방 on the bag shop sign — no other text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every other sign, window and board is blank). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""

TAIL_STREET = """Everything is needle-felt and wool craft, no glossy realistic surfaces. The ONLY writing anywhere in the image is the seven short Korean words on the seven shop signs listed above — 가방, 빵, 꽃, 커피, 라면, 책, 학교 — each spelled exactly, in big chunky cream or white felt letters that fill its sign. No other text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every other board, window and tag is blank). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""

PORTRAIT = "portrait 2:3"
SQUARE = "square 1:1"

PANELS = {
    # 오늘의 장면(1일째) — 간판 「가방」의 「가」만 또렷해지는 자리. 간판은 정면 · 평평 · 크게(글자 자리를 재서 흐림을 벗긴다).
    "day1": (PORTRAIT, TAIL_SIGN, """PLACE: a quiet Seoul side street at seven in the morning in early spring. On the left, a small felt bus stop: a wooden-and-glass shelter with a long plain wooden bench. Behind it, a tiny bag shop with a few felt bags in its window.
LIGHT: soft early-morning sun, pale blue sky, long gentle shadows, a little morning haze.
SIGN: above the bag shop window hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, wide margins around it. On the board, exactly two large Korean Hangul syllables made of thick cream felt: 가방 (the Korean word for 'bag'). Spell them exactly — first 가, then 방 — same size, side by side, nothing else on the board. The board itself is deep navy felt.
SCENE: MONGLE stands on the pavement next to the bench, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round — the feeling of trying to read a word it cannot read yet.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there."""),

    # 첫 화면 — 새벽에 막 도착한 몽글이 오늘 읽을 첫 간판 「가방」을 올려다본다. 위 24%는 앱 이름 자리.
    # (3판 미학 맹검이 두 회차 연달아 「장면 안에 읽을 한글이 없다」로 기각해 간판을 장면 안에 굽는다. 12-04)
    "title": (PORTRAIT, TAIL_SIGN, """PLACE: a quiet Seoul side street at dawn, seen from pavement height looking down the street. On the RIGHT side of the image, close to the camera, a tiny felt bag shop with its shutter half open and a few felt bags in its window. Above its window hangs one big flat felt signboard facing the camera straight on (not tilted), fully visible and in sharp focus: a deep navy felt board with exactly two large Korean Hangul syllables made of thick cream felt: 가방 (the Korean word for 'bag'). Spell them exactly — first 가, then 방 — same size, side by side, nothing else on the board. Farther down the street: low felt shops with blank signs, one street lamp still glowing, a felt bus stop shelter, a small felt city bus with its headlights on, and the small silhouette of a tower on a hill in the distant mist.
LIGHT: first pink-and-gold dawn light, soft mist, the sky slowly brightening; the sign catches the first warm light.
SCENE: MONGLE in the lower LEFT foreground, a small coral wool dome standing beside a tiny olive-green felt suitcase with a blank cream luggage tag (the suitcase stands on Mongle's left, a little in front of it) — it has just arrived. Mongle looks up at the 가방 sign, eyes bright, leaning back a little — curious and excited.
LAYOUT: keep the TOP 24% of the image calm and plain (soft dawn sky) — the app name will sit there; the sign hangs just below that, in the upper right. Keep the BOTTOM 14% calm (soft out-of-focus pavement)."""),

    # 일주일 길 — 아래(가방 가게)에서 위(학교)로 오르는 동네 한 판. 판 「나」의 바탕. 하루에 간판 하나씩, 간판 글은 장면에 굽는다(12-04 같은 까닭).
    "street": (PORTRAIT, TAIL_STREET, """PLACE: a whole little needle-felt neighbourhood of Seoul built like a miniature model on a table, seen from a high three-quarter angle. One gently winding street climbs from the bottom of the image to the top. Along it, alternating left and right, from bottom to top, sit seven tiny places, each clearly separate and easy to tell apart, each with one flat felt sign facing the camera with one short Korean word in big chunky felt letters:
(1) at the very bottom, a bag shop next to a bus stop with a bench — sign 가방 (deep navy board, cream letters);
(2) a bakery with bread in the window — sign 빵;
(3) a flower shop with felt flowers outside — sign 꽃;
(4) a small café — sign 커피;
(5) a ramen shop with a steaming bowl in the window — sign 라면;
(6) a bookshop with stacked books — sign 책;
(7) at the very top, a school gate with a big tree — sign 학교.
Each sign is big enough to read at a glance, and every word is spelled exactly as written here.
LIGHT: early-morning light at the bottom of the street turning gradually into warm evening light at the top.
SCENE: MONGLE is a tiny coral wool dome standing at the bus stop at the very bottom, looking up the street.
LAYOUT: the street fills the whole image from bottom to top; keep the seven places spread evenly so each one can be tapped; keep the top-left corner (about 45% wide and 12% tall) calm for a small title card."""),

    # 몽글 도와주기 — 가방을 사려다 메모에 「나방」이라고 써서 가게에 나방이 나타났다(1판의 갸웃 · 별 눈은 12-04 시험관 셋이 모두 「어린이 앱 같다」고 짚어 뺐다).
    # 4판 미학 맹검: 둥근 날개가 먼저 보여 장식용 나비로 읽혔다 → 나방의 실루엣(통통한 털 몸통, 깃털 더듬이, 뒤로 접힌 세모 날개)으로 다시 굽는다(12-04).
    "moth": (SQUARE, TAIL_NO_TEXT, """PLACE: inside the tiny felt bag shop next to the bus stop: a small wooden counter in front, shelves of little felt bags softly out of focus behind.
LIGHT: soft morning light from the shop window.
SCENE: MONGLE in close-up, centred, filling about half of the frame, standing on the counter with its whole dome leaning back in surprise, eyes round. Right in front of Mongle, at its eye level, hovers one small needle-felted MOTH that reads instantly as a moth and NOT as a butterfly: a plump, fuzzy, woolly body; two small feathery antennae shaped like tiny ferns; dusty grey-brown wings that are pointed and swept back into a low triangle like a little arrowhead (NOT round, NOT rounded lobes, NOT colourful). The wings are plain, with NO spots, NO eye-spots, NO stripes and NO patterns. Mongle stares at the moth, baffled, as if it had asked the shop for something else. A small blank cream paper note lies on the counter in front of Mongle.
LAYOUT: leave calm space all around Mongle and the moth."""),

    # 몽글 도와주기 — 메모를 「가방」으로 고쳐 가방을 받았다. 기쁨은 눈을 바꾸지 않고 몸으로만.
    "gotbag": (SQUARE, TAIL_NO_TEXT, """PLACE: the same tiny felt bag shop: a small wooden counter in front, shelves of little felt bags softly out of focus behind.
LIGHT: bright, warm morning light from the shop window.
SCENE: MONGLE in close-up, centred, filling about half of the frame, caught in a small happy hop on the counter, its dome squashed a little wider. Right beside Mongle stands one small new felt shoulder bag in mustard-yellow wool with a plain strap (Mongle has no arms, so the bag simply stands next to it). Mongle keeps its normal plain glossy black bead eyes, open and round — NOT stars, NOT hearts, NOT closed, and no mouth. The joy shows only in the hop and the squash. A small blank cream paper note lies on the counter.
LAYOUT: leave calm space all around Mongle and the bag."""),

    # 하루 끝 — 저녁 버스 창가.
    "dayend": (PORTRAIT, TAIL_NO_TEXT, """PLACE: inside a felt city bus in the evening: a window seat, the big window showing a warm-lit Seoul felt street sliding by, soft city lights.
LIGHT: dusk, warm shop light from outside, cosy.
SCENE: MONGLE sits on the window seat looking out of the window, content and calm, its eyes softly closed in two gentle curved lines (a quiet smile).
LAYOUT: keep the TOP 22% calm (bus ceiling, soft out of focus) and the BOTTOM 26% calm (seat back and floor, soft) — words and buttons will sit there."""),
}


def main():
    for name, (shape, tail, body) in PANELS.items():
        text = HEAD.format(shape=shape) + "\n\n" + body + "\n" + MONGLE + "\n\n" + REFS + "\n\n" + tail + "\n"
        (HERE / f"{name}.txt").write_text(text, encoding="utf-8")
        print(name, len(text))


if __name__ == "__main__":
    main()
