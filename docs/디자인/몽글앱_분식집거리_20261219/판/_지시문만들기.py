# -*- coding: utf-8 -*-
"""SYNK HANGUL 365 다섯째 거리, 분식집 거리(Day 29~35)의 그림 지시문을 짓는다(2026-12-19).

    python -X utf8 docs/디자인/몽글앱_분식집거리_20261219/판/_지시문만들기.py <나갈 폴더>

머리말, 꼬리말, 가게 앞과 계산대와 물건 판의 틀은 앞 거리의 것을 그대로 쓴다.
그림에는 글자를 굽지 않는다. 간판, 판, 키오스크 화면은 모두 비우고, 음식은 따로 구워 오려서 앱이 식탁에 올린다.
친구들이 앉은 그림 둘(friends32, friends35)은 오리지널 5종의 정본 화보를 붙여 장면과 함께 굽는다.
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
out["street5"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a small food alley on a gentle hill in Seoul seen from slightly above, in the last light of the evening, like the first attached image (the map screen of our app): one pale stone path winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN small eating places along it, three on the left and four on the right. {W2.BOARDS}
1. bottom right: a small Korean snack bar with a plain cream front and one wide, open serving window, a wide steel pan with red rice cakes behind it, soft steam; deep tomato-red sign.
2. lower left: a narrow, bright gimbap shop with a plain white front and a small window with neat rolls; deep forest-green sign.
3. middle right: an old noodle house with a weathered wooden front, one big steaming steel pot beside the door and one long empty bench; deep navy sign.
4. middle left: a fried-chicken restaurant with slim black window frames, very warm light inside and two empty round tables outside; deep amber-brown sign.
5. upper right: a home-style restaurant in a low old Korean house with a grey tiled roof, paper-panelled sliding doors and four plain brown clay jars in front; dark cocoa-brown sign.
6. upper left: a small modern dessert café with a pale ice-blue front and one big clear window; deep blue sign.
7. top right, at the end of the path: a small street stall under a plain orange tent with one warm lamp and a long steel counter; matte charcoal sign above the open front.
Between the places: round felt shrubs, two maple trees in soft red, low stone walls, a few plain round paper lamps on one long string over the path. No people, no cars.
LIGHT: deep blue evening sky with a thin orange strip at the horizon, every window and lamp glows warm, thin white wool steam rises here and there.""",
    W2.STREET_LAYOUT, NO_MONGLE, W2.STREET_REF, TAIL])

# ── 가게 앞 일곱 ──
out["sign29"] = sign(
    "the front of a small Korean snack bar in a Seoul side street in the late afternoon, seen straight on. The front is plain, warm cream felt. Under the signboard: one wide, open serving window with a plain steel counter; on the counter one wide, flat steel pan full of thick, shiny red rice cakes, and one deep, square steel pot with clear broth and a few plain wooden skewers standing in it; soft curls of white wool steam rise from both.",
    "a thin plain white felt frame around a deep tomato-red felt board.",
    "golden late-afternoon sun from the left, warm light from inside.",
    "SCENE: nobody is there; two plain round wooden stools stand in front of the window.", REF_P)
out["sign30"] = sign(
    "the front of a small, narrow gimbap shop in Seoul early in the morning, seen straight on. The front is plain, clean white felt with slim white window frames. Under the signboard: one wide window; behind the glass a long, pale wooden board with a neat pyramid of dark-green gimbap rolls and two steel trays with orange carrot strips and yellow radish strips. On the right a plain glass door.",
    "a thin plain white felt frame around a deep forest-green felt board.",
    "fresh, clear early-morning light from the right, long soft shadows.",
    "SCENE: nobody is there; the shop has just opened.", REF_P)
out["sign31"] = sign(
    "the front of an old noodle house in Seoul at noon, seen straight on. The front is weathered, honey-brown wood with a narrow tiled roof edge. Under the signboard: a wide, low window with plain white paper panes glowing softly, and one very big, plain steel pot on a low brick stove beside the door with thick, soft white wool steam rising from it.",
    "a thin plain honey-coloured wooden frame around a deep navy felt board.",
    "clear midday light, short shadows, warm steam.",
    "SCENE: nobody is there; one long, plain, empty wooden bench for waiting guests stands in front of the window.", REF_P)
out["sign32"] = sign(
    "the front of a small fried-chicken restaurant in a Seoul side street in the evening, seen straight on. The front is plain, dark felt with slim black window frames. Under the signboard: one wide window full of warm light; behind the glass a plain counter with two big baskets of golden, crisp chicken pieces under a warm lamp. On the left a black door with a glass pane.",
    "a thin plain black felt frame around a deep amber-brown felt board.",
    "blue evening outside, very warm, inviting light from the window.",
    "SCENE: nobody is there; one small, plain round table with three plain stools stands outside.", REF_P)
out["sign33"] = sign(
    "the front of a small home-style restaurant in a low old Korean house in Seoul around midday, seen straight on. It has a grey tiled roof edge at the very top, plain white clay walls and dark wooden beams. Under the signboard: two wide wooden sliding doors with plain white paper panels, one of them half open; behind it the corner of a low wooden table with plain steel bowls in warm light.",
    "a thin plain honey-coloured wooden frame around a dark cocoa-brown felt board.",
    "soft, bright midday light, warm light from inside.",
    "SCENE: nobody is there; a row of four plain, round, brown clay jars stands beside the door.", REF_P)
out["sign34"] = sign(
    "the front of a small, modern dessert café in Seoul on a hot, bright summer afternoon, seen straight on. The front is plain, pale ice-blue felt with slim white window frames. Under the signboard: one big, clear window; behind the glass a white counter with one plain steel ice-shaving machine and two plain glass bowls with tall, snowy mountains of shaved ice. On the right a white door with a glass pane.",
    "a thin plain white felt frame around a deep blue felt board.",
    "strong, bright summer light, clear short shadows, a cool, fresh mood inside.",
    "SCENE: nobody is there; one plain white bench stands under the window.", REF_P)
out["sign35"] = sign(
    "a small street food stall under a plain orange tent in a quiet Seoul alley at night, seen straight on. Under the signboard the stall is open to the front: one long, plain steel counter with a wide, flat steel pan of shiny red rice cakes, one deep steel pot with clear broth and a few plain wooden skewers in it, and one tray of golden fried snacks; one warm lamp hangs above, soft white wool steam rises.",
    "a thin plain orange felt frame around a matte charcoal felt board.",
    "deep blue night outside, warm orange light under the tent.",
    "SCENE: nobody is there; three plain, low stools stand in front of the counter.", REF_P)

# ── 계산대와 식탁 ──
out["counter29"] = counter(
    "the inside of a small Korean snack bar in Seoul in the late afternoon.", "a plain, deep tomato-red felt board with a thin white frame.",
    "smooth, worn, pale wooden felt.", "golden late-afternoon light from the left; behind the counter a blurred wide steel pan with red rice cakes and a deep steel pot with soft white steam.")
out["menu29"] = close(
    "the plain cream wall of a small Korean snack bar in Seoul, seen perfectly straight on. On the wall hang exactly FIVE wide, identical, slim menu boards, one below the other, with small even gaps between them: plain, smooth white felt panels with thin tomato-red frames, each completely EMPTY. Below them runs a pale wooden counter with one plain white paper-napkin box at its far right edge.",
    "warm late-afternoon light from the left, calm around the edges.",
    "the five empty boards together fill from about 8% to 59% of the image height; each is about 86% of the image width and about 8.5% of the image height, all the same size and exactly centred; keep the bottom 34% calm (plain pale wooden counter).")
out["counter30"] = counter(
    "the pick-up counter of a small gimbap shop in Seoul early in the morning.", "a plain, deep forest-green felt board with a thin white frame.",
    "smooth, clean, white felt.", "fresh, clear morning light from the right; behind the counter blurred steel trays with orange, green and yellow vegetable strips.")
KIOSK = "ONE wide, modern self-order kiosk stands so close to the camera that its body fills almost the whole width of the picture, from about 4% to 96% of the image width; it stands exactly in the middle and faces the camera perfectly straight on: {body} Its screen is ONE very large, very wide, almost square, plain, pale cream panel, completely EMPTY, with no buttons, no icons and no marks. Directly below the screen, on the body of the kiosk, one thin, straight, dark horizontal slot for a bank card and one plain, small, empty tray for the paper slip."
KIOSK_L = "the empty cream screen fills from about 6% to 60% of the image height and from about 10% to 90% of the image width, exactly centred (it is a little taller than it is wide, never a narrow, tall strip); the card slot lies at about 66% of the image height; keep the bottom 28% calm (the plain lower body of the kiosk). The app will lay its own menu on the empty screen, so keep it perfectly plain."
out["kiosk30"] = close(
    "the inside of a small, bright gimbap shop in Seoul early in the morning. " + KIOSK.format(body="a body of smooth, plain, white felt with a thin forest-green edge.") + " At the narrow left and right edges of the picture, softly out of focus, the bright shop.",
    "fresh, clear morning light from the right.", KIOSK_L)
out["kiosk34"] = close(
    "the inside of a small, modern dessert café in Seoul on a hot summer afternoon. " + KIOSK.format(body="a body of smooth, plain, pale ice-blue felt with a thin white edge.") + " At the narrow left and right edges of the picture, softly out of focus, the bright café.",
    "strong, bright summer light from the left, a cool, fresh mood.", KIOSK_L)
out["counter31"] = counter(
    "the inside of an old noodle house in Seoul at noon. We sit at a table.", "a plain, deep navy felt board with a thin honey-coloured wooden frame.",
    "a plain table top of smooth, dark, worn wooden felt.", "clear midday light through plain white paper panes on the left; behind the table a blurred, very big steel pot with soft white steam.")
out["self31"] = close(
    "the self-service corner in an old noodle house in Seoul. We stand in front of it and look at it perfectly straight on. On the wall hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep navy felt board with a thin honey-coloured wooden frame. Below it runs one long, plain wooden shelf across the whole width of the picture; on it stand exactly FOUR things side by side at even distances, from left to right: (1) one big, plain steel water jug with two plain steel cups, (2) one plain steel tray full of red kimchi with small tongs, (3) one plain white box with white paper napkins, (4) one small, plain, dark coffee machine with two small paper cups. On the front edge of the shelf, exactly below each of them, sits one small, upright, completely EMPTY cream-coloured name card: exactly FOUR identical cards in one straight row. Below the shelf a plain honey-brown wooden wall.",
    "clear midday light from the left, soft shadows.",
    "the empty board fills from about 7% to 21% of the image height and from about 8% to 92% of the image width, exactly centred; the four things stand on the shelf at about 46% of the image height, centred at about 14%, 38%, 62% and 86% of the image width, each about 19% of the image width; the four empty cards fill from about 49% to 57% of the image height, each about 20% of the image width; below 60% of the image height everything is calm and empty.")
out["counter33"] = counter(
    "the inside of a small home-style restaurant in an old Korean house in Seoul around midday. We sit at a table.", "a plain, dark cocoa-brown felt board with a thin honey-coloured wooden frame.",
    "a plain table top of smooth, warm, reddish-brown wooden felt.", "soft, bright light through plain white paper panels; behind the table a blurred kitchen hatch with plain steel bowls in warm light.")
out["menu33"] = close(
    "the plain white clay wall of a small home-style restaurant in Seoul, seen perfectly straight on. On the wall hangs ONE large, tall notice sheet of smooth, plain, cream-coloured paper felt in a thin, dark wooden frame, parallel to the picture's edges, completely EMPTY. Below it a dark wooden beam and the plain rim of one brown clay jar at the lower left.",
    "soft, bright midday light from the right.",
    "the empty sheet fills from about 6% to 62% of the image height and from about 10% to 90% of the image width, exactly centred; keep the bottom 32% calm (plain white wall).")
out["counter34"] = counter(
    "the inside of a small, modern dessert café in Seoul on a hot summer afternoon. We sit at a table.", "a plain, deep blue felt board with a thin white frame.",
    "a plain table top of smooth, clean, white marble-like felt.", "strong, bright summer light from the big window on the left; behind the table a blurred white counter with a steel ice-shaving machine.")

# ── 친구들이 앉은 식탁: 위에는 말이 서는 빈 판, 가운데에 친구 넷, 앞에는 빈 식탁 ──
FRIENDS = "Behind the table, side by side at even distances, exactly FOUR friends face the camera, from left to right: SOLIO, NOYA, YUZU, BITO. SOLIO floats just above the back edge of the table; NOYA, YUZU and BITO sit behind the table and are visible from the chest up. They wait for their food, calm and looking forward to it."
FRIENDS_L = "the empty board fills from about 8% to 26% of the image height and from about 8% to 92% of the image width, exactly centred; the four friends are centred at about 14%, 38%, 62% and 86% of the image width, each about 20% of the image width, all between about 35% and 62% of the image height, not overlapping each other or the board; the back edge of the table lies at about 61% of the image height, and from there the empty table top runs down to the bottom edge of the picture, clean and calm. The app will place plates on the table, so leave it completely free."
FRIENDS_REF = "Attached images in order: (1) the four characters, left to right SOLIO, NOYA, YUZU, BITO: copy their shape, material, colours and eyes exactly, never the plain white background, (2) and (3) two stills from our app — match ONLY their needle-felt miniature craft for the place around the characters and the way one big blank board hangs at the top."


def friends(place, board, surface, light):
    """친구 넷이 식탁 건너편에 앉은 장면. 판과 식탁의 자리는 계산대 그림과 같다."""
    return "\n\n".join([
        HEAD.format(shape=P23),
        f"PLACE: {place} We sit at the table and look straight across it. On the wall behind it hangs ONE wide, completely EMPTY board that faces the camera straight on: {board} In front, across the whole width of the picture, runs the table top: {surface} The table top is completely EMPTY: there is nothing on it at all.\nSCENE: {FRIENDS}\nLIGHT: {light}\nLAYOUT: {FRIENDS_L}",
        "\n".join([W1.SOLIO, W1.NOYA, W1.YUZU, W1.BITO, NO_FACE]), "There is NO other character, no person and no animal anywhere in this image.", FRIENDS_REF, TAIL_F])


out["friends32"] = friends(
    "the inside of a small fried-chicken restaurant in Seoul in the evening.", "a plain, deep amber-brown felt board with a thin black frame.",
    "smooth, dark walnut-brown felt.", "very warm lamp light from above on the table and the friends, the background is dim; a thin warm line of light along the outlines of NOYA and SOLIO separates them clearly from the background.")
out["friends35"] = friends(
    "the inside of a small street food stall under a plain orange tent in Seoul at night.", "a plain, matte charcoal felt board with a thin orange frame, hanging on two plain cords.",
    "smooth, plain, brushed, pale-grey felt like a steel counter.", "one warm lamp above the table, warm orange light through the tent, deep blue night at the edges; a thin warm line of light along the outlines of NOYA and SOLIO separates them clearly from the background.")

# ── 오려 쓰는 음식 ──
out["sheetM"] = sheet("""1. (top left) a portion of tteokbokki: one plain, oval, white dish full of thick, shiny, cylinder-shaped rice cakes in bright-red sauce with two flat, folded triangles of brown fish cake on top, one short curl of white wool steam.
2. (top right) fish cake on skewers: one plain, white paper cup with clear, light-brown broth and two plain wooden skewers with folded, flat, light-brown fish cake standing in it, one short curl of white wool steam.
3. (middle left) Korean fried snacks: one plain, oval, white plate with one big golden fried prawn, two golden fried slices of sweet potato and one golden fried green pepper.
4. (middle right) dumplings: one plain, round, white plate with five plump, white, half-moon-shaped steamed dumplings in one neat row.
5. (bottom left) a bowl of instant noodles: one plain, round, yellow pot with two small handles, full of curly yellow noodles in red broth, half a boiled egg on top.
6. (bottom right) tuna gimbap: one plain, long, white plate with six round, thick slices of rice rolled in dark-green seaweed, leaning against each other, pale-pink tuna and one green leaf visible in the middle of each slice.""")
out["sheetN"] = sheet("""1. (top left) a bowl of Korean noodle soup: one large, plain, steel-grey bowl with thin, white noodles in clear broth, thin strips of yellow egg, green onion and dark seaweed on top, one short curl of white wool steam.
2. (top right) the same large, plain, steel-grey bowl almost finished: only a little clear broth and a few white noodles left on the bottom.
3. (middle left) one small, plain, white dish with a small heap of red cabbage kimchi.
4. (middle right) one small, plain, white dish with five half-moon slices of bright-yellow pickled radish.
5. (bottom left) one plain steel water jug with a lid and one plain steel cup beside it.
6. (bottom right) one plain, empty, round, white plate with a few small crumbs.""")
out["sheetO"] = sheet("""1. (top left) sweet-spicy Korean fried chicken: one plain, round, white plate full of fried chicken pieces in shiny, dark-red sauce.
2. (top right) plain Korean fried chicken: one plain, round, white plate full of golden, crisp, dry fried chicken pieces, no sauce.
3. (middle left) half and half: one long, plain, white, oval plate with one thin, upright, white divider exactly in the middle; LEFT of it golden, crisp, dry fried chicken pieces, RIGHT of it fried chicken pieces in shiny, dark-red sauce.
4. (middle right) one small, plain, white bowl with small, white, pickled radish cubes.
5. (bottom left) one plain, steel-grey bowl half full of white rice.
6. (bottom right) one tall, plain, clear glass full of big, clear ice cubes, nothing else in it.""")
out["sheetP"] = sheet("""1. (top left) bibimbap: one big, plain, dark-grey stone bowl of white rice, topped with neat wedges of green spinach, orange carrot strips, white bean sprouts and brown mushrooms, one fried egg with a yellow yolk in the middle.
2. (top right) one small, plain, round steel bowl heaped with white rice, one short curl of white wool steam.
3. (middle left) one small, plain, round steel bowl of clear, light-brown soup with three white tofu cubes and green onion, one short curl of white wool steam.
4. (middle right) side dishes: three small, plain, white, round dishes side by side: green spinach, yellow slices of rolled omelette, brown braised potatoes.
5. (bottom left) one plain, long-handled steel Korean spoon with a round, flat bowl, standing upright.
6. (bottom right) one pair of plain, slim, flat steel chopsticks, standing upright side by side.""")
out["sheetQ"] = sheet("""1. (top left) a giant Korean shaved-ice dessert: one very wide, plain, clear glass bowl with a tall, snowy-white mountain of fine shaved ice, one smooth scoop of dark-red sweet bean paste and two small, white, square rice cakes on top, one green leaf.
2. (top right) the same very wide glass bowl with the same tall mountain of shaved ice, but with six red strawberry halves and a little red syrup on top.
3. (middle left) the same very wide glass bowl almost finished: only a little melted, milky ice and one red strawberry half left on the bottom.
4. (middle right) the same tteokbokki dish as in the third attached image (top left object there): the plain, oval, white dish, but almost finished: only two red rice cakes and a little red sauce left.
5. (bottom left) the same bibimbap bowl as in the fourth attached image (top left object there): the plain, dark-grey stone bowl, but almost finished: only a little mixed red-brown rice with a few green and orange strips left on the bottom.
6. (bottom right) one plain, small, white paper cup of steaming, clear, light-brown broth, one short curl of white wool steam.""").replace(
    "do not copy their places.", "do not copy their places, (3) and (4) two product sheets of our app: make the two almost finished dishes from them as described above.")
# 다 먹은 그릇 셋과 빈 우유갑. 가득한 그릇과 같은 그릇이어야 먹는 동안 그릇이 바뀌어 보이지 않는다(12-19: 나무 판의 김밥이 흰 접시로, 반찬 셋이 접시 하나로, 팥빙수가 딸기로 바뀌던 것을 고친 판)
out["sheetR"] = sheet("""1. (top left) the same small, plain, light-brown wooden board as the one under the three gimbap slices in the third attached image: the board exactly alone and empty, only a few sesame seeds and two single grains of white rice left on it.
2. (top right) the same three small, plain, white, round dishes side by side as in the fourth attached image (middle right object there): the same three dishes in the same row, touching each other, but EMPTY, only one small green leaf left in the left dish and a small smear of brown sauce in the right dish.
3. (bottom left) the same very wide, plain, clear glass bowl as in the fifth attached image (top left object there), almost finished: only a little melted, milky-white ice, a few dark-red sweet beans and one green leaf left on the bottom. No strawberry.
4. (bottom right) one plain, white paper milk carton with a folded top, completely blank, empty, lying on its side, with one small white drop of milk at its open corner.""").replace(
    "exactly SIX separate felt objects in a regular grid: THREE rows with TWO objects in each row", "exactly FOUR separate felt objects in a regular grid: TWO rows with TWO objects in each row").replace(
    "all six are lit", "all four are lit").replace("about 36% of the image width or about 24% of the image height", "about 40% of the image width or about 30% of the image height").replace(
    "do not copy their places.", "do not copy their places, (3), (4) and (5) three pictures of food from our app: take the board, the dishes and the bowl from them exactly as described above.")

if __name__ == "__main__":
    to = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    to.mkdir(parents=True, exist_ok=True)
    for k, v in out.items():
        (to / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
