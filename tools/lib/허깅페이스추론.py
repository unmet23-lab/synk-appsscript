"""허깅페이스 Inference Providers 감싸개 — PRO에 딸린 월 $2 무료 몫 안에서만 묻는다(2026-12-04).

왜 있나:
  PRO(q121235)에는 매달 $2 크레딧이 딸려 오고, Inference Providers · Jobs · ZeroGPU 넘침이 이 잔액을 같이 쓴다.
  잔액을 넘기면 결제 수단에서 돈이 나갈 수 있으니, 이 도구는 세 겹으로 막는다.
    1. 월 상한 — 이번 달(KST) 장부 누적이 상한(기본 $1.80, 절대 최대 $2.00) 이상이면 부르지 않는다(끝 코드 2).
       부르기 전에 「이번 호출이 최악으로 쓸 돈」까지 더해 넘칠 것 같으면 역시 부르지 않는다.
    2. 402 멈춤 — 서버가 한 번이라도 402 Payment Required를 주면 추론멈춤.json을 남기고, `풀기 --확인` 전까지 모든 호출을 막는다(끝 코드 3).
    3. 잠금 — 추론.lock을 잡고 「검사 → 부르기 → 장부 쓰기」를 한 번에 해, 여러 세션이 같이 「남았다」고 보고 넘치는 일을 막는다.
  ZeroGPU가 넘쳐도 같은 $2 잔액이 깎이므로, 허깅페이스.py의 멈춤.json이 있거나 이번 달 사용기록에 넘친 초가 있으면 역시 막는다.
  장부를 쓸 수 있는지 부르기 전에 먼저 보고, 장부가 깨졌으면 부르지 않으며, 부른 뒤 장부를 못 쓰면 추론멈춤.json을 남긴다.
  단가표에 없는 모델과 「모델:provider」 지정은 얼마가 나갈지 몰라 부르지 않는다. 서버가 이미 과금했을 수 있는 실패는 최악 비용으로 적는다.
  자동 충전 · 결제 전환 코드는 없다. 토큰 값은 어디에도 찍지 않는다.

장부(상태 폴더/추론장부.jsonl, tools/lib/허깅페이스추론.js와 같은 꼴):
  {"때","월","모델","입력토큰","출력토큰","비용usd","비용출처"(api|추정|보수추정|연결전실패),"왕복초","메모","결과"}

사용:
  python -X utf8 tools/lib/허깅페이스추론.py 상태 [--json]
  python -X utf8 tools/lib/허깅페이스추론.py 모델 [--검색 qwen] [--json]
  python -X utf8 tools/lib/허깅페이스추론.py 묻기 "<글>"|--파일 <경로> [--시스템 글] [--모델 빠름] [--json모드] [--최대토큰 1024] [--온도 0.2] [--메모 글] [--json]
  python -X utf8 tools/lib/허깅페이스추론.py 요약 "<글>"|--파일 <경로> [--줄수 3]
  python -X utf8 tools/lib/허깅페이스추론.py 분류 "<글>"|--파일 <경로> --후보 가,나,다
  python -X utf8 tools/lib/허깅페이스추론.py 번역 "<글>"|--파일 <경로> [--대상언어 en]
  python -X utf8 tools/lib/허깅페이스추론.py 풀기 [--확인] [--남은잔액 <USD>]
         (남은잔액 = 결제 화면에서 본 남은 무료 잔액. ZeroGPU 넘침을 풀 때 안 주면 $0이라 이번 달은 더 부르지 않는다)
  (tools/허깅페이스.py 추론 … 으로도 부른다)

끝 코드: 0 됨 · 1 인자 틀림 · 빈 답 · 그 밖의 오류 · 2 월 상한 · 등록 안 된 모델 · 글이나 --파일이 없음 · 3 멈춤(402 · ZeroGPU 넘침).
상태 폴더는 tools/허깅페이스.py와 같다(SYNK_HF_STATE 또는 %LOCALAPPDATA%/synk/허깅페이스/).
"""
import argparse
import contextlib
import datetime as dt
import json
import math
import os
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

KST = dt.timezone(dt.timedelta(hours=9))
끝점 = 'https://router.huggingface.co/v1'
기본월상한 = 1.80
절대월상한 = 2.00          # PRO 월 무료 몫. 환경 변수로도 이 위로는 못 올린다.
잠금낡음초 = 60
청소낡음초 = 30
잠금기다릴초 = 300

# 1M 토큰당 USD (입력, 출력) — 라우터가 어느 provider로 보낼지 모르므로 live provider 가운데 가장 비싼 값(2026-12-04 /v1/models).
# 여기 있는 모델만 부른다. 새 모델은 `모델` 명령과 /v1/models의 pricing 최댓값을 보고 허깅페이스추론.js와 함께 넣는다.
프리셋 = {
    '빠름': 'google/gemma-4-26B-A4B-it',
    '요약': 'google/gemma-4-26B-A4B-it',
    '분류': 'deepseek-ai/DeepSeek-V4.1-Flash-1017',
    '추론': 'deepseek-ai/DeepSeek-V4.1-Flash-1017',
    '고품질': 'Qwen/Qwen3.6-35B-A3B',
    '대형': 'openai/gpt-oss-120b',
}
단가표 = {
    'google/gemma-4-26B-A4B-it': (0.15, 0.60),
    'deepseek-ai/DeepSeek-V4.1-Flash-1017': (0.30, 1.20),
    'Qwen/Qwen3.6-35B-A3B': (0.114, 1.00),
    'openai/gpt-oss-120b': (0.35, 0.95),
}
모르는단가 = (0.50, 1.50)


class 추론한도초과(Exception):
    """이번 달 누적(또는 이번 호출의 최악 비용을 더한 값)이 월 상한에 닿았다."""


class 추론멈춤(Exception):
    """402를 본 뒤 걸린 멈춤이 아직 풀리지 않았다."""


class 추론모델미등록(ValueError):
    """단가표에 없는 모델이거나 provider를 지정했다 — 얼마가 나갈지 몰라 부르지 않는다."""


class 추론상태오류(Exception):
    """장부가 깨졌거나 못 쓴다 — 얼마를 썼는지 믿을 수 없어 부르지 않는다."""


class 추론인자오류(ValueError):
    """명령줄에 글도 --파일도 없거나 그 파일이 없다."""


class 추론오류(Exception):
    """서버가 402 밖의 오류를 줬거나 답이 이상하다."""


# ── 상태 폴더 · 토큰 ───────────────────────────────────────────────────

def 상태폴더() -> Path:
    덮어쓰기 = os.environ.get('SYNK_HF_STATE')
    바탕 = Path(os.environ.get('LOCALAPPDATA') or Path.home() / 'AppData' / 'Local') / 'synk' / '허깅페이스'
    폴더 = Path(덮어쓰기) if 덮어쓰기 else 바탕
    폴더.mkdir(parents=True, exist_ok=True)
    return 폴더


def _토큰() -> str:
    """HF_TOKEN → HF_TOKEN_PATH → HF_HOME/token(없으면 ~/.cache/huggingface/token). 값은 돌려주기만 하고 찍지 않는다."""
    토큰 = (os.environ.get('HF_TOKEN') or '').strip()
    if not 토큰:
        집 = os.environ.get('HF_HOME') or Path.home() / '.cache' / 'huggingface'
        파일 = Path(os.environ.get('HF_TOKEN_PATH') or Path(집) / 'token')
        try:
            토큰 = 파일.read_text(encoding='utf-8').strip()
        except OSError:
            토큰 = ''
    토큰 = 토큰.splitlines()[0].strip() if 토큰 else ''      # 첫 줄만 — 여러 줄이 머리글 오류로 통째로 찍히지 않게
    if not 토큰:
        raise 추론오류('허깅페이스 토큰이 없다 — hf auth login 또는 HF_TOKEN')
    return 토큰


def _토큰있으면() -> str | None:
    try:
        return _토큰()
    except Exception:  # noqa: BLE001 — 가릴 값을 찾는 데만 쓴다
        return None


def _토큰가리기(글, 토큰: str | None = None) -> str:
    """오류 글에 토큰이 섞여 들어와도 찍히지 않게 지운다."""
    글 = str(글)
    if 토큰:
        글 = 글.replace(토큰, '***')
    return re.sub(r'hf_[A-Za-z0-9]{8,}', 'hf_***', 글)


def 월상한읽기() -> float:
    """SYNK_HF_INFER_MONTHLY_CAP_USD(없거나 틀리면 1.80), 절대 2.00을 넘지 않는다."""
    글 = os.environ.get('SYNK_HF_INFER_MONTHLY_CAP_USD')
    try:
        값 = float(글) if 글 not in (None, '') else 기본월상한
    except ValueError:
        값 = 기본월상한
    if not math.isfinite(값) or 값 < 0:
        값 = 기본월상한
    return min(값, 절대월상한)


def _지금() -> dt.datetime:
    return dt.datetime.now(KST)


def _이번달() -> str:
    return _지금().strftime('%Y-%m')


# ── 잠금 ───────────────────────────────────────────────────────────────

def _낡은잠금치우기(자물쇠: Path) -> bool:
    """낡은 잠금을 지운다. 청소 차례는 폴더 만들기로 하나만 맡고, 맡은 뒤 다시 재어 그래도 낡았을 때만 지운다 —
    살아 있는 주인의 잠금은 옮기지도 지우지도 않는다. 청소를 맡지 못했으면 False."""
    청소 = 자물쇠.with_name(f'{자물쇠.name}.gc')
    try:
        os.mkdir(청소)
    except (FileExistsError, PermissionError):      # 남이 청소 중이다(윈도에서 막 지워지는 폴더는 PermissionError)
        with contextlib.suppress(OSError):
            if time.time() - 청소.stat().st_mtime > 청소낡음초:     # 청소하던 쪽이 죽었다
                os.rmdir(청소)
        return False
    try:
        with contextlib.suppress(FileNotFoundError):
            if time.time() - 자물쇠.stat().st_mtime > 잠금낡음초:
                자물쇠.unlink()
        return True
    except PermissionError:
        return False
    finally:
        with contextlib.suppress(OSError):
            os.rmdir(청소)


@contextlib.contextmanager
def _잠금(기다릴초: float = 잠금기다릴초):
    """추론.lock — 잡은 동안 15초마다 mtime을 새로 해 60초 낡음 정리에 걸리지 않게 한다."""
    자물쇠 = 상태폴더() / '추론.lock'
    표 = f'{os.getpid()}.{uuid.uuid4().hex}'
    끝 = time.time() + 기다릴초
    권한막힘 = 0
    while True:
        try:
            fd = os.open(자물쇠, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, 표.encode())
            os.close(fd)
            break
        except FileExistsError:
            권한막힘 = 0
        except PermissionError:     # 윈도에서 막 지워지는 중인 이름이면 잠깐 이렇게 뜬다
            권한막힘 += 1
            if 권한막힘 > 50:
                raise
            time.sleep(0.1)
            continue
        try:
            if time.time() - 자물쇠.stat().st_mtime > 잠금낡음초:   # 잡은 쪽이 죽었다
                if _낡은잠금치우기(자물쇠):
                    continue
        except FileNotFoundError:
            continue
        except PermissionError:
            pass
        if time.time() > 끝:
            raise TimeoutError(f'추론 잠금을 {기다릴초:.0f}초 안에 못 얻었다: {자물쇠}')
        time.sleep(0.1)
    그만 = threading.Event()

    def 숨쉬기():
        while not 그만.wait(15):
            with contextlib.suppress(OSError):
                os.utime(자물쇠, None)

    일꾼 = threading.Thread(target=숨쉬기, daemon=True)
    일꾼.start()
    try:
        yield
    finally:
        그만.set()
        일꾼.join(1)
        with contextlib.suppress(OSError):
            if 자물쇠.read_text(encoding='utf-8') == 표:     # 내가 잡은 것만 지운다
                자물쇠.unlink()


# ── 장부 · 멈춤 ────────────────────────────────────────────────────────

def _장부파일() -> Path:
    return 상태폴더() / '추론장부.jsonl'


def _줄읽기(파일: Path) -> list:
    """JSONL의 dict 줄들. 파일이 없을 때만 빈 목록 — 권한 오류는 그대로, 깨진 줄은 추론상태오류로 올려 부르기를 막는다."""
    try:
        글 = 파일.read_text(encoding='utf-8', errors='replace')
    except FileNotFoundError:
        return []
    줄들 = []
    for x in 글.split('\n'):        # splitlines()는 U+2028 같은 글자에서도 끊는다
        if not x.strip():
            continue
        try:
            값 = json.loads(x)
        except (json.JSONDecodeError, RecursionError):
            값 = None
        if not isinstance(값, dict):
            raise 추론상태오류(f'추론 장부 손상 — 월 상한을 믿을 수 없어 차단({파일.name}을 고친 뒤 다시)')
        줄들.append(값)
    return 줄들


def _장부읽기() -> list:
    return _줄읽기(_장부파일())


def _장부쓰기(줄: dict) -> None:
    순서 = ['때', '월', '모델', '입력토큰', '출력토큰', '비용usd', '비용출처', '왕복초', '메모', '결과']
    정리 = {k: 줄.get(k) for k in 순서}
    글 = json.dumps(정리, ensure_ascii=False, separators=(',', ':')).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    덩이 = 글.encode('utf-8', 'backslashreplace') + b'\n'
    with open(_장부파일(), 'ab+') as f:
        if f.seek(0, os.SEEK_END) > 0:
            f.seek(-1, os.SEEK_END)
            if f.read(1) != b'\n':          # 앞 줄이 끊겨 있으면 붙지 않게
                덩이 = b'\n' + 덩이
        f.write(덩이)


def _장부확인() -> None:
    """돈이 나가기 전에 장부를 쓸 수 있는지 본다(못 쓰면 OSError)."""
    with open(_장부파일(), 'a+', encoding='utf-8'):
        pass


def _장부남기기(줄: dict) -> None:
    """부른 뒤의 기록. 못 쓰면 쓴 돈이 빠지므로 멈춤을 걸고 추론상태오류."""
    try:
        _장부쓰기(줄)
    except Exception as e:  # noqa: BLE001
        with contextlib.suppress(OSError):
            _멈추기('장부 쓰기 실패 — 과금 누락 방지를 위해 멈춤', 모델=줄.get('모델'), 비용usd=줄.get('비용usd'))
        raise 추론상태오류(f'장부 쓰기 실패 — 과금 누락 방지를 위해 멈춤({type(e).__name__})') from e


def _영이상수(값) -> float | None:
    """0 이상의 유한한 숫자면 float, 아니면 None."""
    if not isinstance(값, (int, float)) or isinstance(값, bool):
        return None
    try:
        값 = float(값)
    except OverflowError:
        return None
    return 값 if math.isfinite(값) and 값 >= 0 else None


def _이번달누적(월: str | None = None) -> tuple:
    월 = 월 or _이번달()
    합, 번 = 0.0, 0
    for x in _장부읽기():
        if x.get('월') != 월:
            continue
        번 += 1
        값 = _영이상수(x.get('비용usd'))
        if 값 is None:
            raise 추론상태오류(f'추론 장부 손상 — 비용usd가 0 이상 숫자가 아니라 차단({_장부파일().name}을 고친 뒤 다시)')
        합 += 값
    return round(합, 8), 번


def 멈춤보기() -> dict | None:
    """파일이 없을 때만 None. 깨졌으면 추론멈춤, 권한 오류는 그대로 — 어느 쪽이든 부르지 않는다."""
    try:
        글 = (상태폴더() / '추론멈춤.json').read_text(encoding='utf-8', errors='replace')
    except FileNotFoundError:
        return None
    try:
        값 = json.loads(글)
    except json.JSONDecodeError:
        값 = None
    if not isinstance(값, dict):
        raise 추론멈춤('추론멈춤.json이 깨져 있어 멈춘 것으로 본다 — 결제 화면(huggingface.co/settings/billing)을 본 뒤 `풀기 --확인`')
    return 값


def _넘침기록때() -> str:
    """이번 달 ZeroGPU 사용기록에서 넘친 초가 있던 마지막 때(없으면 빈 글)."""
    때들 = ['']
    for x in _줄읽기(상태폴더() / '사용기록.jsonl'):
        때, 초 = x.get('때'), x.get('넘친초')
        if isinstance(때, str) and 때.startswith(_이번달()) and isinstance(초, (int, float)) and 초 > 0:
            때들.append(때)
    return max(때들)


def _넘침확인읽기() -> dict | None:
    """사람이 결제 화면을 보고 `풀기 --확인`한 기록. 없으면 None, 깨졌으면 빈 dict."""
    try:
        값 = json.loads((상태폴더() / '추론넘침확인.json').read_text(encoding='utf-8', errors='replace'))
    except FileNotFoundError:
        return None
    except json.JSONDecodeError:
        return {}
    return 값 if isinstance(값, dict) else {}


def _넘침확인때() -> str:
    return str((_넘침확인읽기() or {}).get('까지') or '')


def _유효월상한() -> float:
    """월 상한과 「확인한 때의 누적 + 그때 남은 잔액」 가운데 작은 값. 잔액이나 누적이 안 적혔거나 깨졌으면 그 값은 0."""
    상한, 확인 = 월상한읽기(), _넘침확인읽기()
    if 확인 is None:
        return 상한
    때 = 확인.get('때') or 확인.get('까지')
    if isinstance(때, str) and re.match(r'\d{4}-\d{2}', 때) and not 때.startswith(_이번달()):
        return 상한              # 지난달에 확인한 잔액
    return min(상한, round((_영이상수(확인.get('기준누적usd')) or 0.0) + (_영이상수(확인.get('남은잔액usd')) or 0.0), 8))


def 넘침보기() -> dict | None:
    """ZeroGPU가 넘치면 추론과 같은 월 $2 잔액이 깎인다 — 허깅페이스.py의 멈춤이나 이번 달 넘침 기록이 있으면 까닭을 준다."""
    까닭 = 'ZeroGPU 넘침으로 월 $2 잔액이 깎였을 수 있다 — 결제 화면(huggingface.co/settings/billing) 확인 후 진행: '
    try:
        os.stat(상태폴더() / '멈춤.json')
        return {'까닭': 까닭 + '`tools/허깅페이스.py 풀기 --확인`', '때': None}
    except FileNotFoundError:
        pass
    때 = _넘침기록때()
    if 때 > _넘침확인때():
        return {'까닭': 까닭 + '`추론 풀기 --확인`', '때': 때}
    return None


def _막힘() -> dict | None:
    """상태 · 풀기가 보여 줄 멈춤(깨진 멈춤 파일도 멈춤이다)."""
    try:
        멈춤 = 멈춤보기()
    except 추론멈춤 as e:
        멈춤 = {'까닭': str(e), '때': None}
    return 멈춤 if 멈춤 is not None else 넘침보기()


def _멈추기(까닭: str, **덧) -> None:
    경로 = 상태폴더() / '추론멈춤.json'
    임시 = 경로.with_name(f'{경로.name}.{os.getpid()}.tmp')
    with open(임시, 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'까닭': 까닭, '때': _지금().isoformat(timespec='seconds'), **덧}, f, ensure_ascii=False, indent=1)
    os.replace(임시, 경로)


def 상태() -> dict:
    상한 = _유효월상한()
    누적, 번 = _이번달누적()
    멈춤 = _막힘()
    return {'월': _이번달(), '누적usd': 누적, '상한usd': 상한, '남은usd': round(max(0.0, 상한 - 누적), 8),
            '호출수': 번, '멈춤': bool(멈춤), '멈춤까닭': (멈춤 or {}).get('까닭')}


def 풀기(확인: bool = False, 남은잔액: float | None = None) -> dict:
    """402 멈춤과 이번 달 ZeroGPU 넘침 기록의 막음을 푼다. 허깅페이스.py의 멈춤.json은 그 도구가 푼다.
    남은잔액(결제 화면에서 본 무료 잔액 USD)만큼만 이때부터 더 쓸 수 있다. 넘침을 풀 때 안 주면 0. 이미 푼 뒤 다시 적을 수도 있다."""
    if 남은잔액 is not None:
        남은잔액 = float(남은잔액)
        if not math.isfinite(남은잔액) or 남은잔액 < 0:
            raise ValueError('남은잔액은 0 이상의 숫자(USD)다')
    with _잠금():
        if os.path.lexists(상태폴더() / '멈춤.json'):
            return {'멈춤': True, '풀었다': False, '까닭': '먼저 허깅페이스.py 풀기 --확인으로 ZeroGPU 멈춤을 풀어라'}
        try:
            멈춤 = 멈춤보기()
        except 추론멈춤 as e:
            멈춤 = {'까닭': str(e), '때': None}
        넘침 = 넘침보기()
        막힌것 = 멈춤 if 멈춤 is not None else 넘침
        if not 확인:
            if 막힌것 is None:
                return {'멈춤': False, '풀었다': False}
            return {'멈춤': True, '풀었다': False, '까닭': 막힌것.get('까닭'), '때': 막힌것.get('때')}
        if 막힌것 is None and 남은잔액 is None:
            return {'멈춤': False, '풀었다': False}
        if 넘침 or 남은잔액 is not None:
            경로 = 상태폴더() / '추론넘침확인.json'
            임시 = 경로.with_name(f'{경로.name}.{os.getpid()}.tmp')
            임시.write_text(json.dumps({'까지': max(_넘침기록때(), _넘침확인때()), '남은잔액usd': 남은잔액 or 0.0,
                                      '기준누적usd': _이번달누적()[0],
                                      '때': _지금().isoformat(timespec='seconds')}, ensure_ascii=False), encoding='utf-8')
            os.replace(임시, 경로)
        if 멈춤 is not None:
            (상태폴더() / '추론멈춤.json').unlink(missing_ok=True)
        return {'멈춤': False, '풀었다': True, '까닭': (막힌것 or {}).get('까닭') or '남은 잔액을 다시 적었다'}


# ── 모델 · 비용 ────────────────────────────────────────────────────────

def 모델풀기(모델: str) -> str:
    모델 = (모델 or '빠름').strip()
    return 프리셋.get(모델, 모델)


def _등록확인(모델id: str) -> None:
    if 모델id not in 단가표:
        까닭 = 'provider를 지정하면 단가를 보장할 수 없다' if ':' in 모델id else '단가표에 없는 모델이다'
        raise 추론모델미등록(f'{모델id} — {까닭}. 프리셋({" · ".join(프리셋)})이나 단가표의 모델만 부른다')


def 단가(모델id: str) -> tuple:
    return 단가표.get(모델id.split(':')[0], 모르는단가)


def 비용셈(모델id: str, 입력토큰: int, 출력토큰: int, 사용: dict | None = None) -> tuple:
    """(비용usd, 비용출처) — usage.cost가 0 이상 숫자면 그것, 아니면 보수 단가표."""
    값 = (사용 or {}).get('cost')
    if isinstance(값, (int, float)) and not isinstance(값, bool) and math.isfinite(값) and 값 >= 0:
        return round(float(값), 8), 'api'
    입, 출 = 단가(모델id)
    return round(입력토큰 / 1e6 * 입 + 출력토큰 / 1e6 * 출, 8), '추정'


def _최악비용(모델id: str, 메시지: list, 최대토큰: int) -> float:
    """부르기 전 어림 — 글자 하나를 토큰 하나로(한국어 · 영어 모두 넉넉히) 보고, 출력은 최대토큰을 다 쓴다고 본다."""
    입 = sum(len(str(m.get('content', ''))) for m in 메시지) + 16 * len(메시지)
    a, b = 단가(모델id)
    return 입 / 1e6 * a + int(최대토큰) / 1e6 * b


def _토큰수(값) -> int:
    """usage의 토큰 수 — 숫자가 아니거나 음수면 0(장부 쓰기 전에 죽어 비용이 빠지지 않게)."""
    if isinstance(값, (int, float)) and not isinstance(값, bool) and math.isfinite(값) and 값 > 0:
        return int(값)
    return 0


# ── 망 ─────────────────────────────────────────────────────────────────

def _나눠읽기(r, 마감: float) -> bytes:
    """조각마다 마감을 본다. 있으면 read1을 써서, 조금씩 흘려보내는 서버를 64KB가 찰 때까지 기다리지 않는다."""
    읽기 = getattr(r, 'read1', None) or r.read
    조각들 = []
    while True:
        chunk = 읽기(65536)
        if time.monotonic() > 마감:
            r.close()
            raise TimeoutError('전체 응답 제한 시간 초과')
        if not chunk:
            return b''.join(조각들)
        조각들.append(chunk)


class _토큰안새는리다이렉트(urllib.request.HTTPRedirectHandler):
    """다른 호스트(또는 https 밖)로 넘겨지면 토큰을 떼고 따라간다."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        새 = super().redirect_request(req, fp, code, msg, headers, newurl)
        if 새 is not None:
            옛, 갈곳 = urllib.parse.urlsplit(req.full_url), urllib.parse.urlsplit(새.full_url)
            if (옛.hostname, 옛.scheme) != (갈곳.hostname, 갈곳.scheme):
                새.remove_header('Authorization')
        return 새


def _http요청(방법: str, url: str, 토큰: str, 본문: dict | None = None, 시간초: float = 180) -> tuple:
    """(상태코드, 본문 dict 또는 글). 연결 · 머리글 · 본문을 모두 합쳐 시간초 안에 끝낸다. 시험은 이 함수를 바꿔 낀다."""
    data = json.dumps(본문).encode('utf-8') if 본문 is not None else None
    req = urllib.request.Request(url, data=data, method=방법, headers={
        'Authorization': f'Bearer {토큰}', 'Content-Type': 'application/json', 'User-Agent': 'synk-hf-infer/1'})
    마감 = time.monotonic() + 시간초
    칸 = {}

    def 일():
        try:
            try:
                with urllib.request.build_opener(_토큰안새는리다이렉트).open(req, timeout=시간초) as r:
                    글 = _나눠읽기(r, 마감).decode('utf-8', 'replace')
                    칸['답'] = (r.status, 글)
            except urllib.error.HTTPError as e:
                칸['코드'] = e.code
                글 = ''
                with contextlib.suppress(Exception):     # 본문이 끊겨도 상태코드(특히 402)는 살린다
                    글 = _나눠읽기(e, 마감).decode('utf-8', 'replace')
                칸['답'] = (e.code, 글)
        except BaseException as e:  # noqa: BLE001 — 기다리는 쪽에서 다시 던진다
            칸['오류'] = e

    일꾼 = threading.Thread(target=일, daemon=True)      # 머리글을 한 글자씩 흘려보내는 서버도 마감에 끊으려고 따로 돌린다
    일꾼.start()
    일꾼.join(max(0.0, 마감 - time.monotonic()) + 0.2)
    if '답' in 칸:
        코드, 글 = 칸['답']
    elif '오류' in 칸:
        raise 칸['오류']
    elif '코드' in 칸:
        코드, 글 = 칸['코드'], ''
    else:
        raise TimeoutError('전체 응답 제한 시간 초과')
    try:
        return 코드, json.loads(글)
    except json.JSONDecodeError:
        return 코드, 글


def _연결전실패인가(e: BaseException) -> bool:
    """이름 풀이 실패 · 연결 거절 — 요청이 서버에 닿지 않아 돈이 나갈 수 없다."""
    if isinstance(e, urllib.error.URLError) and isinstance(e.reason, BaseException):
        e = e.reason
    return isinstance(e, (socket.gaierror, ConnectionRefusedError))


# ── 묻기 ───────────────────────────────────────────────────────────────

def 묻기(프롬프트: str, 시스템: str = '', 모델: str = '빠름', json모드: bool = False, 최대토큰: int = 1024,
       온도: float = 0.2, 메모: str = '') -> dict:
    모델id = 모델풀기(모델)
    _등록확인(모델id)
    최대토큰 = max(1, min(int(최대토큰), 32768))
    메시지 = ([{'role': 'system', 'content': 시스템}] if 시스템 else []) + [{'role': 'user', 'content': str(프롬프트)}]
    본문 = {'model': 모델id, 'messages': 메시지, 'max_tokens': 최대토큰, 'temperature': float(온도), 'stream': False}
    if json모드:
        본문['response_format'] = {'type': 'json_object'}

    with _잠금():
        멈춤 = 멈춤보기()
        if 멈춤 is not None:
            raise 추론멈춤(f'추론이 멈춰 있다({멈춤.get("때")}): {멈춤.get("까닭")} — 결제 화면을 본 뒤 `풀기 --확인`')
        넘침 = 넘침보기()
        if 넘침:
            raise 추론멈춤(넘침['까닭'])
        상한 = _유효월상한()
        누적, _ = _이번달누적()
        if 누적 >= 상한:
            raise 추론한도초과(f'이번 달 추론 누적 ${누적:.4f} ≥ 상한 ${상한:.2f} — 다음 달까지 부르지 않는다(크레딧으로 넘기지 않는다)')
        최악 = _최악비용(모델id, 메시지, 최대토큰)
        if 누적 + 최악 > 상한:
            raise 추론한도초과(f'이번 호출이 최악 ${최악:.4f}를 쓰면 누적 ${누적:.4f}가 상한 ${상한:.2f}를 넘는다 — 최대토큰을 줄이거나 다음 달에')
        토큰 = _토큰()
        _장부확인()
        시작 = time.time()
        줄 = {'때': _지금().isoformat(timespec='seconds'), '월': _이번달(), '모델': 모델id, '입력토큰': 0, '출력토큰': 0,
             '비용usd': 0.0, '비용출처': '추정', '왕복초': None, '메모': 메모, '결과': '됨'}
        try:
            코드, 답본문 = _http요청('POST', f'{끝점}/chat/completions', 토큰, 본문)
        except BaseException as e:  # noqa: BLE001 — 망 끊김 · 시간 넘김 · Ctrl+C: 서버는 이미 처리했을 수 있어 최악 비용으로 적는다
            비용, 출처 = (0.0, '연결전실패') if _연결전실패인가(e) else (round(최악, 8), '보수추정')
            줄.update(왕복초=round(time.time() - 시작, 2), 결과=f'망 오류: {type(e).__name__}', 비용usd=비용, 비용출처=출처)
            _장부남기기(줄)
            if not isinstance(e, Exception):
                raise
            raise 추론오류(_토큰가리기(f'추론 망 오류: {type(e).__name__}: {e}', 토큰)) from None
        줄['왕복초'] = round(time.time() - 시작, 2)
        if 코드 == 402:
            _멈추기('허깅페이스가 402 Payment Required를 줬다(무료 몫이 떨어졌거나 결제가 필요하다)', 상태코드=402, 모델=모델id)
            줄['결과'] = '402 멈춤'
            with contextlib.suppress(OSError):      # 멈춤은 이미 남았다 — 장부를 못 써도 402로 알린다
                _장부쓰기(줄)
            raise 추론멈춤('402 Payment Required — 멈춤을 걸었다. huggingface.co/settings/billing 을 본 뒤 `풀기 --확인`')
        if 코드 != 200 or not isinstance(답본문, dict):
            줄['결과'] = f'HTTP {코드}'
            if not 400 <= 코드 < 500 or 코드 == 408:     # 4xx 거절 말고는 이미 과금했을 수 있다
                줄.update(비용usd=round(최악, 8), 비용출처='보수추정')
            _장부남기기(줄)
            raise 추론오류(_토큰가리기(f'추론 실패 HTTP {코드}: {str(답본문)[:300]}', 토큰))
        try:
            답 = 답본문['choices'][0]['message']['content']
        except (KeyError, IndexError, TypeError):
            답 = None
        답 = 답 if isinstance(답, str) else ''
        try:
            잘림 = 답본문['choices'][0]['finish_reason'] == 'length'
        except (KeyError, IndexError, TypeError):
            잘림 = False
        사용 = 답본문.get('usage')
        사용 = 사용 if isinstance(사용, dict) else {}
        입력토큰, 출력토큰 = _토큰수(사용.get('prompt_tokens')), _토큰수(사용.get('completion_tokens'))
        답길이 = 최대토큰 if 잘림 or not 답.strip() else max(1, len(답))
        입력길이 = max(1, sum(len(m['content']) for m in 메시지))
        비용있음 = _영이상수(사용.get('cost')) is not None
        if (입력토큰 or 출력토큰) and not 비용있음 and (not 입력토큰 or (not 출력토큰 and 답.strip())):
            입력토큰, 출력토큰 = 입력토큰 or 입력길이, 출력토큰 or 답길이      # 한쪽만 왔다 — 빠진 쪽을 0원으로 두지 않는다
            비용, 출처 = 비용셈(모델id, 입력토큰, 출력토큰)[0], '보수추정'
        elif 입력토큰 or 출력토큰:
            비용, 출처 = 비용셈(모델id, 입력토큰, 출력토큰, 사용)
        else:       # usage가 빠졌다 — 한 글자를 한 토큰으로 넉넉히 세어 비용이 적게 남지 않게
            입력토큰, 출력토큰 = 입력길이, 답길이
            비용, 출처 = max(비용셈(모델id, 입력토큰, 출력토큰)[0], 비용셈(모델id, 0, 0, 사용)[0]), '보수추정'
        줄.update(입력토큰=입력토큰, 출력토큰=출력토큰, 비용usd=비용, 비용출처=출처)
        if not 답.strip():
            줄['결과'] = '실패: 빈응답'
            _장부남기기(줄)
            raise 추론오류(f'모델이 빈 답을 줬다({모델id}) — 최대토큰이 모자랐을 수 있다(비용 ${비용:.6f}는 장부에 적었다)')
        _장부남기기(줄)
        누적후, _ = _이번달누적()
    return {'답': 답, '모델': 답본문.get('model') or 모델id, '입력토큰': 입력토큰, '출력토큰': 출력토큰, '비용usd': 비용,
            '비용출처': 출처, '이번달누적usd': 누적후, '왕복초': 줄['왕복초'], **({'잘림': True} if 잘림 else {})}


def 요약하기(글: str, 줄수: int = 3, 모델: str = '요약', 메모: str = '') -> dict:
    시스템 = (f'너는 요약가다. 주어진 글의 핵심을 한국어 {int(줄수)}줄로 요약한다. 각 줄은 "- "로 시작하고, '
            '글에 없는 내용을 지어내지 않는다. 요약 말고는 아무것도 쓰지 않는다.')
    return 묻기(글, 시스템=시스템, 모델=모델, 최대토큰=min(1024, 160 * int(줄수) + 64), 온도=0.1, 메모=메모 or '요약')


def _json덩이(글: str):
    """글 속 {...} 덩이를 차례로(따옴표 안의 괄호는 세지 않는다)."""
    for i, 글자 in enumerate(글):
        if 글자 != '{':
            continue
        깊이, 따옴표, 건너뜀 = 0, False, False
        for j in range(i, len(글)):
            c = 글[j]
            if 건너뜀:
                건너뜀 = False
            elif 따옴표:
                건너뜀 = c == '\\'
                따옴표 = c != '"'
            elif c == '"':
                따옴표 = True
            elif c == '{':
                깊이 += 1
            elif c == '}':
                깊이 -= 1
                if not 깊이:
                    yield 글[i:j + 1]
                    break


def 분류고르기(답: str, 후보들: list) -> str | None:
    """모델 답에서 후보 하나 — JSON(코드 펜스 · 앞뒤 글 벗김) 먼저, 안 되면 첫 줄의 정확한 · 독립된 구절만. 애매하면 None."""
    for 덩이 in (답, *_json덩이(답)):
        try:
            값 = json.loads(덩이)
        except (json.JSONDecodeError, RecursionError):
            continue
        if isinstance(값, dict) and (덩이 is 답 or '분류' in 값):
            고른값 = 값.get('분류')          # 숫자 0도 살린다
            고름 = ('' if 고른값 is None else 고른값 if isinstance(고른값, str) else json.dumps(고른값, ensure_ascii=False)).strip()
            return 고름 if 고름 in 후보들 else None
    앞 = re.split(r'["\'(\s]*(?:까닭|이유)["\']?\s*[:：]', 답, maxsplit=1)[0]     # 설명 문장에 섞인 후보는 보지 않는다
    첫줄 = next((x.strip() for x in 앞.split('\n') if re.search(r'\w', x) and not x.strip().startswith('```')), '')
    맨글 = re.sub(r'^\W+|\W+$', '', 첫줄)
    for x in 후보들:
        if x in (첫줄, 맨글):
            return x
    찾음 = {x for x in 후보들 if re.search(rf'(?<!\w){re.escape(x)}(?!\w)', 첫줄)}     # 겹치는 후보도 저마다 찾는다
    return 찾음.pop() if len(찾음) == 1 else None


def 분류하기(글: str, 후보들: list, 모델: str = '분류', 메모: str = '') -> dict:
    후보들 = [str(x).strip() for x in 후보들 if str(x).strip()]
    if not 후보들:
        raise ValueError('분류 후보가 없다')
    시스템 = ('너는 분류기다. 주어진 글이 아래 후보 중 무엇에 가장 가까운지 하나만 고른다. '
            f'후보: {json.dumps(후보들, ensure_ascii=False)}. '
            'JSON으로만 답한다: {"분류": "<후보 중 하나 그대로>", "까닭": "<한 문장>"}')
    out = 묻기(글, 시스템=시스템, 모델=모델, json모드=True, 최대토큰=256, 온도=0.0, 메모=메모 or '분류')
    out['분류'] = 분류고르기(out['답'], 후보들)
    return out


def 번역초안(글: str, 대상언어: str = 'en', 모델: str = '고품질', 메모: str = '') -> dict:
    시스템 = (f'너는 번역가다. 주어진 글을 대상 언어({대상언어})로 자연스럽게 옮긴 초안을 쓴다. '
            '뜻을 더하거나 빼지 않고, 번역문 말고는 아무것도 쓰지 않는다.')
    return 묻기(글, 시스템=시스템, 모델=모델, 최대토큰=min(4096, max(256, len(str(글)) * 3)), 온도=0.2, 메모=메모 or f'번역 {대상언어}')


def 모델목록(검색: str = '') -> dict:
    토큰 = _토큰()
    코드, 본문 = _http요청('GET', f'{끝점}/models', 토큰, None, 60)
    if 코드 != 200 or not isinstance(본문, dict):
        raise 추론오류(_토큰가리기(f'모델 목록 실패 HTTP {코드}: {str(본문)[:200]}', 토큰))
    ids = sorted(str(x.get('id')) for x in 본문.get('data') or [] if isinstance(x, dict) and x.get('id'))
    if 검색:
        ids = [x for x in ids if 검색.lower() in x.lower()]
    return {'모델': ids, '프리셋': dict(프리셋), '단가표': {k: list(v) for k, v in 단가표.items()}}


# ── 명령줄 ─────────────────────────────────────────────────────────────

def _글읽기(값: str | None, 파일: str | None = None) -> str:
    """글(-이면 표준입력) 또는 --파일. @로 시작하는 글도 그냥 글이다 — 바깥에서 온 「@.env」가 파일을 흘리지 않게."""
    if (값 is None) == (파일 is None):
        raise 추론인자오류('글과 --파일 가운데 하나만 준다')
    if 파일 is not None:
        if not Path(파일).is_file():
            raise 추론인자오류(f'파일이 없다: {파일}')
        return Path(파일).read_text(encoding='utf-8')
    return sys.stdin.read() if 값 == '-' else 값


def _결과찍기(out: dict, json출력: bool) -> None:
    if json출력:
        print(json.dumps(out, ensure_ascii=False))
        return
    print(out.get('답', ''))
    print(f'[{out["모델"]} · 입력 {out["입력토큰"]} · 출력 {out["출력토큰"]} · ${out["비용usd"]:.6f}({out["비용출처"]})'
          f' · 이번 달 ${out["이번달누적usd"]:.4f} · {out["왕복초"]}초' + (' · 최대토큰에서 잘림' if out.get('잘림') else '') + ']', file=sys.stderr)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog='허깅페이스추론.py', description='허깅페이스 Inference Providers — 월 무료 몫 안에서만')
    sub = p.add_subparsers(dest='명령', required=True)
    s = sub.add_parser('상태'); s.add_argument('--json', action='store_true')
    s = sub.add_parser('모델'); s.add_argument('--검색', default=''); s.add_argument('--json', action='store_true')
    s = sub.add_parser('묻기')
    s.add_argument('글', nargs='?')
    s.add_argument('--파일')
    s.add_argument('--시스템', default='')
    s.add_argument('--모델', default='빠름')
    s.add_argument('--json모드', action='store_true')
    s.add_argument('--최대토큰', type=int, default=1024)
    s.add_argument('--온도', type=float, default=0.2)
    s.add_argument('--메모', default='')
    s.add_argument('--json', action='store_true')
    s = sub.add_parser('요약'); s.add_argument('글', nargs='?'); s.add_argument('--파일'); s.add_argument('--줄수', type=int, default=3)
    s.add_argument('--모델', default='요약'); s.add_argument('--메모', default=''); s.add_argument('--json', action='store_true')
    s = sub.add_parser('분류'); s.add_argument('글', nargs='?'); s.add_argument('--파일'); s.add_argument('--후보', required=True, help='쉼표로 나눈 후보')
    s.add_argument('--모델', default='분류'); s.add_argument('--메모', default=''); s.add_argument('--json', action='store_true')
    s = sub.add_parser('번역'); s.add_argument('글', nargs='?'); s.add_argument('--파일'); s.add_argument('--대상언어', default='en')
    s.add_argument('--모델', default='고품질'); s.add_argument('--메모', default=''); s.add_argument('--json', action='store_true')
    s = sub.add_parser('풀기'); s.add_argument('--확인', action='store_true')
    s.add_argument('--남은잔액', type=float, help='결제 화면에서 본 남은 무료 잔액(USD)')
    a = p.parse_args(argv)
    try:
        if a.명령 == '상태':
            d = 상태()
            if a.json:
                print(json.dumps(d, ensure_ascii=False))
            else:
                print(f'{d["월"]} 추론 누적 ${d["누적usd"]:.4f} / 상한 ${d["상한usd"]:.2f} · 남은 ${d["남은usd"]:.4f} · {d["호출수"]}번'
                      + (f' · 멈춤: {d["멈춤까닭"]}' if d['멈춤'] else ''))
            return 0
        if a.명령 == '모델':
            d = 모델목록(a.검색)
            if a.json:
                print(json.dumps(d, ensure_ascii=False))
            else:
                for k, v in 프리셋.items():
                    print(f'프리셋 {k}: {v}  (1M 토큰 ${단가(v)[0]} / ${단가(v)[1]})')
                print(f'— 라우터 모델 {len(d["모델"])}개' + (f' (검색 「{a.검색}」)' if a.검색 else ''))
                for x in d['모델'][:200]:
                    print(x)
            return 0
        if a.명령 == '묻기':
            _결과찍기(묻기(_글읽기(a.글, a.파일), a.시스템, a.모델, a.json모드, a.최대토큰, a.온도, a.메모), a.json)
            return 0
        if a.명령 == '요약':
            _결과찍기(요약하기(_글읽기(a.글, a.파일), a.줄수, a.모델, a.메모), a.json)
            return 0
        if a.명령 == '분류':
            out = 분류하기(_글읽기(a.글, a.파일), a.후보.split(','), a.모델, a.메모)
            if not a.json:
                out = {**out, '답': out['분류'] or f'(후보 밖 답) {out["답"]}'}
            _결과찍기(out, a.json)
            return 0
        if a.명령 == '번역':
            _결과찍기(번역초안(_글읽기(a.글, a.파일), a.대상언어, a.모델, a.메모), a.json)
            return 0
        if a.명령 == '풀기':
            d = 풀기(a.확인, a.남은잔액)
            if not d['멈춤'] and not d['풀었다']:
                print('멈춤 없음')
                return 0
            if d['풀었다']:
                print(f'풀었다 (까닭이었던 것: {d.get("까닭")})')
                return 0
            print(f'멈춤: {d.get("까닭")}' + (f' ({d["때"]})' if d.get('때') else ''))
            print('결제 화면(huggingface.co/settings/billing)에서 크레딧이 나갔는지 본 뒤 --확인을 붙여 다시 부른다')
            return 2
    except 추론한도초과 as e:
        print(_토큰가리기(str(e), _토큰있으면()), file=sys.stderr)
        return 2
    except 추론멈춤 as e:
        print(_토큰가리기(str(e), _토큰있으면()), file=sys.stderr)
        return 3
    except (추론모델미등록, 추론인자오류) as e:
        print(_토큰가리기(str(e), _토큰있으면()), file=sys.stderr)
        return 2
    except ValueError as e:
        print(_토큰가리기(str(e), _토큰있으면()), file=sys.stderr)
        return 1
    except Exception as e:  # noqa: BLE001 — 상태 파일을 못 읽는 것도 여기 — 부르지 않았다
        print(_토큰가리기(str(e), _토큰있으면()), file=sys.stderr)
        return 1
    return 1


if __name__ == '__main__':
    for 줄 in (sys.stdout, sys.stderr):
        with contextlib.suppress(AttributeError):
            줄.reconfigure(encoding='utf-8')
    sys.exit(main())
