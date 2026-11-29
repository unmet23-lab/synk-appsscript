# M85 「한 입만」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 눈물),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(유호님 11-20), 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26),
# 룸메이트는 「배달」(M63)의 룸메이트 뿌리 그림 하나를 모든 칸 얼굴 · 옷 참고로(박하색 잠옷).
# 참고 그림 차례: 룸메이트 뿌리(LAB_배달_mn_20261120/판/룸메뿌리_165205.png) → 몽글 정본(docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로).
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
WORLD = """WORLD (same in every panel): a small Seoul studio room late at night, the same room as the background of the roommate reference: a single bed with a mustard-yellow felt blanket, a plain white wall, window blinds with faint blue city light, one warm desk lamp. In the middle of a plain grey felt floor mat stands a small round low wooden folding table (a Korean floor table). On the table: ONE classic Korean golden-yellow dented aluminium ramen pot with two small side handles (its lid lies flipped beside it), full of wavy golden felt noodles in orange-red felt broth with a soft yellow felt egg on top, and a pair of plain wooden chopsticks. No steam, no smoke.
CHARACTERS (keep identical in every panel they appear in):
- THE ROOMMATE: the needle-felted Korean young man in the roommate reference image — keep his face, short straight black wool hair with the small tuft at the crown, black bead eyes, short straight black eyebrows, small rounded nose, pink cheeks and loose mint-green felt pajamas with thin cream piping and cream buttons EXACTLY, bare felt feet. He has real little felt arms and hands. His face stays clearly visible.
- MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat proportions exactly: a soft round dome about as wide as it is tall (not a tall bell). At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round. It sits directly on the floor mat beside the low table, its scalloped hem resting flat, nothing showing under it.
LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus wall or blinds) — titles will be added there later.
"""
TAIL = """
Only the characters named in this panel, nobody else. Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, question marks, speech bubbles, emoji or watermarks anywhere (no writing on the pot, the box, the phone or the walls). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no sesame seeds, no bubbles in the broth). Keep open bead eyes plain glossy black with no whites."""
RM = "the roommate reference (his face, hair, pajamas and build)"
MG = "the mascot reference (body shape, wool, hem stitch and bead eyes only)"

PANELS = {
  "r1": (f"Attached images in order: (1) {MG}.",
    """WIDE shot at EYE LEVEL, slightly from the side, the whole low table and the bed behind: MONGLE alone sits on the floor mat right in front of the table, facing the FULL ramen pot, delighted — its eyes curved into happy upside-down arcs, a soft pink felt blush on its cheeks, a small happy open felt smile (its feeling has changed: joy). The pot is brimming with noodles and the egg. The roommate is NOT in this panel."""),
  "r2": (f"Attached images in order: (1) {RM}, (2) {MG}.",
    """MEDIUM shot at the roommate's eye level from the front-left: THE ROOMMATE kneels on the mat right beside the low table, leaning toward the full ramen pot, both palms pressed together in front of his chest, begging with big hopeful round eyes and a small pleading pout — a sweet puppy-like 'please' face. On the right edge of the frame, part of MONGLE is visible beside the pot, eyes open and round, face at rest (no mouth). The full pot sits between them."""),
  "r3": (f"Attached images in order: (1) {RM}.",
    """EXTREME CLOSE-UP from HIGH ABOVE looking down into the golden aluminium pot (the pot fills most of the frame): THE ROOMMATE's felt hand with the wooden chopsticks has just lifted a HUGE tangle of golden noodles high out of the broth, far more than one bite, noodles hanging long. The edge of his mint-green pajama sleeve is visible. The pot is still mostly full. MONGLE is not in this panel."""),
  "r4": (f"Attached images in order: (1) {MG}.",
    """CLOSE-UP from a LOW angle on MONGLE's face, seen from across the table, the rim of the pot soft and out of focus in the foreground: Mongle stares at the pot in shock — its glossy black bead eyes wide and round, one felt sweat drop on the side of its dome, its small felt mouth a tiny worried open line (its feeling has changed: shock). Keep Mongle's body exactly as tall as in the mascot reference: from the eyes down to the scalloped hem is as long as from the top of the dome to the eyes — never squashed low or wide. Behind it the bed and the mustard blanket, softly out of focus."""),
  "r5": (f"Attached images in order: (1) {RM}, (2) {MG}.",
    """WIDE shot from the RIGHT side at floor level: THE ROOMMATE, sitting on the mat, lifts the WHOLE golden ramen pot up with both hands by its side handles, tilting it toward his open mouth, cheeks already puffed, a greedy happy face. The pot is about half full now. Beside him on the left, MONGLE watches with wide round eyes, a felt sweat drop on its dome, its small mouth open in alarm. The low table is empty except the flipped lid and the chopsticks."""),
  "r6": (f"Attached images in order: (1) {RM}.",
    """EXTREME CLOSE-UP of THE ROOMMATE's face and the pot, slightly from below: he has tipped the golden aluminium pot almost upside down over his face, drinking the very last of the orange broth, eyes squeezed shut in bliss, pink cheeks puffed. Only the bottom of the pot faces the camera. MONGLE is not in this panel."""),
  "r6p": (f"Attached images in order: (1) {RM}, (2) the empty-pot panel (copy its golden pot, chopsticks, flipped lid and low wooden table exactly).",
    """CLOSE-UP from HIGH ABOVE, looking down at an angle onto the top of the low wooden table: THE ROOMMATE's two felt hands, in loose mint-green pajama sleeves with cream piping entering from the top-left of the frame, hold the golden aluminium ramen pot by its two side handles and are just setting it down on the table — the pot is a finger's width above the tabletop. The pot is completely EMPTY and clean inside (no noodles, no broth, no egg), the two wooden chopsticks already lie across its rim, the flipped lid lies on the table to the right. Only his hands and forearms are visible, not his face. At the far edge of the table, softly out of focus, the top of MONGLE's coral wool dome and its two glossy black bead eyes peek over (face at rest, no mouth)."""),
  "r7": (f"Attached images in order: (1) {MG}.",
    """CLOSE-UP straight on at MONGLE's eye level: Mongle sits behind the low table, and right in front of it stands the golden aluminium ramen pot, now completely EMPTY and clean inside, chopsticks lying across it. Mongle is heartbroken and indignant: its glossy black bead eyes wide and trembling, ONE felt teardrop at the corner of an eye, its small felt mouth wide open as if shouting (its feeling has changed: outrage). Behind it, softly out of focus, the bed and the mustard blanket."""),
  "r8": (f"Attached images in order: (1) {RM}.",
    """MEDIUM CLOSE-UP of THE ROOMMATE from the front at eye level, sitting on the mat by the low table: he grins sheepishly, one hand rubbing the back of his head, the other hand holding a plain dark felt smartphone up near his face with its screen turned toward himself (screen not visible to the camera). The empty ramen pot sits on the table in front of him. MONGLE is not in this panel."""),
  "r9": (f"Attached images in order: (1) {RM}, (2) {MG}.",
    """WIDE shot from slightly HIGH ABOVE, the whole low table: an open plain kraft-brown felt takeaway box FULL of golden crispy felt fried chicken pieces sits in the middle of the table (no print, no logo on the box). THE ROOMMATE, sitting on the left, slides the box toward MONGLE with both hands, smiling apologetically. MONGLE, on the right, looks at the chicken, eyes round and sparkling-glossy (still plain black beads, no whites), face at rest. The empty ramen pot is pushed aside at the edge of the table."""),
  "r9m": (f"Attached images in order: (1) {RM}, (2) {MG}, (3) the chicken panel (copy its table, open kraft-brown box and golden felt fried chicken exactly).",
    """CLOSE-UP at table height from the front-right: MONGLE has dived head-first into the open kraft-brown felt chicken box on the low table — the front of its coral dome is buried in the golden felt fried chicken, only the back of its dome and its scalloped hem with the cream running stitch stick out of the box, the box bulging a little around it. The chicken pile is already half gone. On the left, softly out of focus, THE ROOMMATE sits frozen with one hand half raised toward the box, mouth open. The golden aluminium ramen pot stands at the front edge of the table and is completely EMPTY and clean inside — no noodles, no broth, no egg (the roommate ate it all earlier); the chopsticks lie across its rim. Nothing flies through the air."""),
  "r10": (f"Attached images in order: (1) {RM}, (2) {MG}.",
    """MEDIUM shot at table level from the front: MONGLE sits right behind the open kraft-brown felt chicken box, now completely EMPTY except a few crumbs of golden felt, its dome a little rounder and fuller, eyes curved into blissful happy arcs, a soft pink blush, a tiny satisfied closed felt smile (its feeling has changed: delight). Behind it on the left, THE ROOMMATE sits frozen in shock, mouth open, both hands still raised where he pushed the box. The golden aluminium ramen pot stands at the far edge of the table and is completely EMPTY inside — no noodles, no broth, no egg (the roommate ate it all earlier); its lid lies beside it."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        refs, scene = PANELS[n]
        text = HEAD + "\n" + WORLD + "\n" + refs + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print("썼음", n)


if __name__ == "__main__":
    main()
