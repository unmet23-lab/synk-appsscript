# -*- coding: utf-8 -*-
"""SYNK HANGUL 365 여섯째 거리, 고시원과 내 방(Day 36~42)의 그림 지시문을 짓는다(2026-12-19).

    python -X utf8 docs/디자인/몽글앱_고시원거리_20261219/판/_지시문만들기.py <나갈 폴더>

머리말, 꼬리말, 가게 앞과 계산대와 물건 판의 틀은 앞 거리의 것을 그대로 쓴다.
그림에는 글자를 굽지 않는다. 간판, 층 안내판, 열쇠의 꼬리표, 문 위의 팻말, 광고 종이는 모두 비운다.
방 안의 자리(위, 아래, 안, 옆, 앞)를 사진에서 바로 누르므로, 가구끼리 겹치지 않게 벌리고 침대와 책상 밑을 비워 둔다.
창문 셋(window36a, window36b, window42)은 같은 창이어야 해서 앞의 것을 보여 주고 이어 굽는다.
친구 다섯이 모인 방(friends42)은 오리지널 5종의 정본 화보를 붙여 장면과 함께 굽는다.
"""
import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("two", HERE.parents[1] / "몽글앱_1급두거리_20261215" / "판" / "_지시문만들기.py")
W2 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W2)
W1 = W2.W1
HEAD, TAIL, TAIL_F, NO_MONGLE, NO_FACE, REF_P, P23 = W1.HEAD, W1.TAIL, W1.TAIL_F, W1.NO_MONGLE, W1.NO_FACE, W1.REF_P, W1.P23
sign, close, counter, sheet = W2.sign, W2.close, W2.counter, W2.sheet

out = {}

# ── 집 화면의 길 ──
out["street6"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a quiet little residential lane on a gentle hill in Seoul seen from slightly above, in fresh, clear early-morning light, like the first attached image (the map screen of our app): one pale stone path winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN small places along it, three on the left and four on the right. Four of these places are little rooms with an open front, like the rooms of a doll's house, so that we can look inside. {W2.BOARDS}
1. bottom right: a narrow, plain, light-grey four-storey guesthouse building with rows of small, identical windows and one glass door; deep slate-blue sign.
2. lower left: a tiny bedroom with an open front: one narrow bed with a plain blanket and one small desk; deep petrol-teal sign.
3. middle right: a small washroom with an open front: plain pale-blue walls, one mirror, one white washing machine; deep ocean-blue sign.
4. middle left: a small shared kitchen with an open front: one tall cream refrigerator and one wooden table; deep olive-green sign.
5. upper right: a rice-cake shop with a honey-coloured wooden front and two trays of plain white and pink rice cakes; deep rose-plum sign.
6. upper left: a small estate agent's office with one wide window full of plain white paper sheets; deep brick-red sign.
7. top right, at the end of the path: the same tiny bedroom with an open front, now full of warm light, with one string of plain paper lamps across the room; deep midnight-violet sign.
Between the places: round felt shrubs, two young ginkgo trees, low stone walls, a few plain flower pots. No people, no cars.
LIGHT: fresh early-morning light from the left, long soft shadows, a pale clear sky.""",
    W2.STREET_LAYOUT, NO_MONGLE, W2.STREET_REF, TAIL])

# ── 간판과 문 ──
out["sign36"] = sign(
    "the entrance of a plain, narrow, four-storey guesthouse building in a side street in Seoul early in the morning, seen straight on. The front is plain, light-grey felt. Under the signboard: one simple glass door with a slim dark-grey frame; behind the glass the first steps of a narrow staircase in soft, warm light. To the right of the door four small, plain, closed mailboxes in one row.",
    "a thin plain white felt frame around a deep slate-blue felt board.",
    "fresh, clear early-morning light from the left, long soft shadows.",
    "SCENE: nobody is there; one large, plain, sand-coloured cloth travel bag stands beside the door.", REF_P)
out["door37"] = sign(
    "the plain door of one small guesthouse room in Seoul, seen perfectly straight on from the corridor. The corridor wall is plain, warm cream felt. Under the board: one closed, plain, honey-coloured wooden door, exactly in the middle of the picture, with one simple, round brass door knob on its right side.",
    "a thin plain white felt frame around a deep petrol-teal felt board.",
    "soft, warm corridor light from above.",
    "SCENE: nobody is there; on the floor to the left of the door stands one pair of plain, small, grey house slippers.", REF_P)
out["sign38"] = sign(
    "the door of a shared washroom at the end of a guesthouse corridor in Seoul at night, seen perfectly straight on. The corridor wall is plain, pale-blue felt. Under the board: one closed, plain, white door with one narrow, upright pane of frosted glass that is completely dark.",
    "a thin plain white felt frame around a deep ocean-blue felt board.",
    "quiet night light: one small, warm wall lamp on the left, the rest of the corridor is dim and blue.",
    "SCENE: nobody is there; one plain, white laundry basket stands on the floor to the right of the door.", REF_P)
out["sign39"] = sign(
    "the open doorway of a small shared kitchen in a guesthouse in Seoul in the morning, seen perfectly straight on. The wall is plain, warm cream felt. Under the board: one wide open doorway; through it we see one tall, plain, cream-coloured refrigerator, one small plain wooden table and one small window in bright morning light.",
    "a thin plain honey-coloured wooden frame around a deep olive-green felt board.",
    "bright, fresh morning light from inside the kitchen.",
    "SCENE: nobody is there.", REF_P)
out["sign40"] = sign(
    "the front of a small, traditional rice-cake shop in a Seoul side street in the morning, seen straight on. The front is plain, honey-coloured wood. Under the signboard: one wide, low, open counter window with two plain wooden trays: on the left tray a neat row of plain white, round rice cakes, on the right tray a neat row of plain pale-pink, round rice cakes; behind the counter one big, plain bamboo steamer with thick, soft white wool steam.",
    "a thin plain honey-coloured wooden frame around a deep rose-plum felt board.",
    "soft, bright morning light from the right, warm light from inside.",
    "SCENE: nobody is there.", REF_P)
out["sign41"] = sign(
    "the front of a small estate agent's office in a Seoul side street in the afternoon, seen straight on. The front is plain, light felt with slim dark window frames. Under the signboard: one wide shop window; taped to the inside of the glass hang exactly six plain, white, completely empty sheets of paper in two neat rows. On the right a plain glass door.",
    "a thin plain white felt frame around a deep brick-red felt board.",
    "clear afternoon light from the left, soft shadows.",
    "SCENE: nobody is there; one plain flower pot with a small round green shrub stands beside the door.", REF_P)
out["sign42"] = sign(
    "the plain door of one small guesthouse room in Seoul in the evening, seen perfectly straight on from the corridor. The corridor wall is plain, warm cream felt. Under the board: one closed, plain, honey-coloured wooden door, exactly in the middle of the picture, with one simple, round brass door knob on its right side; warm light shines out under the door. One string of small, plain paper lamps hangs in one soft curve below the board.",
    "a thin plain white felt frame around a deep midnight-violet felt board.",
    "warm, cosy evening light from the paper lamps.",
    "SCENE: nobody is there; on the floor in front of the door stand exactly five pairs of plain, small house slippers in five different plain colours in one neat row.", REF_P)

# ── 읽는 판 ──
out["floors36"] = close(
    "the plain, light-grey plaster wall beside the stairs of a narrow building in Seoul, seen perfectly straight on. On the wall hang exactly FOUR wide, identical, slim directory boards, one below the other, with small even gaps between them: plain, smooth white felt panels with thin slate-blue frames, each completely EMPTY. Below them, at the bottom of the picture, the first two plain stone steps of a staircase.",
    "fresh, clear morning light from the left, calm around the edges.",
    "the four empty boards together fill from about 9% to 58% of the image height; each is about 86% of the image width and about 10.5% of the image height, all the same size and exactly centred; keep the bottom 34% calm (plain wall and two plain steps).")
out["keys37"] = close(
    "a plain wooden key board on the wall of a small guesthouse office in Seoul, seen perfectly straight on. At the top of the key board sits ONE wide, completely EMPTY board: a plain, deep petrol-teal felt board with a thin white frame. Below it exactly FOUR keys hang on four plain brass hooks, in two rows with two keys in each row, far apart from each other. Every key is one plain, old-fashioned brass key, and directly below every key hangs one big, upright, plain, completely EMPTY, cream-coloured felt name tag with softly rounded corners: exactly FOUR identical, wide tags.",
    "soft, warm light from the left, small soft shadows on the wood.",
    "the empty board fills from about 8% to 20% of the image height and from about 8% to 92% of the image width, exactly centred; the four tags are each about 36% of the image width and about 9% of the image height; the tags of the upper row lie at about 37% of the image height, the tags of the lower row at about 58%; the left tags are centred at about 28% and the right tags at about 72% of the image width; the keys hang directly above their tags and do not cover them; below 66% of the image height everything is calm (plain wood).")
out["ads41"] = close(
    "the shop window of a small estate agent's office in Seoul, seen perfectly straight on and very close. Taped to the inside of the glass with small, plain strips of paper tape hang exactly THREE wide, identical sheets of plain, smooth, white paper felt, one below the other, with even gaps between them, parallel to the picture's edges, each completely EMPTY. Behind the glass the office is softly out of focus: one plain desk and one plain chair in warm light.",
    "clear afternoon light, calm around the edges.",
    "the three empty sheets together fill from about 7% to 60% of the image height; each is about 86% of the image width and about 16% of the image height, all the same size and exactly centred; keep the bottom 34% calm (the plain dark window sill and the plain front below it).")
out["fridge39"] = close(
    "the inside of ONE wide, open, plain, cream-coloured refrigerator in a shared guesthouse kitchen in Seoul, seen perfectly straight on; the refrigerator fills the whole width of the picture. At its very top sits ONE wide, completely EMPTY board: a plain, deep olive-green felt board with a thin honey-coloured wooden frame. Below it two plain, pale glass shelves, one above the other; on each shelf stand exactly TWO things, far apart from each other: on the upper shelf on the left one plain, white paper milk carton with a folded top, on the upper shelf on the right one clear glass jar full of red cabbage kimchi with a plain lid; on the lower shelf on the left one plain, dark-brown bottle of cola with a plain red cap and no label, on the lower shelf on the right one small, plain, grey paper tray with four plain, light-brown eggs. On the front edge of the shelf, directly below each of the four things, sits one wide, upright, plain, completely EMPTY cream-coloured name card: exactly FOUR identical cards.",
    "cool, bright, even refrigerator light from above, warm kitchen light at the edges.",
    "the empty board fills from about 7% to 19% of the image height and from about 8% to 92% of the image width, exactly centred; the four cards are each about 38% of the image width and about 7% of the image height; the cards of the upper shelf lie at about 44% of the image height, the cards of the lower shelf at about 69%; the left cards are centred at about 28% and the right cards at about 72% of the image width; the things stand directly above their cards and do not cover them; below 75% of the image height only the plain, closed, empty bottom drawer of the refrigerator.")

# ── 계산대와 책상 ──
out["counter36"] = counter(
    "the small manager's office of a guesthouse in Seoul in the morning.", "a plain, deep slate-blue felt board with a thin white frame.",
    "smooth, warm, light-brown wooden felt.", "fresh, clear morning light from the left; behind the counter a blurred, plain wooden key board with a few plain brass keys and one plain shelf with folded white towels.")
out["counter39"] = counter(
    "the small shared kitchen of a guesthouse in Seoul in the morning. We sit at the kitchen table.", "a plain, deep olive-green felt board with a thin honey-coloured wooden frame.",
    "a plain table top of smooth, light, honey-coloured wooden felt.", "bright, fresh morning light from the window on the right; behind the table a blurred, tall cream-coloured refrigerator and a small stove with one plain pot.")
out["counter40"] = counter(
    "the inside of a small, traditional rice-cake shop in Seoul in the morning.", "a plain, deep rose-plum felt board with a thin honey-coloured wooden frame.",
    "smooth, clean, pale wooden felt.", "soft, bright morning light from the right; behind the counter a blurred, big, plain bamboo steamer with soft white steam and one tray of white and pink rice cakes.")
out["counter41"] = counter(
    "the inside of a small estate agent's office in Seoul in the afternoon. We sit at the desk.", "a plain, deep brick-red felt board with a thin white frame.",
    "a plain desk top of smooth, dark walnut-brown felt.", "clear afternoon light from the window on the left; behind the desk one blurred, plain shelf with a few plain grey folders and one green plant in a plain pot.")

# ── 사진 속 자리를 바로 누르는 방들 ──
BOARD_TOP = "On the back wall, at the very top, hangs ONE wide, completely EMPTY board that faces the camera straight on: {board}"
BOARD_TOP_L = "the empty board fills from about 8% to 23% of the image height and from about 8% to 92% of the image width, exactly centred;"
ROOM = "one tiny, narrow guesthouse room in Seoul, seen perfectly straight on from its open front, like one room of a doll's house; we see the back wall, a strip of the side walls and the floor. " + BOARD_TOP.format(board="a plain, deep petrol-teal felt board with a thin white frame.") + " The walls are plain, warm cream felt, the floor is plain, light, honey-coloured wooden felt. On the LEFT, along the back wall, stands ONE narrow single bed, seen from its long side: a plain, light wooden frame on four tall legs, a plain white mattress and one plain, folded, dusty-blue blanket at its left end; the space under the bed is open and completely empty. On the RIGHT, against the back wall, stands ONE small, plain, light wooden desk on four slim legs; the desk top is completely empty and the space under the desk is open and completely empty; there is no chair. On the back wall, exactly in the middle between the bed and the desk and higher than both, sits ONE small, square window with a plain white fabric blind that is completely down. {front}"
out["room36"] = close(
    ROOM.format(front="On the floor in front, in the middle, stands ONE large, sand-coloured cloth travel bag with two handles; its top is wide open and it is empty."),
    "soft, clear daylight from the front left, gentle shadows under the furniture so that the empty space below the bed and below the desk is clearly visible.",
    BOARD_TOP_L + " the window fills from about 27% to 40% of the image height and from about 40% to 60% of the image width; the bed fills from about 4% to 50% of the image width, the top of its mattress lies at about 54% of the image height and the open space below it goes down to about 68%; the desk fills from about 58% to 96% of the image width, its top lies at about 51% of the image height and the open space below it goes down to about 68%; the open travel bag fills from about 36% to 64% of the image width and from about 68% to 84% of the image height; nothing overlaps anything else; the bottom 14% is only plain, calm floor.")
WINDOW = "the plain, warm cream wall of a tiny guesthouse room in Seoul, seen perfectly straight on and close. At the top of the wall hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep petrol-teal felt board with a thin white frame. Below it sits ONE large, square window with a plain, white wooden frame and a narrow, empty window sill; {state}"
WINDOW_L = BOARD_TOP_L + " the window fills from about 29% to 66% of the image height and from about 17% to 83% of the image width, exactly centred; below the window only the plain wall, calm and empty."
out["window36a"] = close(
    WINDOW.format(state="a plain, white, slightly folded fabric blind is completely down and covers the whole glass; soft, bright daylight glows evenly through the fabric, so that we expect a bright view behind it; one short, plain pull cord with a small wooden bead hangs at its right side."),
    "soft, warm daylight, hopeful and bright.", WINDOW_L)
SAME = "This is the SAME window as in the third attached image: keep the board, the wall, the window frame, the window sill, the camera and every size and position exactly as they are there."
out["window36b"] = close(
    WINDOW.format(state="the fabric blind is now completely rolled up at the top of the frame, and the window is wide open: directly behind it, only a hand's width away, stands the plain, red brick wall of the next house and fills the whole window from edge to edge. There is no sky, no street and no view at all, only bricks.") + " " + SAME,
    "flat, dull light on the bricks, the room itself stays softly lit.", WINDOW_L).replace(
    "do not copy their places, objects or light.", "do not copy their places, objects or light, (3) the same window before it was opened.")
out["window42"] = close(
    WINDOW.format(state="the fabric blind is completely rolled up at the top of the frame, and the window is wide open. On the brick wall directly behind it hangs ONE large, landscape-format felt picture in a thin, plain wooden frame that fills almost the whole window: a wide, gently rolling green steppe under a big, clear blue sky, one small, white, round felt ger with a plain door in the middle distance, three tiny horses grazing beside it and one long, winding, pale-blue river. Only at the very edges of the window a few red bricks are still visible around the picture.") + " " + SAME + " One string of small, plain, warm paper lamps hangs in one soft curve along the top of the window.",
    "warm, cosy evening light from the paper lamps falls on the picture of the steppe, so that it glows softly.", WINDOW_L).replace(
    "do not copy their places, objects or light.", "do not copy their places, objects or light, (3) the same window without the picture.")
# 두 층의 문 여섯: 위는 사 층, 아래는 삼 층. Day 38의 밤(화장실 찾기)과 Day 40의 낮(이사 떡 돌리기)에 함께 쓴다
out["floors40"] = close(
    "the inside of a plain guesthouse building in Seoul, cut open like a doll's house and seen perfectly straight on: exactly TWO corridors, one above the other, separated by one thin, plain, white floor slab. " + BOARD_TOP.format(board="a plain, deep slate-blue felt board with a thin white frame.") + " On the back wall of EACH corridor are exactly THREE closed, plain, honey-coloured wooden doors side by side at even distances, all six doors the same size and shape, each with one simple, small brass door knob. Directly above EACH door sits one wide, upright, plain, completely EMPTY, cream-coloured door plate: exactly SIX identical plates. The corridor walls are plain, warm cream felt, the floors are plain, light wooden felt. There is nothing else in the corridors.",
    "soft, even, bright daylight, very gentle shadows.",
    BOARD_TOP_L + " the upper corridor fills from about 26% to 53% of the image height, the lower corridor from about 55% to 82%; the doors are centred at about 18%, 50% and 82% of the image width, each about 20% of the image width and about 17% of the image height, standing on the floor of their corridor; each plate is about 26% of the image width and about 5% of the image height, exactly centred above its door; the doors and plates of the lower corridor stand exactly below those of the upper one; the bottom 16% is only the plain outer wall of the building, calm and empty.")
out["bath38"] = close(
    "the small shared washroom of a guesthouse in Seoul, seen perfectly straight on. " + BOARD_TOP.format(board="a plain, deep ocean-blue felt board with a thin white frame.") + " The wall is plain, smooth, pale-blue felt. Side by side along the back wall, from left to right and clearly apart from each other: (1) on the LEFT one plain, white washing machine with one plain, smooth, closed, round, dark glass door, its flat top is empty; (2) in the MIDDLE one plain, white wash basin, and directly above it one large, upright, plain mirror with a thin white frame that reflects only the plain, empty, dim wall behind us; (3) on the RIGHT, directly beside the mirror and at the same height, one plain, square, white light switch on the wall; below it one plain, white towel hangs on one plain hook. The floor is plain, light-grey felt.",
    "soft, even, bright light from above, everything is clearly visible.",
    BOARD_TOP_L + " the washing machine fills from about 5% to 33% of the image width and from about 50% to 74% of the image height; the mirror fills from about 39% to 67% of the image width and from about 28% to 52% of the image height; the wash basin lies below it at about 60% of the image height; the light switch is centred at about 81% of the image width and about 38% of the image height and is about 10% of the image width; the towel hangs from about 48% to 62% of the image height; nothing overlaps anything else; the bottom 20% is only plain, calm floor.")

# ── 집들이: 다섯 친구가 작은 방에 다 들어왔다 ──
FRIENDS_REF = "Attached images in order: (1) the five characters, left to right MONGLE, SOLIO, NOYA, YUZU, BITO: copy their shape, material, colours and eyes exactly, never the plain white background, (2) the same little room by day: keep its board, bed, desk, window, bag, camera and every position exactly, (3) another still from our app — match ONLY its needle-felt miniature craft."
out["friends42"] = "\n\n".join([
    HEAD.format(shape=P23),
    "PLACE: " + ROOM.format(front="On the floor in front, in the middle, stands ONE large, sand-coloured cloth travel bag with two handles; its top is wide open. On the floor at the right, in front of the desk, stands ONE plain, light wooden chair with a low back, turned towards us. One string of small, plain, warm paper lamps hangs in one soft curve from wall to wall directly below the board.") + """
SCENE: all FIVE friends have squeezed into the tiny room, and each one sits in its own place, completely visible and clearly apart from the others:
- BITO sits on top of the bed, in the middle of the mattress, his short legs hang over the edge.
- NOYA sits directly in front of the window, on the narrow window sill, with the closed white blind behind.
- SOLIO floats just above the empty desk top, in the middle of it.
- MONGLE sits inside the open travel bag; only the upper half with the two eyes looks out over the rim of the bag.
- YUZU stands behind the chair; the yellow hood with the two glowing eyes looks over the back of the chair.
Nothing is under the bed and nothing is under the desk.
LIGHT: warm, cosy evening light from the paper lamps, the corners of the room are a little darker; a thin warm line of light along the outlines of NOYA and SOLIO separates them clearly from the background.
LAYOUT: the board, the window, the bed, the desk and the bag have exactly the same places and sizes as in the second attached image; each friend is about 16% to 20% of the image width; the bottom 14% is only plain, calm floor.""",
    "\n".join([W1.MONGLE, W1.SOLIO, W1.NOYA, W1.YUZU, W1.BITO, NO_FACE]), "There is NO other character, no person and no animal anywhere in this image.", FRIENDS_REF, TAIL_F])

# ── 오려 쓰는 물건 ──
out["sheetS"] = sheet("""1. (top left) one plain, old-fashioned brass key on a short cord with one plain, empty, cream-coloured felt tag, standing upright.
2. (top right) one plain, light wooden chair with a low back, seen from the front and slightly from the left.
3. (middle left) a small gift of Korean rice cakes: one plain, square, white paper box without a lid, with four plain, round, smooth rice cakes in it, two white and two pale pink, tied with one thin, plain, deep rose-plum ribbon.
4. (middle right) one single, plain, round, white rice cake cut exactly in half: the two halves lie side by side on one small, plain, white plate, smooth dark-red sweet bean filling visible on the cut sides.
5. (bottom left) one plain, MIDNIGHT-INDIGO felt mug with one handle; the upper rim rises to two small, soft, pointed cat ears at the left and right; a little white milk is left in it and one single white drop of milk runs down its front.
6. (bottom right) one landscape-format felt picture in a thin, plain wooden frame, standing upright: a wide, gently rolling green steppe under a big, clear blue sky, one small, white, round felt ger with a plain door, three tiny horses and one long, winding, pale-blue river.""")

# 떡 한 상자에 떡을 하나만 담는다: 넷이 든 상자 네 개를 본 시험관이 「떡 네 개」와 「네 상자」를 헷갈려 했다
out["sheetT"] = out["sheetS"].split("On a perfectly plain")[0] + """On a perfectly plain, flat, even, light-grey background stand exactly TWO separate felt objects side by side, with wide empty space around both. Both stand upright on an invisible floor and are seen from the front and very slightly from above, complete and uncut, like on a shop shelf; both are lit the same way by soft light from the upper left and have NO cast shadow on the background. They are:
1. (left) a small gift of ONE Korean rice cake: the same small, plain, square, white paper box without a lid and the same thin, plain, deep rose-plum ribbon as in the last attached image, but with exactly ONE large, plain, round, smooth, WHITE rice cake in it that fills the box almost completely and rises a little above its rim.
2. (right) the same gift once more, with exactly ONE large, plain, round, smooth, PALE PINK rice cake instead.
LAYOUT: each object fills about 36% of the image width, exactly centred in its own half of the image and at half of the image height. Nothing else is in the picture: no table, no shelf, no line between the two.

There is NO mascot, no person, no animal, no character and no face anywhere in this image.

Attached images in order: (1) and (2) two stills from our app: match ONLY their needle-felt miniature craft and wool textures; do not copy their places. (3) the box as it looked before, with four small rice cakes: keep the box and the ribbon, change only what lies in it.

""" + out["sheetS"][out["sheetS"].index("Everything is needle-felt"):]

if __name__ == "__main__":
    to = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    to.mkdir(parents=True, exist_ok=True)
    for k, v in out.items():
        (to / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
