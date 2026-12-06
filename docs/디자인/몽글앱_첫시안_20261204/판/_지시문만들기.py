# -*- coding: utf-8 -*-
"""몽글 초보 앱 첫 시안의 그림 지시문을 짓는다(2026-12-04).

    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/판/_지시문만들기.py

참고 그림(커밋하지 않음 — 굽는 세션의 스크래치에 만든다):
  (1) 몽글 정본 docs/캐릭터/정본_4K/몽글_본체.png를 흰 바탕 1024 jpg로 줄인 것
  (2) 결 참고: LAB 방빵팡 s10(docs/마케팅/LAB_방빵팡_20261201/판/s10_173106.png) — 펠트 미니어처의 결 · 렌즈 · 빛만
  (3) 둘째 날 장면만: 일주일 길 그림(자산/street.webp)에서 오린 빵집 — 길에서 본 가게와 장면 속 가게가 같은 곳으로 보이게
  (4) key · dayend2만: LAB 방빵팡 s3v3에서 오린 방 열쇠(구멍 없는 둥근 머리와 빈 나무 꼬리표) — 릴스를 본 사람이 알아보게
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

TAIL_PPANG = """Everything is needle-felt and wool craft, no glossy realistic surfaces. The ONLY writing anywhere in the image is the one Korean syllable 빵 on the bakery sign — no other text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every other sign, window and board is blank). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no sesame seeds, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""

# 둘째 날 장면의 참고 그림 설명(붙이는 차례가 곧 번호다)
REF_BAKERY = REFS + " (3) the bakery — this is the same shop on our app's map: copy its terracotta felt roof, deep maroon signboard, orange-and-cream striped scalloped awning, two bread shelves and small wooden door."
REF_KEY = REF_BAKERY + " (4) the room key — copy the golden felt key with its solid flat round head (no hole) and its big blank pale-wood tag; ignore everything else in that image."

REF_KEYONLY = REF_BAKERY + " (4) the room key — copy ONLY the golden felt key itself with its solid flat round head (no hole); ignore its pale tag and everything else in that image."
REF_BAGSHOP = REFS + " (3) the bag shop — this is the same shop as in our app's first scene: copy its cream felt walls, deep navy signboard colour, warm wooden shelves and small felt bags; ignore its sign and the street."

REF_THINGS = "Attached images in order: (1) a still from our short videos — match ONLY its needle-felt craft, wool textures and warm lighting quality; do not copy its place, objects or characters, (2) a sheet with the four objects to make — copy each object's silhouette, pose and colours exactly, but make the felt cleaner and the edges crisp; ignore any pale smudge or glow around them."

# 셋째 날 장면의 참고 그림 설명(붙이는 차례가 곧 번호다). (3)은 길 그림에서 오린 꽃집이다.
REF_FLOWER = REFS + " (3) the flower shop — this is the same shop on our app's map: copy its rose-pink felt roof, deep forest-green signboard colour, cream scalloped awning, three big tulips (rose, cream, yellow) in plain cream pots, and small wooden door with warm lit panes; ignore the writing on its sign."
REF_FLOWERSIGN = REF_FLOWER + " (4) the exact letter for the sign — copy the shape, position and spacing of its four separate pieces, but make them out of thick cream felt. (5) another shop on the same street from the same app — match ONLY its camera height, distance, framing, sign size and morning light, so the two scenes feel like one street; do not copy its building, colours, bread or letter."
REF_FLOWERBOX = REF_FLOWER + " (4) the same kind of scene in another shop of our app — match ONLY its camera and layout: the exact position and size of the big flat empty panel and of the empty counter in front of it; do not copy its board, bread or colours."
REF_FLOWERBALL = REF_FLOWER + " (4) the felt ball — copy this ball exactly: wide plain panels in coral, cream and soft blue."
REF_HUNG = "Attached images in order: (1) four felt objects from our app — match ONLY their clean needle-felt craft, size on the white background and soft light; do not copy the objects, (2) a letter shape — the silhouette and proportions the object must follow. Never draw the letter itself."

TAIL_KKOT = TAIL_PPANG.replace("빵 on the bakery sign", "꽃 on the flower shop sign").replace("no sesame seeds", "no tiny scattered blossoms")

# 넷째 날 장면의 참고 그림 설명(붙이는 차례가 곧 번호다). (3)은 길 그림에서 오린 카페다.
REF_CAFE = REFS + " (3) the café — this is the same shop on our app's map: copy its deep navy signboard, sage-green scalloped felt awning, cream felt walls, terracotta roof edge, wide warm window with wooden frames, small round wooden table with two little felt chairs, and wooden door with a warm lit pane; ignore the writing on its sign."
REF_CAFESIGN = REF_CAFE + " (4) the exact word for the sign — copy the shape, position and spacing of its four separate pieces, but make them out of thick cream felt. (5) another shop on the same street from the same app — match ONLY its camera height, distance, framing, sign size and morning light, so the two scenes feel like one street; do not copy its building, colours, tulips or letter."
REF_MUGBOX = REF_CAFE + " (4) the same kind of scene in another shop of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty counter in front of it; do not copy its box, flowers or colours."
REF_KP = "Attached images in order: (1) four felt objects from our app — match ONLY their clean needle-felt craft, size on the white background and soft light; do not copy the objects, (2) two letter shapes side by side — the silhouettes and proportions the two objects must follow: the left object follows the left shape, the right object follows the right shape. Never draw the letters themselves."

TAIL_KEOPI = TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 커피 on the café sign").replace("no sesame seeds", "no coffee beans")

# 다섯째 날 장면의 참고 그림 설명(붙이는 차례가 곧 번호다). (3)은 길 그림에서 오린 라면집이다.
REF_RAMEN = REFS + " (3) the ramen shop — this is the same shop on our app's map: copy its brick-red felt roof, deep brick-red signboard colour, brick-red scalloped felt awning, cream felt walls, wide warm window with one red felt bowl of curly golden noodles, and wooden door with warm lit panes; ignore the writing on its sign."
REF_RAMENSIGN = REF_RAMEN + " (4) the exact word for the sign — copy the shape, position and spacing of its five separate pieces, but make them out of thick cream felt. (5) another shop on the same street from the same app — match ONLY its camera height, distance, framing, sign size and morning light, so the two scenes feel like one street; do not copy its building, colours, table or letters."
REF_POTBOX = REF_RAMEN + " (4) the same kind of scene in another shop of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty counter in front of it; do not copy its mug, handle, stripes or colours."
REF_RM = REF_KP
REF_DOOR = "Attached images in order: (1) four felt objects from our app — match ONLY their clean needle-felt craft, size on the white background and soft light; do not copy the objects, (2) two felt objects from our app — copy ONLY the right one, the door: its honey-coloured wooden frame, soft sky-blue felt panel and small round brass knob, but make it taller; ignore the ribbon."

# 6일째 책방
REF_BOOK = REFS + " (3) the bookshop — this is the same shop on our app's map: copy its slate-blue felt roof, deep moss-green signboard colour, cream felt walls, wide wooden window with two shelves of colourful felt books (plain spines in brick red, slate blue, orange, sage and pink, with no titles) and a small stack of books lying flat, and wooden door with warm lit panes; ignore the writing on its sign."
REF_BOOKSIGN = REF_BOOK + " (4) the exact letter for the sign — copy the shape, position and spacing of its three separate pieces, but make them out of thick cream felt. (5) another shop on the same street from the same app — match ONLY its camera height, distance, framing, sign size and morning light, so the two scenes feel like one street; do not copy its building, colours, bowl or letters."
REF_CRATEBOX = REF_BOOK + " (4) the same kind of scene in another shop of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty counter in front of it; do not copy its pot, handles, stripes or colours."
# 간판 밖의 글은 책등과 표지에서 가장 쉽게 새어 나온다: 모든 책은 제목 없이 민무늬로
TAIL_CHAEK = (TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the one Korean syllable 책 on the bookshop sign")
              .replace("(every other sign, window and board is blank)", "(every other sign, window and board is blank, and every book spine and cover is plain, with no title)")
              .replace("no sesame seeds, ", ""))

# 7일째 학교. 길 그림의 학교 앞길은 자갈(빽빽한 점)이라 매끈한 모랫길로 바꿔 부른다
REF_SCHOOL = REFS + " (3) the school — this is the same place on our app's map: copy its two chunky cream stone gate pillars, the two small open wooden gates, the deep navy signboard over the gate, the cream felt school building behind with its small square tower, warm lit windows and wide entrance steps, and the big round tree on the right; ignore the writing on its sign and the gravel on its path."
REF_SCHOOLSIGN = REF_SCHOOL + " (4) the exact word for the sign — copy the shape, position and spacing of its six separate pieces, but make them out of thick cream felt. (5) another shop on the same street from the same app — match ONLY its camera height, distance, framing and sign size, so the two scenes feel like one street; do not copy its building, colours, books or letter."
REF_DESKBOX = REFS + " (3) the same kind of scene in another place of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty surface in front of it; do not copy its crate, books, green edge or colours."
REF_SUNHAT = "Attached images in order: (1) four felt objects from our app — match ONLY their clean needle-felt craft, size on the white background and soft light; do not copy the objects, (2) a letter shape — the silhouette and proportions the object must follow; never draw the letter itself, (3) an older picture of the same object from an earlier version of our app — keep its idea and colours (a warm-orange felt sun wearing a flat cream hat with a small red knob on top), but follow the letter shape more closely and make the felt cleaner and the edges crisp."
TAIL_HAKGYO = TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 학교 on the school sign").replace("no sesame seeds", "no gravel, no pebbles")

TAIL_RAMYEON = TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 라면 on the ramen shop sign").replace("no sesame seeds", "no sesame seeds, no sliced green onion")

# ── 둘째 주: 대학가 거리(유호님 12-06 「니 제안데로 할게. 제대로 내 성향재로 니가 진행해봐」) ──
# 첫 주 길은 아래 버스 정류장에서 끝난다. 둘째 주는 버스에서 내린 새 동네라 첫 간판이 정류장의 버스이고, 꼭대기가 대학교 정문이다.
# 길 그림에는 몽글을 굽지 않는다: 첫 주 길에서 오린 몽글 조각을 그대로 옮겨 다니게 한다(오리고 길바닥을 메울 일이 없다).
REF_STREET2 = "Attached images in order: (1) a still from our short videos — match ONLY its needle-felt miniature craft, wool textures, macro lens and warm lighting quality; do not copy its place, objects, food or characters, (2) the first street of our app — match ONLY its camera height and angle, the size of its shops and signs, its chunky cream felt sign letters, its felt craft and its morning-to-evening light, so both streets feel like one world; do not copy its shops, its layout or its words."
TAIL_STREET2 = """Everything is needle-felt and wool craft, no glossy realistic surfaces. The ONLY writing anywhere in the image is the seven short Korean words on the seven signs listed above — 버스, 우유, 피자, 약국, 케이크, 토스트, 대학교 — each spelled exactly, in big chunky cream felt letters that fill its sign. No other text, letters, numbers, symbols, crosses, question marks, speech bubbles, emoji or watermarks anywhere (every other board, window, banner and tag is blank, the bus has no number and no destination sign, and the tower has no clock). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no sesame seeds, no perforated panels, no bubbles, no visible wheels). There is no mascot, no person, no animal and no character anywhere in this image."""

# 8일째 버스 정류장. (3)은 둘째 주 길 그림에서 오린 정류장이다
REF_BUSSTOP = REFS + " (3) the bus stop — this is the same place on our app's map: copy its small roofed felt shelter with the wooden bench, the big flat sign on its sturdy post, and the little felt city bus with its colours; ignore the writing on its sign."
REF_BUSSIGN = REF_BUSSTOP + " (4) the exact word for the sign — copy the shape, position and spacing of its four separate pieces, but make them out of thick cream felt. (5) another place in our app — match ONLY its camera height, distance, framing and sign size, so the scenes feel like one world; do not copy its building, gate, colours or letters."
REF_SIGNBOX = REFS + " (3) the bus stop — copy ONLY the colours and felt of its shelter, its sign post and its little bus; ignore its writing. (4) the same kind of scene in another place of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty floor in front of it; do not copy its desk, chalkboard or colours."
REF_SAN = "Attached images in order: (1) four felt objects from our app — match ONLY their clean needle-felt craft, size on the white background and soft light; do not copy the objects, (2) a letter shape — only the mountain's ridge line follows it; the mountain itself is a solid, filled body, and never draw the letter itself."
TAIL_BEOSEU = (TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 버스 on the bus stop sign")
               .replace("(every other sign, window and board is blank)", "(every other sign, window and board is blank, there is no route map and no timetable, and the bus has no number and no destination sign)")
               .replace("no sesame seeds, ", "no visible wheels, "))

# 9일째 우유 가게. (3)은 둘째 주 길 그림에서 오린 우유 가게다
REF_MILKSHOP = REFS + " (3) the milk shop — this is the same shop on our app's map: copy its rose-terracotta felt roof, deep navy signboard colour, sky-blue and cream striped awning, cream felt walls, and its wide warm window with plain felt milk bottles (cream milk, smooth sky-blue caps) and plain milk cartons (cream with one plain sky-blue panel); ignore the writing on its sign."
REF_MILKSIGN = REF_MILKSHOP + " (4) the exact word for the sign — copy the shape, position and spacing of its four separate pieces, but make them out of thick cream felt. (5) another place in our app — match ONLY its camera height, distance, framing and sign size, so the scenes feel like one world; do not copy its shelter, bench, colours or letters."
REF_CRATE9 = REF_MILKSHOP + " (4) the same kind of scene in another place of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty ground in front of it; do not copy its board, its teal edge, its street or its bus stop."
TAIL_UYU = (TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 우유 on the milk shop sign")
            .replace("(every other sign, window and board is blank)", "(every other sign, window and board is blank, and every milk bottle and carton is plain, with no label and no writing)")
            .replace("no sesame seeds, ", "no drops or splashes, "))

# 10일째 피자 가게. (3)은 둘째 주 길 그림에서 오린 피자 가게다
REF_PIZZASHOP = REFS + " (3) the pizza place — this is the same shop on our app's map: copy its terracotta felt roof, deep wine-red signboard colour, rose-red and cream striped scalloped awning, cream felt walls, its wide warm window with one big round felt pizza (golden crust, creamy cheese, a few soft red pepper strips and green basil leaves), and its wooden door with warm lit arched panes; ignore the writing on its sign."
REF_PIZZASIGN = REF_PIZZASHOP + " (4) the exact word for the sign — copy the shape, position and spacing of its four separate pieces, but make them out of thick cream felt. (5) another place in our app — match ONLY its camera height, distance, framing and sign size, so the scenes feel like one world; do not copy its milk shop, bottles, colours or letters."
REF_BOX10 = REF_PIZZASHOP + " (4) the same kind of scene in another place of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty counter in front of it; do not copy its crate, its sky-blue edge, its milk bottles or its colours."
TAIL_PIJA = (TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 피자 on the pizza place sign")
             .replace("(every other sign, window and board is blank)", "(every other sign, window and board is blank, and every pizza box and menu is plain, with no writing)")
             .replace("no sesame seeds, ", "no pepperoni slices, no olives, no corn kernels, "))

# 11일째 약국. (3)은 둘째 주 길 그림에서 오린 약국이다. 십자 표시는 상징이라 넣지 않고, 알약은 점 무늬가 되니 상자와 병만 쓴다
REF_PHARMACY = REFS + " (3) the pharmacy — this is the same shop on our app's map: copy its terracotta felt roof, deep forest-green signboard colour, thick sage-green felt awning, cream felt walls, its wide warm window with two wooden shelves of small plain pastel felt boxes (cream, rose, sky-blue and sage-green, with no labels), its wooden door with warm lit square panes, and the small round green bush in a cream pot by the door; ignore the writing on its sign."
REF_PHARMSIGN = REF_PHARMACY + " (4) the exact word for the sign — copy the shape, position and spacing of its six separate pieces, but make them out of thick cream felt. (5) another place in our app — match ONLY its camera height, distance, framing and sign size, so the scenes feel like one world; do not copy its pizza place, pizza, colours or letters."
REF_BAG11 = REF_PHARMACY + " (4) the same kind of scene in another place of our app — match ONLY its camera and layout: the exact position and size of the big flat empty front and of the empty counter in front of it; do not copy its pizza box, its wine-red edge, its pizza boxes or its colours."
TAIL_YAKGUK = (TAIL_PPANG.replace("the one Korean syllable 빵 on the bakery sign", "the two Korean syllables 약국 on the pharmacy sign")
               .replace("(every other sign, window and board is blank)", "(every other sign, window and board is blank, and every box, bottle and bag is plain, with no labels or writing)")
               .replace("symbols, ", "symbols, crosses, ")
               .replace("no sesame seeds, ", "no pills, no tablets, no blister packs, "))
TAIL_STATION = (TAIL_NO_TEXT.replace("(every sign, window, board and tag is blank)", "(every sign, window, board and tag is blank: no station names, no route maps, no line numbers, no arrows, no screens)")
                .replace("no perforated panels", "no tactile paving bumps, no tiles, no perforated panels"))
TAIL_MED = (TAIL_NO_TEXT.replace("symbols, ", "symbols, crosses, ")
            .replace("no speckles, ", "no speckles, no pills, no tablets, no blister packs, "))

PORTRAIT = "portrait 2:3"
SQUARE = "square 1:1"
LAND = "landscape 3:2"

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

    # ── 둘째 날, 빵집(유호님 12-04 「가,나,다 다 좋네. 다 쓰면 안될까」 뒤). 이야기는 LAB 「방 · 빵 · 팡」 편(빵을 달랬더니 방 열쇠) ──
    # 오늘의 장면(2일째) — 간판 「빵」. 어제 배운 ㅏ는 처음부터 켜 두므로 ㅃ, ㅏ, ㅇ이 따로 떨어진 펠트 조각이어야 한다.
    "day2": (PORTRAIT, TAIL_PPANG, """PLACE: the little bakery in the bakery reference image, seen straight from the street in front of it: terracotta felt roof, orange-and-cream striped scalloped awning, a window with two shelves of felt bread (round loaves above, croissants below), a small wooden door with a warm lit pane on the right, round green bushes beside it. One felt cherry branch with a few pale pink blossoms reaches into the top left corner.
LIGHT: soft morning sun, pale blue sky, long gentle shadows, the shop window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly ONE large Korean Hangul syllable made of thick cream felt: 빵 (the Korean word for 'bread'). Spell it exactly: the double consonant ㅃ (two ㅂ side by side), then the vowel ㅏ to its right, and the round consonant ㅇ underneath — nothing else on the board. The letter parts are separate pieces of felt: leave a clear narrow gap of dark board between ㅃ and ㅏ, and between them and the ㅇ below. The board itself is deep maroon felt.
SCENE: MONGLE stands on the pavement in front of the bakery, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round — it has followed the smell of bread.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_BAKERY),

    # 몽글 도와주기(2일째) — 빵을 달랬는데 방 열쇠가 나왔다.
    "key": (SQUARE, TAIL_NO_TEXT, """PLACE: at the open serving window of the same little bakery: a wide plain wooden ledge in front, two shelves of felt bread softly out of focus behind.
LIGHT: soft warm morning light.
SCENE: MONGLE in close-up, centred, filling about half of the frame, standing on the ledge with its whole dome leaning back in surprise, eyes round. On the ledge right in front of Mongle, where a loaf of bread should be, lies one big golden felt room key (copy the key in the key reference; the key head is solid, with no hole). A short thick navy wool cord ties it to one key tag like the ones small guesthouses use: a long, narrow, fully rounded bar of plain deep-navy felt, as long as the key and only as wide as a finger, completely blank. It must read at once as a key tag and look nothing like a slice of bread or any food. Mongle stares down at the key, baffled, as if it had asked the shop for something else. No other objects on the ledge.
LAYOUT: Mongle and the key both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_KEYONLY),

    # (크림색 이름표는 식빵 조각처럼 보여 남색 긴 이름표로 바꿨다. 이은 판 미학 맹검, 12-04)
    # 몽글 도와주기(2일째) — 메모를 「빵」으로 고쳐 빵을 받았다.
    "gotbread": (SQUARE, TAIL_NO_TEXT, """PLACE: the same open serving window of the little bakery: the wide plain wooden ledge in front, two shelves of felt bread softly out of focus behind.
LIGHT: bright, warm morning light.
SCENE: MONGLE in close-up, centred, filling about half of the frame, caught in a small happy hop on the ledge, its dome squashed a little wider. Right beside Mongle stands one big golden loaf of felt milk bread with three soft round bumps on top, still warm (Mongle has no arms, so the bread simply stands next to it). Mongle keeps its normal plain glossy black bead eyes, open and round — NOT stars, NOT hearts, NOT closed, and no mouth. The joy shows only in the hop and the squash. There is no key in this image.
LAYOUT: Mongle and the bread both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_BAKERY),

    # ㅂ과 ㅃ — 입 앞에 휴지를 대고 말하면 「방」은 휴지가 흔들리고 「빵」은 가만히 있다(LAB 편의 휴지 장면). 휴지만 오려 흔든다.
    "puff": (LAND, TAIL_NO_TEXT, """PLACE: on the wide plain wooden ledge of the same little bakery. Behind it there is only one plain warm cream felt wall, completely empty and softly out of focus.
LIGHT: soft warm morning light from the left.
SCENE: on the LEFT, MONGLE in a three-quarter side view, facing right, filling about 60% of the image height, eyes open and round, concentrating hard, as if about to say a word. On the RIGHT, a hand's width in front of its face, stands one tiny plain wooden stand with a short arm reaching towards Mongle; from the end of that arm one single thin white tissue hangs from one small wooden clothespin, perfectly straight and still, its whole lower part hanging free in the air at the height of Mongle's face. The tissue is plain white with one soft fold. It does not touch Mongle, the pole of the stand or the ledge: behind the tissue there is only the plain blurred wall.
LAYOUT: leave calm space around everything; nothing else on the ledge.""", REF_BAKERY),

    # 글자 만들기(1일째) — 가방 가게의 빈 천 가방. 가게마다 글자를 만드는 자리가 다르다(가방 가게는 천 가방, 빵집은 글자판).
    "tote": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little bag shop. On the counter stands one big new tote bag made of warm oatmeal-cream felt, upright, its flat front facing the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The front is one wide flat rectangle, wider than it is tall, with softly rounded corners and one thin deep-navy felt edge around it. The front is completely EMPTY — plain even felt with no pocket, letters, patches, buttons, stitches or marks. Two simple deep-navy felt handles stand up from the top edge, one near each side. Behind the bag, one shelf with a few small felt bags, softly out of focus.
LIGHT: soft early-morning light from the left, even across the whole front of the bag.
SCENE: MONGLE peeks out of the top of the bag from inside it, a little right of the centre, between the two handles: only the upper half of its dome and its two round eyes show above the edge, looking down at the empty front of the bag, curious and eager. Nothing else is on or around the bag.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with the handles and Mongle's head; the flat front of the bag fills from 28% to 73% of the height and about 86% of the width; the bottom 27% is the plain wooden counter top in front of the bag, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the bag by the app, so keep both perfectly clear.""", REF_BAGSHOP),

    # 글자 만들기(2일째) — 빵집 글자판. 흰 화면에서 조각만 끼우면 빵집에 온 느낌이 사라진다는 지적(이은 판 따라가기 시험, 12-04)으로
    # 글자를 빵집 안에서 만든다. 판은 비워 굽고, 글자 조각은 앱이 올린다.
    "board": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little bakery. On the counter stands one big felt menu board like the ones small bakeries write their menu on: a thick rounded pale-oak frame around one single flat panel of plain warm oatmeal-cream felt. The board leans back a little so that its face is exactly parallel to the camera: perfectly straight on, no tilt, no perspective, edges vertical and horizontal. The felt panel is completely EMPTY — plain even felt with no letters, lines, grooves, stitches, pins or marks. Behind the board, two shelves of felt bread, softly out of focus.
LIGHT: soft warm morning light from the left, even across the whole felt panel.
SCENE: MONGLE peeks over the top edge of the board from behind it, a little right of the centre: only the upper half of its dome and its two round eyes show above the oak frame, looking down at the empty panel, curious and eager. Nothing else is on or around the board.
LAYOUT, from top to bottom of the image: the top 24% is the soft background with Mongle's head; the board fills from 24% to 72% of the height and about 88% of the width; the bottom 28% is the plain wooden counter top in front of the board, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the panel by the app, so keep both perfectly clear.""", REF_BAKERY),

    # 글자를 닮은 물건 넷(ㄱ 가로등 · ㄴ 노트북 · ㅂ 바구니 · ㅇ 공). 한글 단계의 그림은 오린 자리가 거칠고 작아서, 같은 생김새로 크고 깨끗하게 다시 굽는다.
    "things": (SQUARE, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly four separate needle-felt objects in a tidy 2 by 2 grid, one centred in each quarter of the image, all about the same size, each filling about 70% of its quarter, with wide empty white space between them. Every object is seen straight from the front.
TOP LEFT, a street lamp: one straight dark slate-blue felt post on the right standing on a small round foot, one straight horizontal arm going left from the very top of the post, and a small round warm-yellow felt lamp hanging from the left end of the arm. The lamp is a solid felt ball, not shining: no glow, no halo, no light around it. The post and the arm together make one clean right-angle corner.
TOP RIGHT, an open laptop seen from its side: the screen stands straight up on the left, the keyboard half lies flat towards the right, so the two halves make one clean L-shaped corner. Coral felt shell, cream inside, dark plain screen, a few plain dark felt keys.
BOTTOM LEFT, a honey-brown woven felt basket seen straight from the front: a square woven body with two thick upright posts rising above it at its left and right edges, and one straight bar across between the posts; the top between the posts is open.
BOTTOM RIGHT, a perfectly round felt ball made of a few wide plain panels in coral, cream and soft blue, meeting at one small cream felt dot.
LIGHT: soft, even light from the upper left. Under each object only a very small, very faint contact shadow.
There is NO mascot, no character and no face anywhere in this image.""", REF_THINGS),

    # 하루 끝(2일째) — 오늘 읽은 두 낱말이 한 장면에: 방에서 빵과 쉬는 저녁.
    # (첫 판의 크림색 이름표만 dayend2_열쇠고침.txt로 바꿔 그렸다. 앞 장면의 열쇠와 같은 열쇠로 보이게, 12-04)
    "dayend2": (PORTRAIT, TAIL_NO_TEXT, """PLACE: a tiny cosy guesthouse room in the evening: a low floor mattress with a folded felt blanket beside one big window; outside the window a warm-lit Seoul felt street with a small tower on a distant hill. On the floor next to the mattress stands a small plain wooden tray with one big golden loaf of felt milk bread. On the wall, from one wooden peg, hangs one big golden felt room key with its long narrow deep-navy felt tag (copy the key in the key reference; its head is solid, with no hole).
LIGHT: dusk outside, one warm lamp inside, very cosy.
SCENE: MONGLE sits on the mattress next to the bread tray, full and content, its eyes softly closed in two gentle curved lines (a quiet smile).
LAYOUT: Mongle, the bread and the key all sit in the middle of the image, between 24% and 74% of its height. Keep the TOP 20% calm (plain ceiling, soft out of focus) and the BOTTOM 24% calm (plain wooden floor, soft) — words and buttons will sit there.""", REF_KEY),

    # ── 셋째 날, 꽃집(유호님 12-04 「응, 이어서 만들어줘」). 꽃을 달랬는데 꽃다발처럼 포장한 공이 나온다 ──
    # 오늘의 장면(3일째) — 간판 「꽃」. ㄱ 둘, ㅗ, ㅊ이 따로 떨어진 펠트 조각이어야 차례로 켤 수 있다.
    "day3": (PORTRAIT, TAIL_KKOT, """PLACE: the little flower shop in the flower shop reference image, seen straight from the street in front of it: rose-pink felt roof, cream scalloped awning, a wide warm window, a small wooden door with a warm lit pane on the right, round green bushes beside it. In front of the window stand three big felt tulips in plain cream pots: rose, cream and yellow, each with smooth plain petals and two long leaves.
LIGHT: soft morning sun, pale blue sky, long gentle shadows, the shop window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly ONE large Korean Hangul syllable made of thick cream felt: 꽃 (the Korean word for 'flower'). Copy it exactly from the letter reference image: two separate ㄱ side by side on top, below them the vowel ㅗ (one long flat bar with one short upright stroke standing on its middle), and ㅊ at the bottom. They are four separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep forest-green felt.
SCENE: MONGLE stands on the pavement in front of the flower shop, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_FLOWERSIGN),

    # 글자 만들기(3일째) — 꽃집의 화분 상자. 꽃을 다 만들면 봉오리가 피어난다(planter2.txt로 봉오리만 피운다).
    "planter": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little flower shop. On the counter stands one long flower box made of warm oatmeal-cream felt, its flat front facing the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The front is one wide flat rectangle, wider than it is tall, with softly rounded corners and one thin deep forest-green felt edge around it. The front is completely EMPTY — plain even felt with no letters, patches, buttons, stitches or marks. Three felt tulips grow out of the top of the box on short thick green stems with long plain leaves: two on the left half of the box, one near the right end. All three are still tightly CLOSED buds: slim, smooth, green pointed buds that show only a hint of colour at the very tip. Behind the box, the warm shop window, softly out of focus.
LIGHT: soft warm morning light from the left, even across the whole front of the box.
SCENE: MONGLE peeks over the top edge of the box from behind it, right of the centre, between the buds: only the upper half of its dome and its two round eyes show, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is on or around the box.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with the buds and Mongle's head; the flat front of the box fills from 28% to 72% of the height and about 86% of the width; the bottom 28% is the plain wooden counter top in front of the box, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_FLOWERBOX),

    # 몽글 도와주기(3일째) — 꽃을 달랬는데 공이 꽃다발처럼 포장되어 나왔다.
    "gotball": (SQUARE, TAIL_NO_TEXT, """PLACE: at the open front counter of the same little flower shop: a wide plain wooden ledge in front, two or three big felt tulips and the warm shop window softly out of focus behind.
LIGHT: soft warm morning light.
SCENE: MONGLE in close-up, left of the centre, filling about half of the frame, standing on the ledge with its whole dome leaning back in surprise, eyes round. On the ledge right next to Mongle, to the right, stands one bouquet just wrapped by the florist: a cone of plain cream felt wrapping paper, tied around its waist with one rose-pink wool ribbon, standing upright by itself, almost as tall as Mongle. But there is not a single flower in it: out of the top of the wrapping, exactly where the flowers should be, sits one big round felt ball (copy the ball in the ball reference image). It must read at once as a ball wrapped up like a bouquet of flowers. Mongle stares at the ball, baffled, as if it had asked for something else. No other objects on the ledge.
LAYOUT: Mongle and the bouquet both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_FLOWERBALL),

    # 글자를 닮은 물건(3일째) — 받침 ㅊ은 말리려고 거꾸로 매단 꽃 두 송이. 물건 이름(꽃)도 ㅊ으로 끝난다.
    "hung": (SQUARE, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly ONE needle-felt object, centred, filling about 72% of the image, seen straight from the front: two felt tulips hung upside down to dry from one short wooden stick, the way flower shops do. From top to bottom: one short thick upright wooden peg in the middle; directly below it, attached to it, one thick straight horizontal wooden stick; from the middle of that stick two thick green felt stems hang down and spread apart, one to the lower left and one to the lower right, in two smooth symmetrical curves like an upside-down V; each stem ends in one smooth closed tulip pointing down and outwards — rose on the left, yellow on the right. No leaves, no string, no ribbon.
SILHOUETTE: the whole object must follow the letter shape in the second reference image: one short upright stroke on top, one horizontal bar under it, and two legs spreading out below. Keep it simple and chunky so the shape reads at a glance.
LIGHT: soft, even light from the upper left. No shadow on the background.
There is NO mascot, no character and no face anywhere in this image.""", REF_HUNG),

    # ── 넷째 날, 카페(유호님 12-05 「응, 이어서 만들어줘」). 커피를 주문했는데 코피라고 넣어 휴지가 나온다 ──
    # 오늘의 장면(4일째) — 간판 「커피」. ㅋ, ㅓ, ㅍ, ㅣ가 따로 떨어진 펠트 조각이어야 차례로 켤 수 있다.
    "day4": (PORTRAIT, TAIL_KEOPI, """PLACE: the little café in the café reference image, seen straight from the street in front of it: terracotta felt roof edge, sage-green scalloped felt awning, cream felt walls, a wide warm window with wooden frames, a small wooden door with a warm lit pane on the right, round green bushes beside it. In front of the window on the left stands a small round wooden table with two little felt chairs, and on the table one plain cream felt cup seen from the side.
LIGHT: soft morning sun, pale blue sky, long gentle shadows, the café window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 커피 (the Korean word for 'coffee'). Copy them exactly from the word reference image: 커 on the left, made of ㅋ and ㅓ (whose short stroke points LEFT), and 피 on the right, made of ㅍ and ㅣ. They are four separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep navy felt.
SCENE: MONGLE stands on the pavement in front of the café, a little right of the table, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_CAFESIGN),

    # 글자 만들기(4일째) — 카페 계산대의 커다란 머그. 커피를 다 만들면 김이 오른다(mug2.txt로 김만 그린다).
    # 몽글은 머그 뒤에서 내다본다. 테두리를 정면 높이에서 봐 머그 안(구멍)이 보이지 않게 한다.
    "mug": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little café. On the counter stands one big felt coffee mug, much bigger than the mascot: a short, wide cylinder of warm oatmeal-cream felt, wider than it is tall, with one thick rounded handle on its right side. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its rim, so the rim is one straight line and the inside of the mug cannot be seen at all. The front is completely EMPTY — plain even felt with no letters, patches, buttons, stitches or marks; one thin deep-navy felt stripe runs along its rim and one along its base. Behind the mug, the warm café window and a shelf of small cups, softly out of focus.
LIGHT: soft warm morning light from the left, even across the whole front of the mug.
SCENE: MONGLE peeks over the rim of the mug from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the rim, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is on or around the mug, and there is no steam.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head; the flat front of the mug fills from 28% to 72% of the height and about 80% of the width, with the handle reaching towards the right edge; the bottom 28% is the plain wooden counter top in front of the mug, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_MUGBOX),

    # 글자를 닮은 물건(4일째) — ㅋ은 캣타워(기둥에 판 둘, ㄱ에 판 하나 더), ㅍ은 장난감 피아노(건반 판과 다리). 한 장에서 반씩 오린다.
    "things4": (LAND, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly two separate needle-felt objects side by side, one centred in each half of the image, each filling about 70% of the image height, with wide empty white space between them. Each object is seen straight from the front.
LEFT, a cat tower that follows the left letter shape: one thick upright post on the RIGHT side, wrapped in rough honey-brown jute like a scratching post; from the very top of the post one flat platform reaches out to the left, and from the middle of the post a second flat platform of about the same length reaches out to the left. The platforms are thick soft sage-green felt cushions. The post stands on one small flat sage-green base. Nothing on it — no cat, no toys, no balls.
RIGHT, a small toy piano that follows the right letter shape: one long flat keyboard bar lying across the top, with cream felt keys and a few plain dark felt keys facing the viewer; under it two short straight upright legs, set a little in from its ends; the legs stand on one long flat bar across the bottom, as long as the keyboard. Between the legs there is only empty white space. Coral felt body, legs and bottom bar.
LIGHT: soft, even light from the upper left. Under each object only a very small, very faint contact shadow.
There is NO mascot, no character and no face anywhere in this image.""", REF_KP),

    # 몽글 도와주기(4일째) — 커피를 「코피」라고 주문해 휴지 상자가 나왔다(코피는 nosebleed).
    "tissues": (SQUARE, TAIL_NO_TEXT, """PLACE: at the pickup counter of the same little café: a wide plain wooden counter in front, the warm café window and a shelf of small cups softly out of focus behind.
LIGHT: soft warm morning light.
SCENE: MONGLE in close-up, left of the centre, filling about half of the frame, standing on the counter with its whole dome leaning back in surprise, eyes round. On the counter right next to Mongle, to the right, lies one small plain wooden tray, and on the tray, exactly where a cup of coffee should be, stands one small box of tissues made of plain cream felt, with one soft white tissue puffing up out of its top. The box is seen from the front at counter height, so its top opening cannot be seen. It must read at once as a box of tissues handed over instead of a coffee. Mongle stares at the tissues, baffled, as if it had asked for something else. No other objects on the counter.
LAYOUT: Mongle and the tray both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_CAFE),

    # ── 다섯째 날, 라면집(유호님 12-05 「응, 이어서 만들어줘」). 라면을 주문했는데 라마라고 써서 라마가 나온다 ──
    # 오늘의 장면(5일째) — 간판 「라면」. ㄹ, ㅏ, ㅁ, ㅕ, ㄴ이 따로 떨어진 펠트 조각이어야 차례로 켤 수 있다(글꼴에서는 ㅁ과 ㅕ가 붙어 있어 본에서 갈랐다).
    "day5": (PORTRAIT, TAIL_RAMYEON, """PLACE: the little ramen shop in the ramen shop reference image, seen straight from the street in front of it: brick-red felt roof, brick-red scalloped felt awning, cream felt walls, a wide warm window with one big red felt bowl of curly golden yarn noodles on its sill and one soft wavy wisp of white felt steam above it (not a circle, not a loop), a small wooden door with warm lit panes on the right, round green bushes beside it.
LIGHT: soft late-morning sun, pale blue sky, long gentle shadows, the shop window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 라면 (the Korean word for 'ramen'). Copy them exactly from the word reference image: 라 on the left, made of ㄹ (three flat bars joined by two short upright strokes in a zigzag) and ㅏ (whose short stroke points RIGHT), and 면 on the right, made of the square ㅁ, then ㅕ (one long upright stroke with TWO short strokes pointing LEFT), and ㄴ underneath both of them. They are five separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep brick-red felt.
SCENE: MONGLE stands on the pavement in front of the ramen shop, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_RAMENSIGN),

    # 글자 만들기(5일째) — 라면집 계산대의 커다란 냄비. 라면을 다 만들면 면이 담기고 김이 오른다(pot2.txt로 면과 김만 그린다).
    # 몽글은 냄비 뒤에서 내다본다. 테두리를 정면 높이에서 봐 냄비 안(구멍)이 보이지 않게 한다.
    "pot": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little ramen shop. On the counter stands one big felt ramen pot, much bigger than the mascot: a short, wide cylinder of warm oatmeal-cream felt, wider than it is tall, with one small rounded brick-red felt handle on each side, left and right. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its rim, so the rim is one straight line and the inside of the pot cannot be seen at all. There is no lid. The front is completely EMPTY — plain even felt with no letters, patches, buttons, stitches or marks; one thin brick-red felt stripe runs along its rim and one along its base. Behind the pot, the warm shop window and a shelf of small red bowls, softly out of focus.
LIGHT: soft warm late-morning light from the left, even across the whole front of the pot.
SCENE: MONGLE peeks over the rim of the pot from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the rim, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is on or around the pot: no noodles, no steam.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head; the flat front of the pot fills from 28% to 72% of the height and about 80% of the width, with the two handles reaching towards the left and right edges; the bottom 28% is the plain wooden counter top in front of the pot, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_POTBOX),

    # 글자를 닮은 물건(5일째) — ㄹ은 지그재그로 접은 리본, ㅁ은 문(굵은 나무 문틀이 ㅁ). 한 장에서 반씩 오린다.
    "things5": (LAND, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly two separate needle-felt objects side by side, one centred in each half of the image, each filling about 70% of the image height, with wide empty white space between them. Each object is seen straight from the front.
LEFT, a gift ribbon that follows the left letter shape: one long, flat, smooth rose-pink felt ribbon of even width, laid flat and folded into a zigzag: from its top-left end it runs straight to the right, folds straight down, runs straight back to the left, folds straight down again, and runs straight to the right. So it makes three straight horizontal runs joined by two short upright folds at alternating ends, with crisp right-angle corners. Both ends of the ribbon are cut in a small V notch like a gift ribbon. Nothing else: no bow, no knot.
RIGHT, a small wooden front door that follows the right letter shape: one thick, chunky frame of warm honey-coloured wood around one plain soft sky-blue felt door panel; the frame is as thick as the ribbon is wide, so the frame alone makes the letter's square outline. One small round brass-coloured felt knob near the right edge of the panel. The door stands upright by itself, without a wall.
LIGHT: soft, even light from the upper left. Under each object only a very small, very faint contact shadow.
There is NO mascot, no character and no face anywhere in this image.""", REF_RM),

    # ㅁ을 닮은 문만 다시(5일째). 첫 판의 문은 정사각형이라 액자처럼 보였다 → 세로로 긴 문, 문틀이 사방 같은 굵기로 네모를 그린다
    "door5": (SQUARE, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly ONE needle-felt object, centred, filling about 76% of the image height, seen straight from the front: a little wooden front door that stands upright by itself, without a wall, about one and a half times as tall as it is wide. One thick, chunky frame of warm honey-coloured wood runs all the way around it, the same thickness on all four sides, including along the bottom, so that the frame alone draws one clean rectangle outline. Inside the frame, one plain soft sky-blue felt door panel with no window, no lines and no marks. One small round brass-coloured felt knob near the right edge of the panel, at middle height.
LIGHT: soft, even light from the upper left. Under the door only a very small, very faint contact shadow.
There is NO mascot, no character and no face anywhere in this image.""", REF_DOOR),

    # 몽글 도와주기(5일째) — 라면을 「라마」라고 써서 라마가 나왔다(라마는 llama).
    "llama": (SQUARE, TAIL_NO_TEXT, """PLACE: at the pickup counter of the same little ramen shop: a wide plain wooden counter in front, the warm shop window and a shelf of small red bowls softly out of focus behind.
LIGHT: soft warm late-morning light.
SCENE: MONGLE in close-up, left of the centre, filling about half of the frame, standing on the counter with its whole dome leaning back in surprise, eyes round. On the counter right next to Mongle, to the right, exactly where a bowl of ramen should be, stands one small needle-felted LLAMA, a little taller than Mongle: a smooth, soft cream-white wool body, a long upright neck, a small head with two tall banana-shaped ears, a soft light-brown muzzle, plain glossy black bead eyes with no whites, four short straight legs, and one plain brick-red felt blanket over its back with no pattern. The llama stands calmly and looks at Mongle. It must read at once as a llama served at the counter instead of a ramen. Mongle stares at the llama, baffled, as if it had asked for something else. No other objects on the counter.
LAYOUT: Mongle and the llama both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_RAMEN),
    # 여섯째 날 책방 — 간판은 책 한 글자(ㅊ ㅐ 받침 ㄱ, 세 조각). 길 그림의 책방과 같은 가게
    "day6": (PORTRAIT, TAIL_CHAEK, """PLACE: the little bookshop in the bookshop reference image, seen straight from the street in front of it: slate-blue felt roof, cream felt walls, a wide warm window with wooden shelves of colourful felt books (plain spines with no titles) and one small stack of books lying flat, a small wooden door with warm lit panes on the right, a round green bush in a woven pot beside it.
LIGHT: soft late-morning sun, pale blue sky, long gentle shadows, the shop window glowing warm.
SIGN: above the window hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly ONE large Korean Hangul syllable made of thick cream felt: 책 (the Korean word for 'book'). Copy it exactly from the letter reference image: ㅊ on the upper left (a short upright tick on top, one flat bar under it, and two legs spreading down from the middle of the bar like a tent), ㅐ on the upper right (two tall upright strokes side by side, joined in the middle by one short stroke), and ㄱ underneath both of them (one flat bar whose right end bends straight down). They are three separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep moss-green felt.
SCENE: MONGLE stands on the pavement in front of the bookshop, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_BOOKSIGN),

    # 글자 만들기(6일째) — 책방 계산대의 커다란 책 상자. 책을 다 만들면 상자 왼쪽 반에 책이 꽂힌다(crate2.txt로 책만 그린다).
    # 몽글은 상자 뒤에서 내다본다. 위 가장자리를 정면 높이에서 봐 상자 안이 보이지 않게 한다. 손잡이 구멍(고리 · 구멍 금지)이 생기지 않게 손잡이는 두지 않는다
    "crate": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little bookshop. On the counter stands one big felt book crate, much bigger than the mascot: a low, wide, open-topped box, wider than it is tall, with plain smooth sides and no handles. Its front is one flat panel of warm oatmeal-cream felt with one thin deep moss-green felt edge around it. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its top edge, so the top edge is one straight line and the inside of the crate cannot be seen at all. The front is completely EMPTY — plain even felt with no letters, patches, buttons, stitches, slots or marks. Behind the crate, the warm shop window and a shelf of colourful felt books with plain spines, softly out of focus.
LIGHT: soft warm late-morning light from the left, even across the whole front of the crate.
SCENE: MONGLE peeks over the top edge of the crate from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the edge, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is in or around the crate: no books in it yet.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head; the flat front of the crate fills from 28% to 72% of the height and about 84% of the width; the bottom 28% is the plain wooden counter top in front of the crate, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_CRATEBOX),

    # 몽글 도와주기(6일째) — 책을 「차」라고 써서 차가 나왔다(차는 tea). 커피(넷째 날)와 헷갈리지 않게 찻주전자와 찻잔을 함께 둔다.
    # 손잡이 고리는 구멍이라 쓰지 않는다: 손잡이 없는 찻잔, 곧은 막대 손잡이의 찻주전자
    "tea": (SQUARE, TAIL_NO_TEXT, """PLACE: at the counter of the same little bookshop: a wide plain wooden counter in front, the warm shop window and a shelf of colourful felt books with plain spines softly out of focus behind.
LIGHT: soft warm late-morning light.
SCENE: MONGLE in close-up, left of the centre, filling about half of the frame, standing on the counter with its whole dome leaning back in surprise, eyes round. On the counter right next to Mongle, to the right, exactly where a book should be, stands a little tea set on a small plain wooden tray: one small round sage-green felt teapot with a short spout and one short straight solid side handle (a plain stick, not a loop), and beside it one small handle-less sage-green felt teacup, like a Korean teacup, with one soft wavy wisp of white felt steam rising above it (not a circle, not a loop). The teapot is about as tall as Mongle. It must read at once as tea served at the counter instead of a book. Mongle stares at the tea set, baffled, as if it had asked for something else. No other objects on the counter.
LAYOUT: Mongle and the tea set both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_BOOK),
    # ── 일곱째 날, 학교(유호님 12-05 「웅 진행해」). 쪽지에 학만 써서 택시가 학(두루미)이 있는 못에 내려 준다 ──
    # 오늘의 장면(7일째) — 간판 「학교」. ㅎ(꼭지와 가로획 한 조각, 동그라미 한 조각), ㅏ, 받침 ㄱ, 교의 ㄱ, ㅛ가 따로 떨어진 여섯 조각
    "day7": (PORTRAIT, TAIL_HAKGYO, """PLACE: the little school in the school reference image, seen straight from the street in front of its gate: two chunky cream felt stone pillars, two small open wooden gates, a smooth plain sandy felt path leading in (no gravel, no pebbles), and behind it the cream felt school building with a small square tower, warm lit windows and a few wide entrance steps; the big round felt tree on the right, round green bushes beside the pillars.
LIGHT: soft golden afternoon sun, a warm pale sky, long gentle shadows, the school windows glowing warm.
SIGN: above the gate, held up between the two pillars, hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 학교 (the Korean word for 'school'). Copy them exactly from the word reference image: 학 on the left, made of ㅎ (a short upright tick standing on one flat bar, with one round ring under the bar — the tick-and-bar is one piece and the ring is another), ㅏ to the right of ㅎ (one tall upright stroke with one short stroke pointing RIGHT from its middle), and ㄱ underneath both of them (one flat bar whose right end bends straight down); 교 on the right, made of ㄱ on top (one flat bar whose right end bends down) and ㅛ under it (TWO short upright strokes standing on one long flat bar). They are six separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep navy felt.
SCENE: MONGLE stands on the path just in front of the open gate, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus path) — buttons will sit there.""", REF_SCHOOLSIGN),

    # 글자 만들기(7일째) — 교실 앞의 커다란 교탁. 학교를 다 만들면 몽글 머리에 학사모가 내려앉는다(desk7b.txt로 모자만 씌운다).
    # 칠판은 짙어서 아는 조각이 묻히므로 만드는 판은 크림색 교탁 앞판이다. 위 가장자리를 정면 높이에서 봐 책상 위가 보이지 않게 한다
    "desk7": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the front of a little felt classroom inside the same school. On the classroom floor stands one big felt teacher's desk, much bigger than the mascot: a low, wide, solid desk, wider than it is tall. Its front is one flat panel of warm oatmeal-cream felt with one thin honey-coloured wooden edge around it, and the panel reaches all the way down to the floor, so no legs show. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its top edge, so the top edge is one straight line and the desk top cannot be seen at all. The front is completely EMPTY — plain even felt with no letters, patches, buttons, drawers, handles, stitches or marks. Behind the desk, a big plain sage-green felt chalkboard on the wall (completely blank: no writing, no chalk marks, no drawings) and a tall window with warm afternoon light, softly out of focus.
LIGHT: soft warm afternoon light from the left, even across the whole front of the desk.
SCENE: MONGLE peeks over the top edge of the desk from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the edge, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is on or around the desk.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head; the flat front of the desk fills from 28% to 72% of the height and about 84% of the width; the bottom 28% is the plain wooden classroom floor in front of the desk, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the floor and on the front by the app, so keep both perfectly clear.""", REF_DESKBOX),

    # 글자를 닮은 물건(7일째) — ㅎ은 모자 쓴 해(옛 한글 단계의 기억 그림과 같은 생각). 꼭지는 공이 아닌 짧은 기둥, 챙은 옆에서 본 납작한 막대
    "sunhat": (SQUARE, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly ONE needle-felt object, centred, filling about 74% of the image height, seen straight from the front: a little round felt sun wearing a flat hat. From top to bottom: one short upright red felt knob on the middle of the hat, a short solid stub standing straight up (not a ball, not a pompom); directly under it, one wide, flat, round cream felt hat brim seen exactly edge-on from the side, so it reads as one thick, flat, straight horizontal bar, a little wider than the sun; directly under the brim, one perfectly round warm-orange felt ball, the sun, with smooth plain felt. The sun has NO face, NO eyes, NO mouth, NO rays and NO glow.
SILHOUETTE: the whole object must follow the letter shape in the second reference image: one short upright stroke on top, one flat horizontal bar under it, and one round shape below. Keep it simple and chunky so the shape reads at a glance.
LIGHT: soft, even light from the upper left. Under the object only a very small, very faint contact shadow.
There is NO mascot, no character and no face anywhere in this image.""", REF_SUNHAT),

    # 몽글 도와주기(7일째) — 택시 기사에게 「학」만 보여 줘서 학(두루미)이 사는 못에 내렸다
    "crane": (SQUARE, TAIL_NO_TEXT, """PLACE: the grassy edge of a small calm pond in a quiet felt park: a wide plain soft-green felt bank in front, smooth pale-blue felt water behind with a few slim reeds, and far behind, softly out of focus, a small park road where one small plain orange felt taxi waits with a blank cream roof light.
LIGHT: soft golden afternoon light.
SCENE: MONGLE in close-up, left of the centre, filling about a third of the frame, standing on the bank with its whole dome leaning back in surprise, eyes round. Right next to Mongle, to the right, stands one needle-felted red-crowned crane, about twice as tall as Mongle: a smooth white wool body, a long slender black neck, a small head with a white back and one small solid red felt patch on its crown, a long straight pale beak, plain glossy black bead eyes with no whites, two long thin dark legs, and a soft black plume of feathers at its tail. The crane stands calmly on the bank and looks down at Mongle. It must read at once as a crane, the tall elegant bird. Mongle stares up at the crane, baffled, as if it had asked to be taken somewhere else.
LAYOUT: Mongle and the crane both sit in the middle band of the image, between 18% and 82% of its height; leave calm space all around them."""),

    # 쪽지를 학교로 고치면 학교 앞에 내린다(간판은 몽글 뒤 카메라 쪽이라 그림에 없다)
    "gotschool": (SQUARE, TAIL_NO_TEXT, """PLACE: just inside the open gate of the same little school: a smooth plain sandy felt path in front (no gravel, no pebbles), and the cream felt school building with its small square tower, warm lit windows and wide entrance steps, and the big round felt tree, softly out of focus behind. The signboard over the gate is behind the camera and not in the image.
LIGHT: warm golden afternoon light.
SCENE: MONGLE in close-up, centred, filling about half of the frame, caught in a small happy hop just above the path, its dome squashed a little wider, with a soft shadow on the path under it. Mongle keeps its normal plain glossy black bead eyes, open and round — NOT stars, NOT hearts, NOT closed, and no mouth. The joy shows only in the hop and the squash.
LAYOUT: Mongle sits in the middle band of the image, between 25% and 80% of its height; leave calm space all around it.""", REF_SCHOOL),

    # ── 둘째 주 길 — 오른쪽 아래 버스 정류장에서 왼쪽 위 대학교 정문까지 오르는 대학가 한 판. 첫 주 길과 같은 세계, 거꾸로 감기는 길 ──
    "street2": (PORTRAIT, TAIL_STREET2, """PLACE: a second little needle-felt neighbourhood of Seoul, a lively university town, built like a miniature model on a table and seen from a high three-quarter angle, exactly like the first street in reference image (2): the same camera height, the same size of shops and signs, the same felt craft. It must feel like a NEW place: warm red-brick and cream felt buildings, some shops two storeys tall, low felt stone walls and round trees. One gently winding street climbs from the bottom RIGHT of the image to the top LEFT. Along it, alternating right and left, from bottom to top, sit seven places, each clearly separate and easy to tell apart, each with one big flat felt sign facing the camera with one short Korean word in big chunky cream felt letters:
(1) at the bottom right, a bus stop: a small roofed felt shelter with a wooden bench, a little rounded felt city bus in soft mint green and cream waiting beside it, and one big flat sign on a sturdy post next to the shelter — sign 버스 (deep teal board);
(2) a little milk shop with a sky-blue awning and plain felt milk bottles and cartons in the window — sign 우유 (deep navy board);
(3) a pizza shop with one round felt pizza on a wooden board in the window — sign 피자 (deep brick-red board);
(4) a pharmacy with neat felt shelves of small plain boxes in the window — sign 약국 (deep forest-green board);
(5) a cake shop with a pink awning and one tall felt layer cake in the window — sign 케이크 (deep plum board);
(6) a toast stall: a small wooden street-food cart with a warm griddle and a stack of felt toast sandwiches — sign 토스트 (deep chocolate-brown board);
(7) at the top left, a university gate: two tall red-brick pillars joined by one wide flat beam, and behind it a calm campus of red-brick buildings with one tall square tower — sign 대학교 (deep navy board across the beam).
Each sign is big enough to read at a glance, and every word is spelled exactly as written here.
LIGHT: early-morning light at the bottom of the street turning gradually into warm evening light at the top.
LAYOUT: the street fills the whole image from bottom to top; keep the seven places spread evenly so each one can be tapped; keep all seven places inside the middle 82% of the image width, with only trees and bushes in the outer 9% on each side; keep the top 10% calm (soft evening sky over far hills) and the bottom 6% calm (plain pavement and bushes).""", REF_STREET2),

    # ── 여덟째 날, 버스(둘째 주 첫날). 쪽지에 버거라고 써서 버스 대신 버거를 받는다 ──
    # 오늘의 장면(8일째) — 간판 「버스」. ㅂ, ㅓ, ㅅ, ㅡ가 따로 떨어진 네 조각(이미 아는 ㅂ ㅓ는 늘 켜 둔다)
    "day8": (PORTRAIT, TAIL_BEOSEU, """PLACE: the bus stop in the bus stop reference image, seen straight from the pavement in front of it: the small roofed felt shelter with its wooden bench on the LEFT, round green bushes, and behind it the red-brick felt street of the university town softly out of focus. The little bus is not here yet.
LIGHT: soft early-morning sun, pale blue sky, long gentle shadows.
SIGN: right of the shelter, on one sturdy post, one big flat felt signboard facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 버스 (the Korean word for 'bus'). Copy them exactly from the word reference image: 버 on the left, made of ㅂ (two upright strokes joined by two flat bars, like a little ladder) and ㅓ to its right (one tall upright stroke with one short stroke pointing LEFT from its middle); 스 on the right, made of ㅅ on top (two strokes leaning on each other like a tent, the right one starting from the middle of the left one) and ㅡ under it (one long flat bar). They are four separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep teal felt.
SCENE: MONGLE stands on the pavement in front of the sign post, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_BUSSIGN),

    # 글자 만들기(8일째) — 정류장의 커다란 빈 안내판. 버스를 다 만들면 판 뒤 왼쪽에 버스가 들어온다(bus8b.txt로 버스만 그린다).
    "board8": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the same little bus stop on the red-brick street of the university town. On the pavement stands one big felt bus stop board, much bigger than the mascot: a low, wide, solid board, wider than it is tall, standing on the ground. Its front is one flat panel of warm oatmeal-cream felt with one thin deep teal felt edge around it, and the panel reaches all the way down to the pavement, so no legs or posts show. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its top edge, so the top edge is one straight line. The front is completely EMPTY — plain even felt with no letters, maps, timetables, patches, buttons, stitches or marks. Behind the board, the empty street and soft red-brick felt shops, softly out of focus; the bus is not here yet.
LIGHT: soft early-morning light from the left, even across the whole front of the board.
SCENE: MONGLE peeks over the top edge of the board from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the edge, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is on or around the board.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head, with calm empty street on the LEFT half; the flat front of the board fills from 28% to 72% of the height and about 84% of the width; the bottom 28% is the plain pavement in front of the board, a broad, calm, completely empty, evenly lit surface of smooth pale-grey felt. Loose letters will be laid on the pavement and on the front by the app, so keep both perfectly clear.""", REF_SIGNBOX),

    # 글자를 닮은 물건(8일째) — ㅅ은 산(한글 단계의 기억 그림과 같은 생각). 두 획만 펠트로 세우면 산이 아니라 눈 얹은 ㅅ으로 읽혔다(여덟째 날 맹검). 속이 찬 산 몸에 능선만 ㅅ을 닮게
    "san": (SQUARE, TAIL_NO_TEXT, """PLACE: no place at all. A perfectly plain, flat, pure white studio background with no texture, no horizon line, no table edge and no gradient.
SUBJECT: exactly ONE needle-felt object, centred, filling about 70% of the image height, seen straight from the front: a little felt MOUNTAIN that reads at once as a real mountain, never as a letter. It is one solid, filled mountain body standing on a flat base, not two thin strokes. Its ridge line follows the letter shape in the second reference image: a long left slope rises from the bottom left to one sharp summit; a second, lower ridge starts on the right side a little below the summit and runs down to the bottom right, like the mountain's shoulder. The whole area under both slopes is filled with mountain, down to the base. Smooth deep green felt with two or three soft, slightly lighter green felt folds running down the slopes, a small cream felt snowcap on the summit only, and three or four tiny round dark-green felt pine trees standing along the base. Keep it chunky and simple so it reads as a mountain at a glance. The mountain has NO face, no paths, no buildings and no marks.
LIGHT: soft, even light from the upper left. Under the object only a very small, very faint contact shadow.
There is NO mascot, no character and no face anywhere in this image.""", REF_SAN),

    # 몽글 도와주기(8일째) — 쪽지에 버스 대신 버거라고 써서 버거가 왔다. 깨는 점처럼 보이지 않게 빵에 깨를 두지 않는다
    "burger8": (SQUARE, TAIL_NO_TEXT, """PLACE: on the wooden bench of the same little bus stop: the roofed felt shelter around it, and behind it the red-brick felt street of the university town softly out of focus. The bus is not here.
LIGHT: soft morning light.
SCENE: MONGLE in close-up, left of the centre, filling about a third of the frame, standing on the bench with its whole dome leaning back in surprise, eyes round. On the bench right next to Mongle, to the right, sits one big needle-felted BURGER, a little taller than Mongle: a soft round golden bun on top with a smooth plain surface (no sesame seeds, no dots), one frilly green felt lettuce leaf, one square yellow felt cheese slice drooping at the corners, one thick brown felt patty, and the flat bottom bun. It must read at once as a burger delivered to the bus stop instead of a bus. Mongle stares at the burger, baffled, as if it had asked for something else. No other objects on the bench.
LAYOUT: Mongle and the burger both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_BUSSTOP),

    # ── 아홉째 날, 우유(둘째 주 둘째 날). 쪽지에 오이라고 써서 우유 대신 오이를 받는다 ──
    # 오늘의 장면(9일째) — 간판 「우유」. 위의 ㅇ 둘(소리 없는 자리라 늘 켜 둔다)과 아래의 ㅜ, ㅠ가 따로 떨어진 네 조각
    "day9": (PORTRAIT, TAIL_UYU, """PLACE: the little milk shop in the milk shop reference image, seen straight from the street in front of it: rose-terracotta felt roof, cream felt walls, a sky-blue and cream striped awning over a wide warm window with a few plain felt milk bottles (cream milk, smooth sky-blue caps) and plain milk cartons (cream with one plain sky-blue panel), and round lilac felt hydrangea bushes at both sides.
LIGHT: soft morning sun, pale blue sky, long gentle shadows, the shop window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 우유 (the Korean word for 'milk'). Copy them exactly from the word reference image: 우 on the left, made of the round consonant ㅇ on top (one plain round felt circle) and ㅜ under it (one long flat bar with one short stroke hanging straight down from its middle); 유 on the right, made of the same round ㅇ on top and ㅠ under it (one long flat bar with two short strokes hanging straight down from it). They are four separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep navy felt.
SCENE: MONGLE stands on the pavement in front of the milk shop, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_MILKSIGN),

    # 글자 만들기(9일째) — 우유 가게 계산대의 커다란 우유 상자. 우유를 다 만들면 상자 왼쪽 반에 우유병이 선다(board9b.txt로 병만 그린다).
    # 옆면에 손잡이 구멍이나 격자(고리 · 구멍 금지)가 생기지 않게 속이 찬 옆면으로 둔다
    "board9": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little milk shop. On the counter stands one big felt milk crate, much bigger than the mascot: a low, wide, open-topped crate, wider than it is tall, with plain smooth solid sky-blue felt sides (no slots, no holes, no grid) and no handles. Its front is one flat panel of warm oatmeal-cream felt with one thin sky-blue felt edge around it. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its top edge, so the top edge is one straight line and the inside of the crate cannot be seen at all. The front is completely EMPTY — plain even felt with no letters, patches, buttons, stitches, slots or marks. Behind the crate, the warm shop window and one wooden shelf with a few plain cream felt milk bottles with sky-blue caps, softly out of focus.
LIGHT: soft warm morning light from the left, even across the whole front of the crate.
SCENE: MONGLE peeks over the top edge of the crate from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the edge, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is in or around the crate: no milk in it yet.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head, with calm empty space on the LEFT half; the flat front of the crate fills from 28% to 72% of the height and about 84% of the width; the bottom 28% is the plain wooden counter top in front of the crate, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_CRATE9),

    # 몽글 도와주기(9일째) — 쪽지에 우유 대신 오이라고 써서 오이가 나왔다. 오이 껍질의 돌기와 씨는 점 무늬라 매끈한 줄무늬로만
    "cucumber9": (SQUARE, TAIL_NO_TEXT, """PLACE: at the counter of the same little milk shop: a wide plain wooden counter in front, and behind it the warm shop window and one wooden shelf with a few plain cream felt milk bottles with sky-blue caps, softly out of focus.
LIGHT: soft warm morning light.
SCENE: MONGLE in close-up, left of the centre, filling about a third of the frame, standing on the counter with its whole dome leaning back in surprise, eyes round. On the counter right next to Mongle, to the right, exactly where a bottle of milk should be, lies one big needle-felted CUCUMBER on its side, longer than Mongle is wide: one long, gently curved, smooth deep-green felt body with a few soft lighter-green stripes running along its length, rounded ends, and at one end a short green felt stem with one small yellow felt flower. Its skin is perfectly smooth: no bumps, no spikes, no dots, no seeds, and it is whole, not sliced. It must read at once as a cucumber handed over at the counter instead of milk. Mongle stares at the cucumber, baffled, as if it had asked for something else. No other objects on the counter.
LAYOUT: Mongle and the cucumber both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_MILKSHOP),

    # ── 열째 날, 피자(둘째 주 셋째 날). 쪽지에 피사라고 써서 피자 대신 피사의 사탑 기념품을 받는다 ──
    # 오늘의 장면(10일째) — 간판 「피자」. 이미 아는 피(ㅍ, ㅣ)와 ㅏ는 늘 켜 두고 오늘 배우는 ㅈ만 끈다. 네 조각이 가로로 떨어져 있다.
    # 길 그림의 피자 가게 옆 화분에는 작은 분홍 꽃이 빽빽해(빽빽한 점 금지) 꽃 없는 초록 덤불로 둔다
    "day10": (PORTRAIT, TAIL_PIJA, """PLACE: the little pizza place in the pizza place reference image, seen straight from the street in front of it: terracotta felt roof, cream felt walls, a rose-red and cream striped scalloped awning over a wide warm window that shows one big round felt pizza on a wooden stand (golden crust, creamy cheese, a few soft red pepper strips and green basil leaves, nothing else on it), a wooden door with warm lit arched panes, and plain round green felt bushes at both sides with no flowers.
LIGHT: soft morning sun, pale blue sky, long gentle shadows, the shop window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 피자 (the Korean word for 'pizza'). Copy them exactly from the word reference image: 피 on the left, made of the consonant ㅍ (two flat bars, one on top and one at the bottom, joined by two short upright strokes between them) and, right of it, ㅣ (one tall straight upright bar); 자 on the right, made of the consonant ㅈ (one flat bar on top with a short stem under its middle that splits into two legs spreading down to the left and to the right, like a little tent with a flat roof) and, right of it, ㅏ (one tall upright bar with one short stroke sticking out to the right from its middle). They are four separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep wine-red felt.
SCENE: MONGLE stands on the pavement in front of the pizza place, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_PIZZASIGN),

    # 글자 만들기(10일째) — 피자 가게 계산대에 세워 둔 커다란 피자 상자. 피자를 다 만들면 상자의 열린 위 끝에서 피자가 반쯤 솟는다(board10b.txt로 피자만 그린다)
    "board10": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little pizza place. On the counter stands one big flat felt pizza box, much bigger than the mascot, standing UPRIGHT on its long bottom edge like a big picture frame, so that its flat closed lid faces the camera. The box is only as thick as a pizza box, and its top edge is open like the mouth of a big envelope. The lid is one flat panel of warm oatmeal-cream felt, the colour of cardboard, with one thin deep wine-red felt edge around it. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its top edge, so the top edge is one straight line and the inside of the box cannot be seen at all. The front is completely EMPTY — plain even felt with no letters, logos, pictures, patches, buttons, stitches or marks. Behind the box, the warm shop window and one wooden shelf with a few plain flat pizza boxes lying in a stack, softly out of focus.
LIGHT: soft warm morning light from the left, even across the whole front of the box.
SCENE: MONGLE peeks over the top edge of the box from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the edge, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is in or around the box: no pizza in sight yet.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head, with calm empty space on the LEFT half; the flat front of the box fills from 28% to 72% of the height and about 84% of the width; the bottom 28% is the plain wooden counter top in front of the box, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_BOX10),

    # 몽글 도와주기(10일째) — 쪽지에 피자 대신 피사라고 써서 피사의 사탑 기념품이 나왔다. 탑의 아치 회랑은 구멍이 줄지어 선 무늬라 매끈한 벽과 기둥 솔기만
    "pisa10": (SQUARE, TAIL_NO_TEXT, """PLACE: at the counter of the same little pizza place: a wide plain wooden counter in front, and behind it the warm shop window and one wooden shelf with a few plain flat pizza boxes lying in a stack, softly out of focus.
LIGHT: soft warm morning light.
SCENE: MONGLE in close-up, left of the centre, filling about a third of the frame, standing on the counter with its whole dome leaning back in surprise, eyes round. On the counter right next to Mongle, to the right, exactly where a pizza should be, stands one needle-felted souvenir model of the LEANING TOWER OF PISA, a little taller than Mongle: a round cream-white felt tower of six stacked round tiers with a slightly narrower round bell chamber on top, clearly leaning to one side at a steep angle, on a small round felt base. Its walls are smooth and solid, with only soft thin bands between the tiers and faint upright seams like columns: no windows, no arches, no openings, no holes and no dots. It must read at once as the Leaning Tower of Pisa handed over at the counter instead of a pizza. Mongle stares at the tower, baffled, as if it had asked for something else. No other objects on the counter.
LAYOUT: Mongle and the tower both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_PIZZASHOP),

    # ── 열한째 날, 약국(둘째 주 넷째 날). 약을 사러 가며 쪽지에 약 대신 역이라고 써서 지하철역에 와 버린다 ──
    # 오늘의 장면(11일째) — 간판 「약국」. 약의 ㅇ, ㅑ, 받침 ㄱ과 국의 ㄱ, ㅜ, 받침 ㄱ이 따로 떨어진 여섯 조각(오늘 배우는 ㅑ만 끈다).
    # 길 그림의 약국 옆에도 작은 분홍 꽃이 있어(빽빽한 점 금지) 꽃 없는 초록 덤불로 둔다
    "day11": (PORTRAIT, TAIL_YAKGUK, """PLACE: the little pharmacy in the pharmacy reference image, seen straight from the street in front of it: terracotta felt roof, cream felt walls, a thick sage-green felt awning over a wide warm window with two wooden shelves of small plain pastel felt boxes (cream, rose, sky-blue and sage-green, with no labels), a wooden door with warm lit square panes, a small round green bush in a cream pot by the door, and plain round green felt bushes at both sides with no flowers.
LIGHT: bright late-morning sun, a clear pale blue sky, short soft shadows, the shop window glowing warm.
SIGN: above the awning hangs one big flat felt signboard, facing the camera straight on (not tilted, no perspective), placed in the upper middle of the image, fully visible and in sharp focus, with wide margins around it. On the board, exactly TWO large Korean Hangul syllables made of thick cream felt: 약국 (the Korean word for 'pharmacy'). Copy them exactly from the word reference image: 약 on the left, made of the round consonant ㅇ on the upper left (one plain round felt circle), ㅑ to the right of it (one tall upright stroke with TWO short strokes pointing RIGHT from it, one above the other), and ㄱ underneath both of them (one flat bar whose right end bends straight down); 국 on the right, made of ㄱ on top (one flat bar whose right end bends down), ㅜ under it (one long flat bar with one short stroke hanging straight down from its middle), and ㄱ at the bottom (one flat bar whose right end bends straight down). They are six separate pieces of felt: leave a clear narrow gap of dark board around every piece, so that no piece touches another. Nothing else on the board. The board itself is deep forest-green felt.
SCENE: MONGLE stands on the pavement in front of the pharmacy, in the lower middle of the image, its whole dome leaning back a little as it looks up at the sign, eyes round.
LAYOUT: the sign high, Mongle low, clearly apart. Keep the BOTTOM 24% of the image calm and plain (soft out-of-focus pavement) — buttons will sit there.""", REF_PHARMSIGN),

    # 글자 만들기(11일째) — 약국 계산대에 세워 둔 커다란 약 봉투. 약국을 다 만들면 봉투의 열린 위 끝에서 약상자와 약병이 반쯤 솟는다(board11b.txt로 약만 그린다)
    "board11": (PORTRAIT, TAIL_NO_TEXT, """PLACE: the wooden counter inside the same little pharmacy. On the counter stands one big flat felt pharmacy paper bag, much bigger than the mascot, standing UPRIGHT on its bottom edge, wider than it is tall, so that its flat front faces the camera. The bag is only a little thicker than an envelope, and its top edge is open and straight, like the mouth of a big envelope. The front is one flat panel of warm oatmeal-cream felt, the colour of a paper bag, with one thin deep forest-green felt edge around it. Its front faces the camera perfectly straight on: no tilt, no perspective, sides vertical, bottom edge horizontal. The camera is exactly level with its top edge, so the top edge is one straight line and the inside of the bag cannot be seen at all. The front is completely EMPTY — plain even felt with no letters, logos, crosses, pictures, patches, buttons, stitches or marks. Behind the bag, the warm shop window and wooden shelves of small plain pastel felt boxes, softly out of focus.
LIGHT: soft warm late-morning light from the left, even across the whole front of the bag.
SCENE: MONGLE peeks over the top edge of the bag from BEHIND it, right of the centre: only the upper half of its dome and its two round eyes show above the edge, nothing in front of its face, looking down at the empty front, curious and eager. Nothing else is in or around the bag: no medicine in sight yet.
LAYOUT, from top to bottom of the image: the top 28% is the soft background with Mongle's head, with calm empty space on the LEFT half; the flat front of the bag fills from 28% to 72% of the height and about 84% of the width; the bottom 28% is the plain wooden counter top in front of the bag, a broad, calm, completely empty, evenly lit surface in honey-coloured felt-wood. Loose letters will be laid on the counter and on the front by the app, so keep both perfectly clear.""", REF_BAG11),

    # 몽글 도와주기(11일째) — 약을 사러 가며 쪽지에 약 대신 역이라고 써서 지하철역 승강장에 와 버렸다. 점자 블록은 점 무늬라 매끈한 노란 띠로, 타일과 노선도와 글은 없다
    "station11": (SQUARE, TAIL_STATION, """PLACE: a calm little felt subway platform: a plain smooth pale-grey felt floor with one plain smooth soft-yellow felt stripe along the platform edge (a flat solid stripe with no bumps and no dots), smooth plain cream felt walls with no tiles, no posters and no signs, and long soft light strips along the ceiling. Behind the platform waits a little rounded felt subway train in soft sky-blue and cream, its wide doors open, warm light inside, softly out of focus.
LIGHT: cool soft platform light with warm light spilling from the open train doors.
SCENE: MONGLE in close-up, left of the centre, filling about a third of the frame, standing on the platform with its whole dome leaning back in surprise, eyes round. Behind Mongle, to the right, the little train waits with its doors open. It must read at once as a subway station. Mongle stares at the train, baffled, as if it had wanted to go somewhere else.
LAYOUT: Mongle sits in the middle band of the image, between 25% and 80% of its height, with the train behind it; leave calm space all around Mongle."""),

    # 쪽지를 약으로 고치면 약국 계산대에서 약을 받는다(장면이 바뀌는 고침: 일곱째 날 학 → 학교와 같다)
    "gotmed11": (SQUARE, TAIL_MED, """PLACE: at the counter of the same little pharmacy: a wide plain wooden counter in front, and behind it wooden shelves of small plain pastel felt boxes (cream, rose, sky-blue and sage-green, with no labels) and the warm shop window, softly out of focus.
LIGHT: soft warm late-morning light.
SCENE: MONGLE in close-up, left of the centre, filling about a third of the frame, caught in a small happy hop just above the counter, its dome squashed a little wider, with a soft shadow on the counter under it. Mongle keeps its normal plain glossy black bead eyes, open and round — NOT stars, NOT hearts, NOT closed, and no mouth. The joy shows only in the hop and the squash. On the counter right next to Mongle, to the right, stand the medicine it came for: one small plain cream felt medicine box, upright, and beside it one small amber felt medicine bottle with a smooth cream cap, both with no labels, letters, crosses or marks. They must read at once as medicine from the pharmacy. No other objects on the counter.
LAYOUT: Mongle and the medicine both sit in the middle band of the image, between 25% and 80% of its height; leave calm space all around them.""", REF_PHARMACY),
}


# 있는 그림에서 한 가지만 바꿔 그리는 지시문(첫 참고 그림이 고칠 장면이다). 나머지는 화면에서 그대로 겹쳐 바뀐다.
EDIT = """Use your image generation tool to create exactly ONE image by EDITING the first attached image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

"""
EDIT_TAIL = """

Everything stays needle-felt and wool craft. No text, letters, numbers, symbols or watermarks anywhere. No rings, holes or dense dot patterns anywhere.
"""
EDITS = {
    # 화분 상자의 봉오리가 피어난 모습
    "planter2": """Image 1 is the finished picture to edit. Image 2 shows how the open tulips of this shop look.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, flower box, empty front, green edge, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the three closed green buds have just opened into three big, round, full tulips with smooth plain petals: from left to right rose, cream and yellow. They grow from the same stems in the same places, and the leaves stay the same. The flowers do not cover any part of the mascot's face and do not hang over the front of the box.""",
    # 포장 속 공이 진짜 꽃으로
    "gotflower": """Image 1 is the finished picture to edit. Image 2 shows how the tulips of this shop look.

Keep Image 1 exactly as it is — the same square frame, camera, ledge, shop, background and light, the same cream wrapping with its rose-pink ribbon in the same place — and change TWO things only: (1) the ball is gone, and the wrapping now holds a full bunch of five smooth felt tulips in rose, cream and yellow with a few plain green leaves; (2) the mascot is caught in a small happy hop just above the ledge: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the ledge under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 하루 끝(3일째): 같은 방에 꽃과 공이 늘었다
    "dayend3": """Image 1 is the finished picture to edit. Image 2 shows the felt ball, Image 3 shows how the tulips look.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the same sleeping mascot with its closed eyes, the same colours and evening light — and change TWO things only: (1) the loaf of bread is gone; on the same small wooden tray there now stands one plain round cream felt vase with three smooth felt tulips: rose, cream and yellow; (2) the round felt ball from Image 2 rests on the wooden floor just in front of the mattress, between the mattress and the tray, about a third as tall as the mascot.""",
    # 머그에 커피가 차서 김이 오른다(몽글과 겹치지 않게 왼쪽 반에서만)
    "mug2": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, mug, empty front, navy stripes, handle, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the big mug is now full of hot coffee, so three soft wavy wisps of white felt steam rise from the LEFT half of its rim up into the background (gentle S-shaped wisps — not circles, not loops, not spirals). The steam does not cover any part of the mascot, does not touch the handle and does not hang over the front of the mug.""",
    # 주문을 고치면 휴지 대신 커피가 나온다. 저녁 방 쟁반의 컵과 같은 테이크아웃 컵
    # (첫 판의 손잡이 없는 크림색 컵은 마시멜로처럼 읽혀 다시 그렸다, 12-05)
    "gotcoffee": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same square frame, camera, counter, wooden tray, café, background and light — and change TWO things only: (1) the box of tissues is gone, and on the same tray there now stands one takeaway coffee cup as tall as the box was: plain cream felt with a wide plain chocolate-brown felt sleeve around its middle and a smooth domed cream lid that has no hole and no opening, seen from the side, with one soft wavy wisp of white felt steam rising just above the lid (not a circle, not a loop). It must read at once as a hot coffee to go; (2) the mascot is caught in a small happy hop just above the counter: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the counter under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 냄비에 라면이 차서 면이 솟고 김이 오른다(몽글과 겹치지 않게 왼쪽 반에서만)
    "pot2": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, pot, empty front, brick-red stripes, handles, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the big pot is now full of hot ramen, so a soft rounded heap of curly golden yarn noodles rises just above the LEFT half of its rim, with one soft fried egg (white, with one round yellow yolk) resting on top, and two soft wavy wisps of white felt steam rise from the noodles (gentle S-shaped wisps — not circles, not loops, not spirals). The noodles, egg and steam stay on the left half: they do not cover any part of the mascot, do not touch the handles and do not hang over the front of the pot.""",
    # 주문을 고치면 라마 대신 라면이 나온다. 라면집 창가의 붉은 그릇과 같은 그릇
    "gotramen": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same square frame, camera, counter, shop, background and light — and change TWO things only: (1) the llama is gone, and in its place on the counter there now stands one round brick-red felt ramen bowl seen from the side at counter height, about half as tall as the mascot, holding a soft heap of curly golden yarn noodles that rises just above its rim, with one soft fried egg on top, one pair of plain wooden chopsticks resting across the rim, and one soft wavy wisp of white felt steam rising above it (not a circle, not a loop). It must read at once as a hot bowl of ramen; (2) the mascot is caught in a small happy hop just above the counter: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the counter under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 하루 끝(5일째): 같은 방 바닥에 라면 그릇이 늘었다
    "dayend5": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball on the floor, the same sleeping mascot with its closed eyes, the same colours and evening light — and change ONE thing only: on the wooden floor beside the felt ball there now sits one small round brick-red felt ramen bowl seen from the side, with a soft heap of curly golden yarn noodles just above its rim and one pair of plain wooden chopsticks resting across it.""",
    # 하루 끝(4일째): 같은 방 쟁반에 커피 컵이 늘었다
    "dayend4": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips on the tray, the felt ball on the floor, the same sleeping mascot with its closed eyes, the same colours and evening light — and change ONE thing only: on the same small wooden tray, next to the vase, there now stands one small takeaway coffee cup of plain cream felt with a plain brown felt sleeve and a smooth domed cream lid that has no hole and no opening, seen from the side.""",
    # 상자에 책이 꽂힌다(몽글과 겹치지 않게 왼쪽 반에서만)
    "crate2": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, crate, empty front, green edge, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the crate is now full of books, so a neat row of six or seven felt books stands upright inside the LEFT half of the crate, their tops rising a little above its top edge: smooth plain spines in brick red, slate blue, orange, sage and pink, with no titles, letters or marks. The books stay on the left half: they do not cover any part of the mascot and do not hang over the front of the crate.""",
    # 쪽지를 고치면 차 대신 책이 나온다
    "gotbook": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same square frame, camera, counter, shop, background and light — and change TWO things only: (1) the tray, teapot, teacup and steam are gone, and in their place on the counter there now stands one closed felt book, upright, about as tall as the mascot, its front cover turned a little towards the camera: a smooth plain slate-blue felt cover with a cream felt page edge, and one thin rose-pink ribbon bookmark peeking out at the bottom. The cover has no title, letters, pictures or marks. It must read at once as a book; (2) the mascot is caught in a small happy hop just above the counter: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the counter under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 하루 끝(6일째): 같은 방 바닥에 책 한 권이 늘었다
    "dayend6": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball and the ramen bowl on the floor, the same sleeping mascot with its closed eyes, the same colours and evening light — and change ONE thing only: on the wooden floor between the mattress and the ramen bowl there now lies one small closed felt book with a smooth plain slate-blue cover, a cream page edge and one thin rose-pink ribbon bookmark peeking out. The cover has no title, letters or marks.""",
    # 교탁 뒤 몽글 머리에 학사모(이 차이만 오려 내려앉힌다)
    "desk7b": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, desk, empty front, wooden edge, floor, chalkboard, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the mascot now wears one small deep-navy felt graduation cap, sitting level on the very top of its dome: a flat square top on a short round band, with one short cream wool tassel hanging down at its right side. The cap is small, about half as wide as the mascot, and does not cover its eyes.""",
    # 안내판 뒤 왼쪽으로 버스가 들어온다(이 차이만 오려 화면이 미끄러져 들어오게 한다)
    "board8b": """Image 1 is the finished picture to edit. Image 2 shows the little city bus of this street.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, board, empty front, teal edge, pavement, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the little city bus from Image 2 has pulled in behind the board on the LEFT half of the image, facing left, so its upper part shows above the board's top edge: its rounded mint-green and cream felt roof and a row of three warm lit windows, with nobody inside. The bus stays on the left half: it does not touch or cover any part of the mascot, and it does not hang over the front of the board.""",
    # 쪽지를 버스로 고치면 버거 대신 버스가 온다
    "gotbus8": """Image 1 is the finished picture to edit. Image 2 shows the little city bus of this street.

Keep Image 1 exactly as it is — the same square frame, camera, bench, shelter, street, background and light — and change TWO things only: (1) the burger is gone, and right behind the bench the little city bus from Image 2 has pulled in and stopped, filling the right half of the background, its front door open, with nobody inside; (2) the mascot is caught in a small happy hop just above the bench: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the bench under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 하루 끝(8일째): 같은 방 바닥에 버거가 늘었다(잘못 받은 물건도 방에 남는다: 열쇠 · 공처럼)
    "dayend8": """Image 1 is the finished picture to edit. Image 2 shows the felt burger.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball, the ramen bowl and the book on the floor, the same sleeping mascot with its graduation cap and closed eyes, the same colours and evening light — and change ONE thing only: on the wooden floor in front of the ramen bowl there now sits the felt burger from Image 2, small, about half as tall as the ramen bowl: a smooth golden bun with no seeds, a green lettuce frill, a yellow cheese slice and a brown patty.""",
    # 하루 끝(7일째): 같은 방에서 잠든 몽글이 학사모를 썼다(한 주의 끝)
    "dayend7": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball, the ramen bowl and the book on the floor, the same sleeping mascot with its closed eyes, the same colours and evening light — and change ONE thing only: the sleeping mascot now wears one small deep-navy felt graduation cap, sitting a little tilted on the very top of its dome: a flat square top on a short round band, with one short cream wool tassel hanging down at one side. The cap is small, about half as wide as the mascot, and does not cover its closed eyes.""",
    # 간판 장면 양옆의 수국은 작은 공이 빽빽이 모인 꽃송이라(빽빽한 점 금지) 매끈한 초록 덤불로 바꾼다. 결과는 day9 이름으로 굽는다
    "day9b": """Image 1 is the finished picture to edit.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, milk shop, roof, deep navy signboard with its four separate cream felt letter pieces exactly as they are, striped awning, window with the milk bottles and cartons, pavement, sky and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the two lilac hydrangea bushes at both sides of the shop are replaced by plain round green felt bushes of the same size and place, with smooth even felt and no flowers, berries, balls or dots.""",
    # 우유 상자 왼쪽 반에 우유병 넷이 선다(이 차이만 오려 화면이 피어나게 한다)
    "board9b": """Image 1 is the finished picture to edit. Image 2 shows the milk shop of this street and its milk bottles.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, crate, empty front, sky-blue edge, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: the crate is now full of milk, so four plain felt milk bottles stand upright side by side inside the LEFT half of the crate, their tops rising above its top edge: round-shouldered cream felt bottles full of milk, each with one smooth sky-blue felt cap, with no labels, letters or marks. The bottles stay on the left half: they do not touch or cover any part of the mascot and do not hang over the front of the crate.""",
    # 쪽지를 우유로 고치면 오이 대신 우유가 나온다
    "gotmilk9": """Image 1 is the finished picture to edit. Image 2 shows the milk shop of this street and its milk bottles.

Keep Image 1 exactly as it is — the same square frame, camera, counter, shop, shelf, background and light — and change TWO things only: (1) the cucumber is gone, and in its place on the counter there now stands one plain felt milk bottle, upright, about as tall as the mascot: a round-shouldered cream felt bottle full of milk with one smooth sky-blue felt cap, with no label, letters or marks. It must read at once as a bottle of milk; (2) the mascot is caught in a small happy hop just above the counter: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the counter under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 하루 끝(9일째): 같은 방 바닥에 우유병이 늘었다
    "dayend9": """Image 1 is the finished picture to edit. Image 2 shows the milk shop of this street and its milk bottles.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball, the ramen bowl, the book and the burger on the floor, the same sleeping mascot with its graduation cap and closed eyes, the same colours and evening light — and change ONE thing only: on the wooden floor to the right of the ramen bowl, in front of the tray, there now stands one small plain felt milk bottle, about as tall as the coffee cup: a round-shouldered cream felt bottle full of milk with one smooth sky-blue felt cap, with no label, letters or marks.""",
    # 피자 상자의 열린 위 끝에서 피자가 반쯤 솟는다(이 차이만 오려 화면이 상자에서 밀어 올린다)
    "board10b": """Image 1 is the finished picture to edit. Image 2 shows the pizza place of this street and its pizza.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, box, empty front, wine-red edge, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: one whole round felt pizza has slid halfway up out of the open top edge of the box in its LEFT half, standing upright like a coin coming out of a slot, so that its topped face looks straight at the camera: a golden puffy crust around the edge, red tomato sauce, creamy melted cheese, a few soft red pepper strips and three green basil leaves. About half of the pizza shows above the top edge of the box; the lower half is still hidden inside the box. The pizza stays on the left half: it does not touch or cover any part of the mascot and does not hang over the front of the box. No dots, no pepperoni, no olives, no corn on the pizza.""",
    # 쪽지를 피자로 고치면 탑 대신 피자가 나온다. 계산대 높이의 사진기에서도 피자 윗면이 보이게 받침대에 비스듬히 세운다
    "gotpizza10": """Image 1 is the finished picture to edit. Image 2 shows the pizza place of this street and its pizza.

Keep Image 1 exactly as it is — the same square frame, camera, counter, shop, shelf, background and light — and change TWO things only: (1) the tower is gone, and in its place on the counter there now stands one whole round felt pizza on a round wooden board, propped up on a small wooden stand and tilted steeply towards the camera so that its whole topped face shows: a golden puffy crust, red tomato sauce, creamy melted cheese, a few soft red pepper strips and three green basil leaves, with one soft wavy wisp of white felt steam rising above it (not a circle, not a loop). No dots, no pepperoni, no olives, no corn. It must read at once as a hot pizza; (2) the mascot is caught in a small happy hop just above the counter: its dome is upright instead of leaning back and squashed a little wider, with a soft shadow on the counter under it. Its eyes stay plain glossy black beads, open and round — no stars, no hearts, not closed — and it has no mouth. The joy shows only in the hop.""",
    # 하루 끝(10일째): 같은 방 바닥에 피사의 사탑 기념품이 늘었다(잘못 받은 물건도 방에 남는다: 열쇠 · 공 · 버거처럼)
    "dayend10": """Image 1 is the finished picture to edit. Image 2 shows the felt souvenir tower.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball, the ramen bowl, the book, the burger and the milk bottle on the floor, the same sleeping mascot with its graduation cap and closed eyes, the same colours and evening light — and change ONE thing only: on the wooden floor just right of the milk bottle there now stands the small felt souvenir tower from Image 2, about as tall as the milk bottle: a round cream-white tower of stacked round tiers, clearly leaning to one side, with smooth solid walls and no windows, arches, holes or dots.""",
    # 약 봉투의 열린 위 끝에서 약상자 하나와 약병 둘이 한 덩이로 반쯤 솟는다(이 차이만 오려 화면이 봉투에서 밀어 올린다. 여럿이 떨어지면 큰 덩이만 오려지니 맞닿게 한다)
    "board11b": """Image 1 is the finished picture to edit. Image 2 shows the pharmacy of this street and its shelves of medicine boxes.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, bag, empty front, forest-green edge, counter, background and light, and the same mascot in exactly the same place with the same eyes — and change ONE thing only: a small bundle of medicine has risen halfway up out of the open top edge of the bag in its LEFT half: one plain cream felt medicine box standing upright in the middle and two small amber felt medicine bottles with smooth cream caps, one on each side of it, all three pressed close together so they touch and form one group. About half of the bundle shows above the top edge of the bag; the lower half is still hidden inside the bag. The bundle stays on the left half: it does not touch or cover any part of the mascot and does not hang over the front of the bag. No labels, no crosses, no pills and no dots on anything.""",
    # 하루 끝(11일째): 같은 방 바닥에 약병이 늘었다(탑은 오른쪽 끝이라 그 앞, 버거 오른쪽에 둔다)
    "dayend11": """Image 1 is the finished picture to edit. Image 2 shows the amber felt medicine bottle.

Keep Image 1 exactly as it is — the same portrait 2:3 frame, camera, room, window, curtains, lamp, mattress, blanket, key and tag on the wall, the vase of tulips and the coffee cup on the tray, the felt ball, the ramen bowl, the book, the burger, the milk bottle and the leaning souvenir tower on the floor, the same sleeping mascot with its graduation cap and closed eyes, the same colours and evening light — and change ONE thing only: on the wooden floor in front of the milk bottle and the souvenir tower, to the right of the burger, there now stands one small amber felt medicine bottle with a smooth cream cap, like the one in Image 2, about half as tall as the milk bottle, with no label, letters, crosses or marks.""",
}


def main():
    for name, (shape, tail, body, *refs) in PANELS.items():
        text = HEAD.format(shape=shape) + "\n\n" + body + ("\n" + MONGLE if name not in ("things", "hung", "things4", "things5", "door5", "sunhat", "street2", "san") else "") + "\n\n" + (refs[0] if refs else REFS) + "\n\n" + tail + "\n"
        (HERE / f"{name}.txt").write_text(text, encoding="utf-8")
        print(name, len(text))
    for name, body in EDITS.items():
        (HERE / f"{name}.txt").write_text(EDIT + body + EDIT_TAIL, encoding="utf-8")
        print(name, len(body))


if __name__ == "__main__":
    main()
