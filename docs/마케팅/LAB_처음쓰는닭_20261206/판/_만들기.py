# -*- coding: utf-8 -*-
# E59 「처음 쓰는 닭 — 받침이 둘」 시작 그림 지시문 — python -I -X utf8 판/_만들기.py → 판/s<n>.txt
# 굽기: node tools/그림굽기.js docs/마케팅/LAB_처음쓰는닭_20261206 판/s1.txt s1 판/참고/몽글_본체.jpg 판/참고/마린_본체.jpg
# PULSE 모델 원칙(12-01): 사람 역은 몽글 · 마린 둘. 펠트 달 · 달닭 · 펠트 닭은 소품이다.
# 그림 속 글자 금지 — 공책은 빈 쪽(큰 연습 칸 하나), 「닭」 · 머리 글 · 이름표는 화면 글(Remotion)이 얹는다. 연필도 화면 글 층(그림 밖)이다.
# 무늬 금지(고리 · 구멍 · 빽빽한 점): 공책 격자 없음, 기절은 감은 눈(빙글 눈 금지), 별 무리 없음.
from pathlib import Path

HERE = Path(__file__).parent

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16, cozy warm night desk-lamp light, gentle depth of field, handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean).

WORLD (same in every panel): a cozy study desk at night, entirely crafted from needle-felt and wool. A warm honey-wood felt desk top runs across the lower part of the frame. On the desk stands a small light-wood felt book stand holding an open cream felt NOTEBOOK UPRIGHT, its pages facing the camera squarely and flat (no tilt, no curl). The notebook's right-hand page shows ONE big empty square practice box outlined with a thin soft pale-blue line — completely empty inside (no letters, no strokes, no marks, no grid). The wall behind is plain smooth warm dusty-teal felt. A small cream felt desk lamp at the far right edge throws soft golden light. On the desk at the front-left lies a small flat felt FLYER card whose picture (felt appliqué only, NO words) shows a black skillet of glossy spicy red-orange chicken pieces with green cabbage and white rice cakes. A small felt pencil cup with three felt pencils stands at the far left.

PROPS (same in every panel they appear in):
- THE MOON: a plump soft crescent moon made of butter-yellow wool felt, about the size of Mongle, smooth and matte, with NO face.
- THE MOON-CHICKEN: exactly THE MOON but with a small red felt chicken comb on its top tip and two small orange felt chicken feet underneath, mid-hop.
- THE CHICKEN: a small round plump hen made of soft cream-white wool felt, a little red felt comb, a tiny yellow felt beak, a small red felt wattle, two short orange felt feet, two small rounded felt wings, and two round glossy black bead eyes. Cute and friendly, about Mongle's height.

CHARACTERS (keep 100% identical to the attached canon reference images in every panel they appear in):
- MONGLE: the coral-pink needle-felted wool dome-shaped mascot in the Mongle reference image — keep its coral wool colour, fine smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and two glossy black bead eyes with NO whites. Mongle has NO nose and NO mouth — its face is only the two bead eyes. Its eyes may curve, widen or droop and a felt sweat drop or blush may appear. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round, and it NEVER holds or grabs any object. Mongle sits directly on the desk top.
- MARIN: the cute needle-felted mascot in the Marin reference image — keep its deep navy-blue wool-felt diver helmet hood, two large round plain sunny-yellow matte felt lens eyes (solid matte yellow felt discs with NO inner rings, NO holes, NO pupils), NO mouth on the helmet, oatmeal-beige wool-felt body with small felt arms and legs, and beige crossbody felt pouch tucked with one tiny white felt daisy flower. Marin is about twice Mongle's height and stands on the desk.

LAYOUT: keep the TOP 20% of the image calm and uncluttered (soft out-of-focus teal wall) — a title and speech bubbles will be added later.
"""

TAIL = """
Only the characters and props named in this panel, nobody else. Everything is handmade needle-felt and wool miniature craft, no glossy realistic surfaces, no real food photos, no raw meat, nothing gory. Absolutely no text, letters, numbers, symbols, speech bubbles, emoji or watermarks anywhere — the notebook practice box stays completely empty and the flyer has no words. No pencil being held in the air, no human hands. No real brands, no logos, no flags. No rings, holes, spirals or dense dot patterns anywhere (no polka dots, no star fields, no tiles, no grids). No steam, no smoke, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites, and Mongle has NO arms, NO legs and NO mouth."""

REF_M = "Mongle reference"
REF_R = "Marin reference"

SHOTS = {
  's1': ("Attached images in order: (1) Mongle reference, (2) Marin reference.",
         """SCENE:
WIDE shot at desk level, straight on, the whole cozy desk visible. THE NOTEBOOK on its stand stands LEFT of center and is large in the frame (its right-hand page with the big empty practice box clearly visible, roughly in the middle of the image, facing the camera flat). MONGLE sits on the desk just to the RIGHT of the stand, leaning its dome toward the page, curious, glossy bead eyes wide. MARIN stands a little behind Mongle on the right, looking at the page with its yellow lens eyes. THE FLYER lies flat on the desk at the front-left, its chicken-skillet picture visible. The lamp at the far right glows warmly. The moon and the chicken are NOT in this shot."""),
  's2': ("Attached images in order: (1) Mongle reference, (2) the wide panel of this same desk (keep the notebook, its stand, the empty practice box, the desk and light identical).",
         """SCENE:
MEDIUM shot at desk level. THE NOTEBOOK's right-hand page with the big empty practice box fills the LEFT 60% of the frame, facing the camera flat and sharp. MONGLE sits close in the lower-RIGHT, its dome leaned right up to the page, its glossy black bead eyes huge and round in surprise, one light-blue felt sweat drop on its side, a little blush. Marin is not in this shot."""),
  's3': ("Attached images in order: (1) Mongle reference, (2) the wide panel of this same desk (keep the notebook, the empty practice box and the light identical).",
         """SCENE:
EXTREME CLOSE-UP on THE NOTEBOOK's right-hand page, the empty practice box filling the middle of the frame, flat and facing the camera. THE MOON is bursting OUT of the page toward the camera in the upper-middle of the box, tilted, as if it just popped out of the paper (the page dimples softly where it came out). At the bottom-RIGHT edge of the frame only the top of MONGLE's coral dome and its two big round glossy black bead eyes peek in, wide with shock. Marin is not in this shot."""),
  's4': ("Attached images in order: (1) Mongle reference, (2) the moon panel of this story (keep THE MOON identical — same butter-yellow felt crescent, same size), (3) the wide panel of this same desk (keep the notebook and the light identical).",
         """SCENE:
MEDIUM shot at desk level. On the LEFT, THE NOTEBOOK's page with the empty practice box, flat to the camera. THE MOON-CHICKEN (the same butter-yellow felt crescent moon, now with a small red felt chicken comb on its top tip and two small orange felt chicken feet underneath) is hopping OUT of the page toward the desk in mid-air. MONGLE sits on the desk at the CENTER-RIGHT, squeezing hard as if trying to say two sounds at once: its whole dome scrunched tight, bead eyes squeezed into effortful curves, a light-blue felt sweat drop. Marin is not in this shot."""),
  's5': ("Attached images in order: (1) Mongle reference, (2) Marin reference, (3) the moon-chicken panel of this story (keep THE MOON and THE MOON-CHICKEN identical), (4) the wide panel of this same desk (keep the notebook, the flyer and the light identical).",
         """SCENE:
WIDE shot at desk level, straight on, a lively little chaos. THE NOTEBOOK stands on its stand at the LEFT. THE MOON and THE MOON-CHICKEN are bouncing across the desk in mid-air in the middle of the frame. The felt pencil cup at the far left has tipped over and three felt pencils are rolling on the desk. MONGLE sits in the CENTER-front, eyes wide and flustered, a sweat drop. MARIN strides in from the RIGHT with one small beige felt arm stretched straight out toward the bouncing moons like a firm "stop!", its yellow lens eyes narrowed. THE FLYER still lies at the front-left. Mongle's wool surface must look SMOOTH and finely felted like the reference — only tiny soft short fuzz, NO curly loops, NO coarse curled fibers, NO swirls on its body."""),
  's6': ("Attached images in order: (1) Marin reference, (2) the eraser close-up of this story (keep the small soft pink felt eraser identical), (3) the moon-chicken panel of this story (keep THE MOON and THE MOON-CHICKEN identical), (4) the wide panel of this same desk (keep the notebook, its empty practice box and the light identical).",
         """SCENE:
MEDIUM shot at desk level. In the CENTER-LEFT, THE NOTEBOOK's right-hand page with the big empty practice box, flat to the camera and sharp. MARIN stands at the LEFT edge of the notebook, slightly in front of it, and reaches its small beige felt arm in from the LEFT to press the small soft pink felt eraser flat against the page in the LOWER-LEFT QUARTER inside the practice box (the eraser's long side horizontal, covering about one sixth of the box width). The RIGHT half of the practice box stays completely clear — no arm, no body, nothing in front of it. On the RIGHT half of the desk, THE MOON and THE MOON-CHICKEN are vanishing: each is bursting softly into a small cloud of loose fluffy cream wool tufts, half dissolved, as if gently going poof. Mongle is not in this shot."""),
  's7': ("Attached images in order: (1) Mongle reference, (2) the wide panel of this same desk (keep the notebook, the empty practice box and the light identical).",
         """SCENE:
MEDIUM shot at desk level. THE CHICKEN has just popped OUT of THE NOTEBOOK's page and stands proudly on the top edge of the notebook in the upper-middle of the frame, its little felt wings spread wide, chest puffed, glossy bead eyes bright. The page behind it dimples softly where it came out. MONGLE sits on the desk in the lower-RIGHT, looking up at the chicken with sparkling delighted eyes curved in joy and a pink blush. Marin is not in this shot. The moon is not in this shot."""),
  's8': ("Attached images in order: (1) Mongle reference, (2) the chicken panel of this story (keep THE CHICKEN identical), (3) the moon panel of this story (keep THE MOON identical).",
         """SCENE:
EXTREME CLOSE-UP at desk level. THE CHICKEN stands on the LEFT on the notebook's top edge, turning its head in surprise. On the RIGHT, THE MOON is bursting out of the notebook page again, tilted, right next to the chicken. In the lower-middle, MONGLE's coral dome and its huge round glossy black bead eyes stare up in shock, a sweat drop. Marin is not in this shot."""),
  's9': ("Attached images in order: (1) Mongle reference, (2) Marin reference, (3) the chicken panel of this story (keep THE CHICKEN identical), (4) the moon panel of this story (keep THE MOON identical), (5) the wide panel of this same desk (keep the notebook, the flyer and the light identical).",
         """SCENE:
WIDE shot at desk level, straight on. MONGLE sits at the front-LEFT right beside THE FLYER, its dome turned happily toward the flyer's chicken-skillet picture, eyes curved in hungry joy, a blush. In the CENTER, THE CHICKEN, standing on the desk in front of the notebook stand, has seen the flyer picture and is FAINTING backward stiffly, about to land flat on its back, both orange feet lifting up, its eyes shut in two simple curved lines. THE MOON rests quietly on the desk at the right of the notebook stand. MARIN stands on the RIGHT covering its yellow lens eyes with both small beige felt hands. THE NOTEBOOK stands on its stand behind."""),
  's10': ("Attached images in order: (1) Mongle reference, (2) the chicken panel of this story (keep THE CHICKEN identical), (3) the eraser panel of this story (keep the small soft pink felt eraser identical), (4) the wide panel of this same desk (keep THE FLYER card, its skillet picture and the desk identical).",
          """SCENE:
HIGH-ANGLE CLOSE-UP looking down at about 60 degrees onto THE FLYER card lying flat on the honey-wood desk; the flyer fills the lower-middle of the frame, and its plain cream felt TOP MARGIN above the skillet picture is wide, flat and completely EMPTY (a name label will be added there later). THE CHICKEN lies on its back on the desk at the LEFT edge of the flyer, pretending to be fainted, both orange feet up — but ONE of its glossy bead eyes is slyly half open, peeking, while the other stays shut. One of its small felt wings is stretched out pushing a small soft pink felt eraser flat onto the RIGHT half of the flyer's empty top margin, as if rubbing something out. MONGLE peeks in from the RIGHT edge, its coral dome tilted in puzzlement, bead eyes round and confused. Marin is not in this shot."""),
  's10e': ("Attached images in order: (1) Mongle reference, (2) the previous panel of this same shot (keep framing, light, the flyer, the chicken, the eraser and Mongle identical), (3) the moon panel of this story (keep THE MOON identical).",
          """SCENE:
The SAME high-angle close-up as the attached previous panel — same camera, same framing, same light, same flyer, same chicken lying on its back at the left, same pink eraser on the flyer's top margin, same Mongle at the right. ONLY these change: THE MOON has just dropped down and landed right on the skillet picture of the flyer, lying in the pan among the chicken pieces like the dish's main ingredient (tilted, a tiny felt sweat drop on its side). THE CHICKEN now has BOTH bead eyes open and one wing pressed to its chest in relief. MONGLE's bead eyes are wide and round in surprise. Marin is not in this shot. Mongle's wool surface must look SMOOTH and finely felted like the reference — only tiny soft short fuzz, NO curly loops, NO coarse curled fibers, NO swirls on its body."""),
  's7a': ("Attached images in order: (1) Mongle reference, (2) the panel of this same shot (keep framing, camera, light, the notebook, its stand, the desk props and Mongle's position identical).",
          """SCENE:
The SAME medium shot as the attached panel — same camera, same framing, same light, same notebook on its stand, same pencil cup, same flyer, same lamp, and MONGLE in the same place in the lower-RIGHT. ONLY these change: THE CHICKEN is NOT there yet — the top edge of the notebook is empty, and in the middle of the notebook's right-hand page the felt page bulges softly outward toward the camera with a warm golden glow, as if something is about to pop out. MONGLE leans forward toward the notebook with its eyes squeezed in effort and a little blush, as if shouting a word. Marin is not in this shot."""),
}

for k, (att, scene) in SHOTS.items():
    (HERE / f'{k}.txt').write_text(f"{HEAD}\n{att}\n\n{scene}\n{TAIL}\n", encoding='utf-8')
print('지시문', len(SHOTS), '장')
