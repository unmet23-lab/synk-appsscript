# -*- coding: utf-8 -*-
"""미리 서울 1급 첫 두 거리(Day 8~21)의 그림 지시문을 짓는다(2026-12-15).

    python -X utf8 docs/디자인/몽글앱_1급두거리_20261215/판/_지시문만들기.py

머리말과 꼬리말은 한글 한 주의 것(docs/디자인/몽글앱_한글한주_20261215/판/_지시문만들기.py)을 그대로 쓴다.
그림에는 글자를 굽지 않는다. 판은 모두 비우고, 계산대에 놓일 물건(잔, 빵, 케이크)은 따로 구워 오려서 앱이 주문한 만큼 올린다.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("week1", HERE.parents[1] / "몽글앱_한글한주_20261215" / "판" / "_지시문만들기.py")
W1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W1)
HEAD, TAIL, NO_MONGLE, REF_P, P23, sign, close = W1.HEAD, W1.TAIL, W1.NO_MONGLE, W1.REF_P, W1.P23, W1.sign, W1.close

out = {}

# ── 거리 두 장: 집 화면의 길 ──
STREET_LAYOUT = "LAYOUT: the buildings do not overlap each other's signs; every one of the seven boards is completely visible; leave the path open and calm in the middle; keep the sky at the top to a thin strip."
STREET_REF = "Attached images in order: (1) the map screen of our app — keep its camera height, the winding path, the size and the positions of the seven buildings and boards and its craft, but replace all seven buildings with the seven listed above and leave every sign empty, (2) another still from our app — match ONLY its craft."
BOARDS = "Every building has ONE wide, completely EMPTY signboard that faces the camera straight on, big enough to carry a short word: each board is at least 22% of the image width and about 6% of the image height, flat and perfectly plain, with nothing written on it. From the bottom to the top:"
out["street2"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a lively café quarter on a gentle hill in Seoul seen from slightly above, in late golden afternoon light, like the first attached image (the map screen of our app): one pale stone path winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN small shops along it, three on the left and four on the right. {BOARDS}
1. bottom right: a small corner café with a cream front, wooden window frames and two little outdoor tables; deep olive-green sign.
2. lower left: a brick coffee roastery with a big dark window; oxblood-red sign.
3. middle right: a tiny juice bar with crates of oranges and strawberries in front of it; deep leaf-green sign.
4. middle left: a warm bakery with a caramel-coloured front and loaves in the window; dark cocoa sign.
5. upper right: a burger shop with a mustard-yellow front; black sign.
6. upper left: a cake shop with a dusty-rose front and a small white awning; deep plum sign.
7. top right, at the end of the path: a small glass café on the bank of the wide Han River, with the river and one low bridge behind it; midnight-blue sign.
Between the shops: round felt shrubs, ginkgo trees in soft autumn yellow, low stone walls, warm lit windows. No people, no cars.
LIGHT: golden late-afternoon light from the left, warm windows, quiet long shadows.""",
    STREET_LAYOUT, NO_MONGLE, STREET_REF, TAIL])
out["street3"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a quiet residential neighbourhood on a gentle hill in Seoul seen from slightly above, in the blue hour of an early evening, like the first attached image (the map screen of our app): one pale stone path winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN buildings along it, three on the left and four on the right. {BOARDS}
1. bottom right: a two-storey brick building with a wooden staircase that leads to a bright upstairs meeting room; deep teal sign above the ground-floor door.
2. lower left: a small guesthouse with a blue-grey front, white window frames and one bicycle outside; deep indigo sign.
3. middle right: a small public library with tall windows full of warm light; dark green sign.
4. middle left: a narrow karaoke building with a violet front; deep purple sign.
5. upper right: a small neighbourhood gym with wide windows; charcoal sign.
6. upper left: a low old Korean house with a grey tiled roof and a wooden gate; dark brown sign.
7. top right, at the end of the path: a small new two-storey house with a lit doorway and one young persimmon tree; midnight-navy sign.
Between the buildings: round felt shrubs, two persimmon trees with orange fruit, low stone walls, warm lit windows. No people, no cars.
LIGHT: soft blue evening light, every window glows warm amber, quiet mood.""",
    STREET_LAYOUT, NO_MONGLE, STREET_REF, TAIL])

# ── Day 8~14의 가게 앞 ──
out["sign8"] = sign(
    "the front of a small corner café in a Seoul side street at nine in the morning, seen straight on. The front is plain cream felt with slim honey-coloured wooden window frames. Under the signboard: a wide window; behind the glass a long counter, a row of plain white cups and one brass lamp, softly lit; on the left a glass door with a plain wooden handle.",
    "a thin plain honey-coloured wooden frame around a deep olive-green felt board.",
    "clear, gentle morning sun from the upper left, soft shadows of leaves on the wall.",
    "SCENE: nobody is there; one small round table with two plain wooden chairs stands in front of the window.", REF_P)
out["sign9"] = sign(
    "the front of a small coffee roastery in an old brick building in Seoul late in the morning, seen straight on. The walls are plain, dark red-brown brick-coloured felt. Under the signboard: one big window with slim black frames; behind the glass a large, round, matte-black coffee roaster with a brass funnel stands in warm light; three plain jute sacks lean beside it.",
    "a thin plain black felt frame around a deep oxblood-red felt board.",
    "soft late-morning light, the inside of the roastery glows warm.",
    "SCENE: nobody is there; a soft curl of white wool steam rises behind the window.", REF_P)
out["sign10"] = sign(
    "the front of a tiny juice bar in Seoul on a warm, bright day, seen straight on. The front is plain white felt. Under the signboard: one wide open serving window with a pale wooden counter; on the counter three tall glass jugs with red, orange and yellow juice. In front of it on the ground three plain wooden crates: one full of strawberries, one full of mangoes, one full of green kiwis.",
    "a thin plain white felt frame around a deep leaf-green felt board.",
    "bright, cheerful daylight with clear, short shadows.",
    "SCENE: nobody is there; the bar has just opened.", REF_P)
out["sign11"] = sign(
    "the front of a small bakery in Seoul early in the morning, seen straight on. The front is plain caramel-coloured felt. Under the signboard: a wide window; behind the glass two plain wooden shelves with golden felt rolls, round loaves and long baguettes; on the right a wooden door with a glass pane.",
    "a thin plain golden-yellow felt frame around a dark cocoa-brown felt board.",
    "low golden morning sun from the left, warm light from inside.",
    "SCENE: nobody is there; a soft curl of white wool steam rises from a fresh tray in the window.", REF_P)
out["sign12"] = sign(
    "the front of a small burger shop in Seoul at lunchtime, seen straight on. The front is plain mustard-yellow felt with slim black window frames. Under the signboard: a wide window; behind the glass a plain black counter with one big, neat felt burger on a wooden board; on the left a plain glass door.",
    "a thin plain mustard-yellow felt frame around a matte black felt board.",
    "strong, friendly midday light, clear shadows.",
    "SCENE: nobody is there; two plain black stools stand in front of the window.", REF_P)
out["sign13"] = sign(
    "the front of a small, elegant cake shop in Seoul in the afternoon, seen straight on. The front is plain dusty-rose felt with white window frames and a short, plain white awning. Under the signboard: a wide window; behind the glass three plain white cake stands of different heights: one white cake with strawberries, one dark chocolate cake, one pale yellow cheesecake.",
    "a thin plain brass-coloured felt frame around a deep plum felt board.",
    "soft, warm afternoon light from the right.",
    "SCENE: nobody is there; one plain flower pot with white flowers stands beside the door.", REF_P)
out["sign14"] = sign(
    "a small glass café on the bank of the Han River in Seoul at sunset, seen straight on. It is a low, simple building with a flat roof; under the signboard its whole front is glass, and inside are four empty tables with small, warm lamps. Behind it and beside it the wide, calm river, one low bridge and the far side of the city in pink and orange haze.",
    "a thin plain white felt frame around a deep midnight-blue felt board.",
    "sunset: a soft orange, pink and violet sky, warm lamps inside the café.",
    "SCENE: nobody is there; the terrace in front is calm and empty.", REF_P)


# ── 계산대: 위에는 점원의 말이 서는 빈 판, 아래에는 주문한 것이 놓일 빈 자리 ──
# empty: 카운터 위를 비우라는 끝 문장. 쟁반처럼 처음부터 놓인 것이 있으면 그것만 두라고 바꿔 적는다(앞 문장과 부딪치지 않게)
def counter(place, board, surface, light, empty="The counter top is completely EMPTY: there is nothing on it at all."):
    return close(
        f"{place} We stand at the counter as the customer and look at it perfectly straight on, at the height of the counter. On the wall behind the counter hangs ONE wide, completely EMPTY board that faces the camera straight on: {board} Between the board and the counter the working area behind the counter is softly out of focus and calm. In front, across the whole width of the picture, runs the counter top: {surface} {empty}",
        light,
        "the empty board fills from about 11% to 31% of the image height and from about 8% to 92% of the image width, exactly centred; the back edge of the counter top lies at about 66% of the image height, and from there the empty counter top runs down to the bottom edge of the picture, clean and calm. The app will place small cups and plates on the counter top, so leave it and the space right above it free.")


out["counter8"] = counter(
    "the inside of a small, friendly café in Seoul in the morning.", "a plain, deep olive-green felt board with a thin honey-coloured wooden frame.",
    "smooth, pale oak-coloured felt.", "clear, soft morning light from the left; a brass coffee machine and a few plain white cups behind the counter, blurred.")
out["counter9"] = counter(
    "the inside of a dark, quiet coffee roastery in Seoul.", "a plain, matte charcoal-black felt board with a thin brass frame.",
    "smooth, dark walnut-brown felt.", "warm lamp light from above on the counter top, the background is dim; a large brass coffee machine behind the counter, blurred.")
out["counter10"] = counter(
    "a tiny, bright juice bar in Seoul.", "a plain, deep leaf-green felt board with a thin white frame.",
    "smooth, clean white felt.", "bright daylight; behind the counter blurred wooden bowls with oranges, strawberries and kiwis.")
out["counter12"] = counter(
    "the inside of a small burger shop in Seoul at noon.", "a plain, matte black felt board with a thin mustard-yellow frame.",
    "smooth, warm mustard-yellow felt; in the middle of it lies one wide, flat, plain, dark-red serving tray, completely empty.", "clear midday light; behind the counter a blurred black grill and a plain steel shelf.",
    empty="Apart from that one empty tray, the counter top is completely EMPTY: there is nothing else on it.")
out["counter13"] = counter(
    "the inside of a small, elegant cake shop in Seoul in the afternoon.", "a plain, deep plum-coloured felt board with a thin brass frame.",
    "smooth, pale cream-coloured marble-like felt.", "soft afternoon light from the right; behind the counter a blurred dusty-rose wall and three plain white cake stands.")
out["counter14"] = counter(
    "the inside of a small glass café on the bank of the Han River in Seoul at sunset.", "a plain, deep midnight-blue felt board with a thin white frame.",
    "smooth, honey-coloured wooden felt.", "warm orange sunset light from the big window on the right, the river and one low bridge blurred behind the glass.")
# 진열장: 이름을 모르는 것을 손으로 가리킨다
out["case8"] = close(
    "the inside of a small, friendly café in Seoul in the morning. We stand at the counter as the customer and look at it perfectly straight on. On the wall behind the counter hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep olive-green felt board with a thin honey-coloured wooden frame. Below it stands one long, low glass display case with slim, pale wooden edges and exactly ONE plain white shelf inside, as wide as the whole case; the shelf is completely EMPTY, softly and evenly lit from inside. In front of the case runs the counter top of smooth, pale oak-coloured felt, completely EMPTY.",
    "clear, soft morning light from the left, warm light inside the display case.",
    "the empty board fills from about 8% to 25% of the image height and from about 8% to 92% of the image width, exactly centred; the inside of the display case fills from about 35% to 57% of the image height and from about 5% to 95% of the image width; the empty shelf lies at about 55% of the image height; the counter top begins at about 66% of the image height and runs down to the bottom edge, clean and empty. The app will place cakes on the shelf and cups on the counter.")
# 빵집: 값표 넷이 빈 진열대
out["counter11"] = close(
    "the inside of a small bakery in Seoul early in the morning. We stand in front of the bread shelf as the customer and look at it perfectly straight on. On the wall hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, dark cocoa-brown felt board with a thin golden-yellow frame. Below it runs one long, plain wooden shelf across the whole width of the picture; on the shelf stand exactly FOUR identical, flat, empty wooden trays side by side at even distances. On the front edge of the shelf, exactly below each tray, sits one small, upright, completely EMPTY cream-coloured price card: exactly FOUR identical price cards in one straight row. Below the shelf runs the counter top of smooth, caramel-coloured felt, completely EMPTY.",
    "low golden morning sun from the left, soft shadows.",
    "the empty board fills from about 8% to 25% of the image height and from about 8% to 92% of the image width, exactly centred; the four empty trays stand at about 46% of the image height; the four empty price cards fill from about 49% to 57% of the image height, each about 20% of the image width; the counter top begins at about 68% of the image height and runs down to the bottom edge, clean and empty. The app will place bread on the trays.")

# ── 둘째 주의 읽을거리와 물건 ──
out["menu9"] = close(
    "the brick wall of a coffee roastery in Seoul, seen perfectly straight on. On the plain, dark red-brown wall hang exactly FIVE wide, identical, slim menu boards, one below the other, with small even gaps between them: plain, matte charcoal-black felt panels with thin brass frames, each completely EMPTY. Below them a dark walnut-brown counter with one plain white cup at its far left edge.",
    "warm lamp light from above, calm and dim around the edges.",
    "the five empty boards together fill from about 8% to 59% of the image height; each is about 86% of the image width and about 8.5% of the image height, all the same size and exactly centred; keep the bottom 34% calm (plain dark counter).")
out["receipt"] = close(
    "a pale oak-coloured café table in Seoul, seen from straight above. In the middle lies ONE long paper till receipt made of smooth, plain, white felt: a tall, narrow rectangle, parallel to the picture's edges, with a slightly wavy torn lower edge, completely EMPTY. Beside it, only at the edges of the picture: the rim of one plain white cup on the upper right, and the corner of a dark-blue wallet on the lower left.",
    "soft daylight from the upper left, gentle shadows.",
    "the empty white receipt fills from about 5% to 66% of the image height and from about 13% to 87% of the image width, exactly centred; keep the bottom 30% calm (plain table top).")
out["terminal"] = close(
    "the counter of a small shop in Seoul, seen straight on from the customer's side. In the middle stands ONE large, plain, modern card payment terminal of matte charcoal felt, tilted back very slightly; its wide screen is ONE plain, pale cream rectangle that faces the camera straight on, completely EMPTY, with no buttons and no symbols. Under the screen one thin, straight, dark horizontal slot for a bank card. Behind it, softly out of focus, the warm inside of the shop.",
    "soft, warm light from the left.",
    "the empty cream screen fills from about 18% to 40% of the image height and from about 14% to 86% of the image width, exactly centred; the card slot lies at about 48% of the image height; keep the bottom 36% calm (plain pale counter).")
out["pickup"] = close(
    "the pick-up counter of a small burger shop in Seoul at noon, seen straight on. High above it hangs ONE wide call display on two thin black rods, facing the camera perfectly straight on: a plain, matte black felt panel with a thin dark-grey edge, completely EMPTY. Below it the pick-up window with warm light behind it, softly out of focus. In front of us lies the counter top of mustard-yellow felt, and on it stands ONE small, plain, upright white order slip in a low black holder, facing the camera straight on, completely EMPTY.",
    "clear midday light, warm light from the kitchen.",
    "the empty black display fills from about 11% to 31% of the image height and from about 12% to 88% of the image width, exactly centred; the small empty white slip fills from about 50% to 66% of the image height and from about 34% to 66% of the image width, exactly centred; keep the bottom 26% calm (plain counter top).")
out["aboard"] = close(
    "the pavement in front of a coffee roastery in Seoul on a clear, cold winter morning, seen straight on. In the middle stands ONE large, upright pavement sign: a plain, pale oak frame with two short legs around one tall, matte charcoal-black felt board, completely EMPTY, facing the camera perfectly straight on. Behind it, softly out of focus, the dark red-brown brick front and the warm window of the roastery; a little white felt snow lies on the pavement.",
    "pale winter sun from the right, warm light from the window.",
    "the empty black board fills from about 12% to 60% of the image height and from about 17% to 83% of the image width, exactly centred; keep the bottom 28% calm (pavement with a little snow).")
out["chat"] = close(
    "a café table in Seoul, seen from straight above. In the middle lies ONE large, plain smartphone of dark-grey felt, parallel to the picture's edges; its whole front is one smooth, plain, pale cream screen, completely EMPTY, with no buttons, no icons and no camera hole. At the upper left edge, half out of the picture, one plain white cup of coffee; at the right edge the sleeve of a navy-blue wool coat lies on the table.",
    "soft daylight from the upper left, gentle shadows.",
    "the empty cream screen fills from about 5% to 66% of the image height and from about 9% to 91% of the image width, exactly centred; the phone is cut off by nothing; keep the bottom 28% calm (plain, warm wooden table).")
out["table14"] = close(
    "the bank of the Han River in Seoul just after sunset. We sit at a small, plain wooden table right at the water and look over it at the river, perfectly straight on. On the table stands nothing at all: its whole top of smooth, honey-coloured felt is completely EMPTY. Behind it the wide, calm, dark-blue river, one long, low bridge with a row of small, warm lights, and the far side of the city with soft, warm windows under a violet and orange sky.",
    "the last orange light on the horizon, a warm lamp from the upper left falls on the empty table top.",
    "the horizon lies at about 36% of the image height; the back edge of the table top lies at about 60% of the image height, and the empty table top runs from there down to the bottom edge of the picture; the sky in the upper 25% is calm and plain. The app will place cups and cakes on the table.")
out["windows"] = close(
    "the plain, dark brick wall of an old four-storey apartment building in Seoul late at night, seen perfectly straight on. In the wall are exactly EIGHT identical, large, rectangular windows with slim, plain white frames, in a regular grid: FOUR rows with TWO windows in each row. Every window is lit warm amber from inside and shows one quiet, simple thing, softly blurred: (top left) a floor lamp, (top right) a tall green plant, (second row left) a shelf with books, (second row right) a hanging coat, (third row left) a guitar on the wall, (third row right) a table with two cups, (bottom left) a desk lamp, (bottom right) a pot on a stove.",
    "deep blue night outside; only the eight windows are bright.",
    "the eight windows together fill from about 6% to 64% of the image height; each window is about 36% of the image width and about 12% of the image height; the left column is centred at about 27% and the right column at about 73% of the image width; keep the bottom 30% dark and calm (plain dark wall and pavement).")


# ── 오려 쓰는 물건: 한 장에 여섯, 앱이 계산대에 올린다 ──
def sheet(what):
    return "\n\n".join([
        HEAD.format(shape=P23),
        f"""SCENE: a product sheet for our app. On a perfectly plain, flat, even, light-grey background stand exactly SIX separate felt objects in a regular grid: THREE rows with TWO objects in each row, with wide empty space between all of them. Every object stands upright on an invisible floor and is seen from the front and very slightly from above, complete and uncut, like on a shop shelf; all six are lit the same way by soft light from the upper left and have NO cast shadow on the background. They are:
{what}
LAYOUT: each object fills about 36% of the image width or about 24% of the image height, whichever it reaches first, exactly centred in its own cell. Nothing else is in the picture: no table, no shelf, no lines between the cells.""",
        NO_MONGLE, "Attached images in order: (1) and (2) two stills from our app — match ONLY their needle-felt miniature craft and wool textures; do not copy their places.", TAIL])


out["sheetA"] = sheet("""1. (top left) a hot black coffee: a wide, low, plain white cup on a plain white saucer, filled to the brim with almost black coffee, the dark surface clearly visible; one short curl of white wool steam above it.
2. (top right) a hot latte: the same plain white cup and saucer, filled with light caramel-brown milk coffee, with one simple white leaf drawn in the milk foam; one short curl of white wool steam above it.
3. (middle left) an iced black coffee: a tall, straight, clear glass filled with very dark brown coffee and three big, pale ice cubes at the top.
4. (middle right) an iced latte: the same tall glass with two soft layers, creamy white milk below and light brown coffee above, and three big, pale ice cubes at the top.
5. (bottom left) a strawberry juice: the same tall glass filled with bright strawberry-red juice, one whole red strawberry sitting on its rim.
6. (bottom right) a mango juice: the same tall glass filled with golden-orange juice, one slice of ripe mango sitting on its rim.""")
out["sheetB"] = sheet("""1. (top left) a plain bottle of water: clear, pale-blue, with a plain white cap and no label.
2. (top right) a glass of cola: a tall, straight, clear glass filled with dark brown-red cola, two big, pale ice cubes and one slice of lemon on its rim.
3. (middle left) a Korean salt bread: one golden-brown, shiny-baked crescent-shaped butter roll with three tiny white salt flakes on top.
4. (middle right) a cream bun: one round, golden-brown bun, cut open across the top and filled with a thick line of white whipped cream.
5. (bottom left) a burger: one neat burger with a round golden bun, green lettuce, one slice of yellow cheese, one brown patty and one slice of tomato.
6. (bottom right) a sandwich: one neat triangular white-bread sandwich standing on its long side, with green lettuce, pink ham and yellow cheese between the slices.""")
out["sheetC"] = sheet("""1. (top left) a slice of strawberry cake: a tall triangular slice of white sponge cake with two layers of white cream and red strawberries, one whole strawberry on top, on a small plain white plate.
2. (top right) a slice of chocolate cake: a tall triangular slice of dark chocolate cake with two layers of chocolate cream, on a small plain white plate.
3. (middle left) a slice of cheesecake: a plain, pale-yellow triangular slice with a thin brown biscuit base, on a small plain white plate.
4. (middle right) one drinking straw: a single long, plain, coral-red straw standing upright and leaning a little to the right, with its upper end bent.
5. (bottom left) a small stack of plain white paper napkins, neatly folded, seen from the front and slightly from above.
6. (bottom right) one bank card: a plain, deep navy-blue card lying almost upright, facing the camera, with one small plain golden chip and nothing else.""")
out["sheetD"] = sheet("""1. (top left) a takeaway bag: one plain, light-brown paper carrier bag with two short paper handles, standing upright, completely blank.
2. (top right) a joke: a tall, straight, clear drinking glass with a whole golden-brown crescent-shaped bread roll stuffed into it; the upper half of the bread sticks out of the glass.
3. (middle left) a joke: a tall, straight, clear drinking glass with a whole slice of strawberry cake stuffed into it; the top of the cake with its strawberry sticks out of the glass.
4. (middle right) one plain wooden tray, empty, wide and low, seen from the front and slightly from above.
5. (bottom left) one small, plain till receipt: a short strip of white paper, standing upright and curling a little at the top, completely blank.
6. (bottom right) a kiwi juice: a tall, straight, clear glass filled with fresh green juice, one round slice of plain green kiwi sitting on its rim.""")

# ── Day 15~21의 앞 ──
out["sign15"] = sign(
    "the entrance of an old two-storey brick building in a quiet Seoul neighbourhood early in the evening, seen straight on. Under the signboard: a wide open wooden double door; behind it a few plain wooden steps lead up into a bright, warm room. On the left beside the door a plain wooden coat stand with three coats of different colours, on the right one umbrella stand with two plain umbrellas.",
    "a thin plain brass-coloured felt frame around a deep teal felt board.",
    "blue evening light outside, warm yellow light from the stairs.",
    "SCENE: nobody is in the picture; from the coats we can tell that people have already arrived.", REF_P)
out["sign16"] = sign(
    "the front of a small guesthouse in a Seoul side street late in the afternoon, seen straight on. The front is plain blue-grey felt with white window frames. Under the signboard: a wide window with a plain white curtain and a warm lamp behind it; on the right a white wooden door. In front of the house stand three plain suitcases in mustard yellow, dark red and dark green, and one simple bicycle leans against the wall.",
    "a thin plain white felt frame around a deep indigo felt board.",
    "low, warm afternoon light from the left.",
    "SCENE: nobody is in the picture; new guests have just arrived.", REF_P)
out["sign17"] = sign(
    "the entrance of a small public library in Seoul on a rainy afternoon, seen straight on. Under the signboard: tall windows with slim dark frames, full of warm light; behind the glass long shelves with plain books in calm colours and one long reading table with two green lamps. In the middle a plain glass door.",
    "a thin plain brass-coloured felt frame around a dark bottle-green felt board.",
    "soft grey daylight, warm light from inside is reflected on the wet pavement.",
    "SCENE: nobody is in the picture; one plain navy-blue umbrella leans beside the door.", REF_P)
out["sign18"] = sign(
    "the entrance of a small karaoke place in a Seoul side street at night, seen straight on. The front is plain violet felt. Under the signboard: a wide doorway with a soft pink and blue glow behind it; beside the door a plain shelf with two silver microphones and one tambourine.",
    "a thin plain silver felt frame around a deep purple felt board.",
    "dark blue night, soft pink and blue light from the doorway on the pavement.",
    "SCENE: nobody is in the picture; the evening has just begun.", REF_P)
out["sign19"] = sign(
    "the front of a small neighbourhood gym in Seoul early in the morning, seen straight on. Under the signboard: one very wide window; behind the glass a plain, bright room with one treadmill, one rack of dark dumbbells and one rolled-up blue mat. On the left a plain glass door.",
    "a thin plain white felt frame around a dark charcoal-grey felt board.",
    "fresh, cool early-morning light from the left, bright light inside.",
    "SCENE: nobody is in the picture; a plain white towel lies on a bench in front of the window.", REF_P)
out["sign20"] = sign(
    "the gate of a low, old Korean house in Seoul in the evening, seen straight on. Above the gate the edge of a plain grey tiled roof. Under the signboard: a wide wooden gate that stands half open; behind it a small courtyard with warm light, a low wooden porch and two pairs of shoes. On both sides of the gate plain, pale clay walls; one branch of a persimmon tree with orange fruit reaches over the wall.",
    "a thin plain dark wooden frame around a deep chestnut-brown felt board.",
    "blue evening light outside, warm golden light from the courtyard.",
    "SCENE: nobody is in the picture; it is quiet and homely.", REF_P)
out["sign21"] = sign(
    "the front of a small, new two-storey house in a quiet Seoul neighbourhood early in the evening, seen straight on. The front is plain, warm-white felt. Under the signboard: a wooden front door with one warm round lamp beside it and a wide window with a plain curtain and a lit desk lamp behind it. On the doorstep stands one small, plain, honey-brown felt suitcase beside a doormat, and one young persimmon tree in a plain pot.",
    "a thin plain brass-coloured felt frame around a deep midnight-navy felt board.",
    "the blue hour, a deep blue sky with a thin band of warm light, warm light from the lamp and the window.",
    "SCENE: nobody is in the picture; somebody has just moved in.", REF_P)

# ── 셋째 주: 사람 대신 이름표와 물건이 말해 준다 ──
out["room15"] = close(
    "a bright upstairs meeting room in Seoul early in the evening. We sit at a long, plain wooden table and look straight across it. On the wall behind it hangs ONE wide, completely EMPTY whiteboard of smooth, plain white felt with a thin wooden frame, facing the camera perfectly straight on. Below it on the other side of the table stand exactly THREE empty wooden chairs side by side; over the left one hangs a mustard-yellow cardigan, over the middle one a denim jacket, over the right one a dark-green coat. The table top in front is completely EMPTY.",
    "warm evening light from a window on the left, two plain paper lamps above.",
    "the empty whiteboard fills from about 8% to 28% of the image height and from about 8% to 92% of the image width, exactly centred; the three chairs stand between about 36% and 60% of the image height; the back edge of the table top lies at about 62% of the image height and the empty table top runs down to the bottom edge.")
out["mytag"] = close(
    "a plain, navy-blue wool coat hanging on a wooden hanger, seen straight on and very close. On its chest is pinned ONE large, wide, completely EMPTY name tag of smooth, plain cream felt with a thin coral edge, facing the camera perfectly straight on. Behind it, softly out of focus, the warm light of a meeting room.",
    "warm evening light from the upper left.",
    "the empty name tag fills from about 24% to 48% of the image height and from about 10% to 90% of the image width, exactly centred; keep the bottom 34% calm (plain navy wool).")
out["nametags"] = close(
    "a long wooden table at the entrance of a meeting room in Seoul, seen straight on. On a plain wooden rack behind the table hang exactly FOUR identical, wide, completely EMPTY name tags of smooth, plain cream felt, one below the other with small even gaps, each on its own thin, plain, dark felt cord on both sides. On the table in front stand four different plain cups: white, yellow, blue and green.",
    "warm evening light from the left.",
    "the four empty name tags together fill from about 9% to 57% of the image height; each is about 78% of the image width and about 10% of the image height, all the same size and exactly centred; keep the bottom 34% calm (plain table top).")
out["luggage"] = close(
    "the entrance hall of a small guesthouse in Seoul, seen straight on. On the plain wooden floor stand exactly FOUR suitcases in a two-by-two arrangement on two wide, plain wooden shelves, two on the upper shelf and two on the lower shelf: (upper left) mustard yellow, (upper right) dark red, (lower left) dark green, (lower right) sky blue. On the front of every suitcase lies one wide, completely EMPTY luggage label of smooth, plain cream felt that faces the camera perfectly straight on.",
    "soft, warm afternoon light from the left.",
    "the four empty cream labels are each about 34% of the image width and about 8% of the image height; the left two are centred at about 27% and the right two at about 73% of the image width; the upper two are centred at about 22% and the lower two at about 47% of the image height; keep the bottom 34% calm (plain wooden floor).")
out["lounge16"] = close(
    "the small lounge of a guesthouse in Seoul in the evening. We sit on the floor at a low, round-cornered wooden table and look straight across it. On the plain blue-grey wall hangs ONE wide, completely EMPTY chalkboard of matte, dark-slate felt with a thin white wooden frame, facing the camera perfectly straight on. Below it a long, low sofa in plain mustard yellow with one folded blanket. The table top in front is completely EMPTY.",
    "warm lamp light from the right, blue evening in a small window.",
    "the empty chalkboard fills from about 9% to 30% of the image height and from about 8% to 92% of the image width, exactly centred; the back edge of the table top lies at about 64% of the image height and the empty table top runs down to the bottom edge.")
out["form17"] = close(
    "the front desk of a small library in Seoul, seen from straight above. In the middle lies ONE large application form of smooth, plain, white felt on a dark-green clipboard, parallel to the picture's edges. Three thin, straight, grey lines divide the form into exactly FOUR wide, equally tall, completely EMPTY rows. On the right edge of the picture, partly outside it, one plain black pen; at the lower left the corner of a plain red book.",
    "soft, even daylight from the upper left.",
    "the empty white form fills from about 9% to 59% of the image height and from about 8% to 88% of the image width, with four rows of equal height; keep the bottom 34% calm (plain dark wooden desk).").replace(
    "so keep it perfectly plain: no lines, no writing, no marks.",
    "so keep it plain apart from the three grey row lines: no other lines, no writing, no marks.")  # 세 줄은 그리라고 했으니 꼬리의 「no lines」를 좁힌다
out["desk17"] = close(
    "a long reading table in a library in Seoul, seen straight on. On the wall behind it hangs ONE wide, completely EMPTY board of plain, dark bottle-green felt with a thin brass frame, facing the camera perfectly straight on. Below it, softly out of focus, long shelves with plain books in calm colours and two green reading lamps. In front runs the table top of plain, warm walnut-coloured felt, completely EMPTY.",
    "warm lamp light, soft grey daylight from a tall window on the left.",
    "the empty board fills from about 10% to 30% of the image height and from about 8% to 92% of the image width, exactly centred; the back edge of the table top lies at about 64% of the image height and the empty table top runs down to the bottom edge, clean and calm.")
out["karaoke"] = close(
    "the inside of a small karaoke room in Seoul at night, seen straight on. On the wall hangs ONE very large, wide, completely EMPTY screen: a plain, matte, deep-indigo felt panel with a thin black frame, facing the camera perfectly straight on. Below it a low black table; the table top is completely EMPTY. Left and right at the edges of the picture the ends of a dark-red sofa.",
    "soft pink light from the left and soft blue light from the right, calm, not flashing.",
    "the empty screen fills from about 10% to 36% of the image height and from about 6% to 94% of the image width, exactly centred; the back edge of the table top lies at about 64% of the image height and the empty table top runs down to the bottom edge.")
out["counter19"] = counter(
    "the front desk of a small neighbourhood gym in Seoul early in the morning.", "a plain, dark charcoal-grey felt board with a thin white frame.",
    "smooth, pale grey felt.", "fresh, cool morning light from the left; behind the desk a blurred rack with white towels.")
out["lockers"] = close(
    "the changing room of a small gym in Seoul, seen perfectly straight on. The whole wall is filled by exactly FOUR large, identical, plain locker doors of slate-blue felt in a two-by-two grid. In the middle of every door is one wide, completely EMPTY number plate of smooth, plain cream felt that faces the camera straight on; below each plate one small, plain, dark handle.",
    "bright, even, cool light.",
    "the four locker doors together fill from about 4% to 64% of the image height and the whole image width; the four empty cream plates are each about 34% of the image width and about 9% of the image height; the left two are centred at about 26% and the right two at about 74% of the image width; the upper two are centred at about 17% and the lower two at about 47% of the image height; keep the bottom 30% calm (plain pale-grey floor and a plain wooden bench).")
out["porch20"] = close(
    "the wooden porch of an old Korean house in Seoul in the evening, seen from straight above. In the middle lies ONE large, plain smartphone of dark-grey felt, parallel to the picture's edges; its whole front is one smooth, plain, pale cream screen, completely EMPTY, with no buttons, no icons and no camera hole. At the upper right edge, half out of the picture, one plain celadon-green cup of tea; at the left edge two ripe, orange persimmons.",
    "warm golden light from the upper left, soft evening shadows.",
    "the empty cream screen fills from about 5% to 66% of the image height and from about 9% to 91% of the image width, exactly centred; keep the bottom 28% calm (plain, smooth wooden boards).")
out["notice21"] = close(
    "a plain wooden noticeboard post beside a path along the Han River in Seoul on a clear Saturday morning, seen perfectly straight on. On it hangs ONE large, tall, completely EMPTY notice of smooth, plain cream felt with a thin coral edge, facing the camera straight on. Behind it, softly out of focus, the wide river, a green lawn and one plain picnic blanket.",
    "fresh, bright morning light from the left.",
    "the empty cream notice fills from about 8% to 60% of the image height and from about 12% to 88% of the image width, exactly centred; keep the bottom 30% calm (plain green lawn).")

out["sheetE"] = sheet("""1. (top left) one plain black camera with one lens and a thin, dark-brown leather strap.
2. (top right) one plain, honey-coloured acoustic guitar standing upright.
3. (middle left) one pair of plain white running shoes with one coral stripe.
4. (middle right) one plain, mustard-yellow suitcase with a short handle, standing upright.
5. (bottom left) one plain black frying pan with one fried egg in it, seen slightly from above.
6. (bottom right) one plain, red-and-white cinema bucket full of popcorn.""")
out["sheetF"] = sheet("""1. (top left) a student's things: one plain, navy-blue backpack with two plain notebooks sticking out of it.
2. (top right) an office worker's things: one plain, closed, silver-grey laptop standing upright with one plain, blank ID card on a thin, blue lanyard over it.
3. (middle left) a teacher's things: a small pile of three plain books with one red pen and one pair of round glasses on top.
4. (middle right) a doctor's things: one plain, dark-grey stethoscope lying neatly folded on one white folded coat.
5. (bottom left) a cook's things: one tall, plain white chef's hat with one wooden spoon beside it.
6. (bottom right) a designer's things: one plain cup full of coloured pencils beside one rolled-up sheet of white paper.""")

# ── 몽글: 계산대 곁에 함께 서는 길동무. 말이 통하면 깡충 뛰고, 점원이 되물으면 갸웃한다. 표정은 정본 기준 시트(mongle-expressions)를 따른다 ──
out["sheetM"] = "\n\n".join([
    HEAD.format(shape=P23),
    """SCENE: a character sheet for our app. On a perfectly plain, flat, even, light-grey background stands the SAME little character SIX times in a regular grid: THREE rows with TWO figures in each row, with wide empty space between all of them. The character is MONGLE, exactly as in the attached images. All six have the same size, the same colour and the same wool; only the pose of the soft body and the eyes change. All six are lit the same way by soft, slightly warm light from the upper left and have NO cast shadow on the background. They are:
1. (top left) standing upright and calm, seen from the front, looking straight at us, two open bead eyes.
2. (top right) curious: the whole body leans about ten degrees to the right side, like a head tilted in a question, both bead eyes look up to the left.
3. (middle left) joy: one small hop off the ground, the wavy hem lifts and flares out; instead of the beads the two eyes are two short, thick, dark-charcoal felt arcs curved upwards like little hills, with a very soft, light coral blush under each of them.
4. (middle right) looking to the left: the body is turned three quarters to the left, the two bead eyes look to the left.
5. (bottom left) asleep: the body has sunk softly and is a bit flatter and wider, like a rice cake; the eyes are two short, thick, dark-charcoal felt arcs curved downwards.
6. (bottom right) seen exactly from behind: no eyes are visible, only the round coral felt back, the stitch line and the wavy hem.
LAYOUT: each figure fills about 34% of the image width and about 22% of the image height, exactly centred in its own cell, complete and uncut. Nothing else is in the picture: no table, no props, no lines between the cells, no letters.""",
    W1.MONGLE, "Attached images in order: (1) MONGLE from the front, (2) MONGLE from four sides, (3) the six official expressions of MONGLE: copy this character exactly (shape, proportions, colour, wool, hem, stitch line and eyes), never the studio backgrounds; (4) a still from our app: match its soft light and wool texture only, do not copy its place.", TAIL])

if __name__ == "__main__":
    for k, v in out.items():
        (HERE / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
