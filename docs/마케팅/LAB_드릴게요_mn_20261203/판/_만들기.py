# -*- coding: utf-8 -*-
# M97 「드릴게요」 시작 그림 지시문 아홉 장(GPT 이미지 · tools/그림굽기.js) — 12-03 15시 LAB 회차.
# 이 스크립트가 판/s1.txt ~ s9.txt를 쓴다. 참고 그림 순서는 장마다 「Attached images」 줄에 적는다.
import os

BASE = os.path.dirname(os.path.abspath(__file__))

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16, soft warm winter-afternoon window light, gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean).

WORLD (same in every panel): a small cozy Korean university lecture room on the last day of the winter term, entirely crafted from needle-felt and wool. Soft warm-grey felt walls, a plain dark-green felt chalkboard on the back wall that is completely blank and clean (no writing, no chalk marks), a felt window on the side wall showing soft out-of-focus falling snow, and across the middle of the room a long warm honey-wood felt teacher's desk. On the LEFT in front of the desk stands a round low honey-wood felt stool. On the desk sits ONE gift: a cube-shaped mustard-yellow felt gift box tied with a soft sky-blue felt ribbon and a big sky-blue felt bow on top.

CHARACTERS (keep 100% identical to the attached canon reference images in every panel they appear in):
- MONGLE (the student): the coral-pink needle-felted wool dome-shaped mascot in the Mongle reference image — keep its coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and two glossy black bead eyes with NO whites. At rest Mongle has NO nose and NO mouth; when its feeling changes, its eyes may curve into happy arcs, squeeze shut into short curved stitched lines or widen, and a small simple stitched felt mouth, a felt sweat drop or blush may appear. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round, and it NEVER holds or grabs any object.
- KKAMONG (the professor): the small dark-brown fluffy needle-felted baby dragon-bat mascot in the Kkamong reference image — keep its rich chocolate-brown curly wool round body, two pointed ears, small lime-green felt bat wings, its curled tail with small lime-green triangular felt spikes, and round glossy black eyes with a thin lime-green felt rim. Kkamong has NO arms and NO hands — only its two small wings and its tail. For this story Kkamong is the professor: it wears a tiny navy-blue felt bow tie just below its face and a small flat navy-blue felt square academic cap with a short navy felt tassel, tilted on its head between the ears. Kkamong is proud and a bit pompous.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (soft plain grey felt wall or the blank dark-green chalkboard) — titles and speech bubbles will be added later.
"""

TAIL = """
Only the characters named in this panel, nobody else. Everything is handmade needle-felt and wool miniature craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, chalk writing, speech bubbles, emoji or watermarks anywhere. No real brands, no logos, no flags. No glasses, no rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no grids, no buttons with holes). No steam, no smoke, no fire, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites, and Mongle has NO arms and NO legs. Kkamong has NO arms and NO hands."""

SHOTS = {
  's1': (
    "Attached images in order: (1) Mongle reference, (2) Kkamong reference.",
    """SCENE:
WIDE shot at a slightly high angle of the felt lecture room. On the RIGHT half, KKAMONG (bow tie and small square cap) stands on top of the honey-wood teacher's desk, but it has just turned its head sharply away to the right in an offended huff: its pointed ears are folded flat back, its eyes are shut in a sulky pout, its chin is up, and its tail hangs limp down over the desk edge. On the LEFT, MONGLE sits on the round stool so its eyes are at desk height, leaning forward with a big innocent cheerful smile — happy curved arc eyes and a small open stitched felt smile. In the middle of the desk, between them, sits the mustard-yellow gift box with the sky-blue bow, closer to Mongle. Blank dark-green chalkboard behind, soft snow in the side window."""
  ),
  's2': (
    "Attached images in order: (1) Mongle reference, (2) Kkamong reference.",
    """SCENE:
MEDIUM two-shot at desk height, three-quarter view. On the LEFT, MONGLE on the stool tips its whole soft dome slightly forward in a small polite nod, gentle closed smiling arc eyes, light blush. In the centre on the desk sits the mustard-yellow gift box with the sky-blue bow. On the RIGHT, KKAMONG (bow tie and small square cap) on the desk has turned back halfway toward Mongle: one eye open and peeking sideways, the other eye still shut, one ear half raised, its tail lifted halfway — not yet convinced. Blank chalkboard softly out of focus behind."""
  ),
  's3': (
    "Attached images in order: (1) Mongle reference.",
    """SCENE:
CLOSE-UP on MONGLE at desk height from its front-left side, Mongle filling the lower-centre of the frame. Mongle bows its whole soft coral dome deeply and respectfully forward, its eyes closed in calm polite curved stitched arcs, warm pink blush on its cheeks. The front of its bowing dome gently nudges the mustard-yellow gift box with the sky-blue bow forward along the honey-wood desk toward the RIGHT edge of the frame. Soft grey wall and snowy window light out of focus behind. Kkamong is not in this shot."""
  ),
  's3w': (
    "Attached images in order: (1) Mongle reference, (2) Kkamong reference, (3) a finished panel of this same story — match its room, its light warm-grey felt wall, its bright dark-green chalkboard, its warm golden winter-afternoon light and its colours EXACTLY (only the camera and the characters' poses change).",
    """SCENE:
MEDIUM two-shot at desk height, three-quarter view, in the SAME bright warm lighting and the SAME light warm-grey wall colour as attached image (3) — not darker, not cooler. On the LEFT, MONGLE on the round stool bows its whole soft coral dome deeply and respectfully forward toward Kkamong, eyes closed in calm polite curved stitched arcs, warm pink blush; its bow has pushed the mustard-yellow gift box with the sky-blue bow along the desk so the box now sits right in front of Kkamong. On the RIGHT, KKAMONG (bow tie and small square cap) at its normal small size on the desk has turned fully toward Mongle: both eyes wide open and shining with delight, a proud open grin, ears perked up high, chest out, tail lifted high, wings starting to open. Blank dark-green chalkboard softly behind, snowy window light."""
  ),
  's4n': (
    "Attached images in order: (1) Kkamong reference, (2) Mongle reference.",
    """SCENE:
WIDE low-angle shot looking up at KKAMONG standing on the honey-wood teacher's desk, its full body in frame with plenty of empty space all around it. Kkamong is at its NORMAL small size exactly like the reference (NOT puffed up, NOT swollen): standing proudly, chest pushed out, its small lime-green wings half open, its eyes shining with delight, a proud little open grin, its spiky tail lifted; the tiny navy bow tie and the small square cap on. The mustard-yellow gift box with the sky-blue bow sits on the desk right in front of Kkamong. Small in the bottom-LEFT corner, MONGLE on its stool looks up at Kkamong with round happy eyes. Blank dark-green chalkboard behind."""
  ),
  's4p': (
    "Attached images in order: (1) Kkamong reference, (2) Mongle reference, (3) the panel to copy — keep EVERYTHING in it exactly the same (camera, room, desk, gift box size and place, chalkboard, window, light, Mongle on the stool) and change ONLY Kkamong's size.",
    """SCENE:
The exact same WIDE low-angle panel as attached image (3), same camera and same everything, except that KKAMONG has now puffed up with pride like a fully blown-up balloon: its round chocolate-brown wool body is about TWICE as big as in image (3), perfectly round and tight, still standing on the same spot on the honey-wood desk right next to the gift box, which stays exactly the same size as before so the size difference is obvious. Its small lime-green wings are spread wide open, its spiky tail is raised high, its eyes are shining and its proud open grin is bigger; the tiny navy bow tie is stretched across the puffed chest and the small square cap sits on top. Mongle in the bottom-left corner stays exactly as in image (3) but looks up with round amazed eyes."""
  ),
  's4': (
    "Attached images in order: (1) Kkamong reference, (2) Mongle reference.",
    """SCENE:
WIDE low-angle shot looking up at KKAMONG standing on the honey-wood teacher's desk, its full body in frame. Kkamong is bursting with pride: its round chocolate-brown wool body is puffed up big and round like a balloon (about one and a half times its normal size), chest pushed out, its small lime-green wings spread wide open, its spiky tail raised high mid-wag, its eyes bright and glossy with delight and its small felt mouth open in a proud grin; the tiny navy bow tie is stretched across its puffed chest and the small square cap sits proudly on top. The mustard-yellow gift box with the sky-blue bow sits on the desk right in front of Kkamong. Small in the bottom-LEFT corner, MONGLE on its stool looks up at Kkamong with round surprised happy eyes. Blank dark-green chalkboard behind."""
  ),
  's5': (
    "Attached images in order: (1) Kkamong reference.",
    """SCENE:
MEDIUM shot of KKAMONG alone on the honey-wood desk, slightly puffed up and proud. Kkamong wraps both small lime-green wings around the mustard-yellow gift box with the sky-blue bow and hugs it close to its chest, eyes glistening with touched happy tears at the lower rims (two small matte pale-blue needle-felt wool teardrops, soft and fuzzy, not glassy, not shiny), soft pink blush, a wobbly emotional smile; bow tie and small square cap on. Snowy window light glows softly behind. Mongle is not in this shot."""
  ),
  's6': (
    "Attached images in order: (1) Mongle reference.",
    """SCENE:
CLOSE-UP straight on of MONGLE alone, bouncing up from the round stool in a carefree, relaxed, very casual mood: its soft dome stretched a little tall mid-bounce, big happy curved arc eyes, a wide open happy stitched felt mouth, bright blush — totally relaxed, as if talking to a close friend. Soft grey wall and blank chalkboard out of focus behind. Kkamong is not in this shot."""
  ),
  's7': (
    "Attached images in order: (1) Kkamong reference.",
    """SCENE:
EXTREME CLOSE-UP straight on of KKAMONG's face and upper body, filling the frame. Kkamong is still slightly puffed up but frozen in hurt shock: its glossy eyes wide and stunned, its small felt mouth a tiny flat line, its pointed ears starting to droop down, its small square cap sliding crooked to one side, the navy bow tie loose. Soft grey wall out of focus behind. Mongle is not in this shot."""
  ),
  's8': (
    "Attached images in order: (1) Mongle reference, (2) Kkamong reference.",
    """SCENE:
MEDIUM two-shot at desk height. On the LEFT, MONGLE is squashed down very low and flat on top of the round stool in a deep humble apologetic bow, its whole dome pressed down and tipped forward toward Kkamong, eyes squeezed shut into short curved stitched lines, a light-blue felt sweat drop on its side, pink blush. On the RIGHT on the desk, KKAMONG has shrunk back to small (normal size, a little deflated and saggy), its ears drooping, cap crooked, hugging the mustard-yellow gift box loosely with one wing and peeking at Mongle sideways with one sulky half-open eye. Blank chalkboard softly behind."""
  ),
  's9': (
    "Attached images in order: (1) Kkamong reference, (2) Mongle reference.",
    """SCENE:
WIDE shot of the whole felt lecture room with lots of empty space above. In the centre-RIGHT, KKAMONG has puffed up even bigger than before — perfectly round like a big balloon, beaming with joy, eyes closed in happy curved arcs and a big proud open smile — and is just lifting off the honey-wood desk, floating a little above it, hugging the mustard-yellow gift box with the sky-blue bow to its chest with both small wings, its spiky tail wagging, the small square cap on top. On the LEFT below, MONGLE on its round stool looks straight up at the floating Kkamong with huge round amazed glossy bead eyes and a small round open stitched mouth. Blank dark-green chalkboard, soft snow in the window."""
  ),
}

for k, (att, scene) in SHOTS.items():
  txt = f"{HEAD}\n{att}\n\n{scene}\n{TAIL}\n"
  with open(os.path.join(BASE, f"{k}.txt"), "w", encoding="utf-8") as f:
    f.write(txt)
print("지시문", len(SHOTS), "장:", sorted(f for f in os.listdir(BASE) if f.endswith('.txt')))
