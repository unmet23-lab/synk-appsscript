# M62 「집에 가고 싶어」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 눈물),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(안경 · 둥근 구멍 · 게르 지붕 고리 없음), 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26),
# 친구는 뿌리 그림(판/친구뿌리_*.png) 하나를 모든 칸 얼굴 · 옷 참고로. 「한입만」 룸메이트(검은 머리 · 박하색 잠옷)와 다른 사람으로 보이게 갈색 머리 · 귀리색 스웨터.
# 참고 그림 차례: 친구 뿌리 → 몽글 정본(참고/몽글.jpg — docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로).
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
LIB = """WORLD (same in every library panel): a quiet Korean university library reading room late at night, all needle-felt. A long warm honey-wood felt reading table with a low wooden divider down its middle, two small brass desk lamps with soft cone-shaped green felt shades casting warm pools of light, tall dark wooden shelves of felt books in muted colours fading into the dim background, a tall dark window with deep blue night on one side. On the table in front of Mongle: a tall stack of four thick felt textbooks in muted blue, brown and green, and one big open felt book lying flat. Plain blank pages and plain blank book spines only.
"""
STEPPE = """WORLD (this panel only): the Mongolian countryside in winter, all needle-felt. A wide snowy plain of soft white wool under a pale clear blue sky, low gentle hills far away, morning sun. One traditional white felt ger with a bright orange-red painted wooden door and a low dome roof seen from the side (no roof opening visible). Thin fresh snow on the ground.
"""
GER = """WORLD (this panel only): the inside of a cosy Mongolian ger in winter, all needle-felt, seen at floor level. A thick colourful felt rug in red, orange and deep blue with simple large leaf and wave shapes (no spirals, no circles), a small black iron stove glowing warm orange behind its little door, a low painted wooden chest in orange with simple large leaf shapes behind (no spirals, no circles), a soft cream felt wall curving behind. The camera looks only along the floor and the lower wall; the roof is not visible.
"""
CHARS = """CHARACTERS (keep identical in every panel they appear in):
- THE FRIEND: the needle-felted Korean young man (early twenties) in the friend reference image — keep his round friendly face, black bead eyes, soft dark-brown eyebrows, small rounded nose, rosy cheeks, short soft tousled dark-brown wool hair with a light fringe, and his chunky oatmeal-cream felt knit sweater with a white felt shirt collar showing at the neck EXACTLY. No glasses, no hat. He has real little felt arms and hands. His face stays clearly visible.
- MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round. It wears nothing.
LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus background) — titles will be added there later.
"""
TAIL = """
Only the characters named in this panel, nobody else. Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (no writing on the books, the ticket, the shelves, the window, the door or the walls). No real brand, no logos, no flags. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no glasses, no round holes, no barcodes, no lattice). No steam and no smoke. Keep open bead eyes plain glossy black with no whites."""
FR = "the friend reference (his face, hair, sweater and build)"
MG = "the mascot reference (body shape, wool, hem stitch and bead eyes only)"

ROOT = HEAD + """
THE FRIEND (this image defines him for every later panel): a needle-felted Korean young man in his early twenties, a university student. Round friendly face, black bead eyes with no whites, soft dark-brown eyebrows, small rounded nose, rosy cheeks, short soft tousled dark-brown wool hair with a light fringe, a chunky oatmeal-cream felt knit sweater with a white felt shirt collar showing at the neck. No glasses, no hat, no jewellery. He has real little felt arms and hands.

SCENE: A single portrait of THE FRIEND alone, from the chest up, face large and frontal in the centre, eyes open, a calm friendly small smile, sitting at a warm honey-wood felt library table at night, a small brass desk lamp with a green felt cone shade glowing softly beside him, tall dark felt bookshelves softly out of focus behind. Keep the top 22% of the image calm and plain (out-of-focus shelves).
""" + TAIL

PANELS = {
  "h1": (f"Attached images in order: (1) {FR}, (2) {MG}.", LIB,
    """WIDE shot at EYE LEVEL from the end of the long reading table, the whole table and both characters: on the LEFT, MONGLE lies squashed flat and wide over the big open book on top of the tall textbook stack, like a soft melted pudding, completely exhausted — its glossy black bead eyes half-closed under heavy drooping felt lids, a small tired felt mouth (its feeling has changed: exhaustion). On the RIGHT side of the table, across the low divider, THE FRIEND sits reading his own open book, head down, pen in hand, not looking at Mongle. Warm lamp light pools on the table; the rest of the room is dim and quiet."""),
  "h2": (f"Attached images in order: (1) {MG}.", LIB,
    """CLOSE-UP at TABLE LEVEL from the front-left, the edge of the open book soft in the foreground: MONGLE lies squashed flat and wide over the open felt book like a soft melted pudding, its scalloped hem spread over the pages, exhausted — its glossy black bead eyes half-closed and drooping under heavy felt lids, a small tired sighing felt mouth, one tiny felt sweat drop on its side (its feeling has changed: exhaustion). Behind it the warm lamp glow and dark shelves, softly out of focus. The friend is NOT in this panel."""),
  "h3": (f"Attached images in order: (1) {FR}.", LIB,
    """CLOSE shot from a slightly HIGH angle across the low divider: THE FRIEND has just lifted his head from his book and looks toward the left edge of the frame (toward Mongle, who is out of frame), deeply moved — his eyes welling up, with small matte felt teardrops in the corners (stitched wool, not glossy water), eyebrows tilted up in the middle, lips pressed and wobbling, holding his pen loosely. The green lamp shade glows beside him. MONGLE is not in this panel."""),
  "h4": (f"Attached images in order: (1) {FR}, (2) {MG}.", LIB,
    """WIDE shot from HIGH ABOVE looking down at the table: THE FRIEND has come around to Mongle's side of the table and hugs the squashed-flat MONGLE tightly with both arms around its soft body, his cheek pressed on top of its dome, eyes squeezed shut, felt tears streaming, sobbing. MONGLE, squeezed in his arms on the open book, has wide round glossy bead eyes and a felt sweat drop — puzzled, not sad (its feeling has changed: confusion). The textbook stack is knocked a little crooked, a few felt pencils scattered."""),
  "h5": (f"Attached images in order: (1) {FR}.", LIB,
    """EXTREME CLOSE-UP at TABLE LEVEL straight on: in the sharp foreground, THE FRIEND's little felt hand holds out a plane ticket toward the camera, just above the open book — a plain cream felt boarding-pass-shaped ticket with one small navy felt airplane silhouette stitched on its left side, completely blank otherwise (no letters, no numbers, no codes, no barcode). Behind the ticket, a little out of focus, THE FRIEND's face: determined and teary, eyebrows pushed together, felt tears on his cheeks, mouth open as if shouting a brave decision. MONGLE is not in this panel."""),
  "h6": (f"Attached images in order: (1) {MG}, (2) the ticket panel (copy the plain cream felt ticket with the small navy airplane exactly).", LIB,
    """CLOSE-UP straight on at MONGLE's eye level: MONGLE still lies squashed flat and wide over the open felt book, and the plain cream felt plane ticket with the small navy airplane lies on the book right in front of it. Mongle stares straight at the camera with a flat deadpan face — its glossy black bead eyes half-lidded and unimpressed under straight felt lids, a tiny flat straight felt mouth (its feeling has changed: deadpan). Mongle sits in the LOWER-LEFT half of the frame; the UPPER-RIGHT part of the frame is calm, dim, out-of-focus shelves (space for a picture inset later)."""),
  "h6b": ("No attached images.", "",
    """A tiny cosy Seoul studio room at night, all needle-felt, nobody in it: a narrow single bed against the wall with a soft lilac felt blanket and one fluffy cream felt pillow, a small bedside table with a warm little lamp, a small window with deep blue night and soft city glow outside (no signs, no text). The bed fills the middle of the image, seen from the front at a slight high angle, very inviting and soft. Centre the bed so a square crop from the middle still shows the whole bed and pillow."""),
  "h7": (f"Attached images in order: (1) {FR}, (2) the ticket panel (copy the plain cream felt ticket with the small navy airplane exactly).", LIB,
    """CLOSE shot from a slightly LOW angle on THE FRIEND: he freezes in awkward realisation — mid-sob, one felt tear stopped halfway down his rosy cheek, his mouth a small round open 'oh', eyebrows raised, a strong pink blush of embarrassment, and in one hand he still holds the plain cream felt plane ticket up limply, drooping. Behind him, the dark shelves softly out of focus. MONGLE is not in this panel."""),
  "h8": (f"Attached images in order: (1) {MG}, (2) the ticket panel (copy the plain cream felt ticket with the small navy airplane exactly).", LIB,
    """CLOSE shot from the SIDE at table level, warm lamp light from behind: MONGLE has puffed back up into its normal soft round dome and sits on the open felt book, gazing down at the plain cream felt plane ticket lying in front of it. Its glossy black bead eyes are wet and shining with small felt teardrops in the corners, a small soft wobbly smile, a gentle pink blush (its feeling has changed: tender homesickness). The friend is NOT in this panel."""),
  "h9": (f"Attached images in order: (1) {MG}.", STEPPE,
    """WIDE shot at LOW angle from the snow: MONGLE bounces happily in the snow right in front of the orange-red door of the white ger, a small puff of snow kicked up under its hem, the wide snowy plain and the pale blue sky around it. Mongle's eyes are curved into happy upside-down arcs, a big open joyful felt smile, soft pink blush (its feeling has changed: joy). Nobody else is in this panel."""),
  "h10": (f"Attached images in order: (1) {MG}.", GER,
    """CLOSE shot at FLOOR level: MONGLE lies cosily on the thick colourful felt rug beside the small glowing black iron stove, keeping the normal squat dome proportions of the mascot reference (about as tall as it is wide, not spread out), drowsy — its glossy black bead eyes half-closed under sleepy felt lids, a tiny sleepy wistful pout (its feeling has changed: sleepy longing). Warm orange stove light on its coral wool. Mongle sits in the LOWER part of the frame; the UPPER-RIGHT part is calm cream felt wall (space for a picture inset later). Nobody else is in this panel. The image must be a tall vertical portrait 9:16 (like a phone screen), not square."""),
}

# v2(장면 심사 v1 「넘김 · 볼 이유 2」 — 두 인물을 한 화면에, 표를 내밀자 몽글이 밀어내게, 표 행선지가 그림으로 보이게):
# 표는 「비행기 + 작은 흰 펠트 게르」 두 모양을 수놓은 크림 펠트 표로 바꾼다. h6 · h7 · h8은 앞 판을 그대로 베끼고 표에 게르만 더한다.
TICKET = "a plain cream felt boarding-pass-shaped plane ticket with exactly two small stitched felt shapes on it, side by side: a navy felt airplane silhouette on the left and a small white felt ger (a round Mongolian felt tent with a low dome roof and a tiny orange door) on the right. Nothing else on the ticket: no letters, no numbers, no codes, no barcode"
EDIT = "COPY the first attached image EXACTLY — the same composition, camera angle, framing, characters, pose, facial expression, light and colours. CHANGE ONLY the plane ticket: it becomes {t}. Keep its size, position and angle the same as before."
PANELS.update({
  "h5n": (f"Attached images in order: (1) {FR}, (2) {MG}, (3) the earlier ticket panel (for the ticket's cream felt and the navy airplane only).", LIB,
    f"""MEDIUM TWO-SHOT from the SIDE at table height, across the long reading table with the low wooden divider in the middle: on the LEFT, MONGLE lies squashed flat and wide over the open felt book on top of the textbook stack, deadpan — half-lidded glossy bead eyes, a tiny flat straight felt mouth (its feeling has changed: deadpan). On the RIGHT, THE FRIEND leans across the divider toward Mongle and holds out, at arm's length right in front of Mongle's face, {TICKET}. The friend's face: a happy teary grin, felt tears on his rosy cheeks, eyebrows lifted (moved and excited, not angry). Both characters are fully in frame, facing each other in profile and three-quarter view, the ticket between them."""),
  "h6g": ("Attached images in order: (1) the panel to copy, (2) the ticket panel (the new ticket with the airplane and the small ger).", LIB, EDIT.format(t=TICKET)),
  "h7g": ("Attached images in order: (1) the panel to copy, (2) the ticket panel (the new ticket with the airplane and the small ger).", LIB, EDIT.format(t=TICKET)),
  "h8g": ("Attached images in order: (1) the panel to copy, (2) the ticket panel (the new ticket with the airplane and the small ger).", LIB, EDIT.format(t=TICKET)),
})

# v3(이해 시험 v1 — 같은 그림에서 「고향에도 가고 싶어」를 두 번 말해 22초에 넘김(haiku · GPT), 볼 이유 심사 답 4 「표를 쥐고 비행기에 오르는 짧은 컷」,
# GPT 「25초 갑자기 몽골 — 실제로 간 건지 상상인지」): 둘째 말을 비행기 창가 자리 칸으로 옮긴다. 창은 둥근 구멍이 아닌 둥근 모서리 네모.
PLANE = """WORLD (this panel only): inside a small passenger airplane cabin by day, all needle-felt. A soft navy-blue felt window seat with a cream felt headrest cover, the curved cream felt cabin wall beside it with ONE tall window shaped as a softly rounded rectangle (not a circle), showing bright white wool clouds and, far below, a wide snowy white plain with gentle hills under a pale blue sky. Bright soft daylight comes in from the window.
"""
PANELS.update({
  "h8p": ("Attached images in order: (1) " + MG + ", (2) the ticket panel (copy the plain cream felt ticket with the navy airplane and the small white ger exactly).", PLANE,
    f"""CLOSE shot at seat level from the aisle side: MONGLE sits in its normal soft round dome shape (about as tall as it is wide) on the navy felt window seat, and {TICKET} lies on the seat right beside it. Mongle turns toward the window and gazes out at the snowy land far below — its glossy black bead eyes shining with small matte felt teardrops in the corners, a small soft hopeful smile, a gentle pink blush (its feeling has changed: homesick tears turning into hope). Mongle sits in the LOWER-MIDDLE of the frame; the window is in the upper-left part. Nobody else is in this panel."""),
})

def build(name):
    if name == "친구뿌리":
        return ROOT
    att, world, scene = PANELS[name]
    if not world:  # 생각 풍선에 넣을 빈 방 — 인물 없음
        return HEAD + "\nSCENE:\n" + scene + "\n" + TAIL.replace("Only the characters named in this panel, nobody else.", "No characters, no people, no mascot.")
    return HEAD + "\n" + world + CHARS + "\n" + att + "\n\nSCENE:\n" + scene + "\n" + TAIL

if __name__ == "__main__":
    here = Path(__file__).parent
    names = sys.argv[1:] or ["친구뿌리", *PANELS]
    for n in names:
        (here / f"{n}.txt").write_text(build(n), encoding="utf-8")
        print("썼다", n)
