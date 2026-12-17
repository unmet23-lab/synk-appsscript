"""가면 토론 여덟째 장면(마지막 가면) — Flow Omni 실사 컷 둘(M3 · M18)의 영상 지시문을 짓는다.
영상칸/지시문.json(공통 + 클립) · 영상지시문/<컷>.txt(공통 + 클립) · 영상칸/계획.json · 영상칸/시작/<컷>.jpg(정지/<컷>.png를 1920x1080 jpg로)
두 컷 모두 사장님이 Omni 배우 목소리로 직접 혼잣말한다(화면 밖 진행과 AI 목소리는 편집에서 얹는다). M18은 노트북 뚜껑을 덮는 컷이라 노트북이 한 덩어리로 남는 문장을 넣는다.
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
 'M3': (5, 'shakes her head once, small and slow',
        f"Close-up of {사장} behind her counter on a quiet afternoon, reading the screen of an open thin silver laptop; the back of the laptop lid is a soft blurred silver edge in the lower left corner of the frame. "
        "ACTION: starting within 0.3 s her eyes read the screen; at about 0.6 s she lets out one short breath of a laugh through her nose, half amused, half weary; at about 1.0 s she says softly to herself in Korean: 「또 전화야…?」 (tto jeon-hwa-ya...?) - brisk natural pace, rising a little like a tired question, finishing within 1.0 seconds, then closes her lips; "
        "at about 2.4 s she shakes her head once, small and slow, a wry little smile at one corner of her mouth, her eyes still on the screen. "
        + 입 + " The laptop lid stays still and the screen is never visible. CAMERA: locked off, no zoom. " + 오후빛 +
        " SOUND: quiet afternoon room tone, one short breath through the nose, then only her natural speaking voice saying this one Korean line, soft and close. No music, no other voices."),
 'M18': (6, 'the lid comes down onto the base with a soft click',
        f"Waist-up shot across a cafe counter on a quiet afternoon: {사장} stands behind the counter, both hands holding the top corners of the lid of a thin silver laptop that is already half closed; a small black tablet lies face down beside it. "
        "ACTION: starting within 0.3 s her two hands slowly lower the lid the rest of the way; at about 1.0 s the lid comes down onto the base with a soft click and the laptop lies closed, one thin flat silver slab on the counter; at about 1.4 s both her hands rest flat on top of the closed laptop; "
        "at about 1.6 s she gives one small nod, as if she has made up her mind, and says quietly to herself in Korean, all in one breath: 「그럼 물어봐야겠네.」 (geu-reom mu-reo-bwa-ya-gen-ne.) - brisk natural pace, NO pause inside, every one of the seven syllables clearly spoken out loud, her lips moving through the whole line, finishing within 1.5 seconds; only then she closes her lips, a small calm smile, her hands still resting on the laptop. "
        "The laptop is one rigid object the whole time: the lid only hinges down onto the base and stays one piece; it never bends, never melts and never changes size; the tablet does not move. "
        + 입 + " CAMERA: locked off, no zoom. " + 오후빛 +
        " SOUND: the soft click of a laptop lid closing, quiet afternoon room tone, then only her natural speaking voice saying this one Korean line. No music, no other voices."),
}
계정 = {'M3': '77yuhbs', 'M18': 'yuhobuilds'}

os.makedirs(os.path.join(편, '영상칸', '시작'), exist_ok=True); os.makedirs(os.path.join(편, '영상지시문'), exist_ok=True)
계획 = {'_예산': 60}; 클립 = []
시작이름 = {}
# M18 첫 판은 「그럼…」만 말하고 입을 다물어(쉼을 지시한 탓) 한 숨에 말하게 고쳤다. 다시 구울 때마다 열쇠 글귀를 바꾼다(같은 key로는 다시 굽지 않는다). 시작 그림을 바꿔 다시 구운 컷은 새 이름을 준다: Flow 도구는 올린 그림을 이름으로만 기억해, 같은 이름이면 옛 그림으로 굽는다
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
