# -*- coding: utf-8 -*-
"""미리 서울 새 한글 주(Day 1~7)의 그림 지시문을 짓는다(2026-12-15).

    python -X utf8 docs/디자인/몽글앱_한글한주_20261215/판/_지시문만들기.py

그림에는 글자를 굽지 않는다. 간판과 판은 모두 비워 두고, 글자는 앱이 펠트 결로 그려 얹는다.
그래서 낱말이나 화면 언어가 바뀌어도 그림을 다시 굽지 않는다.
인물은 오리지널 5종(몽글, 솔리오, 노야, 유주, 비토)뿐이고 생김새는 docs/캐릭터/오리지널5종_화보_20261208/(가이드.md, 기준시트/)의 정본을 따른다.
참고 그림(커밋하지 않음): 정본 화보 다섯을 한 줄로 세운 흰 바탕 jpg 한 장과 몽글의 앞뒤옆 시트. 나머지는 앱의 빈 판 그림.
굽기: node tools/그림굽기.js docs/디자인/몽글앱_한글한주_20261215 판/<이름>.txt <이름> <참고…>
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one still for a Korean-learning phone app that lives in the same world as our short videos: a needle-felt miniature diorama photographed with a macro lens, {shape}, gentle depth of field, fine handmade felt-and-wool textures everywhere. The audience is adults who are about to move to Korea: the scene is calm, well-composed and cinematic, like a still from a stop-motion film for grown-ups, never like a toy set or a picture book."""

# 오리지널 5종의 생김새(2026-12-09 정본). 다섯 모두 코와 입이 없다. 지시문에 smile처럼 입을 부르는 말을 쓰지 않는다
MONGLE = """MONGLE: a soft, round bell of hand-felted CORAL wool (#E66E56), about as wide as it is tall, with short, fine, slightly tangled wool fibres that catch the light. Its hem flares out a little into five soft, wavy scallops, and one thin, evenly dashed, cream hand-sewn running stitch follows the waves just above the edge. Two glossy, deep-black, round glass bead eyes with no whites sit wide apart in the upper third of the body; everything below the eyes is plain, empty felt. MONGLE has NO nose, NO mouth, NO eyebrows, NO cheeks, NO arms, NO legs, NO hands, NO fins and NO neck, ever."""
SOLIO = """SOLIO: a perfect, smooth, matte satin-black sphere that floats in the air without touching anything; two small eyes; each eye is exactly ELEVEN tiny, round, warm-white LED dots set close together in five rows: one dot, three dots, three dots, three dots, one dot (a small, upright block with one dot on top and one dot below, NOT a diamond). NO mouth, NO eyebrows, NO limbs, no metal shine, no rings or grooves."""
NOYA = """NOYA: a slender, seated cat spirit in short MIDNIGHT-INDIGO velvet (#1B1E38), two tall pointed ears, the head tilted a little; two half-closed AMBER glass cat eyes with upright pupils; the long tail lies around the body and ends in a soft CREAM tip. NO mouth, NO nose, NO whiskers, NO collar."""
YUZU = """YUZU: a small spirit completely wrapped in one chunky, ribbed, YUZU-YELLOW cashmere knit cape (#DFBD52) whose hood rises to one soft peak; inside the hood there is only deep, dark shadow with two warm, honey-gold, upward-curved crescent eyes that glow softly. NO face, NO mouth, NO nose, NO skin."""
BITO = """BITO: a small astronaut, two and a half heads tall, in a matte STEEL-BLUE suit (#3A5468) with a big round helmet; the curved black visor shows two ice-blue, rounded-rectangle screen eyes with very fine scan lines; a CORAL capsule backpack; black boots and gloves. NO human face, NO mouth, no weapons."""
NO_FACE = "Never add mouths, noses, eyebrows, cheeks or extra limbs to them: the area below their eyes stays completely plain. Each keeps its own real material, exactly as in the reference."

NO_MONGLE = "There is NO mascot, no person, no animal, no character and no face anywhere in this image."

TAIL = """Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, clocks with digits, symbols, question marks, speech bubbles, emoji or watermarks anywhere (every sign, window, board and tag is blank). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""
# 친구들이 나오는 그림의 꼬리말: 벨벳, 니트, 새틴 구, 우주복은 저마다의 재질 그대로다(솔리오 눈의 작은 LED 점만 예외)
TAIL_F = TAIL.replace("Everything is needle-felt and wool craft, no glossy realistic surfaces.", "The place and every object in it are needle-felt and wool craft, no glossy realistic surfaces; only the characters keep their own materials.").replace("No rings, holes or dense dot patterns anywhere", "Apart from the tiny LED dots of SOLIO's two eyes there are no rings, holes or dense dot patterns anywhere")
assert TAIL_F.count("SOLIO") == 1 and "only the characters keep" in TAIL_F

REF_P = "Attached images in order: (1) and (2) two stills from our app — match ONLY their needle-felt miniature craft, wool textures, macro lens and the way one big blank board faces the camera; do not copy their places, objects or light."

P23 = "portrait 2:3"


def sign(place, board, light, scene, refs, layout_extra="", who=NO_MONGLE):
    """가게 앞: 간판이 늘 같은 자리(높이 17~35%, 너비 16~84%)에 오게 한다."""
    return "\n\n".join([
        HEAD.format(shape=P23),
        f"PLACE: {place}\nAcross the front hangs one long, wide signboard that faces the camera perfectly straight on (no tilt, no perspective): {board} The board is completely EMPTY and flat, about two and a half times as wide as it is tall, perfectly plain: no lines, no writing, no marks.\nLIGHT: {light}\n{scene}\nLAYOUT: the empty board fills from about 17% to 35% of the image height and from about 16% to 84% of the image width, exactly centred from left to right; keep the bottom 24% calm (plain ground) — buttons sit there. {layout_extra}The app will lay felt words on the empty board, so keep it perfectly plain.",
        *( [who] if who else [] ), refs, TAIL])


out = {}

SAME = "Make the first attached image again as one new picture: exactly the same camera, the same framing, the same place, the same light and every object in exactly the same position and size. {keep}"
out["sign1"] = "\n\n".join([
    HEAD.format(shape=P23),
    SAME.format(keep="Keep the old corner building, the narrow alley with the small, far, blurred N Seoul Tower, the deep blue pre-dawn sky, the two gooseneck lamps, the frosted, warmly lit shop window and the wooden door. The long midnight-navy signboard stays completely EMPTY and perfectly plain: no writing, no marks."),
    """ONE change only: the small coral figure and its suitcase on the pavement are gone, and MONGLE stands there instead, nearer to the camera and clearly bigger than the old figure. MONGLE has just arrived in the city. It stands on the pavement on the left side of the picture in three-quarter view: its body is turned to the right and tilted back a little, and both eyes look up at the empty signboard above it. Its small, plain, honey-brown felt suitcase with a short handle stands close beside it on the right. The warm light from the shop window falls around both of them.""",
    "LAYOUT: MONGLE fills from about 47% to 76% of the image height and from about 9% to 45% of the image width; the suitcase reaches from about 62% to 76% of the image height. The signboard stays where it is in the first attached image. Keep the bottom 22% calm (plain pavement): buttons sit there.",
    MONGLE, "Attached images in order: (1) the picture to make again, (2) MONGLE from the front, (3) MONGLE from four sides: copy its body, wool, hem, stitch and eyes exactly, never the plain studio backgrounds.", TAIL])

out["board"] = "\n\n".join([
    HEAD.format(shape=P23),
    "PLACE: the counter of a small café in Seoul in the early morning, seen straight on. Leaning upright against a plain, warm-grey plaster wall stands one large felt letter board, the kind cafés use for their menus: a slim, plain, pale-oak frame around one completely EMPTY board of charcoal-black felt with fine, even, perfectly straight horizontal grooves across its whole width. It faces the camera perfectly straight on (no tilt, no perspective). There is nothing on the board: no letters, no marks. In front of it lies the pale-oak counter, empty and calm; only at its far right edge, half out of the picture, stands one plain cream cup.\nLIGHT: soft, clear morning light from a window on the left, quiet shadows.\nLAYOUT: the board with its frame fills from about 9% to 55% of the image height and about 90% of the image width, exactly centred from left to right; the empty counter fills the bottom 42%. The app will lay letters on the empty board, so keep it plain and evenly lit.",
    NO_MONGLE, REF_P, TAIL])

out["line"] = "\n\n".join([
    HEAD.format(shape=P23),
    "PLACE: inside a Seoul subway train in the early morning, standing right in front of its closed doors and seen perfectly straight on. Above the doors runs one long, wide line-map panel that faces the camera straight on (no tilt, no perspective): a thin, plain, light-grey felt frame around one smooth, plain, pale cream felt panel. Along the upper part of the panel runs ONE straight, thick, horizontal felt line in fresh green, from its left edge to its right edge, and on this line stand exactly FOUR short, solid, upright white felt bars, at even distances: the stops of the line. The whole space of the panel below the green line is completely empty cream: no writing, no marks. Under the panel are the two closed sliding doors in plain soft silver-grey felt, each with one tall window; through the windows, softly out of focus, the wide Han River and a low bridge in pale gold morning light.\nLIGHT: clean, soft train light on the panel, pale gold sunrise through the windows.\nLAYOUT: the panel fills from about 15% to 39% of the image height and about 92% of the image width, exactly centred; the green line lies at about 22% of the image height; the four white bars stand at about 17%, 39%, 61% and 83% of the image width. The doors and windows below stay calm — buttons sit there. The app will lay felt station names on the empty cream space under the green line, so keep it perfectly plain.",
    NO_MONGLE, REF_P, TAIL])

out["mango"] = "\n\n".join([
    HEAD.format(shape=P23),
    "PLACE: the first attached image is a fruit stall in our app. Make the same stall again with the same camera, the same layout and the same blank cream price card in the same place and size, with two changes only: the crate in front is full of ripe, smooth, golden-orange MANGOES with a soft red blush (no bananas anywhere), and the price card has a thin plain dark-green frame instead of a yellow one. The price card is completely EMPTY and perfectly plain.\nLIGHT: clear, fresh morning light from the upper left.\nLAYOUT: the empty price card fills from about 30% to 49% of the image height and about 70% of the image width, exactly centred; keep the bottom 25% calm (plain pavement).",
    NO_MONGLE, "Attached images in order: (1) the fruit stall to make again as described above, (2) another still from our app — match ONLY its needle-felt craft.", TAIL])

out["tag"] = "\n\n".join([
    HEAD.format(shape=P23),
    SAME.format(keep="Keep the honey-brown felt suitcase on the left with its short handle, the dark cord and the large, wide, rounded cream luggage tag, the stone-grey pavement and the softly blurred street with the warm shop window and the blue-violet morning sky. The tag stays completely EMPTY and perfectly plain: no writing, no marks."),
    "ONE change only: the coral figure on the right is replaced by MONGLE, exactly as in the reference images. It stands close beside the suitcase, its whole body leans about ten degrees towards the tag as if it were curious, and both eyes look at the tag.",
    "LAYOUT: MONGLE has the same place and the same size as the old figure. The empty tag stays exactly where it is in the first attached image. Keep the bottom 25% calm (plain pavement): text sits there.",
    MONGLE, "Attached images in order: (1) the picture to make again, (2) MONGLE from the front, (3) MONGLE from four sides: copy its body, wool, hem, stitch and eyes exactly, never the plain studio backgrounds.", TAIL])

out["street"] = "\n\n".join([
    HEAD.format(shape=P23),
    """PLACE: one hillside neighbourhood of Seoul seen from slightly above, in early-morning light, like the first attached image (the map screen of our app): one pale stone path winds in an S-shape from the bottom of the picture up to the top, with exactly SEVEN buildings along it, three on the left and four on the right. Every building has ONE wide, completely EMPTY signboard that faces the camera straight on, big enough to carry a short word: each board is at least 22% of the image width and about 6% of the image height, flat and perfectly plain, with nothing written on it. From the bottom to the top:
1. bottom right: a small corner restaurant with a deep midnight-navy sign and two tiny gooseneck lamps above it, one wide warm window and a wooden door.
2. lower left: a small visitor-information kiosk beside a bus stop with a plain bench; forest-green sign.
3. middle right: a slim four-storey cream hotel; deep maroon sign above its ground-floor entrance.
4. middle left: a small gimbap diner with a mustard-yellow scalloped awning; dark brown sign.
5. upper right: a small Chinese-Korean noodle restaurant with a deep red front; black sign.
6. upper left: a hillside cable-car station with a teal sign; right behind it, on a round green hill, stands a slim N Seoul Tower.
7. top right, at the end of the path: a brick Korean-language school with white window frames; wide navy sign.
Between the buildings: round felt shrubs, two or three small blossom trees, low stone walls, warm lit windows. No people, no cars.
LIGHT: soft, golden early-morning light, warm windows, quiet long shadows.
LAYOUT: the buildings do not overlap each other's signs; leave the path open and calm in the middle so that a small figure can stand on it in front of each building; keep the sky at the top to a thin strip.""",
    NO_MONGLE, "Attached images in order: (1) the map screen of our app — keep its camera height, the winding path, the size of the buildings and its craft, but replace all seven buildings with the seven listed above and leave every sign empty, (2) the corner restaurant of building 1 seen up close — copy its wall, sign colour, lamps, window and door.", TAIL])

out["sign2"] = sign(
    "a small plaza beside a main road in the centre of Seoul, early in the morning, seen straight on. The signboard is a low, wide city welcome sign that stands on two short, plain posts behind a row of round green felt hedges; the board is held up in the open air. Far behind, softly out of focus: the felt skyline of Seoul, N Seoul Tower on its green hill, and one plain blue city bus passing.",
    "a thin plain white felt frame around a deep forest-green felt board.",
    "clear, fresh morning light from the upper left, long soft shadows on pale paving.",
    "SCENE: nobody is there yet; the plaza is wide, clean and empty.", REF_P)

out["sign3"] = sign(
    "the entrance of a small city hotel on a Seoul side street in the evening, seen straight on. Under the signboard: a plain glass double door with slim dark frames, a warm, golden lobby behind it, softly out of focus, with one plain armchair and one lamp; two slim green felt trees in plain grey pots stand left and right of the door. Above the sign: a cream plaster wall with two dark windows.",
    "a thin plain brass-coloured felt frame around a deep maroon felt board.",
    "blue evening light outside, warm golden light from the lobby falling on the pavement.",
    "SCENE: nobody is there; one small, plain, honey-brown felt suitcase waits beside the door.", REF_P)

out["sign4"] = sign(
    "the front of a small gimbap diner in a Seoul side street at noon, seen straight on. Under the signboard: a narrow mustard-yellow scalloped felt awning, and below it a wide shop window; behind the glass, on a plain wooden tray, lies a neat stack of whole, uncut gimbap rolls, plain dark-green felt logs, seen from the side. A plain sliding wooden door on the right.",
    "a thin plain honey-brown wooden frame around a dark chocolate-brown felt board.",
    "bright, friendly midday light with clear, short shadows.",
    "SCENE: nobody is there; the diner has just opened.", REF_P)

out["sign5"] = sign(
    "the front of a small Chinese-Korean noodle restaurant in a Seoul side street in the evening, seen straight on. Its whole front is deep red felt with slim dark wooden posts. Under the signboard: a wide window; behind the glass, on a plain table, stands one white felt bowl of thick pale noodles covered with a glossy-looking dark brown felt sauce, with a little green cucumber on top. A wooden door with warm panes on the left, two plain, smooth, round red paper lanterns without any marks beside it.",
    "a thin plain golden-yellow felt frame around a matte black felt board.",
    "blue evening light outside, warm red and golden light from the window.",
    "SCENE: nobody is there; a soft curl of white wool steam rises from the bowl.", REF_P)

out["sign6"] = sign(
    "a small cable-car station on the side of a green hill in Seoul at dusk, seen straight on. The signboard hangs under the station's plain flat roof. Below it: a wide open boarding platform with a plain wooden railing; one small, plain, cream-coloured cable car with large windows waits there, empty. Right behind the station, rising high above its roof into the sky, stands the slim N Seoul Tower, softly lit.",
    "a thin plain white felt frame around a deep teal felt board.",
    "dusk: a soft pink and violet sky, the tower and the platform warmly lit, the city lights far below only as soft, large, blurred patches.",
    "SCENE: nobody is there; the platform is calm.", REF_P)

out["sign7"] = sign(
    "the entrance of a small Korean-language school in Seoul on a clear spring morning, seen straight on. The building is warm red-brown brick-coloured plain felt with white window frames. Under the signboard: three wide, pale stone steps lead to a double door with plain glass panes; inside, softly out of focus, a bright classroom with plain wooden desks. One blossom branch reaches in from the upper right corner.",
    "a thin plain white felt frame around a deep navy felt board.",
    "clear, warm spring morning light from the upper left.",
    "SCENE: nobody is there yet; the door stands a little open.", REF_P)

# 글자 하나를 바꾸면 같은 가게의 진열창이 통째로 바뀐다(공 → 곰 → 금 → 감 → 강). 가게와 구도는 그대로 두고 유리 안만 다르다
WINDOW = {
    "win-ball": "a sports shop: on two plain wooden shelves stand exactly three large balls made of smooth felted wool: one orange basketball with thin dark seams, one plain white volleyball and one plain brown rugby ball.",
    "win-bear": "one big, calm, life-size brown bear made of needle-felted wool sits right behind the glass and looks out at the street. It is a real, grown-up bear with natural proportions, a broad head, small round ears and small, plain, glossy black eyes: not a teddy bear, not a toy, no clothes, no ribbon.",
    "win-gold": "a jeweller's display: on a plain stand covered with deep navy felt lies one neat, large pyramid of six plain, smooth gold bars, shining softly in a small warm spotlight, and beside it stands one small, solid, plain golden pig.",
    "win-gam": "a greengrocer's display: three shallow, plain wooden crates on a slanted stand, filled with large, ripe, deep-orange persimmons, every one with its small green leaf cap.",
    "win-river": "behind the glass there is no shop at all: the window looks straight out onto the wide Han River in Seoul at sunset, shining water across the whole lower half of the window, one long low bridge and the far, soft skyline of the city above it.",
}
for name, inside in WINDOW.items():
    out[name] = "\n\n".join([
        HEAD.format(shape=P23),
        f"PLACE: the first attached image is a small shop front in our app. Make exactly the same picture again: the same camera, the same framing, the same grey tiled roof, the same wall, the same empty midnight-navy signboard with its honey-brown frame in exactly the same place and size, and the same honey-brown wooden window frame below it. ONE change only: the window glass is now perfectly clear and you can see what is behind it. Behind the glass: {inside}\nThe signboard stays completely EMPTY and perfectly plain: no writing, no marks.\nLIGHT: the same soft, warm evening light as in the first attached image; a warm light inside the window makes everything behind the glass bright and easy to recognise.\nLAYOUT: the empty signboard fills from about 40% to 54% of the image height and from about 10% to 90% of the image width, exactly centred; the window begins at about 62% of the image height, and everything behind the glass stands large and clear between 66% and 92% of the image height.",
        "There is NO mascot, no person and no face anywhere in this image" + (" except the calm face of the bear." if name == "win-bear" else "."),
        "Attached images in order: (1) the shop front to make again as described above, (2) another still from our app — match ONLY its needle-felt craft.", TAIL])

# 튜터 고르기: 노야와 유주가 한 장면에 나란히 앉아 있고, 왼쪽이나 오른쪽을 눌러 고른다
out["tutors"] = "\n\n".join([
    HEAD.format(shape=P23),
    "PLACE: the wide, pale stone front steps of a small tea and coffee house in a quiet Seoul back street in the evening, seen straight on at the eye level of two small neighbours who sit there. Behind them, softly out of focus: one wide, warm, golden, plain shop window and a dark wooden door; blue evening light around it.",
    """SCENE: two old neighbours of this street sit side by side on the same step with a clear, empty space of wall and window between them, and both look straight into the camera.
ON THE LEFT, NOYA sits upright like a calm, elegant director who has seen every sign in this street; its cream tail tip lies on the edge of the step. One small, plain, white espresso cup stands beside it.
ON THE RIGHT, YUZU sits snugly, its hood tilted a little to one side; one small, plain, round ceramic teacup with a soft curl of white wool steam stands beside it.""",
    "LIGHT: soft blue evening light from the front, warm golden light from the window behind them draws a thin, warm line along their outlines, so that the dark velvet of NOYA is clearly separated from the background. Calm, quiet, cinematic.",
    "LAYOUT: both are large in the picture, each about 36% of the image width, NOYA centred at about 27% and YUZU centred at about 73% of the image width, both standing on the same step line at about 66% of the image height; NOYA reaches up to about 26%, YUZU to about 32%. Keep the bottom 28% calm (plain stone steps): text sits there. Keep the top 20% calm.",
    NOYA + "\n" + YUZU + "\n" + NO_FACE, "There is NO other character, no person and no animal anywhere in this image.",
    "Attached images in order: (1) five characters, left to right MONGLE, SOLIO, NOYA, YUZU, BITO: copy ONLY NOYA and YUZU from it, exactly, never the plain backgrounds, (2) NOYA from four sides, (3) YUZU from four sides, (4) a still from our app: match ONLY its light and its miniature craft for the place around them.", TAIL_F])

# 내 이름 간판: 서울 밤하늘 아래 지붕 위의 긴 빈 간판. 배운 글자부터 불이 켜진다(인물 없음, 나눠 보내는 그림)
out["namesign"] = "\n\n".join([
    HEAD.format(shape="a vertical 4:5 picture"),
    "PLACE: the flat roof of a low old building on a hill in Seoul at blue hour, just after sunset. Behind it, the whole city in soft focus: layered dark hills, thousands of tiny warm window lights, and the slender N Seoul Tower standing on its hill a little right of the centre, its tip glowing.",
    """SCENE: ONE very large, long, horizontal roof sign stands on a simple dark steel frame on the roof, seen exactly straight on, parallel to the camera. The sign is a plain, deep black-navy felt panel with a thin warm brass edge. The panel is COMPLETELY BLANK: no letters, no marks, no logo, no pattern, no bulbs on its surface. A row of six small, plain, dark gooseneck lamps along the top edge throws a soft warm light down onto the empty panel.
Below the sign: the plain concrete edge of the roof, a few small plant pots and one folded chair, in shadow.""",
    "LIGHT: deep blue dusk, cool and cinematic, with the warm lamp light on the panel and the warm window lights of the city far below. Grown-up, quiet, like the last shot of a film.",
    "LAYOUT: the panel is the hero. Its outer edge runs from about 6% to 94% of the image width and from about 37% to 60% of the image height. The sky with the tower fills the top 37%. Keep the bottom 22% dark and calm: text sits there.",
    "There is NO character, no person, no animal and no toy anywhere in this image.",
    "The attached image is a still from our app: match ONLY its needle-felt craft and light.", TAIL])

KEEP_ROOF = SAME.format(keep="Keep the flat roof, the low wall, the plant pots, the folded chair, the six lamps, the blue-hour city with the N Seoul Tower and the long sign on its dark frame. The sign stays completely EMPTY and perfectly plain: no writing, no marks.")
out["namesign1"] = "\n\n".join([
    HEAD.format(shape="a vertical 4:5 picture"), KEEP_ROOF,
    "ONE thing is added: MONGLE stands on the roof floor below the sign, in the middle between the plant pots and the chair, facing the camera, calm and a little proud, as if someone took its photo there. Its small, plain, honey-brown felt suitcase stands close beside it. Both stand firmly on the floor with a soft, natural shadow under them, lit from above by the warm lamps of the sign and from the sides by the blue evening light, exactly like the pots and the chair.",
    "LAYOUT: MONGLE is about 13% of the image height and stands with its hem at about 78% of the image height; nothing of it or the suitcase covers the sign. Keep the bottom 19% dark and calm: text sits there.",
    MONGLE, "Attached images in order: (1) the picture to make again, (2) MONGLE from the front, (3) MONGLE from four sides: copy its body, wool, hem, stitch and eyes exactly, never the plain studio backgrounds.", TAIL])
out["namesign7"] = "\n\n".join([
    HEAD.format(shape="a vertical 4:5 picture"), KEEP_ROOF,
    """ONE thing is added: five friends stand on the roof floor below the sign and look into the camera, as if someone took a group photo of them there. From left to right, with a little air between them and at slightly different depths, not in a stiff row: NOYA sits upright in front of the plant pots, its tail around its body; YUZU stands beside it; MONGLE stands in the middle, a little nearer to the camera; BITO stands on its right and raises one gloved hand in a small hello; SOLIO floats beside the folded chair, a little above the floor, with a soft, round shadow on the floor below it.
All five are really there: the warm lamps of the sign light them from above, the blue evening light from the sides, and every one has a soft, natural shadow on the floor, exactly like the pots and the chair. A thin, warm line of light separates the dark bodies of NOYA and SOLIO from the wall behind them.""",
    "LAYOUT: the group fills from about 8% to 92% of the image width. MONGLE is about 13% of the image height, SOLIO a little smaller, NOYA about 17%, YUZU about 15%, BITO about 14%; their feet stand between about 75% and 79% of the image height; nothing of them covers the sign. Keep the bottom 19% dark and calm: text sits there.",
    MONGLE + "\n" + SOLIO + "\n" + NOYA + "\n" + YUZU + "\n" + BITO + "\n" + NO_FACE,
    "Attached images in order: (1) the picture to make again, (2) the five characters, left to right MONGLE, SOLIO, NOYA, YUZU, BITO: copy each one exactly, never the plain studio backgrounds.", TAIL_F])

# 친구들의 얼굴 사진: 문자와 튜터의 말 옆에 46px로 놓인다. 작아도 누구인지 보이게 저마다 다른 빛깔의 자리에서 가까이 찍는다
def face(who, look, place, light):
    return "\n\n".join([HEAD.format(shape="a square 1:1 picture"),
        f"SCENE: a close portrait photo, like the profile picture a friend would choose for a messenger app. Only ONE character is in the picture. {look} The picture must still be clear when it is shown as small as a fingernail: one big, simple shape in front of one calm, softly blurred background colour.\nBACKGROUND: {place}\nLIGHT: {light}",
        "LAYOUT: the character fills about 80% of the picture height and is cut off by the bottom edge of the picture; both eyes lie a little above the middle of the picture and look straight into the camera; a narrow strip of background is free on the left, on the right and above. Nothing else is in the picture.",
        who, NO_FACE, "Attached images in order: (1) five characters, left to right MONGLE, SOLIO, NOYA, YUZU, BITO, (2) the same character that is described above, close up. Copy ONLY this one character, exactly, never the plain backgrounds.", TAIL_F])
out["face-mongle"] = face(MONGLE, "MONGLE faces the camera, bright and curious, as if it had just said hello.", "a wide river in a big city just after sunset, far away and completely blurred: one deep, calm blue with a few soft, warm lights.", "soft evening light from the left, a thin, warm line of light along the wool.")
out["face-solio"] = face(SOLIO, "SOLIO floats calmly and faces the camera; because it is a sphere, it fills about 66% of the picture height, is complete and is not cut off.", "a bright, plain, pale cream wall in a quiet library with one soft strip of morning sunlight, completely blurred.", "clear, soft morning light from the left; a gentle satin highlight on the upper left of the sphere; the sphere is clearly darker than everything around it.")
out["face-noya"] = face(NOYA, "NOYA tilts its head a little and looks at the camera with half-closed eyes, relaxed and amused.", "the golden, warm, completely blurred window of a small coffee house in the evening.", "warm light from the window behind draws a bright, thin line along the ears and the back; soft, cool light from the front shows the dark blue velvet.")
out["face-yuzu"] = face(YUZU, "YUZU faces the camera with its hood tilted a tiny bit to one side, calm and friendly.", "a plain, deep pine-green wall in a quiet tea house, completely blurred, with one soft patch of late afternoon sunlight.", "warm, late afternoon sunlight from the left on the yellow knit; the inside of the hood stays deep and dark.")
out["face-bito"] = face(BITO, "BITO faces the camera and raises one gloved hand next to its helmet in a small hello.", "the evening sky seen from a high viewing deck, completely blurred: one soft, warm peach-orange colour.", "warm, low sunlight from the right on the blue suit; the two ice-blue screen eyes are the brightest thing on the dark visor.")

def close(place, light, layout, refs=REF_P, shape=P23, who=NO_MONGLE):
    """가까이 본 물건이나 안쪽 자리: 빈 판의 자리를 저마다 적는다."""
    return "\n\n".join([HEAD.format(shape=shape), f"PLACE: {place}\nLIGHT: {light}\nLAYOUT: {layout} The app will lay felt words on the empty surface, so keep it perfectly plain: no lines, no writing, no marks.", who, refs, TAIL])


# ── Day 2 서울: 버스, 터미널, 공항, 편의점 ──
out["bus"] = close(
    "a wide main road in the centre of Seoul early in the morning. A plain blue Seoul city bus made of felt has just stopped and faces the camera perfectly straight on; only its upper front is in the picture: the wide windscreen, two plain mirrors, and above the windscreen one long, wide destination board that fills the whole width of the bus: a matte black felt panel with a thin dark-grey edge, completely EMPTY. Behind the glass the driver's seat is empty. Softly out of focus behind the bus: plane trees and low city buildings.",
    "clear, fresh morning light from the upper left, calm long shadows.",
    "the empty black destination board fills from about 16% to 34% of the image height and from about 10% to 90% of the image width, exactly centred and parallel to the camera; the windscreen fills the space below it down to about 72%; keep the bottom 26% calm (the plain blue front of the bus and the road) — buttons sit there.")
out["busticket"] = close(
    "a wooden bench in a quiet intercity bus terminal in Seoul, seen from straight above. In the middle of the bench lies ONE large travel ticket made of smooth cream felt, so clearly a ticket that nobody could take it for a sign or a card: a wide, flat rectangle with softly rounded corners, parallel to the picture's edges. A straight vertical row of small stitched dashes divides it into a wide main part on the left and a narrow tear-off stub on the right; at the upper and at the lower end of this stitched row the edge of the ticket has one small half-round notch. Along the upper edge of the main part runs one plain dark-blue band. On the stub there is only a simple block of plain, straight, dark vertical stitches of different widths, like a barcode without any numbers. The main part is completely EMPTY. Beside the ticket, partly outside the picture: the corner of a dark-green canvas travel bag and two plain brass coins. Nothing else.",
    "soft morning light from a tall window on the left, gentle shadows of the window bars across the bench.",
    "the whole ticket fills from about 20% to 48% of the image height and from about 5% to 95% of the image width, exactly centred; its empty main part reaches from about 5% to 76% of the image width and the stub from about 76% to 95%; keep the bottom 40% calm (plain warm wooden slats).")
out["gates"] = close(
    "the platform of an intercity bus terminal in Seoul in the early morning, seen perfectly straight on from the waiting side. Four plain coaches stand side by side with their fronts towards us, softly out of focus. In front of them, from the long, plain concrete beam of the platform roof, hang exactly FOUR identical signboards in one straight row at the same height, one before each coach: deep navy felt panels with a thin white edge, each completely EMPTY.",
    "cool, clean platform light on the signboards, pale gold sunrise behind the coaches.",
    "the four empty signboards stand in one row between about 22% and 34% of the image height; each is about 20% of the image width; their centres lie at about 14%, 38%, 62% and 86% of the image width, all the same size and evenly spaced; keep the bottom 40% calm (plain grey platform floor).")
out["flights"] = close(
    "the departure hall of Incheon airport at sunrise, seen straight on. High on the wall hangs ONE very large, matte black felt departure board with a thin dark-grey frame. It is divided by three thin, straight, dark-grey lines into exactly FOUR wide, equally tall, completely EMPTY rows. Under the board a wall of tall windows; behind the glass, softly out of focus, one plain white aeroplane stands on the runway before a glowing orange sky.",
    "dim, quiet hall, the warm sunrise behind the windows.",
    "the empty black board fills from about 11% to 53% of the image height and from about 5% to 95% of the image width, exactly centred and parallel to the camera, with four rows of equal height; the windows with the aeroplane fill from about 57% to 76%; keep the bottom 22% dark and calm (polished plain floor).")
out["cola"] = close(
    "the window counter of a small convenience store in Seoul late in the evening, seen straight on. In the middle stands ONE big, plain, deep-red drink can made of smooth felt, very close to the camera; around its middle runs one wide, plain cream band that is completely EMPTY. Beside it, softly out of focus, one plain glass with ice cubes of pale felt. Behind the window: the blurred warm and red lights of a Seoul side street at night.",
    "warm store light from above, blue night outside.",
    "the can is about 74% of the image width and reaches from about 6% to 66% of the image height, exactly centred; its empty cream band fills from about 22% to 44% of the image height and looks almost flat to the camera; keep the bottom 30% calm (plain wooden counter).")

# ── 한 글자를 바꾸면 그림이 바뀌는 미술관: 빈 액자 하나와 빈 이름판, 그리고 액자에 걸릴 그림들 ──
out["gallery"] = close(
    "one wall of a small, quiet art museum at night, seen perfectly straight on. The wall is plain, deep charcoal-green wool felt. On it hangs ONE large, wide picture frame of dark walnut felt with a thin brass inner edge; inside the frame there is only one flat, plain, pale-grey felt surface (no picture yet). A slim brass picture lamp sits on the top edge of the frame. Directly below the frame hangs ONE wide nameplate: a plain midnight-navy felt panel with a thin brass edge, completely EMPTY.",
    "the dark, calm room is lit only by the picture lamp: warm light on the frame and the nameplate.",
    "the pale-grey inside of the frame fills from about 12% to 50% of the image height and from about 9% to 91% of the image width, exactly centred and parallel to the camera; the empty navy nameplate fills from about 59% to 74% of the image height and from about 22% to 78% of the image width, exactly centred; the rest is plain dark wall. Nothing stands on the floor.")

def art(what, light):
    return "\n\n".join([HEAD.format(shape="landscape 3:2"), f"SUBJECT: {what}\nThe subject is large, simple and can be recognised in one second even when the picture is very small. The picture has no frame and fills the whole image to its edges.\nLIGHT: {light}", "There is NO person, no character and no face of any mascot in this image.", "The attached image is a still from our app: match ONLY its needle-felt craft, wool textures and macro lens; do not copy its place.", TAIL])

out["art-snow"] = art("deep, fresh, smooth snow covers everything: one small, old Korean house with a tiled roof stands half buried in the snow before a dark pine wood; its one window is lit. No falling snowflakes.", "cold blue early-morning light with one warm window.")
out["art-door"] = art("one big, old, closed double door of dark wood with two heavy plain iron handles, in a wall of plain grey stone, seen perfectly straight on; the door fills most of the picture.", "soft late-afternoon light from the left, one lantern beside the door is lit.")
out["art-water"] = art("a broad, clear mountain stream rushes towards us over large smooth stones; blue and white water made of combed wool fills almost the whole picture.", "bright, fresh daylight.")
out["art-fire"] = art("one large campfire burns on dark ground at night; tall flames of orange, red and yellow wool fill the middle of the picture.", "deep night, lit only by the fire.")
out["art-sun"] = art("one huge, plain, glowing orange sun rises out of a calm, dark-blue sea, exactly in the middle of the picture.", "sunrise, the whole sky glows softly in orange and rose.")
out["art-ship"] = art("one large white passenger ship with a red funnel sails on a calm, dark-blue sea, seen from the side; it fills most of the width.", "clear late-afternoon light.")
out["art-bird"] = art("one big white heron stands in shallow water in profile, very large in the picture, calm and elegant, with natural proportions.", "soft, pale morning light, plain blue-grey background.")
out["art-dog"] = art("one large, calm, sand-coloured dog with natural proportions sits on a beach and looks out to the sea, seen from the side; a real, grown-up dog, not a toy, no collar.", "warm evening light.")
out["art-house"] = art("one single old Korean house with a wide, curved, grey tiled roof stands alone on a green hill; all its windows are lit.", "dusk, deep blue sky.")
out["art-bags"] = art("a high stack of plain travel bags, one big suitcase, boxes tied with string and a rolled blanket stands before a wooden door, ready for a long move.", "soft morning light from the left.")
out["art-sleep"] = art("one big brown bear made of wool lies fast asleep on its side under a thick, plain, dark-blue blanket, eyes closed, seen from close by; natural proportions, not a toy.", "dim, quiet night light from a window.")
out["art-night"] = art("a narrow, empty street between low old houses late at night; one single street lamp is lit and throws a round pool of light on the pavement, the sky is deep dark blue with one slim crescent moon.", "deep night, one lamp.")
out["art-grass"] = art("tall, fresh green grass bends in the wind; long blades of green wool fill the whole picture from edge to edge, a low hill behind them.", "bright, clear summer daylight.")
out["art-horn"] = art("the head of one big wild mountain sheep with two very large, curled, ribbed horns, seen from the front in front of bare brown mountains; calm, natural proportions, plain glossy black eyes.", "golden evening light.")
out["art-honey"] = art("one large, plain glass-like jar full of golden honey stands on a wooden table; a wooden honey spoon above it lets a thick, golden thread of honey run down.", "warm morning light that shines through the honey.")

# ── Day 3 호텔: 택시, 카페 ──
out["taxi"] = close(
    "a wet Seoul street in the blue evening, seen from just above the roof of a plain, deep-orange felt taxi that faces the camera straight on; only its roof, the top of the windscreen and the empty front seats are in the picture. On the roof stands ONE big, wide roof light: a softly glowing, plain, warm-white felt panel with rounded corners and a thin dark edge, completely EMPTY. Behind it, softly out of focus: the blurred, large lights of shops and cars.",
    "blue evening, the roof light glows softly from inside, warm street lights behind.",
    "the empty glowing panel of the roof light fills from about 22% to 40% of the image height and from about 17% to 83% of the image width, exactly centred and parallel to the camera; the orange roof and the windscreen fill the space below it; keep the bottom 26% calm and dark.")
out["cafe"] = sign(
    "the front of a small, elegant café on a quiet Seoul corner in the early morning, seen straight on. The front is plain dark-green felt with slim wooden window frames. Under the signboard: a wide window; behind the glass, on a plain counter, a simple brass coffee machine and three plain white cups, softly lit. On the right a narrow glass door stands open. In front of the window one small round table with two chairs.",
    "a thin plain brass-coloured felt frame around a warm cream felt board.",
    "low golden morning sun from the left, long soft shadows on the pavement.",
    "SCENE: nobody is there; a soft curl of steam rises from one cup on the table.", REF_P)

# ── Day 4 김밥: 피자, 텔레비전, 벽 메뉴판, 공연 표, 샴푸 ──
out["pizza"] = close(
    "a low wooden table in a small Seoul flat in the evening, seen from straight above. In the middle lies ONE big, closed, square delivery box made of smooth, plain, warm-cream felt with a thin dark-red edge; its lid is completely EMPTY. Around it, only at the edges of the picture: one slice of felt pizza on a plain plate and the corner of a dark-blue cushion.",
    "warm lamp light from the upper left, soft evening shadows.",
    "the empty lid of the box fills from about 12% to 60% of the image height and from about 9% to 91% of the image width, parallel to the picture's edges; keep the bottom 34% calm (plain dark wood).")
out["tv"] = close(
    "a small living room in Seoul late at night, seen straight on. On a low, plain wooden cabinet stands ONE large, flat television; its screen shows only one plain, deep plum-red felt title card from edge to edge, completely EMPTY. On the left a slim floor lamp, on the right a window with the dark city and a far, small, lit N Seoul Tower. In front, softly out of focus at the bottom edge, the plain back of a dark-green sofa.",
    "dark, cosy room, the screen glows softly, one warm lamp.",
    "the empty screen fills from about 18% to 48% of the image height and from about 8% to 92% of the image width, exactly centred and parallel to the camera; keep the bottom 32% dark and calm.")
out["menu4"] = close(
    "the inside wall of a small gimbap diner in Seoul at noon, seen perfectly straight on. On the plain, warm-white tiled-free plaster wall hang exactly FOUR wide, identical wooden menu boards, one below the other, with small even gaps between them: plain dark chocolate-brown felt panels with thin honey-brown wooden frames, each completely EMPTY. Below them a plain wooden counter with one steel bowl and one pair of chopsticks.",
    "bright, friendly midday light from the left.",
    "the four empty boards together fill from about 10% to 58% of the image height; each is about 84% of the image width and about 10% of the image height, all the same size and exactly centred; keep the bottom 34% calm (plain wooden counter).")
out["ticket"] = close(
    "the evening of a big concert in Seoul: ONE large concert ticket made of smooth, plain, deep-violet felt with one thin silver line along each short side stands upright on a black ledge and faces the camera perfectly straight on; it is completely EMPTY. Far behind it, softly out of focus: a dark stage with three wide, calm beams of violet and white light.",
    "dark hall, the ticket is clearly lit from the front, the beams glow behind it.",
    "the empty ticket fills from about 22% to 47% of the image height and from about 8% to 92% of the image width, exactly centred; keep the bottom 36% black and calm.")
out["shampoo"] = close(
    "the shelf of a small, quiet hotel bathroom in Seoul in the morning, seen straight on. In the middle stands ONE big, wide bottle made of smooth, plain, sage-green felt with a simple dark pump; on its front it has one wide, plain cream label, completely EMPTY. Beside it a folded white towel and one small green branch in a plain glass. Behind them a plain, pale stone wall.",
    "soft, clean morning light from the left.",
    "the bottle is about 72% of the image width and reaches from about 5% to 68% of the image height, exactly centred; its empty cream label fills from about 30% to 52% of the image height and about 60% of the image width and faces the camera flat; keep the bottom 30% calm (plain pale stone shelf).")

# ── Day 5 · 7: 분식 수레, 안쪽 알림 ──
out["bunsik"] = sign(
    "a small street-food stall at a Seoul night market, seen straight on. The stall has a plain red canvas roof. Under the signboard: a wide steel pan full of thick, short, white rice cakes in a smooth, glossy-looking deep-red felt sauce, steam rising from it; beside the pan a stack of plain white plates. Two warm, plain, unlit-looking lanterns without any marks hang at the sides.",
    "a thin plain white felt frame around a deep red felt board.",
    "night, warm light from the stall, blurred market lights far behind.",
    "SCENE: nobody is there; a soft curl of white wool steam rises from the pan.", REF_P)

# ── Day 6 타워: 와이파이 카드, 화장실, 회사, 방 안 메뉴 ──
out["wifi"] = close(
    "the bedside table of a small, calm hotel room in Seoul at night, seen straight on. In the middle stands ONE wide, plain tent card of smooth cream felt, completely EMPTY, facing the camera perfectly straight on. Behind it on the left a small brass lamp with a plain white shade is lit; on the right lies a plain dark-grey telephone. Behind them a deep blue-grey wall and the edge of a white pillow.",
    "warm lamp light, quiet dark room.",
    "the empty card fills from about 22% to 47% of the image height and from about 9% to 91% of the image width, exactly centred; keep the bottom 36% calm (plain dark wooden table top).")
out["restroom"] = close(
    "a long, clean corridor in a Seoul subway station, seen straight on. From the ceiling hangs ONE long, wide signboard on two thin dark rods, facing the camera perfectly straight on: a plain, deep-blue felt panel with a thin white edge, completely EMPTY. The walls are plain, pale grey; far behind, softly out of focus, the corridor turns to the right where warm light falls on the floor.",
    "even, clean station light, the sign is softly lit from inside.",
    "the empty signboard fills from about 18% to 35% of the image height and from about 7% to 93% of the image width, exactly centred; keep the bottom 40% calm (plain pale floor).")
out["office"] = sign(
    "the entrance of a modern office building in Seoul at eight o'clock in the morning, seen straight on. The front is plain pale-grey stone and tall glass. Under the signboard: a wide glass revolving door and a bright, empty lobby with one plain desk and a tall green plant. Morning sky reflects in the glass above.",
    "a thin plain steel-grey felt frame around a dark graphite felt board.",
    "cool, clear morning light with one warm strip of sunlight across the door.",
    "SCENE: nobody is there yet; the lobby lights are on.", REF_P)
out["menucard"] = close(
    "the window table of a quiet hotel bar high above Seoul at night, seen straight on. On the table stands ONE tall, plain menu card of deep navy felt with a thin brass edge, facing the camera perfectly straight on. It is divided by three thin, straight brass lines into exactly FOUR wide, equally tall, completely EMPTY rows. Beside it one plain stemmed glass. Behind the window, softly out of focus: the dark city with large, blurred, warm lights.",
    "dark, elegant, the card is softly lit from above.",
    "the empty card fills from about 10% to 57% of the image height and from about 8% to 92% of the image width, exactly centred, with four rows of equal height; keep the bottom 32% dark and calm (plain table top).")

# ── Day 7 한국어: 편의점, 할인, 음악, 예약 ──
out["store"] = sign(
    "a small convenience store on a Seoul corner late at night, seen straight on. Its whole front is glass; inside it is very bright: plain shelves with simple, unmarked boxes and bottles and a drinks fridge. Under the signboard a sliding glass door. In front of the window one plain plastic table with two chairs. The wet street reflects the light.",
    "a thin plain white felt frame around a fresh green felt board.",
    "dark blue night, cold bright light from the store.",
    "SCENE: nobody is there; light rain has just stopped.", REF_P)
out["sale"] = close(
    "the big display window of a clothes shop in Seoul in the late afternoon, seen perfectly straight on. Across the window hangs ONE long, wide, plain, bright-red felt banner, completely EMPTY. Behind it, softly lit: three plain coats in navy, beige and dark green on a simple rail and one pair of plain brown shoes. The shop front around the window is plain black.",
    "warm shop light inside, soft daylight outside.",
    "the empty red banner fills from about 20% to 37% of the image height and from about 6% to 94% of the image width, exactly centred; the coats hang below it down to about 68%; keep the bottom 28% calm (plain grey pavement).")
out["sweater"] = close(
    "the display window of a small knitwear shop in a quiet Seoul street on a clear, cold winter afternoon, seen perfectly straight on. Across the top of the window runs ONE long, wide, plain, deep-plum felt signboard, completely EMPTY. Behind the glass, softly lit: three plain, thick, hand-knitted wool sweaters on a simple wooden rail, one cream, one rust-brown and one dark green, all with long sleeves and round necks, their knitted stitches clearly visible, and one neat stack of folded sweaters on a low wooden stool. The shop front around the window is plain dark wood. There are no coats and no other clothes.",
    "warm shop light inside, clear winter daylight outside.",
    "the empty plum signboard fills from about 20% to 36% of the image height and from about 7% to 93% of the image width, exactly centred; the sweaters hang below it down to about 68%; keep the bottom 28% calm (plain grey pavement).")
out["umbrella"] = close(
    "the front of a small umbrella shop in a Seoul back street on a rainy evening, seen perfectly straight on. Across the top of the shop window runs ONE long, wide, plain, dark slate-blue felt signboard, completely EMPTY. Behind the glass, softly lit: exactly three open umbrellas of plain felt, one mustard yellow, one brick red and one cream, standing side by side with their handles down, and one plain wooden stand with four closed umbrellas. The shop front around the window is plain dark wood. Fine soft rain, a calm wet pavement with a soft reflection of the window.",
    "warm light from the shop window, cool blue rainy evening outside.",
    "the empty slate-blue signboard fills from about 20% to 36% of the image height and from about 7% to 93% of the image width, exactly centred; the umbrellas stand below it down to about 68%; keep the bottom 28% calm (plain wet pavement).")
out["cheer"] = close(
    "the front of one block of seats in a big football stadium in Seoul on the evening of a match, one hour before it starts, seen perfectly straight on from the pitch. Over the low front wall of the stand hangs ONE long, wide, plain, deep-red felt banner, tied to the dark railing above it with a few short cream ropes, completely EMPTY. Behind the railing rows of plain dark-grey seats rise up into the soft dusk; over many of the seats lies a plain red or plain navy wool scarf, all laid out neatly for the supporters who will come. Nobody is there yet. Below the banner: a plain low wall and a calm strip of green felt grass.",
    "deep blue evening sky at the top, two warm-white floodlight beams fall softly across the stand from the upper corners.",
    "the empty banner fills from about 21% to 40% of the image height and from about 7% to 93% of the image width, exactly centred; keep the bottom 36% calm (the low wall and plain dark-green grass).")
out["music"] = close(
    "a quiet corner of a small music café in Seoul in the evening, seen straight on. On a plain wooden shelf stands ONE large, square record sleeve of smooth, plain, dark-teal felt, facing the camera perfectly straight on; it is completely EMPTY. In front of it on the right, softly out of focus, a simple record player with its arm; on the left a small lamp.",
    "warm, low evening light from the left.",
    "the empty record sleeve fills from about 8% to 56% of the image height and about 74% of the image width, exactly centred; keep the bottom 34% dark and calm (plain wooden shelf).")
out["reserve"] = close(
    "a table in a good Korean restaurant in Seoul in the early evening, seen straight on. On the plain dark wooden table stands ONE wide, low table sign of smooth, plain cream felt with a thin brass edge, completely EMPTY, facing the camera perfectly straight on. Behind it, softly out of focus: two plain white plates, two pairs of chopsticks and a window with the last daylight over tiled roofs.",
    "soft, warm candle-like light from the right, blue dusk in the window.",
    "the empty table sign fills from about 24% to 47% of the image height and from about 9% to 91% of the image width, exactly centred; keep the bottom 36% calm (plain dark table).")

# 휴지 실험의 빈 자리: 휴지는 앱이 따로 얹어 흔든다
out["puffbg"] = close(
    "a plain, dark, warm-grey wall in a small workshop, seen perfectly straight on. Across the upper part of the picture runs ONE thin, straight, horizontal rod of dark walnut felt from the left edge to the right edge. In the middle of the rod sits ONE single, plain, pale-wood clothes peg that points straight down; it holds NOTHING, there is only empty wall below it.",
    "one soft, warm spotlight from the upper left makes a calm, round pool of light on the empty wall under the peg; the edges of the picture are dark.",
    "the rod lies at about 14% of the image height; the peg hangs exactly in the middle of the image width and reaches down to about 20% of the image height; the wall below it is completely empty and plain down to the bottom edge.")

if __name__ == "__main__":
    for k, v in out.items():
        (HERE / f"{k}.txt").write_text(v + "\n", encoding="utf-8", newline="\n")
    print(len(out), "장:", " ".join(out))
