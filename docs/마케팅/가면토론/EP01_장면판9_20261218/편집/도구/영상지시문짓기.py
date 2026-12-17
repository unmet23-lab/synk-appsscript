"""가면 토론 아홉째 장면(다음 날 아침) — Flow Omni 실사 컷 일곱(P1~P7)의 영상 지시문을 짓는다.
영상칸/지시문.json(공통 + 클립) · 영상지시문/<컷>.txt(공통 + 클립) · 영상칸/계획.json · 영상칸/시작/<컷>.jpg(정지/<컷>.png를 1920x1080 jpg로)
사장님과 단골의 말은 Omni 배우 목소리로 직접 한다(화면 밖 진행은 편집에서 얹는다). 쉼을 지시하면 쉼에서 말을 끝내 버리므로(현장 노트 12-18) 말은 모두 한 숨에 쓰고,
머뭇거림은 말 앞의 몸짓(숨, 눈)으로 준다.
사용: python -X utf8 영상지시문짓기.py <편 폴더>
"""
import json, os, subprocess, sys

편 = os.path.abspath(sys.argv[1])
공통 = ('One continuous shot, no cuts. Keep the exact look of the start frame in every frame: a film photograph shot on Kodak Vision3 500T, rich deep blacks, smooth contrast, '
      'restrained saturation, subtle fine grain. Every person is exactly the person of the start frame: the same face, the same hair, the same clothes, the same glasses if there are any. '
      'Only the people already visible in the start frame are ever in the picture; no one else comes in. Every lettering already in the start frame keeps exactly its letters and digits; '
      'no new text, captions, logos or watermark ever appear. The background, the light and the colour stay exactly like this to the last frame.')
아침빛 = 'LOOK: low soft golden early-morning sun slanting in from the large shop window at the left of the frame in long warm stripes, two warm pendant lamps glowing above the counter, cool soft shade on the right side.'
입 = 'The upper face stays calm and the forehead stays smooth; only the mouth moves while speaking, small and natural.'
사장 = 'the cafe owner, a woman with a low dark ponytail, a cream linen shirt and a deep burgundy apron'
단골 = 'a young man with round grey glasses and a charcoal wool coat over a light grey knit'
방 = 'quiet early-morning cafe room tone'

# 컷: (초, 열쇠 글귀, 지시문)
컷 = {
 'P1': (6, 'the small brass bell above it jingles',
        f"Wide shot down the length of a small cafe early in the morning, just after opening: {사장} stands behind the honey-coloured counter in the right foreground, seen in profile, wiping the counter top with a folded white cloth; "
        f"far at the back of the room {단골} is just pushing the clear glass front door open. "
        "ACTION: starting within 0.3 s her hand wipes the counter top in two slow strokes; at about 0.5 s he pushes the glass door open and the small brass bell above it jingles, staying hooked on its curled bracket and simply moving with the door; "
        "at about 1.6 s he takes two easy steps inside, walking toward the camera, and lets the door swing closed behind him; at about 2.8 s she stops wiping, lowers the cloth and lifts her head toward the door with a warm look of recognition. "
        "Neither of them speaks. The counter, the tables and the chairs stay exactly where they are. CAMERA: locked off, no zoom, deep focus. " + 아침빛 +
        f" SOUND: the small door bell ringing, a breath of quiet morning street through the open door, the soft rub of the cloth, then {방}. No music, no voices."),
 'P2': (6, 'reaches for the handle of the espresso machine',   # 첫 판(reaches toward the espresso machine)은 1.1~3.0초에 「늘 드시던 걸로요?」 자막을 화면에 박아 다시 굽는다
        f"Chest-up shot across a cafe counter early in the morning: {사장} behind the counter has just looked up toward the door at the left of the frame. "
        "ACTION: starting within 0.3 s a warm smile spreads across her face as she recognises the customer; at about 0.9 s she says brightly to him in Korean, all in one breath: 「유찬 씨, 늘 드시던 걸로요?」 (yu-chan ssi, neul deu-si-deon geol-lo-yo?) - "
        "brisk friendly pace, NO pause inside, every syllable clearly spoken out loud, her lips moving through the whole line, rising a little at the end like a light question, finishing within 1.8 seconds; "
        "at about 3.0 s she gives one small nod and her right hand reaches for the handle of the espresso machine beside her. Her eyes stay toward the left edge of the frame; she never looks into the lens. "
        "This is a clean film shot with NO subtitles: no Korean or English letters ever appear anywhere in the picture, and the bottom of the frame shows only her shirt, her apron and the blurred cafe. "
        + 입 + " CAMERA: locked off, no zoom. " + 아침빛 +
        f" SOUND: {방}, then only her natural speaking voice saying this one Korean line. No music, no other voices."),
 'P3': (5, 'takes his hands out of his coat pockets',
        f"Waist-up shot from behind a cafe counter early in the morning: {단골} stands at the customer side of the counter, both hands in his coat pockets, looking at the person just beside the camera. "
        "ACTION: starting within 0.3 s he smiles easily; at about 0.7 s he gives one small nod and says in Korean: 「네.」 (ne.) - short, warm and relaxed, one syllable clearly spoken out loud; "
        "at about 1.4 s he takes his hands out of his coat pockets and rests one hand lightly on the edge of the counter. He keeps looking just to the right of the lens. "
        + 입.replace('The upper face', 'His upper face') + " CAMERA: locked off, no zoom. LOOK: low golden early-morning sun through the large shop window behind him, soft warm light on the counter. "
        f"SOUND: {방}, then only his natural speaking voice saying this one Korean word. No music, no other voices."),
 'P4': (5, 'thumb brushes once along the edge of the saucer',
        "Extreme close-up from above of a honey-coloured wooden cafe counter top in low golden morning sun: a woman's hand with a rolled cream linen sleeve has just set a plain white cup of hot black coffee on a white saucer on the counter. "
        "ACTION: starting within 0.3 s her fingertips push the saucer forward across the wood by about two centimetres, the cup riding steadily on it; at about 1.2 s her hand stays, fingertips still on the rim of the saucer, not letting go; "
        "at about 2.0 s her thumb brushes once along the edge of the saucer, slowly; a thin wisp of steam keeps rising from the coffee. The cup and the saucer are rigid porcelain and keep their shape; the coffee stays level inside the cup. "
        "CAMERA: locked off, no zoom, shallow focus on her fingertips. LOOK: low golden early-morning sun from the left of the frame lying across the wood. "
        f"SOUND: the small clink of the saucer touching the wooden counter, {방}. No music, no voices."),
 'P5': (5, 'lifts her eyes to look straight at him',
        f"Close-up of {사장} behind her counter early in the morning, her eyes lowered toward the coffee cup just below the frame. "
        "ACTION: starting within 0.3 s her shoulders rise a little as she takes one small breath; at about 1.0 s she lifts her eyes to look straight at him, just to the left of the lens; "
        "at about 1.3 s she asks him gently in Korean, all in one breath: 「근데 왜 여기로 오세요?」 (geun-de wae yeo-gi-ro o-se-yo?) - careful natural pace, NO pause inside, every one of the nine syllables clearly spoken out loud, her lips moving through the whole line, rising softly at the end like a real question, finishing within 1.6 seconds; "
        "at about 3.2 s she closes her lips lightly and waits for the answer, her eyes on him. She never looks into the lens. "
        + 입 + " CAMERA: locked off, no zoom. " + 아침빛 +
        f" SOUND: {방}, one small breath, then only her natural speaking voice saying this one Korean line. No music, no other voices."),
 'P6': (6, 'lifts his shoulders very slightly in a small shrug',
        f"Close-up of {단골} standing at a cafe counter early in the morning, looking at the person just beside the camera; the large shop window behind him is a soft golden blur. "
        "ACTION: starting within 0.3 s his eyebrows lift a little in mild surprise; at about 0.6 s his eyes glance up and to the side for a moment as he thinks; "
        "at about 1.4 s he looks back at her with an easy smile and says lightly in Korean, all in one breath: 「음, 제 이름 불러 주시잖아요.」 (eum, je i-reum bul-leo ju-si-jan-a-yo.) - relaxed natural pace, NO pause inside, every syllable clearly spoken out loud, his lips moving through the whole line, finishing within 2.0 seconds; "
        "at about 3.8 s he lifts his shoulders very slightly in a small shrug, still smiling, as if it is nothing special. He never looks straight into the lens. "
        + 입.replace('The upper face', 'His upper face') + " CAMERA: locked off, no zoom. LOOK: low golden early-morning sun behind him rimming his hair, soft warm light on his face. "
        f"SOUND: {방}, then only his natural speaking voice saying this one Korean line. No music, no other voices."),
 'P7': (5, 'her eyes slowly lower toward the cup',
        f"Extreme close-up of {사장}, her face filling the frame from her eyebrows to her chin, early in the morning; she is looking at the person just beside the camera. "
        "ACTION: starting within 0.3 s she blinks once; at about 0.8 s her lips part slightly as if she was about to answer, but no words come; at about 1.8 s her eyes slowly lower toward the cup below the frame, her lips still slightly parted. "
        "She does not speak, does not smile and does not nod. Her forehead stays smooth. CAMERA: locked off, no zoom. " + 아침빛 +
        f" SOUND: only {방}. No music, no voices, no breath sounds."),
}
계정 = {c: '77yuhbs' for c in 컷}

os.makedirs(os.path.join(편, '영상칸', '시작'), exist_ok=True); os.makedirs(os.path.join(편, '영상지시문'), exist_ok=True)
계획 = {'_예산': 140}; 클립 = []   # 예산: 첫 굽기 114 + P2 다시 18
시작이름 = {}
# 다시 구울 때마다 열쇠 글귀를 바꾼다(같은 key로는 다시 굽지 않는다). 시작 그림을 바꿔 다시 구운 컷은 새 이름을 준다: Flow 도구는 올린 그림을 이름으로만 기억해, 같은 이름이면 옛 그림으로 굽는다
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
