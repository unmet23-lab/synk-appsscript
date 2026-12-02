# -*- coding: utf-8 -*-
# E60 「계란 · 달걀」 시작 그림 지시문 — python -I -X utf8 판/_만들기.py → 판/s<n>.txt
# 굽기: node tools/그림굽기.js docs/마케팅/LAB_계란달걀_20261203 판/s1.txt s1 판/참고/몽글_본체.jpg 판/참고/마린_본체.jpg
# PULSE 모델 원칙(12-01): 몽글 · 마린 · 까몽 셋만. 몽글은 팔 · 다리가 없다 — 달걀은 마린이 깨고, 에그타르트는 까몽이 머리에 얹고 온다(까몽도 팔이 없다).
# 무늬 금지(고리 · 구멍 · 빽빽한 점): 달걀판의 빈 칸 · 점박이 알 · 타일 격자 · 화구 고리를 그리지 않는다. 달걀 상자는 뚜껑이 닫힌 종이 상자, 화구는 납작한 판.
# 그림 속 글자 금지 — 상자 이름표는 빈 크림색 판이고, 「계란」 · 「달걀」 글자는 화면 글(Remotion)이 얹는다.
from pathlib import Path

HERE = Path(__file__).parent

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16, warm soft morning window light, gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean).

WORLD (same in every panel): a small cozy Korean home kitchen at breakfast time, entirely crafted from needle-felt and wool. A warm honey-wood felt kitchen counter runs across the frame. Behind it is a plain smooth butter-cream painted felt wall with one small window on the left letting in soft morning light, and a single plain sage-green felt shelf holding two plain cream felt mugs. On the right side of the counter is a flat smooth charcoal-grey felt stove plate (completely flat and plain, no burner rings, no knobs, no dials) with a small round black felt frying pan on it. On the counter stand two identical closed kraft-brown felt egg cartons, side by side, lids shut, each lid with one plain blank cream felt label rectangle on top (completely blank, no writing).

CHARACTERS (keep 100% identical to the attached canon reference images in every panel they appear in):
- MONGLE: the coral-pink needle-felted wool dome-shaped mascot in the Mongle reference image — keep its coral wool colour, fine smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and two glossy black bead eyes with NO whites. At rest Mongle has NO nose and NO mouth; when its feeling changes, its eyes may curve, widen or droop and a small simple stitched felt mouth or felt sweat drop or blush may appear. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round, and it NEVER holds or grabs any object. Mongle sits directly on the counter top.
- MARIN: the cute needle-felted mascot in the Marin reference image — keep its deep navy-blue wool-felt diver helmet hood, two large round plain sunny-yellow matte felt lens eyes (solid matte yellow felt discs with NO inner rings, NO holes, NO pupils), oatmeal-beige wool-felt body with small felt arms and legs, and beige crossbody felt pouch tucked with one tiny white felt daisy flower. Marin is about twice Mongle's height and stands on the counter beside the stove.
- KKAMONG: the small dark-brown fluffy needle-felted baby dragon-bat mascot in the Kkamong reference image — keep its rich chocolate-brown curly wool body, pointed cat-like ears, small lime-green felt bat wings, small lime-green triangular felt spikes along its tail, and round glossy black eyes with a thin lime-green felt rim. Kkamong has NO arms and NO hands — only its two small wings. Playful and mischievous.
- EGGS: smooth plain white felt eggs with no spots or speckles. A fried egg is one smooth white felt round with one smooth glossy golden-yellow felt yolk dome in the middle.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (soft out-of-focus cream wall) — titles and speech bubbles will be added later. Also keep the area just below the characters' faces simple, because a speech bubble will sit there.
"""

TAIL = """
Only the characters named in this panel, nobody else. Everything is handmade needle-felt and wool miniature craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, speech bubbles, emoji or watermarks anywhere — the carton labels stay completely blank. No real brands, no logos, no flags. No rings, holes or dense dot patterns anywhere (no open egg trays, no egg cups, no speckled eggs, no polka dots, no tiles, no grids, no burner rings). No steam, no smoke, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites, and Mongle has NO arms and NO legs."""

SHOTS = {
  's1': ("Attached images in order: (1) Mongle reference, (2) Marin reference.",
         """SCENE:
WIDE shot at counter level, straight on. In the CENTER of the counter stand the two identical closed kraft-brown felt egg cartons side by side, a small gap between them, each with its blank cream felt label on the lid facing up toward the camera. MONGLE sits on the counter just in front of and between the two cartons, slightly LEFT of center, its dome turned toward the left carton while its glossy black bead eyes glance sideways at the right one, puzzled, with one small light-blue felt sweat drop on the side of its dome. On the RIGHT, MARIN stands beside the stove, having just set the cartons down, a little empty beige felt shopping tote hanging from one arm, looking at Mongle with friendly curved yellow eyes. Kkamong is not in this shot."""),
  's2': ("Attached images in order: (1) Mongle reference.",
         """SCENE:
CLOSE-UP straight on at counter level on MONGLE alone in the center. MONGLE tilts its whole soft dome to one side in confusion, its glossy black bead eyes round and blinking, a small flat wavy felt mouth, and one light-blue felt sweat drop sliding down its side. In the soft-focus foreground at the very bottom corners, the edges of the two closed kraft-brown egg cartons with their blank cream labels. Warm blurred cream kitchen wall behind. Neither Marin nor Kkamong is in this shot."""),
  's3': ("Attached images in order: (1) Marin reference, (2) Mongle reference.",
         """SCENE:
MEDIUM shot at the stove, slightly from the side. On the RIGHT-CENTER, MARIN stands at the flat charcoal felt stove plate and holds one smooth plain white felt egg in each small beige felt hand, raised just above the small round black felt frying pan, about to crack them in, its yellow lens eyes curved cheerfully. The frying pan is still empty. On the LEFT, MONGLE leans its whole coral dome forward on the counter toward the pan, eyes wide and curious. One closed kraft egg carton with its blank label stands behind Mongle on the counter. Kkamong is not in this shot."""),
  's4': ("Attached images in order: (1) Mongle reference.",
         """SCENE:
EXTREME CLOSE-UP from slightly above, looking down into the small round black felt frying pan, which fills most of the frame. Inside the pan, side by side, sit TWO fried eggs that look exactly the same: each is one smooth white felt round with one smooth glossy golden-yellow felt yolk dome in the middle, same size, same shape, same colour. From the BOTTOM-LEFT edge of the frame, the top of MONGLE's coral felt dome and its two big round glossy black bead eyes peek over the rim of the pan, staring at the two eggs in astonishment. Nobody else is in this shot."""),
  's5': ("Attached images in order: (1) Marin reference, (2) Mongle reference.",
         """SCENE:
MEDIUM two-shot at counter level. On the RIGHT, MARIN stands facing Mongle, one small beige felt arm raised palm-up toward the frying pan behind it like a friendly teacher explaining something simple, its big yellow lens eyes curved warmly. Behind Marin on the flat stove plate sits the small black frying pan with the two identical fried eggs. On the LEFT, MONGLE sits on the counter facing Marin, listening attentively with round glossy black bead eyes and a light blush. The two closed kraft egg cartons with blank labels stand in the background between them. Kkamong is not in this shot."""),
  's6': ("Attached images in order: (1) Mongle reference.",
         """SCENE:
CLOSE-UP straight on at counter level on MONGLE alone in the center. MONGLE puffs its coral dome up proudly and happily, its eyes curved into happy stitched arcs, bright pink blush on its cheeks and a small open smiling felt mouth, like it has just understood something. Warm blurred cream kitchen wall and the soft-focus window light behind. Neither Marin nor Kkamong is in this shot."""),
  's7': ("Attached images in order: (1) Kkamong reference, (2) Mongle reference.",
         """SCENE:
MEDIUM shot at counter level. KKAMONG flutters in mid-air at the RIGHT side of the frame, small lime-green wings spread, with ONE single golden felt egg tart balanced neatly on top of its head between its pointed ears (the tart: a round golden-brown felt pastry cup filled with a smooth glossy yellow custard top, one single tart only), grinning proudly with its eyes squeezed into a cheeky smile. On the LEFT, MONGLE sits on the counter, still proud and pink-cheeked, just turning its dome toward Kkamong. Marin is not in this shot."""),
  's8': ("Attached images in order: (1) Mongle reference.",
         """SCENE:
EXTREME CLOSE-UP straight on of MONGLE's face filling most of the frame. MONGLE is utterly shocked: its glossy black bead eyes huge and round (still plain black beads with no whites), a small round open wobbly felt mouth, its dome stretched up tall in surprise, and two light-blue felt sweat drops on its sides. Very soft blurred warm kitchen behind. Nobody else is in this shot."""),
  's9': ("Attached images in order: (1) Mongle reference, (2) Marin reference, (3) Kkamong reference.",
         """SCENE:
WIDE shot at counter level, straight on, a calm tidy composition. Lined up across the counter from LEFT to RIGHT with clear space between them: the small black felt frying pan with the two identical fried eggs, then MONGLE squashed down flat and wide like a soft dizzy pancake with its eyes squeezed shut into short curved stitched lines and a tiny wobbly mouth, then one small plain cream felt plate holding the single golden egg tart. Behind them, MARIN stands on the left laughing kindly with a small arm over its helmet mouth area, and KKAMONG sits on the counter on the right, wings folded, grinning. The two closed kraft egg cartons with blank labels stand at the back."""),
}

for k, (att, scene) in SHOTS.items():
    (HERE / f'{k}.txt').write_text(f"{HEAD}\n{att}\n\n{scene}\n{TAIL}\n", encoding='utf-8')
print('지시문', len(SHOTS), '장')
