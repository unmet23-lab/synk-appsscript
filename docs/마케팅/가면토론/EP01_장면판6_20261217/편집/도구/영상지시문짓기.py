"""가면 토론 여섯째 장면 — Flow Omni 컷 둘의 영상 지시문을 짓는다.
영상칸/지시문.json(공통 + 클립) · 영상지시문/<컷>.txt(공통 + 클립) · 영상칸/계획.json · 영상칸/시작/<컷>.jpg(정지/<컷>.png를 1920x1080 jpg로)
사용: python -X utf8 영상지시문짓기.py <편 폴더>
"""
import json, os, subprocess, sys

편 = os.path.abspath(sys.argv[1])
공통 = ('One continuous shot, no cuts. Keep the exact look of the start frame in every frame: a film photograph shot on Kodak Vision3 500T, rich deep blacks, smooth contrast, '
      'restrained saturation, subtle fine grain. Every person is exactly the person of the start frame: the same face, the same hair, the same clothes, the same glasses if there are any. '
      'Only the people already visible in the start frame are ever in the picture; no one else comes in. Every lettering already in the start frame keeps exactly its letters and digits; '
      'no new text, captions, logos or watermark ever appear. The background, the light and the colour stay exactly like this to the last frame.')
오후빛 = 'LOOK: soft warm low late-afternoon daylight from the large shop window at the left of the frame, two warm pendant lamps glowing above the counter, gentle shadow on the right side.'
입 = 'Only her eyebrows lift a little and her eyes widen; the forehead stays smooth without deep lines; while speaking only the mouth moves, small and natural.'

# 컷: (초, 열쇠 글귀, 지시문)
컷 = {
 'M1': (5, 'lifts its lid open',
        "Waist-up shot of the cafe owner standing alone behind her honey-coloured counter on a quiet afternoon with no customers, her right hand resting on a small black tablet that lies face down on the counter, a closed thin silver laptop in front of her. "
        "ACTION: at about 0.2 s her eyes turn from the window down to the counter; at about 0.4 s her right hand slides the face-down tablet a little aside along the counter; at about 1.3 s both hands pull the closed laptop toward her and she lifts its lid open, the screen facing her and away from the camera; at about 2.6 s she leans in with both hands on the counter edge and her eyes settle on the screen. "
        "The tablet stays face down the whole time; the laptop screen is never visible. She never speaks. CAMERA: locked off, no zoom. " + 오후빛 + " SOUND: quiet empty-cafe room tone, the tablet sliding on wood, the soft click of the laptop lid opening. No music, no voices."),
 'M9': (5, 'one short breath of a laugh through her nose',
        "Close-up of the cafe owner leaning on her counter on a quiet afternoon, reading a laptop screen just below the bottom edge of the frame. "
        "ACTION: at about 0.2 s her eyes read the screen; at about 0.7 s her eyebrows rise and her eyes widen in disbelief; at about 1.0 s she says to herself in Korean, quietly: 「GPT가… 떨어졌어?」 (ji-pi-ti-ga… tteo-reo-jyeo-sseo?) - a short half-second beat after 「GPT가」, then 「떨어졌어?」 rising like a question, the whole line finishing within 1.8 seconds; at about 2.8 s, still looking at the screen, she gives one short breath of a laugh through her nose. "
        + 입 + " The laptop is never visible. CAMERA: locked off, no zoom. " + 오후빛 + " SOUND: only her natural speaking voice saying this one Korean line and one short breathy laugh, over quiet room tone. No music, no other voices."),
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
