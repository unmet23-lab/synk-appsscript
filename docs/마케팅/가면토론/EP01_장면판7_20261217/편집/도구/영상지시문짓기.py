"""가면 토론 일곱째 장면(결승) — Flow Omni 실사 컷 열하나의 영상 지시문을 짓는다.
영상칸/지시문.json(공통 + 클립) · 영상지시문/<컷>.txt(공통 + 클립) · 영상칸/계획.json · 영상칸/시작/<컷>.jpg(정지/<컷>.png를 1920x1080 jpg로)
화면 속 사람이 말하는 컷(M6 · M9 · M15 · M20)은 Omni가 배우 목소리로 직접 말한다. 나머지는 입을 다문다(화면 밖 진행과 AI 목소리는 편집에서 얹는다).
사용: python -X utf8 영상지시문짓기.py <편 폴더>
"""
import json, os, subprocess, sys

편 = os.path.abspath(sys.argv[1])
공통 = ('One continuous shot, no cuts. Keep the exact look of the start frame in every frame: a film photograph shot on Kodak Vision3 500T, rich deep blacks, smooth contrast, '
      'restrained saturation, subtle fine grain. Every person is exactly the person of the start frame: the same face, the same hair, the same clothes, the same glasses if there are any. '
      'Only the people already visible in the start frame are ever in the picture; no one else comes in. Every lettering already in the start frame keeps exactly its letters and digits; '
      'no new text, captions, logos or watermark ever appear. The background, the light and the colour stay exactly like this to the last frame.')
아침빛 = 'LOOK: low soft golden early-morning sun slanting in from the large shop window at the left of the frame in long warm stripes, two warm pendant lamps glowing above the counter, cool soft shade on the right side.'
집빛 = 'LOOK: cool soft early-morning daylight through a sheer white curtain at the left of the frame, a plain white wall, calm and quiet.'
오후빛 = 'LOOK: soft warm low late-afternoon daylight from the large shop window at the left of the frame, two warm pendant lamps glowing above the counter, gentle shadow on the right side.'
입 = 'The upper face stays calm and the forehead stays smooth; only the mouth moves while speaking, small and natural.'
사장 = 'the cafe owner, a woman with a low dark ponytail, a cream linen shirt and a deep burgundy apron'
단골 = 'a young man with round grey glasses and a charcoal wool coat over a light grey knit'

# 컷: (초, 열쇠 글귀, 지시문)
컷 = {
 'M5': (5, 'jingles, staying hooked on its curled bracket',
        f"Waist-up shot from inside a small cafe toward its glass front door early in the morning: {단골} has just pushed the door open from the street, one hand on the brass handle; a small brass bell hangs on a curled bracket above the inside of the door. "
        "ACTION: at about 0.2 s he pushes the glass door a little further open and the small brass bell above it jingles, staying hooked on its curled bracket and simply moving with the door; at about 1.2 s he steps inside, walking toward the camera, and lets the door swing closed behind him; at about 2.4 s he looks toward the counter, toward the camera, and smiles warmly, lips closed. "
        "He never speaks. Nobody else appears, inside or on the street. CAMERA: locked off, no zoom. LOOK: low golden early-morning sun on the street behind him through the glass, warm amber pendant lamps inside. "
        "SOUND: the small door bell ringing, a breath of quiet morning street through the open door, then a quiet cafe. No music, no voices."),
 'M6': (6, 'eyes drop to the counter for a moment',
        f"Close-up of {사장} behind her counter early in the morning, facing a customer just beyond the right edge of the frame. "
        "ACTION: at about 0.3 s she draws a small breath and says hesitantly in Korean: 「저, 혹시….」 (jeo, hok-si...) - finishing within 0.8 seconds, the last syllable trailing off; at about 1.3 s she stops, and her eyes drop to the counter for a moment, lips closed; "
        "at about 2.4 s she looks back up at the customer, only the corners of her mouth lift in a small polite smile, she gives one small nod and says brightly in Korean: 「늘 드시던 걸로요?」 (neul deu-si-deon geol-lo-yo?) - brisk natural pace, NO pause inside, rising like a question, finishing within 1.2 seconds, then closes her lips. "
        + 입 + " Her hands stay out of the frame. CAMERA: locked off, no zoom. " + 아침빛 + " SOUND: quiet morning cafe room tone, then only her natural speaking voice saying these two Korean lines. No music, no other voices."),
 'M8': (4, 'nudges one crooked bag straight',
        "High-angle shot looking steeply down at a honey-coloured wooden counter early in the morning: the cafe owner's two hands are setting down a shallow honey-coloured wooden tray of eight small golden financier cakes, each in its own clear cellophane bag, in two rows of four, at the front edge of the counter. "
        "ACTION: at about 0.2 s both hands set the tray down flat at the front edge of the counter; at about 1.0 s one fingertip nudges one crooked bag straight; at about 2.0 s both hands slide back and leave the frame past the top right edge, leaving the tray on the counter. "
        "Exactly eight bags the whole time; the bags stay closed and nothing is unwrapped. Only her hands and forearms are visible; no face. CAMERA: locked off, high angle, no zoom. " + 아침빛 +
        " SOUND: a wooden tray set down on wood with a soft knock, a light crinkle of cellophane. No music, no voices."),
 'M9': (5, 'holds the bag up a little toward the camera',
        f"Waist-up shot across a cafe counter early in the morning: {단골} stands at the customer side, coat on; at the counter edge in front of him lies a wooden tray of eight small golden financier cakes in clear cellophane bags. "
        "ACTION: at about 0.3 s his eyes drop to the tray; at about 1.0 s his right hand picks up one bag; at about 1.8 s he holds the bag up a little toward the camera, smiles and says cheerfully in Korean: 「이것도 하나요.」 (i-geot-do ha-na-yo.) - brisk natural pace, NO pause inside, finishing within 1.0 seconds, then closes his lips, still smiling. "
        "Seven bags stay on the tray after he takes one. " + 입 + " CAMERA: locked off, no zoom. " + 아침빛 + " SOUND: a light crinkle of cellophane, then only his natural speaking voice saying this one Korean line. No music, no other voices."),
 'M10': (5, 'her head slowly tilts to one side',
        f"Close-up of {사장} behind her counter early in the morning, looking down at a desk calculator held just below the bottom edge of the frame. "
        "ACTION: at about 0.3 s her finger, just below the bottom edge of the frame, taps the calculator twice - only the two soft key clicks are heard; at about 1.6 s her eyes narrow a little as she reads it; at about 3.0 s her head slowly tilts to one side and her lips press together, doubtful. "
        "The calculator never comes into the frame. Her lips stay closed; she never speaks. CAMERA: locked off, no zoom. " + 아침빛 + " SOUND: two soft calculator key clicks, quiet morning cafe room tone. No music, no voices."),
 'M12': (4, 'straightens her back and waits',
        f"Waist-up shot of {사장} in her empty cafe before opening, early in the morning, holding a plain black phone to her right ear; with her other hand she rests the tip of a black pen on the first line of a small black notebook lying open in front of her. "
        "ACTION: at about 0.2 s the pen tip taps the first name on the page once; at about 1.0 s, listening to the ringing tone, she straightens her back and waits; at about 2.0 s the corners of her mouth lift in a ready, polite smile. "
        "The phone stays at her ear the whole time. Her lips stay closed; she never speaks. The notebook pages show only tiny unreadable lines. CAMERA: locked off, no zoom. " + 아침빛 +
        " SOUND: a faint phone ringing tone from the phone at her ear, quiet empty-cafe room tone. No music, no voices."),
 'M13': (4, 'stops chewing',
        f"Close-up of {단골} at a small table in his flat early in the morning, holding a slice of buttered toast with one bite taken near his mouth, just at the bottom edge of the frame. "
        "ACTION: at about 0.2 s he takes a bite of the toast and chews; at about 1.0 s, as a phone starts buzzing on the table just below the frame, his eyes drop down to it; at about 2.0 s he stops chewing and presses his lips inward, a little cornered. "
        "He keeps holding the toast; the phone never comes into the frame. He never speaks. CAMERA: locked off, no zoom. " + 집빛 +
        " SOUND: a phone vibrating on a wooden table just out of frame, soft chewing, quiet room. No music, no voices."),
 'M14': (4, 'tips up onto its long side edge',
        "Top-down shot looking straight down at a small round light-oak table early in the morning: a plain black phone lies on it, its lit screen showing only one green dot and one red dot, buzzing; a man's right hand in the cuff of a charcoal wool coat holds it; a white plate with toast and a white mug at the top of the frame. "
        "ACTION: at about 0.2 s his hand closes around the phone and lifts it a few centimetres off the table in his palm, screen still up; at about 0.6 s he rolls his wrist so that the phone tips up onto its long side edge - for a moment only the thin black side edge of the phone is seen - and keeps rolling until the phone is upside down in his hand; at about 1.2 s he lays it flat, face down, on the table, so that the lit screen is hidden against the wood and only the plain matte black back of the phone is seen; his hand comes to rest on top of it and stays there to the last frame while the buzzing goes on, muffled. "
        "The phone is one rigid object the whole time: its screen never fades and never changes colour; the screen side simply turns over to face the wood. "
        "Only his hand and cuff are visible; no face. The plate, the toast and the mug do not move. CAMERA: locked off, straight down, no zoom. " + 집빛 +
        " SOUND: the phone buzzing, then a soft tap as it lands face down on the wood, the buzzing muffled against the table. No music, no voices."),
 'M15': (5, 'the phone stays pressed to her ear to the last frame',
        f"Waist-up shot of {사장} in her empty cafe early in the morning, a plain black phone at her right ear, a black pen in her other hand resting on the first line of a small black notebook open in front of her. "
        "ACTION: the hand holding the phone never moves: the phone stays pressed to her ear to the last frame, and that hand never touches the pen or the notebook. Only her other hand, the one already holding the black pen, moves. "
        "At about 0.3 s, listening, her ready smile fades into a calm, resigned look; at about 1.0 s she draws one straight line through the first name with the pen; at about 2.2 s, moving the pen tip down to the next line, she says quietly to herself in Korean: 「다음 분….」 (da-eum bun...) - finishing within 0.8 seconds, the last syllable trailing off. "
        "There is only one phone and only one pen in the picture the whole time; neither ever changes into the other. "
        + 입 + " The notebook pages show only tiny unreadable lines. CAMERA: locked off, no zoom. " + 아침빛 + " SOUND: the scratch of the pen, then only her natural speaking voice saying this one Korean line, quiet empty-cafe room tone. No music, no other voices."),
 'M19': (5, 'one corner of her mouth lifts',
        f"Close-up of {사장} leaning on her counter on a quiet afternoon, reading a laptop screen just below the bottom edge of the frame. "
        "ACTION: at about 0.2 s her eyes read the screen; at about 1.4 s her eyebrows rise slowly; at about 2.6 s one corner of her mouth lifts and she gives one short breath of a laugh through her nose, amused, still looking at the screen. "
        "Only her eyebrows lift a little; the forehead stays smooth without deep lines. Her lips stay closed; she never speaks. The laptop is never visible. CAMERA: locked off, no zoom. " + 오후빛 +
        " SOUND: quiet afternoon room tone and one short breathy laugh. No music, no voices."),
 'M20': (5, 'gazes toward the shop door',
        f"Close-up in profile of {사장} behind her counter on a quiet afternoon, her face turned toward the large shop window and the glass front door off the left edge of the frame, warm window light rimming her profile. "
        "ACTION: at about 0.2 s she lets out a slow breath; at about 0.8 s she gazes toward the shop door, thoughtful; at about 1.4 s she says softly to herself in Korean: 「내일 아침… 딱 하나라.」 (nae-il a-chim... ttak ha-na-ra.) - a short beat after 「내일 아침」, the whole line finishing within 1.4 seconds, then closes her lips and keeps looking at the door. "
        + 입 + " CAMERA: locked off, no zoom. LOOK: warm low late-afternoon light from the window at the left of the frame rims her profile; the cafe behind her in soft shadow. "
        "SOUND: quiet afternoon room tone, then only her natural speaking voice saying this one Korean line, soft and close. No music, no other voices."),
}
계정 = {'M5': 'unmet23', 'M6': 'unmet23', 'M8': 'unmet23', 'M9': 'unmet23', 'M10': 'unmet23', 'M12': 'unmet23',
        'M13': 'unmet25', 'M14': 'unmet25', 'M15': 'unmet25', 'M19': 'unmet25', 'M20': 'unmet25'}

os.makedirs(os.path.join(편, '영상칸', '시작'), exist_ok=True); os.makedirs(os.path.join(편, '영상지시문'), exist_ok=True)
계획 = {'_예산': 200}; 클립 = []
시작이름 = {}
# M14 첫 판은 폰을 들었다 화면이 위로 보이게 도로 놓았고, 둘째 판은 뒤집지 않은 채 화면이 뒷면으로 녹아 바뀌었다(아스트라 직시청 P1).
# 셋째 판은 둘째 장면 D14가 성공한 손목 굴리기(옆면이 보였다 뒷면)로 쓴다. M15 첫 판은 폰을 내렸다 다시 들며 폰과 펜이 서로 바뀌어(P1 둘),
# 폰을 귀에서 떼지 않고 펜 손만 움직이게 고쳤다. 다시 구울 때마다 열쇠 글귀를 바꾼다(같은 key로는 다시 굽지 않는다)   # 시작 그림을 바꿔 다시 구운 컷은 새 이름을 준다: Flow 도구는 올린 그림을 이름으로만 기억해, 같은 이름이면 옛 그림으로 굽는다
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
print(len(컷), '컷 ·', sum(int(v['cost']) for k, v in 계획.items() if k != '_예산'), '크레딧 · 계정', {a: [k for k, v in 계정.items() if v == a] for a in set(계정.values())})
