"""AI 누끼 — «무엇이 물건인지»를 보고 배경을 걷는다 (2026-09-07 · 유호 「배경이 왜 짤리는거야?」).

왜 있나 (09-07 실사고 두 번):
  `tools/흰배경걷기.py`(10-20 보관) 는 **색**으로 가른다 — 모서리에서 번져 들어가며 배경색과 가까운 픽셀을 지운다.
  그래서 크림 양모를 크림·흰 바탕에서 찍으면 물건의 밝은 쪽을 배경으로 오인해 파먹는다.
  09-07 새벽 판 42장 중 14장, 낮 판 28장 중 7장이 그렇게 뜯겼고(말풍선·녹음맺음은 산산조각),
  지시문에 「회색 바탕」을 적어도 모델이 27/28 장을 흰 바탕으로 냈다 — 바탕색을 «시켜서» 풀 수 없었다.
  이 도구는 색이 아니라 물건의 «형태»를 본다(rembg · isnet-general-use). 같은 28장을 걸어 보니
  뜯긴 곳이 0 이었다(실측 09-07 · 한 장 4~5초 · 2048px).

무엇을 하나:
  입력 PNG(흰 바탕이 붙은 제미나이 원본) → 알파 붙은 PNG. 크기는 그대로 둔다(자르기·정사각은 룸자산화.py 몫).
  🔑 알파 매팅(가장자리 재계산)은 **기본 끔** — 켜면 펠트 보풀이 흐릿한 후광이 된다(시침핀 실측).
  🔑 모델은 한 번만 올린다(`세션()`) — 스물여덟 장을 각각 띄우면 모델 올리기(38초)를 스물여덟 번 한다.

무엇을 안 하나:
  천·장면(바탕이 곧 그림인 것)에는 쓰지 않는다 — 그건 걷을 배경이 없다. 그 갈래는 공방뒤처리.py(10-20 보관) 가 가른다.
  ✅ **마스코트에도 09-08 에 쟀다** — 마린 34도 판으로 둘을 나란히 걸어 봤다.
     흰배경걷기는 마린의 «크림색 몸»을 통째로 파먹었고(구멍 775점 · 흰그림자 125,374점 ·
     떨어진 조각 1,755점 · 초록 바탕에 얹으니 몸과 꽃이 숭숭 뚫려 보였다), AI 누끼는 온전했다.
     🔑 까닭은 09-07 과 같다 — 크림은 흰 바탕과 색이 가까워 «색으로 가르는 자»가 물건을 배경으로 읽는다.
     ⇒ **마스코트 굽기의 뒤처리는 이 도구가 기본이다.** 흰배경걷기는 어두운 몸(까몽)에만 쓴다.

사용:
  python tools/AI누끼.py <원본.png> [--출력 <경로>] [--크기 4096] [--로컬만]
  기본: 우리 비공개 Space q121235/synk-media-studio(BiRefNet_HR)를 먼저 부르고, 몫 밖 · 멈춤 · 실패면 로컬 rembg로 저절로 넘어간다
        (2026-12-04 — 한도는 tools/허깅페이스.py가 지킨다). 경로에 유호님 · 실존 인물 · 학생 · 고객 낱말이 있으면 처음부터 로컬이다.
  --로컬만 또는 SYNK_HF_DISABLE=1: 로컬 rembg만. --허깅페이스: 옛 호출을 위해 받기만 한다(이미 기본값).
  (모듈로) from AI누끼 import 세션, 걷기 ; im = 걷기(PIL이미지, 세션())   # 기본은 위와 같다. 허깅페이스=False면 로컬만
           걷기는 원본 파일 경로를 알 때만 Space로 보낸다(convert · crop 뒤에는 경로가 사라지므로 원본경로=를 준다). 모르면 로컬이다.
           로컬걷기(PIL이미지, 세션())는 늘 로컬 rembg만 쓴다.
"""
import argparse
import os
import sys
import tempfile

try:
    from PIL import Image
except ImportError:
    sys.exit('Pillow 가 없다 — python -m pip install pillow')

모델이름 = 'isnet-general-use'


def 세션():
    """모델을 한 번 올린다. rembg 가 없으면 이름째 알린다(조용히 빈손으로 돌아가지 않는다)."""
    try:
        from rembg import new_session
    except ImportError:
        sys.exit('rembg 가 없다 — python -m pip install "rembg[cpu]"  (모델 179MB 는 첫 실행에 내려받는다)')
    return new_session(모델이름)


def 로컬걷기(im, 세션값, 긴변=0):
    """로컬 rembg만. PIL 이미지 → RGBA. 긴변>0 이면 그 크기로 줄여 돌린다(0 = 원본 그대로)."""
    from rembg import remove
    im = im.convert('RGB')
    if 긴변 and max(im.size) > 긴변:
        im = im.copy()
        im.thumbnail((긴변, 긴변), Image.LANCZOS)
    return remove(im, session=세션값)


def _꺼짐():
    return str(os.environ.get('SYNK_HF_DISABLE', '')).strip().lower() not in ('', '0', 'false', 'no', 'off')


_쉼 = {'잇단실패': 0}     # 그림 여러 장을 차례로 걷을 때 Space가 두 번 잇달아 실패하면, 이 실행에서는 더 부르지 않는다


def 걷기(im, 세션값=None, 긴변=0, 허깅페이스=None, 원본경로=None):
    """PIL 이미지 → RGBA. 우리 비공개 Space를 먼저 부르고, 못 하면 로컬 rembg. 허깅페이스=False거나 SYNK_HF_DISABLE이면 로컬만.
    기본값은 실제 원본 파일 경로(원본경로 또는 im.filename)를 알 때만 보낸다. 경로를 모르면 개인 자료인지 볼 수 없어 로컬이다.
    허깅페이스=True면 경로를 몰라도 보낸다(경로나 명령줄에 개인 자료 낱말이 있으면 막는다)."""
    경로들 = [x for x in (원본경로, getattr(im, 'filename', None)) if x]
    보내기 = 허깅페이스 or (허깅페이스 is None and any(os.path.isfile(x) for x in 경로들))
    if 보내기 and not _꺼짐() and _쉼['잇단실패'] < 2:
        out = None
        try:
            with tempfile.TemporaryDirectory() as 임시:
                보낼것 = im.convert('RGB')
                if 긴변 and max(보낼것.size) > 긴변:
                    보낼것.thumbnail((긴변, 긴변), Image.LANCZOS)
                입력 = os.path.join(임시, '입력.png')
                보낼것.save(입력)
                받음 = 허깅페이스로걷기(입력, os.path.join(임시, '출력.png'), 긴변, 원본=[*경로들, *sys.argv[1:]])
                if 받음 is not None and 받음.size != 보낼것.size:      # 부르는 쪽이 원본과 화소를 맞대어 쓴다
                    print(f'허깅페이스 누끼 크기가 다르다({받음.size} ≠ {보낼것.size}) — 로컬 rembg로', file=sys.stderr)
                else:
                    out = 받음
        except BaseException as e:  # noqa: BLE001 — 임시 폴더 · PNG 저장 실패(디스크 · 권한)도 로컬로
            if isinstance(e, KeyboardInterrupt):
                raise
            print(f'허깅페이스 누끼 임시 파일 오류: {type(e).__name__}: {str(e)[:200]}', file=sys.stderr)
        if out is not None:
            return out
    return 로컬걷기(im, 세션값 or 세션(), 긴변)


def _허깅페이스모듈():
    if '허깅페이스' not in sys.modules:
        import importlib.util
        spec = importlib.util.spec_from_file_location('허깅페이스', os.path.join(os.path.dirname(os.path.abspath(__file__)), '허깅페이스.py'))
        모듈 = importlib.util.module_from_spec(spec)
        sys.modules['허깅페이스'] = 모듈
        try:
            spec.loader.exec_module(모듈)
        except BaseException:
            sys.modules.pop('허깅페이스', None)
            raise
    return sys.modules['허깅페이스']


def 허깅페이스로걷기(입력, 출력, 긴변=0, 원본=None):
    """우리 비공개 미디어 Space(/remove_bg)로 한 장. 되면 RGBA 이미지, 개인 자료 · 몫 밖 · 실패면 None(까닭은 stderr).
    원본 = 개인 자료인지 볼 경로(하나 또는 여럿). 안 주면 입력 경로를 본다."""
    try:
        hf = _허깅페이스모듈()
        볼것 = [원본 or 입력] if 원본 is None or isinstance(원본, (str, os.PathLike)) else 원본
        if any(hf.개인경로인가(x) for x in 볼것):
            print('유호님 · 실존 인물 · 학생 · 고객 낱말이 있는 경로라 밖으로 보내지 않고 로컬 rembg로', file=sys.stderr)
            return None
        hf._누끼space한장(입력, 출력, 해상도=1024 if (긴변 and 긴변 <= 1024) else 2048, 메모=f'AI누끼 {os.path.basename(입력)}')
        with Image.open(출력) as 원본:
            out = 원본.convert('RGBA')
        if 긴변 > 0 and max(out.size) > 긴변:      # Space는 처리 해상도만 받고 원본 크기로 돌려준다 — --크기는 여기서 지킨다
            out.thumbnail((긴변, 긴변), Image.LANCZOS)
            out.save(출력)
        _쉼['잇단실패'] = 0
        return out
    except BaseException as e:  # noqa: BLE001 — 한도 · 멈춤 · Space 실패 · 로그인 없음 모두 로컬로
        if isinstance(e, KeyboardInterrupt):
            raise
        _쉼['잇단실패'] += 1
        print(f'허깅페이스 누끼 못 함 — 로컬 rembg로: {type(e).__name__}: {str(e)[:200]}', file=sys.stderr)
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('입력')
    ap.add_argument('--출력', help='기본 = <이름>_누끼.png')
    ap.add_argument('--크기', type=int, default=0, help='긴 변 최대(px). 0 = 원본 그대로')
    ap.add_argument('--허깅페이스', action='store_true', help='옛 호출을 위해 받기만 한다(이미 기본값)')
    ap.add_argument('--로컬만', action='store_true', help='허깅페이스를 건너뛰고 로컬 rembg만')
    a = ap.parse_args()
    출력 = a.출력 or (a.입력[:-4] + '_누끼.png')
    out = None if a.로컬만 or _꺼짐() else 허깅페이스로걷기(a.입력, 출력, a.크기)
    if out is None:
        s = 세션()
        out = 로컬걷기(Image.open(a.입력), s, a.크기)
    out.save(출력)
    import numpy as np
    물건몫 = (np.asarray(out.getchannel('A')) > 128).mean() * 100
    # 🔴 윈도 콘솔이 cp949 면 ✅ 같은 글자에서 UnicodeEncodeError 로 죽는다(09-08 실측 · 두 번 밟았다).
    #    파일은 이미 저장한 뒤라 «일은 됐는데 죽은 얼굴»이 된다. 그래서 인쇄만 감싼다.
    줄 = f'✅ {os.path.basename(출력)}  {out.size[0]}x{out.size[1]} · 물건 {물건몫:.1f}%'
    try:
        print(줄)
    except UnicodeEncodeError:
        print(줄.encode('utf-8', 'replace').decode('ascii', 'replace'))


if __name__ == '__main__':
    main()
