"""허깅페이스 PRO 매일 자동 운영 — 1TB 비공개 보관 동기화, 전용 Space 3곳 점검과 깨우기, 한도 요약(2026-12-04).

Windows 예약 「SYNK 허깅페이스 매일 자동」(tools/허깅페이스예약설치.ps1, 매일 06:10)이 창 없이 부른다.
AI 추론을 부르지 않고 ZeroGPU 초도 쓰지 않는다(Space에는 첫 화면 GET 한 번만 보낸다).
결과는 상태 폴더의 자동운영.json(마지막 회차)과 자동운영.jsonl(모든 회차)에 남기고, 문제가 있을 때만
tools/아침점검.js가 09:00 무음 알림에 한 줄로 싣는다. 토큰 값은 찍지도 적지도 않는다.

  python -X utf8 tools/허깅페이스자동.py [--실행] [--동기화안함] [--깨우기안함] [--json]
  --실행이 없으면 미리보기다(올리지 않고, 깨우지 않고, 기록 파일도 쓰지 않는다).

끝 코드: 0 정상 · 2 문제 있음(기록은 저장했다) · 1 치명 오류. 시험: python -X utf8 tests/허깅페이스자동.test.py
"""
import argparse
import contextlib
import datetime as dt
import importlib.util
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

os.environ.setdefault('HF_HUB_DISABLE_PROGRESS_BARS', '1')      # 창 없는 pythonw에는 진행 막대를 찍을 곳이 없다

REPO = Path(__file__).resolve().parents[1]
KST = dt.timezone(dt.timedelta(hours=9))
# 여기 적힌 3곳만 본다. 멈춰 둔 옛 Space(h3-* · me2-*)는 건드리지 않는다.
관리스페이스 = {
    'q121235/synk-audio-diarize': True,      # 값 = 비공개여야 하나
    'q121235/synk-media-studio': True,
    'q121235/synk-bg-studio': False,
}
고장단계 = {'BUILD_ERROR', 'RUNTIME_ERROR', 'CONFIG_ERROR', 'NO_APP_FILE', 'PAUSED', 'STOPPED'}
깨울단계 = {'RUNNING', 'RUNNING_BUILDING', 'SLEEPING', 'BUILDING'}
깨우기시간초 = 15
추론경고비율 = 0.85


# ── 바탕 ───────────────────────────────────────────────────────────────

def 상태폴더() -> Path:
    덮어쓰기 = os.environ.get('SYNK_HF_STATE')
    return Path(덮어쓰기) if 덮어쓰기 else \
        Path(os.environ.get('LOCALAPPDATA') or Path.home() / 'AppData' / 'Local') / 'synk' / '허깅페이스'


def _모듈(이름: str, 경로: Path):
    if 이름 not in sys.modules:
        spec = importlib.util.spec_from_file_location(이름, str(경로))
        모듈 = importlib.util.module_from_spec(spec)
        sys.modules[이름] = 모듈
        try:
            spec.loader.exec_module(모듈)
        except BaseException:
            sys.modules.pop(이름, None)
            raise
    return sys.modules[이름]


def _토큰읽기() -> str | None:
    from huggingface_hub import get_token
    return get_token()


def _가리기(글, 토큰: str | None = None) -> str:
    글 = str(글)
    if 토큰:
        글 = 글.replace(토큰, '***')
    글 = re.sub(r'hf_[A-Za-z0-9_]{4,}', 'hf_***', 글)
    글 = re.sub(r'(?i)bearer\s+[^\s\'",}]+', 'Bearer ***', 글)
    return re.sub(r'\s+', ' ', 글).strip()[:200]


def _오류글(e: BaseException, 토큰: str | None) -> str:
    return _가리기(f'{type(e).__name__}: {e}', 토큰)


def 공용작업본(뿌리: Path = REPO) -> Path:
    """연결 워크트리(운영 사본 등)면 메인 작업본, 아니면 받은 폴더 — tools/lib/공용작업본.js와 같은 방식."""
    깃 = 뿌리 / '.git'
    try:
        if not 깃.is_file():
            return 뿌리
        m = re.match(r'gitdir:\s*(.+)', 깃.read_text(encoding='utf-8').strip())
        if not m:
            return 뿌리
        내것 = (뿌리 / m.group(1).strip()).resolve()
        공용 = (내것 / (내것 / 'commondir').read_text(encoding='utf-8').strip()).resolve()
        return 공용.parent if 공용.name.lower() == '.git' else 뿌리
    except OSError:
        return 뿌리


def _기본동기화(대상='all', 실행=False) -> dict:
    # 예약은 운영 사본에서 도는데 git 밖 3D 원본은 메인 작업본에만 있다.
    자산 = None
    if not os.environ.get('SYNK_HF_ASSETS_ROOT'):
        자산 = 공용작업본() / 'experiences' / 'synk-world-home' / 'scene-assets'
    return _모듈('허깅페이스보관', REPO / 'tools' / 'lib' / '허깅페이스보관.py').동기화(대상=대상, 실행=실행, 자산뿌리=자산)


# ── 깨우기 ─────────────────────────────────────────────────────────────

class 토큰안새는리다이렉트(urllib.request.HTTPRedirectHandler):
    """다른 호스트(또는 다른 방식·포트)로 넘겨지면 Authorization을 떼고 따라간다."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        새 = super().redirect_request(req, fp, code, msg, headers, newurl)
        if 새 is not None:
            옛, 갈곳 = urllib.parse.urlsplit(req.full_url), urllib.parse.urlsplit(새.full_url)
            if (옛.scheme, 옛.hostname, 옛.port or 443) != (갈곳.scheme, 갈곳.hostname, 갈곳.port or 443):
                새.remove_header('Authorization')
        return 새


def 스페이스주소(sid: str, host=None) -> str:
    with contextlib.suppress(ValueError):
        u = urllib.parse.urlsplit(str(host or ''))
        if u.scheme == 'https' and (u.hostname or '').endswith('.hf.space') and u.netloc.lower() == u.hostname:
            return f'https://{u.hostname}/'
    return f'https://{sid.replace("/", "-").replace("_", "-").lower()}.hf.space/'


def 깨우기(url: str, 토큰: str | None = None, 처리기들=()) -> dict:
    """첫 화면 GET 한 번. 토큰은 비공개 Space를 부를 때만 받는다. 실패해도 예외를 던지지 않는다."""
    머리 = {'User-Agent': 'synk-hf-auto/1'}
    if 토큰:
        머리['Authorization'] = f'Bearer {토큰}'
    try:
        열개 = urllib.request.build_opener(토큰안새는리다이렉트, *처리기들)
        with 열개.open(urllib.request.Request(url, headers=머리, method='GET'), timeout=깨우기시간초) as r:
            return {'보냄': True, '코드': r.status}
    except urllib.error.HTTPError as e:
        e.close()
        return {'보냄': True, '코드': e.code}
    except Exception as e:  # noqa: BLE001 — 깨우기 실패로 회차를 죽이지 않는다
        return {'보냄': False, '오류': _오류글(e, 토큰)}


# ── 회차 ───────────────────────────────────────────────────────────────

def _동기화단계(실행, 함수, 토큰, 문제들) -> dict:
    칸 = {'건너뜀': False, '실행': 실행, '오류': None, '저장소': {}, '실패': 0}
    자산뿌리 = os.environ.get('SYNK_HF_ASSETS_ROOT')
    if 자산뿌리 and not Path(자산뿌리).is_dir():       # 빈 폴더처럼 「올릴 것 없음」으로 지나가지 않게. LoRA는 이어서 올린다
        칸['오류'] = _가리기(f'SYNK_HF_ASSETS_ROOT 폴더가 없음: {자산뿌리}', 토큰)
        문제들.append(f'1TB 보관 동기화 오류: {칸["오류"]}')
    try:
        보고 = 함수(대상='all', 실행=실행)
        for 키, x in (보고.get('저장소') or {}).items():
            수 = {이름: len(x.get(이름) or []) for 이름 in ('올릴것', '올림', '건너뜀', '차단', '충돌', '실패')}
            수['원격됨'] = x.get('원격됨', True) is True
            수['실패내용'] = [_가리기(f'{y.get("원격")}: {y.get("오류")}', 토큰) for y in (x.get('실패') or [])[:3]]
            칸['저장소'][키] = 수
            칸['실패'] += 수['실패']
            if 수['실패']:
                문제들.append(f'1TB 보관 동기화 실패 {수["실패"]}건({키})')
            if 수['충돌']:
                문제들.append(f'1TB 보관 동기화 이름 충돌 {수["충돌"]}건({키})')
            if not 수['원격됨'] and not 수['실패']:
                문제들.append(f'1TB 보관 원격 저장소를 읽지 못함({키})')
    except (Exception, SystemExit) as e:  # noqa: BLE001 — 다음 단계까지 끝마친다
        오류 = _오류글(e, 토큰)
        칸['오류'] = ' · '.join(filter(None, [칸['오류'], 오류]))
        문제들.append(f'1TB 보관 동기화 오류: {오류}')
    return 칸


def _동기화됨(칸: dict) -> bool:
    return bool(칸['실행']) and not 칸['건너뜀'] and not 칸['오류'] and not 칸['실패'] and \
        all(x['원격됨'] for x in 칸['저장소'].values())


def _옛동기화때(폴더: Path) -> str | None:
    with contextlib.suppress(OSError, ValueError):
        값 = json.loads((폴더 / '자동운영.json').read_text(encoding='utf-8-sig'))
        if isinstance(값, dict) and isinstance(값.get('마지막동기화때'), str):
            return 값['마지막동기화때']
    return None


def _스페이스단계(sid, 기대비공개, api, 토큰, 깨울까, 깨우기함수, 문제들) -> dict:
    이름 = sid.split('/')[-1]
    칸 = {'id': sid, '기대비공개': 기대비공개, '비공개': None, '단계': None, '깨움': None, '오류': None}
    try:
        정보 = api.space_info(sid, timeout=20)
        단계 = getattr(getattr(정보, 'runtime', None), 'stage', None)
        단계 = str(getattr(단계, 'value', 단계) or '모름')
        칸['단계'], 칸['비공개'] = 단계, getattr(정보, 'private', None)
        if 칸['비공개'] is not 기대비공개:
            if 기대비공개 and 칸['비공개'] is False:
                문제들.insert(0, f'심각: 비공개여야 할 Space {이름}가 공개로 열림')
            else:
                문제들.append(f'Space {이름} 공개 여부가 기대와 다름(private={칸["비공개"]})')
        if 단계 in 고장단계:
            문제들.append(f'Space {이름} 상태 {단계}')
        if 깨울까 and 단계 in 깨울단계:
            # 토큰은 비공개로 확인된 Space에만 보낸다.
            쓸토큰 = 토큰 if 기대비공개 and 칸['비공개'] is True else None
            깨움 = 칸['깨움'] = 깨우기함수(스페이스주소(sid, getattr(정보, 'host', None)), 쓸토큰)
            코드 = 깨움.get('코드')
            if not 깨움.get('보냄') or 코드 is None or 코드 >= 400:
                까닭 = f'HTTP {코드}' if 코드 is not None else 깨움.get('오류') or '응답 없음'
                문제들.append(f'{sid} 깨우기 실패({_가리기(까닭, 토큰)})')
    except (Exception, SystemExit) as e:  # noqa: BLE001
        칸['오류'] = _오류글(e, 토큰)
        문제들.append(f'Space {이름} 조회 실패: {칸["오류"]}')
    return 칸


def _한도단계(한도함수, 멈춤함수, 토큰, 문제들) -> dict:
    칸 = {'남은초': None, '기본초': None, '넘친초': None, '멈춤': None}
    try:
        한도 = 한도함수()
        칸.update(남은초=한도['남은'], 기본초=한도['기본'], 넘친초=한도['넘친'])
        if 한도['넘친'] > 0:
            문제들.append(f'ZeroGPU 한도를 {한도["넘친"]:.0f}초 넘겨 씀')
    except (Exception, SystemExit) as e:  # noqa: BLE001
        칸['오류'] = _오류글(e, 토큰)
        문제들.append(f'ZeroGPU 한도 조회 실패: {칸["오류"]}')
    try:
        멈춤 = 멈춤함수()
    except (Exception, SystemExit) as e:  # noqa: BLE001 — 깨진 멈춤 파일도 멈춤이다
        멈춤 = {'까닭': f'멈춤 기록을 읽지 못함({type(e).__name__})'}
    if 멈춤 is not None:
        칸['멈춤'] = _가리기((멈춤.get('까닭') if isinstance(멈춤, dict) else None) or '까닭 모름', 토큰)
        문제들.append(f'ZeroGPU 멈춤: {칸["멈춤"]}')
    return 칸


def _추론단계(함수, 토큰, 문제들) -> dict:
    칸 = {'이번달USD': None, '상한USD': None, '남은USD': None, '호출수': None, '멈춤': None}
    try:
        s = 함수()
        칸.update(이번달USD=s['누적usd'], 상한USD=s['상한usd'], 남은USD=s['남은usd'], 호출수=s['호출수'])
        if s.get('멈춤'):
            칸['멈춤'] = _가리기(s.get('멈춤까닭') or '까닭 모름', 토큰)
            문제들.append(f'월 $2 추론 멈춤: {칸["멈춤"]}')
        if s['상한usd'] > 0 and s['누적usd'] >= s['상한usd'] * 추론경고비율:
            문제들.append(f'월 $2 추론 무료 몫 85% 이상 사용(${s["누적usd"]:.2f} / ${s["상한usd"]:.2f})')
    except (Exception, SystemExit) as e:  # noqa: BLE001
        칸['오류'] = _오류글(e, 토큰)
        문제들.append(f'추론 상태 조회 실패: {칸["오류"]}')
    return 칸


def _저장(폴더: Path, 결과: dict) -> None:
    폴더.mkdir(parents=True, exist_ok=True)
    경로 = 폴더 / '자동운영.json'
    임시 = 경로.with_name(f'{경로.name}.{os.getpid()}.tmp')
    try:
        with open(임시, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(결과, f, ensure_ascii=False, indent=1)
        os.replace(임시, 경로)
    finally:
        임시.unlink(missing_ok=True)
    with open(폴더 / '자동운영.jsonl', 'a', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(결과, ensure_ascii=False) + '\n')


def 실행회차(실행=False, 동기화안함=False, 깨우기안함=False, api=None, 토큰=None, 동기화함수=None, 깨우기함수=None,
         한도함수=None, 멈춤함수=None, 추론상태함수=None, 상태폴더경로=None) -> dict:
    실행 = bool(실행)
    문제들 = []
    if 토큰 is None:
        with contextlib.suppress(Exception):
            토큰 = _토큰읽기()

    if 동기화안함:
        동기화 = {'건너뜀': True, '실행': False, '오류': None, '저장소': {}, '실패': 0}
    else:
        동기화 = _동기화단계(실행, 동기화함수 or _기본동기화, 토큰, 문제들)

    if api is None:
        with contextlib.suppress(Exception):        # 못 만들면 아래에서 Space마다 조회 실패로 적힌다
            from huggingface_hub import HfApi
            api = HfApi(token=토큰)
    스페이스 = [_스페이스단계(sid, 비공개, api, 토큰, 실행 and not 깨우기안함, 깨우기함수 or 깨우기, 문제들)
            for sid, 비공개 in 관리스페이스.items()]

    def 도구(이름):
        return getattr(_모듈('허깅페이스', REPO / 'tools' / '허깅페이스.py'), 이름)()

    def 추론상태():
        return _모듈('허깅페이스추론', REPO / 'tools' / 'lib' / '허깅페이스추론.py').상태()

    폴더 = Path(상태폴더경로) if 상태폴더경로 else 상태폴더()
    때 = dt.datetime.now(KST).isoformat(timespec='seconds')
    결과 = {
        '판': 1, '때': 때, '마지막동기화때': 때 if _동기화됨(동기화) else _옛동기화때(폴더), '실행': 실행,
        '동기화': 동기화, '스페이스': 스페이스,
        'zerogpu': _한도단계(한도함수 or (lambda: 도구('한도읽기')), 멈춤함수 or (lambda: 도구('멈춤보기')), 토큰, 문제들),
        '추론': _추론단계(추론상태함수 or 추론상태, 토큰, 문제들),
        '문제들': 문제들,
    }
    결과['종료코드'] = 2 if 문제들 else 0
    if 실행:
        _저장(폴더, 결과)
    return 결과


# ── 명령줄 ─────────────────────────────────────────────────────────────

def main(argv=None, **주입) -> int:
    p = argparse.ArgumentParser(prog='허깅페이스자동.py', description='허깅페이스 PRO 매일 자동 운영(기본 미리보기)')
    for 이름 in ('--실행', '--동기화안함', '--깨우기안함', '--json'):
        p.add_argument(이름, action='store_true')
    a = p.parse_args(argv)
    try:
        r = 실행회차(실행=a.실행, 동기화안함=a.동기화안함, 깨우기안함=a.깨우기안함, **주입)
    except Exception as e:  # noqa: BLE001
        글 = f'치명 오류: {_가리기(type(e).__name__ + ": " + str(e))}'
        if a.실행:          # 창이 없으니 아침 점검이 볼 수 있게 남겨 본다
            with contextlib.suppress(Exception):
                폴더 = Path(주입.get('상태폴더경로') or 상태폴더())
                _저장(폴더, {
                    '판': 1, '때': dt.datetime.now(KST).isoformat(timespec='seconds'), '마지막동기화때': _옛동기화때(폴더), '실행': True, '문제들': [글], '종료코드': 1})
        print(글, file=sys.stderr)
        return 1
    if a.json:
        print(json.dumps(r, ensure_ascii=False))
    else:
        print(f'허깅페이스 매일 자동 · {"실행" if r["실행"] else "미리보기"} · {r["때"]}')
        for 키, x in r['동기화']['저장소'].items():
            print(f'  보관 {키}: 올릴 것 {x["올릴것"]} · 올림 {x["올림"]} · 건너뜀 {x["건너뜀"]} · 차단 {x["차단"]} · 실패 {x["실패"]}')
        for x in r['스페이스']:
            print(f'  Space {x["id"]}: {x["단계"] or "조회 실패"} · 비공개 {x["비공개"]} · 깨움 {x["깨움"] or "안 함"}')
        print(f'  ZeroGPU {r["zerogpu"]}')
        print(f'  추론 {r["추론"]}')
        for x in r['문제들']:
            print(f'  문제: {x}')
        if not r['문제들']:
            print('  문제 없음')
    return r['종료코드']


if __name__ == '__main__':
    for 이름 in ('stdout', 'stderr'):
        줄 = getattr(sys, 이름)
        if 줄 is None:      # pythonw
            setattr(sys, 이름, open(os.devnull, 'w', encoding='utf-8'))
        else:
            with contextlib.suppress(AttributeError):
                줄.reconfigure(encoding='utf-8')
    sys.exit(main())
