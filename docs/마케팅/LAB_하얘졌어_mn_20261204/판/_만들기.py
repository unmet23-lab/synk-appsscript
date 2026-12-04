# -*- coding: utf-8 -*-
# M100 「떨릴 때 세 마디 — 머릿속이 하얘졌어」 시작 그림 지시문(GPT 이미지 · tools/그림굽기.js) — 12-04 07시 LAB 회차.
# 이 스크립트가 판/<칸>.txt를 쓴다. 참고 그림 순서는 장마다 「Attached images」 줄에 적는다.
# 굽기: 저장소 뿌리에서 node tools/그림굽기.js docs/마케팅/LAB_하얘졌어_mn_20261204 판/<칸>.txt <칸> 판/참고/몽글_본체.jpg [판/참고/마린_본체.jpg] [판/참고/까몽_본체.jpg]
import os

BASE = os.path.dirname(os.path.abspath(__file__))

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16, soft bright winter-morning window light, gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean).

WORLD (same in every panel): a small cozy Korean language school on the morning of a speaking test, entirely crafted from needle-felt and wool, with soft pale-mint and cream felt walls and warm honey-wood felt furniture. Two places:
- THE HALLWAY: a pale-mint felt wall with one plain honey-wood felt door (closed unless the scene says it is open; plain wood, no sign, no number, no window in it, a simple round honey-wood knob), and right beside the door a long low honey-wood felt bench against the wall. A felt window at the far end of the hallway shows soft out-of-focus falling snow.
- THE TEST ROOM (behind that door): a small bright room with cream felt walls, a felt window with soft falling snow, one small honey-wood felt desk, and in front of the desk one round low honey-wood felt stool.

CHARACTERS (keep 100% identical to the attached canon reference images in every panel they appear in):
- MONGLE (the nervous student): the coral-pink needle-felted wool dome-shaped mascot in the Mongle reference image — keep its coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and two glossy black bead eyes with NO whites. At rest Mongle has NO nose and NO mouth; when its feeling changes, its eyes may widen, shrink, curve into happy arcs or squeeze shut into short curved stitched lines, and a small simple stitched felt mouth, ONE single light-blue felt sweat drop or pink blush may appear. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round, and it NEVER holds or grabs any object.
- MARIN (the friendly examiner): the cute needle-felted mascot in the Marin reference image — keep its deep navy-blue wool-felt diver helmet hood and its two large round plain sunny-yellow matte felt lens eyes (solid matte yellow felt discs with NO inner rings, NO holes, NO pupils), its oatmeal-beige wool-felt body with small felt arms, small hands and short legs. Marin has no mouth. For this story Marin is the examiner: it holds one plain cream felt clipboard with a blank cream felt sheet on it (nothing written on it); its little daisy pouch is not worn.
- KKAMONG (the next student, only where named): the small dark-brown fluffy needle-felted baby dragon-bat mascot in the Kkamong reference image — two pointed ears, small lime-green felt bat wings, a curled tail with small lime-green triangular felt spikes, round glossy black eyes with a thin lime-green felt rim. Kkamong has NO arms and NO hands — only its two small wings and its tail.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (soft plain pale-mint or cream felt wall) — titles and speech bubbles will be added later.
"""

TAIL = """
Only the characters named in this panel, nobody else. Everything is handmade needle-felt and wool miniature craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, symbols, clock faces, signs, speech bubbles, emoji or watermarks anywhere. No real brands, no logos, no flags. No glasses, no rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no grids, no buttons with holes). No steam, no smoke, no fire, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites, and Mongle has NO arms and NO legs."""

M = "(1) Mongle reference"
MR = "Attached images in order: (1) Mongle reference, (2) Marin reference."
MO = "Attached images in order: (1) Mongle reference."
MK = "Attached images in order: (1) Mongle reference, (2) Kkamong reference."

SHOTS = {
  'c1': (MK, """SCENE:
WIDE shot of THE HALLWAY at a slightly high angle. The plain honey-wood door is closed on the RIGHT side of the frame. On the long honey-wood bench right beside the door, MONGLE sits small and stiff at the end nearest the door, its scalloped hem resting on the bench. Mongle is very nervous: its glossy bead eyes are small and turned sideways toward the closed door, ONE single light-blue felt sweat drop on the side of its dome, a tiny wobbly stitched mouth pressed into a nervous line. At the far LEFT end of the same bench sits KKAMONG in its normal chocolate-brown colour, waiting its turn with its small wings folded tight against its sides and its ears slightly lowered, glancing at the door too. The middle of the bench is empty between them. Pale-mint felt wall, soft snowy window light at the far end of the hallway."""),
  'c2': (MO, """SCENE:
CLOSE-UP of MONGLE on the honey-wood bench in THE HALLWAY, Mongle filling the lower-centre of the frame. Mongle has squashed itself down low and flat on the bench in nervous fear, its dome pressed wider and shorter, its glossy bead eyes small and wobbly, ONE single light-blue felt sweat drop running down the side of its dome, pale cheeks, a tiny wavy stitched felt mouth. Pale-mint felt wall softly out of focus behind."""),
  'c3': ("Attached images in order: (1) Mongle reference, (2) Marin reference, (3) Kkamong reference.", """SCENE:
MEDIUM shot in THE HALLWAY from the bench side. On the RIGHT, the plain honey-wood door has just swung open inward, and MARIN leans out of the doorway with a friendly welcoming tilt of its helmet, holding the blank cream felt clipboard against its chest with one small hand and raising the other small hand in a gentle 'come in' gesture. In the LEFT foreground, MONGLE on the bench is seen from its side, looking up at Marin with wide startled glossy bead eyes, ONE single light-blue felt sweat drop. Further back on the same bench, small and slightly out of focus, KKAMONG in its normal chocolate-brown colour stretches its neck up to peek at the open door. Soft warm light spills out of the open door."""),
  'c4': (MO, """SCENE:
EXTREME CLOSE-UP straight on of MONGLE in THE HALLWAY, its dome filling most of the frame from the hem up, on the honey-wood bench. Mongle's glossy bead eyes are wide open and round in panic, a small open round stitched felt mouth, strong pink blush, ONE single light-blue felt sweat drop on its side. Its dome is slightly puffed up rounder than normal, as if its heart just thumped. Pale-mint felt wall softly out of focus behind."""),
  'c5': ("Attached images in order: (1) Mongle reference, (2) Marin reference, (3) Kkamong reference.", """SCENE:
WIDE shot of THE TEST ROOM, side view so both faces are visible. On the RIGHT, MARIN sits behind the small honey-wood desk, holding the blank cream felt clipboard up in both small hands and tilting its helmet kindly toward Mongle. On the LEFT, MONGLE sits on the round low honey-wood stool facing Marin, small and stiff, glossy bead eyes wide, ONE single light-blue felt sweat drop. Behind Mongle on the LEFT edge, the plain honey-wood door of the test room is left slightly ajar, and through the narrow gap KKAMONG (normal chocolate-brown colour) peeks in: only one pointed ear and one round glossy eye with its thin lime-green rim are visible at the gap. Cream felt walls, soft snowy window light behind the desk."""),
  'c6': (MO, """SCENE:
EXTREME CLOSE-UP straight on of MONGLE in THE TEST ROOM, sitting on the round honey-wood stool, its coral dome filling most of the frame. Mongle has frozen completely stiff in shock: glossy bead eyes wide and perfectly still, a tiny flat stitched felt mouth, no sweat drop. Its wool is still its normal coral-pink colour. Cream felt wall and soft snowy window light out of focus behind."""),
  'c6w': ("Attached images in order: (1) Mongle reference, (2) the panel to copy — keep EVERYTHING in it exactly the same (camera, framing, room, stool, light, Mongle's size, shape, pose, eyes and mouth) and change ONLY Mongle's wool colour.", """SCENE:
The exact same EXTREME CLOSE-UP panel as attached image (2), same camera and same everything, except that MONGLE's whole body is now pure snow-white wool from the top of its dome down to its scalloped hem — the same fine felted fuzz and the same shape, just drained of all colour like it turned white with shock. The thin running stitch on the hem is pale grey so it still shows. Its glossy black bead eyes and its tiny flat stitched mouth stay exactly the same. The room, the stool and the light do not change."""),
  'c7': (MO, """SCENE:
MEDIUM CLOSE shot of MONGLE in THE TEST ROOM, sitting on the round honey-wood stool in front of the small desk. Mongle's whole body is pure snow-white wool from the top of its dome down to its scalloped hem (the same felt fuzz and shape, only white; the hem stitch pale grey), and it sits slumped and dazed: its glossy black bead eyes small and blank, staring at nothing, a tiny flat stitched felt mouth slightly open. The edge of the honey-wood desk is in the RIGHT foreground. Cream felt wall and soft snowy window light behind."""),
  'c8': ("Attached images in order: (1) Marin reference.", """SCENE:
MEDIUM shot of MARIN sitting behind the small honey-wood desk in THE TEST ROOM, three-quarter view. Marin is gently laying the blank cream felt clipboard down flat on the desk with one small hand and raising the other small hand in a calm, reassuring 'take your time' gesture, its helmet tilted kindly to one side. Its yellow lens eyes stay plain matte yellow discs. Cream felt wall, soft snowy window light behind. Mongle is not in this shot."""),
  'c9e': (MO, """SCENE:
EXTREME CLOSE-UP straight on of MONGLE in THE TEST ROOM on the round honey-wood stool, its dome filling most of the frame. Mongle is back to its normal warm coral-pink wool colour all over and beaming with relief and pride: big happy curved arc eyes, a wide open happy stitched felt smile, bright pink blush, its dome stretched a little taller as it sits up straight. Cream felt wall and soft snowy window light out of focus behind."""),
  'c10': ("Attached images in order: (1) Mongle reference, (2) Kkamong reference.", """SCENE:
WIDE shot of THE HALLWAY at a slightly high angle, the same hallway as before. On the RIGHT, the plain honey-wood door stands open, and MONGLE (normal coral-pink colour) has just bounced out of the doorway onto the floor, happy curved arc eyes now turning into surprised round eyes. On the LEFT, on the long honey-wood bench, sits KKAMONG — the same baby dragon-bat with its two pointed ears, its small bat wings and its curled spiky tail — but its whole body, ears, wings and tail are pure snow-white wool, drained of all colour with nerves; it sits stiff and frozen with its small wings clamped to its sides, its glossy black eyes small and blank, staring straight ahead. Pale-mint felt wall, soft snowy window light at the far end."""),
  'k1': ("Attached images in order: (1) Kkamong reference.", """SCENE:
CLOSE-UP from inside THE TEST ROOM, looking at the edge of the plain honey-wood door, which stands slightly ajar on the LEFT side of the frame. Through the narrow gap KKAMONG (normal chocolate-brown wool, exactly like the reference: two pointed ears, round glossy black eyes with a thin lime-green felt rim, NO horns, NO spikes on its head, NO teeth, NO fangs) peeks in with its head and one small lime-green wing tip, staring wide-eyed into the room, its small felt mouth a tiny closed nervous line. The cream felt wall fills the right side, softly out of focus. Mongle and Marin are not in this shot."""),
  'k1w': ("Attached images in order: (1) Kkamong reference, (2) the panel to copy — keep EVERYTHING in it exactly the same (camera, framing, door, wall, light, Kkamong's size, pose, eyes and mouth) and change ONLY Kkamong's wool colour.", """SCENE:
The exact same CLOSE-UP panel as attached image (2), same camera and same everything, except that KKAMONG's whole head, ears and wing tip are now pure snow-white wool — the same fine felted fuzz and the same shape, just drained of all colour with nerves. Its glossy black eyes with the thin rim and its tiny closed mouth stay exactly the same. The door, the wall and the light do not change."""),

}


def main():
    for k, (att, scene) in SHOTS.items():
        txt = HEAD + "\n" + att + "\n\n" + scene + "\n" + TAIL + "\n"
        with open(os.path.join(BASE, k + '.txt'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(txt)
    print('지시문', len(SHOTS), '장')


if __name__ == '__main__':
    main()
