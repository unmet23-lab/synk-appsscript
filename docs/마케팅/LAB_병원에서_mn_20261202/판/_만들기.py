# -*- coding: utf-8 -*-
# M66 「병원에서 네 마디」 시작 그림 지시문 열 장(GPT 이미지 · tools/그림굽기.js) — 12-02 07시 LAB 회차.
# 이 스크립트가 판/h1.txt ~ h10.txt를 쓴다. 참고 그림 순서는 장마다 「Attached images」 줄에 적는다.
import os

BASE = os.path.dirname(os.path.abspath(__file__))

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16, soft warm winter-afternoon window light, gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean).

WORLD (same in every panel): a small cozy Korean neighbourhood clinic examination room, entirely crafted from needle-felt and wool. Pale mint-green felt walls, a warm honey-wood felt doctor's desk on the RIGHT with a plain cream felt computer monitor turned away (its screen not visible), a small felt tray with a cream felt clipboard of blank paper, a light-wood felt cabinet with a few plain round cream felt jars, a felt examination bed with a pale mint sheet in the back LEFT, and a felt window on the back wall showing soft out-of-focus snowy winter afternoon light. In the centre-left stands a round low honey-wood felt patient stool.

CHARACTERS (keep 100% identical to the attached canon reference images in every panel they appear in):
- MONGLE (the patient): the coral-pink needle-felted wool dome-shaped mascot in the Mongle reference image — keep its coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and two glossy black bead eyes with NO whites. At rest Mongle has NO nose and NO mouth; when its feeling changes, its eyes may droop, squeeze shut into short curved stitched lines or widen, and a small simple stitched felt mouth, a felt sweat drop, a felt teardrop or blush may appear. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round, and it NEVER holds or grabs any object.
- MARIN (the doctor): the cute needle-felted mascot in the Marin reference image — keep its deep navy-blue wool-felt diver helmet hood and its two large round plain sunny-yellow matte felt lens eyes (solid matte yellow felt discs with NO inner rings, NO holes, NO pupils), its oatmeal-beige wool-felt body with small felt arms, small hands and short legs. For this story Marin wears a small plain white felt doctor's coat (no badge, no writing, no pockets with pens) over its beige body; its little daisy pouch is not worn.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (soft plain mint felt wall or out-of-focus window light) — titles and speech bubbles will be added later.
"""

TAIL = """
Only the characters named in this panel, nobody else. Everything is handmade needle-felt and wool miniature craft, no glossy realistic surfaces, no real medical gore, nothing scary. Absolutely no text, letters, numbers, symbols, red crosses, screen UI, speech bubbles, emoji or watermarks anywhere. No real brands, no logos, no flags. No rings, holes or dense dot patterns anywhere (no stethoscope, no polka dots, no speckles, no grids). No steam, no smoke, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites, and Mongle has NO arms and NO legs."""

# 몽글에게 하나씩 쌓이는 것 — 칸마다 앞 칸의 것을 그대로 둔다
PATCH = "a small plain white rectangular felt cooling patch stuck on the upper front of Mongle's coral dome, just above its eyes"
MASK = "a small plain white felt face mask held by one thin white felt band around its dome, covering the lower part of Mongle's face below its eyes"
SCARF = "a soft mustard-yellow knitted felt scarf wrapped once around the middle of Mongle's dome with one short end hanging down"
ICE = "a small soft light-blue felt ice bag resting on the very top of Mongle's dome"
SYRINGE = "a big chunky toy-like felt syringe — pale-blue felt barrel, cream felt plunger and a short soft rounded cream felt tip (no sharp needle), clearly a cute felt toy"

SHOTS = {
  'h1': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
WIDE shot at a slightly high angle of the whole felt clinic room. In the centre-LEFT, MONGLE sits on the round honey-wood patient stool looking clearly sick: its coral wool is flushed a deeper warm red-pink, with soft pink blush, droopy heavy half-closed glossy black bead eyes, and one small light-blue felt sweat drop on the side of its dome. Nothing is on Mongle yet. On the RIGHT, MARIN in its small white felt doctor's coat sits on a wooden felt chair at the desk, turned toward Mongle and leaning forward attentively, one small beige felt hand raised gently as if asking a question, its yellow lens eyes kind. Soft snowy window light behind."""
  ),
  'h2': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
MEDIUM two-shot at stool height, three-quarter view. On the LEFT, MONGLE on the stool looks feverish — coral wool flushed deep red-pink, strong pink blush, droopy half-closed bead eyes, a light-blue felt sweat drop. On the RIGHT, MARIN in its white felt doctor's coat leans in and, with one small beige felt hand, presses {PATCH.replace("stuck on", "onto")} — the patch is just touching Mongle's dome. Warm clinic background softly out of focus."""
  ),
  'h3': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
CLOSE-UP on MONGLE at stool height from slightly to its left, Mongle filling the lower-centre of the frame. Mongle wears {PATCH}. Mongle is in the middle of a cough: its whole soft dome is squashed down and tipped forward, its eyes squeezed shut into short curved dark stitched lines, a small round open stitched felt mouth. From the RIGHT edge of the frame, MARIN's small beige felt hand (white felt coat sleeve) holds out {MASK.split(' held by')[0]} toward Mongle. Clinic room softly out of focus behind."""
  ),
  'h4': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
MEDIUM two-shot, eye level, side-front view. On the LEFT, MONGLE sits on the stool wearing {PATCH} and {MASK}. Its bead eyes are watery and droopy with a small felt teardrop at the lower rim of one eye, pink blush. On the RIGHT, MARIN in its white felt doctor's coat stands beside Mongle, gently wrapping {SCARF.replace("wrapped once", "half-wrapped")} — Marin's small hands hold the scarf ends. Warm snowy window light behind them."""
  ),
  'h5': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
CLOSE-UP at a slightly high angle looking down at MONGLE on the stool. Mongle wears {PATCH}, {MASK} and {SCARF}. Mongle's eyes are squeezed shut into short curved stitched lines in pain, pink blush, a sweat drop. Above it, MARIN's two small beige felt hands (white felt coat sleeves) hold {ICE} just a little above the top of Mongle's dome, about to set it down. Only Marin's hands and sleeves are visible at the top-right. Mint felt floor and the stool's honey wood below."""
  ),
  'h6': (
    "Attached images in order: (1) Marin reference.",
    f"""SCENE:
MEDIUM-CLOSE shot of MARIN alone at the honey-wood felt desk, three-quarter view facing left toward the (off-screen) patient. Marin in its white felt doctor's coat smiles warmly — its yellow lens eyes curve up at the bottom in a cheerful smile — and with one small beige felt hand it is lifting {SYRINGE} up from the felt tray on the desk. The cream clipboard with blank paper lies on the desk. Snowy window light softly behind. Mongle is not in this shot."""
  ),
  'h7': (
    "Attached images in order: (1) Marin reference.",
    f"""SCENE:
EXTREME CLOSE-UP, low angle, on {SYRINGE} held upright by MARIN's small beige felt hand (white felt coat sleeve) in the centre of the frame, the syringe big and heroic against the soft mint felt wall. Marin's navy helmet and smiling yellow lens eyes are softly visible behind the syringe at the top-right, slightly out of focus. Warm window light catches the felt. Mongle is not in this shot."""
  ),
  'h8': (
    "Attached images in order: (1) Mongle reference.",
    f"""SCENE:
EXTREME CLOSE-UP straight on of MONGLE alone, its face filling the middle of the frame. Mongle wears {PATCH}, {MASK}, {SCARF} and {ICE}. Mongle is frozen in shock: its glossy black bead eyes are suddenly huge and perfectly round (still NO whites), its coral wool has gone noticeably pale, a big light-blue felt sweat drop slides on the side of its dome. Soft mint clinic wall out of focus behind. Marin is not in this shot."""
  ),
  'h9': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
WIDE shot of the felt clinic room. In the centre, MONGLE has sprung high up into the air above the round stool, its soft dome stretched tall with joy, beaming with big happy curved stitched arc eyes, bright rosy blush and a big open happy stitched felt mouth — pretending to be totally healthy. Around Mongle in mid-air, the four things it wore are flying off in different directions: the small white felt cooling patch, the white felt face mask, the mustard-yellow knitted felt scarf and the light-blue felt ice bag. On the RIGHT by the desk, MARIN in its white felt doctor's coat holds {SYRINGE} and leans back in surprise, yellow lens eyes wide."""
  ),
  'h10': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    f"""SCENE:
MEDIUM two-shot at stool height. On the LEFT, MONGLE sits back on the round stool with nothing on it any more (the patch, mask, scarf and ice bag lie scattered on the mint felt floor), caught in a sudden cough: its dome squashed down and tipped forward, eyes squeezed shut into short stitched lines, a small round open felt mouth, its coral wool flushed pink again, one light-blue felt sweat drop. On the RIGHT, MARIN in its white felt doctor's coat stands holding {SYRINGE} upright, head tilted knowingly toward Mongle, its yellow lens eyes curved in a patient, amused smile."""
  ),
}

for k, (att, scene) in SHOTS.items():
  txt = f"{HEAD}\n{att}\n\n{scene}\n{TAIL}\n"
  with open(os.path.join(BASE, f"{k}.txt"), "w", encoding="utf-8") as f:
    f.write(txt)
print("지시문", len(SHOTS), "장:", sorted(f for f in os.listdir(BASE) if f.endswith('.txt')))
