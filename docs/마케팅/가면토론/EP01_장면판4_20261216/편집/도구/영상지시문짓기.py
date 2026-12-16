"""가면 토론 넷째 장면 — Flow Omni 컷 12개의 영상 지시문을 짓는다.
영상칸/지시문.json(공통 + 클립) · 영상지시문/<컷>.txt(공통 + 클립) · 영상칸/계획.json · 영상칸/시작/<컷>.jpg(정지/<컷>.png를 1920x1080 jpg로)
사용: python -X utf8 영상지시문짓기.py <편 폴더>
"""
import json, os, subprocess, sys

편 = os.path.abspath(sys.argv[1])
공통 = ('One continuous shot, no cuts. Keep the exact look of the start frame in every frame: a film photograph shot on Kodak Vision3 500T, rich deep blacks, smooth contrast, '
      'restrained saturation, subtle fine grain. Every person is exactly the person of the start frame: the same face, the same hair, the same clothes, the same glasses if there are any. '
      'Only the people already visible in the start frame are ever in the picture; no one else comes in. Every lettering already in the start frame keeps exactly its letters and digits; '
      'no new text, captions, logos or watermark ever appear. The background, the light and the colour stay exactly like this to the last frame.')
밖빛 = 'LOOK: bright overcast daylight outside, soft and even; the warm amber lamps glow softly behind the glass.'
안빛 = 'LOOK: soft warm afternoon daylight from the large window, gentle shadow on the far side of the room.'
입 = 'The upper face stays calm and the forehead stays smooth; only the mouth moves while speaking, small and natural.'

작업빛 = 'LOOK: soft warm afternoon daylight from the large window beyond the left edge of the frame and a warm pendant lamp above; the wall behind in gentle shadow.'
팻말 = 'a small cream card sign printed 준비 중 and 5시에 다시 열어요'

# 컷: (초, 열쇠 글귀, 지시문)
컷 = {
 'M4': (5, 'lets out a long breath',
        "Wide shot inside an empty small cafe on a weekday afternoon: empty round tables in the foreground, and behind the honey-coloured counter the owner leans with her chin propped on her hand; a round white wall clock hangs high on the wall above her to the left. "
        "ACTION: at about 0.4 s she lifts her eyes to the wall clock; at about 1.8 s she puffs her cheeks a little and lets out a long breath, her shoulders sinking; at about 3.2 s her eyes slide down from the clock toward the glass door at the back of the room. "
        "Her lips stay closed; she never speaks. The clock face stays exactly as it is. CAMERA: locked off, no zoom. " + 안빛 + " SOUND: quiet room tone, a faint clock ticking. No music, no voices."),
 'M5': (5, 'turns away into the shop',
        "Chest-up shot from the pavement straight at a cafe's glass door: just behind the glass the owner has hung " + 팻말 + " in the middle of the glass, facing out. "
        "ACTION: at about 0.3 s her hand lets go of the string at the hook; the sign stays hooked and hangs still flat against the glass; at about 2.4 s her hand moves down to the door lock below the sign and turns it; "
        "at about 3.2 s she gives one small nod and turns away into the shop. The printed letters never change. She never speaks. CAMERA: locked off, no zoom. " + 밖빛 + " SOUND: the card tapping lightly on the glass, a metal latch turning with a click, quiet street ambience. No music, no voices."),
 'M6': (4, 'moves the tip to the next cavity',
        "Chest-up shot of the cafe owner behind her counter at the baking corner, piping pale golden batter from a clear piping bag into a dark steel financier mould tray. "
        "ACTION: from the start she squeezes batter into one cavity, the batter flowing in smoothly; at about 1.6 s she moves the tip to the next cavity and fills it; at about 3.0 s she moves on to the next one. "
        "Her eyes stay on the mould; lips closed, calm and focused; she never speaks. CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: a very quiet room, the soft squeeze of the piping bag. No music, no voices."),
 'M7': (4, 'thin wisp of steam rises',
        "Top-down shot straight down at a dark steel tray of twelve evenly golden-brown financiers on a honey-coloured wooden counter, two hands in cream canvas oven mitts holding its short ends. "
        "ACTION: at about 0.2 s the mitted hands set the tray down flat on the counter; at about 1.0 s they let go and draw out past the left and right edges of the frame; from about 1.4 s a thin wisp of steam rises from the financiers. "
        "The financiers keep their shape and colour. CAMERA: locked off, top-down, no zoom. " + 작업빛 + " SOUND: the metal tray set down on wood with a soft clunk. No music, no voices."),
 'M8': (5, 'exits the frame at the left edge',
        "Waist-up shot of a young man with round grey glasses and a charcoal wool coat on the pavement at a cafe's glass door, his hand on the brass handle; " + 팻말 + " hangs inside the glass. "
        "ACTION: at about 0.2 s he pulls the handle and the door does not open, it only rattles in its frame; at about 1.0 s his eyes drop to the sign and read it; at about 2.2 s he rolls his lips inward and peers once through the glass; "
        "at about 3.4 s he lets go of the handle, turns and walks away, and exits the frame at the left edge. His lips stay closed; he never speaks. The printed letters never change. CAMERA: locked off, no zoom. " + 밖빛 +
        " SOUND: the locked door rattling once, his footsteps on the pavement walking away, quiet street ambience. No music, no voices."),
 'M10': (4, 'lifts her head toward the shop door',
        "Chest-up shot of the cafe owner at the baking corner of her counter, piping pale golden batter from a clear piping bag into a dark steel financier mould tray. "
        "ACTION: from the start she pipes batter into one cavity; at about 1.4 s she moves on to the next cavity; at about 2.9 s her hands stop, and she lifts her head toward the shop door beyond the left edge of the frame, her face breaking into a bright welcoming smile, lips closed. "
        "She never speaks. CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: a quiet room, the soft squeeze of the piping bag. No music, no voices."),
 'M11': (4, 'breathes in deeply through his nose',
        "Close-up of a young man with round grey glasses and a charcoal wool coat standing at a cafe counter; behind him the large bright shop window. "
        "ACTION: at about 0.3 s he breathes in deeply through his nose, his chin lifting a little; at about 1.0 s his eyes widen and he says in Korean, warmly and delighted: "
        "「와, 냄새 좋다.」 (wa, nae-sae jo-ta.) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, then closes his lips; at about 2.4 s he leans a little toward the right edge of the frame, smiling. "
        "Before this line his lips stay closed. " + 입 + " CAMERA: locked off, no zoom. " + 안빛 + " SOUND: quiet room tone, then only his natural speaking voice saying this one Korean line. No music, no other voices."),
 'M13': (4, 'set the piping bag down',
        "Extreme close-up from above of two hands holding a clear piping bag of pale golden batter over a dark steel financier mould tray that is only half filled. "
        "ACTION: at the start the tip hangs still above an empty cavity, the hands stopped mid-motion; at about 0.8 s the hands set the piping bag down on the counter beside the tray; at about 1.6 s the hands draw back out past the top edge of the frame, leaving the half-filled tray. "
        "CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: the piping bag set down softly on wood. No music, no voices."),
 'M14': (5, 'lifts only the corners of her mouth',
        "Close-up of the cafe owner at the baking corner of her counter, her face turned three-quarters toward the shop door beyond the left edge of the frame, her eyes closed. "
        "ACTION: from the start her eyes are closed; at about 0.8 s she lets out a long slow breath through her nose, her shoulders dropping; at about 1.8 s she opens her eyes, lifts only the corners of her mouth into a forced smile and says in Korean, flat and tired: "
        "「어서 오세요….」 (eo-seo o-se-yo...) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, then closes her lips, the forced smile staying. Before this line her lips stay closed. " + 입 +
        " CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: a quiet room, a long breath out, then only her natural speaking voice saying this one Korean line. No music, no other voices."),
 'M15': (4, 'thin grey wisp of smoke rises',
        "Top-down shot straight down at a dark steel tray of twelve unevenly baked financiers with burnt dark edges on a honey-coloured wooden counter, two hands in cream canvas oven mitts holding its short ends. "
        "ACTION: at about 0.2 s the mitted hands set the tray down flat on the counter; at about 1.0 s they let go and draw out past the left and right edges of the frame; from about 1.4 s a thin grey wisp of smoke rises from the burnt edges. "
        "The financiers keep their shape and colour; no flames. CAMERA: locked off, top-down, no zoom. " + 작업빛 + " SOUND: the metal tray set down on wood with a soft clunk. No music, no voices."),
 'M17': (4, 'blinks once, slowly',
        "Perfectly centered, symmetrical chest-up shot of the cafe owner behind her counter in cream canvas oven mitts, both mitts resting flat on the counter either side of a dark steel tray of burnt financiers; she looks straight into the lens. "
        "ACTION: she holds a completely blank, deadpan face; at about 0.6 s her chest rises with one quiet breath; at about 1.5 s she blinks once, slowly; her mouth stays closed and still. She never speaks. "
        "CAMERA: locked off, no zoom. " + 작업빛 + " SOUND: silence, only a very quiet room tone. No music, no voices."),
 'M22': (5, 'nudge the lower corner of the sign',
        "Chest-up shot from the pavement, close to the closed glass door of a small cafe; the owner stands inside the shop behind the glass, straightening a small cream card sign printed 준비 중 and 5시에 다시 열어요 that hangs on its string on the inside of the glass. "
        "ACTION: at about 0.4 s her fingertips, behind the glass, nudge the lower corner of the sign and set it level, the sign staying hooked on its string; at about 1.8 s she lets go, lowers her hand and looks at the sign; at about 2.8 s she gives one small, clear nod and the corners of her mouth lift. The printed letters never change. She stays inside behind the glass the whole time. "
        "She never speaks. CAMERA: locked off, no zoom. LOOK: soft overcast daylight on the dark grey-green door frame, warm amber light inside behind her. SOUND: the card tapping lightly on the glass, low quiet street tone. No music, no voices."),
}

os.makedirs(os.path.join(편, '영상칸', '시작'), exist_ok=True); os.makedirs(os.path.join(편, '영상지시문'), exist_ok=True)
계획 = {'_예산': 170}; 클립 = []
시작이름 = {'M22': 'M22b'}   # 시작 그림을 바꿔 다시 구운 컷: Flow 도구는 올린 그림을 이름으로만 기억해, 같은 이름이면 옛 그림으로 굽는다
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
