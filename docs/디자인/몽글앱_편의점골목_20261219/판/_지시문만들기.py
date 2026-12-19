# -*- coding: utf-8 -*-
"""SYNK HANGUL 365 넷째 거리, 편의점 골목(Day 22~28)의 그림 지시문을 짓는다(2026-12-19).

    python -X utf8 docs/디자인/몽글앱_편의점골목_20261219/판/_지시문만들기.py <나갈 폴더>

머리말, 꼬리말, 가게 앞과 계산대와 물건 판의 틀은 앞 두 거리의 것(docs/디자인/몽글앱_1급두거리_20261215/판/_지시문만들기.py)을 그대로 쓴다.
그림에는 글자를 굽지 않는다. 간판과 판은 모두 비우고, 물건은 따로 구워 오려서 앱이 계산대와 매대에 올린다.
"""
import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("two", HERE.parents[1] / "몽글앱_1급두거리_20261215" / "판" / "_지시문만들기.py")
W2 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W2)
HEAD, TAIL, NO_MONGLE, REF_P, P23, sign, close, counter, sheet = W2.HEAD, W2.TAIL, W2.NO_MONGLE, W2.REF_P, W2.P23, W2.sign, W2.close, W2.counter, W2.sheet

out = {}

# ── 집 화면의 길 ──
out["street4"] = "\n\n".join([
    HEAD.format(shape=P23),
    f"""PLACE: a small neighbourhood shopping street on a gentle hill in Seoul seen from slightly above, right after a short summer rain, like the first attached image (the map screen of our app): one pale stone path, still wet and softly shining, winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN small shops along it, three on the left and four on the right. {W2.BOARDS}
1. bottom right: a bright convenience store with a wide glass front full of clean white light and one plain folded parasol over a small outdoor table; deep teal sign.
2. lower left: a neighbourhood food market with a plain grey front, two wooden crates of vegetables and one plain shopping trolley outside; deep brick-red sign.
3. middle right: a small fruit shop, open to the street, with a slanted wooden display full of apples, pears and watermelons under a plain cream awning; deep leaf-green sign.
4. middle left: a small stationery shop with a mustard-yellow front, a window with notebooks and cups full of pencils; deep navy sign.
5. upper right: a small cosmetics shop with a clean white front and pale mint window frames, plain bottles in the window; deep plum sign.
6. upper left: a small brick bookshop with tall windows full of books and one wooden bench outside; dark cocoa-brown sign.
7. top right, at the end of the path: a tiny, old corner grocery with a green tiled roof, a low wooden platform to sit on in front of it and one big round tree; deep olive sign.
Between the shops: round felt shrubs with fresh green leaves, two blue hydrangea bushes, low stone walls, three shallow puddles that mirror the warm windows. No people, no cars.
LIGHT: the rain has just stopped; the clouds open, fresh clear evening light from the left, warm windows.""",
    W2.STREET_LAYOUT, NO_MONGLE, W2.STREET_REF, TAIL])

# ── 가게 앞 일곱 ──
out["sign22"] = sign(
    "the front of a small convenience store in a Seoul side street on a rainy evening, seen straight on. Under the signboard: one wide, clean glass front; behind the glass bright white light, two plain white shelves with neat, plain, unlabelled packets and bottles in calm colours. On the right a glass door with a plain steel handle. Thin, soft threads of white wool rain hang in the air, the pavement is wet and mirrors the light.",
    "a thin plain white felt frame around a deep teal felt board.",
    "blue, rainy evening outside, bright, friendly white light from the shop.",
    "SCENE: nobody is there; one plain empty umbrella stand stands beside the door.", REF_P)
out["sign23"] = sign(
    "the front of a neighbourhood food market in Seoul in the late morning, seen straight on. The front is plain light-grey felt. Under the signboard: a wide, open entrance; behind it a bright, calm hall with two long rows of shelves, softly out of focus. On the left two wooden crates with green cabbages and white radishes, on the right two plain steel shopping trolleys pushed into each other.",
    "a thin plain white felt frame around a deep brick-red felt board.",
    "clear late-morning light, bright light inside.",
    "SCENE: nobody is there; the market has just opened.", REF_P)
out["sign24"] = sign(
    "the front of a small fruit shop in a Seoul side street in the afternoon, seen straight on, open to the street. Under the signboard: a wide, slanted wooden display with five plain, shallow wooden boxes side by side: red apples, golden round Korean pears, dark purple grapes, small orange tangerines, and two big green watermelons. Above the display a short, plain cream awning.",
    "a thin plain honey-coloured wooden frame around a deep leaf-green felt board.",
    "warm afternoon sun from the right, clear colours.",
    "SCENE: nobody is there; a plain small wooden stool stands beside the display.", REF_P)
out["sign25"] = sign(
    "the front of a small stationery shop near a school in Seoul in the afternoon, seen straight on. The front is plain mustard-yellow felt with slim white window frames. Under the signboard: one wide window; behind the glass three plain cups full of coloured pencils, a neat stack of plain notebooks in five colours and one pair of plain scissors on a small stand. On the left a white door with a glass pane.",
    "a thin plain white felt frame around a deep navy felt board.",
    "bright, friendly afternoon light from the left.",
    "SCENE: nobody is there; one plain red school bag leans beside the door.", REF_P)
out["sign26"] = sign(
    "the front of a small, modern cosmetics and drugstore shop in Seoul in the early evening, seen straight on. The front is plain, clean white felt with pale mint window frames. Under the signboard: one wide window; behind the glass two plain glass shelves with neat, plain, unlabelled bottles, tubes and soaps in white, mint and soft pink. On the right a glass door.",
    "a thin plain pale-mint felt frame around a deep plum felt board.",
    "soft early-evening light, bright, clean light inside.",
    "SCENE: nobody is there; one plain wire basket stands beside the door.", REF_P)
out["sign27"] = sign(
    "the front of a small bookshop in an old brick building in Seoul on a quiet, grey morning, seen straight on. Under the signboard: two tall windows with slim black frames; behind the glass wooden shelves filled with plain books in calm colours and one round table with three stacks of books under a warm lamp. In the middle a dark wooden door with a glass pane.",
    "a thin plain brass-coloured felt frame around a dark cocoa-brown felt board.",
    "soft, grey morning light, warm lamp light inside.",
    "SCENE: nobody is there; one plain wooden bench stands under the left window.", REF_P)
out["sign28"] = sign(
    "the front of a tiny, old corner grocery in a quiet Seoul neighbourhood early in the evening, seen straight on. The front is plain, pale-green painted wood with a low green tiled roof. Under the signboard: an open sliding glass door and one window; behind them full, narrow shelves with plain packets in warm light. In front of the shop stands one low, wide, plain wooden platform to sit on, completely empty.",
    "a thin plain cream felt frame around a deep olive felt board.",
    "warm, low evening sun from the left, a round lamp above the door is already lit.",
    "SCENE: nobody is there; the branches of one big green tree reach into the picture at the top.", REF_P)

# ── 계산대와 매대 ──
out["counter22"] = counter(
    "the inside of a small, bright convenience store in Seoul on a rainy evening.", "a plain, deep teal felt board with a thin white frame.",
    "smooth, clean, light-grey felt.", "even, bright white light; behind the counter a blurred white shelf with plain packets, on the left a dark window with soft threads of rain.")
out["shelf22"] = close(
    "the inside of a small, bright convenience store in Seoul. We stand in front of a shelf and look at it perfectly straight on. On the wall hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep teal felt board with a thin white frame. Below it stands one plain white shelving unit across the whole width of the picture with exactly TWO long, straight, horizontal white shelves, one above the other; both shelves are completely EMPTY, with a plain, pale-grey back wall, softly and evenly lit. Below the shelves a plain, light-grey floor.",
    "even, bright white light from above, only very soft shadows.",
    "the empty board fills from about 6% to 21% of the image height and from about 8% to 92% of the image width, exactly centred; the surface of the upper empty shelf lies at about 43% of the image height and the surface of the lower empty shelf at about 64% of the image height; both shelves run across the whole image width; the space above each shelf is free; below 68% of the image height everything is calm and empty. The app will place small goods on both shelves.")
out["aisles23"] = close(
    "the inside of a neighbourhood food market in Seoul, seen perfectly straight on. From the ceiling hang exactly FOUR identical, wide, completely EMPTY aisle signs of smooth, plain cream felt with thin brick-red edges, each on two thin, plain cords, facing the camera straight on, in a two-by-two arrangement: two signs in an upper row and two signs in a lower row. Under each sign, softly out of focus, stands one plain shelf with simple goods: (upper left) white milk cartons, (upper right) trays of red meat, (lower left) boxes of brown eggs, (lower right) green and red vegetables.",
    "even, bright, friendly market light.",
    "the four empty cream signs are each about 38% of the image width and about 9% of the image height; the left two are centred at about 27% and the right two at about 73% of the image width; the upper two are centred at about 14% and the lower two at about 41% of the image height; each shelf with its goods stands directly below its own sign; keep the bottom 34% calm (plain, light-grey floor).")
out["shelf23"] = close(
    "the inside of a neighbourhood food market in Seoul. We stand in front of one long shelf and look at it perfectly straight on. On the wall hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep brick-red felt board with a thin white frame. Below it runs one long, plain, white shelf across the whole width of the picture, completely EMPTY. On the front edge of the shelf sit exactly FOUR identical, small, upright, completely EMPTY cream-coloured price cards in one straight row at even distances. Below the shelf runs a plain, pale wooden counter top, completely EMPTY.",
    "even, bright, friendly market light from above.",
    "the empty board fills from about 8% to 25% of the image height and from about 8% to 92% of the image width, exactly centred; the surface of the empty shelf lies at about 47% of the image height; the four empty price cards fill from about 49% to 57% of the image height, each about 20% of the image width, centred at about 14%, 38%, 62% and 86% of the image width; the counter top begins at about 68% of the image height and runs down to the bottom edge, clean and empty. The app will place goods on the shelf above the price cards.")
out["counter23"] = counter(
    "the checkout of a neighbourhood food market in Seoul in the late morning.", "a plain, deep brick-red felt board with a thin white frame.",
    "smooth, matte, dark-grey felt like a checkout belt, with a plain, pale wooden edge.", "even, bright market light; behind the counter blurred rows of shelves with plain packets.")
out["counter24"] = close(
    "a small fruit shop in a Seoul side street in the afternoon. We stand in front of the display as the customer and look at it perfectly straight on. On the back wall hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep leaf-green felt board with a thin honey-coloured wooden frame. Below it runs one long, plain wooden shelf across the whole width of the picture; on the shelf stand exactly FOUR identical, flat, shallow, empty wooden fruit boxes side by side at even distances. Below the shelf runs the counter top of smooth, honey-coloured wooden felt, completely EMPTY.",
    "warm afternoon sun from the right, soft shadows.",
    "the empty board fills from about 8% to 26% of the image height and from about 8% to 92% of the image width, exactly centred; the four empty boxes stand at about 50% of the image height, centred at about 14%, 38%, 62% and 86% of the image width; the counter top begins at about 64% of the image height and runs down to the bottom edge, clean and empty. The app will place fruit on the boxes and on the counter.")
out["counter25"] = counter(
    "the inside of a small stationery shop near a school in Seoul in the afternoon.", "a plain, deep navy felt board with a thin white frame.",
    "smooth, warm mustard-yellow felt.", "bright afternoon light from the left; behind the counter a blurred white shelf with stacks of plain notebooks and cups full of coloured pencils.")
out["shelf25"] = close(
    "the inside of a small stationery shop near a school in Seoul in the afternoon. We stand at the counter as the customer and look at it perfectly straight on. On the wall behind the counter hangs ONE wide, completely EMPTY board that faces the camera straight on: a plain, deep navy felt board with a thin white frame. Below the board, at the back wall and well behind the counter, runs ONE long, plain, straight white shelf across the whole width of the picture, completely EMPTY. Below the shelf, in front, runs the counter top across the whole width of the picture: smooth, warm mustard-yellow felt, completely EMPTY.",
    "bright afternoon light from the left, only very soft shadows on the plain, cream-coloured wall.",
    "the empty board fills from about 8% to 26% of the image height and from about 8% to 92% of the image width, exactly centred; the surface of the empty shelf lies at about 49% of the image height and runs across the whole image width; the space above the shelf and the space below it are free; the counter top begins at about 66% of the image height and runs down to the bottom edge, clean and empty. The app will place small goods on the shelf and bigger goods on the counter.")
out["counter26"] = counter(
    "the inside of a small, modern cosmetics and drugstore shop in Seoul in the early evening.", "a plain, deep plum felt board with a thin pale-mint frame.",
    "smooth, clean, white marble-like felt.", "soft, bright, clean light; behind the counter blurred glass shelves with plain white and mint bottles.")
out["flyer26"] = close(
    "the shop window of a small drugstore in Seoul, seen perfectly straight on. On the glass hangs ONE large, tall sale flyer of smooth, plain, white felt with one plain, wide, coral-red band across its top, parallel to the picture's edges; the whole flyer is completely EMPTY. Behind the glass, softly out of focus, plain white and mint bottles on a glass shelf. Below the window a plain, pale stone ledge.",
    "soft, bright early-evening light.",
    "the flyer fills from about 6% to 64% of the image height and from about 10% to 90% of the image width, exactly centred; the coral band is its uppermost part, from about 6% to 15% of the image height; the empty white part runs from about 15% to 64%; keep the bottom 32% calm (plain, pale stone).")
out["counter27"] = counter(
    "the inside of a small, quiet bookshop in Seoul on a grey morning.", "a plain, dark cocoa-brown felt board with a thin brass frame.",
    "smooth, dark walnut-brown felt.", "warm lamp light from the right, soft grey daylight from the left; behind the counter blurred wooden shelves filled with plain books.")
out["counter28"] = counter(
    "the inside of a tiny, old corner grocery in Seoul early in the evening.", "a plain, deep olive felt board with a thin cream frame.",
    "smooth, worn, pale wooden felt.", "warm evening light from the open door on the left; behind the counter blurred, narrow, full shelves with plain packets and jars.")
out["table28"] = close(
    "the low, wide wooden platform in front of a tiny, old corner grocery in Seoul on a summer evening. We sit on the platform and look straight across it. The platform of plain, smooth, honey-coloured boards is completely EMPTY. Behind it, softly out of focus, the quiet street with one big round green tree, a low stone wall and three warm, lit windows; under the tree hangs one short string with five small, plain, warm lamps.",
    "the last golden light of the evening, warm light from the shop behind us on the empty boards.",
    "the back edge of the platform lies at about 58% of the image height, and the empty boards run from there down to the bottom edge of the picture; the sky in the upper 25% is calm and plain. The app will place food and drinks on the platform.")

# ── 오려 쓰는 물건 ──
out["sheetG"] = sheet("""1. (top left) one plain, closed umbrella in deep navy with a curved wooden handle, standing upright.
2. (top right) one plain milk carton: white with a soft blue lower half, a folded gable top, no label.
3. (middle left) one plump, plain crisp packet in warm orange, standing upright, no label.
4. (middle right) one cup of instant noodles: a plain, white, round paper cup with a thin red band and a half-opened paper lid, curly yellow noodles visible, one short curl of white wool steam.
5. (bottom left) one Korean triangle rice ball: a neat white rice triangle standing upright, its lower half wrapped in dark green seaweed.
6. (bottom right) one ice-cream bar: a plain, pale-yellow ice cream on a flat wooden stick, standing upright.""")
out["sheetH"] = sheet("""1. (top left) one open carton with six plain brown eggs.
2. (top right) one plain white tray with three slices of fresh red meat.
3. (middle left) one plain, clear glass jar with red kimchi and a plain white lid.
4. (middle right) one plain packet of instant noodles: a flat, square, bright-red packet standing upright, no label.
5. (bottom left) one plain pack of toilet paper: three white rolls side by side in a clear wrapper.
6. (bottom right) one plain, white, thin carrier bag with two handles, standing upright and full, no print.""")
out["sheetI"] = sheet("""1. (top left) one big, round, red apple with a short stem and one green leaf.
2. (top right) one big, round, golden-brown Korean pear with a short stem.
3. (middle left) one bunch of dark-purple grapes with a short green stem.
4. (middle right) one whole, round, green watermelon with dark green stripes, and one red slice leaning against it.
5. (bottom left) one small, round, bright-orange tangerine with one green leaf.
6. (bottom right) one bunch of three ripe yellow bananas.""")
out["sheetJ"] = sheet("""1. (top left) one plain, closed notebook with a sky-blue cover and a darker blue spine, standing upright.
2. (top right) one plain, dark-blue ballpoint pen with a silver clip, standing upright and leaning a little to the right.
3. (middle left) one plain, white, rectangular eraser in a short blue paper sleeve without print.
4. (middle right) one pair of plain scissors with coral-red handles, closed, standing upright with the blades pointing up.
5. (bottom left) one plain, yellow, sharpened pencil, standing upright and leaning a little to the left.
6. (bottom right) one small, plain gift box in cream with one coral ribbon.""")
out["sheetK"] = sheet("""1. (top left) one plain, white tube of toothpaste with a mint-green cap, standing upright on its cap, no print.
2. (top right) one plain, mint-green toothbrush with white bristles, standing upright.
3. (middle left) one thick, neatly folded, plain, pale-yellow towel.
4. (middle right) one plain shampoo bottle in soft pink with a white pump, no label.
5. (bottom left) one plain, oval, cream-coloured bar of soap on a small wooden dish.
6. (bottom right) one plain plastic basket in mint with one handle, empty.""")
out["sheetL"] = sheet("""1. (top left) one thick, plain, closed textbook with a plain coral cover, standing upright, seen slightly from the side.
2. (top right) one thin, plain, closed comic book with a bright yellow cover and one simple blue star shape on it, standing upright.
3. (middle left) one very thick, plain, closed dictionary with a dark-green cover and pale page edges, standing upright, seen slightly from the side.
4. (middle right) one plain wooden bowl full of red strawberries.
5. (bottom left) one round, smooth, orange persimmon with four small green leaves on top.
6. (bottom right) one plain, rolled gimbap cut into slices on a small, plain, wooden board.""")

if __name__ == "__main__":
    to = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    to.mkdir(parents=True, exist_ok=True)
    for k, v in out.items():
        (to / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
