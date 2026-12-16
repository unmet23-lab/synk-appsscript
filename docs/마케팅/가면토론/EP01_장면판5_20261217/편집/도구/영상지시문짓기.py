"""가면 토론 다섯째 장면 — Flow Omni 컷 14개의 영상 지시문을 짓는다.
영상칸/지시문.json(공통 + 클립) · 영상지시문/<컷>.txt(공통 + 클립) · 영상칸/계획.json · 영상칸/시작/<컷>.jpg(정지/<컷>.png를 1920x1080 jpg로)
사용: python -X utf8 영상지시문짓기.py <편 폴더>
"""
import json, os, subprocess, sys

편 = os.path.abspath(sys.argv[1])
공통 = ('One continuous shot, no cuts. Keep the exact look of the start frame in every frame: a film photograph shot on Kodak Vision3 500T, rich deep blacks, smooth contrast, '
      'restrained saturation, subtle fine grain. Every person is exactly the person of the start frame: the same face, the same hair, the same clothes, the same glasses if there are any. '
      'Only the people already visible in the start frame are ever in the picture; no one else comes in. Every lettering already in the start frame keeps exactly its letters and digits; '
      'no new text, captions, logos or watermark ever appear. The background, the light and the colour stay exactly like this to the last frame.')
안빛 = 'LOOK: soft warm midday daylight from the large shop window, two warm pendant lamps glowing above the counter, gentle shadow on the far side of the room.'
작업빛 = 'LOOK: soft warm midday daylight from the large window beyond the left edge of the frame and a warm pendant lamp above; the wall behind in gentle shadow.'
사무빛 = 'LOOK: soft cool overcast daylight from the window behind her, flat white office light.'
입 = 'The upper face stays calm and the forehead stays smooth; only the mouth moves while speaking, small and natural.'
직원 = 'a young woman with a sleek jet-black chin-length bob with a full fringe and a cornflower-blue knit sweater'
단골 = 'a young man with round grey glasses and a charcoal wool coat over a light grey knit'

# 컷: (초, 열쇠 글귀, 지시문)
컷 = {
 'M4': (4, 'never holds the sandwich with both hands',
        f"Waist-up shot of {직원} at her office desk at lunchtime, a half-eaten sandwich in her left hand only, her right hand resting on the mouse, looking at her black monitor, which is seen from its side so its screen is not visible. "
        "ACTION: at about 0.3 s she lifts the sandwich to her mouth with her left hand alone and takes a bite without taking her eyes off the monitor; at about 1.4 s, chewing, her right hand clicks the mouse twice; at about 2.6 s her eyes drop to her phone lying face down on the desk and her right hand leaves the mouse and picks it up. "
        "She has exactly two hands: the left hand alone holds the sandwich the whole time and never lets go of it; the right hand stays on the mouse until it picks up the phone. She never holds the sandwich with both hands. "
        "Her lips stay closed while she chews; she never speaks. The monitor screen is never visible. CAMERA: locked off, no zoom. " + 사무빛 + " SOUND: quiet office room tone, soft mouse clicks. No music, no voices."),
 'M5': (4, 'taps the screen twice',
        f"Close-up of {직원} at her office desk, holding her phone in a pale grey case up in front of her shoulder, its screen turned toward her and away from the camera. "
        "ACTION: at about 0.2 s she lifts the phone a little closer; at about 0.9 s her thumb taps the screen twice; at about 1.9 s the corners of her mouth lift and she gives one small, satisfied nod; at about 2.6 s she lowers the phone out of the bottom of the frame and looks up again. "
        "The phone screen is never visible. Her lips stay closed; she never speaks. CAMERA: locked off, no zoom. " + 사무빛 + " SOUND: quiet office room tone, two tiny taps. No music, no voices."),
 'M6': (4, 'a delighted smile spreads',
        "Close-up of the cafe owner behind her honey-coloured counter, looking down at a small black tablet on a low stand in the near right foreground, softly out of focus; its screen faces her and is seen only at a steep angle as a pale glow. "
        "ACTION: at about 0.3 s her eyes widen a little as she reads the tablet; at about 1.2 s a delighted smile spreads over her face, lips closed; at about 2.4 s she gives one small happy nod and turns her head away toward the left of the frame. "
        "The tablet screen is never readable and the tablet does not move. She never speaks. CAMERA: locked off, no zoom. " + 안빛 + " SOUND: quiet cafe room tone. No music, no voices."),
 'M7': (4, 'presses its flat lid down',
        "High-angle shot looking steeply down at two plain brown cardboard four-slot drink carriers on a honey-coloured wooden counter: the carrier on the left of the frame holds four clear cups of iced americano with flat lids and black straws, the carrier on the right of the frame is empty, and the owner's hand is setting the fifth cup into it. "
        "ACTION: at about 0.2 s her hand sets the fifth cup down into a slot of the empty carrier; at about 1.0 s her palm presses its flat lid down; at about 2.0 s both of her hands lift the two carriers straight up and out past the top edge of the frame, leaving the bare counter. "
        "Exactly five cups; the ice and the coffee stay inside the cups. CAMERA: locked off, high angle, no zoom. " + 작업빛 + " SOUND: a cup set into cardboard with a soft thud, a lid pressed down with a click. No music, no voices."),
 'M8': (4, 'pulls one cup out of the carrier',
        f"Waist-up shot of {직원} at her office desk; in the foreground on the desk two cardboard drink carriers with five iced americanos, just set down by a gloved hand - a black motorcycle glove and the cuff of a dark navy rain jacket - entering from the right edge of the frame. "
        "ACTION: at about 0.2 s the gloved hand lets go of the carrier and draws back out past the right edge of the frame; at about 1.2 s she lifts her eyes from the monitor to the coffee; at about 2.0 s her face brightens and she pulls one cup out of the carrier. "
        "Nothing of the rider but the glove and the cuff ever appears. Exactly five cups. Her lips stay closed; she never speaks. The monitor screen is never visible. CAMERA: locked off, no zoom. " + 사무빛 + " SOUND: the cardboard carriers set down on the desk, quiet office room tone. No music, no voices."),
 'M9': (4, 'sips long through the black straw',
        f"Close-up of {직원} holding a clear cup of iced americano to her lips at her office desk. "
        "ACTION: at about 0.2 s she sips long through the black straw; at about 1.0 s she lets the straw go, her eyes close and her shoulders drop; at about 1.8 s, with her eyes still closed, she says softly in Korean, relieved: "
        "「살았다….」 (sa-rat-da...) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, then closes her lips, smiling a little. Before this line her lips stay on the straw or closed. " + 입 +
        " CAMERA: locked off, no zoom. " + 사무빛 + " SOUND: quiet office room tone, the soft sound of the straw, then only her natural speaking voice saying this one Korean line. No music, no other voices."),
 'M11': (5, 'the small brass bell above it jingles',
        f"Waist-up shot from inside a small cafe toward its glass front door: {단골} is pushing the door open from the bright street; a small brass bell hangs on a curled bracket above the inside of the door. "
        "ACTION: at about 0.2 s he pushes the glass door open and the small brass bell above it jingles, staying hooked on its bracket; at about 1.2 s he steps inside and the door swings closed behind him; at about 2.4 s he looks toward the counter, toward the camera, and smiles warmly, lips closed. "
        "He never speaks. Nobody else appears. CAMERA: locked off, no zoom. LOOK: bright midday daylight behind him through the glass, warm amber pendant lamps inside. SOUND: the small door bell ringing, a breath of street noise through the open door, then a quiet cafe. No music, no voices."),
 'M13': (4, 'she never turns around',
        "Waist-up shot across a cafe counter: the owner stands with her back to the camera at the back shelf, putting flat lids on clear plastic cups of iced coffee; in the near foreground a small black tablet on a stand, its back to the camera, softly out of focus. "
        "ACTION: at about 0.2 s she presses a lid onto a cup; at about 1.4 s she picks up the next cup and presses its lid on, her shoulders hunching a little; at about 2.6 s she reaches for the next one; she never turns around. "
        "The tablet stays where it is; its screen is never visible. She never speaks. CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: lids clicking onto cups, quiet room tone. No music, no voices."),
 'M14': (4, 'rolls his lips inward and lowers his hand',
        f"Waist-up shot of {단골} at the customer side of a honey-coloured cafe counter, leaning in a little; behind him the large bright shop window. "
        "ACTION: his hand is already raised at shoulder height; at about 0.3 s he leans in a little; at about 0.9 s he says softly in Korean, a little hesitant: 「저기요….」 (jeo-gi-yo...) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, then closes his lips; "
        "at about 2.6 s, getting no answer, he rolls his lips inward and lowers his hand. Before this line his lips stay closed. " + 입 + " CAMERA: locked off, no zoom. " + 안빛 +
        " SOUND: quiet cafe room tone, then only his natural speaking voice saying this one Korean line. No music, no other voices."),
 'M15': (4, 'taps the screen once more',
        "Extreme close-up from the side of a young man's two hands holding a plain black smartphone at chest height in front of a charcoal wool coat and a light grey knit; the screen faces him, away from the camera. "
        "ACTION: at about 0.2 s the hands bring the phone up a little; at about 0.8 s his right thumb taps the screen once; at about 1.5 s the thumb taps the screen once more. "
        "The screen stays turned away from the camera. CAMERA: locked off, no zoom. " + 안빛 + " SOUND: quiet cafe room tone, two tiny taps. No music, no voices."),
 'M16': (4, 'only her eyes lift slowly',
        "Close-up of the cafe owner at the back shelf behind her counter, her head turned over her shoulder toward the counter. "
        "ACTION: at about 0.2 s her eyes drop to the tablet just below the bottom edge of the frame; at about 1.0 s she narrows her eyes a little, reading; at about 2.2 s only her eyes lift slowly to look straight ahead just past the lens, and her whole face goes still. "
        "Her lips stay closed; she never speaks. CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: quiet room tone. No music, no voices."),
 'M17': (4, 'awkward smile',
        f"Close-up from a slightly high angle of {단골} standing at a cafe counter; behind him the bright shop window. "
        "ACTION: he already holds a plain black smartphone up beside his face, its screen turned away from the camera; at about 0.2 s he gives it one small shake; at about 0.9 s he says softly in Korean, sheepish: 「저예요.」 (jeo-ye-yo.) - brisk natural pace, NO pause inside, finishing within 0.8 seconds, then closes his lips; "
        "at about 2.0 s his eyes slide away and come back, and only the corners of his mouth lift in an awkward smile. Before this line his lips stay closed. " + 입 + " CAMERA: locked off, no zoom. " + 안빛 +
        " SOUND: quiet cafe room tone, then only his natural speaking voice saying this one Korean line. No music, no other voices."),
 'M23': (4, 'lays the tablet face down',
        "Extreme close-up from above at a steep angle of a honey-coloured cafe counter: one of the owner's hands holds a small black tablet just lifted off its low stand, its black back toward the camera; a white ceramic mug of hot black coffee on a white saucer stands beside her other hand. "
        "ACTION: at about 0.3 s her hand lays the tablet face down flat on the counter with a soft tap; at about 1.4 s her other hand slides the white mug on its saucer across the counter toward the bottom edge of the frame; at about 2.2 s both hands draw back out past the top edge of the frame. "
        "The tablet screen is never visible; the coffee stays in the mug. CAMERA: locked off, no zoom. " + 안빛 + " SOUND: a soft tap of the tablet on wood, the saucer sliding on wood, quiet room tone. No music, no voices."),
 'M24': (4, 'her smile freezes exactly as it is',
        "Perfectly centred, symmetrical close-up of the cafe owner behind her counter, looking just past the lens at a customer, her hands resting on the counter edge. "
        "ACTION: at about 0.2 s the corners of her mouth lift into a small, warm smile, lips closed; at about 1.3 s her smile freezes exactly as it is; at about 2.0 s her face stays completely still and only her eyes move slowly down toward the counter below the frame. "
        "She never speaks. CAMERA: locked off, no zoom. " + 안빛 + " SOUND: quiet room tone. No music, no voices."),
}

os.makedirs(os.path.join(편, '영상칸', '시작'), exist_ok=True); os.makedirs(os.path.join(편, '영상지시문'), exist_ok=True)
계획 = {'_예산': 200}; 클립 = []
시작이름 = {}   # 시작 그림을 바꿔 다시 구운 컷은 새 이름을 준다: Flow 도구는 올린 그림을 이름으로만 기억해, 같은 이름이면 옛 그림으로 굽는다
for 이름, (초, 열쇠, 글) in 컷.items():
    assert 열쇠 in 글, 이름
    클립.append({'id': 이름, 'prompt': 글})
    open(os.path.join(편, '영상지시문', f'{이름}.txt'), 'w', encoding='utf8').write(공통 + '\n\n' + 글 + '\n')
    계획[이름] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(초 * 3), 'dur': f'{초}초', 'proj': 'omni', 'start': 시작이름.get(이름, 이름), 'key': 열쇠, 'ratio': '16:9'}
    png = os.path.join(편, '정지', f'{이름}.png'); jpg = os.path.join(편, '영상칸', '시작', f'{시작이름.get(이름, 이름)}.jpg')
    if os.path.exists(png) and (not os.path.exists(jpg) or os.path.getmtime(jpg) < os.path.getmtime(png)):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', png, '-vf', 'scale=1920:1080:flags=lanczos', '-q:v', '2', jpg], check=True)
json.dump({'공통': 공통, '클립': 클립}, open(os.path.join(편, '영상칸', '지시문.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
json.dump(계획, open(os.path.join(편, '영상칸', '계획.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(컷), '컷 ·', sum(int(v['cost']) for k, v in 계획.items() if k != '_예산'), '크레딧')
