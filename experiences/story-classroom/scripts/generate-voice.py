"""이야기 교실 목소리를 얼린 대본(assets/voice/jobs.json)대로 만든다.

  1) node scripts/export-voice.mjs               대본을 얼린다
  2) python scripts/generate-voice.py            새로 만들 줄과 글자 수만 본다(크레딧을 쓰지 않는다)
  3) python scripts/generate-voice.py --만들기   두 서비스의 남은 크레딧부터 보고, 모자라면 한 줄도 만들지 않는다

글 · 화자 · 목소리 설정 · 후처리가 그대로인 줄은 지금 파일을 둔다. 받은 원본은 저장소 밖 창고에 남아 두 번 사지 않는다.
유주와 노야의 목소리 값과 후처리는 tools/오리지널5종제작.py · tools/캐릭터음성후처리.py의 정본을 그대로 부른다.
열쇠는 정본 도구가 환경변수나 보안 폴더에서 읽는다. 여기에 적거나 화면에 내지 않는다.
"""
import argparse
import array
import hashlib
import importlib.util
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

GAME = Path(__file__).resolve().parents[1]
REPO = GAME.parents[1]
VOICE = GAME / 'assets' / 'voice'
RECORD = GAME / 'qa' / 'voice.source.json'
VENDOR = Path(os.environ.get('SYNK_MINIGAME_VOICE_VENDOR') or Path.home() / 'Documents' / 'synk-vendor' / 'minigame-voice')

spec = importlib.util.spec_from_file_location('canon_voice', REPO / 'tools' / '오리지널5종제작.py')
CANON = importlib.util.module_from_spec(spec)
spec.loader.exec_module(CANON)
POST_TOOL = REPO / 'tools' / '캐릭터음성후처리.py'

# 선생님 · 해설 · 몽글: 10-09부터 쓰는 목소리와 요청 값. 값과 글이 그대로면 열쇠도 그대로라 다시 만들지 않는다.
SCHOOL = {
    'teacher': {'name': '효은', 'id': 'tc_691d49ccc47926d741f15913'},
    'narrator': {'name': '하나', 'id': 'tc_61659cc118732016a95fe7c6'},
    'mongle': {'name': '선하', 'id': 'tc_649408f268febb61286eec85'},
}
SEED, TEMPO, TARGET_LUFS = 1007, 0.92, -17
# 유주 · 노야: 목소리 값은 정본(CANON.VOICES)에서 읽는다.
CANON_DIR = 'docs/캐릭터/오리지널5종_화보_20261208'
FRIENDS = {
    'yuzu': {'name': '새론', 'sample': f'{CANON_DIR}/사운드/목소리/yuzu_saeron_sunny.mp3',
             'why': '정본 목소리(캐릭터바이블 IP04) — 밝고 포근한 해요체'},
    'noya': {'name': '휴린', 'sample': f'{CANON_DIR}/사운드/목소리/noya_huelyn_106.mp3',
             'why': '정본 목소리(캐릭터바이블 IP03) — 나른한 허스키 톤, 느리게 늘이지 않는다'},
}

NORMALIZE = 'loudnorm=I=-18:TP=-2.5:LRA=7'
# 앞 0.23초 · 끝 0.93초: 대사를 이어 틀 때 줄과 줄 사이 쉼.
EDGES = ('silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03,areverse,'
         'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.06,areverse,'
         'adelay=delays=200:all=1,apad=pad_dur=0.870')
POST = '앞 0.23초·끝 0.93초 여백(지금 파일 실측) + 지금 generate-voice.py와 같은 loudnorm I=-18 TP=-2.5 LRA=7 → MP3 mono 24kHz 96kbps'
FRIEND_POST = 'tools/캐릭터음성후처리.py 정본 후처리 → ' + POST
NORMALIZATION = 'ffmpeg loudnorm I=-18 TP=-2.5 LRA=7; mono 24 kHz MP3 96 kbps'


def read_json(path, default=None):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default


def write_json(path, value, indent):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=indent) + '\n', encoding='utf-8', newline='\n')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def key_of(value):
    """요청 그대로의 해시. JSON.stringify와 같은 모양이라 10-09에 만든 줄의 열쇠와 맞는다."""
    return sha(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))[:32]


def tidy(value):
    return int(value) if float(value).is_integer() else value


def plan(line, index, lines):
    """한 줄의 요청 · 열쇠 · 남길 기록."""
    speaker, text = line['speaker'], line['text']
    stamp = read_json(VOICE / f"{line['id']}.source.json", {})
    if speaker in FRIENDS:
        voice = CANON.VOICES[speaker]
        request = CANON.build_voice_request([{'char': speaker, 'tts': text}], 0)
        key = key_of({'url': request['url'], 'body': request['body']})
        record = {'sourceKey': key, 'text': text, 'speaker': speaker, 'voice': FRIENDS[speaker]['name'], 'voiceId': voice['voice_id']}
        if voice['provider'] == 'elevenlabs':
            record.update(provider='ElevenLabs', model=voice['model'], settings=request['body']['voice_settings'])
        else:
            record.update(provider='Typecast', model=voice['model'], emotion=voice['preset'], intensity=1,
                          tempo=voice['tempo'], targetLufs=voice['target_lufs'])
        record['post'] = FRIEND_POST
        return {'line': line, 'provider': voice['provider'], 'request': request, 'key': key, 'voice_id': voice['voice_id'],
                'tempo': voice.get('tempo', voice.get('speed')), 'record': record}
    voice = SCHOOL[speaker]
    if speaker == 'narrator':
        # 해설만 앞뒤 글로 감정을 잡는다. 해설 글이 그대로면 그때 쓴 앞뒤 글을 그대로 둔다.
        kept = stamp if stamp.get('text') == text else {}
        before = kept.get('previousText', lines[index - 1]['text'] if index else '')
        after = kept.get('nextText', lines[index + 1]['text'] if index + 1 < len(lines) else '')
        prompt = {'emotion_type': 'smart', 'previous_text': before, 'next_text': after}
        emotion = {'emotion': 'smart', 'previousText': before, 'nextText': after}
    else:
        prompt = {'emotion_type': 'preset', 'emotion_preset': 'normal', 'emotion_intensity': 1}
        emotion = {'emotion': 'normal', 'intensity': 1}
    body = {'seed': SEED, 'model': 'ssfm-v30', 'voice_id': voice['id'], 'text': text, 'language': 'kor',
            'output': {'audio_format': 'wav', 'audio_tempo': TEMPO, 'target_lufs': TARGET_LUFS}, 'prompt': prompt}
    key = key_of(body)
    record = {'sourceKey': key, 'text': text, 'speaker': speaker, 'voice': voice['name'], 'voiceId': voice['id'],
              'provider': 'Typecast', 'model': 'ssfm-v30', **emotion, 'tempo': TEMPO, 'seed': SEED, 'targetLufs': TARGET_LUFS, 'post': POST}
    return {'line': line, 'provider': 'typecast', 'key': key, 'voice_id': voice['id'], 'tempo': TEMPO, 'record': record,
            'request': {'url': 'https://api.typecast.ai/v1/text-to-speech', 'ext': '.wav', 'body': body}}


def raw_path(job):
    return VENDOR / 'raw' / job['voice_id'] / (job['key'] + job['request']['ext'])


def is_current(job, shipped):
    """지금 파일이 이 요청으로 만든 것이고 목록의 해시와 맞는가."""
    mp3 = VOICE / f"{job['line']['id']}.mp3"
    stamp = read_json(VOICE / f"{job['line']['id']}.source.json", {})
    same = all(stamp.get(k) == job['record'][k] for k in ('sourceKey', 'text', 'speaker', 'post'))
    return same and mp3.exists() and shipped.get(job['line']['id'], {}).get('sha256') == sha(mp3.read_bytes())


def credits_left(provider):
    if provider == 'elevenlabs':
        headers = {'xi-api-key': CANON.load_key('ELEVENLABS_API_KEY', 'elevenlabs.txt', 'last')}
        sub = CANON.send_json('GET', 'https://api.elevenlabs.io/v1/user/subscription', '남은 크레딧 확인', headers)
        return int(sub['character_limit']) - int(sub['character_count'])
    headers = {'X-API-KEY': CANON.load_key('TYPECAST_API_KEY', '타입캐스트.txt')}
    credits = CANON.send_json('GET', 'https://api.typecast.ai/v1/users/me/subscription', '남은 크레딧 확인', headers)['credits']
    return int(credits['plan_credits']) - int(credits['used_credits'])


def fetch(jobs):
    """한 서비스의 줄을 차례로 받는다. 원본은 다 받은 뒤에만 제 이름을 얻는다."""
    for job in jobs:
        path = raw_path(job)
        if not path.exists():
            data = CANON.synthesize(job['provider'], job['request'])
            path.parent.mkdir(parents=True, exist_ok=True)
            part = path.with_name(path.name + '.part')
            part.write_bytes(data)
            part.replace(path)
        print(f"  받음 {job['line']['id']}", flush=True)


def run(*args):
    done = subprocess.run([str(a) for a in args], capture_output=True, stdin=subprocess.DEVNULL, env={**os.environ, 'PYTHONUTF8': '1'})
    if done.returncode:
        raise SystemExit(f"{Path(str(args[0])).name} 실패: {done.stderr.decode('utf-8', 'replace')[-600:]}")
    return done.stdout


def inspect(path, text):
    probe = json.loads(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate,channels,bit_rate', '-of', 'json', path))
    stream, duration = probe['streams'][0], float(probe['format']['duration'])
    form = (stream['codec_name'], int(stream['sample_rate']), stream['channels'], int(stream['bit_rate']))
    samples = array.array('f')
    samples.frombytes(run('ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', '24000', 'pipe:1'))
    peak = max(abs(x) for x in samples)
    rms = math.sqrt(sum(x * x for x in samples) / len(samples))
    if form != ('mp3', 24000, 1, 96000):
        raise SystemExit(f'{path.name}: 형식이 다르다 {form}')
    # 한 글자에 0.06~0.45초 + 앞뒤 여백. 말이 잘리거나 헛도는 줄을 잡는다.
    spoken, letters = duration - 1.16, len(re.findall(r'[가-힣0-9]', text))
    if not (0.06 * letters < spoken < 0.45 * letters + 1.5) or not 0.01 < peak < 0.95:
        raise SystemExit(f'{path.name}: 소리가 이상하다(길이 {duration:.2f}초, 글자 {letters}, 꼭대기 {peak:.3f})')
    return {'durationSeconds': tidy(round(duration, 3)), 'peakDbfs': tidy(round(20 * math.log10(peak), 2)), 'rmsDbfs': tidy(round(20 * math.log10(rms), 2))}


def produce(job, stage):
    source, name = raw_path(job), job['line']['id']
    if job['line']['speaker'] in FRIENDS:
        voiced = stage / f'{name}.wav'
        run(sys.executable, POST_TOOL, '--캐릭터', job['line']['speaker'], '--입력', source, '--출력', voiced)
        source = voiced
    mp3 = stage / f'{name}.mp3'
    run('ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', source, '-map_metadata', '-1',
        '-af', EDGES + ',' + NORMALIZE, '-ar', '24000', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '96k', mp3)
    data = mp3.read_bytes()
    return {'sha256': sha(data), 'bytes': len(data), **inspect(mp3, job['line']['text'])}


def write_record(jobs, shipped, now):
    """qa/voice.source.json: 배역과 줄마다 어떤 목소리 · 설정 · 열쇠로 만들었는지."""
    old = read_json(RECORD, {'voices': {}})
    voices = {role: old['voices'][role] for role in SCHOOL if role in old['voices']}
    for role, friend in FRIENDS.items():
        voice = CANON.VOICES[role]
        names = ('speed', 'stability', 'similarity_boost', 'style') if voice['provider'] == 'elevenlabs' else ('tempo', 'target_lufs')
        voices[role] = {'label': voice['kr'], 'id': voice['voice_id'], 'name': friend['name'], 'provider': 'ElevenLabs' if voice['provider'] == 'elevenlabs' else 'Typecast',
                        'model': voice['model'], 'sample': friend['sample'], 'why': friend['why'], 'settings': {n: voice[n] for n in names}}
    lines = {j['line']['id']: {'role': j['line']['speaker'], 'voice': j['record']['voice'], 'tempo': j['tempo'], 'key': j['key'],
                               'sha': {shipped[j['line']['id']]['file']: shipped[j['line']['id']]['sha256'][:16]}} for j in jobs}
    write_json(RECORD, {
        'note': '이야기 교실 목소리 제작 기록(scripts/generate-voice.py). qa/·*.source.json이라 공개 묶음에서 빠진다. 선생님·해설·몽글은 2026-10-09 배역 그대로, 유주·노야는 정본 목소리(tools/오리지널5종제작.py)다.',
        'provider': 'Typecast, 노야만 ElevenLabs', 'model': 'ssfm-v30, 노야만 eleven_v4', 'post': POST, 'updatedAt': now, 'voices': voices, 'lines': lines}, 1)


def main():
    parser = argparse.ArgumentParser(description='이야기 교실 목소리 만들기')
    parser.add_argument('--만들기', dest='make', action='store_true', help='크레딧을 확인하고 바뀐 줄을 만든다')
    args = parser.parse_args()
    frozen = read_json(VOICE / 'jobs.json')
    for name, want in frozen['sourceHashes'].items():
        if sha((GAME / name).read_bytes()) != want:
            raise SystemExit(f'{name}이 얼린 대본과 다르다. node scripts/export-voice.mjs를 먼저 돌린다.')
    manifest = read_json(VOICE / 'manifest.json', {'lines': []})
    shipped = {l['id']: l for l in manifest['lines']}
    jobs = [plan(line, i, frozen['lines']) for i, line in enumerate(frozen['lines'])]
    todo = [j for j in jobs if not is_current(j, shipped)]
    for speaker in [*SCHOOL, *FRIENDS]:
        mine = [j for j in jobs if j['line']['speaker'] == speaker]
        new = [j for j in todo if j['line']['speaker'] == speaker]
        print(f"{speaker}: {len(mine)}줄 가운데 새로 만들 줄 {len(new)}, {sum(len(j['line']['text']) for j in new)}자")
    buy = {p: [j for j in todo if j['provider'] == p and not raw_path(j).exists()] for p in ('typecast', 'elevenlabs')}
    need = {p: sum(len(j['line']['text']) for j in js) for p, js in buy.items()}
    print(f"살 글자: Typecast {need['typecast']}자, ElevenLabs {need['elevenlabs']}자(이미 받은 원본 {len(todo) - sum(map(len, buy.values()))}줄)")
    stale = sorted(p.name for p in VOICE.glob('*.mp3') if p.stem not in {l['id'] for l in frozen['lines']})
    if stale:
        print('대본에 없는 파일(지울 것):', ', '.join(stale))
    if not args.make:
        return
    # 두 서비스를 다 본 뒤에 시작한다. 한쪽이라도 모자라면 어느 줄도 사지 않는다.
    short = []
    for provider, count in need.items():
        if count:
            left = credits_left(provider)
            print(f'{provider}: 남은 크레딧 {left}, 이번에 쓸 어림 {count}')
            if left < math.ceil(count * 1.05):
                short.append(f'{provider} {math.ceil(count * 1.05) - left}자 모자람')
    if short:
        raise SystemExit('크레딧이 모자라 한 줄도 만들지 않았다: ' + ', '.join(short))
    with ThreadPoolExecutor(2) as pool:
        for done in [pool.submit(fetch, jobs_) for jobs_ in buy.values()]:
            done.result()
    with tempfile.TemporaryDirectory(prefix='synk-story-voice-') as temp:
        stage, made = Path(temp), {}
        with ThreadPoolExecutor(4) as pool:
            for job, metrics in zip(todo, pool.map(lambda j: produce(j, stage), todo)):
                made[job['line']['id']] = metrics
        # 모든 줄이 검사를 지난 뒤에만 제자리에 옮긴다.
        for job in todo:
            name = job['line']['id']
            shutil.copyfile(stage / f'{name}.mp3', VOICE / f'{name}.mp3')
            write_json(VOICE / f'{name}.source.json', job['record'], 2)
    now = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    measures = ('sha256', 'bytes', 'durationSeconds', 'peakDbfs', 'rmsDbfs')
    lines = []
    for job in jobs:
        line = job['line']
        metrics = made.get(line['id']) or {k: shipped[line['id']][k] for k in measures}
        lines.append({**line, 'file': f"assets/voice/{line['id']}.mp3", **metrics})
    write_json(VOICE / 'manifest.json', {**{k: frozen[k] for k in ('storyVersion', 'textVersion', 'sourceHashes')}, 'generatedAt': now,
                                         'humanRecording': False, 'normalization': NORMALIZATION, 'lines': lines}, 2)
    write_record(jobs, {l['id']: l for l in lines}, now)
    print(json.dumps({'made': len(made), 'kept': len(jobs) - len(made), 'seconds': round(sum(l['durationSeconds'] for l in lines), 2),
                      'maxPeakDbfs': max(l['peakDbfs'] for l in lines)}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except CANON.ToolError as error:
        raise SystemExit(CANON.redact(error))
