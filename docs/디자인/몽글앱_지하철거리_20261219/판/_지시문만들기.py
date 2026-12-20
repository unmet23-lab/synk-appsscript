# -*- coding: utf-8 -*-
"""SYNK HANGUL 365 일곱째 거리, 지하철역(Day 43~48)의 그림 지시문을 짓는다(2026-12-19).

    python -X utf8 docs/디자인/몽글앱_지하철거리_20261219/판/_지시문만들기.py <나갈 폴더>

머리말, 꼬리말, 가게 앞과 계산대와 물건 판의 틀은 앞 거리의 것을 그대로 쓴다.
그림에는 글자를 굽지 않는다. 간판, 전광판, 노선도의 역 이름표, 요일표, 시계판은 모두 비운다. 시곗바늘과 숫자는 앱이 그린다.
노선도는 점을 늘어놓지 않는다. 초록 털실 한 줄이 한 바퀴 돌고, 이름표 다섯만 달린다.
새 친구 모루(흰 털북숭이)는 정본 그림(moru-studio-20261219.webp)을 붙여 장면과 함께 굽는다.
시계 둘(clock45a, c)과 문 둘(door46a, b)과 차 안 둘(train43, train47)은 같은 자리여야 해서 앞의 것을 보여 주고 이어 굽는다.
"""
import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("two", HERE.parents[1] / "몽글앱_1급두거리_20261215" / "판" / "_지시문만들기.py")
W2 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W2)
W1 = W2.W1
HEAD, TAIL, NO_MONGLE, NO_FACE, REF_P, P23 = W1.HEAD, W1.TAIL, W1.NO_MONGLE, W1.NO_FACE, W1.REF_P, W1.P23
sign, counter, sheet = W2.sign, W2.counter, W2.sheet

MORU = ("MORU: one big, heavy, rounded, soft creature that is completely covered with long, fine, silky, snow-white wool fur with a very faint cool lavender tint. "
        "His long, wavy, crimped fringe falls down over the upper half of his two big, round, glassy, pale-lavender eyes; each eye has one small, plain, dark-violet pupil that looks sideways, so he always seems to glance away shyly. "
        "He has two thick, furry arms with round, soft paws like mittens, without fingers, and two round, furry feet. He is the biggest and strongest of the friends, but he is timid and gentle. "
        "MORU has NO mouth, NO nose, NO eyebrows, NO ears, NO horns, NO tail and NO claws, ever.")
ONLY_MORU = "MORU is the only character in this image: there is NO other character, no person and no animal anywhere."
TAIL_M = ("The place and every object in it are needle-felt and wool craft, no glossy realistic surfaces; only MORU keeps his own long, silky fur and his glassy lavender eyes. "
          "Absolutely no text, letters, numbers, digits, arrows, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every sign, board, screen, plate and tag is blank). No real brand, no logos, no real railway company. "
          "No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles, no hanging ring-shaped hand grips).")
MORU_REF = "Attached images in order: (1) the character MORU: copy his shape, fur, fringe, arms, feet and eyes exactly, never the plain grey room or the stone block, (2) and (3) two stills from our app: match ONLY their needle-felt miniature craft, wool textures, macro lens and the way one big blank board faces the camera; do not copy their places, objects or light."
TAIL_S = TAIL.replace("clocks with digits, ", "digits, arrows, ").replace("no bubbles)", "no bubbles, no hanging ring-shaped hand grips)")


def scene(place, light, layout, refs=MORU_REF, who=(MORU, NO_FACE, ONLY_MORU), tail=TAIL_M):
    """모루가 서 있는 자리. 빈 판의 자리를 저마다 적는다."""
    return "\n\n".join([HEAD.format(shape=P23), f"PLACE AND SCENE: {place}\nLIGHT: {light}\nLAYOUT: {layout} The app will lay felt words on the empty board, so keep it perfectly plain: no lines, no writing, no marks.", "\n".join(who), refs, tail])


QUIET = ("MOOD: a calm still from a quiet film for grown-ups. The PLACE is the main subject: real architecture, real depth, restrained colours, soft contrast between light and shadow. "
         "MORU is SMALL in this picture, a part of the scene: he never poses for us, he is never a portrait and never fills the picture.")
QUIET_REF = "Attached images in order: (1) the character MORU: copy his shape, fur, fringe, arms, feet and eyes exactly, never the plain grey room or the stone block, (2) a new still from our app: match its calm, cinematic light, its needle-felt craft and the SMALL size of the character in the picture; do not copy its place, (3) another still from our app: match ONLY its craft and the way one big blank board faces the camera."


def quiet(place, light, layout, refs=QUIET_REF):
    return scene(QUIET + " " + place, light, layout, refs)


def close(place, light, layout, refs=REF_P):
    return "\n\n".join([HEAD.format(shape=P23), f"PLACE: {place}\nLIGHT: {light}\nLAYOUT: {layout} The app will lay felt words on the empty surface, so keep it perfectly plain: no lines, no writing, no marks.", NO_MONGLE, refs, TAIL_S])


BOARD = "ONE wide, completely EMPTY board that faces the camera straight on: {board}"
BOARD_L = "the empty board fills from about 8% to 22% of the image height and from about 8% to 92% of the image width, exactly centred;"
GREEN = "a plain, deep leaf-green felt board with a thin white frame"
out = {}

# ── 집 화면의 길 ──
out["street7"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a small, quiet part of Seoul seen from slightly above in clear, bright morning light, like the first attached image (the map screen of our app), but here ONE narrow railway track with plain wooden sleepers winds in an S-shape from the bottom of the picture up to the top instead of the path, with exactly SIX small places along it, three on the right and three on the left. {W2.BOARDS}
1. bottom right: the small street entrance of an underground railway station: a low, plain, white stone parapet, a few steps that lead down, a plain flat canopy; deep leaf-green sign.
2. lower left: one short, open station platform with one small, plain, cream-coloured train carriage with a plain green stripe standing at it; deep navy-blue sign.
3. middle right: a small, round-roofed station hall with ONE large, plain, round, completely empty cream clock face without hands or marks on its front; deep petrol-teal sign.
4. middle left: a small, calm museum with four plain white columns and three wide steps; deep plum-purple sign.
5. upper right: the same small, cream-coloured train carriage cut open at the front like a doll's house, so that we can look inside at one long, plain bench; charcoal-black sign.
6. upper left, at the end of the track: a small restaurant whose front is a round, white felt ger with one plain, orange-red wooden door and warm light inside; deep sky-blue sign.
Between the places: round felt shrubs, two young ginkgo trees, low stone walls, a few plain flower pots. No people, no cars.
LIGHT: clear, bright morning light from the left, long soft shadows, a pale clear sky.""",
    "LAYOUT: the places do not overlap each other's signs; every one of the six boards is completely visible and at least 24% of the image width; the six places are spread evenly from the bottom to the top of the picture; leave the track open and calm in the middle; keep the sky at the top to a thin strip.",
    NO_MONGLE, "Attached images in order: (1) the map screen of our app: keep its camera height, the winding way and its craft, but replace all buildings with the six listed above and leave every sign empty, (2) another still from our app: match ONLY its craft.", TAIL_S])

# ── 간판 ──
out["sign43"] = sign(
    "the street entrance of an underground railway station in Seoul in the morning, seen straight on. Under the signboard: one wide, open, plain entrance with a smooth, light-grey stone frame; inside, a wide, plain staircase leads down into soft, warm light, with one plain, slim handrail on each side.",
    "a thin plain white felt frame around a deep leaf-green felt board.",
    "fresh, clear morning light from the left, warm light from below.",
    "SCENE: nobody is there; one young ginkgo tree stands at the left edge.", REF_P)
out["sign44"] = sign(
    "the top of the stairs inside an underground railway station in Seoul, seen straight on. The walls are plain, smooth, pale-grey felt tiles with thin seams. The long signboard hangs from the ceiling on two short, plain rods. Under it: one wide, plain staircase that leads down to a bright, empty platform; far below we see a small part of one plain, cream-coloured train with a plain green stripe.",
    "a thin plain white felt frame around a deep navy-blue felt board.",
    "soft, even, bright station light from above.",
    "SCENE: nobody is there.", REF_P)
out["sign45"] = sign(
    "the wide entrance from the street into a round-roofed station hall in Seoul at noon, seen straight on. The front is plain, warm, light-cream stone felt. Under the signboard: three tall, plain, open archways side by side; through them we look into a bright, empty hall.",
    "a thin plain white felt frame around a deep petrol-teal felt board.",
    "bright noon light from above, short soft shadows.",
    "SCENE: nobody is there; two plain flower pots with round green shrubs stand at the left and right edges.", REF_P)
out["sign46"] = sign(
    "the front of a small, calm museum in Seoul in the morning, seen straight on. The front is plain, smooth, white stone felt with four plain, round columns. The signboard is fixed above the columns. Between the two middle columns: one tall, closed, plain, dark wooden double door; in front of it three wide, plain steps.",
    "a thin plain white felt frame around a deep plum-purple felt board.",
    "clear, cool morning light from the left, long soft shadows.",
    "SCENE: nobody is there.", REF_P)
out["sign47"] = sign(
    "the inside of a train carriage of an underground railway in Seoul, seen straight on: above a closed, plain, cream-coloured double door of the carriage hangs the long display board. The door has two tall, plain windows; behind them it is dark, with a few soft, long, blurred streaks of warm tunnel light. Left and right of the door one plain, slim, upright pole.",
    "a thin plain dark-grey frame around a smooth, charcoal-black felt display board, completely switched off.",
    "soft, even, warm-white carriage light from above.",
    "SCENE: nobody is there.", REF_P)
out["sign48"] = sign(
    "the beginning of a narrow little street with small restaurants in Seoul in the early evening, seen straight on. Two plain, slim, sky-blue wooden posts stand left and right, and the long signboard hangs between them across the street. Behind it, softly out of focus: three small, plain shop fronts with warm light in their windows, one of them with a round, white felt roof like a ger, and one plain, orange-red wooden door.",
    "a thin plain white felt frame around a deep sky-blue felt board.",
    "warm, cosy evening light from the windows, a clear, deep-blue sky.",
    "SCENE: nobody is there; thick, soft white wool steam rises from one window.", REF_P)

# ── 43: 모루를 만나고, 노선도를 읽고, 거꾸로 탄다 ──
out["entry43"] = quiet(
    "The street entrance of an underground railway station in Seoul early in the morning, seen perfectly straight on from the other side of a quiet street. A long, plain, light-grey stone wall runs from edge to edge; at the top of it hangs " + BOARD.format(board=GREEN) + ". Below the board, left of the middle, opens a wide, plain, dark doorway in the wall: plain stone steps with one slim, plain metal handrail lead down into warm light. Right of the doorway, on the pavement, stands ONE thin, plain, dark-green lamp post that ends below the board. MORU stands behind this thin post and believes that he is hidden: he holds it with both paws, his body sticks out on both sides, and his two lavender eyes glance sideways down the steps.",
    "low, cool morning light from the left with long, soft shadows on the pavement; warm light comes up from the steps.",
    BOARD_L + " the doorway with the steps fills from about 30% to 67% of the image height and from about 8% to 54% of the image width; MORU is only about 22% of the image height, he stands from about 45% to 67% of the image height and from about 63% to 83% of the image width; the bottom 31% is only plain, calm pavement.")
LINE = ("one big, light, cream-white felt line map on the wall of an underground railway station in Seoul, seen perfectly straight on and close, with a thin, plain, light-grey frame. On it lies exactly ONE line made of thick, plain, leaf-green wool yarn: "
        "it runs once around in one big, upright, rounded rectangle with softly rounded corners, like a running track, and closes into one loop; inside and outside of it the map is plain and empty. "
        "On the yarn line sit exactly FIVE wide, upright, plain, completely EMPTY, smooth, warm-white felt name plates with softly rounded corners and a thin, dark-green edge: one exactly in the middle of the top side, one exactly in the middle of the bottom side, one on the left side a little above its middle, one on the right side a little below its middle, and one on the right half of the top side. ")
LINE_L = ("the map fills from about 4% to 66% of the image height and almost the whole image width; the green loop goes from about 17% to 83% of the image width and from about 13% to 57% of the image height; "
          "the top plate lies at about 13% of the image height, the bottom plate at about 57%, both centred at 50% of the image width; the left plate is centred at about 19% of the image width and 30% of the image height; the right plate is centred at about 81% of the image width and 42% of the image height; the fifth plate is centred at about 79% of the image width and 19% of the image height; "
          "every plate is about 30% of the image width and about 6.5% of the image height, all five the same size, none of them cut by the edge of the picture; the bottom 32% of the picture is only plain, calm, pale-grey wall.")
out["map43"] = close(LINE, "soft, even, bright station light.", LINE_L)
SAME_MAP = "This is the SAME map as in the third attached image: keep the frame, the green loop, the five name plates, the camera and every size and position exactly as they are there. "
out["map44"] = close(
    LINE + SAME_MAP + "New is only a SECOND line made of thick, plain, deep navy-blue wool yarn: it starts above the top plate at the upper edge of the map, crosses the green line exactly at the top plate, runs straight down inside the loop and ends at ONE more plate of the same size and the same kind with a thin navy-blue edge, which lies in the middle of the loop.",
    "soft, even, bright station light.",
    LINE_L + " The new, sixth plate is centred at 50% of the image width and about 30% of the image height.",
    "Attached images in order: (1) and (2) two stills from our app: match ONLY their needle-felt miniature craft and wool textures, (3) the same line map before the second line was added.")
out["platform43"] = quiet(
    "The long platform of an underground railway station in Seoul, seen perfectly straight on from the opposite side, wide, clean and quiet. At the top hangs from the ceiling " + BOARD.format(board=GREEN) + ". At the platform stands one long, plain, cream-coloured train with one plain, leaf-green stripe and a row of plain windows with warm light. Exactly in the middle of the picture its wide double door is completely OPEN and we look into the bright, empty carriage. MORU stands all alone on the platform, a few steps to the right of the open door, holds both paws in front of himself and glances sideways at the door.",
    "soft, cool station light; warm light falls out of the open door and lies in one long patch on the platform floor.",
    BOARD_L + " the open door fills from about 33% to 66% of the image height and from about 36% to 64% of the image width; MORU is only about 21% of the image height, he stands from about 47% to 68% of the image height and from about 70% to 89% of the image width; the bottom 30% is only the plain, calm platform floor.")
CAR = ("The inside of one carriage of an underground railway train in Seoul, seen perfectly straight on from the bench on the opposite side. At the top, on the plain cream wall above the window, hangs " + BOARD.format(board="a smooth, charcoal-black felt display board with a thin, dark-grey frame, completely switched off") + ". Below it one long, wide, plain window; outside it is dark, with a few soft, long, blurred streaks of warm tunnel light. Under the window, from side to side, runs ONE long, plain, leaf-green felt bench. At the far LEFT edge and at the far RIGHT edge of the picture, beside the bench, stands one tall, closed, plain, cream-coloured carriage door each, both clearly visible. The walls are plain cream felt, the floor is plain, light-grey felt. ")
CAR_L = BOARD_L + " the window fills from about 27% to 43% of the image height; the seat of the bench lies at about 58% of the image height; the left door fills from about 0% to 16% of the image width and the right door from about 84% to 100% of the image width, both from about 26% to 68% of the image height; the bottom 28% is only the plain, calm floor."
out["train43"] = quiet(
    CAR + "The carriage is empty except for MORU: he sits on the right half of the long bench, close to ONE slim, plain, light-grey, upright pole that stands at the bench and ends below the display board, and holds on to this pole with both paws. His fringe is a little ruffled, his two lavender eyes are wide and glance sideways at the dark window. He is frightened, but he holds on bravely.",
    "soft, warm-white carriage light from above, darker towards the edges.",
    CAR_L + " MORU is only about 24% of the image height, he sits from about 42% to 66% of the image height and from about 56% to 78% of the image width; the left half of the bench is free.")

# ── 44: 짐을 든 모루가 개찰구에 끼고, 시청에서 갈아탄다 ──
GATE = ("The wide, bright hall of an underground railway station in Seoul with ONE long row of ticket gates, seen perfectly straight on. On the plain, pale-grey wall far behind the gates, at the top, hangs " + BOARD.format(board="a plain, deep navy-blue felt board with a thin white frame") + ". In front of it, from edge to edge, stand exactly FOUR identical, low, plain, light-grey gate cabinets with softly rounded tops, side by side, with exactly THREE narrow passages between them; the second passage is exactly in the middle of the picture. On the top of the cabinet directly to the RIGHT of the middle passage, at its front end, lies ONE flat, plain, square, dark-blue card reader pad. Behind the gates the empty hall goes on and one plain, wide staircase leads down. ")
GATE_L = BOARD_L + " the four cabinets stand from about 50% to 70% of the image height, each about 17% of the image width, the three passages are each about 10% of the image width; the card reader pad is centred at about 64% of the image width and about 51% of the image height and is about 11% of the image width; the bottom 28% is only the plain, calm floor with soft reflections."
out["gate44a"] = quiet(
    GATE + "MORU stands in front of the middle passage, seen from behind and slightly from the side, so that one lavender eye glances back at us. He carries the luggage of many other people because he cannot say no: one plain, sand-coloured cloth travel bag in each paw, one plain, brown suitcase under his left arm and one plain, red backpack on his back.",
    "soft, cool station light from above, a little brighter on the floor in the middle.",
    GATE_L + " MORU with the luggage is only about 25% of the image height, he stands from about 47% to 72% of the image height and from about 34% to 58% of the image width, the card reader pad beside him is completely visible.")
out["gate44b"] = quiet(
    GATE + "MORU is stuck in the middle passage: his soft, white, furry body with all the luggage is much wider than the narrow gap and bulges softly over the two cabinets beside him. We see him from the front, on the other side of the gates, looking back at us: one plain, sand-coloured cloth travel bag hangs on each paw, one plain, brown suitcase is squeezed under his left arm and one plain, red backpack looks out behind his shoulder. His two lavender eyes glance sideways under the fringe, he is very embarrassed. The place is the SAME as in the fourth attached image: keep the board, the wall, the four cabinets, the card reader pad, the staircase, the camera and every size and position exactly.",
    "soft, cool station light from above, a little brighter on the floor in the middle.",
    GATE_L + " MORU with the luggage is only about 27% of the image height, he is stuck from about 40% to 67% of the image height and from about 35% to 65% of the image width.",
    QUIET_REF[:-1] + ", (4) the same ticket gates a moment before.")
out["train44"] = quiet(
    "The inside of one carriage of an underground railway train in Seoul, seen perfectly straight on from the opposite side: we look at one long, plain, leaf-green felt bench and at ONE very wide, clear window above it. The train is standing in a station: through the window we see the bright, plain, pale-grey station wall, and on this wall hangs " + BOARD.format(board="a plain, smooth, warm-white felt name board with a thin, plain leaf-green frame") + ". MORU sits near the right end of the long bench with his back to the window and glances over his shoulder at the board outside. The luggage of other people stands in one long, tidy row on the bench beside him, all the way to the left: one plain, red backpack, one plain, brown suitcase and two plain, sand-coloured cloth travel bags.",
    "bright, even light from the station outside, soft, dim, warm-white light inside the carriage.",
    "the window fills from about 4% to 40% of the image height and from about 4% to 96% of the image width; the empty name board outside fills from about 11% to 24% of the image height and from about 12% to 88% of the image width, exactly centred and not covered by anything; MORU is only about 23% of the image height, he sits from about 43% to 66% of the image height and from about 70% to 91% of the image width; the seat of the bench lies at about 60% of the image height; the bottom 28% is only the plain, calm floor.")

# ── 45: 큰 시계 아래. 열두 시부터 두 시까지 짐이 늘어 간다 ──
HALL = ("A high, quiet, old station hall in Seoul built of pale, warm-grey stone, seen perfectly straight on. Tall, plain, arched windows stand on the left and on the right side, long, soft shafts of light with a little haze fall through them onto the polished, plain stone floor. High on the back wall hangs ONE very large, round, perfectly flat, completely EMPTY clock face of smooth, warm-white felt with a thin, plain, dark petrol-teal rim: it has no hands, no numbers and no marks at all; the app draws them. Above the clock hangs " + BOARD.format(board="a plain, deep petrol-teal felt board with a thin white frame") + ". Along the wall under the clock runs ONE long, plain, dark wooden waiting bench. ")
HALL_L = "the empty board fills from about 8% to 18% of the image height and from about 12% to 88% of the image width, exactly centred; the round clock face is a perfect circle, about 50% of the image width, its centre lies at 50% of the image width and about 38% of the image height, and nothing covers it; the seat of the bench lies at about 69% of the image height; {moru} the bottom 22% is only the plain, calm stone floor with soft reflections."
out["clock45a"] = quiet(
    HALL + "MORU sits all alone in the middle of the long, empty bench, exactly under the clock. He has come much too early. His paws lie in his lap, his two lavender eyes glance sideways. One plain, sand-coloured cloth travel bag stands beside him.",
    "cool, clear morning light from the left.",
    HALL_L.format(moru="MORU is only about 15% of the image height, he sits from about 59% to 74% of the image height and from about 42% to 58% of the image width;"))
out["clock45c"] = quiet(
    HALL + "MORU sits exactly in the middle of the bench under the clock. He has been waiting here for hours, and one traveller after the other has asked him to watch a bag for a moment, because he cannot say no: now the WHOLE long bench is full of luggage, in one long, tidy row to the left and to the right of him: two plain, sand-coloured cloth travel bags, two plain, brown suitcases, one plain, red backpack, one plain, dark-blue backpack, one closed, plain, dark-blue umbrella and one plain, round, green watermelon. MORU sits squeezed between the luggage, his paws in his lap, and his two lavender eyes glance sideways. The place is the SAME as in the fourth attached image: keep the board, the wall, the windows, the clock face, the bench, the camera, MORU's place and size and every other position exactly; only the light has changed and the luggage is new.",
    "warm, golden afternoon light from the right, the shafts of light are lower and longer.",
    HALL_L.format(moru="MORU is only about 15% of the image height, he sits from about 59% to 74% of the image height and from about 42% to 58% of the image width; the row of luggage reaches from about 10% to 90% of the image width and is never higher than MORU;"),
    QUIET_REF[:-1] + ", (4) the same hall four hours earlier.")

# 시계판의 숫자를 눌러 맞추는 화면은 어린이 시계 놀이로 보인다(시험관 셋). 모루가 안내 창구에서 시각을 묻고, 배우는 사람은 들은 시각을 고른다
out["desk45"] = quiet(
    "The quiet information window of an old, high station hall in Seoul, built of the same pale, warm-grey stone as in the third attached image, seen perfectly straight on. In the stone wall, exactly in the middle, is ONE wide window opening with a plain, dark wooden frame and one plain, dark wooden counter along its lower edge; warm lamp light falls out of it, the room behind the opening is only a soft, warm, empty glow and NOBODY can be seen in it. One small, plain brass desk lamp stands on the left end of the counter. "
    "High on the wall above the window hangs " + BOARD.format(board="a plain, deep petrol-teal felt board with a thin white frame") + ". "
    "MORU stands right in front of the counter on the polished, plain stone floor and is seen from behind, turned a little to the left: he is far too early and a little too shy to ask; one soft paw rests carefully on the edge of the counter, his head is turned a little to the side, so that ONE lavender eye can be seen under his long fringe. One plain, sand-coloured cloth travel bag stands beside him on the floor. "
    "There is NO clock, NO round disc and NO bench anywhere in this picture.",
    "cool, clear morning light falls from high windows on the left into the hall; warm, golden lamp light comes from inside the window and lies softly on MORU.",
    "the empty board fills from about 8% to 20% of the image height and from about 10% to 90% of the image width, exactly centred; the window opening fills from about 28% to 50% of the image height and from about 17% to 83% of the image width, exactly centred; MORU is only about 21% of the image height, he stands from about 45% to 66% of the image height and from about 52% to 70% of the image width; the bottom 28% is only the plain, calm stone floor with soft reflections.",
    "Attached images in order: (1) the character MORU: copy his shape, fur, fringe, arms, feet and eyes exactly, never the plain grey room or the stone block, (2) a new still from our app: match its calm, cinematic light, its needle-felt craft and the SMALL size of the character in the picture; do not copy its place, (3) another hall of the same old station from our app: match its stone, its calm colours and its craft, but not its clock, its bench or its windows.")

# 같은 시계 홀만 아홉 장 이어지면 지루하다(시험관 셋). 노야는 반 시간 늦게 시청 앞 광장의 거리 시계 아래로 온다
out["plaza45"] = scene(
    QUIET.replace("MORU is SMALL in this picture, a part of the scene: he never poses for us, he is never a portrait and never fills the picture.", "NOYA is SMALL in this picture, a part of the scene: NOYA never poses for us, is never a portrait and never fills the picture.") + " "
    "The wide, quiet, pale stone plaza in front of an old, pale stone city hall in Seoul, seen straight on. In the middle of the plaza stands ONE tall street clock on one slim, plain, dark petrol-teal post: ONE very large, round, perfectly flat, completely EMPTY clock face of smooth, warm-white felt with a thin, plain, dark petrol-teal rim: it has no hands, no numbers and no marks at all; the app draws them. On top of the same post, directly above the clock, sits " + BOARD.format(board="a plain, deep petrol-teal felt board with a thin white frame") + ". "
    "Far behind, soft and out of focus, lies the low, calm, pale stone city hall with plain arched windows, and on the left and on the right stands one young ginkgo tree with yellow leaves. "
    "NOYA has just strolled up, half an hour late and not in the least hurry, and has already sat down on one low, plain stone block right beside the post, as if the others were the late ones; the two half-closed amber eyes look lazily sideways up to the clock.",
    "warm, low, golden afternoon light from the right, long, soft shadows on the stone paving, a thin warm line of light along the outline of NOYA.",
    "the empty board fills from about 8% to 18% of the image height and from about 12% to 88% of the image width, exactly centred; the round clock face is a perfect circle, about 44% of the image width, its centre lies at 50% of the image width and about 35% of the image height, and nothing covers it; NOYA is only about 14% of the image height, sits from about 51% to 65% of the image height and from about 60% to 78% of the image width; the bottom 25% is only the plain, calm stone paving.",
    "Attached images in order: (1) the character NOYA: copy the shape, the velvet, the colours, the ears, the tail and the eyes exactly, never the plain white background, (2) a new still from our app: match its calm, cinematic light, its needle-felt craft and the SMALL size of the character in the picture; do not copy its place, (3) another still from our app: match the craft of its large, round, empty clock face and the way one big blank board faces the camera, but not its place.",
    (W1.NOYA, NO_FACE, "NOYA is the only character in this image: there is NO other character, no person and no other animal anywhere."), TAIL_S)

# ── 46: 닫힌 박물관. 힘센 모루가 문을 당기니 손잡이가 떨어진다 ──
DOOR = ("The entrance of a calm, old museum in Seoul early in the morning, seen perfectly straight on from the bottom of the steps. A high, plain, smooth, white stone wall; at the top of it hangs " + BOARD.format(board="a plain, deep plum-purple felt board with a thin white frame") + ". Below it, between two plain, round, white columns, stands ONE tall, wide, completely closed, plain, dark-brown wooden double door. Three wide, plain, white stone steps lead up to it. {handles} ")
DOOR_L = BOARD_L + " the double door fills from about 27% to 63% of the image height and from about 29% to 71% of the image width, exactly centred; the two columns stand at about 18% and 82% of the image width; the steps lie from about 63% to 73% of the image height; the bottom 27% is only the plain, calm stone pavement."
out["door46a"] = quiet(
    DOOR.format(handles="On each of the two door wings, close to the middle, sits one long, upright, plain brass handle.") + "MORU stands on the top step in front of the right door wing, seen from behind and from the side, holds the right handle with both paws, leans back and pulls at it; the door does not move. One lavender eye glances back at us.",
    "low, clear, cool morning light from the left, long, soft shadows of the columns on the wall.",
    DOOR_L + " MORU is only about 21% of the image height, he stands from about 43% to 64% of the image height and from about 54% to 75% of the image width; the left door wing with its handle is completely visible.")
out["door46b"] = quiet(
    DOOR.format(handles="On the LEFT door wing, close to the middle, sits one long, upright, plain brass handle; on the RIGHT door wing the handle is missing, there is only plain, smooth wood.") + "MORU sits on the top step in front of the right door wing, turned to us: in his right paw he holds the long brass handle, which has come off, and with his left paw he hides half of his face. His two lavender eyes glance sideways under the fringe; he is terribly sorry. The place is the SAME as in the fourth attached image: keep the board, the wall, the columns, the door, the left handle, the steps, the camera and every size and position exactly.",
    "low, clear, cool morning light from the left, long, soft shadows of the columns on the wall.",
    DOOR_L + " MORU is only about 21% of the image height, he sits from about 45% to 66% of the image height and from about 53% to 76% of the image width.",
    QUIET_REF[:-1] + ", (4) the same door a moment before.")
out["hours46"] = close(
    "the plain, smooth, white stone wall beside the door of a small museum in Seoul, seen perfectly straight on and close. On the wall hangs ONE tall board made of exactly SEVEN wide, identical, slim, completely EMPTY strips, one below the other, with thin, even gaps between them: plain, smooth, warm-white felt strips in one thin, plain, deep plum-purple frame.",
    "clear, cool morning light from the left, calm around the edges.",
    "the framed board fills from about 7% to 62% of the image height and from about 7% to 93% of the image width, exactly centred; all seven strips have the same size, each is about 6.6% of the image height; keep the bottom 34% calm (the plain stone wall).")

# ── 47: 눈을 감고 안내 방송을 듣는다 ──
out["train47"] = quiet(
    CAR + "It is late in the evening and the carriage is empty except for MORU, who sits in the middle of the long bench and sleeps deeply: his big, soft body has sunk down into the bench, his head is tilted to the right, and his long, wavy fringe has fallen down completely over his closed eyes, so that NO eyes are visible. His paws lie in his lap. One plain, red backpack leans against him. The two doors at the far left and at the far right are closed and clearly visible.",
    "soft, dim, warm evening light in the carriage, darker towards the edges, very calm.",
    CAR_L + " MORU is only about 24% of the image height, he sits from about 42% to 66% of the image height and from about 39% to 61% of the image width; nothing stands in front of the two doors.")
out["platform47"] = quiet(
    "The long platform of an underground railway station in Seoul late in the evening, seen perfectly straight on from the opposite side, wide and empty. At the top hangs from the ceiling " + BOARD.format(board=GREEN) + ". At the platform stands one long, plain, cream-coloured train with one plain, leaf-green stripe and a row of plain windows with warm light. Exactly in the middle of the picture its wide double door is completely OPEN. Inside, on the plain, leaf-green bench directly behind the open door, sits MORU; he has just woken up with a start: his fringe stands up on one side, his two lavender eyes are very wide and glance sideways, one paw is raised. At the far right of the platform one plain, wide staircase leads up into brighter light.",
    "dim, cool station light; warm light falls out of the open door onto the platform floor, and brighter light comes down the staircase on the right.",
    BOARD_L + " the open door fills from about 33% to 67% of the image height and from about 35% to 65% of the image width; MORU is only about 22% of the image height, he sits inside the door from about 42% to 64% of the image height and from about 40% to 60% of the image width; the staircase fills from about 82% to 100% of the image width; the bottom 30% is only the plain, calm platform floor.")
out["plates47"] = close(
    "the plain, smooth, pale-grey tiled wall of an underground railway station in Seoul, seen perfectly straight on. On the wall hang exactly THREE wide, identical sign plates, one below the other, with even gaps between them: plain, smooth, warm-white felt plates with thin, deep leaf-green frames, each completely EMPTY.",
    "soft, even, bright station light.",
    "the three empty plates together fill from about 8% to 58% of the image height; each is about 88% of the image width and about 14% of the image height, all the same size and exactly centred; keep the bottom 36% calm (the plain wall).")

# ── 48: 혼자 몽골 거리에 닿는다. 모루도 혼자 와 있다 ──
out["street48"] = scene(
    "a narrow side street in Seoul at blue hour, seen from the other side of the street, calm and cinematic like a still from a quiet film. In the middle stands the front of one small Mongolian restaurant: a plain, white felt wall, gently curved like a round ger, with ONE plain, orange-red wooden door on the left and one wide, low window on the right, warm light behind both. Above the door and the window hangs " + BOARD.format(board="a plain, deep sky-blue felt board with a thin white frame") + ". In front of the window stands one plain, small wooden table with two plain, empty wooden chairs. On both sides the dark, blue-grey brick walls of the neighbouring houses, one or two small windows with warm light, far behind the roofs a dark hill with a small, slim tower. MORU is SMALL in this picture: he waits on the pavement right beside the orange-red door, half in the warm light of the doorway, a little shy; one paw holds one plain, small, flat, leaf-green transit card, the other paw is slightly raised to greet us.",
    "deep blue evening light over the whole street; the only warm light comes from the door and the window and falls in two soft, long patches on the pavement; a little thick, soft white wool steam rises behind the window.",
    BOARD_L + " the restaurant front fills from about 24% to 66% of the image height; MORU is only about 21% of the image height, he stands from about 45% to 66% of the image height and from about 30% to 47% of the image width; the bottom 30% is only the plain, calm pavement.")
out["counter48"] = counter(
    "the inside of a small, cosy Mongolian restaurant in Seoul in the evening.", "a plain, deep sky-blue felt board with a thin white frame.",
    "smooth, warm, honey-coloured wooden felt.", "warm, cosy evening light; behind the counter one blurred, big, plain, steaming pot, one plain shelf with a few plain white bowls and a round, white felt wall like the inside of a ger with a few slim, plain, orange-red wooden roof poles.")
out["menu48"] = close(
    "the plain, white felt wall of a small Mongolian restaurant in Seoul, seen perfectly straight on. On the wall hang exactly FOUR wide, identical, slim menu boards, one below the other, with small even gaps between them: plain, smooth, warm-white felt panels with thin, deep sky-blue frames, each completely EMPTY. Below them, softly out of focus, the plain top of a honey-coloured wooden counter.",
    "warm, cosy evening light from the right, calm around the edges.",
    "the four empty boards together fill from about 9% to 58% of the image height; each is about 86% of the image width and about 10.5% of the image height, all the same size and exactly centred; keep the bottom 34% calm.")
TABLE_REF = "Attached images in order: (1) the character MORU: copy his shape, fur, fringe, arms, feet and eyes exactly, (2) a still from our app with MONGLE: copy the shape, colour and eyes of MONGLE exactly, (3) another still from our app: match ONLY its needle-felt miniature craft and the way one big blank board faces the camera."
out["table48"] = "\n\n".join([
    HEAD.format(shape=P23),
    "PLACE AND SCENE: dinner in a small, cosy Mongolian restaurant in Seoul in the evening. We sit at the table ourselves and look at the FOOD, like in a beautiful cookbook photograph; the food is the main subject, large and perfectly sharp. On the plain, dark honey-coloured wooden table, close to us: in the middle one large, plain, white plate with five golden-brown, crisp, half-moon-shaped, flat, fried meat pies, one of them broken in half so that we see the juicy, finely chopped filling; on the left and on the right one plain, white bowl of pale, milky tea each, with thick, soft white wool steam; one plain, small, folded linen napkin. On the white felt wall behind, at the top, hangs " + BOARD.format(board="a plain, deep sky-blue felt board with a thin white frame") + ". Between the wall and the food, on the other side of the table, clearly smaller and SOFTLY OUT OF FOCUS, sit exactly TWO friends: on the RIGHT the white, furry MORU, holding one plain, white bowl with both paws, his two lavender eyes look down at the food; on the LEFT the small, coral-red MONGLE looks over the edge of the table at the food."
    "\nLIGHT: warm, low evening light from one plain paper lamp just above the table; the corners of the room are calm and darker."
    "\nLAYOUT: " + BOARD_L + " the two friends fill only from about 28% to 46% of the image height; the food fills from about 45% to 68% of the image height and almost the whole image width; the front edge of the table top lies at about 72% of the image height, the bottom 26% is only the plain, darker front of the table, calm and empty. The app will lay felt words on the empty board, so keep it perfectly plain: no lines, no writing, no marks.",
    "\n".join([W1.MONGLE, MORU, NO_FACE]), "There are exactly these two characters and no others, no person and no animal anywhere.", TABLE_REF,
    TAIL_M.replace("only MORU keeps his own long, silky fur and his glassy lavender eyes", "only MORU keeps his own long, silky fur and his glassy lavender eyes, and MONGLE keeps its glossy black bead eyes")])

# ── 오려 쓰는 물건 ──
out["sheetT"] = sheet("""1. (top left) one small, plain, cream-coloured train carriage of an underground railway seen exactly from its long side, with one plain, leaf-green stripe, three plain windows with warm light and two plain doors.
2. (top right) one plain, flat, landscape-format, leaf-green transit card with softly rounded corners and one thin, plain, white stripe, standing upright, seen from the front.
3. (middle left) one plain, white plate with three golden-brown, half-moon-shaped, flat, fried meat pies with a plain, pinched edge.
4. (middle right) one plain, white plate with four plump, round, steamed white dumplings, each gathered into a few simple folds at the top, completely closed.
5. (bottom left) one plain, white plate with a heap of wide, flat, light-brown fried noodles with a few strips of meat, orange carrot and green onion.
6. (bottom right) one plain, round, white bowl without a handle, full of pale, milky, beige tea, with a little thick, soft white wool steam.""")
# 낱개로 세는 음식과 한 칸 더: 호쇼르 다섯 개는 접시가 아니라 하나씩 놓인다. 남색 줄 열차는 일 호선이다
out["sheetU"] = sheet("""1. (top left) ONE single golden-brown, half-moon-shaped, flat, fried meat pie with a plain, pinched, rounded edge at the top, lying flat side down and seen from the front, with NO plate under it.
2. (top right) ONE single plump, round, steamed white dumpling, gathered into a few simple folds at the top, completely closed, with NO plate under it.
3. (middle left) one small, plain, cream-coloured train carriage of an underground railway seen exactly from its long side, with one plain, dark navy-blue stripe, three plain windows with warm light and two plain doors.
4. (middle right) one folded paper map made of felt: a plain, cream-coloured, upright, accordion-folded leaflet with four folds, half open, with one thin, plain, leaf-green line along its upper edge and nothing else on it.
5. (bottom left) one plain, empty, round, flat, white plate seen from slightly above, with nothing on it.
6. (bottom right) one small, plain, dark red backpack with one plain flap and two short straps, standing upright, completely closed.""")

if __name__ == "__main__":
    to = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    to.mkdir(parents=True, exist_ok=True)
    for k, v in out.items():
        (to / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
