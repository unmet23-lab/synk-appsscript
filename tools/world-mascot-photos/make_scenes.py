# 12-17 세 친구 장면 지시문: 프로필 · 환영 · 카페 셋 · 이야기 여섯 · 동네 물음 카드 넷 · 동네 지도 여섯.
# 사용: python make_scenes.py → p_*.txt, jobs_scene.json, jobs_ask.json, jobs_town.json
import json, os

ROOT = os.path.dirname(os.path.abspath(__file__))
PHOTO = ('It is a real photograph of a handmade miniature set (felt, wool, velvet, knit, wood, paper), shot with a 50mm lens look, natural soft light, '
         'shallow depth of field, gentle film grain. Warm, calm, slightly muted colours. Absolutely no letters, numbers, words, logos or symbols anywhere '
         'in the image (signs, books, tags and labels are blank).')
TRIO_REFS = ['ref/본체_mongle.jpg', 'ref/본체_noya.jpg', 'ref/본체_yuzu.jpg']
TRIO_NOTE = 'REFERENCE 1 is the real Mongle toy, REFERENCE 2 the real Noya toy, REFERENCE 3 the real Yuzu toy.'
P = {}

P['profile'] = f'''Image to generate: a square image made of exactly FOUR equal square photos in a precise 2 x 2 grid, separated by thin straight pure-white gutter lines about 12 pixels wide. No outer border, no text.
Each photo is a friendly ID-card portrait of one plush friend: head and upper body centred, the eyes in the middle of the frame (at about 45 percent of the height), the head filling about 70 percent of the frame width so it still reads as a small circle avatar. Plain backdrop of soft warm-grey felt with a gentle light falloff, soft even studio light from the front-left, a tiny soft shadow.
1. top-left: Noya with its relaxed default face - big amber glass cat eyes with vertical pupils, half-lidded, head tilted slightly.
2. top-right: Yuzu with its warm default face - two brown embroidered upward-curving smiling arcs on its cream knitted face, the green stem and leaf fully visible inside the photo.
3. bottom-left: Noya with a contented slow blink - both velvet eyelids closed into gentle upward arcs.
4. bottom-right: Yuzu with both eyes squeezed shut in joy, two brown embroidered chevrons like > and <.
{PHOTO}

{{{{MASCOTS}}}}
REFERENCE 1 is the real Noya toy, REFERENCE 2 the real Yuzu toy.
'''

P['welcome'] = f'''Image to generate: one square photograph.
The three friends welcome a new visitor at the open round wooden door of their small felt house: Noya sits upright on the left with its cream tail tip curled around its front paws and lifts one front paw in a small, cool hello; Mongle stands in the middle slightly in front with gentle smiling stitched-arc eyes; Yuzu stands on the right and waves one tiny rounded mitten arm, its brown embroidered eyes in warm smiling arcs on its cream face. They are on a little cream felt doormat on a stone step, warm light spills from inside the house behind them, a small potted sage plant beside the door. Morning daylight from the left, soft real contact shadows. Relative heights: Noya is the tallest, Yuzu a bit taller than Mongle. The group is centred and fills about 70 percent of the frame width, their lowest points at about 86 percent of the height, nothing cropped.
{PHOTO}

{{{{MASCOTS}}}}
{TRIO_NOTE}
'''

CAFE = 'a cosy felt neighbourhood cafe called "Cloud" (but no visible text): warm wood, cream walls, small hanging lamps, a felt espresso machine and cups in the background'
STRIP = 'Keep the important parts inside the middle band from 22 to 84 percent of the height because the image will be shown as a wide, short strip.'
P['cafe_counter'] = f'''Image to generate: one landscape 3:2 photograph.
The three friends stand side by side in front of the wooden order counter of {CAFE}. Left to right: Noya sitting upright, Mongle, Yuzu. They look up toward the counter, ready to order.
Composition: the friends are grouped in the left half of the frame, occupying about 40 percent of the frame width, their bodies between 30 and 82 percent of the frame height. The right half shows an empty part of the wooden counter top at the same height (drinks will be placed there later) with the softly blurred cafe behind. {STRIP}
{PHOTO}

{{{{MASCOTS}}}}
{TRIO_NOTE}
'''
P['cafe_window'] = f'''Image to generate: one landscape 3:2 photograph.
The three friends sit around a small round wooden table by a big sunny window inside {CAFE}. Mongle sits on a cushion on a chair, Noya sits upright on its chair with one front paw resting on the table next to a tiny espresso cup, and Yuzu sits snugly on its chair holding a small cream teacup between its two closed knit sleeves; all relaxed and chatting.
Composition: the friends are grouped in the left half of the frame, occupying about 40 percent of the frame width, their bodies between 30 and 82 percent of the frame height. The right half shows an empty part of the wooden table top at the same height (drinks will be placed there later) with the softly blurred cafe behind. {STRIP}
{PHOTO}

{{{{MASCOTS}}}}
{TRIO_NOTE}
'''
P['cafe_garden'] = f'''Image to generate: one landscape 3:2 photograph.
The three friends sit on top of a small wooden table on the garden terrace of {CAFE}, surrounded by felt potted plants and a little hedge, dappled daylight. Left to right: Noya sitting upright with its cream tail tip hanging over the table edge, Mongle, Yuzu with its knit cloak spread softly on the table.
Composition: the friends are grouped in the right half of the frame, occupying about 40 percent of the frame width, their bodies between 30 and 82 percent of the frame height. The left half shows an empty part of the wooden table top at the same height (drinks will be placed there later) with the softly blurred garden behind. {STRIP}
{PHOTO}

{{{{MASCOTS}}}}
{TRIO_NOTE}
'''

STORY_HEAD = '''Image to generate: a stop-motion contact sheet. Landscape 3:2 image made of exactly FOUR equal frames in a precise 2 x 2 grid, separated by thin straight pure-white gutter lines about 12 pixels wide. No outer border, no text.
All four frames are the SAME locked-off camera shot of the SAME miniature set: '''
STORY_TAIL = f''' The friends are placed left to right: Mongle, Noya (sitting upright, the tallest), Yuzu, at the same positions and sizes in every frame, their bodies between 30 and 86 percent of the frame height, together about 60 percent of the frame width, nothing cropped. Only who is talking changes:
1. top-left: nobody talks - all three calm with default faces (Mongle black bead eyes, Noya half-lidded amber cat eyes, Yuzu honey crescent eyes), looking at the scene.
2. top-right: Mongle talks - Mongle has lively smiling stitched-arc eyes and leans a tiny bit forward; the other two turn their heads slightly toward Mongle.
3. bottom-left: Noya talks - Noya lifts its chin a little with a sly, knowing look (eyelids lowered into narrow half-moons) and its cream tail tip flicks up into an S curve; the other two turn slightly toward Noya.
4. bottom-right: Yuzu talks - Yuzu's honey crescent eyes glow brighter, its hood tilts warmly and it lifts one closed knit sleeve as if explaining gently; the other two turn slightly toward Yuzu.
Light and set are identical in all frames. {PHOTO}

{{{{MASCOTS}}}}
{TRIO_NOTE}
'''
STORIES = {
    'story_cafe': 'the three friends are at the counter of a cosy felt cafe; on the counter is a cup topped with a big fluffy whipped-cream cloud that looks like a real little cloud.',
    'story_directions': 'the three friends stand on a quiet felt street corner; a wooden signpost stands at the far right edge of the set behind Yuzu, and its two blank arrow boards sit in the upper right corner of the frame (about 72 to 96 percent of the width, 4 to 26 percent of the height) - the upper board points right, the lower board points left; a big felt map lies open on the pavement in front of them, upside down.',
    'story_greetings': 'the three friends meet for the first time in a sunny little felt community hall; on a low table in front of them lie three blank felt name tags with ribbons.',
    'story_plans': 'the three friends are in front of the steps of a small felt library building with a big round clock above the door showing three o\'clock (hands only, no numbers).',
    'story_store': 'the three friends are in the aisle of a small bright felt convenience store, shelves of small felt water bottles and snacks behind them, a little felt shopping basket on the floor next to Noya.',
    'story_transit': 'the three friends sit side by side on the seat of a green felt city bus; through the bus window behind them, out of focus, a road lined with flowering trees; a small red stop button on the pole beside them; above the window, across the upper right part of the frame (about 45 to 95 percent of the width, 2 to 10 percent of the height), a long dark rectangular LED destination display panel glows faintly with no text on it.',
}
for k, v in STORIES.items():
    P[k] = STORY_HEAD + v + STORY_TAIL

# 동네 물음 카드: 몽글 판(ref/무대_*)과 같은 세트 · 같은 자리에 노야 또는 유주 한 친구만
ASK_SET = {
    'consent': ('landscape 3:2', 'a cosy wooden felt room with a sunny window and a potted plant on the left, a small framed felt picture on the wall, a striped woven rug on the floor. On a small low wooden bench stands a big open felt picture book; its two pages are embroidered only with small simple pictures - a sun, a teacup, a leaf, a crescent moon, an hourglass, a little hammer and a heart in a speech bubble.'),
    'taste': ('square 1:1', 'a sunny felt cobblestone lane of a miniature hanok village in warm late-afternoon light: blue-grey tiled hanok roofs and a little wooden cafe behind, potted felt flowers along a low stone wall, softly out of focus.'),
}
ASK_ACT = {
    ('noya', 'consent'): 'Noya sits upright on the rug on the left side, right next to the bench, and gently touches the edge of the open book with one front paw, looking at the camera with its half-lidded amber eyes. Its cream tail tip curls around its side. The book stays on the right.',
    ('yuzu', 'consent'): 'Yuzu stands on the rug on the left side, right next to the bench, and gently touches the edge of the open book with one tiny rounded mitten arm, its brown embroidered eyes in warm smiling arcs toward the camera. The book stays on the right.',
    ('noya', 'taste'): 'Noya sits upright on the cobblestones facing the camera; beside it on the stones stands a tiny white espresso cup on a saucer, and Noya points at the cup with one front paw, its cream tail tip lifted in a pleased little S curve.',
    ('yuzu', 'taste'): 'Yuzu stands on the cobblestones facing the camera; beside it on the stones sits a small cream teacup on a saucer with a thin curl of steam, and Yuzu points at the teacup with one tiny rounded mitten arm.',
}
for (tid, kind), act in ASK_ACT.items():
    n = {'noya': 'Noya', 'yuzu': 'Yuzu'}[tid]
    shape, scene = ASK_SET[kind]
    P[f'ask_{tid}_{kind}'] = f'''Image to generate: one {shape} photograph.
The scene: {scene}
{act}
REFERENCE 2 shows the exact same set, camera, framing and lighting with a different friend (Mongle) in it - recreate that set, camera angle, light and composition, but the friend in the picture is {n} only (Mongle is NOT in this picture). {n} is at the same place and about the same size as the friend in REFERENCE 2, fully visible, resting on the ground.
It is a real photograph of a handmade miniature set (felt, wool, velvet, knit, wood, paper), shot with a 50mm lens look, warm natural soft light, shallow depth of field, gentle film grain. Absolutely no letters, numbers, words, logos anywhere.

{{{{MASCOTS}}}}
Only {n} appears in this image. REFERENCE 1 is the real {n} toy - copy its body, colours and materials exactly.
'''

# 동네 지도: 지금 지도의 세 친구 둘레 조각에서 왼쪽 까몽과 오른쪽 마린만 노야와 유주로
LIGHT = {'': 'bright daytime', '-evening': 'warm golden evening light', '-night': 'blue night light with warm shop-window glow'}
for place in ['land', 'port']:
    for t, light in LIGHT.items():
        P[f'town_{place}{t}'] = f'''Image to generate: one square 1:1 image, an edited copy of REFERENCE 1.
REFERENCE 1 is a close crop of a photographed miniature felt town ({light}). Keep EVERYTHING in it exactly the same - same camera, framing, scale, lighting, colours, pavement, buildings, plants and the coral ghost Mongle in the middle, in exactly the same place and pose.
Change ONLY the two friends beside Mongle:
- the small dark-brown furry dragon creature on the LEFT (with green eyes and olive wings): replace it with the Noya toy shown in REFERENCE 2 - a slender midnight-indigo velvet cat spirit sitting upright on the same spot, its cream tail tip curled around its front paws, half-lidded amber cat eyes, about 1.4 times Mongle's height. Remove the old creature's wings and tail completely.
- the navy round-helmet figure with yellow lens eyes on the RIGHT: replace it with the Yuzu toy shown in REFERENCE 3 - a small cone-shaped yuzu-yellow ribbed knit hooded fairy standing on the same spot, glowing honey crescent eyes inside the dark hood, about 1.2 times Mongle's height. Remove the old helmet figure, its pouch and its flower completely.
Where the old figures were larger than the new ones, the pavement and the background show through as normal.
Noya and Yuzu must sit in the scene's own light ({light}) with the same colour temperature, grain and soft contact shadows as Mongle - never pasted on.

{{{{MASCOTS}}}}
REFERENCE 2 is the real Noya toy and REFERENCE 3 the real Yuzu toy - copy their bodies, colours and materials exactly.
'''

if __name__ == '__main__':
    for k, v in P.items():
        open(os.path.join(ROOT, f'p_{k}.txt'), 'w', encoding='utf-8').write(v)
    scene = [{'name': 'profile', 'prompt': 'p_profile.txt', 'refs': ['ref/본체_noya.jpg', 'ref/본체_yuzu.jpg']},
             {'name': 'welcome', 'prompt': 'p_welcome.txt', 'refs': TRIO_REFS}]
    scene += [{'name': k, 'prompt': f'p_{k}.txt', 'refs': TRIO_REFS} for k in ['cafe_counter', 'cafe_window', 'cafe_garden']]
    scene += [{'name': k, 'prompt': f'p_{k}.txt', 'refs': TRIO_REFS} for k in STORIES]
    ask = [{'name': f'ask_{t}_{k}', 'prompt': f'p_ask_{t}_{k}.txt', 'refs': [f'ref/본체_{t}.jpg', f'ref/무대_{k}.jpg']} for (t, k) in ASK_ACT]
    town = [{'name': f'town_{p}{t}', 'prompt': f'p_town_{p}{t}.txt', 'refs': [f'town/town_{p}{t}_in.png', 'ref/본체_noya.jpg', 'ref/본체_yuzu.jpg']}
            for p in ['land', 'port'] for t in LIGHT]
    for name, jobs in [('jobs_scene.json', scene), ('jobs_ask.json', ask), ('jobs_town.json', town)]:
        json.dump(jobs, open(os.path.join(ROOT, name), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(len(P), 'prompts', len(scene), len(ask), len(town))
