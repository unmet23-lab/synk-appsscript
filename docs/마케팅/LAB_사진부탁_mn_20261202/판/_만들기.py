# -*- coding: utf-8 -*-
import os

BASE = r'D:\SYNK-worktrees\SYNK-appsscript\lab-photo-mn-20261202\docs\마케팅\LAB_사진부탁_mn_20261202\판'
os.makedirs(BASE, exist_ok=True)

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16, bright cheerful sunny midday light, gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean).

WORLD (same in every panel): a bright sunny Korean city park at midday, entirely crafted from needle-felt and wool. Soft spring-green felt lawn with dappled sunlight, rounded leafy green felt trees, a warm tan-wood felt park bench beside a pale cream-gravel park walking path, and a soft pale-yellow and white gingham felt picnic mat spread flat on the grass in the foreground. Warm clear midday sky with soft white wool clouds above.

CHARACTERS (keep 100% identical to the attached canon reference images in every panel they appear in):
- MONGLE: the coral-pink needle-felted wool dome-shaped mascot in the Mongle reference image — keep its coral wool colour, fine smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and two glossy black bead eyes with NO whites. At rest Mongle has NO nose and NO mouth; when its feeling changes, its eyes may curve, widen or droop and a small simple stitched felt mouth or felt sweat drop or blush may appear. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round, and it NEVER holds or grabs any object.
- KKAMONG: the small dark-brown fluffy needle-felted baby dragon-bat mascot in the Kkamong reference image — keep its rich chocolate-brown curly wool body, pointed ears, small lime-green felt bat wings, small lime-green triangular felt spikes along its tail, and round glossy black eyes with a thin lime-green felt rim. Playful and mischievous.
- MARIN: the cute needle-felted mascot in the Marin reference image — keep its deep navy-blue wool-felt diver helmet hood, two large round plain sunny-yellow matte felt lens eyes (solid matte yellow felt discs with NO inner rings, NO holes, NO pupils), oatmeal-beige wool-felt body with small felt arms and legs, and beige crossbody felt pouch tucked with one tiny white felt daisy flower.
- PROP (PHONE): a small flat pale-mint green needle-felt rectangular smartphone. Its back is completely smooth, solid plain pale-mint felt with NO camera lenses, NO holes, NO dots, NO logos and NO writing.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (soft out-of-focus sky or soft green tree canopy) — titles and speech bubbles will be added later.
"""

TAIL = """
Only the characters named in this panel, nobody else. Everything is handmade needle-felt and wool miniature craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, phone UI icons, camera icons, speech bubbles, emoji or watermarks anywhere. No real brands, no logos, no flags. No rings, holes or dense dot patterns anywhere (no camera lens holes, no polka dots, no speckles, no grids). No steam, no smoke, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites, and Mongle has NO arms and NO legs."""

SHOTS = {
  's1': (
    "Attached images in order: (1) Mongle reference, (2) Kkamong reference, (3) Marin reference.",
    """SCENE:
WIDE shot slightly above eye level in the sunny felt park. In the foreground LEFT-CENTER, MONGLE sits cheerfully on the pale-yellow gingham felt picnic mat on the green grass, looking up excitedly at the sunny trees with bright round glossy black bead eyes and rosy blush. Right beside Mongle on the mat lies the plain flat pale-mint felt smartphone face-down (completely blank smooth mint felt back). Floating in the air at Mongle's right side at head height is KKAMONG, tilting toward Mongle with a sly mischievous grin and one wing raised as if whispering a sneaky idea. Further back on the RIGHT along the pale gravel walking path beside the wooden bench, MARIN is strolling casually past in the sunshine, wearing its crossbody bag with the tiny white daisy."""
  ),
  's2': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference, (3) Kkamong reference.",
    """SCENE:
MEDIUM-CLOSE two-shot from a low angle slightly behind Mongle's left side. In the foreground LEFT (three-quarter view facing right), MONGLE puffs its coral felt body up proudly and leans slightly back with a cocky little open felt mouth, shouting toward Marin. Right behind Mongle peeks KKAMONG smirking mischievously. At RIGHT-CENTER on the edge of the gravel path, MARIN has stopped walking, crossing its small beige felt arms firmly across its chest and leaning back slightly — its two large yellow felt lens eyes are narrowed into flat half-closed unimpressed horizontal slits (its helmet brow lowered slightly over the top half of the yellow eyes). Bright midday park trees behind."""
  ),
  's3': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    """SCENE:
WIDE side-view two-shot at picnic-mat eye level. On the LEFT on the pale-yellow gingham picnic mat, MONGLE bows its whole soft coral dome deeply forward toward Marin, its eyes squeezed into polite happy curved stitched arcs with warm pink blush on its cheeks. On the flat mat between them lies the plain pale-mint felt smartphone. On the RIGHT standing at the edge of the mat, MARIN still has its small arms loosely folded but is beginning to soften — its two big yellow felt lens eyes curving warmly upward at the bottom, and three tiny closed white felt daisy buds sit neatly tucked along the side brim of Marin's navy helmet. Kkamong is not in this shot."""
  ),
  's4': (
    "Attached images in order: (1) Marin reference, (2) Kkamong reference, (3) Mongle reference (ONLY tiny top of head in phone photo).",
    """SCENE:
EXTREME CLOSE-UP straight on at Marin holding up the pale-mint felt smartphone with both small beige felt hands, showing the screen toward the camera so the screen occupies the center-third of the frame. ON THE PHONE SCREEN is a pure handmade needle-felt photo with NO UI and NO text: mostly bright blue wool sky and puffy green felt tree tops, with only the very top tiny curved coral-pink dome edge of Mongle peeking at the very bottom edge of the photo. Above the phone, MARIN's navy helmet and two yellow felt lens eyes look proud and pleased. At the far RIGHT edge of the frame, KKAMONG is partially entering mid-flight, wings flared up, glaring grumpily at the phone screen."""
  ),
  's5': (
    "Attached images in order: (1) Mongle reference.",
    """SCENE:
CLOSE-UP straight on at picnic-mat level on MONGLE alone in the center of the frame. MONGLE is bowed low and deeply forward on the pale-yellow gingham mat, tilting its head slightly up to look earnestly and pleadingly at the camera with big glossy black bead eyes (no whites), a tiny worried open felt mouth, soft pink blush, and one small light-blue felt teardrop-shaped sweat drop resting on the upper right side of its coral dome. Warm sunlit green park lawn and trees softly out of focus behind. Neither Marin nor Kkamong is in this shot."""
  ),
  's6': (
    "Attached images in order: (1) Marin reference, (2) Mongle reference, (3) Kkamong reference (ONLY the tip of its lime-spiked tail peeking behind Mongle).",
    """SCENE:
WIDE low ground-level shot from just behind Marin on the sunny green felt grass. In the foreground LEFT-CENTER, MARIN is lying flat on its belly on the green felt grass in a three-quarter rear-side view, propped up on its little beige felt elbows, enthusiastically aiming the plain pale-mint felt smartphone (smooth blank mint back, no camera holes) forward toward Mongle like a dedicated pro photographer. In the midground CENTER on the yellow gingham picnic mat sits MONGLE posing cheerfully with happy curved stitched arc eyes and bright rosy cheeks. Directly behind Mongle's coral dome, just the small brown-and-lime-green spiked tail tip of Kkamong peeks slyly out from behind Mongle (foreshadowing)."""
  ),
  's7': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    """SCENE:
MEDIUM-CLOSE shot at mat level. On the RIGHT, MARIN kneels warmly at the edge of the gingham picnic mat and gently sets the pale-mint felt smartphone flat onto the mat beside Mongle (the screen facing up, softly dark/off, completely blank with no icons or text). On the LEFT, MONGLE bows happily forward toward Marin with joyful curved stitched arc eyes and rosy cheeks, expressing warm gratitude. Bright dappled midday sunlight on the green grass. Kkamong is not in this shot."""
  ),
  's8': (
    "Attached images in order: (1) Mongle reference, (2) Marin reference.",
    """SCENE:
WIDE shot in the sunlit felt park. In the foreground LEFT on the yellow gingham picnic mat, MONGLE sits facing right, bowing cheerfully goodbye, with the pale-mint felt smartphone resting flat on the mat beside it. Further away at RIGHT-CENTER along the bright sunlit gravel walking path beneath green felt trees, MARIN is walking away, glancing cheerfully back over its shoulder while raising one small beige felt arm to wave goodbye, with three tiny white felt daisies blooming on its navy helmet brim. Kkamong is not in this shot."""
  ),
  's9': (
    "Attached images in order: (1) Kkamong reference, (2) Mongle reference.",
    """SCENE:
EXTREME CLOSE-UP top-down macro shot looking straight down at the pale-mint felt smartphone lying flat on the yellow gingham picnic mat, so the rectangular screen fills about 60% of the center frame. ON THE PHONE SCREEN is a crisp handmade needle-felt photograph with NO UI, NO buttons, NO text and NO icons: filling the entire middle of the photo right in front of the lens is KKAMONG photobombing hugely — dark-brown fluffy face right up close, lime-green felt wings spread wide from edge to edge of the photo, one eye squeezed shut in a cheeky stitched wink and the other glossy green-rimmed eye wide open, with a cute tiny pink felt tongue sticking out playfully; completely hidden behind Kkamong, only tiny slivers of Mongle's coral-pink dome edges peek out on the far left and right. At the very bottom-left foreground edge outside the phone, the out-of-focus coral wool dome edge of real Mongle leans in to look at the screen."""
  ),
  's10': (
    "Attached images in order: (1) Mongle reference, (2) Kkamong reference, (3) Marin reference.",
    """SCENE:
MEDIUM-CLOSE shot in the sunny felt park. In the foreground LEFT-CENTER on the yellow gingham picnic mat, MONGLE stretches its whole soft coral dome tall and forward toward the distant path in frantic desperation — huge watery glossy black bead eyes (no whites, tiny felt tears at the lower rims), two small light-blue felt sweat drops on its dome, and a small wobbly open felt mouth calling out. Hovering smugly in the air at foreground RIGHT is KKAMONG holding the exact same cheeky pose as in the photo — wings spread, one eye closed in a stitched wink, tiny pink felt tongue sticking out proudly. Far in the background along the sunlit gravel path, tiny MARIN is walking away with its back turned, growing distant."""
  ),
}

for k, (att, scene) in SHOTS.items():
  txt = f"{HEAD}\n{att}\n\n{scene}\n{TAIL}\n"
  with open(os.path.join(BASE, f"{k}.txt"), "w", encoding="utf-8") as f:
    f.write(txt)
print("Wrote 10 prompts:", sorted(f for f in os.listdir(BASE) if f.endswith('.txt')))
