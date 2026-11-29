# E53 「막차 · 첫차」 그림 지시문 — python -I -X utf8 _지시문만들기.py [이름…]
# 지킬 것: 몽글은 정본 그대로(쉴 때 코 · 입 없음, 팔 · 다리 · 손 · 목 없음, 흰자 없는 검은 구슬 눈 — 감정이 바뀌는 칸만 입 · 땀 · 눈물),
# 고리 · 구멍 · 빽빽한 점 무늬 없음(유호님 11-20), 칸마다 샷 크기 · 높이 · 방향을 바꾼다(짜임 「더 먹어」 11-26).
# 스캔 조건(11-17): ⑴ 첫 칸은 승강장 쪽 — 몽글이 열차 안에 탄 것처럼 보이지 않게 ⑵ 같은 지하 역 ⑶ 「막차 놓침 → 찜질방 → 첫차」 세 박자, 끝은 E38과 다르게.
# 양머리: 수건을 양 귀 모양으로 만 찜질방 머리 수건 — 몽글 머리 위에 모자처럼 얹힌다(팔다리가 아니다).
# 참고 그림: 몽글 정본(docs/캐릭터/정본_4K/몽글_본체.png를 1024px jpg로) 한 장. 찜질방 · 첫차 손님은 같은 옷차림의 이름 없는 무리.
import sys
from pathlib import Path

HEAD = """Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a needle-felt miniature diorama photographed with a macro lens, portrait 9:16, gentle depth of field, cosy handmade felt-and-wool textures everywhere, cute but not babyish (for young adults learning Korean).
"""
STATION = """PLACE: one underground Seoul subway platform (the same platform in every station panel): a row of glass platform screen doors with brushed-silver frames along the platform edge, a felt subway train behind them — silver carriages with one green stripe — pale cream felt wall tiles, a long plain wooden bench, a staircase coming down on one side. Absolutely no readable signs, screens or route maps (blank plain panels only)."""
NIGHT = "LIGHT: almost midnight — the platform is nearly empty, cool white station light with soft shadows."
DAWN = "LIGHT: very early morning before the first train — the same platform, quiet, a soft cool blue-grey light mixed with the warm station lamps."
SAUNA = """PLACE: a big warm Korean 24-hour sauna resting hall (a jjimjilbang): a honey-coloured wooden floor, thin rolled felt sleeping mats in neat rows, low warm lamps, a woven basket of brown roasted eggs and paper cups of rice drink on a low tray. Many felt Korean adults of different ages rest or sleep on the mats, ALL wearing the same loose apricot-orange felt sauna T-shirts and shorts, and ALL wearing a soft pale-pink felt towel rolled into the classic Korean 'sheep head' (yangmeori) shape — two round rolled buns on either side of the head like little sheep ears."""
MONGLE = """MONGLE: the coral needle-felted wool ghost-shaped mascot in the mascot reference image — use it ONLY for its body shape, coral wool colour, fine short smooth felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, and glossy black bead eyes with NO whites. Keep its squat proportions exactly: a soft round dome about as wide as it is tall (not a tall bell). At rest Mongle has NO nose and NO mouth. Mongle has NO arms, NO legs, NO hands, NO fins and NO neck, ever — its sides are always smooth and round. It moves only by hopping, leaning and squashing its whole dome body."""
TOWEL = "Mongle wears a small soft pale-pink felt towel rolled into the same 'sheep head' shape, sitting on top of its dome like a little hat (two round rolled buns on either side) — the towel is not a limb."
LAYOUT = "LAYOUT: keep the TOP 22% of the image calm and plain (soft out-of-focus wall, ceiling or tiles) — titles will be added there later."
TAIL = """
Everything is needle-felt and wool craft, no glossy realistic surfaces. Absolutely no text, letters, numbers, clocks with digits, symbols, question marks, speech bubbles, emoji or watermarks anywhere (no writing on the train, doors, walls, signs or towels). No real brand, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no perforated panels, no bubbles). Keep open bead eyes plain glossy black with no whites."""
MG = "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only)."

PANELS = {
  "e1": ([STATION, NIGHT, MONGLE], MG,
    """WIDE shot at platform level from the far end of the platform: on the LEFT, MONGLE bounces down the last steps of the staircase in a hurry, eyes wide and round, a felt sweat drop on its dome (its feeling has changed: panic). On the RIGHT, the last train stands at the platform with its glass platform screen doors and train doors still OPEN, warm light spilling out. Nobody else on the platform."""),
  "e2": ([STATION, NIGHT, MONGLE], MG,
    """MEDIUM shot from the platform side, at Mongle's height: MONGLE leans far forward mid-hop toward an open glass platform screen door just ahead of it, eyes wide, small open felt mouth (its feeling has changed: desperate hurry); the doors are open and the inside of the train is a soft warm blur. MONGLE stays on the PLATFORM side, clearly outside the train."""),
  "e3": ([STATION, NIGHT, MONGLE], MG,
    """MEDIUM shot from BEHIND and slightly beside MONGLE, on the platform: the glass platform screen doors in front of Mongle are firmly CLOSED, and through them the silver train with its green stripe is pulling away (carriages softly streaked). Mongle stands frozen at the closed doors, seen from behind, its dome slumping. Mongle is clearly on the platform, NOT inside the train."""),
  "e4": ([STATION, NIGHT, MONGLE], MG,
    """WIDE shot from HIGH ABOVE at the end of the platform: the train is gone, the glass doors closed, the platform totally empty and long. Small in the middle of the frame, MONGLE sits alone on the plain wooden bench, its eyes drooping under little felt lids, a tiny sad wobbly felt mouth (its feeling has changed: gloom)."""),
  "e5": ([SAUNA, MONGLE, TOWEL], MG,
    """WIDE shot from slightly HIGH ABOVE across the jjimjilbang floor: rows of felt adults in apricot-orange sauna clothes and pink sheep-head towels rest on their mats. In the middle front, MONGLE sits on its own felt mat wearing its pink sheep-head towel, very pleased, eyes curved into happy arcs, a soft pink blush, a small happy open smile (its feeling has changed: cosy delight), next to the basket of brown roasted eggs and a paper cup of rice drink."""),
  "e6": ([SAUNA, MONGLE, TOWEL], MG,
    """EXTREME CLOSE-UP at floor level: MONGLE fast asleep on its felt mat with its pink sheep-head towel slightly crooked, eyes as two short curved dark stitched lines, completely relaxed, its dome gently squashed flat. In the soft background, sleeping felt people with pink sheep-head towels."""),
  "e7": ([STATION, DAWN, MONGLE, TOWEL], MG,
    """MEDIUM-WIDE shot at platform level from the side: MONGLE, still wearing its pink sheep-head towel, sits upright and proud right in front of a CLOSED glass platform screen door at the very front of the queue line, eyes open and determined, face at rest (no mouth). The tunnel side behind the doors is still empty. Nobody else on the platform."""),
  "e8": ([STATION, DAWN, MONGLE, TOWEL], MG,
    """CLOSE-UP from slightly BEHIND MONGLE's shoulder-side on the platform: the first train has just stopped behind the glass screen doors, and the doors are sliding OPEN. Mongle, in its pink sheep-head towel, leans forward eagerly, eyes wide and shining (still plain black beads), a small open excited mouth (its feeling has changed: excitement). The inside of the carriage is still out of focus."""),
  "e9": ([STATION, DAWN,
          "INSIDE THE CARRIAGE: a felt subway carriage with long benches along both sides and hanging grab handles, PACKED with sleepy felt adults of different ages, ALL in the same apricot-orange felt sauna clothes and ALL wearing pale-pink felt sheep-head towels — the very same crowd from the jjimjilbang.", MONGLE, TOWEL], MG,
    """MEDIUM shot from the PLATFORM looking straight INTO the open doors of the carriage: the carriage is packed with the sleepy sheep-head-towel crowd, and every one of them has turned to look at the door with drowsy half-closed eyes. In the bottom-left foreground, the back of MONGLE's dome with its own pink sheep-head towel, about to step in."""),
  "e9p": ([STATION, DAWN,
           "INSIDE THE CARRIAGE: a felt subway carriage with long benches along both sides and hanging grab handles, PACKED with sleepy felt adults, ALL in apricot-orange felt sauna clothes and pale-pink felt sheep-head towels — copy the carriage and the crowd from the attached carriage panel.", MONGLE, TOWEL],
    "Attached images in order: (1) the mascot reference (body shape, wool, hem stitch and bead eyes only), (2) the carriage panel (copy its carriage, benches, light and sheep-head-towel crowd), (3) the platform panel (copy the open doors and the platform seen behind).",
    """MEDIUM CLOSE-UP from INSIDE the carriage at floor level, looking back toward the open doors: MONGLE, in its pink sheep-head towel, has just hopped in through the open doorway from the platform and lands on the carriage floor just inside the door, its whole dome squashed a little from the landing, eyes round and curious. On the long bench right beside the door, two sleepy sheep-head-towel passengers lean apart with drowsy half-closed eyes, opening one small free gap on the bench between them. Behind Mongle, through the open doors, the quiet dawn platform is softly out of focus."""),
  "e10": ([STATION, DAWN,
           "INSIDE THE CARRIAGE: a felt subway carriage with long benches along both sides and hanging grab handles, PACKED with sleepy felt adults, ALL in apricot-orange felt sauna clothes and pale-pink felt sheep-head towels.", MONGLE, TOWEL], MG,
    """WIDE shot INSIDE the carriage from the far end: MONGLE, in its pink sheep-head towel, sits snugly in the one free spot in the middle of the long bench between two sheep-head-towel passengers, perfectly blending in, eyes curved into content happy arcs, a soft blush (its feeling has changed: belonging). All the passengers doze with matching pink sheep-head towels. The doors are closed."""),
}


def main():
    names = sys.argv[1:] or list(PANELS)
    here = Path(__file__).parent
    for n in names:
        world, refs, scene = PANELS[n]
        text = HEAD + "\n" + "\n".join(world) + "\n" + LAYOUT + "\n\n" + refs + "\n\nSCENE:\n" + scene + "\n" + TAIL + "\n"
        (here / f"{n}.txt").write_text(text, encoding="utf-8")
        print("썼음", n)


if __name__ == "__main__":
    main()
