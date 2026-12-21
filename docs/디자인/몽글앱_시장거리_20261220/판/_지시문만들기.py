# -*- coding: utf-8 -*-
"""SYNK HANGUL 365 유실물센터 하루(Day 49)와 여덟째 거리, 시장(Day 50~56)의 그림 지시문을 짓는다(2026-12-20).

    python -X utf8 docs/디자인/몽글앱_시장거리_20261220/판/_지시문만들기.py <나갈 폴더>

머리말, 꼬리말, 가게 앞과 계산대와 물건 판의 틀은 앞 거리의 것을 그대로 쓰고, 조용한 영화의 한 장면처럼 그리는 틀(quiet)은 지하철역의 것을 쓴다.
그림에는 글자를 굽지 않는다. 간판, 값표, 이름표, 전단, 장보기 목록은 모두 비운다.
비토와 유주와 모루는 12월 19일의 새 모습이다(흰 헬멧과 하늘색 패딩 우주복, 잎 달린 유자 니트, 흰 털북숭이).
전과 후가 있는 장면(bito51a, b)은 앞의 것을 보여 주고 이어 굽는다.
바구니의 구멍, 찜기의 구멍, 물방울무늬 양말처럼 점과 구멍이 빽빽한 것은 피한다.
"""
import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("rail", HERE.parents[1] / "몽글앱_지하철거리_20261219" / "판" / "_지시문만들기.py")
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
W2, W1 = R.W2, R.W1
HEAD, NO_MONGLE, NO_FACE, REF_P, P23 = R.HEAD, R.NO_MONGLE, R.NO_FACE, R.REF_P, R.P23
MORU, MONGLE, SOLIO, NOYA = R.MORU, W1.MONGLE, W1.SOLIO, W1.NOYA
sign, counter, sheet, close = R.sign, R.counter, R.sheet, R.close
BOARD, BOARD_L = R.BOARD, R.BOARD_L
BITO = ("BITO: a small astronaut, about two and a half heads tall, with a big, smooth, round, matte WHITE helmet. The wide front of the helmet is one plain, light sky-blue screen with exactly two upright, dark navy-blue eyes made of small square pixels, and nothing else. He wears a soft, puffy, quilted, PALE SKY-BLUE padded space suit with a thick rolled collar, round padded mittens without fingers and thick, plain, cream-white boots; two CORAL-RED straps cross on his chest at one small, flat, round, coral-red button, and on his back he carries one smooth, coral-red capsule. NO human face, NO mouth, NO nose, NO eyebrows, ever.")
YUZU = ("YUZU: a small, round spirit that looks like a yuzu fruit, completely made of chunky, ribbed, PALE LEMON-YELLOW knit: a big, round, ribbed knitted head with ONE short, green, knitted stalk and ONE green, knitted leaf on top, and a smaller, bell-shaped, ribbed knitted body with two short, round, knitted arms without fingers. In the front of the head is one round opening with a plain, smooth, cream-white, finely knitted face and exactly two simple, dark-brown, embroidered, upward-curved crescent eyes; they always look the same. NO mouth, NO nose, NO cheeks, NO eyebrows, ever.")
MONGLE_R = MONGLE.replace("CORAL wool (#E66E56)", "bright CORAL-RED wool (#E66E56)")
TAIL_F = ("The place and every object in it are needle-felt and wool craft, no glossy realistic surfaces; only the characters keep their own materials exactly as in the reference. "
          "Absolutely no text, letters, numbers, digits, arrows, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every sign, board, card, paper and tag is blank). No real brand, no logos. "
          "{dots}no rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles, no sesame seeds, no woven baskets with holes).")
DOTS = {False: "There are ", True: "Apart from the tiny LED dots of SOLIO's two eyes there are "}
REST = "(2) a still from our app: match its calm, cinematic light, its needle-felt craft and the SMALL size of the character in the picture; do not copy its place, (3) another still from our app: match ONLY its craft and the way one big blank board faces the camera."
ONE = "Attached images in order: (1) {who}, one of our friends, in a plain studio: copy the shape, colours, materials and eyes exactly, never the plain studio wall, the light or the pose, " + REST


def mood(names):
    one = len(names) == 1
    who = names[0] if one else ", ".join(names[:-1]) + " and " + names[-1]
    return ("MOOD: a calm still from a quiet film for grown-ups. The PLACE is the main subject: real architecture, real depth, restrained colours, soft contrast between light and shadow. "
            f"{who} {'is' if one else 'are'} SMALL in this picture, a part of the scene: never posing for us, never a portrait and never filling the picture.")


def friends(place, light, layout, who, refs=None, dots=None):
    """친구가 있는 장면. who는 (이름, 생김새) 목록이다."""
    names = [n for n, _ in who]
    both = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    only = f"{both} {'is the only character' if len(names) == 1 else 'are the only characters'} in this image: there is NO other character, no person and no animal anywhere."
    return "\n\n".join([
        HEAD.format(shape=P23),
        f"PLACE AND SCENE: {mood(names)} {place}\nLIGHT: {light}\nLAYOUT: {layout} The app will lay felt words on every empty board, card and tag, so keep them perfectly plain: no lines, no writing, no marks.",
        "\n".join([d for _, d in who] + [NO_FACE, only]), refs or ONE.format(who=both), TAIL_F.format(dots=DOTS["SOLIO" in names])])


M, B, S, N, Y, MO = ("MONGLE", MONGLE_R), ("BITO", BITO), ("SOLIO", SOLIO), ("NOYA", NOYA), ("YUZU", YUZU), ("MORU", MORU)
NAVY, GREEN = "a plain, deep navy-blue felt board with a thin white frame", R.GREEN
BRICK = "a plain, deep, warm brick-red felt board with a thin white frame"
MY_BAG = "ONE plain, soft, sand-coloured felt tote bag with two long, soft handles"
out = {}

# ── 지하철 거리의 새 판: 일곱째 자리에 유실물센터 ──
out["street7"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a small, quiet part of Seoul seen from slightly above in clear, bright morning light, like the first attached image (the map screen of our app): ONE narrow railway track with plain wooden sleepers winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN small places along it, four on the right and three on the left. {W2.BOARDS}
1. bottom right: the small street entrance of an underground railway station: a low, plain, white stone parapet, a few steps that lead down, a plain flat canopy; deep leaf-green sign.
2. lower left: one short, open station platform with one small, plain, cream-coloured train carriage with a plain green stripe standing at it; deep navy-blue sign.
3. middle right: a small, round-roofed station hall with ONE large, plain, round, completely empty cream clock face without hands or marks on its front; deep petrol-teal sign.
4. middle left: a small, calm museum with four plain white columns and three wide steps; deep plum-purple sign.
5. upper right: the same small, cream-coloured train carriage cut open at the front like a doll's house, so that we can look inside at one long, plain bench; charcoal-black sign.
6. upper left: a small restaurant whose front is a round, white felt ger with one plain, orange-red wooden door and warm light inside; deep sky-blue sign.
7. top right, at the very end of the track: one tiny, plain, cream-coloured stone kiosk with one wide, open window full of warm light; behind the window a plain shelf with one closed umbrella, one plain hat and one small, sand-coloured bag; deep brick-red sign.
Between the places: round felt shrubs, two young ginkgo trees, low stone walls, a few plain flower pots. No people, no cars.
LIGHT: clear, bright morning light from the left, long soft shadows, a pale clear sky.""",
    "LAYOUT: the places do not overlap each other's signs; every one of the seven boards is completely visible and at least 24% of the image width; the top 9% of the picture is ONLY calm, dark-green tree tops and a thin strip of sky: no building, no roof, no board and no bright spot reaches into it; below that the seven places are spread evenly down to the bottom of the picture: the seventh board (top right) lies from about 11% to 15% of the image height and is centred at about 72% of the image width, the sixth board (upper left) from about 19% to 23%, the fifth from about 29% to 33%, the fourth from about 39% to 43%, the third from about 52% to 56%, the second from about 66% to 70%, the first from about 74% to 79%; leave the track open and calm in the middle.",
    NO_MONGLE, "Attached images in order: (1) the map screen of our app: keep its camera height, the winding railway track, its craft and the six places with the colours of their signs as they are there, move them a little closer together and add the seventh place at the top right; every sign stays empty, (2) another still from our app: match ONLY its craft.", R.TAIL_S])

# ── 49: 가방을 두고 내렸다. 이번에는 모루가 길을 안내한다 ──
out["sign49"] = sign(
    "the far end of a quiet passage deep inside an underground railway station in Seoul, seen straight on. The walls are plain, smooth, pale-grey felt tiles with thin seams. Under the signboard: ONE wide, open window in the wall with a plain, honey-coloured wooden counter along its lower edge; behind it, softly out of focus, tall, plain wooden shelves in warm light with the things people have lost, in tidy rows: a few closed umbrellas, two plain hats, one red mitten, a few plain bags and one plain, closed cello case.",
    "a thin plain white felt frame around a deep, warm brick-red felt board.",
    "soft, dim station light in the passage, warm lamp light from inside the window.",
    "SCENE: nobody is there.", REF_P)
out["platform49"] = friends(
    "The long platform of an underground railway station in Seoul in the late afternoon, seen perfectly straight on from the opposite side, wide and quiet. At the top hangs from the ceiling " + BOARD.format(board=GREEN) + ". At the platform stands one long, plain, cream-coloured train with one plain, leaf-green stripe; its doors have just CLOSED and it is about to leave. Through ONE very wide, clear window of the carriage, left of the middle, we look into the bright, empty carriage: on the long, plain, leaf-green bench stands, all alone and clearly visible, " + MY_BAG + ". MORU stands on the platform a few steps to the right of this window, half turned to the train: one paw is stretched out towards the bag behind the glass, the other paw is pressed against his chest, and his two lavender eyes are wide and glance sideways at us.",
    "cool, soft station light; warm light falls out of the train windows onto the platform floor.",
    BOARD_L + " the wide window with the bag fills from about 34% to 54% of the image height and from about 10% to 56% of the image width, the bag inside it is about 9% of the image height and stands at about 34% of the image width; MORU is only about 22% of the image height, he stands from about 46% to 68% of the image height and from about 64% to 84% of the image width; the bottom 30% is only the plain, calm platform floor.", [MO])
out["hours49"] = close(
    "the plain, smooth, pale-grey tiled wall of an underground railway station in Seoul, seen perfectly straight on and close. On the wall hangs ONE large, plain notice board: one smooth, warm-white, completely EMPTY felt panel in a thin, plain, deep brick-red frame. Below it, at the bottom left, only the very top of one plain, closed, dark-blue umbrella that leans against the wall.",
    "soft, even station light, calm around the edges.",
    "the framed panel fills from about 8% to 54% of the image height and from about 8% to 92% of the image width, exactly centred; keep the bottom 38% calm (the plain tiled wall).")
out["hall49"] = friends(
    "A quiet crossing of passages deep inside an underground railway station in Seoul, seen perfectly straight on. The walls are plain, smooth, pale-grey tiles. At the top hangs from the ceiling " + BOARD.format(board=NAVY) + ". Below it open exactly THREE identical, wide, plain, rectangular passages side by side: one on the far left, one exactly in the middle and one on the far right, with two plain, broad, light-grey walls between them. Each passage leads away into the depth, quiet and empty; the light in the three passages is slightly different: cool on the left, neutral in the middle, warm on the right. MORU stands in front of the wall between the middle and the right passage, a little lost: he holds both paws together in front of himself and his two lavender eyes glance sideways to the left.",
    "soft, calm station light from above, long, soft reflections on the plain floor.",
    BOARD_L + " the three passages fill from about 30% to 64% of the image height; the left one from about 4% to 30% of the image width, the middle one from about 37% to 63%, the right one from about 70% to 96%; MORU is only about 19% of the image height, he stands from about 49% to 68% of the image height and from about 57% to 74% of the image width, and covers none of the passages completely; the bottom 30% is only the plain, calm floor.", [MO])
out["stairs49"] = friends(
    "A quiet landing inside an underground railway station in Seoul, seen perfectly straight on. The walls are plain, smooth, pale-grey tiles. At the top hangs from the ceiling " + BOARD.format(board=NAVY) + ". Below it begin exactly TWO wide, plain stone staircases side by side, separated by one plain, broad, light-grey wall in the middle: the staircase on the LEFT leads UP into bright, cool daylight; the staircase on the RIGHT leads DOWN into warm, soft lamp light, and we look down on its first steps. Each has one slim, plain handrail. MORU stands in front of the wall in the middle, seen from behind and a little from the side: he holds on to the corner of the wall with one paw and looks carefully down the right staircase; one lavender eye can be seen under his fringe.",
    "bright, cool daylight from the upper left, warm, golden lamp light from the lower right, calm half-shadow in the middle.",
    BOARD_L + " the left staircase fills from about 28% to 64% of the image height and from about 3% to 39% of the image width; the right staircase from about 34% to 68% of the image height and from about 61% to 97% of the image width; MORU is only about 19% of the image height, he stands from about 48% to 67% of the image height and from about 42% to 60% of the image width; the bottom 30% is only the plain, calm stone floor.", [MO])
out["desk49"] = counter(
    "the window of a small lost-property office deep inside an underground railway station in Seoul.", "a plain, deep, warm brick-red felt board with a thin white frame.",
    "smooth, plain, honey-coloured wooden felt.", "warm, calm lamp light; behind the counter, softly out of focus, tall, plain wooden shelves with the things people have lost, in tidy rows: closed umbrellas, plain hats, one red mitten, a few plain bags, one plain, closed cello case and one plain, small, brown suitcase.")
out["bag49"] = friends(
    "The same small lost-property office: we look at its plain, honey-coloured wooden counter, seen almost straight on and slightly from above. On the wall behind the counter hangs " + BOARD.format(board=BRICK) + ". In the middle of the counter stands " + MY_BAG + "; its wide opening is pulled open towards us and we look inside. In the bag lies MONGLE, fast asleep: like soft dough its coral-red body has sunk down and spread out until it fills the bag, its wavy hem with the cream stitch hangs a little over the front edge of the bag, and its eyes are turned down into the wool, so that NO eyes are visible. Beside it in the bag stand one folded, plain, cream-coloured paper map and one small, plain, clear water bottle with a plain white cap. Behind the counter, softly out of focus, the tall wooden shelves with umbrellas, hats and bags.",
    "warm, calm lamp light from the left, soft shadows.",
    BOARD_L + " the bag fills from about 33% to 66% of the image height and from about 22% to 78% of the image width, exactly centred; MONGLE fills about half of the opening of the bag; the front edge of the counter lies at about 70% of the image height; the bottom 28% is only the plain, calm front of the counter.", [M])

# ── 시장 거리: 집 화면의 길 ──
# 집 화면의 맨 위에는 제목줄과 설정 단추가 얹힌다. 첫 그림은 맨 위 간판이 단추에 걸려서, 그 그림을 첫 참고로 두고 위 9%를 나무와 하늘로만 비워 다시 구웠다
STREET_TOP = "LAYOUT: the places do not overlap each other's signs; every one of the seven boards is completely visible and at least 26% of the image width; the top 9% of the picture is ONLY calm, dark tree tops and a thin strip of sky: no building, no roof, no lamp, no board and no bright spot reaches into it; below that the seven places are spread evenly down to the bottom of the picture: the seventh board (top right) lies from about 11% to 15.5% of the image height and is centred at about 73% of the image width, the sixth board (upper left) from about 19% to 23.5%, the fifth from about 29% to 33.5%, the fourth from about 41% to 45.5%, the third from about 51% to 55.5%, the second from about 66% to 70.5%, the first from about 74% to 79%; leave the path open and calm in the middle."


def street_again(keep):
    return "Attached images in order: (1) the map screen of our app: keep its camera height, " + keep + ", its craft, its light and the seven places with the colours of their signs exactly as they are there, but move the whole scene down so that the top 9% of the picture is only trees and a thin strip of sky; every sign stays empty, (2) another still from our app: match ONLY its craft."


out["street8"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a small, old market street on a gentle hill in Seoul seen from slightly above in late, golden afternoon light, like the first attached image (the map screen of our app), but with a market: one plain, pale stone path winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN small shops and stalls along it, four on the right and three on the left. {W2.BOARDS}
1. bottom right: the entrance gate of the market: two plain, slim, wooden posts with one plain, light canvas roof behind them, and under it two open crates of red apples and orange tangerines; deep crimson sign.
2. lower left: a vegetable stall: a plain wooden slope with neat heaps of green cucumbers, orange carrots, potatoes and red and green peppers, and one plain, sage-green awning; deep leaf-green sign.
3. middle right: a tiny dumpling shop with a cream front and one wide window; on its sill two big, round, closed wooden steamers with thick, soft white wool steam; dark walnut-brown sign.
4. middle left: a fish stall with one wide slope of plain white ice and a tidy row of plain, blue-silver fish, one plain, striped blue-and-white awning; deep sea-blue sign.
5. upper right: a stall with plain socks in yellow, red, blue and black, hanging in one tidy row from a wooden rail; deep plum-pink sign.
6. upper left: one small, two-wheeled, wooden food cart with a plain, orange canvas roof, one flat, black, round iron plate with three golden-brown, round, flat pancakes; burnt-orange sign.
7. top right, at the end of the path: a small side-dish shop with a low, plain, old-Korean grey tiled roof and one wide, open counter with plain white bowls full of green, red and white side dishes; deep forest-teal sign.
Between the shops: round felt shrubs, two young ginkgo trees with yellow leaves, low stone walls, warm, plain paper lamps. No people, no cars.
LIGHT: late, golden afternoon light from the left, warm lamps, long soft shadows.""",
    STREET_TOP, NO_MONGLE, street_again("the winding path"), R.TAIL_S])

# ── 유주의 장보기 목록 ──
out["memo"] = friends(
    "A quiet corner at the entrance of an old covered market in Seoul early in the morning, before the shops open, seen perfectly straight on: ONE broad, tall, plain wall of smooth, warm, light-cream plaster; nothing hangs on it, it is completely EMPTY and calm, and the low sun draws the soft shadow of one ginkgo branch on its upper right corner. At the right edge of the picture stands one plain, small wooden stool in front of the wall, and YUZU stands on this stool: she stretches one short, knitted arm out to the left along the wall, as if she has just hung something up there and is very content with it. One plain, empty, folded canvas shopping bag leans against the foot of the stool.",
    "low, golden morning light from the left, long, soft shadows.",
    "the empty wall fills the picture from the top down to about 70% of the image height; the area from about 10% to 66% of the image width stays completely plain; YUZU is only about 19% of the image height, she stands from about 41% to 60% of the image height and from about 72% to 91% of the image width, the stool from about 60% to 70% of the image height; the bottom 30% is only the plain, calm stone pavement.", [Y])

# 벽에 거는 목록 종이: 일곱 칸으로 접힌 긴 종이 한 장. 앱이 칸마다 잘라 하루에 한 칸씩 편다(물건 판처럼 배경을 오려 낸다)
out["memostrip"] = "\n\n".join([
    HEAD.format(shape=P23),
    "OBJECT: ONE single, long, upright strip of plain, warm, cream-coloured paper made of thin, smooth felt, hanging perfectly straight, seen exactly from the front, flat, without any perspective. It has been folded like a small accordion and opened again: exactly SIX soft, straight, horizontal fold lines divide it into exactly SEVEN equal, completely EMPTY panels, one below the other. The panels take the light in turns: the first a little brighter, the second a little darker, the third a little brighter and so on, very gently. The edges of the paper are clean and straight, a tiny bit soft.",
    "LAYOUT: the strip is exactly centred and stands exactly upright; it fills from about 3% to 97% of the image height and from about 12% to 88% of the image width; every panel has the same height. Nothing else is in the picture: no hands, no pins, no pegs, no shadow on the background.",
    "BACKGROUND: one perfectly plain, flat, even, light-grey background from edge to edge, without any gradient, texture, table or wall; the paper has NO cast shadow on it.",
    NO_MONGLE,
    REF_P, R.TAIL_S])

# ── 간판 일곱 ──
out["sign50"] = sign(
    "the entrance of an old covered market in Seoul in the morning, seen straight on. Under the signboard: one long, straight market lane that leads away from us into the depth under a high, plain, light canvas roof with slim, plain, dark-grey steel arches; on both sides small stalls, softly out of focus: crates of apples and tangerines, plain awnings in cream, sage green and faded red, a few warm, plain lamps.",
    "a thin plain white felt frame around a deep crimson felt board.",
    "fresh morning light from the left, soft, warm lamp light inside the lane.",
    "SCENE: nobody is there; the lane in the middle is empty and clean.", REF_P)
out["sign51"] = sign(
    "the front of a vegetable stall in an old covered market in Seoul in the morning, seen straight on. Under the signboard: one wide, plain wooden slope with tidy heaps of vegetables in plain, flat wooden boxes: green cucumbers, orange carrots, brown potatoes, big, pale onions, long red peppers and long green peppers; above them one plain, sage-green awning.",
    "a thin plain white felt frame around a deep leaf-green felt board.",
    "clear, fresh morning light from the left.",
    "SCENE: nobody is there; the vegetables are still a little wet and fresh.", REF_P)
out["sign52"] = sign(
    "the front of a tiny dumpling shop in an old covered market in Seoul on a cold morning, seen straight on. The front is plain, dark walnut-brown wood and cream felt. Under the signboard: one wide window that is completely misted up from inside and glows in a soft, warm white, so that nothing can be seen behind it; in front of the window on a plain wooden sill stand two big, round, plain, closed wooden steamers with plain lids, and thick, soft white wool steam rises from them.",
    "a thin plain honey-coloured wooden frame around a dark walnut-brown felt board.",
    "cool, blue morning air outside, warm light from the misted window.",
    "SCENE: nobody is there.", REF_P)
out["sign53"] = sign(
    "the front of a fish stall in an old covered market in Seoul early in the morning, seen straight on. Under the signboard: one plain, blue-and-white striped awning and one wide slope of plain, white, fluffy ice with three tidy rows of plain, blue-silver mackerels, all heads to the left; beside them two plain, empty, dark-blue tubs.",
    "a thin plain white felt frame around a deep sea-blue felt board.",
    "cool, clear early morning light, one warm, plain lamp under the awning.",
    "SCENE: nobody is there; the stall has just opened.", REF_P)
out["sign54"] = sign(
    "the front of a small sock stall in an old covered market in Seoul at noon, seen straight on. Under the signboard: one long, plain wooden rail from which plain, single-coloured socks hang side by side in one tidy row: yellow, red, blue, black, cream, yellow, red, blue; below the rail one wide, plain wooden table with folded pairs of socks in tidy, low piles.",
    "a thin plain white felt frame around a deep plum-pink felt board.",
    "soft, friendly midday light from above.",
    "SCENE: nobody is there. All socks are plain, with no patterns, no stripes and no dots.", REF_P)
out["sign55"] = sign(
    "one small, two-wheeled, plain wooden food cart in an old market lane in Seoul at dusk, seen straight on. Under the signboard: one plain, orange canvas roof with one warm, plain lamp; on the cart one wide, flat, round, black iron plate with three golden-brown, round, flat, plain pancakes, one plain metal press with a wooden handle and one small stack of plain white paper cups.",
    "a thin plain white felt frame around a deep burnt-orange felt board.",
    "deep blue evening light in the lane, warm, golden lamp light on the cart.",
    "SCENE: nobody is there; a soft curl of white wool steam rises from the iron plate.", REF_P)
out["sign56"] = sign(
    "the front of a small side-dish shop in an old covered market in Seoul late in the afternoon, seen straight on, with a low, plain, old-Korean grey tiled roof. Under the signboard: one wide, open, plain wooden counter with two tidy rows of plain white bowls full of side dishes: green spinach, red kimchi, white radish, dark-green seaweed, brown mushrooms, yellow egg rolls.",
    "a thin plain honey-coloured wooden frame around a deep forest-teal felt board.",
    "late, golden light from the left, warm light inside the shop.",
    "SCENE: nobody is there.", REF_P)

# ── 50: 두 과일 가게와 수레, 자꾸 늘어나는 귤 ──
out["cart50"] = close(
    "inside an old covered market in Seoul in the morning, seen perfectly straight on: TWO small, identical, plain wooden fruit stalls stand side by side, one on the left and one on the right, with one calm, empty passage between them. The left stall has a plain, faded-red awning, the right stall has a plain, mustard-yellow awning. Each stall has ONE plain, slightly sloping, completely EMPTY wooden display, and in front of each display stands ONE small, plain, cream-white, completely EMPTY price card on a short wooden foot. High above, between the two awnings, hangs across the picture ONE wide, completely EMPTY, plain, deep crimson felt board with a thin white frame. Behind the stalls the market lane lies softly out of focus, with a few warm, plain lamps.",
    "fresh morning light from the left, soft, warm lamp light in the background.",
    "the empty crimson board fills from about 7% to 18% of the image height and from about 12% to 88% of the image width, exactly centred; the two awnings lie from about 22% to 30% of the image height; the two empty displays from about 34% to 45% of the image height, the left one from about 4% to 43% of the image width and the right one from about 57% to 96%; the two price cards are each about 26% of the image width and 6% of the image height and stand exactly centred in front of their display at about 49% of the image height; everything below 56% of the image height is only the plain, calm, pale stone floor of the market.")
out["fruit50"] = friends(
    "The counter of a small fruit stall in an old covered market in Seoul in the morning, seen perfectly straight on. On the wall behind the counter, at the top, hangs " + BOARD.format(board="a plain, deep crimson felt board with a thin white frame") + ". In front of us runs ONE wide, plain, empty, honey-coloured wooden counter from edge to edge. Behind it, softly out of focus, two plain crates with red apples and orange tangerines and one warm, plain lamp. SOLIO floats quietly above the far right end of the counter, upright and correct like a little inspector, and looks down at the counter.",
    "fresh morning light from the left, long, soft shadows; a small, soft shadow of SOLIO lies on the counter below.",
    BOARD_L + " the top of the counter begins at about 57% of the image height and fills everything below it, completely empty and calm; SOLIO is only about 10% of the image height, floats from about 40% to 50% of the image height and is centred at about 86% of the image width.", [S])

# ── 51: 안 맵다고 우기는 비토와 두 바구니 ──
VEG = ("A vegetable stall in an old covered market in Seoul in the morning, seen perfectly straight on. On the wall at the top hangs " + BOARD.format(board=GREEN) + ". Below it, from edge to edge, one plain wooden slope with tidy heaps of vegetables in plain, flat wooden boxes: green cucumbers, orange carrots, potatoes, onions, long red peppers and long green peppers. In front of the slope one plain, narrow wooden bench. ")
VEG_L = BOARD_L + " the vegetables fill from about 28% to 50% of the image height; the seat of the bench lies at about 64% of the image height; BITO is only about 22% of the image height, he is at about 30% to 52% of the image width and from about 43% to 65% of the image height; the bottom 30% is only the plain, calm stone floor."
out["bito51a"] = friends(
    VEG + "BITO sits on the bench, very sure of himself: he leans back, one mitten rests on his hip, and with the other mitten he holds ONE long, plain, GREEN pepper up high like a trophy; the tip of the pepper is already bitten off. The two pixel eyes on his light sky-blue screen look straight at us.",
    "clear, fresh morning light from the left, soft shadows.", VEG_L, [B])
out["bito51b"] = friends(
    VEG + "A moment later: BITO still sits on the same bench, but now the whole screen of his helmet glows in a warm, deep RED, the two pixel eyes have become two short, flat, horizontal bars, thick, soft white wool steam shoots straight up from the top of his helmet, and the rest of the green pepper has dropped from his mitten onto the bench. He sits very stiff and upright. The place is the SAME as in the fourth attached image: keep the board, the vegetables, the bench, the camera, BITO's place and size and every other position exactly.",
    "clear, fresh morning light from the left, soft shadows; a little warm red light from the screen falls on his collar.", VEG_L, [B],
    ONE.format(who="BITO")[:-1] + ", (4) the same scene a moment before.")
out["stall51"] = close(
    "the front of a vegetable stall in an old covered market in Seoul in the morning, seen perfectly straight on. On the wall at the top hangs " + BOARD.format(board=GREEN) + ". Below it stand exactly FIVE identical, plain, flat wooden boxes side by side in one straight, tidy row, each full of only ONE kind of vegetable, from left to right: long, deep-RED peppers; green cucumbers; orange carrots; light-brown potatoes; round, pale golden-brown onions. In front of the boxes runs ONE wide, plain, completely empty, honey-coloured wooden counter from edge to edge.",
    "clear, fresh morning light from the left, soft shadows.",
    BOARD_L + " the five boxes fill from about 28% to 48% of the image height and together almost the whole image width, each box is about 18% of the image width, with a small, clear gap between them; the top of the counter begins at about 53% of the image height and fills everything below it, completely empty and calm.")

# ── 52: 김 서린 유리와 만두 사이의 몽글 ──
out["glass52"] = close(
    "the wide front window of a tiny dumpling shop in an old covered market in Seoul, seen perfectly straight on and close: one plain, dark walnut-brown wooden frame around ONE wide, clear pane of glass. Right behind the glass stand exactly THREE big, plain, round, white plates side by side on one plain wooden shelf, each with a tidy heap of plump, steamed dumplings: on the left plate plain white dumplings, on the middle plate dumplings with a soft, pale orange-red shimmer, on the right plate small, plain, pale-yellow dumplings. In front of each plate, on the edge of the shelf, stands ONE wide, plain, cream-white, completely EMPTY name card. Above the plates, inside the window, hangs ONE wide, completely EMPTY, plain, dark walnut-brown felt board with a thin, honey-coloured frame.",
    "warm, soft, golden light inside the shop, cool morning light outside.",
    "the window fills from about 4% to 62% of the image height and almost the whole image width; the empty board inside it fills from about 8% to 20% of the image height and from about 10% to 90% of the image width, exactly centred; the three plates lie from about 30% to 46% of the image height, centred at about 18%, 50% and 82% of the image width; the three name cards are each about 27% of the image width and about 6% of the image height and stand at about 52% of the image height; the bottom 36% is only the plain, calm, dark walnut-brown wood below the window.")
out["steam52"] = friends(
    "We look down into ONE big, round, open, plain wooden steamer on the counter of a tiny dumpling shop in Seoul, seen slightly from above; its plain lid leans behind it. On the wall at the top hangs " + BOARD.format(board="a plain, dark walnut-brown felt board with a thin, honey-coloured frame") + ". In the steamer sit, close together in one calm circle, exactly SIX plump, white, steamed dumplings, each gathered into a few simple folds at the top, and exactly in the middle of them sits MONGLE as if it were the seventh dumpling: the top of its soft, coral-red dome is gathered into the same few simple folds like a dumpling, it has made itself very small and round, and its two glossy black bead eyes look up at us. Thick, soft white wool steam drifts around the edge.",
    "warm, golden lamp light, soft steam, calm, darker corners.",
    BOARD_L + " the steamer fills from about 32% to 68% of the image height and from about 12% to 88% of the image width, exactly centred; MONGLE is in the middle of it, only a little bigger than one dumpling; the bottom 28% is only the plain, calm front of the wooden counter.", [M])

# ── 53: 얼음 위에 누운 노야 ──
out["fish53"] = friends(
    "A fish stall in an old covered market in Seoul early in the morning, seen perfectly straight on. On the wall at the top hangs " + BOARD.format(board="a plain, deep sea-blue felt board with a thin white frame") + ". Below it, from edge to edge, ONE wide slope of plain, white, fluffy ice. On the ice lie, side by side and all in the same direction, exactly FOUR big, plain, blue-silver mackerels, two on the left and two on the right, and exactly in the middle between them lies NOYA, stretched out in the same direction and the same pose as if NOYA were one of the fish: the head rests on the ice, the long tail with the cream tip lies straight, and the two half-closed amber eyes look lazily at us. In front of the ice runs ONE wide, plain, flat, completely empty, pale-grey stone counter from edge to edge, seen slightly from above: the app will put the fish we buy onto it. There are NO price cards and NO paper anywhere.",
    "cool, clear early morning light from the left, one warm lamp above.",
    BOARD_L + " the slope of ice fills from about 30% to 56% of the image height; NOYA and the fish are about the same length, NOYA lies from about 38% to 62% of the image width; the top of the pale stone counter begins at about 57% of the image height and fills everything below it, completely empty, calm and evenly lit.", [N])

# ── 54: 양말과 모루의 발 ──
out["sock54"] = close(
    "the plain wooden table of a sock stall in an old covered market in Seoul, seen from above at a slight angle. On the wall behind it, at the top, hangs ONE wide, completely EMPTY, plain, deep plum-pink felt board with a thin white frame. On the table stands ONE very wide, shallow, completely EMPTY, plain, warm-grey felt tray with a low, soft edge: the app will put socks into it.",
    "soft, friendly midday light from above, quiet shadows.",
    BOARD_L + " the empty tray fills from about 28% to 66% of the image height and from about 4% to 96% of the image width; the bottom 32% is only the plain, calm front of the wooden table.")
out["moru54"] = friends(
    "In front of a small sock stall in an old covered market in Seoul at noon, seen perfectly straight on. At the top hangs " + BOARD.format(board="a plain, deep plum-pink felt board with a thin white frame") + ". Under it, softly out of focus, one long wooden rail with plain yellow, red, blue and black socks in one tidy row. In front of it MORU sits on one small, plain wooden stool that is almost too small for him: he has lifted one of his two big, round, furry feet and pulls with both paws at ONE tiny, plain, YELLOW sock, but it only fits over the very tip of his foot. A second tiny, yellow sock lies on the floor beside him. His two lavender eyes glance sideways under the fringe, he is terribly embarrassed.",
    "soft, friendly midday light from above, quiet shadows on the stone floor.",
    BOARD_L + " the rail with the socks lies from about 26% to 38% of the image height; MORU is only about 25% of the image height, he sits from about 43% to 68% of the image height and from about 33% to 67% of the image width; the bottom 30% is only the plain, calm stone floor.", [MO])

# ── 55: 전단, 호떡판, 늦은 노야 ──
out["flyer55"] = close(
    "the plain, old, warm-grey plaster wall of a market lane in Seoul at dusk, seen perfectly straight on and close. On the wall hangs ONE large, plain, upright, completely EMPTY, warm-white paper flyer, held by two small strips of plain, orange tape at its upper corners; its lower edge curls up a little.",
    "deep blue evening light, one warm, golden lamp from the right.",
    "the flyer fills from about 6% to 58% of the image height and from about 9% to 91% of the image width, exactly centred; keep the bottom 36% calm (the plain wall).")
out["pan55"] = close(
    "the wooden counter of a small food cart in an old market lane in Seoul in the evening, seen from above at a slight angle. At the top, below the orange canvas roof, hangs ONE wide, completely EMPTY, plain, deep burnt-orange felt board with a thin white frame. On the counter lies ONE very big, round, flat, plain, matte-black iron plate, completely EMPTY, with a soft, warm shine of oil. On the left of it lies one plain, round metal press with a wooden handle, on the right stands one small stack of plain white paper cups.",
    "warm, golden lamp light from above, deep blue evening behind the cart.",
    BOARD_L + " the round iron plate fills from about 32% to 66% of the image height and from about 14% to 86% of the image width, exactly centred; the press and the cups stay at the very edges; the bottom 32% is only the plain, calm front of the wooden cart.")
out["late55"] = friends(
    "An old market lane in Seoul at blue hour, after the shops have closed, seen perfectly straight on. In the middle stands one small, plain wooden food cart with a plain, orange canvas roof; the black iron plate on it is empty and clean, and one last, warm, plain lamp is still on. From the roof of the cart hangs " + BOARD.format(board="a plain, deep burnt-orange felt board with a thin white frame") + ". NOYA has only just strolled up, much too late: NOYA sits on the stone floor in front of the cart, seen from the side, the head turned up to the empty iron plate, the two amber eyes half closed, the tail lies limp on the floor. On the wooden edge of the cart, right above NOYA, stands ONE plain, white paper cup with ONE golden-brown, round, flat pancake, broken in two halves, with thick, soft white wool steam.",
    "deep blue evening light in the lane, one small pool of warm, golden lamp light around the cart and NOYA.",
    BOARD_L + " the cart fills from about 24% to 62% of the image height and from about 16% to 84% of the image width; the paper cup stands at about 46% of the image height and 64% of the image width; NOYA is only about 15% of the image height, sits from about 55% to 70% of the image height and from about 52% to 72% of the image width; the bottom 28% is only the plain, calm stone floor.", [N])

# ── 56: 시장 안 길. 친구의 부탁을 읽고 갈 가게를 고른다 ──
out["shop56"] = close(
    "the counter of a small side-dish shop in an old covered market in Seoul late in the afternoon, the same shop as in the second attached image, now seen perfectly straight on from where a customer stands. At the top hangs " + BOARD.format(board="a plain, deep forest-teal felt board with a thin, honey-coloured wooden frame") + ". Below it, on one plain wooden shelf, stand exactly SIX identical, plain white bowls side by side in two short, tidy rows of three, full of side dishes: green spinach, red kimchi, white radish, dark-green seaweed, brown mushrooms, yellow egg rolls. In front of the bowls runs ONE wide, plain, flat, completely empty, honey-coloured wooden counter from edge to edge, seen slightly from above: the app will put small dishes onto it.",
    "late, golden light from the left, warm light inside the shop.",
    BOARD_L + " the two rows of bowls fill from about 30% to 52% of the image height; the top of the empty wooden counter begins at about 56% of the image height and fills everything below it, completely empty, calm and evenly lit.",
    "Attached images in order: (1) a still from our app: match ONLY its needle-felt miniature craft, macro lens and the way one big blank board faces the camera; do not copy its place, (2) another still from our app: the same side-dish shop seen from outside: keep its shop, the colours and frame of its board, its bowls with the same six side dishes and its golden light, but now we stand closer, at the counter.")
out["lane56"] = close(
    "one long, straight lane inside an old covered market in Seoul late in the afternoon, seen perfectly straight on from the middle of the lane, under a high, plain, light canvas roof with slim, plain, dark-grey steel arches. Along the lane stand exactly FOUR small stalls, two on the left and two on the right; the two outer ones are near to us, the two inner ones are further away and smaller. Above each stall hangs ONE plain, completely EMPTY felt signboard with a thin white frame that faces us directly. From left to right: (1) near, on the left: a sock stall with plain yellow, red and blue socks on a wooden rail, its signboard is deep plum-pink; (2) further away, on the left: a fish stall with a slope of plain white ice and plain, blue-silver fish, its signboard is deep sea-blue; (3) further away, on the right: a vegetable stall with green cucumbers and orange carrots in plain wooden boxes, its signboard is deep leaf-green; (4) near, on the right: a small food cart with a plain, orange canvas roof and one flat, black, round iron plate, its signboard is deep burnt-orange. Between the stalls the plain, pale stone lane leads away from us into warm, soft light.",
    "late, golden light falls through the canvas roof, warm, plain lamps in the stalls, long, soft shadows.",
    "the four signboards do not overlap each other and nothing covers them: the first from about 2% to 28% of the image width and from about 10% to 19% of the image height; the second from about 29% to 49% of the image width and from about 23% to 30% of the image height; the third from about 51% to 71% of the image width and from about 23% to 30% of the image height; the fourth from about 72% to 98% of the image width and from about 10% to 19% of the image height; the four stalls stand below their signboards and end at about 62% of the image height; the bottom 34% is only the plain, calm stone floor.")

# ── 56: 내 방의 저녁. 일곱이 같은 양말을 신었다 ──
out["room56"] = friends(
    "Dinner in my own small, plain room in Seoul in the evening, seen perfectly straight on from the door. On the plain, warm, light-cream wall at the top hangs " + BOARD.format(board="a plain, deep forest-teal felt board with a thin white frame") + ". Below it one plain window with a deep blue evening outside, on the left one low, plain, white bed. In the middle of the honey-coloured wooden floor stands ONE low, round, plain wooden table full of food from the market: one plate of white dumplings, one grilled, blue-silver mackerel, one bowl of red peppers and cucumbers, one plate of golden-brown, round, flat pancakes, small, plain white bowls with side dishes, a few tangerines. Around the table are our SIX friends, and each of them wears the same plain, bright YELLOW socks in its own way: "
    "BITO sits on the left and has pulled two yellow socks over his thick boots; YUZU stands beside him and for the first time we see her two small feet, in two yellow socks; MORU sits big and white behind the table, his two yellow socks fit only over the very tips of his furry feet; NOYA lies stretched out on the bed and sleeps with the head on one rolled yellow sock, like on a pillow; SOLIO floats above the table and wears one yellow sock on top like a nightcap; MONGLE sits on the right in front of the table, inside one big yellow sock, only its coral-red head with the two black bead eyes looks out. At the bottom right, beside the door, stand, in one tidy pair, two plain, dark-brown shoes that nobody is wearing.",
    "warm, low lamp light over the table, calm, darker corners, deep blue light in the window.",
    BOARD_L + " the table stands from about 48% to 60% of the image height in the middle; the six friends are all clearly visible, each one is small, none of them covers another one's eyes; they fill from about 30% to 70% of the image height; the pair of shoes stands at about 88% of the image width and 70% of the image height; the bottom 26% is only the plain, calm wooden floor.",
    [M, B, S, N, Y, MO],
    "Attached images in order: (1) our six friends side by side: copy the shape, colours, materials and eyes of each one exactly, never the plain studio wall or the poses, (2) our six friends at night: copy the calm, warm mood, the lamp light and their relative sizes, (3) a still of my room from our app: match its wall, its floor, its low bed and its needle-felt craft.")

# ── 오려 쓰는 물건 ──
out["sheetV"] = sheet("""1. (top left) ONE long, plain, deep-RED pepper with a short green stalk, lying slightly diagonally.
2. (top right) ONE long, plain, fresh-GREEN pepper with a short green stalk, of exactly the same shape and size as the red one, lying slightly diagonally.
3. (middle left) ONE plain, green cucumber, lying slightly diagonally.
4. (middle right) ONE plain, orange carrot with a short, green tuft of leaves.
5. (bottom left) ONE plain, big, light-brown potato.
6. (bottom right) ONE plain, round, pale golden-brown onion with a short, pointed top.""")
out["sheetW"] = sheet("""1. (top left) ONE small shopping trolley: a plain, upright, rectangular, dark-green felt bag, open at the top and completely empty, on a slim, plain, light-grey metal frame with two small, plain, solid, dark-grey wheels and one short, straight handle, seen exactly from the front.
2. (top right) ONE plain, round, white plate with four plump, white, steamed dumplings, each gathered into a few simple folds at the top.
3. (middle left) ONE plain, round, white plate with four plump, steamed dumplings with a soft, pale orange-red shimmer, each gathered into a few simple folds at the top.
4. (middle right) ONE whole, plain, blue-silver mackerel, seen exactly from the side, head to the left.
5. (bottom left) ONE small, plain, round, white side-dish plate with a tidy little heap of flat, thin, wavy, honey-brown strips of Korean fish cake, softly shiny with a thin, dark brown sauce, with three short, plain, pale-green strips of spring onion on top, seen from the front at a slight angle.
6. (bottom right) ONE small, plain wooden clothes peg, upright, seen exactly from the front.""")
out["sheetX"] = sheet("""1. (top left) ONE single, plain, bright-YELLOW sock, lying flat, seen from above, the toe points to the left.
2. (top right) ONE single, plain, RED sock of exactly the same shape and size, the toe points to the left.
3. (middle left) ONE single, plain, BLUE sock of exactly the same shape and size, the toe points to the left.
4. (middle right) ONE single, plain, BLACK sock of exactly the same shape and size, the toe points to the left.
5. (bottom left) ONE tidy pair of plain, dark-brown shoes, side by side, seen from the front.
6. (bottom right) ONE plain, soft, sand-coloured felt tote bag with two long, soft handles that stand up in a gentle arch, standing upright, closed, seen from the front; it is a little round and full, but nothing looks out of it.""")
out["sheetY"] = sheet("""1. (top left) ONE plain, round, soft, cream-white ball of dough, seen from above at a slight angle.
2. (top right) ONE plain, round, FLAT, pale, cream-white, unbaked pancake, seen from above at a slight angle.
3. (middle left) ONE plain, round, flat, golden-brown, baked pancake of exactly the same shape and size, seen from above at a slight angle.
4. (middle right) ONE plain, round, flat metal press with one upright, plain wooden handle in the middle, seen from above at a slight angle.
5. (bottom left) ONE plain, white paper cup, seen from the front, with one golden-brown, round, flat pancake folded in half standing in it.
6. (bottom right) ONE plain, small, white bowl of red kimchi, seen from the front at a slight angle.""")

# ── 설정 화면에서 튜터를 고를 때 나란히 보이는 두 얼굴(노야와 새 유주). 구운 뒤 정사각으로 잘라 f-both2로 쓴다 ──
out["both2"] = "\n\n".join([
    HEAD.format(shape=P23),
    """PLACE AND SCENE: MOOD: a calm, warm still from a quiet film for grown-ups. Two friends sit side by side on the wide, plain, warm grey stone sill of an old window, seen straight on from close by at their eye level: NOYA on the left, sitting upright with her tail around her feet, and YUZU on the right, standing a little smaller beside her. They do not touch and do not pose; they simply wait there together. Behind them is ONE plain, softly blurred, honey-coloured wall with the low evening light on it; nothing hangs on it.
LIGHT: low, golden evening light from the left, long, soft shadows, a fine, warm rim of light on the wool.
LAYOUT: the two friends together fill the middle of the picture: NOYA from about 10% to 47% of the image width and from about 26% to 66% of the image height, YUZU from about 53% to 88% of the image width and from about 34% to 66% of the image height, including her leaf; the stone sill starts at about 62% of the image height and fills the bottom, perfectly plain and calm; the wall above the friends stays plain.""",
    "\n".join([NOYA, YUZU, NO_FACE, "NOYA and YUZU are the only characters in this image: there is NO other character, no person and no animal anywhere."]),
    "Attached images in order: (1) NOYA, one of our friends, in a plain studio: copy the shape, colours, materials and eyes exactly, never the plain studio wall or the pose, (2) YUZU, the other friend, in a plain studio: copy the shape, colours, materials and eyes exactly, never the plain studio wall or the pose, (3) a still from our app: match its calm, cinematic light and its needle-felt craft; do not copy its place.",
    TAIL_F.format(dots=DOTS[False])])

if __name__ == "__main__":
    to = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    to.mkdir(parents=True, exist_ok=True)
    for k, v in out.items():
        (to / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
