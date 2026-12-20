# 12-17 튜터 표정 판(3×2, 같은 장면 · 얼굴만 다름) 지시문: 노야(옛 까몽 자리)와 유주(옛 마린 자리), 일곱 자리.
# 사용: python make_prompts.py → p_<자리>_<튜터>.txt, jobs_tutor.json
import json, os

ROOT = os.path.dirname(os.path.abspath(__file__))
NAMES = {'noya': 'Noya', 'yuzu': 'Yuzu'}
POS = ['top-left', 'top-middle', 'top-right', 'bottom-left', 'bottom-middle', 'bottom-right']
# 표정표(ref/표정표_<id>.jpg) 칸: 노야 1 기본 2 기쁨 3 놀람 4 졸림 5 새침 6 민망 · 유주(12-20 유자 모양) 1 평온 2 신남 3 놀람 4 졸림 5 지시 6 정색
FACES = {
    'noya': [
        ('기본', 'relaxed default - big amber glass cat eyes with vertical black pupils, half-lidded in a calm, knowing look (chart cell 1)'),
        ('잔잔감음', 'eyes calmly closed in a soft blink - two relaxed, straight closed velvet eyelids, like dozing (chart cell 4)'),
        ('놀람', 'surprised - both amber eyes wide open and perfectly round, the black pupils grown big and round (chart cell 3)'),
        ('기쁨', 'quietly pleased - a slow, contented cat blink: both eyelids softly closed into gentle upward-curving arcs (chart cell 2)'),
        ('으쓱', 'sassy, judging look - the eyelids lowered even further into narrow half-moons and the amber eyes glancing sharply to one side (chart cell 5)'),
        ('민망', 'caught off guard - big round amber eyes looking away to the side, the eyelids lifted in a slightly worried way (chart cell 6)'),
    ],
    'yuzu': [
        ('기본', 'warm default - two brown embroidered upward-curving smiling arcs (chart cell 1)'),
        ('잔잔감음', 'resting - two brown embroidered arcs that sag DOWNWARD like a small letter U, softly closed eyes (the eyes of chart cell 4, but the head stays upright)'),
        ('놀람', 'surprised - two solid round brown embroidered dots, wide open (chart cell 3)'),
        ('기쁨', 'very happy - both eyes squeezed shut in joy as two brown embroidered chevrons pointing at each other, exactly like the two signs > and < (chart cell 2)'),
        ('집중', 'calm focus - two short, straight, perfectly level brown embroidered lines, steady and attentive (chart cell 6)'),
        ('민망', 'a little shy - two small solid brown dots, both moved clearly to the LEFT inside the cream face, so the eyes look away to the left side'),
    ],
}
BOOST = ' Make every frame\'s eyes clearly different from frame 1 so the expression change is obvious even at small size.'

HEAD = '''Image to generate: a stop-motion contact sheet. Landscape 3:2 image made of exactly SIX equal square frames in a precise 3 x 2 grid (3 columns, 2 rows), separated by thin straight pure-white gutter lines about 12 pixels wide. No outer border, no labels, no numbers, no text anywhere.

All six frames are the SAME locked-off camera shot of the SAME miniature set, like six consecutive frames of a stop-motion film where the animator only swaps {N}'s eye pieces. The set, the camera position, the lighting, the props and {N}'s body position, size, pose and shadow must be identical in all six frames. Only the eyes change.
'''
FRAMING = {
    'stage': 'Framing inside each frame: {N} is centred slightly left, sitting or standing on the surface with its lowest point at about 88 percent of the frame height and the top of its head (or the tip of its leaf) at about 42 percent of the frame height. The upper 38 percent of each frame is calm, empty background (a speech bubble will be placed there later). Nothing is cropped.',
    'close': 'Framing inside each frame: a friendly close-up portrait. {N}\'s eyes are centred horizontally and sit at about 45 percent of the frame height, and the head and upper body fill about 70 percent of the frame width, so the face still reads clearly when the frame is shown as a small circle. The bottom of the frame cuts through the body; the top of the head (ears, or stem and leaf) is fully visible with a little space above it.',
}
PEACH = ('a seamless peach-coloured paper photography backdrop - a soft, warm, slightly dusty peach (close to #F8C6B3) - that curves smoothly '
         'from the back down onto the floor with no visible seam, corner or horizon line, like a small tabletop photo studio. The paper has a very fine '
         'matte texture and gets a touch darker toward the bottom corners')
PEACH_LIGHT = ('Lighting: one large soft key light from the upper left like a big diffused window, gentle fill from the right, a soft real contact shadow '
               'on the paper under the toy and the props. No room, no wall texture, no window frame, no wooden floor, nothing else in the background but '
               'the peach paper. Eye-level camera, 50mm lens look, shallow depth of field.')
ONB = {
    'noya': f'Noya (see MASCOTS) sits elegantly upright on {PEACH}. Beside it stands a tiny white espresso cup on a saucer. Noya sits tall and calm like a cool director, its cream tail tip curled neatly around its front paws, its head tilted slightly, facing the camera. {PEACH_LIGHT}',
    'yuzu': f'Yuzu (see MASCOTS) stands on {PEACH}. Beside it stands a small round cream ceramic teacup with a thin curl of steam. Yuzu stands calm and cosy, its two tiny mitten arms resting together on its tummy, its head tilted a tiny bit, the green leaf leaning softly, facing the camera. {PEACH_LIGHT}',
}
LIGHT_ROOM = 'warm late-afternoon light from a window on the left, cosy and soft, gentle bounce light, shallow depth of field so the background melts into soft bokeh'
CLOSE = {
    'home': {
        'noya': f'Noya sits upright on a mustard-yellow felt floor cushion in the living room of a small handmade felt house, its cream tail tip curled around its front paws. Behind it, out of focus: a wooden shelf with a sage-green potted plant and the warm glow of a window. {LIGHT_ROOM}.',
        'yuzu': f'Yuzu sits snugly on a mustard-yellow felt floor cushion in the living room of a small handmade felt house, its small bell-shaped body resting on the cushion, its green stem and leaf fully visible. Behind it, out of focus: a wooden shelf with a sage-green potted plant and the warm glow of a window. {LIGHT_ROOM}.',
    },
    'life': {
        'noya': 'Noya sits at a small wooden study desk by a big window, one front paw resting on an open felt notebook with dotted lines, a short yellow pencil next to it and a tiny espresso cup at the edge of the desk. Through the window, softly out of focus, a cheerful Seoul street made of felt: a corner shop with a striped awning, a green bus stop sign shape without letters. Bright clear midday daylight from the window on the right, soft and even.',
        'yuzu': 'Yuzu sits at a small wooden study desk by a big window, one tiny rounded mitten arm resting on an open felt notebook with dotted lines, a short yellow pencil beside it and a small cream teacup at the edge of the desk. Through the window, softly out of focus, a cheerful Seoul street made of felt: a corner shop with a striped awning, a green bus stop sign shape without letters. Bright clear midday daylight from the window on the right, soft and even.',
    },
}
GAME = {
    'runner': 'stands at the edge of a dark charcoal felt running road with one coral felt lane stripe, beside the Han river at dusk: behind it, softly out of focus, the river, a long bridge and warm city lights as round bokeh, a deep blue evening sky with a last band of peach light. A warm low rim light from behind on the right outlines its fibres, a soft cool fill from the front.',
    'rhythm': 'stands on a small round wooden stage under one warm spotlight from above; behind it, out of focus, a deep navy felt curtain with a string of tiny warm bulbs as round bokeh, and a small brown felt metronome stands at the edge of the stage. Soft warm key light from the upper front, the background falls into darkness.',
    'hangul': 'sits at a low wooden writing desk with a sheet of cream hanji paper, a small brush resting on a black felt ink stone, and a few blank paper cards; behind it, out of focus, a hanok sliding door with cream paper panels glowing in soft daylight. Calm, soft, even daylight from the left.',
    'first': 'sits at a small round table covered with a cream felt cloth; in front of it lie three blank paper sentence cards in a row and a small gift box wrapped in coral felt with a cream ribbon (the prize). Behind it, out of focus, a bright playroom with a wooden shelf and a soft green plant. Bright, cheerful, soft morning light from the right.',
}
EXTRA = {'noya': ' Its cream tail tip curls around its side.', 'yuzu': ' Its green knitted stem and leaf stand up from the top of its head and are fully visible inside the frame.'}
SCENES = {('onb', t): ('stage', ONB[t]) for t in NAMES}
for sit, per in CLOSE.items():
    for t, scene in per.items():
        SCENES[(sit, t)] = ('close', scene)
for sit, scene in GAME.items():
    for t in NAMES:
        SCENES[(sit, t)] = ('close', f'{NAMES[t]} {scene}{EXTRA[t]}')


def write(sit, tid, framing, scene):
    n = NAMES[tid]
    faces = '\n'.join(f'{i + 1}. {POS[i]}: {d}.' for i, (_, d) in enumerate(FACES[tid])) + BOOST
    text = (HEAD.format(N=n) + '\nThe shot (same in every frame): ' + scene + '\n' + FRAMING[framing].format(N=n) +
            f'\n\n{n}\'s eyes in each frame (REFERENCE 2 is an expression chart of the real {n} toy in 3 x 2 cells, numbered left to right, top row first; copy the eye shapes from the named chart cell, but keep the body pose of this shot):\n' +
            faces + '\n\n{{MASCOTS}}\n' + f'Only {n} appears in this image. REFERENCE 1 shows {n}\'s body; REFERENCE 2 shows its eyes.\n')
    open(os.path.join(ROOT, f'p_{sit}_{tid}.txt'), 'w', encoding='utf-8').write(text)


if __name__ == '__main__':
    jobs = []
    order = ['onb', 'home', 'life', 'runner', 'rhythm', 'hangul', 'first']
    for sit in order:
        for tid in NAMES:
            framing, scene = SCENES[(sit, tid)]
            write(sit, tid, framing, scene)
            jobs.append({'name': f'{sit}_{tid}', 'prompt': f'p_{sit}_{tid}.txt', 'refs': [f'ref/본체_{tid}.jpg', f'ref/표정표_{tid}.jpg'],
                         'faces': [f for f, _ in FACES[tid]]})
    json.dump(jobs, open(os.path.join(ROOT, 'jobs_tutor.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(len(jobs), 'jobs')
