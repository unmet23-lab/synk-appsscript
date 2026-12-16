"""가면 토론 셋째 장면 — Flow Omni 컷 12개의 영상 지시문을 짓는다.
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

# 컷: (초, 열쇠 글귀, 지시문)
컷 = {
 'M4': (4, 'smooths the sign slowly from left to right',
        "Extreme close-up of a white paper sign taped on the outside of a cafe's takeaway-hatch glass; it reads 포장 전용 아메리카노 and 2,000원. A woman's hand in a cream linen sleeve, reaching in from the left edge of the frame, rests flat on the sign. "
        "ACTION: at about 0.3 s the palm smooths the sign slowly from left to right across the glass; at about 2.2 s the index finger presses the top corner of the sign once; at about 2.8 s the hand draws back out of the left edge of the frame, and the sign stays flat and level. "
        "The printed letters never change. CAMERA: locked off, no zoom. " + 밖빛 + " SOUND: a soft dry rustle of paper on glass, one small press, quiet street ambience. No music, no voices."),
 'M5': (4, 'leans in a little toward the small white sign',
        "Wide shot of a small cafe's dark grey-green shop front seen from the pavement; a man in a navy cotton jacket stands on the pavement right in front of the small takeaway hatch with his back to the camera. "
        "ACTION: at about 0.3 s he leans in a little toward the small white sign on the hatch glass to read it; at about 1.6 s he straightens up and gives one small nod; at about 2.6 s he taps the wooden ledge once with two fingers, as if to order. "
        "His back stays to the camera the whole time and his face is never seen. CAMERA: locked off, no zoom. " + 밖빛 + " SOUND: one soft tap of fingers on wood, quiet street ambience. No music, no voices."),
 'M6': (5, 'takes the cup from her hands',
        "Chest-up shot through an open cafe takeaway hatch: the owner holds out a plain white takeaway cup with both hands, and a man's hand in a navy sleeve reaches in from the lower right corner of the frame. "
        "ACTION: at about 0.3 s the man's hand takes the cup from her hands and draws it out past the lower right corner of the frame; at about 1.4 s, her hands now empty, she says in Korean, softly and warmly: "
        "「감사합니다.」 (gam-sa-ham-ni-da) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, then closes her lips; at about 2.6 s the corners of her mouth lift into a small satisfied smile and she gives one small nod. "
        "Before this line her lips stay closed. " + 입 + " CAMERA: locked off, no zoom. " + 밖빛 + " SOUND: the cup handed over, then only her natural speaking voice saying this one Korean line, quiet street ambience. No music, no other voices."),
 'M8': (5, 'his eyes slide over his shoulder toward the bright window',
        "Chest-up shot of a young man with round grey glasses standing at a cafe counter, a plain grey card held at his chest; behind him the bright shop window and the glass door. "
        "ACTION: at about 0.3 s he looks down at the plain grey card in his hand; at about 1.2 s his eyes slide over his shoulder toward the bright window at the left of the frame and stop there, lips closed; "
        "at about 2.4 s, card in hand, he turns away and takes two steps toward the glass door near the right edge of the frame. His lips stay closed; he never speaks. "
        "CAMERA: locked off, no zoom. " + 안빛 + " SOUND: quiet room tone, two soft footsteps on the wooden floor. No music, no voices."),
 'M9': (5, 'rolls his lips inward and his eyes slide away',
        "Waist-up shot of a young man with round grey glasses standing on the pavement at a cafe's small takeaway hatch, a plain grey card in his hand; the white sign 포장 전용 아메리카노 2,000원 is taped on the hatch glass. "
        "ACTION: at about 0.3 s his eyes drop to the white sign and read it; at about 1.5 s he rolls his lips inward and his eyes slide away from the hatch, a little awkward; "
        "at about 2.6 s he rests the hand with the card on the wooden ledge; at about 3.8 s the hatch glass slides open sideways from the inside, and nobody leans out. His lips stay closed; he never speaks. "
        "CAMERA: locked off, no zoom. " + 밖빛 + " SOUND: quiet street ambience, then the hatch glass sliding open with a short rumble. No music, no voices."),
 'M10': (4, 'the smile freezes in place exactly as it is',
        "Close-up of the cafe owner through her open takeaway hatch, looking straight at a customer who stands just behind the camera. "
        "ACTION: from the start she holds a bright, practised service smile; at about 0.9 s she recognizes the customer and the smile freezes in place exactly as it is: the mouth keeps the smile but the eyes stop smiling; "
        "at about 1.6 s she blinks twice. She never speaks. CAMERA: locked off until 1.0 s, then from 1.0 s to 1.3 s a fast push-in toward her face (a crash zoom), then locked again on her face. "
        + 밖빛 + " SOUND: quiet street ambience only. No music, no voices."),
 'M12': (5, 'turns his head back toward the shop',
        "Over-the-shoulder shot of a young man with round grey glasses standing on the pavement by a cafe, holding a plain white takeaway cup; across the narrow road a small coffee kiosk with a short queue. "
        "ACTION: at about 0.4 s his head turns a little further toward the coffee kiosk across the road; from 1.0 s to 2.8 s he looks at that queue, lips closed, a small doubtful look; "
        "at about 3.0 s he turns his head back toward the shop at the left edge of the frame. He never speaks. The people at the kiosk stay small and far. CAMERA: locked off, no zoom. "
        "LOOK: bright overcast daylight, soft and even. SOUND: street ambience, distant traffic. No music, no voices."),
 'M13': (5, 'pulls the chair out with his free hand',
        "Wide shot inside a small cafe: a young man with round grey glasses, holding a plain white takeaway cup, has just come in and walks toward a small round table by the large window near the left edge of the frame. "
        "ACTION: from the start he walks at an easy pace toward that table; at about 1.6 s he reaches it and pulls the chair out with his free hand; at about 3.2 s he sits down and sets the cup on the table. "
        "His lips stay closed; he never speaks. CAMERA: locked off, no zoom. " + 안빛 + " SOUND: footsteps on the wooden floor, a chair scraping, the cup set down on wood. No music, no voices."),
 'M14': (4, 'the focus glides slowly from the cup to the chalkboard',
        "Close shot of a plain white takeaway cup on a small round wooden cafe table near the window; far behind it, in the upper part of the frame, the black chalkboard menu with 아메리카노 4,500 in white chalk. "
        "ACTION: a thin wisp of steam rises from the lid; at about 1.2 s the focus glides slowly from the cup to the chalkboard behind, so that 아메리카노 4,500 becomes sharp and the cup goes soft. "
        "Nothing else moves. The chalk letters never change. CAMERA: locked off, no zoom; only the focus changes. " + 안빛 + " SOUND: quiet room tone. No music, no voices."),
 'M15': (4, 'lifts the cup a little higher toward the counter',
        "Close-up of a young man with round grey glasses sitting at a small round table by a cafe's large window, holding a plain white takeaway cup a little above the table. "
        "ACTION: at about 0.3 s he lifts the cup a little higher toward the counter beyond the right edge of the frame; at about 0.8 s he says in Korean, brightly and innocently: "
        "「사장님, 이거 내일도 이천 원이죠?」 (sa-jang-nim, i-geo nae-il-do i-cheon won-i-jyo?) - brisk natural pace, NO pause inside, finishing within 2.2 seconds, then closes his lips; "
        "at about 3.2 s he raises his eyebrows slightly, waiting for the answer. Before this line his lips stay closed. " + 입 + " CAMERA: locked off, no zoom. " + 안빛 +
        " SOUND: quiet room tone, then only his natural speaking voice saying this one Korean line. No music, no other voices."),
 'M16': (4, 'her eyes do not smile',
        "Big close-up of the cafe owner behind her counter, looking across the room toward a customer beyond the left edge of the frame. "
        "ACTION: at about 0.2 s the corners of her mouth lift into a polite smile while her eyes do not smile; at about 0.9 s she says in Korean, flat and forced: 「아… 네.」 (a... ne.) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, "
        "then closes her lips; at about 2.0 s, the smile still on her lips, her eyes drop slightly downward. Before this line her lips stay closed. " + 입 + " CAMERA: locked off, no zoom. " + 안빛 +
        " SOUND: quiet room tone, then only her natural speaking voice saying this one Korean line. No music, no other voices."),
 'M21': (5, 'peels the whole sign off the glass in one smooth pull',
        "Chest-up shot of the cafe owner standing outside on the pavement at her takeaway hatch, her fingernail at the top corner of the white sign 포장 전용 아메리카노 2,000원 taped on the hatch glass. "
        "ACTION: at about 0.6 s her fingernail lifts the top corner of the sign; at about 2.0 s she peels the whole sign off the glass in one smooth pull; at about 3.0 s she folds it in half and lets out a small quiet sigh. "
        "She never speaks. The printed letters never change. CAMERA: locked off, no zoom. " + 밖빛 + " SOUND: tape peeling off glass, the paper folded, a small sigh, quiet street ambience. No music, no voices."),
}

os.makedirs(os.path.join(편, '영상칸', '시작'), exist_ok=True); os.makedirs(os.path.join(편, '영상지시문'), exist_ok=True)
계획 = {'_예산': 260}; 클립 = []
for 이름, (초, 열쇠, 글) in 컷.items():
    assert 열쇠 in 글, 이름
    클립.append({'id': 이름, 'prompt': 글})
    open(os.path.join(편, '영상지시문', f'{이름}.txt'), 'w', encoding='utf8').write(공통 + '\n\n' + 글 + '\n')
    계획[이름] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(초 * 3), 'dur': f'{초}초', 'proj': 'omni', 'start': 이름, 'key': 열쇠, 'ratio': '16:9'}
    png = os.path.join(편, '정지', f'{이름}.png'); jpg = os.path.join(편, '영상칸', '시작', f'{이름}.jpg')
    if os.path.exists(png) and (not os.path.exists(jpg) or os.path.getmtime(jpg) < os.path.getmtime(png)):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', png, '-vf', 'scale=1920:1080:flags=lanczos', '-q:v', '2', jpg], check=True)
json.dump({'공통': 공통, '클립': 클립}, open(os.path.join(편, '영상칸', '지시문.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
json.dump(계획, open(os.path.join(편, '영상칸', '계획.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(컷), '컷 ·', sum(int(v['cost']) for k, v in 계획.items() if k != '_예산'), '크레딧')
