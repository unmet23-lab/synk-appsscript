# 영상 관문 판 — /굽기전검수 · /마감작업(Fable 5.2 울트라 관문)의 검수자들이 나눠 볼 판과 숫자를 한 번에 만든다(2026-11-12, Claude).
#
# 왜: 관문 워크플로(.claude/workflows/video-gate.js)는 검수자 여럿이 컷을 나눠 본다. 판을 검수자마다 그때그때 만들면 토큰이 들고 꼴이
#   매번 달라져서, 판과 숫자는 이 도구가 정한 꼴로 만들고 검수자는 읽기만 한다. 판은 Claude가 그림을 줄이는 크기(긴 변 1568 · 약 115만 화소)
#   안으로 만들어 보내도 더 줄지 않게 한다. 기계 숫자는 거르기용이다 — 판정은 검수자 눈이 한다.
#
#   시작 그림은 읽은 표(tools/lib/컷표읽기.py)의 콘티 그림이다 — 그 컷 「시작그림」 칸의 첫 장(~ · 절대 경로 · 편 폴더 기준)을 먼저, 칸이 비면 <정지 폴더>/<컷>.png|jpg를 쓴다.
#   T28(얼굴 폭) · 꾸러미(굽는 그림)도 같은 곳에서 받는다. 같은 컷 이름의 줄(토막)이 여럿이면 컷 목록에 한 번 싣고, 굽기전은 판마다 그 판의 콘티 그림을, 마감은 토막마다 띠를 싣는다(11-30). 맨 위 「소품」 줄의 기준그림(탈것 · 되풀이 소품)도 기준으로 싣는다.
#   끝 그림(11-30)은 같은 판 토막의 「끝그림」 칸 첫 장이다(꾸러미가 굽는 끝 그림과 같은 칸). 받은 뒤 「다시」 판을 시작 · 끝 그림 판으로 다시 굽는 편이
#   늘어, 깨노니 CM 굽기전 관문(11-29)에서 검수 세션이 끝 그림을 손으로 판에 더했다. 적힌 파일이 없으면 「못함」에 남는다.
#   python -I -X utf8 tools/영상관문판.py <컷표.json> --관문 굽기전 [--그림 <정지 폴더>] [--그림지시문 <폴더>] [--꾸러미 <폴더>] [--출력 <폴더>] [--컷 C3,C7]
#   python -I -X utf8 tools/영상관문판.py <컷표.json> --관문 마감 --최종 <최종.mp4> [--원본 <원본.mp4>] [--그림 <정지 폴더>] [--출력 <폴더>] [--컷 C3,C7]
#   python -I -X utf8 tools/영상관문판.py --견줌만 --칸 <감정 자리|겉의 결> --단계 <시작 그림|영상에서 뜬 장> --컨셉 <컨셉|공통> --돌림 <1|2|3> --소금 <글> --출력 <폴더>
#
#   기본값(편 = 컷표가 있는 폴더): --그림 <편>/정지 · --그림지시문 <편>/이미지지시문 · --꾸러미 <편>/꾸러미 · --출력 <편>/검수/판_<관문>
#   --컷: 다시 검수 — 그 컷과 앞뒤 이웃 컷의 판만 만든다(이웃은 이어짐을 보려고).
#
# 만드는 것(<출력>/):
#   판목록.json  워크플로가 받는 목록 — 컷마다 열 그림 · 기준 그림 · 판 · 도구 끝 코드 · 못 만든 것
#   숫자.json    컷마다 밝기 · 붉푸 비 · 앞뒤보다 튐 · 첫 장 겹침(같은 시작 그림 의심) · 얼굴 수 · 엔진 흔적(굽기전) · 사람 움직임(마감) · 연속성 항목
#                · 굽기전은 「원본지문」과 「판들」({판: {원본파일, 원본지문}}) — 참고용(견줌에는 쓰지 않는다)
#   ../그림지문.json  굽기전이고 출력이 <편>/검수/굽기전_<시각>/판일 때 — 판에 실은 그림의 sha1 앞 16자({"컷": {컷: {판: 지문}}}). 검수가 본 그림이다 —
#                내기 도구의 컷연속성검사.관문결과검사가 이 파일만 읽어 낼 1_시작과 견준다. 짓기 전에 검수 폴더에 판지음.json(표식)을 배타적으로 만들고, 표식 · 이 파일 · 결과.json · 판/판목록.json이 있으면 다시 짓지 않는다
#   굽기전  그림_<컷>.jpg(시작 그림 · 한 컷이 판을 둘 쓰면 둘째 판은 그림_<컷>__판<판>.jpg) · 그림_<컷>_끝.jpg(컷표 「끝그림」이 있는 컷 — 시작 그림과 같은 크기로, 그 컷 「그림」의 끝에 붙인다)
#           · 기준_<장면|인물>_<이름>.jpg · 전체_<n>.jpg(시작 그림만) · 장면_<장면>_<n>.jpg(끝 그림은 시작 그림 바로 뒤 「<컷> 끝」 칸)
#           · 얼굴_<배역>_<n>.jpg · 얼굴_여럿_<n>.jpg
#   마감    띠_<컷>.jpg(컷 안 고른 간격 8장 · 같은 컷의 둘째 토막부터 띠_<컷>__<n>.jpg) · 움직임_<컷>.jpg(사람 컷 가운데 1초를 1/8초 8장) · 끝.jpg(끝 3초 0.25초 12장)
#           · 원본_<컷>.jpg(컷표 detail에 "원본": [시작초, 끝초]가 있고 --원본을 줬을 때 — 위 우리 25 · 50 · 75%, 아래 원본 같은 자리)
#           · 전체 · 장면(컷 가운데 장) · 얼굴 판은 굽기전과 같은 꼴. 정지 폴더가 있으면 시작 그림의 엔진 흔적도 숫자에 붙인다(제작 규칙 「검수」 엔진 표)
#   그리고 tools/컷연속성검사.py(굽기전 --그림 · --그림지시문 · --지시문, 마감 --영상) · 끝판검사.py · 사람움직임.py(사람 컷마다)를 돌려 숫자에 붙인다.
#   마감에서는 tools/최종본검사.py(굳음 · 구간굳음 · 같은판 · 되풀이 · 끝소리 · 끝화소 · 조용구간 + 흐름 — 컷 안 탈것 · 배경 움직임,
#   + 첫머리굳음 — 컷 첫 0.25초가 굳은 채로 시작, 11-18)도 처음부터 함께 돌린다(11-16).
#     11-15 서울로 관문에서 이 도구가 돌지 않아 「빠진 것 찾기」가 짚었고, 정지 판만 본 검수자들은 유호님이 짚으신 움직임 흠 여섯을 하나도 못 봤다.
#     걸린 항목은 그 시각이 든 컷의 숫자 「최종본」 줄에 붙고, 판목록 「도구」에 요약이, 출력 폴더 최종본검사.json에 원래 결과가 남는다.
#     흐름 · 굳음 · 첫머리굳음 항목이 걸린 컷은 「살펴볼움직임」에 넣는다. 흐름 항목이 걸린 컷에는 흐름_<컷>.jpg(시간띠 — 띠 셋의 가운데 가로 줄을 1/24초마다 아래로 쌓음.
#     세로로 곧은 줄은 멈춤, 기운 줄은 움직임)를 그 컷 그림에 더한다. 최종본검사를 못 돌리면 「못함」에 남는다.
#   마감의 귀(tools/마감귀.js — 말 줄마다 빠르기 · 잘림 · 묻힘 · 먹먹함 · 원고 닮음을 재고 모델의 귀가 듣는다, 12-05 오리진 장 261205-ALL-video-gate-hear-and-compare 2부)는
#     설정(docs/마케팅/제작양식/영상양식/관문귀견줌.json · 환경 변수 SYNK_관문귀견줌으로 바꿈)의 「마감관문에서돌림」이 참일 때만 최종본검사와 함께 띄워 출력 폴더에
#     귀.json을 받는다(마감귀가 제 기한 「기한초」를 넘기면 들은 것까지만 낸다). 판목록 「도구」에는 끝 코드와 줄 수만 싣는다 — 이 줄은 검수자 지시문과 결과.json에
#     실리므로 들린 말 · 원고 글을 싣지 않는다. 못 띄우거나 귀.json을 못 받으면 「못함」에 남긴다. 거짓이거나 설정 파일이 없으면 판은 그 전과 글자까지 같다.
#   본보기 견줌(같은 장 3부): 같은 설정의 「견줌」 절에서 「상태」가 「켬」인 칸(감정 자리 · 겉의 결)만 싣는다. 켠 칸에 「단계」(시작 그림 · 영상에서 뜬 장의
#     목록)나 「컨셉」(컨셉 이름의 목록)이 있으면 이 관문의 단계와 컷표 「컨셉」이 그 목록에 들 때만 싣고, 아니면 꺼 둔 칸과 같이 다룬다(되돌려 잰 단계와 컨셉 밖으로
#     켬을 넓히지 않는다 — 12-05에 재 보니 칸마다 단계에 따라 가르는 힘이 달랐다. 목록이 이름의 목록 꼴이 아니어도 싣지 않는다). 잴 장은 감정 자리가 컷표 「감정자리」 컷과
#     사건 「감정」 컷, 겉의 결이 기 · 승 · 전 · 결 띠마다 첫 컷과 끝 컷이다(굽기전은 판에 실은 그 컷의 시작 그림 · 지문은 파일 sha256, 마감은 최종본에서 그 컷
#     첫 토막의 3분의 2 지점을 긴 변 1568로 뜬 장 · 지문은 dHash 16진 글). 감정 자리가 「견줌.잴장상한」을 넘으면 열린 줄이 있는 컷 → 사건 「감정」 컷(사건
#     차례) → 「감정자리」 컷(컷 차례)으로 고르고 넘친 수를 적는다. --컷(다시 회차)은 고친 컷 가운데 그 칸의 잴 컷이거나 열린 줄이 있는 컷만 싣고, 앞 회차에
#     가린 장과 같은 컷(굽기전 지문이 같음 · 마감 닮음 거리 「견줌.같은장거리」 이하)은 묻지 않고 「이어갈장」으로 넘긴다(열린 줄과 가린 장은 관문본보기.js 열린줄.
#     물을 장 없이 잇는 컷만 있는 칸도 보낸다 — 채점이 실림의 「이어감」 컷에 앞 판정을 다시 적는다).
#     판 폴더 · 메모 아래 놓일 파일이 올라가지 않는 자리인지 파일 경로로 git에 물은 뒤 관문본보기.js 뽑기를 부른다(판폴더 <출력>/견줌, 실림 <검수 폴더>/견줌실림.json,
#     소금 = 검수 폴더 이름). 판목록에는 「견줌」(칸마다 물음 · 차림과 묶음마다 ㄱ · ㄴ · 장 경로 · 답 파일 · 싣지 않은 컷 수 · 이어간 컷 수)만 더한다 — 열쇠 ·
#     본보기 번호 · 출처는 싣지 않는다. 켠 칸이 있는 회차에만 꺼 둔 칸의 까닭을 「견줌안실음」에 적는다(「못함」 · 끝 코드에는 넣지 않는다). 설정을 못 읽거나
#     검수 폴더가 아니거나 올라가는 자리이거나 창고 · 본보기가 모자라 못 뜨면 견줌만 빠지고 까닭이 「못함」에 남는다. 두 칸이 모두 꺼져 있으면(「견줌」 절이 없거나
#     설정 파일이 없을 때도) 판은 그 전과 글자까지 같고 오류 화면에 한 줄만 낸다. 창고 도구는 환경 변수 SYNK_관문본보기도구(node로 돌릴 스크립트)로 바꿔 끼운다.
#   등급 본보기(12-06 회고 장부 15행): 같은 설정의 「등급본보기」 절이 「켬」이면 관문본보기.js 등급본보기로 다시 굽기를 고르신 흠(P0 · P1)과 그대로 마감하신 흠(P2)을
#     등급마다 「등급별상한」장까지 <출력>/등급본보기/에 뜨고(단계는 견줌과 같은 이 관문의 단계, 소금 = 검수 폴더 이름), 판목록 「등급본보기」에 그림 경로와
#     흠 요약만 싣는다(출처 · 편 이름 · 말씀 원문은 싣지 않는다). 창고가 없거나 비었거나 그 단계의 본보기가 없거나 출력이 올라가는 자리이면 오류 화면에 한 줄만 내고
#     조용히 빠진다(「못함」 · 끝 코드에 넣지 않는다 — 창고 없는 PC에서도 판이 그 전과 글자까지 같다). 절이 없거나 설정 파일이 없으면 부르지 않는다.
#   --견줌만(되돌려 재는 길): 편 · 컷표 없이 「뽑기」에 되돌려 요청을 넘겨 <출력>/판/판목록.json(「견줌」만)과 <출력>/견줌실림.json을 놓는다. 설정의 켬 · 끔은
#     보지 않는다. 출력 경로에 「검수」 마디가 있으면(편 폴더의 검수/ 아래) 거절한다. 끝 코드: 0 뜸 · 2 못 뜸 · 1 입력 오류.
#
# 숫자 문턱(거르기용): 첫 장 dHash 거리 5 이하면 같은 시작 그림 의심(「이어찍기」 이웃은 뺌) · 같은 시간대 이웃 평균보다 밝기 30 · 붉푸 비 0.3 넘게
#   다르면 튐(같은 장면 이웃끼리) · 사람 컷인데 얼굴 0 · 사람 없는 컷인데 얼굴 · 한 사람 컷에 얼굴 여럿 · 사람 움직임(컷 가운데 2.5초) 0.12 아래는 「살펴볼움직임」 —
#   움직임은 검수자 눈에 맡기지 않고 검수 세션이 1/8초 띠를 직접 본다(11-07 Fable이 8장 띠를 받고도 멈춘 손을 두 번 놓쳤다).
# 끝 코드: 0 다 만듦 · 2 못 만든 것이 있음(판목록 「못함」) · 1 입력 오류.
# 시험: node --test tests/영상관문.test.js(워크플로 모의 실행 · 이음). 이 도구는 그림 라이브러리 · ffmpeg가 있어야 돌아 PC에서 실제 편으로 확인한다.
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import time
import tempfile
import unicodedata
import uuid
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")  # 얼굴 검출 때마다 찍히는 OpenCV 알림을 끈다

try:
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
except ImportError as e:
    print(f"그림 라이브러리가 없다({e.name}) — numpy · Pillow가 필요하다", file=sys.stderr)
    sys.exit(1)

뿌리 = Path(__file__).resolve().parent.parent
문서 = 뿌리.parent  # 기준그림이 「synk-vendor/…」처럼 Documents 기준으로 적힌 편이 있다
굽기폴더 = 뿌리 / "docs" / "마케팅" / "PULSE_포트폴리오_제작준비_20261012"
사람움직임도구 = 굽기폴더 / "시댄스무제한" / "사람움직임.py"
끝판도구 = 굽기폴더 / "video" / "끝판검사.py"
연속성도구 = 뿌리 / "tools" / "컷연속성검사.py"
모션색도구 = 뿌리 / "tools" / "lib" / "모션색연속성관문.py"   # 0토큰 광학 흐름 · 색 연속성(마감 기본 켬 · SYNK_모션색=끔이면 끈다)
모션색시간 = 300
모션색스키마 = "synk-motion-color-gate/v1"
모션색움직임 = ("direction_reversal", "foot_body_mismatch", "freeze")
_읽기 = None


def 컷표읽기():
    """tools/lib/컷표읽기.py — 읽은 표(사람 · 시작 그림 · 판 · 토막)를 네 도구가 한 곳에서 받는다. -I로 돌 때도 되게 경로로 불러온다."""
    global _읽기
    if _읽기 is None:
        import importlib.util
        spec = importlib.util.spec_from_file_location("컷표읽기", str(뿌리 / "tools" / "lib" / "컷표읽기.py"))
        _읽기 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(_읽기)
    return _읽기
최종본도구 = 뿌리 / "tools" / "최종본검사.py"
# 최종본검사는 「--컷표」로 부른다 — 항목(기본+흐름: 굳음 · 같은판 · 되풀이 · 끝 · 화소 · 조용 · 멈춤 · 첫머리 · 흐름)과 컷초를 그 도구가 컷표에서 정해,
#   편집 단계(synk-video 6단계)에서 같은 명령으로 잰 결과를 .tmp/최종본검사캐시에서 다시 쓴다(11-23 — 한 영상을 두 번 재지 않는다. 그 전 이 판의 항목에는
#   화면멈춤 「멈춤」이 빠져 있었다, 설계 검토 GA7)
흐름항목 = {"흐름갈림", "멈췄다감", "제자리바퀴"}
확인항목 = 흐름항목 | {"조용구간", "첫머리굳음", "말넘김", "전환깜빡임", "컷뒤첫말", "컷앞말", "말보다짧은컷", "자막보다짧은컷", "소리사건"}   # 판목록 요약의 「확인」
최종본시간 = 3600   # 3분 2000×550 편에서 흐름만 1~2분, 굳음(사람움직임 · rembg)까지 몇 분 — 관문 판의 다른 일과 함께 돈다
마감귀도구 = 뿌리 / "tools" / "마감귀.js"
귀설정기본 = 뿌리 / "docs" / "마케팅" / "제작양식" / "영상양식" / "관문귀견줌.json"
귀여유초 = 300   # 마감귀는 제 기한(설정 「기한초」, 첫 값 15분)을 넘기면 들은 것까지만 내고 끝난다 — 그때 듣던 한 판(agy 한 번 최대 3분)과 쓰기를 기다린다
본보기도구 = 뿌리 / "tools" / "관문본보기.js"
견줌칸들 = (("감정 자리", "감정자리"), ("겉의 결", "겉의결"))   # (칸 이름, 설정 「견줌」 절의 열쇠)
견줌물음 = {"감정 자리": "이 장 하나만 보고 인물의 마음이 표정 · 눈 · 입 · 몸짓으로 읽히는 정도",
          "겉의 결": "싸 보이는지 공들여 보이는지(색감, 질감, CG의 완성도)"}
견줌단계 = {"굽기전": "시작 그림", "마감": "영상에서 뜬 장"}
견줌상한기본, 같은장거리기본 = 12, 5
견줌묶음상한 = 4      # 관문본보기.js의 묶음상한과 같다 — 뽑기 전에 올라가는 자리인지 물을 파일 경로를 셀 때만 쓴다
등급본보기초 = 600    # 등급본보기는 등급마다 몇 장만 다시 뜬다
등급상한기본 = 2
견줌뽑기초 = 1800     # 뽑기는 장마다 ffmpeg로 다시 뜬다 — 칸 둘 · 묶음 셋이면 그림 마흔여덟 장
YUNET = Path.home() / ".rembg" / "models" / "yunet" / "face_detection_yunet_2023mar.onnx"
글꼴후보 = [Path("C:/Windows/Fonts/malgunbd.ttf"), Path("C:/Windows/Fonts/malgun.ttf"), Path("/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf")]
긴변, 화소 = 1568, 1_150_000
그림확장자 = (".png", ".jpg", ".jpeg", ".webp")
판칸 = 8          # 전체 · 장면 판 한 장의 칸 수 — 이야기를 읽을 만한 크기(9:16이면 칸 약 284×505)
얼굴칸 = 30         # 얼굴판 한 장(6×5) — 칸 약 196px
움직임초 = 2.5      # 사람 움직임은 컷 가운데 이만큼만 잰다(긴 컷 302장에 60초 → 2.5초면 컷당 20초 안팎)
겹침문턱, 밝기문턱, 붉푸문턱, 굳음 = 5, 30.0, 0.3, 0.12
흔적표 = [("GPT", (b"OpenAI", b"ChatGPT", b"gpt-image", b"DALL")), ("Google", (b"Google", b"Gemini", b"Imagen")), ("C2PA", (b"c2pa", b"C2PA", b"jumb"))]


def 파일이름(이름):
    """컷 · 장면 · 배역 이름을 파일 이름에 쓸 수 있게(윈도에서 못 쓰는 글자 · 빈칸 → _)."""
    return re.sub(r'[\\/:*?"<>|\s]', "_", str(이름))


def 찾기(p, 편):
    if not p:
        return None
    q = Path(os.path.expanduser(str(p)))
    for c in ([q] if q.is_absolute() else [편 / q, 뿌리 / q, 문서 / q]):
        if c.exists():
            return c.resolve()
    return None


def 글꼴(크기):
    for p in 글꼴후보:
        if p.exists():
            try:
                return ImageFont.truetype(str(p), 크기)
            except OSError:
                pass
    return ImageFont.load_default()


def 줄이기(im):
    w, h = im.size
    s = min(1.0, 긴변 / max(w, h), (화소 / (w * h)) ** 0.5)
    return im if s >= 1.0 else im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)


# 판 그림을 쓰기 직전에 그 파일이 공개 저장소에 올라가는 자리인지 묻는 문(origin-261205-…-close-r2 GA16) — 판만들기가 켠다(None이면 묻지 않는다).
# 판을 다 지은 뒤 메모자리를 물으면 무시되지 않는 미공개 그림이 이미 디스크에 남는다. 막힌 그림은 한 바이트도 쓰지 않고 「막힘」에 모아
# 판목록 「못함」과 메모자리(계획된 그림으로 함께 묻는다)에 남긴다. 저장소 밖 폴더는 폴더마다 한 번만 git에 묻고, 저장소 안은 쓸 파일마다 check-ignore로 묻는다
# (판/그림_C01.jpg처럼 한 파일만 .gitignore에 적힌 규칙도 놓치지 않는다).
_그림문 = None
# 이번 회차가 미공개 회차인지(견줌만 · 비공개 · 공모전 편) — 판만들기 · 견줌만판이 정하고 메모자리가 기본값으로 읽는다(GA6)
_회차비공개 = False


def 회차비공개정하기(값):
    global _회차비공개
    _회차비공개 = bool(값)


def 그림문열기():
    global _그림문
    _그림문 = {"밖": {}, "막힘": []}
    return _그림문


def 그림써도되나(경로):
    문 = _그림문
    if 문 is None:
        return True
    절대 = Path(os.path.abspath(경로))
    키 = str(절대.parent)
    if 키 not in 문["밖"]:
        조상 = 절대.parent
        while not 조상.exists() and 조상.parent != 조상:
            조상 = 조상.parent
        try:
            실제 = Path(os.path.realpath(조상))
        except OSError:
            실제 = 조상
        문["밖"][키] = 깃뿌리(실제) is None
    if 문["밖"][키] and not os.path.lexists(절대):
        return True
    됨, _ = 안올라가는지([절대])
    if 됨:
        return True
    문["막힘"].append(str(절대))
    return False


def 저장(im, 경로, 지문=None):
    그림 = 줄이기(im.convert("RGB"))
    이름 = str(Path(경로).resolve())
    if not 그림써도되나(경로):
        return 이름   # 쓰지 않는다 — 판목록 「못함」과 메모자리가 막힌 그림을 알린다(GA16)
    if 지문 is None:
        그림.save(경로, "JPEG", quality=90)
    else:
        with BytesIO() as 버퍼:
            그림.save(버퍼, "JPEG", quality=90)
            내용 = 버퍼.getvalue()
        Path(경로).write_bytes(내용)
        지문[이름] = hashlib.sha256(내용).hexdigest()
    return 이름


def 꼬리표(im, 글, 크기):
    d = ImageDraw.Draw(im)
    f = 글꼴(크기)
    x0, y0, x1, y1 = d.textbbox((0, 0), 글, font=f)
    d.rectangle([0, 0, x1 - x0 + 12, y1 - y0 + 10], fill=(0, 0, 0))
    d.text((6 - x0, 5 - y0), 글, font=f, fill=(255, 255, 255))
    return im


def 맞춤(im, w, h):
    """비율을 지키며 w×h 칸 안에 넣고 남는 곳은 어둡게 채운다(원본 비율이 다른 판도 늘리지 않게)."""
    im = im.convert("RGB")
    s = min(w / im.size[0], h / im.size[1])
    t = im.resize((max(1, round(im.size[0] * s)), max(1, round(im.size[1] * s))), Image.LANCZOS)
    칸 = Image.new("RGB", (w, h), (24, 24, 24))
    칸.paste(t, ((w - t.size[0]) // 2, (h - t.size[1]) // 2))
    return 칸


def 판짜기(그림들, 꼬리들, 비=None, 열=None):
    """칸을 격자로 — 열을 안 주면 판이 정사각에 가깝게, 판 전체가 긴 변 1568 · 115만 화소 안에 들게 칸 크기를 정한다."""
    n = len(그림들)
    a = 비 or (그림들[0].size[0] / 그림들[0].size[1])
    if 열 is None:
        열 = min(range(1, n + 1), key=lambda c: abs(c * a / ((n + c - 1) // c) - 1))
    행 = (n + 열 - 1) // 열
    tw = min(긴변 / 열, 긴변 * a / 행, (화소 * a / (열 * 행)) ** 0.5)
    tw, th = max(8, int(tw)), max(8, int(tw / a))
    판 = Image.new("RGB", (열 * tw, 행 * th), (24, 24, 24))
    크기 = max(11, th // 12)
    for i, (g, 글) in enumerate(zip(그림들, 꼬리들)):
        칸 = 맞춤(g, tw, th) if g is not None else Image.new("RGB", (tw, th), (60, 0, 0))
        판.paste(꼬리표(칸, 글 or ("못 뽑음" if g is None else ""), 크기) if (글 or g is None) else 칸, ((i % 열) * tw, (i // 열) * th))
    return 판


def 나눠짜기(항목, 칸수, 이름앞, 출력, 비=None, 지문=None):
    """[(그림, 꼬리)] → 칸수씩 판 여러 장. 경로 목록을 돌려준다."""
    경로들 = []
    for k in range(0, len(항목), 칸수):
        조각 = 항목[k:k + 칸수]
        경로들.append(저장(판짜기([g for g, _ in 조각], [c for _, c in 조각], 비), 출력 / f"{이름앞}_{k // 칸수 + 1}.jpg", 지문))
    return 경로들


def 영상정보(영상):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration",
                        "-of", "json", str(영상)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    j = json.loads(r.stdout or "{}")
    s = (j.get("streams") or [{}])[0]
    num, _, den = (s.get("r_frame_rate") or "24/1").partition("/")
    fps = float(num) / float(den) if den and float(den) else 24.0
    return int(s.get("width") or 0), int(s.get("height") or 0), fps or 24.0, float((j.get("format") or {}).get("duration") or 0)


def 한장(영상, t, w, h):
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{max(0.0, t):.3f}", "-i", str(영상), "-frames:v", "1",
                        "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    return Image.frombytes("RGB", (w, h), r.stdout[:w * h * 3]) if len(r.stdout) >= w * h * 3 else None


def 여러장(영상, 시각들, 크기, 일꾼):
    w, h = 크기
    return list(일꾼.map(lambda t: 한장(영상, t, w, h), 시각들))


def 뽑을크기(w, h, 긴=1920):
    s = min(1.0, 긴 / max(w, h))
    return max(2, int(w * s) // 2 * 2), max(2, int(h * s) // 2 * 2)


def 빛값(그림):
    a = np.asarray(그림.convert("RGB").resize((96, 96))).astype(np.float32)
    밝기 = float((0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]).mean())
    return round(밝기, 1), round(float(a[..., 0].mean() / max(1.0, a[..., 2].mean())), 3)


def 지문(그림):
    """dHash 64비트 — 거의 한 색인 장(검은 페이드 · 흰 화면)은 지문이 다 같아져 None(겹침에서 뺀다)."""
    a = np.asarray(그림.convert("L").resize((9, 8), Image.LANCZOS)).astype(np.int16)
    if float(a.std()) < 4.0:
        return None
    return int("".join("1" if b else "0" for b in (a[:, 1:] > a[:, :-1]).flatten()), 2)


def 엔진흔적(경로):
    try:
        b = Path(경로).read_bytes()
    except OSError:
        return "못 읽음"
    b = b[:4_000_000] + b[-200_000:]
    return "·".join(이름 for 이름, 표 in 흔적표 if any(m in b for m in 표)) or "흔적 없음"


class 얼굴찾개:
    def __init__(self):
        self.cv2, self.까닭 = None, None
        try:
            import cv2
            self.cv2 = cv2
        except ImportError:
            self.까닭 = "cv2가 없어 얼굴판을 못 만듦"
            return
        if not YUNET.exists():
            self.cv2, self.까닭 = None, f"얼굴 검출 모델이 없어 얼굴판을 못 만듦({YUNET})"

    def 찾기(self, 그림):
        if not self.cv2 or 그림 is None:
            return []
        cv2 = self.cv2
        a = np.asarray(그림.convert("RGB"))[:, :, ::-1].copy()
        h, w = a.shape[:2]
        s = min(1.0, 960 / max(w, h))
        작은 = cv2.resize(a, (max(1, int(w * s)), max(1, int(h * s)))) if s < 1 else a
        fd = cv2.FaceDetectorYN.create(str(YUNET), "", (작은.shape[1], 작은.shape[0]), 0.7, 0.3, 5000)
        _, faces = fd.detect(작은)
        out = [] if faces is None else [tuple(float(v) / s for v in f[:4]) for f in faces]
        return sorted(out, key=lambda r: -r[2] * r[3])

    @staticmethod
    def 자르기(그림, 상자):
        x, y, fw, fh = 상자
        cx, cy, half = x + fw / 2, y + fh / 2, max(fw, fh) * 0.8
        return 그림.crop((int(cx - half), int(cy - half), int(cx + half), int(cy + half))).resize((256, 256), Image.LANCZOS)


def 돌리기(명령, 시간=1200, 입력=None):
    try:
        r = subprocess.run([str(x) for x in 명령], input=입력, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=시간)
        return r.returncode, r.stdout, r.stderr
    except subprocess.TimeoutExpired:
        return None, "", f"{시간}초 넘게 걸려 멈춤"
    except OSError as e:
        return None, "", str(e)


def 시간띠(영상, t, dur, 크기):
    """컷 안 시간띠 — 띠 셋(위 · 가운데 · 아래)의 가운데 가로 줄(5줄 평균)을 1/24초마다 아래로 쌓는다. 곧은 세로 줄은 멈춤, 기운 줄은 움직임.
    화면 전체의 이동(카메라 · 편집의 자르는 창)은 장마다 위상 상관으로 재서 빼고 같은 장면 줄을 따라간다 — 서울로 11-14 판 C08은 자르는 창이
    2.3초에 240줄 올라가, 고정 줄로 쌓으면 장면을 훑은 사진처럼 나왔다. 화면 밖으로 나간 자리는 검게 둔다."""
    w, h = 크기
    t0, t1 = t + 0.08, t + max(0.2, dur - 0.08)
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{t0:.3f}", "-i", str(영상), "-t", f"{t1 - t0:.3f}", "-an",
                        "-vf", f"fps=24,scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    n = len(r.stdout) // (w * h * 3)
    if n < 4:
        return None
    a = np.frombuffer(r.stdout[: n * w * h * 3], np.uint8).reshape(n, h, w, 3)
    import cv2
    작게 = np.ascontiguousarray(a[:, ::4, ::4].mean(axis=3), dtype=np.float32)
    창 = cv2.createHanningWindow((작게.shape[2], 작게.shape[1]), cv2.CV_32F)
    ox, oy, 이동 = 0.0, 0.0, [(0.0, 0.0)]
    for i in range(1, n):
        (dx, dy), _ = cv2.phaseCorrelate(작게[i - 1], 작게[i], 창)
        ox, oy = ox + dx * 4, oy + dy * 4
        이동.append((ox, oy))
    겹 = max(1, min(4, 360 // n))
    cx, cy = 이동[n // 2]          # 띠 줄은 컷 가운데 장에 맞춘다 — 화면이 많이 움직여도 양 끝에서 덜 빠진다
    이동 = [(mx - cx, my - cy) for mx, my in 이동]
    덩이 = []
    for b, 이름 in enumerate(("위", "가운데", "아래")):
        y0 = (b + 0.5) * h / 3
        줄 = np.zeros((n, w, 3), np.uint8)
        for i, (mx, my) in enumerate(이동):
            y = int(round(y0 + my))
            if not 2 <= y < h - 2:
                continue
            row = a[i, y - 2:y + 3].mean(axis=0).astype(np.uint8)
            s = int(round(-mx))
            if s >= 0:
                줄[i, s:] = row[:w - s] if s < w else 0
            else:
                줄[i, :w + s] = row[-s:]
        판 = Image.fromarray(np.repeat(줄, 겹, axis=0))
        덩이.append(꼬리표(판, f"{이름} 띠  {t0:.2f}→{t1:.2f}s ↓ (카메라 이동을 뺌)", max(12, w // 90)))
    전체 = Image.new("RGB", (w, sum(d.size[1] for d in 덩이) + 8 * (len(덩이) - 1)), (255, 255, 255))
    y = 0
    for d in 덩이:
        전체.paste(d, (0, y))
        y += d.size[1] + 8
    return 전체


def 컷시간(표):
    d, seq, 끝 = 표.get("detail") or [], 표.get("seq") or [], float(표.get("end") or 0)
    시작 = {str(r[0]): float(r[1]) for r in seq if isinstance(r, list) and len(r) > 1}
    out = []
    for i, x in enumerate(d):
        t = x.get("t", 시작.get(str(x.get("cut"))))
        dur = x.get("dur")
        if dur is None and t is not None:
            다음 = d[i + 1].get("t", 시작.get(str(d[i + 1].get("cut")))) if i + 1 < len(d) else (끝 or None)
            dur = (float(다음) - float(t)) if 다음 is not None else None
        out.append((None if t is None else float(t), None if dur is None else float(dur)))
    return out


def 고른컷(컷들, 컷인자):
    if not 컷인자:
        return 컷들, []
    원함 = [c.strip() for c in 컷인자.split(",") if c.strip()]
    없음 = [c for c in 원함 if c not in 컷들]
    고름 = set()
    for c in 원함:
        if c in 컷들:
            i = 컷들.index(c)
            고름.update(컷들[max(0, i - 1):i + 2])
    return [c for c in 컷들 if c in 고름], 없음


def 표식잡기(검수폴더, 관문):
    """검수 폴더에 판지음.json을 배타적으로 만든다(os.O_CREAT | os.O_EXCL) → 만들었으면 참, 이미 있으면 거짓.
    표식을 잡은 실행만 판을 짓는다 — 같은 검수 폴더에 두 실행이 함께 들어와 지문을 덮지 못한다(GPT 검수 영상남은넷b-다시1 GA3 · GA6). 표식은 지우지 않는다(한 번만 짓는다)."""
    검수폴더 = Path(검수폴더); 검수폴더.mkdir(parents=True, exist_ok=True)
    try:
        fd = os.open(검수폴더 / "판지음.json", os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        return False
    with os.fdopen(fd, "w", encoding="utf-8") as 표식:
        표식.write(json.dumps({"도구": "tools/영상관문판.py", "관문": 관문, "시각": time.strftime("%Y-%m-%dT%H:%M:%S")}, ensure_ascii=False))
    return True


def 시작그림(읽은, 컷):
    """그 컷의 시작 그림 → (경로 | None, 알림 | None) — 읽은 표의 콘티 그림(T28이 재는 그림 · 꾸러미가 굽는 그림과 같은 곳에서 고른다)"""
    g = 읽은.콘티그림(컷)
    return g.경로, g.탈


def 끝그림(읽은, 컷, 판값=None):
    g = 읽은.콘티끝그림(컷, 판값)
    return g.경로, g.탈


# 최종본검사(merged_segs)는 컷표 경계를 소수 셋째 자리로 받아 그 장에서 3장 안에 찾은 경계가 있으면 찾은 경계로 합친다
말넘김합침장 = 3


def 컷장(t, fps):
    """컷표 시작 초 → 최종본검사가 쓰는 장 번호 — 컷표컷초(f"{t:.3f}")와 int(round(초 × fps))와 같은 셈"""
    return int(round(float(f"{t:.3f}") * fps))


def 컷표순번(시간):
    """--컷초 입력 순번 → 컷 이름. 최종본검사.컷표컷초와 같은 거름(첫 컷을 빼고 시각 있는 컷만)이라 순번이 1:1로 맞는다.
    시간: [(컷, 시작초, 길이초)] → [(순번, 컷, 시작초)]"""
    return [(i, c, t) for i, (c, t) in enumerate((c, t) for c, t, _ in 시간[1:] if t is not None)]


def 걸림컷(h, 시간, fps):
    """최종본검사 걸림 하나 → 그 시각이 든 컷 이름(없으면 None). 시간: [(컷, 시작초, 길이초)].
    「원본경계순번」이 없는 옛 결과를 위한 길이다(걸림컷들이 부른다). 말넘김은 경계 뒤 컷에 붙인다 — 그 장에서 정수 3장 안(검사가 합치는 거리)의
    가장 가까운 컷표 경계를 찾고, 없으면 장 한가운데로 찾는다(GB5 · GA1 · GA6). 장은 걸림의 정수 「장」, 없으면 round(초 × fps)다."""
    a = float(h.get("초") or 0)
    b = float(h.get("끝초") or a)
    m = (a + b) / 2
    if h.get("항목") == "말넘김" and fps:
        fps = float(fps)
        장 = int(h["장"]) if isinstance(h.get("장"), int) and not isinstance(h.get("장"), bool) else round(a * fps)
        가까운 = []
        for c, t, dur in 시간:
            if t is None or not dur or t <= 0:
                continue
            차 = abs(컷장(t, fps) - 장)
            if 차 <= 말넘김합침장:
                가까운.append((차, -t, c))   # 같은 거리면 뒤 컷(말넘김은 경계 뒤 컷에 붙인다)
        if 가까운:
            return min(가까운)[2]
        m = (장 + 0.5) / fps
    for c, t, dur in 시간:
        if t is not None and dur and t <= m < t + dur:
            return c
    return None


def 장든컷(장, 시간, fps):
    """장 번호가 든 컷 — 최종본검사와 같은 셈의 컷 시작 장이 그 장 이하인 마지막 컷(시각 없는 컷은 건너뛴다).
    그 컷의 끝(시작 + 길이 — 컷시간이 컷표의 길이 · 다음 컷 시작 · 편 끝으로 정한다)이 장 한가운데보다 앞이면 None이다. 컷표 컷 사이 빈 틈의
    자동 경계(A 0~2초 · B 5초 시작 · 3초 경계)를 이미 끝난 A에 붙이면 --컷 C 다시 검수에서 편 단위 경고까지 사라진다(GA4). 길이를 모르면 끝을 열어 둔다."""
    든 = None
    for c, t, dur in 시간:
        if t is None:
            continue
        if 컷장(t, fps) <= 장:
            든 = (c, t, dur)
    if 든 is None:
        return None
    c, t, dur = 든
    if dur is not None and not (장 + 0.5) / fps < t + dur:
        return None
    return c


def 걸림컷들(h, 시간, fps):
    """최종본검사 걸림 하나 → [(컷 이름, 앞컷)] — 경고를 붙일 모든 컷. 앞컷이 참이면 「경계 앞 컷」 표기로 붙인다(GA5 · GA9).
    말넘김 걸림에 「원본경계순번」이 있으면 그 순번의 컷표 컷(경계 뒤 컷)을 모두 넣는다 — 3장 안에서 한 경계로 합쳐진 컷표 경계 X · B가 모두 경고를 받아
    --컷 B로 B만 다시 검수해도 세부 경고가 빠지지 않는다. 「자동경계」가 참이거나 순번이 비었으면 정수 「장」이 든 컷도 넣는다 — 순번으로 뒤 컷에 이미
    귀속된 경계면 그 컷은 앞컷 표기(A 안의 찾은 경계가 컷표 B와 합쳐진 자리: A · B 어느 쪽만 다시 봐도 경고가 남는다). 옛 결과(순번 · 장 없음)는 걸림컷 길."""
    if h.get("항목") != "말넘김" or not fps or not isinstance(h.get("원본경계순번"), list):
        c = 걸림컷(h, 시간, fps)
        return [(c, False)] if c is not None else []
    fps = float(fps)
    이름 = {i: c for i, c, _ in 컷표순번(시간)}
    out = []
    for i in h["원본경계순번"]:
        c = 이름.get(i) if isinstance(i, int) and not isinstance(i, bool) else None
        if c is not None and all(c != x for x, _ in out):
            out.append((c, False))
    if h.get("자동경계") or not out:
        장 = h.get("장")
        장 = int(장) if isinstance(장, int) and not isinstance(장, bool) else round(float(h.get("초") or 0) * fps)
        c = 장든컷(장, 시간, fps)
        if c is not None and all(c != x for x, _ in out):
            out.append((c, bool(out)))
    return out


_가림 = None


def 경로가림(글):
    """최종본검사.오류.txt 같은 외부 원문을 판에 옮길 때 이 PC 절대 경로를 가린다 — 최종본검사.mask_paths를 빌리고, 못 부르면 경로 머리부터 줄 끝까지 가린다(GA8)"""
    global _가림
    if _가림 is None:
        try:
            import importlib.util
            spec = importlib.util.spec_from_file_location("최종본검사_가림", str(최종본도구))
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            _가림 = mod.mask_paths
        except Exception:  # noqa: BLE001 — cv2 등이 없는 PC
            _가림 = lambda x: re.sub(r"(?:(?<!\w)[A-Za-z]:[\\/]|\\{2,}|(?<![\w.:/])/(?:Users|home|tmp|var|private|root|mnt|media|Volumes|opt|srv|run|data|workspace|github)/)[^\r\n]*", "<경로>", str(x))  # noqa: E731
    return _가림(글)


def 최종본받기(일, 출력, 최종, 표, 순서, 숫자, 살펴볼, 컷목록, 편항목, 도구, 못함):
    """함께 돌린 최종본검사를 받아 걸린 항목을 그 시각이 든 컷의 숫자 「최종본」 줄에 붙인다. 흐름 · 굳음 · 첫머리굳음이 걸린 컷은 살펴볼움직임에, 흐름이 걸린 컷엔 시간띠를."""
    try:
        코드 = 일.wait(timeout=최종본시간)
    except subprocess.TimeoutExpired:
        일.kill()
        못함.append(f"최종본검사가 {최종본시간}초 넘게 걸려 멈춤")
        도구.append({"이름": "최종본검사", "끝코드": None, "요약": "시간 넘김 — 못 받음"})
        return
    결과파일 = 출력 / "최종본검사.json"
    try:
        j = json.loads((결과파일.read_text(encoding="utf-8").strip().splitlines() or ["{}"])[-1])
    except (OSError, json.JSONDecodeError):
        j = {}
    if "걸림" not in j:
        오류 = (출력 / "최종본검사.오류.txt").read_text(encoding="utf-8", errors="replace").strip() if (출력 / "최종본검사.오류.txt").exists() else ""
        못함.append(f"최종본검사 결과를 못 읽음(끝 코드 {코드}): {경로가림(j.get('오류') or 오류)[:200]}")
        도구.append({"이름": "최종본검사", "끝코드": 코드, "요약": "결과 없음"})
        return
    시간 = [(c, *tt) for c, tt in zip(순서, 컷시간(표))]
    항목별 = {}

    띠한 = set()
    w, hgt, _, _ = 영상정보(최종)
    크기 = 뽑을크기(w, hgt, 긴변)
    줄 = {c: i for i, c in enumerate(순서)}
    for h in j.get("걸림", []):
        이름 = str(h.get("항목"))
        항목별[이름] = 항목별.get(이름, 0) + 1
        글 = f"{이름} · {str(h.get('글'))[:260]}"
        붙일 = 걸림컷들(h, 시간, j.get("fps"))   # 말넘김은 합쳐진 컷표 경계의 뒤 컷 모두(+ 경계 앞 컷) — GA5 · GA9
        if not 붙일:
            편항목.append(f"최종본 · {글}")
            continue
        for c, 앞컷 in 붙일:
            if c not in 숫자:
                continue   # 다시 검수(--컷)에서 고르지 않은 컷
            숫자[c].setdefault("최종본", []).append(f"{이름}(경계 앞 컷 — 이 컷 끝에서 다음 컷으로 넘어가는 말) · {str(h.get('글'))[:260]}" if 앞컷 else 글)
            if (이름 in 흐름항목 or 이름 in ("굳음", "구간굳음", "첫머리굳음")) and c not in 살펴볼:
                살펴볼.append(c)
            if 이름 in 흐름항목 and c not in 띠한:
                띠한.add(c)
                t, dur = 시간[줄[c]][1], 시간[줄[c]][2]
                그림 = 시간띠(최종, t, dur, 크기) if t is not None and dur else None
                항목 = next((x for x in 컷목록 if x["cut"] == c), None)
                if 그림 is not None and 항목 is not None:
                    항목["그림"].append(저장(그림, 출력 / f"흐름_{파일이름(c)}.jpg"))
    for x in j.get("못잼", []):
        못함.append(f"최종본검사 {x.get('항목')}: 못 잼 — {경로가림(str(x.get('오류')))[:160]}")
    단단 = {k: v for k, v in 항목별.items() if k not in 확인항목}
    부드 = {k: v for k, v in 항목별.items() if k in 확인항목}
    도구.append({"이름": "최종본검사", "끝코드": 코드,
                "요약": (f"걸림 {sum(단단.values())}" + (f"({' · '.join(f'{k} {v}' for k, v in 단단.items())})" if 단단 else "")
                       + f" · 확인 {sum(부드.values())}" + (f"({' · '.join(f'{k} {v}' for k, v in 부드.items())})" if 부드 else "")
                       + (f" · 못 잼 {len(j.get('못잼', []))}" if j.get("못잼") else "")),
                "결과": str(결과파일.resolve())})


def 모션색컷표쓰기(표, 사본폴더):
    """GD2(12-08 GPT 6.2 교차 검수) — 판과 같은 컷 경계(컷시간 — detail 우선)를 { cuts: [{ id, startSec }] }로 사본 폴더에 써 경로를 돌려준다.
    원본 컷표를 그대로 넘기면 모션색연속성은 seq를 detail보다 앞세워(seq에 연출 시각이 든 편) 컷 경계가 판과 어긋난다. 시각이 하나도 없으면 None(스스로 찾음)."""
    detail = 표.get("detail") or []
    컷 = [{"id": str(x.get("cut")), "startSec": t} for x, (t, _d) in zip(detail, 컷시간(표)) if t is not None]
    if not 컷:
        return None
    경로 = Path(사본폴더) / "모션색_컷표.json"
    경로.write_text(json.dumps({"cuts": 컷}, ensure_ascii=False), encoding="utf-8")
    return 경로


def 모션색띄우기(최종, 표, 출력, 사본폴더):
    """마감 — 0토큰 모션색연속성을 최종본검사와 나란히 띄운다. (일, 탈)을 돌려준다(못 띄우면 일은 None, 탈에 까닭).
    GD1(12-08 GPT 6.2 교차 검수) — 결과.json · 색경계_비교.jpg(원본 프레임)는 출력이 git 무시 자리일 때만 출력/모션색/에 쓴다.
    올라가는 자리면 --밖 없이 stdout JSON만 받고, stdout · 오류 글도 사본 폴더에 둔다 — 공개 자리에는 한 바이트도 남기지 않는다.
    받을 자리는 일.모션색밖(None이면 stdout만) · 일.모션색로그(stdout · 오류 글 폴더)에 붙여 모션색받기에 넘긴다."""
    밖 = 출력 / "모션색"
    됨, _까닭 = 안올라가는지([밖 / "결과.json", 밖 / "색경계_비교.jpg", 출력 / "모션색.stdout.txt", 출력 / "모션색.오류.txt"])
    로그 = 출력 if 됨 else Path(사본폴더)
    try:
        if 됨 and (밖 / "결과.json").exists():
            (밖 / "결과.json").unlink()   # 옛 회차 결과를 이번 계측으로 잘못 읽지 않게(받는 자리일 때만 지운다)
        컷표 = 모션색컷표쓰기(표, 사본폴더)
        명령 = [sys.executable, "-I", "-X", "utf8", str(모션색도구), str(최종)] + (["--컷표", str(컷표)] if 컷표 is not None else [])
        명령 += (["--밖", str(밖)] if 됨 else []) + ["--json"]
        with open(로그 / "모션색.stdout.txt", "w", encoding="utf-8") as 나감, open(로그 / "모션색.오류.txt", "w", encoding="utf-8") as 오류:
            일 = subprocess.Popen(명령, stdout=나감, stderr=오류)
        일.모션색밖 = 밖 if 됨 else None
        일.모션색로그 = 로그
        return 일, None
    except OSError as e:
        return None, f"못 띄움 — {type(e).__name__}: {e}"


def 모션색정리(출력):
    """판 폴더를 깔끔하게 — stdout 사본은 지우고, 빈 오류 글도 지운다(오류가 있으면 남겨 사람이 본다)."""
    for 이름, 늘 in (("모션색.stdout.txt", True), ("모션색.오류.txt", False)):
        p = 출력 / 이름
        try:
            if p.exists() and (늘 or not p.read_text(encoding="utf-8", errors="replace").strip()):
                p.unlink()
        except OSError:
            pass


def 모션색받기(일, 탈, 출력, 표, 순서, 영상지문, 숫자, 살펴볼, 도구, 못함):
    """모션색연속성 결과를 받는다 — 계측 실패(「못함」)와 의심 0건 · 의심 발견(끝 코드 0 · 1)을 가른다. 판목록 「모션색」 칸 값(없으면 None)을 돌려준다.
    출력이 올라가는 자리였으면(일.모션색밖 is None — GD1) 결과 파일 없이 stdout JSON만 받고 「결과」 경로는 비운다."""
    밖 = getattr(일, "모션색밖", 출력 / "모션색") if 일 is not None else 출력 / "모션색"
    로그 = getattr(일, "모션색로그", 출력) if 일 is not None else 출력

    def 실패(까닭, 코드=None):
        못함.append(f"모션색연속성 계측 실패 — {경로가림(까닭)[:200]}")
        도구.append({"이름": "모션색연속성", "끝코드": 코드, "요약": f"계측 실패 — {경로가림(까닭)[:160]}"})
        모션색정리(로그)
        return None
    if 일 is None:
        return 실패(탈 or "못 띄움")
    try:
        코드 = 일.wait(timeout=모션색시간)
    except subprocess.TimeoutExpired:
        일.kill()
        일.wait()
        return 실패(f"{모션색시간}초 넘게 걸려 멈춤")
    결과파일 = 밖 / "결과.json" if 밖 is not None else None
    if 코드 not in (0, 1):
        오류 = (로그 / "모션색.오류.txt").read_text(encoding="utf-8", errors="replace").strip() if (로그 / "모션색.오류.txt").exists() else ""
        return 실패(f"끝 코드 {코드}" + (f": {오류.splitlines()[-1]}" if 오류 else ""), 코드)
    try:
        if 결과파일 is not None:
            r = json.loads(결과파일.read_text(encoding="utf-8"))
        else:
            줄들 = [x for x in (로그 / "모션색.stdout.txt").read_text(encoding="utf-8").splitlines() if x.strip()]
            if not 줄들:
                raise ValueError("stdout이 비었다")
            r = json.loads(줄들[-1])
    except (OSError, ValueError) as e:
        return 실패(f"{'결과.json' if 결과파일 is not None else 'stdout JSON'}을 못 읽음(끝 코드 {코드}) — {type(e).__name__}", 코드)
    if not isinstance(r, dict) or r.get("schema") != 모션색스키마 or not isinstance(r.get("summary"), dict):
        return 실패(f"결과.json 모양이 {모션색스키마}가 아님(끝 코드 {코드})", 코드)
    if r.get("videoSha256") != 영상지문:
        return 실패(f"결과.json의 영상 해시(videoSha256)가 이번 최종본과 다름(끝 코드 {코드})", 코드)
    s = r["summary"]
    m, fl, cj = int(s.get("motionCount") or 0), int(s.get("flickerCount") or 0), int(s.get("colorJumpCount") or 0)
    fw = [w for w in (s.get("focusWindows") or []) if isinstance(w, dict)]
    engine = str(r.get("engine") or "")
    시간 = [(c, t, d) for c, (t, d) in zip(순서, 컷시간(표)) if t is not None]
    for w in fw:
        try:
            a, b = float(w.get("startSec")), float(w.get("endSec"))
        except (TypeError, ValueError):
            continue
        이유 = str(w.get("reason") or "")
        움직임 = m > 0 and any(k in 이유 for k in 모션색움직임)
        걸린 = []
        for c, t, d in 시간:
            끝 = t + (d or 0)
            if t <= b and (a < 끝 or (d or 0) <= 0 and a <= t) and c not in 걸린:
                걸린.append(c)
        for c in 걸린:
            if c not in 숫자:
                continue   # 다시 검수(--컷)에서 고르지 않은 컷
            숫자[c].setdefault("모션색", []).append(f"{a:.2f}–{b:.2f}초 · {이유}")
            if 움직임 and c not in 살펴볼:
                살펴볼.append(c)
    결과경로 = str(결과파일.resolve()) if 결과파일 is not None else ""
    도구.append({"이름": "모션색연속성", "끝코드": 코드,
                "요약": f"움직임 {m} · 플리커 {fl} · 색 튐 {cj} · 의심구간 {len(fw)} ({engine})" + ("" if 결과파일 is not None else " · 결과 파일은 올라가는 자리라 남기지 않음"),
                "결과": 결과경로})
    모션색정리(로그)
    return {"결과": 결과경로, "videoSha256": r.get("videoSha256") or "", "pass": bool(s.get("pass")), "engine": engine,
            "motionCount": m, "flickerCount": fl, "colorJumpCount": cj, "focusWindows": fw}


def 직시청받기(지정, 출력, 표, 순서, 영상지문, 숫자, 살펴볼, 도구, 못함):
    """직시청은 선택 사항이다. 결과가 있다면 마지막 지적까지 검증한 다음에만 컷에 반영한다."""
    def 실패(까닭):
        요약 = 경로가림(까닭)[:200]
        못함.append(f"직시청관문 확인 실패 — {요약}")
        도구.append({"이름": "직시청관문", "끝코드": 2, "요약": 요약, "결과": ""})

    후보 = [Path(지정)] if 지정 is not None else [
        폴더 / "직시청_결과.json" for 폴더 in (출력.parent / "직시청", 출력.parent, 출력)]
    for 파일 in 후보:
        try:
            파일.lstat()
        except FileNotFoundError:
            continue
        except OSError:
            return 실패("직시청 결과 파일에 접근할 수 없음")
        break
    else:
        if 지정 is not None:
            return 실패("--직시청으로 지정한 결과 파일이 없음")
        return None
    try:
        r = json.loads(파일.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError, RecursionError):
        return 실패("직시청 결과 JSON을 읽을 수 없음")
    if not isinstance(r, dict) or r.get("schema") != "synk-native-watch/v1":
        return 실패("직시청 결과 형식이 synk-native-watch/v1과 다름")
    if r.get("watched") is not True or r.get("dryRun", False) is not False:
        return 실패("실제 시청 기록이 없음(watched 또는 dryRun)")
    if r.get("invalidAnswer", False) is not False or r.get("invalidResponse", False) is not False:
        return 실패("시청자의 답이 무효임")
    if r.get("videoSha256") != 영상지문:
        return 실패("영상 해시(videoSha256)가 이번 최종본과 다름")
    if not isinstance(r.get("findings"), list):
        return 실패("findings 목록이 없음")

    # 영상직시청관문.mjs의 단일 model 및 교차 perModel 결과도 같은 목록으로 전달한다.
    모델 = r.get("models")
    if 모델 is None:
        모델 = list(r["perModel"]) if isinstance(r.get("perModel"), dict) else str(r.get("model") or "").split("+")
    if not isinstance(모델, list) or any(not isinstance(m, str) for m in 모델):
        return 실패("models 목록의 형식이 틀림")
    지적 = []
    for i, f in enumerate(r["findings"], 1):
        if not isinstance(f, dict) or f.get("category") not in ("walk_direction", "av_sync", "freeze_morph", "color_jump"):
            return 실패(f"W{i} 분류가 틀림")
        a, b = f.get("startSec"), f.get("endSec")
        if not all(type(x) in (float, int) and 0 <= x <= sys.float_info.max and math.isfinite(x) for x in (a, b)) or a > b:
            return 실패(f"W{i} 시각이 틀림")
        c, 근거 = f.get("cutId", ""), f.get("observedEvidence")
        if (f.get("severity") not in ("P0", "P1", "P2") or not isinstance(c, str)
                or not isinstance(근거, str) or not 근거.strip()):
            return 실패(f"W{i} 등급, 컷 이름 또는 관찰 근거가 틀림")
        지적.append({"id": f"W{i}", "cutId": c.strip(), "category": f["category"], "severity": f["severity"],
                   "startSec": a, "endSec": b, "observedEvidence": 경로가림(근거.strip())})

    시간 = list(zip(순서, 컷시간(표)))
    높은 = 0
    for f in 지적:
        a, b, c = f["startSec"], f["endSec"], f["cutId"]
        중요 = f["severity"] in ("P0", "P1")
        높은 += int(중요)
        # --컷 재검수에서는 전체 표의 유효한 cutId를 다른 선택 컷으로 옮기지 않는다.
        대상 = [c] if c in 순서 else dict.fromkeys(
            k for k, (t, d) in 시간 if t is not None and d and a < t + d and (t < b or t == a == b))
        for k in 대상:
            if k not in 숫자:
                continue
            숫자[k].setdefault("직시청", []).append(
                f"{f['id']} {f['severity']} {f['category']} {a:.2f}–{b:.2f}초 · {f['observedEvidence']}")
            if 중요 and k not in 살펴볼:
                살펴볼.append(k)
    안전, _ = 안올라가는지([출력 / "판목록.json"])
    경로 = str(파일.resolve()) if 안전 else ""
    도구.append({"이름": "직시청관문", "끝코드": 1 if 높은 else 0, "요약": f"지적 {len(지적)}건, P0·P1 {높은}건", "결과": 경로})
    return {"결과": 경로, "videoSha256": 영상지문, "mode": str(r.get("mode", "")), "models": [m for m in 모델 if m],
            "findingCount": len(지적), "p0p1Count": 높은, "findings": 지적}


def 귀설정읽기():
    """관문귀견줌.json → (켬, 기한초, 경로, 못함 글|None). 파일이 없거나 「마감관문에서돌림」이 참이 아니면 켜지 않고 아무것도 남기지 않는다(판이 그 전과 글자까지 같다)."""
    경로 = Path(os.environ.get("SYNK_관문귀견줌") or 귀설정기본)
    try:
        j = json.loads(경로.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return False, 0, 경로, None
    except (OSError, ValueError) as e:
        return False, 0, 경로, f"마감귀 설정을 못 읽어 귀를 띄우지 않음: {type(e).__name__}"
    if not isinstance(j, dict) or j.get("마감관문에서돌림") is not True:
        return False, 0, 경로, None
    기한 = j.get("기한초")
    기한 = float(기한) if isinstance(기한, (int, float)) and not isinstance(기한, bool) and 기한 > 0 else 900.0
    return True, 기한, 경로, None


def 귀띄우기(편, 최종, 출력, 설정, 기한, 못함, 컷표=None):
    """마감귀를 최종본검사와 나란히 띄운다 → (일, 끝 시각) | None. 앞에 남은 귀.json은 지운다 — 이번 회차가 못 쓰면 옛 귀를 받지 않게.
    컷표를 주면 귀도 그 표를 읽는다(이름이 컷표.json이 아닌 표로 관문을 돌려도 판과 귀가 같은 표를 본다)."""
    # 귀.json에는 들린 말 · 원고 글이 든다 — 출력이 git 무시 규칙에 걸리지 않는 자리(--출력을 빼면 기본 <편>/검수/판_마감)면 귀를 띄우지 않는다(GPT 검수 GE1).
    # 자리를 먼저 묻고, 받는 자리일 때만 앞에 남은 귀.json을 지운다 — 올라가는 자리(추적되는 파일일 수 있다)의 파일을 지우지 않는다(GPT 6.2 재검수 GC2)
    됨, 까닭 = 안올라가는지([출력 / "귀.json", 출력 / "마감귀.오류.txt"])
    if not 됨:
        못함.append(f"마감귀를 띄우지 않음: {경로가림(까닭)} — 마감 판은 <편>/검수/마감_<YYYYMMDD-HHmm>/판(무시되는 자리)에 짓는다")
        return None
    (출력 / "귀.json").unlink(missing_ok=True)
    try:
        with open(출력 / "마감귀.오류.txt", "w", encoding="utf-8") as 오류:
            일 = subprocess.Popen(["node", str(마감귀도구), str(편), "--영상", str(최종), "--출력", str(출력), "--설정", str(설정)]
                                 + (["--컷표", str(컷표)] if 컷표 is not None else []),
                                 stdout=subprocess.DEVNULL, stderr=오류)
    except OSError as e:
        못함.append(f"마감귀를 못 띄움: {type(e).__name__}")
        return None
    return 일, time.monotonic() + 기한 + 귀여유초


def 귀받기(일, 끝시각, 출력, 도구, 못함):
    """함께 돌린 마감귀의 귀.json에서 끝 코드와 줄 수만 「도구」 줄에 싣는다. 들린 말 · 원고 글 · 모델이 적은 까닭은 귀.json(판/, 올라가지 않음)에만 남는다."""
    try:
        코드 = 일.wait(timeout=max(0.0, 끝시각 - time.monotonic()))
    except subprocess.TimeoutExpired:
        일.kill()
        일.wait()
        못함.append("마감귀가 제 기한과 여유를 넘겨 멈춤 — 귀.json을 못 받음")
        도구.append({"이름": "마감귀", "끝코드": None, "요약": "시간 넘김 — 못 받음"})
        return {"상태": "못함", "까닭": "시간 넘김"}
    try:
        수 = json.loads((출력 / "귀.json").read_text(encoding="utf-8"))["수"]
        셈 = {k: int(수.get(k) or 0) for k in ("줄", "걸림", "다시재지못함", "확인", "다시듣지못함", "참고", "못맞춤", "못들음")}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        못함.append(f"마감귀 결과(귀.json)를 못 받음(끝 코드 {코드}) — 출력 폴더 마감귀.오류.txt를 본다")
        도구.append({"이름": "마감귀", "끝코드": 코드, "요약": "결과 없음"})
        return {"상태": "못함", "까닭": f"결과 없음(끝 코드 {코드})"}
    도구.append({"이름": "마감귀", "끝코드": 코드,
               "요약": f"줄 {셈['줄']} · 걸림 {셈['걸림'] + 셈['다시재지못함']} · 확인 {셈['확인'] + 셈['다시듣지못함']} · 참고 {셈['참고']}"
                      f" · 못 맞춤 {셈['못맞춤']} · 못 들음 {셈['못들음']}"})
    return {"상태": "받음", "까닭": ""}


# ── 본보기 견줌(12-05 오리진 장 261205-ALL-video-gate-hear-and-compare 3부) ──

def 붙여쓴(글):
    """칸 이름을 견줄 때 쓴다 — NFC로 고르고 빈칸을 뺀다(관문본보기.js의 칸이름과 같은 셈: 「감정 자리」 → 「감정자리」)"""
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", str(글 if 글 is not None else "")))


def 본보기명령(*인자):
    """관문본보기.js를 부르는 명령 — 환경 변수 SYNK_관문본보기도구에 node로 돌릴 다른 스크립트(시험의 가짜)를 끼울 수 있다"""
    return ["node", os.environ.get("SYNK_관문본보기도구") or str(본보기도구), *인자]


def 본보기부름(인자, 시간):
    """→ (끝 코드 | None, JSON 답 | None, 오류 글). 답은 표준 출력 전체를 JSON으로 읽는다(--json)."""
    코드, 나옴, 오류 = 돌리기(본보기명령(*인자), 시간)
    답 = None
    글 = (나옴 or "").strip()
    if 글:
        try:
            답 = json.loads(글)
        except json.JSONDecodeError:
            a, b = 글.find("{"), 글.rfind("}")
            try:
                답 = json.loads(글[a:b + 1]) if 0 <= a < b else None
            except json.JSONDecodeError:
                답 = None
    return 코드, 답, (오류 or "").strip()


def 견줌한정(v, 단계, 컨셉):
    """켠 칸의 「단계」 · 「컨셉」 한정 → 이번 회차에 싣지 않는 까닭 | None(싣는다). 칸에 그 목록이 없으면(비운 값 포함) 그쪽은 가리지 않는다.
    되돌려 잰 단계와 컨셉 밖으로 켬을 넓히지 않으려는 것이라(장 「재어 보고 켠다」) 목록이 이름의 목록 꼴이 아니면 잘못 적은 것으로 보고 싣지 않는다.
    이름은 빈칸을 가리지 않고 견준다(「영상에서 뜬 장」 = 「영상에서뜬장」)."""
    for 이름, 지금 in (("단계", 단계), ("컨셉", 컨셉)):
        목록 = v.get(이름)
        if 목록 is None:
            continue
        if not (isinstance(목록, list) and all(isinstance(x, str) and x.strip() for x in 목록)):
            return f"설정의 「{이름}」 값이 이름의 목록이 아님"
        켠것 = " · ".join(x.strip() for x in 목록) or "없음"
        if not isinstance(지금, str) or not 지금.strip():
            return f"이 편의 {이름} 값을 몰라 켜지 않음(켠 {이름}: {켠것})"
        if 붙여쓴(지금) not in {붙여쓴(x) for x in 목록}:
            return f"이 {이름}({지금.strip()})에서는 켜지 않음(켠 {이름}: {켠것})"
    return None


def 견줌설정읽기(단계=None, 컨셉=None):
    """관문귀견줌.json의 「견줌」 절 → (켠 칸 [칸], 끈 칸 [(칸, 까닭)], 잴장상한, 같은장거리, 못함 글 | None).
    파일이 없거나 「견줌」 절이 없으면 모두 꺼진 것으로 읽고 아무것도 남기지 않는다(판이 그 전과 글자까지 같다). 파일을 못 읽으면 견줌을 싣지 않고 까닭을 낸다.
    단계(이 관문의 단계)와 컨셉(컷표 「컨셉」, 없으면 None)은 켠 칸의 「단계」 · 「컨셉」 한정을 가리는 데만 쓴다(견줌한정)."""
    경로 = Path(os.environ.get("SYNK_관문귀견줌") or 귀설정기본)
    try:
        j = json.loads(경로.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return [], [], 견줌상한기본, 같은장거리기본, None
    except (OSError, ValueError) as e:
        return [], [], 견줌상한기본, 같은장거리기본, f"견줌 설정을 못 읽어 견줌을 싣지 않음: {type(e).__name__}"
    견 = j.get("견줌") if isinstance(j, dict) else None
    if not isinstance(견, dict):
        return [], [], 견줌상한기본, 같은장거리기본, None
    켠, 끈 = [], []
    for 칸, 열쇠 in 견줌칸들:
        v = 견.get(열쇠)
        if isinstance(v, dict) and v.get("상태") == "켬":
            밖 = 견줌한정(v, 단계, 컨셉)
            if 밖 is None:
                켠.append(칸)
            else:
                끈.append((칸, 밖))
        else:
            까닭 = v.get("까닭") if isinstance(v, dict) and isinstance(v.get("까닭"), str) and v.get("까닭").strip() else "설정에 켬이 없음"
            끈.append((칸, 까닭.strip()))
    수 = lambda x: isinstance(x, int) and not isinstance(x, bool)   # noqa: E731
    상한 = 견.get("잴장상한") if 수(견.get("잴장상한")) and 견.get("잴장상한") > 0 else 견줌상한기본
    거리 = 견.get("같은장거리") if 수(견.get("같은장거리")) and 견.get("같은장거리") >= 0 else 같은장거리기본
    return 켠, 끈, 상한, 거리, None


def 견줌잴컷(표, 컷들):
    """컷표 → 잴 컷 후보(모두 컷 차례). 사건: 사건 「감정」에 적힌 컷(사건 차례). 자리: detail 「감정자리」가 빈 글이 아닌 컷. 겉: 띠(detail 「band」,
    없으면 seq 셋째 칸)가 기 · 승 · 전 · 결인 컷 가운데 띠마다 첫 컷과 끝 컷. 같은 컷의 토막이 여럿이면 한 번만 센다."""
    순 = list(dict.fromkeys(str(c) for c in 컷들))
    있는 = set(순)
    줄들 = [d for d in 표.get("detail") or [] if isinstance(d, dict)]
    띠값 = {}
    for d in 줄들:
        b = d.get("band")
        if isinstance(b, str) and b.strip():
            띠값.setdefault(str(d.get("cut")), b.strip())
    for r in 표.get("seq") or []:
        if isinstance(r, list) and len(r) > 2 and isinstance(r[2], str) and r[2].strip():
            띠값.setdefault(str(r[0]), r[2].strip())
    겉 = set()
    for 띠 in "기승전결":
        든 = [c for c in 순 if 띠값.get(c) == 띠]
        if 든:
            겉.update((든[0], 든[-1]))
    사건 = []
    for s in 표.get("사건") or []:
        v = s.get("감정") if isinstance(s, dict) else None
        if isinstance(v, str) and v.strip() in 있는 and v.strip() not in 사건:
            사건.append(v.strip())
    자리 = {str(d.get("cut")) for d in 줄들 if isinstance(d.get("감정자리"), str) and d.get("감정자리").strip()}
    return {"사건": 사건, "자리": [c for c in 순 if c in 자리], "겉": [c for c in 순 if c in 겉], "순": 순}


def 감정고르기(물을, 사건, 자리, 순, 상한, 먼저=()):
    """감정 자리에서 물을 컷이 상한을 넘으면 ① 먼저(다시 회차에 열린 줄이 있는 컷) ② 사건 「감정」 컷(사건 차례) ③ 「감정자리」 컷(컷 차례) ④ 그 밖(컷 차례)으로
    상한까지 고른다 → (고른 컷(컷 차례), 넘쳐서 싣지 않은 컷 수)"""
    물을 = set(물을)
    차례 = [c for c in dict.fromkeys([*먼저, *사건, *자리, *순]) if c in 물을]
    고름 = set(차례[:상한])
    return [c for c in 순 if c in 고름], max(0, len(차례) - 상한)


def 같은장(관문, 지문값, 가린목록, 거리):
    """앞 회차에 가린 장(새것부터) 가운데 이 장과 같은 것의 지문 글(받은 그대로) | None — 굽기전은 파일 지문이 같을 때, 마감은 dHash 거리가 거리 이하일 때.
    그림을 옛것으로 되돌린 컷은 그 그림에 내려진 가장 나중 판정을 잇는다(목록이 새것부터라 처음 맞는 것)."""
    for x in 가린목록 if isinstance(가린목록, list) else []:
        v = x.get("지문") if isinstance(x, dict) else None
        if not isinstance(v, str) or not v.strip():
            continue
        if 관문 == "굽기전":
            if v.strip().lower() == str(지문값).lower():
                return v
        else:
            try:
                d = bin(int(v.strip(), 16) ^ int(str(지문값), 16)).count("1")
            except ValueError:
                continue
            if d <= 거리:
                return v
    return None


def 칸값(사전, 칸):
    """칸 이름이 열쇠인 사전에서 빈칸을 가리지 않고 찾는다(「감정 자리」 · 「감정자리」)"""
    if not isinstance(사전, dict):
        return None
    return next((v for k, v in 사전.items() if 붙여쓴(k) == 붙여쓴(칸)), None)


def 묶음크기(n):
    """관문본보기.js 묶음나누기와 같은 셈 — 잴 장 n을 넷까지의 묶음으로 고르게(다섯이면 셋 · 둘)"""
    if n <= 0:
        return []
    k = -(-n // 견줌묶음상한)
    return [n // k + (1 if b < n % k else 0) for b in range(k)]


def 견줌놓일파일(판폴더, 메모뿌리, 칸, 잴수):
    """뽑기가 판폴더 · 메모 아래에 놓을 파일 경로들(차림 둘 · 묶음마다 ㄱ · ㄴ · 장 · 답 파일)"""
    out = []
    for 차림 in ("1", "2"):
        for b, 크기 in enumerate(묶음크기(잴수), 1):
            폴더 = Path(판폴더) / 붙여쓴(칸) / 차림 / str(b)
            out += [폴더 / "ㄱ.png", 폴더 / "ㄴ.png", *(폴더 / f"장{i:02d}.png" for i in range(1, 크기 + 3))]
            out.append(Path(메모뿌리) / "메모" / f"견줌_{붙여쓴(칸)}_{차림}_{b}.txt")
    return out


# 물려받은 GIT_DIR · GIT_CEILING_DIRECTORIES 따위가 있으면 추적 저장소를 저장소 밖으로 잘못 읽는다 — git을 부를 때 GIT_로 시작하는 변수를 모두 뺀다(GC5 · GA14)
def 깃환경():
    return {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}


def 깃뿌리(폴더):
    """그 폴더를 품은 git 작업 폴더의 뿌리 | None(저장소 밖) | {"모름": 까닭}(git을 못 불렀거나 답이 이상한데 위에 .git이 있다)"""
    try:
        r = subprocess.run(["git", "-C", str(폴더), "--no-optional-locks", "-c", "core.quotepath=off", "rev-parse", "--show-toplevel"],
                           env=깃환경(), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
        까닭 = None if r.returncode == 0 else f"끝 코드 {r.returncode}"
    except (OSError, subprocess.TimeoutExpired) as e:
        r, 까닭 = None, type(e).__name__
    if 까닭 is None and r is not None and r.stdout.strip():
        return Path(r.stdout.strip()).resolve()
    d = Path(폴더)
    if any((p / ".git").exists() for p in (d, *d.parents)):
        return {"모름": 까닭 or "뿌리를 답하지 않음"}
    return None


def 안올라가는지(파일들):
    """쓸 파일이 모두 저장소 밖이거나 git 무시 규칙에 걸리는지 → (참 | 거짓, 까닭). 아직 없는 폴더는 무시 규칙(「판/」처럼 폴더 꼴)에 걸리지 않으니 파일 경로로 묻는다."""
    뿌리별, 기억 = {}, {}
    물을것 = []
    for 원래 in 파일들:
        절대 = Path(os.path.abspath(원래))
        # 링크 자리(풀기 전 경로) 자체도 묻는다 — git이 추적하는 심볼릭 링크 · 정션이면 대상이 저장소 밖이어도 그 링크를 지우거나 덮지 않는다(GPT 마감 검수 GE2)
        물을것.append(절대)
        # 쓸 파일이 이미 있거나 심볼릭 링크(깨진 링크 포함)면 끝까지 풀어 실제로 쓰일 파일도 묻는다 — 무시되는 폴더 안의 링크가
        # 추적 파일을 가리키면 링크 자리만 물어서는 그 추적 파일을 덮어쓴다(GPT 검수 GC1). realpath는 깨진 링크도 가리키는 자리까지 편다
        if os.path.lexists(절대):
            try:
                풀린 = Path(os.path.realpath(절대))
            except (OSError, RuntimeError) as e:
                return False, f"쓸 파일이 실제로 가리키는 자리를 풀지 못함({type(e).__name__}) — 올라가는 자리일 수 있음"
            if 풀린 != 절대:
                물을것.append(풀린)
    for 절대 in dict.fromkeys(물을것):
        조상, 나머지 = 절대.parent, [절대.name]
        while not 조상.exists() and 조상.parent != 조상:
            나머지.insert(0, 조상.name)
            조상 = 조상.parent
        try:
            실제 = Path(os.path.realpath(조상))
        except OSError:
            실제 = 조상
        if 실제 not in 기억:
            기억[실제] = 깃뿌리(실제)
        g = 기억[실제]
        if g is None:
            continue
        if isinstance(g, dict):
            return False, f"판 폴더나 메모가 저장소에 올라가는 자리인지 git에 묻지 못함({g['모름']})"
        try:
            상대 = os.path.relpath(실제.joinpath(*나머지), g)
        except ValueError:
            continue   # 다른 드라이브 — 저장소 밖
        if 상대 == os.curdir or 상대 == os.pardir or 상대.startswith(os.pardir + os.sep):
            continue
        뿌리별.setdefault(g, []).append(상대.replace(os.sep, "/"))
    for g, 목록 in 뿌리별.items():
        try:
            r = subprocess.run(["git", "-C", str(g), "--no-optional-locks", "-c", "core.quotepath=off", "check-ignore", "--stdin", "-z"],
                               input="\0".join(목록) + "\0", env=깃환경(), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
        except (OSError, subprocess.TimeoutExpired) as e:
            return False, f"git이 무시 규칙을 답하지 못함({type(e).__name__}) — 올라가는 자리일 수 있음"
        if r.returncode not in (0, 1):
            return False, f"git이 무시 규칙을 답하지 못함(끝 코드 {r.returncode}) — 올라가는 자리일 수 있음"
        무시 = set(filter(None, r.stdout.split("\0")))
        걸림 = [x for x in 목록 if x not in 무시]
        if 걸림:
            return False, f"판 폴더나 메모 아래 파일 {len(걸림)}개가 git 작업 폴더 안인데 무시 규칙에 걸리지 않아 공개 저장소에 올라갈 수 있음(예: {걸림[0]})"
    return True, None


공개맨위 = ("docs", "tools", "tests", ".claude", "experiences", "desktop")


def 비공개회차인지(자리, 비공개=False):
    """이 회차의 결과.json · 보고.md(그림지문.json · 귀결과.json)도 공개 저장소에 올라가면 안 되는 자리인지 → 참 | 거짓(origin-261205-…-close-r2 GA6).
    정식 편의 검수 회차(docs/마케팅/**/검수/<회차>)는 결과.json · 보고.md를 편과 함께 올린다(.gitignore). 그러나 견줌만 · 비공개 편 · 공모전(부르는 쪽이 비공개=참으로 준다),
    .tmp/ 아래, 저장소 안이면서 <편>/검수/<회차> 꼴이 아니거나 공개 맨 위 폴더(docs · tools …) 가운데 docs/마케팅 밖인 자리는 미공개 회차다."""
    if 비공개:
        return True
    절대 = Path(os.path.abspath(자리))
    if any(p.lower() == ".tmp" for p in 절대.parts):
        return True
    조상 = 절대
    while not 조상.exists() and 조상.parent != 조상:
        조상 = 조상.parent
    try:
        실제조상 = Path(os.path.realpath(조상))
    except OSError:
        실제조상 = 조상
    g = 깃뿌리(실제조상)
    if g is None or isinstance(g, dict):
        return False   # 저장소 밖(올라가지 않음) · 판정 불가(안올라가는지가 따로 막는다)
    try:
        상대 = Path(os.path.relpath(실제조상.joinpath(*절대.parts[len(조상.parts):]), g)).parts
    except ValueError:
        return False
    if not 상대 or 상대[0] == os.pardir:
        return False
    if any(p.lower() == ".tmp" for p in 상대):
        return True
    정식 = len(상대) >= 3 and 상대[-2] == "검수" and (tuple(상대[:2]) == ("docs", "마케팅") or 상대[0].lower() not in 공개맨위)
    return not 정식


def 편비공개(표):
    """컷표 「편」이 비공개(편.비공개 = 참)이거나 공모전 편이면 참 — 그 편의 검수 회차 결과도 공개 저장소에 올리지 않는다(GA6)"""
    편 = 표.get("편") if isinstance(표, dict) and isinstance(표.get("편"), dict) else {}
    return 편.get("비공개") is True or str(편.get("분야") or "").strip() == "공모전"


def 메모자리(자리, 판폴더, 견줌=None, 맹검=True, 등급=None, 비공개=None, 계획그림=None, 관문=None):
    """워크플로가 메모(견줌 답 파일 · 검수자 메모)를 쓸 <자리>/메모와 판 폴더가 공개 저장소에 올라가지 않는 자리인지 → 판목록 「메모자리」 칸.
    워크플로는 git을 부르지 못해, 판 도구가 여기서 판정해 싣고 워크플로가 이 칸으로 검수자를 띄울지 가린다(GPT 검수 GA1).
    저장소 밖이면 됨, 저장소 안이면 git check-ignore로 무시될 때만 됨, git을 못 부르거나 답이 이상하면 됨이 아니다."""
    자리 = Path(자리).resolve()
    # 워크플로가 실제로 쓸 메모 파일을 하나하나 묻고 「확인한것」에 적는다 — 워크플로는 이 목록에 쓸 파일이 다 있어야 띄운다(origin-261205-video-gate-e GA3)
    메모들 = ["메모/견줌_감정자리_1_1.txt", *(["메모/이야기_맹검.md"] if 맹검 else []), "메모/관문메모.md"]
    for x in 견줌 or []:
        for c in x.get("차림") or []:
            for b in c.get("묶음") or []:
                메모들.append(f"메모/견줌_{붙여쓴(x.get('칸'))}_{c.get('차림')}_{b.get('묶음')}.txt")
    메모들 = list(dict.fromkeys(메모들))
    # 판목록만이 아니라 판 폴더에 놓일 그림 · 귀.json도 묻는다 — 판목록.json만 무시되고 그림이 올라가는 규칙을 놓치지 않게(GA10)
    판파일 = [Path(판폴더).resolve() / x for x in ("판목록.json", "판_검사견본.png", "귀.json")]
    # 판 도구가 실제로 지은 판 그림(그림_<컷>.jpg · 띠_<컷>.jpg · 전체_<n>.jpg · 얼굴_… 따위)과 숫자.json도 하나하나 묻는다 — 판목록.json 같은 몇 이름만
    # 개별로 무시되는 폴더에서 미공개 그림이 올라가지 않게(GPT 마감 검수 GE3). 짓지 않는 견본 이름(판_검사견본.jpg)은 묻지 않는다 — 지은 그림만 개별로 무시한
    # 폴더가 됨이 아니게 되는 일을 막는다(origin-261205-…-close-r2 GA4). 아직 안 지은 그림은 쓰기 직전에 판쓰기막기가 묻는다(GA16)
    try:
        판파일.extend(sorted(p for p in Path(판폴더).resolve().iterdir()
                           if p.suffix.lower() in (*그림확장자, ".json") and (p.is_file() or p.is_symlink())))
    except OSError:
        pass   # 판 폴더가 아직 없다 — 위 이름들로 묻는다
    if 계획그림 is None and _그림문 is not None:
        계획그림 = _그림문["막힘"]
    판파일.extend(Path(x) for x in (계획그림 or []))   # 쓰기 직전에 막혀 디스크에 없는 계획된 그림(GA16)
    판파일 = list(dict.fromkeys(판파일))
    if 등급:   # 등급 본보기가 실린 회차 — 실제로 뜬 그림과 견본 이름까지 묻는다(창고 사본이 공개 저장소에 올라가지 않게)
        그림들 = [Path(x["그림"]).resolve() for x in (등급.get("다시굽기") or []) + (등급.get("그대로마감") or [])]
        # 이번 회차의 등급 폴더(판/등급본보기/등급_<회차>/) 견본 이름과 실제로 뜬 그림을 묻는다(GA1)
        for 폴더 in dict.fromkeys(g.parent for g in 그림들):
            판파일.append(폴더 / "등급_검사견본.png")
        판파일.extend(그림들)
        판파일 = list(dict.fromkeys(판파일))
    # 미공개 회차(견줌만 · 비공개 편 · 공모전 · .tmp/ · 정식 편 검수 폴더가 아닌 저장소 안 자리)는 그 관문이 실제로 쓰는 회차 파일만 무시 규칙을 확인한다(GA6 · close-r3 GA5)
    숨김 = 비공개회차인지(자리, _회차비공개 if 비공개 is None else 비공개)
    if not 숨김:
        회차파일 = []
    elif not 맹검:
        회차파일 = ["결과.json"]
    elif 관문 == "굽기전":
        회차파일 = ["결과.json", "보고.md", "그림지문.json"]
    elif 관문 == "마감":
        회차파일 = ["결과.json", "보고.md", "귀결과.json"]
    else:
        회차파일 = ["결과.json", "보고.md"]
    됨, 까닭 = 안올라가는지([자리 / m for m in 메모들] + [자리 / m for m in 회차파일] + 판파일)
    판상대 = [Path(os.path.relpath(p, 자리)).as_posix() for p in 판파일]
    return {"자리": str(자리), "됨": bool(됨), "까닭": "" if 됨 else 경로가림(까닭 or "판정하지 못함"), "확인한것": 메모들 + 회차파일 + 판상대,
            **({"비공개": True} if 숨김 else {})}


def 견줌판목록(답견줌, 넘침=None, 이어=None):
    """뽑기가 돌려준 「견줌」에서 판목록에 실을 칸만 옮긴다(열쇠 · 본보기 번호 · 출처 같은 다른 칸은 옮기지 않는다)"""
    out = []
    for x in 답견줌 if isinstance(답견줌, list) else []:
        if not isinstance(x, dict):
            continue
        칸 = next((k for k, _ in 견줌칸들 if 붙여쓴(k) == 붙여쓴(x.get("칸"))), str(x.get("칸")))
        항목 = {"칸": 칸, "단계": str(x.get("단계") or ""), "물음": 견줌물음.get(칸, ""), "차림": [
            {"차림": str(c.get("차림")), "묶음": [
                {"묶음": b.get("묶음"), "ㄱ": str(b.get("ㄱ") or ""), "ㄴ": str(b.get("ㄴ") or ""), "장": [str(p) for p in b.get("장") or []], "답파일": str(b.get("답파일") or "")}
                for b in c.get("묶음") or [] if isinstance(b, dict)]}
            for c in x.get("차림") or [] if isinstance(c, dict)]}
        if 넘침 is not None:
            항목["싣지않은컷"] = int(넘침.get(칸, 0))
        if 이어 is not None:
            항목["이어간컷"] = int(이어.get(칸, 0))
        out.append(항목)
    return out


def 뽑기받기(요청, 요청파일, 못함, 앞="견줌"):
    """요청을 파일로 써서 관문본보기.js 뽑기를 부른다 → 뽑기의 「견줌」 목록(뜬 칸) | None. 못 뜬 까닭은 「못함」에 옮긴다."""
    Path(요청파일).write_text(json.dumps(요청, ensure_ascii=False), encoding="utf-8")
    코드, 답, 오류 = 본보기부름(["뽑기", "--요청", str(요청파일), "--json"], 견줌뽑기초)
    if not isinstance(답, dict):
        못함.append(f"{앞}: 판 뜨기(관문본보기.js 뽑기)의 답을 못 읽음(끝 코드 {코드}) — {경로가림(오류)[:200]}")
        return None
    if 답.get("ok") is not True:
        못함.append(f"{앞}: 판을 못 뜸 — {경로가림(str(답.get('까닭') or '까닭 없음'))[:400]}")
        return None
    for x in 답.get("못뜬칸") or []:
        if isinstance(x, dict):
            못함.append(f"{앞} {x.get('칸')} · {x.get('단계')}: 못 뜸 — {경로가림(str(x.get('까닭') or ''))[:400]}")
    뜬 = [x for x in 답.get("견줌") or [] if isinstance(x, dict)]
    return 뜬 or None


def 견줌싣기(o, 표, 읽은, 컷표, 편, 출력, 검수폴더, 사본폴더, 견줌원본, 최종, 못함, 화면):
    """두 관문에서 켠 칸의 견줌 판을 뽑기로 뜬다 → (판목록 「견줌」 | None, 「견줌안실음」 | None). 두 칸이 모두 꺼졌으면(이 단계 · 이 컨셉에 켠 칸이 없을 때도) 아무것도 남기지 않는다."""
    편컨셉 = 표.get("컨셉").strip() if isinstance(표.get("컨셉"), str) and 표.get("컨셉").strip() else None
    켠, 끈, 상한, 거리, 탈 = 견줌설정읽기(견줌단계[o.관문], 편컨셉)
    if 탈:
        못함.append(탈)
        return None, None
    if not 켠:
        print("견줌: 켠 칸이 없어 견줌 판을 싣지 않았다(설정 「견줌」)", file=sys.stderr)
        return None, None
    안실음 = [f"{칸}: 설정에서 꺼 둠 — {까닭}" for 칸, 까닭 in 끈] or None
    for x in 안실음 or []:
        화면.append(f"  견줌 안 실음: {x}")
    if 검수폴더 is None:
        못함.append("견줌: 출력이 검수 폴더의 판(<편>/검수/<관문>_<시각>/판)이 아니어서 견줌 판을 싣지 않음")
        return None, 안실음
    단계 = 견줌단계[o.관문]
    잴 = 견줌잴컷(표, 읽은.컷들)
    고친 = None
    열린, 가린 = [], {}
    if o.컷:
        원함 = [c.strip() for c in o.컷.split(",") if c.strip()]
        고친 = [c for c in 잴["순"] if c in 원함]
        코드, 답, 오류 = 본보기부름(["열린줄", str(편), "--관문", o.관문, "--컷표", str(컷표), "--json"], 600)
        if 코드 in (0, 2) and isinstance(답, dict):
            열린 = [x for x in 답.get("줄") or [] if isinstance(x, dict)]
            가린 = 답.get("가린장") if isinstance(답.get("가린장"), dict) else {}
        else:
            못함.append(f"견줌: 앞 회차의 열린 줄을 못 읽음(관문본보기.js 열린줄 끝 코드 {코드}) — 고친 컷 가운데 잴 컷만 싣고 앞 회차에 가린 장과 견주지 않음")
    if o.관문 == "마감":
        w, h, _, 길이 = 영상정보(최종)
        크기 = 뽑을크기(w, h, 긴변)
        시각들 = 컷시간(표)
        detail = 표.get("detail") or []
    장자리 = Path(사본폴더) / "견줌장"
    장자리.mkdir(exist_ok=True)
    장들 = {}

    def 장얻기(c):
        """그 컷의 잴 장 → (경로, 지문) | None(까닭은 「못함」에)"""
        if c in 장들:
            return 장들[c]
        값 = None
        if o.관문 == "굽기전":
            사본 = 견줌원본.get(c)
            if 사본 is None:
                못함.append(f"견줌: {c} 시작 그림이 판에 없어 싣지 않음")
            else:
                값 = (str(사본), hashlib.sha256(Path(사본).read_bytes()).hexdigest())
        else:
            i = next((i for i, d in enumerate(detail) if str(d.get("cut")) == c), None)
            t, dur = 시각들[i] if i is not None else (None, None)
            g = None
            if t is not None and dur and dur > 0 and t < 길이:
                g = 한장(최종, t + min(dur, 길이 - t) * 2 / 3, *크기)
            v = 지문(g) if g is not None else None
            if g is None:
                못함.append(f"견줌: {c} 최종본에서 장을 못 뜸 — 싣지 않음")
            elif v is None:
                못함.append(f"견줌: {c} 뜬 장이 거의 한 색이라 닮음 지문이 없어 싣지 않음")
            else:
                p = 장자리 / f"{len(장들) + 1:03d}.png"
                g.save(p, "PNG")
                값 = (str(p), f"{v:016x}")
        장들[c] = 값
        return 값

    칸요청, 넘침, 이어수, 쓸파일 = [], {}, {}, []
    for 칸 in 켠:
        후보 = list(dict.fromkeys(잴["사건"] + 잴["자리"])) if 칸 == "감정 자리" else 잴["겉"]
        먼저 = []
        if 고친 is not None:
            먼저 = [c for c in 고친 if any(붙여쓴(x.get("칸")) == 붙여쓴(칸) and str(x.get("컷")) == c and x.get("열림") is True for x in 열린)]
            후보 = [c for c in 고친 if c in 후보 or c in 먼저]
        가린칸 = 칸값(가린, 칸) or {}
        물을, 이어 = [], []
        for c in 후보:
            값 = 장얻기(c)
            if 값 is None:
                continue
            앞지문 = 같은장(o.관문, 값[1], 가린칸.get(c), 거리) if 고친 is not None and isinstance(가린칸, dict) else None
            if 앞지문 is not None:
                이어.append({"컷": c, "지문": 앞지문})
            else:
                물을.append(c)
        넘침[칸] = 0
        if 칸 == "감정 자리":
            물을, 넘침[칸] = 감정고르기(물을, 잴["사건"], 잴["자리"], 잴["순"], 상한, 먼저)
        이어수[칸] = len(이어)
        if 넘침[칸]:
            화면.append(f"  견줌 {칸}: 잴 장 상한 {상한}을 넘어 {넘침[칸]}컷은 싣지 않음")
        if 이어:
            화면.append(f"  견줌 {칸}: 앞 회차에 가린 장과 같아 묻지 않고 잇는 컷 {', '.join(x['컷'] for x in 이어)}")
        if not 물을 and not 이어:
            화면.append(f"  견줌 {칸}: 물을 장이 없음")
            continue
        if not 물을:   # 잇기만 하는 칸도 보낸다 — 채점이 실림의 「이어감」 컷에 앞 판정을 다시 적는다(관문본보기.js 뽑기 머리글)
            화면.append(f"  견줌 {칸}: 물을 장이 없어 잇는 컷만 싣는다")
        항목 = {"칸": 칸, "단계": 단계, "잴장": [{"컷": c, "경로": 장들[c][0], "지문": 장들[c][1]} for c in 물을]}
        if 이어:
            항목["이어갈장"] = 이어
        칸요청.append(항목)
        쓸파일 += 견줌놓일파일(출력 / "견줌", 검수폴더, 칸, len(물을))
    if not 칸요청:
        return None, 안실음
    됨, 까닭 = 안올라가는지(쓸파일)
    if not 됨:
        못함.append(f"견줌: {까닭} — 견줌 판을 싣지 않음")
        return None, 안실음
    컨셉 = 표.get("컨셉") if isinstance(표.get("컨셉"), str) and 표.get("컨셉").strip() else "공통"
    요청 = {"편": str(편), "컨셉": 컨셉, "소금": 검수폴더.name, "판폴더": str(출력 / "견줌"), "실림": str(검수폴더 / "견줌실림.json"), "칸": 칸요청}
    뜬 = 뽑기받기(요청, Path(사본폴더) / "견줌요청.json", 못함)
    if not 뜬:
        return None, 안실음
    목록 = 견줌판목록(뜬, 넘침, 이어수)
    for x in 목록:
        묶음수 = len(x["차림"][0]["묶음"]) if x["차림"] else 0
        화면.append(f"  견줌 {x['칸']} · {x['단계']}: 차림 {len(x['차림'])} · 묶음 {묶음수} — 검수자 {sum(len(c['묶음']) for c in x['차림'])}")
    return 목록, 안실음


def 등급본보기설정읽기():
    """관문귀견줌.json의 「등급본보기」 절 → (켬, 등급별상한). 파일이나 절이 없거나 읽지 못하거나 「상태」가 「켬」이 아니면 꺼진 것으로 읽는다
    (부르지 않으니 판이 그 전과 글자까지 같다)."""
    경로 = Path(os.environ.get("SYNK_관문귀견줌") or 귀설정기본)
    try:
        j = json.loads(경로.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return False, 등급상한기본
    v = j.get("등급본보기") if isinstance(j, dict) else None
    if not isinstance(v, dict) or v.get("상태") != "켬":
        return False, 등급상한기본
    상한 = v.get("등급별상한")
    if not (isinstance(상한, int) and not isinstance(상한, bool) and 상한 > 0):
        상한 = 등급상한기본
    return True, 상한


def _등급항목(목록, 판폴더):
    """등급본보기 답의 한 등급 목록 → 판목록에 실을 [{칸, 단계, 그림, 흠요약}]. 그림이 판폴더 아래의 있는 파일인 항목만 옮긴다
    (창고 자리 · 출처가 판목록과 검수자 지시문에 새지 않게). 다른 칸(번호 · 출처 · 편)은 옮기지 않는다."""
    out = []
    for x in 목록 if isinstance(목록, list) else []:
        if not isinstance(x, dict) or not isinstance(x.get("그림"), str) or not x.get("그림").strip():
            continue
        그림 = Path(x["그림"]).resolve()
        try:
            그림.relative_to(판폴더)
        except ValueError:
            continue
        if not 그림.is_file():
            continue
        칸 = str(x.get("칸") or "").strip()
        요약 = re.sub(r"\s+", " ", str(x.get("흠요약") or "")).strip()[:200] or (f"{칸} 기준 흠" if 칸 else "기준 흠")
        out.append({"칸": 칸, "단계": str(x.get("단계") or "").strip(), "그림": str(그림), "흠요약": 요약})
    return out


def 등급본보기싣기(o, 표, 편, 출력, 검수폴더, 못함, 화면):
    """설정 「등급본보기」가 켬이면 관문본보기.js 등급본보기로 등급마다 본보기를 <출력>/등급본보기/에 뜬다 → 판목록 「등급본보기」 | None.
    창고가 없거나 비었거나 이 단계의 본보기가 없거나 출력이 올라가는 자리이면 오류 화면에 한 줄만 내고 None(「못함」에 넣지 않는다 — 끝 코드 그대로).
    실렸을 때만 화면(표준 출력)에 한 줄을 더한다."""
    켬, 상한 = 등급본보기설정읽기()
    if not 켬:
        return None
    판폴더 = (Path(출력) / "등급본보기").resolve()
    # 회차마다 배타적인 새 하위 폴더에 뜬다 — 앞 회차의 등급 그림은 지우지도 덮지도 않는다(GA1 · GA10)
    등급폴더 = 판폴더 / f"등급_{uuid.uuid4().hex[:8]}"
    견본 = [등급폴더 / f"등급_{이름}_{i}.png" for 이름 in ("다시굽기", "그대로마감") for i in range(1, 상한 + 1)]
    # 판목록.json도 함께 묻는다 — 그림만 무시되고 판목록.json이 올라가는 자리면 창고의 흠요약이 공개 저장소에 실린다(GB2)
    됨, 까닭 = 안올라가는지(견본 + [등급폴더 / "등급_검사견본.png", Path(출력).resolve() / "판목록.json"])
    if not 됨:
        print(f"등급 본보기: 출력이 공개 저장소에 올라갈 수 있어 싣지 않았다 — {경로가림(까닭 or '판정하지 못함')[:300]}", file=sys.stderr)
        return None
    있던 = 판폴더.exists()
    try:
        등급폴더.mkdir(parents=True, exist_ok=False)
    except OSError as e:
        # 출력 폴더에 「등급본보기」라는 일반 파일이 있거나 만들 수 없으면 등급 본보기만 건너뛰고 기본 판은 그대로 만든다(GPT 6.2 3차 GA6)
        print(f"등급 본보기: 폴더를 만들지 못해 싣지 않았다 — {경로가림(str(e))[:300]}", file=sys.stderr)
        return None

    def 빈폴더걷기():
        # 이번 회차가 만든 빈 폴더만 걷는다 — 앞 회차 파일은 하나도 건드리지 않는다
        try:
            if 등급폴더.is_dir() and not any(등급폴더.iterdir()):
                등급폴더.rmdir()
            if not 있던 and 판폴더.is_dir() and not any(판폴더.iterdir()):
                판폴더.rmdir()
        except OSError:
            pass
    컨셉 = 표.get("컨셉").strip() if isinstance(표.get("컨셉"), str) and 표.get("컨셉").strip() else "공통"
    소금 = (검수폴더 or Path(출력)).name
    코드, 답, 오류 = 본보기부름(["등급본보기", "--단계", 견줌단계[o.관문], "--컨셉", 컨셉, "--편", str(편), "--소금", 소금,
                         "--판폴더", str(등급폴더), "--상한", str(상한), "--json"], 등급본보기초)
    다시, 그대로 = [], []
    if isinstance(답, dict) and 답.get("ok") is True:
        다시, 그대로 = _등급항목(답.get("다시굽기"), 등급폴더), _등급항목(답.get("그대로마감"), 등급폴더)
    if not 다시 and not 그대로:
        까닭 = 답.get("까닭") if isinstance(답, dict) and isinstance(답.get("까닭"), str) and 답.get("까닭").strip() else (오류.splitlines()[-1] if 오류 else f"끝 코드 {코드}")
        print(f"등급 본보기: 싣지 않았다(창고에 이 단계의 본보기가 없거나 뜨지 못함) — {경로가림(까닭)[:300]}", file=sys.stderr)
        빈폴더걷기()   # 이 실행이 만든 빈 폴더만 걷는다 — 판 파일 목록이 그 전과 같게
        return None
    부족 = [x for x in (답.get("부족등급") or []) if x in ("다시 굽기", "그대로 마감")]
    for 이름, 목록 in (("다시 굽기", 다시), ("그대로 마감", 그대로)):
        if not 목록 and 이름 not in 부족:
            부족.append(이름)
    화면.append(f"  등급 본보기 {견줌단계[o.관문]}: 다시 굽기 {len(다시)} · 그대로 마감 {len(그대로)}" + (f" — 없는 등급 {' · '.join(부족)}" if 부족 else ""))
    return {"다시굽기": 다시, "그대로마감": 그대로, "부족등급": 부족}


def 견줌만판(argv):
    """되돌려 재는 길 — 편 · 컷표 · 컷 없이 견줌 판만 뜬다(설정의 켬 · 끔은 보지 않는다)"""
    class 파서(argparse.ArgumentParser):
        def error(self, message):   # 인자 오류도 「입력 오류」 1로 끝낸다 — argparse의 2는 이 길에서 「못 뜸」이다
            self.print_usage(sys.stderr)
            print(f"{self.prog}: {message}", file=sys.stderr)
            sys.exit(1)
    ap = 파서(prog="영상관문판.py --견줌만", add_help=True)
    ap.add_argument("--견줌만", action="store_true", required=True)
    for 이름 in ("--칸", "--단계", "--컨셉", "--소금", "--출력"):
        ap.add_argument(이름, required=True)
    ap.add_argument("--돌림", required=True, type=int, choices=[1, 2, 3])
    o = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    칸 = next((k for k, _ in 견줌칸들 if 붙여쓴(k) == 붙여쓴(o.칸)), None)
    단계 = next((v for v in 견줌단계.values() if 붙여쓴(v) == 붙여쓴(o.단계)), None)
    if 칸 is None or 단계 is None or not o.소금.strip() or not o.컨셉.strip():
        print(f"--칸은 {' · '.join(k for k, _ in 견줌칸들)}, --단계는 {' · '.join(견줌단계.values())}, --소금 · --컨셉은 빈 글이 아니다", file=sys.stderr)
        return 1
    출력 = Path(o.출력).resolve()
    if any(unicodedata.normalize("NFC", m) == "검수" for m in 출력.parts):
        print(f"되돌려 잰 판은 편 폴더의 검수/ 아래에 두지 않는다(내기 관문이 검수/굽기전_*의 결과를 모두 읽는다): {출력} — 창고의 되돌려\\ 아래나 .tmp/ 아래로 준다", file=sys.stderr)
        return 1
    판 = 출력 / "판"
    회차비공개정하기(True)   # 되돌려 재는 견줌만 회차는 결과.json · 보고.md도 올라가지 않는 자리여야 한다(GA6)
    if (판 / "판목록.json").exists() or (출력 / "견줌실림.json").exists():
        print(f"이미 뜬 출력이다: {출력} — 돌림마다 새 출력 폴더를 준다", file=sys.stderr)
        return 1
    됨, 까닭 = 안올라가는지(견줌놓일파일(판 / "견줌", 출력, 칸, 견줌묶음상한))
    if not 됨:
        print(f"견줌만: {까닭} — 아무것도 뜨지 않았다", file=sys.stderr)
        return 2
    요청 = {"되돌려": {"돌림": o.돌림}, "컨셉": o.컨셉.strip(), "소금": o.소금.strip(), "판폴더": str(판 / "견줌"), "실림": str(출력 / "견줌실림.json"),
          "칸": [{"칸": 칸, "단계": 단계}]}
    못함 = []
    with tempfile.TemporaryDirectory(prefix="synk-compare-only-") as 임시:
        뜬 = 뽑기받기(요청, Path(임시) / "견줌요청.json", 못함, "견줌만")
    if not 뜬 or 못함:
        for m in 못함 or ["견줌만: 뜬 칸이 없음"]:
            print(m, file=sys.stderr)
        return 2
    판.mkdir(parents=True, exist_ok=True)
    목록 = 견줌판목록(뜬)
    (판 / "판목록.json").write_text(json.dumps({"견줌": 목록, "메모자리": 메모자리(출력, 판, 목록, 맹검=False)}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"판목록 {판 / '판목록.json'}")
    for x in 목록:
        print(f"견줌만 {x['칸']} · {x['단계']} · 돌림 {o.돌림}: 차림 {len(x['차림'])} · 검수자 {sum(len(c['묶음']) for c in x['차림'])}")
    return 0


def main(argv):
    if "--견줌만" in argv:
        return 견줌만판(argv)
    with tempfile.TemporaryDirectory(prefix="synk-cut-gate-") as 사본폴더:
        return 판만들기(argv, Path(사본폴더))


def 판만들기(argv, 사본폴더):
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("컷표")
    ap.add_argument("--관문", required=True, choices=["굽기전", "마감"])
    ap.add_argument("--그림")
    ap.add_argument("--그림지시문")
    ap.add_argument("--꾸러미")
    ap.add_argument("--최종")
    ap.add_argument("--직시청", help="마감 대상 MP4의 직시청 결과 JSON")
    ap.add_argument("--원본")
    ap.add_argument("--출력")
    ap.add_argument("--컷")
    o = ap.parse_args(argv)
    if o.직시청 is not None and o.관문 != "마감":
        ap.error("--직시청은 마감 관문에서만 쓴다")
    sys.stdout.reconfigure(encoding="utf-8")
    시작시각 = time.monotonic()
    컷표 = Path(o.컷표).resolve()
    if not 컷표.exists():
        print(f"컷표가 없다: {컷표}", file=sys.stderr)
        return 1
    표내용 = 컷표.read_bytes()
    표 = json.loads(표내용)
    k = 컷표읽기()
    탈 = k.뼈대검사(표)
    if not 탈 and k.유한수(표.get("틀")) == 2:
        탈 = k.꼴검사(표)
    if 탈:
        for 어디, 글 in 탈:
            print(f"컷표 {어디}: {글}", file=sys.stderr)
        print("컷표의 칸 형식을 고친 뒤 관문 판을 다시 만든다.", file=sys.stderr)
        return 1
    편 = 컷표.parent
    출력 = Path(o.출력).resolve() if o.출력 else 편 / "검수" / f"판_{o.관문}"
    검수폴더 = 출력.parent if 출력.name == "판" and re.fullmatch(r"(굽기전|마감)_\d{8}-\d{4}.*", 출력.parent.name) else None
    if 검수폴더 is not None and any((검수폴더 / n).exists() for n in ("판지음.json", "그림지문.json", "결과.json", "판/판목록.json")):
        # 검수 폴더의 판은 한 번만 짓는다 — 검수가 도는 중이나 끝난 뒤에 같은 폴더를 다른 그림으로 다시 지으면 판정과 그림 지문이 갈린다.
        # 판/은 git에 없어 다른 사본에서는 비므로 그림지문.json · 결과.json도 본다. 멈출 때는 아무것도 쓰지 않는다(GPT 검수 영상남은넷b GA4 · 설계 검토 11-30 지침 2)
        print(f"이미 지은 검수 판이다: {검수폴더} — 새 검수는 새 시각의 폴더(<편>/검수/{o.관문}_<YYYYMMDD-HHmm>/판)에 짓는다", file=sys.stderr)
        return 1
    if o.관문 == "마감" and not o.최종:
        print("마감에는 --최종 <최종.mp4>가 필요하다", file=sys.stderr)
        return 1
    최종 = Path(o.최종).resolve() if o.최종 else None
    if 최종 is not None and not 최종.exists():
        print(f"최종 영상이 없다: {최종}", file=sys.stderr)
        return 1
    카본입력 = None
    if o.관문 == "마감":
        영상상태 = 최종.stat()
        with 최종.open("rb") as 영상:
            영상지문 = hashlib.file_digest(영상, "sha256").hexdigest()
        카본입력 = {"최종": 영상지문, "컷표": hashlib.sha256(표내용).hexdigest(), "고른컷": o.컷 or "", "그림": {}}
    그림지문 = 카본입력["그림"] if 카본입력 else None
    detail = 표.get("detail") or []
    if not detail:
        print("컷표에 detail이 없다 — 컷표 틀 2로 채운 뒤 돌린다", file=sys.stderr)
        return 1
    # 입력을 다 본 뒤에 표식을 잡는다 — 잘못 부른 실행(--최종 빠짐 · 빈 표)이 검수 폴더를 막지 않는다(다시2 GA1)
    if 검수폴더 is not None and not 표식잡기(검수폴더, o.관문):
        print(f"이미 지은 검수 판이다: {검수폴더}(판지음.json) — 새 검수는 새 시각의 폴더에 짓는다", file=sys.stderr)
        return 1
    출력.mkdir(parents=True, exist_ok=True)
    그림문 = 그림문열기()   # 판 그림은 쓰기 직전에 git에 묻는다(GA16)
    회차비공개정하기(편비공개(표))   # 비공개 · 공모전 편이면 결과.json · 보고.md도 무시되어야 한다(GA6)
    읽은 = k.열기(표, 편, o.그림)
    정지 = 읽은.그림폴더
    컷들, 없는컷 = 고른컷(읽은.컷들, o.컷)
    못함 = [f"{c}: 컷표에 없는 컷" for c in 없는컷]
    최종본일 = None
    if o.관문 == "마감":   # 오래 걸려 처음부터 함께 돌리고 끝에서 받는다 — 결과는 출력 폴더 최종본검사.json
        최종본파일 = 출력 / "최종본검사.json"
        try:
            with open(최종본파일, "w", encoding="utf-8") as 나감, open(출력 / "최종본검사.오류.txt", "w", encoding="utf-8") as 오류:
                # 컷초(천 닦기 같은 전환은 장 차이로 못 찾는다 — 서울로 다섯 곳)와 항목은 최종본검사가 컷표에서 정한다(이 파일의 컷시간과 같은 셈)
                최종본일 = subprocess.Popen([sys.executable, "-I", "-X", "utf8", str(최종본도구), str(최종), "--json", "--컷표", str(컷표)],
                                        stdout=나감, stderr=오류)
        except OSError as e:
            못함.append(f"최종본검사를 못 띄움: {e}")
    직시청값 = None
    모션색일, 모션색탈, 모션색켬, 모션색값 = None, None, False, None
    if o.관문 == "마감" and os.environ.get("SYNK_모션색") != "끔":   # 0토큰 모션색연속성 — 최종본검사와 나란히(끌 때만 SYNK_모션색=끔)
        모션색켬 = True
        모션색일, 모션색탈 = 모션색띄우기(최종, 표, 출력, 사본폴더)
    귀일 = None
    귀상태 = {"상태": "안 켬", "까닭": "설정에서 마감관문에서돌림이 켜지지 않음"}
    if o.관문 == "마감":   # 마감의 귀 — 설정의 「마감관문에서돌림」이 참일 때만 띄운다(거짓이면 아무것도 쓰지 않는다)
        귀켬, 귀기한, 귀설정, 귀탈 = 귀설정읽기()
        if 귀탈:
            못함.append(귀탈)
            귀상태 = {"상태": "못함", "까닭": 귀탈}
        if 귀켬:
            앞못함 = len(못함)
            귀일 = 귀띄우기(편, 최종, 출력, 귀설정, 귀기한, 못함, 컷표=컷표)
            if 귀일 is None:
                귀상태 = {"상태": "못함", "까닭": 못함[-1] if len(못함) > 앞못함 else "마감귀를 띄우지 않음"}
            else:
                귀상태 = {"상태": "띄움", "까닭": "결과를 받기 전"}
    줄 = {c: 읽은.토막(c)[0] for c in 읽은.컷들}   # 컷의 장면 · 시각은 첫 토막에서
    순서 = [str(x.get("cut")) for x in detail]
    토막줄 = {c: [(i, d) for i, d in enumerate(detail) if str(d.get("cut")) == c] for c in 읽은.컷들}
    쓴파일 = set()

    def 고유(이름, 끝그림짝=False):
        """판 파일 이름이 다른 컷 · 토막의 이름과 부딪히면(컷 「B__2」와 B의 둘째 토막) 뒤에 ~2 · ~3을 붙인다 — 앞 판을 덮지 않는다(GPT 검수 영상남은넷 GA3)"""
        앞, 끝 = 이름.rsplit(".", 1); n, i = 이름, 2
        while n.lower() in 쓴파일 or (끝그림짝 and f"{Path(n).stem}_끝.jpg".lower() in 쓴파일):
            n, i = f"{앞}~{i}.{끝}", i + 1
        쓴파일.add(n.lower())
        if 끝그림짝:
            쓴파일.add(f"{Path(n).stem}_끝.jpg".lower())
        return n

    def 사람들(c, 어느="컷"):
        """그 컷에 나오는 사람(모든 토막 · 읽은 표) → (이름들, 모름)"""
        out, 모름 = [], False
        for d in 읽은.토막(c):
            v = k.사람(d, 어느)
            if v is None: 모름 = True
            else: out += [n for n in v if n not in out]
        return out, 모름
    장면표, 인물표 = 표.get("장면") or {}, 표.get("인물") or {}
    시간대 = {c: ((장면표.get(줄[c].get("장면")) if isinstance(줄[c].get("장면"), str) else None) or {}).get("시간대") or 줄[c].get("장면") for c in 줄}
    얼굴 = 얼굴찾개()
    if 얼굴.까닭:
        못함.append(얼굴.까닭)
    숫자 = {c: {} for c in 컷들}
    컷목록, 기준목록, 판 = [], [], {"전체": [], "장면": [], "얼굴": [], "끝": ""}
    그림지문표 = {}   # 컷 → {판: sha1 앞 16자} — 굽기전 판에 실은 그림
    관문그림 = {}     # 판에 실은 원본 바이트와 경로. 하위 검사가 작업 도중 새로 생긴 다른 판을 고르지 않게 한다.
    대표 = {}      # 컷 → 대표 그림(굽기전: 시작 그림, 마감: 컷 가운데 장)
    견줌원본 = {}  # 컷 → 대표 시작 그림의 관문 사본(굽기전) — 견줌의 잴 장
    첫장 = {}      # 컷 → 겹침을 잴 그림(굽기전: 시작 그림, 마감: 컷 첫 장)
    끝장 = {}      # 컷 → 끝 그림(굽기전에서 컷표 「끝그림」이 있는 컷 — 시작 그림과 같은 크기)
    얼굴재료 = {}  # 컷 → [(그림, 꼬리)]
    살펴볼 = []
    도구 = []
    비 = None

    # ── 기준 그림 ──
    소품표 = 표.get("소품") if isinstance(표.get("소품"), dict) else {}

    def 나온소품(c):
        v = 줄[c].get("소품")
        return [k for k, 상태 in v.items() if 상태 != "화면밖"] if isinstance(v, dict) else []

    for 종류, 표들 in (("장면", 장면표), ("인물", 인물표), ("소품", 소품표)):
        if 종류 == "소품":
            쓰는 = {n for c in 컷들 for n in 나온소품(c)} | ({k for k, v in 소품표.items() if isinstance(v, dict) and v.get("종류") == "탈것"})
        else:
            쓰는 = {n for c in 컷들 for n in ([줄[c].get("장면")] if 종류 == "장면" else 사람들(c)[0]) if isinstance(n, str) and n}
        for 이름, v in 표들.items():
            if 이름 not in 쓰는 or not isinstance(v, dict) or not v.get("기준그림"):
                continue
            p = 찾기(v["기준그림"], 편)
            if not p:
                못함.append(f"기준 그림 없음: {종류} {이름} — {v['기준그림']}")
                continue
            try:
                g = Image.open(p)
                g.load()
            except OSError as e:
                못함.append(f"기준 그림을 못 엶: {종류} {이름} — {e}")
                continue
            기준목록.append({"종류": 종류, "이름": 이름, "그림": 저장(g, 출력 / f"기준_{종류}_{파일이름(이름)}.jpg")})
            if 종류 == "인물":
                상자 = 얼굴.찾기(g)
                얼굴재료.setdefault(f"__기준__{이름}", [(얼굴.자르기(g, 상자[0]) if 상자 else g, "기준")])

    with ThreadPoolExecutor(max_workers=8) as 일꾼:
        if o.관문 == "굽기전":
            def 시작원본읽기(사본):
                try:
                    with Image.open(사본) as im:
                        return im.convert("RGB")
                except (Image.DecompressionBombError, SyntaxError, ValueError) as 오류:
                    raise OSError(str(오류)) from 오류

            관문그림 = 읽은.관문시작그림모으기(사본폴더, 시작원본읽기)
            if not 정지.is_dir():
                못함.append(f"시작 그림 폴더가 없다: {정지}")
            for c in 컷들:
                그림들 = []
                단독끝들 = []
                판값들 = list(dict.fromkeys(k.판(d) for _, d in 토막줄[c]))
                본지문 = {}
                for 몇, 판값 in enumerate(판값들):
                    선택 = 관문그림[c][판값]
                    p, 알림, 사본 = 선택["경로"], 선택["탈"], 선택["사본"]
                    판숫자 = 숫자[c].setdefault("판들", {}).setdefault(str(판값), {"원본파일": "", "원본지문": None})
                    끝선택 = 읽은.콘티끝그림(c, 판값)
                    끝p, 끝알림 = 끝선택.경로, 끝선택.탈
                    if 끝알림: 못함.append(끝알림)
                    if 알림:
                        못함.append(알림 if len(판값들) == 1 else f"{알림} (판 {판값})")
                    지문값 = 사본.name if 사본 is not None else None
                    g = 본지문.get(지문값)
                    if not p:
                        못함.append(f"{c}: 시작 그림 없음({정지})" if len(판값들) == 1 else f"{c}: 판 {판값}의 시작 그림 없음({정지})")
                    elif g is None:
                        try:
                            g = 읽은.관문원본열기(사본)
                        except OSError as e:   # 판에 싣지 못한 그림은 검수가 본 그림이 아니다 — 지문을 적지 않는다(GPT 검수 영상남은넷 다시1 GA10)
                            못함.append(f"{c}: 판 {판값}의 시작 그림을 못 엶 — {e}")
                    대표판 = g is not None and c not in 대표
                    if g is not None:
                        판숫자.update(원본파일=str(p), 원본지문=지문값)
                        그림지문표.setdefault(c, {})[str(판값)] = 지문값[:16]
                        if 지문값 not in 본지문:
                            본지문[지문값] = g
                            얼굴재료.setdefault(c, []).append((g, c if not 몇 else f"{c} 판 {판값}"))
                        elif not 끝p: continue  # 시작이 같아도 끝 그림과 짝일 때는 함께 보여 준다.
                        이름 = 고유(f"그림_{파일이름(c)}.jpg" if 대표판 else f"그림_{파일이름(c)}__판{파일이름(판값)}.jpg", 끝그림짝=끝p is not None)
                        그림들.append(저장(g, 출력 / 이름))
                        if 대표판:
                            대표[c] = 첫장[c] = g
                            견줌원본[c] = 사본   # 견줌의 잴 장 — 판에 실은 그 컷의 시작 그림(사본은 원본과 같은 바이트)
                            비 = 비 or g.size[0] / g.size[1]
                            숫자[c].update(엔진흔적=엔진흔적(사본), 원본파일=str(p), 원본지문=지문값)
                    if not 끝p: continue
                    try:
                        with Image.open(끝선택.검사경로) as 끝원본:
                            끝g = 끝원본.convert("RGB")
                        if g is None:
                            끝이름 = 고유(f"끝그림만_{파일이름(c)}__판{파일이름(판값)}.jpg")
                            단독끝들.append(저장(끝g, 출력 / 끝이름))
                        else:
                            if 끝g.size != g.size:
                                끝g = 맞춤(끝g, *g.size)
                            끝이름 = f"{Path(이름).stem}_끝.jpg"
                            그림들.append(저장(끝g, 출력 / 끝이름))
                        판숫자.update(끝원본파일=str(끝p), 끝판파일=끝이름)
                        if 대표판:
                            끝장[c] = 끝g
                            숫자[c]["끝엔진흔적"] = 엔진흔적(끝선택.검사경로)
                            숫자[c]["끝원본파일"] = str(끝p)
                    except (OSError, Image.DecompressionBombError, SyntaxError, ValueError) as 탈:
                        못함.append(f"{c}: 판 {판값}의 끝 그림을 못 엶 — {탈}")
                컷목록.append({"cut": c, "장면": str(줄[c].get("장면") or ""), "인물": 사람들(c)[0], "소품": 나온소품(c), "그림": 그림들 + 단독끝들, "움직임": ""})
        else:
            w, h, fps, 길이 = 영상정보(최종)
            if not (w and h and 길이):
                print(f"최종 영상을 못 읽음: {최종}", file=sys.stderr)
                if 최종본일 is not None:
                    최종본일.kill()
                if 모션색일 is not None:
                    모션색일.kill()
                    모션색일.wait()
                    모션색정리(getattr(모션색일, "모션색로그", 출력))
                if 귀일 is not None:
                    귀일[0].kill()
                return 1
            크기 = 뽑을크기(w, h)
            비 = 크기[0] / 크기[1]
            시각들 = 컷시간(표)   # detail 차례 — 같은 컷의 토막은 토막마다 띠를 짓는다(11-30)
            원본정보 = 영상정보(Path(o.원본)) if o.원본 and Path(o.원본).exists() else None
            if o.원본 and not 원본정보:
                못함.append(f"원본 영상을 못 읽음: {o.원본}")
            for c in 컷들:
                항목 = {"cut": c, "장면": str(줄[c].get("장면") or ""), "인물": 사람들(c)[0], "소품": 나온소품(c), "그림": [], "움직임": ""}
                컷목록.append(항목)
                여럿 = len(토막줄[c]) > 1
                for n, (i, d) in enumerate(토막줄[c], 1):   # 토막마다 띠 — 첫 토막은 띠_<컷>.jpg, 둘째부터 띠_<컷>__<n>.jpg(꼬리표 「C2#2」)
                    이름 = f"{c}#{n}" if 여럿 and n > 1 else c
                    꼬리 = "" if n == 1 else f"__{n}"
                    t, dur = 시각들[i]
                    if t is None or not dur or dur <= 0 or t >= 길이:
                        못함.append(f"{이름}: 컷표의 시각(t · dur)을 못 정함 — 띠를 못 만듦")
                        continue
                    dur = min(dur, 길이 - t)
                    띠시각 = [t + dur * (j + 0.5) / 8 for j in range(8)]
                    띠 = 여러장(최종, 띠시각, 크기, 일꾼)
                    항목["그림"].append(저장(판짜기(띠, [f"{이름}  {s:.2f}s" for s in 띠시각], 비), 출력 / 고유(f"띠_{파일이름(c)}{꼬리}.jpg")))
                    if c not in 대표:
                        대표[c] = 띠[4] if 띠[4] is not None else next((x for x in 띠 if x is not None), None)
                        첫장[c] = 한장(최종, t + min(dur / 3, max(0.2, dur * 0.1)), *크기)  # 컷 경계 바로 뒤는 컷표 시각이 조금 어긋나면 앞 컷이 잡힌다(11-12 실측 C2)
                    얼굴재료.setdefault(c, []).extend((띠[j], f"{이름} {띠시각[j]:.1f}s") for j in (1, 4, 6) if 띠[j] is not None)
                    if not 항목["움직임"] and k.사람있음(d, "컷"):   # 1/8초 띠는 사람이 나오는 첫 토막에서
                        가운데 = t + dur / 2
                        움시각 = [min(t + dur - 0.02, max(t + 0.02, 가운데 - 0.4375 + j * 0.125)) for j in range(8)]
                        항목["움직임"] = 저장(판짜기(여러장(최종, 움시각, 크기, 일꾼), [f"{이름}  {s:.3f}s" for s in 움시각], 비), 출력 / 고유(f"움직임_{파일이름(c)}.jpg"))
                    구간 = d.get("원본")
                    if 원본정보 and isinstance(구간, list) and len(구간) == 2:
                        ow, oh, _, _ = 원본정보
                        s0, s1 = float(구간[0]), float(구간[1])
                        우리 = 여러장(최종, [t + dur * f for f in (0.25, 0.5, 0.75)], 크기, 일꾼)
                        원 = 여러장(Path(o.원본), [s0 + (s1 - s0) * f for f in (0.25, 0.5, 0.75)], 뽑을크기(ow, oh), 일꾼)
                        항목["그림"].append(저장(판짜기(우리 + 원, [f"{이름} 우리 {p}%" for p in (25, 50, 75)] + [f"원본 {p}%" for p in (25, 50, 75)], 비, 열=3),
                                                출력 / 고유(f"원본_{파일이름(c)}{꼬리}.jpg")))
            끝시각 = [max(0.0, 길이 - 3.0 + 0.125 + i * 0.25) for i in range(12)]
            판["끝"] = 저장(판짜기(여러장(최종, 끝시각, 크기, 일꾼), [f"끝 {s:.2f}s" for s in 끝시각], 비), 출력 / "끝.jpg", 그림지문)

    # ── 전체 · 장면 판 ──
    있는컷 = [c for c in 컷들 if 대표.get(c) is not None]
    if 있는컷:
        판["전체"] = 나눠짜기([(대표[c], c) for c in 있는컷], 판칸, "전체", 출력, 비, 그림지문)
        장면순 = []
        for c in 있는컷:
            s = str(줄[c].get("장면") or "장면없음")
            if s not in 장면순:
                장면순.append(s)
        for s in 장면순:
            # 끝 그림이 있는 컷은 시작 그림 바로 뒤에 「<컷> 끝」 칸 — 컷 사이 관점이 앞 컷의 끝과 다음 컷의 시작을 나란히 본다(11-30)
            칸들 = [x for c in 있는컷 if str(줄[c].get("장면") or "장면없음") == s
                   for x in [(대표[c], c)] + ([(끝장[c], f"{c} 끝")] if 끝장.get(c) is not None else [])]
            판["장면"] += 나눠짜기(칸들, 판칸, f"장면_{파일이름(s)}", 출력, 비)

    # ── 얼굴판 · 얼굴 수 ──
    if 얼굴.cv2:
        배역칸 = {이름[len("__기준__"):]: list(v) for 이름, v in 얼굴재료.items() if 이름.startswith("__기준__")}
        여럿 = []
        for c in 컷들:
            # 굽기전은 시작 그림의 사람(「그림인물」), 마감은 그 판에 보이는 사람 — 읽은 표. 깨진 칸(모름)은 사람이 있는 것으로 보고 이름 없이 센다
            if o.관문 == "굽기전":   # 관문이 연 그림(콘티 그림)을 적은 토막의 시작 그림 사람(GA2 — 다른 토막의 「인물」을 합치지 않는다)
                v = k.사람(읽은.콘티줄(c), "시작"); 사람, 모름 = (v or []), v is None
            else:
                사람, 모름 = 사람들(c, "컷")
            if 모름 and not 사람: 사람 = ["?", "?"]
            수 = []
            for g, 꼬리 in 얼굴재료.get(c, []):
                상자 = 얼굴.찾기(g)
                수.append(len(상자))
                if len(사람) == 1 and 상자:
                    배역칸.setdefault(사람[0], []).append((얼굴.자르기(g, 상자[0]), 꼬리))
                elif len(사람) >= 2:
                    여럿 += [(얼굴.자르기(g, b), 꼬리) for b in 상자[:4]]
            if 수:
                숫자[c]["얼굴수"] = max(수)
                if not 사람 and max(수) > 0:
                    숫자[c].setdefault("의심", []).append(f"사람 없는 컷인데 얼굴 {max(수)}")
                if len(사람) == 1 and max(수) > 1:
                    숫자[c].setdefault("의심", []).append(f"한 사람 컷인데 얼굴 {max(수)}(뒤 사람 · 비침?)")
                if 사람 and max(수) == 0:
                    숫자[c].setdefault("의심", []).append("사람 컷인데 얼굴을 못 찾음(뒷모습 · 가림 · 극접사면 그대로)")
        for 배역, 칸들 in 배역칸.items():
            if len(칸들) > 1:
                판["얼굴"] += 나눠짜기(칸들, 얼굴칸, f"얼굴_{파일이름(배역)}", 출력, 1.0)
        if 여럿:
            판["얼굴"] += 나눠짜기(여럿, 얼굴칸, "얼굴_여럿", 출력, 1.0)

    if o.관문 == "마감":
        if 정지.is_dir() or any(읽은.콘티그림(c).어디서 == "칸" for c in 컷들):
            for c in 컷들:
                p, _ = 시작그림(읽은, c)
                if p:
                    숫자[c]["엔진흔적"] = 엔진흔적(p)

    # ── 빛 튐 · 겹침 ──
    빛 = {c: 빛값(대표[c]) for c in 있는컷}
    for c in 있는컷:
        숫자[c]["밝기"], 숫자[c]["붉푸"] = 빛[c]
    튐 = []
    for i, c in enumerate(있는컷):
        이웃 = []
        if i > 0 and not 줄[c].get("시간건너뜀"):
            이웃.append(있는컷[i - 1])
        if i + 1 < len(있는컷) and not 줄[있는컷[i + 1]].get("시간건너뜀"):
            이웃.append(있는컷[i + 1])
        이웃 = [n for n in 이웃 if 줄[n].get("장면") == 줄[c].get("장면") and 시간대.get(n) == 시간대.get(c)]
        if not 이웃:
            continue
        db = 빛[c][0] - sum(빛[n][0] for n in 이웃) / len(이웃)
        dr = 빛[c][1] - sum(빛[n][1] for n in 이웃) / len(이웃)
        if abs(db) > 밝기문턱 or abs(dr) > 붉푸문턱:
            튐.append({"컷": c, "밝기차": round(db, 1), "붉푸차": round(dr, 3), "이웃": 이웃})
            숫자[c].setdefault("의심", []).append(f"같은 시간대 이웃보다 밝기 {db:+.0f} · 붉푸 {dr:+.2f}")
    지문들 = {c: 지문(첫장[c]) for c in 컷들 if 첫장.get(c) is not None}
    지문들 = {c: v for c, v in 지문들.items() if v is not None}
    겹침 = []
    키 = list(지문들)
    for i in range(len(키)):
        for j in range(i + 1, len(키)):
            a, b = 키[i], 키[j]
            d = bin(지문들[a] ^ 지문들[b]).count("1")
            if d > 겹침문턱:
                continue
            if (순서.index(b) == 순서.index(a) + 1 and 줄[b].get("이어찍기")) or 줄[a].get("같은판") or 줄[b].get("같은판"):
                continue  # 이어 찍기 · 한 판을 일부러 이어 쓴 컷(같은판: "<까닭>")
            겹침.append({"컷": [a, b], "거리": d})
            for x, y in ((a, b), (b, a)):
                숫자[x].setdefault("의심", []).append(f"{y}와 첫 장이 거의 같음(거리 {d}) — 같은 시작 그림?")

    # ── 본보기 견줌 — 마감에서는 귀를 띄운 뒤 · 받기 전이다(귀받기의 기다림과 「도구」 줄의 차례는 그대로) ──
    견줌화면 = []
    견줌목록, 견줌안실음 = 견줌싣기(o, 표, 읽은, 컷표, 편, 출력, 검수폴더, 사본폴더, 견줌원본, 최종, 못함, 견줌화면)
    등급본보기 = 등급본보기싣기(o, 표, 편, 출력, 검수폴더, 못함, 견줌화면)

    # ── 도구 ──
    연속성출력 = 출력 / "연속성"
    if o.관문 == "굽기전":
        명령 = [sys.executable, "-I", "-X", "utf8", 연속성도구, "--관문입력", 컷표, "--그림", 정지]
        그림지시문 = Path(o.그림지시문).resolve() if o.그림지시문 else 편 / "이미지지시문"
        꾸러미 = Path(o.꾸러미).resolve() if o.꾸러미 else 편 / "꾸러미"
        if 그림지시문.is_dir():
            명령 += ["--그림지시문", 그림지시문]
        else:
            못함.append(f"그림 지시문 폴더가 없다: {그림지시문}")
        if 꾸러미.is_dir():
            명령 += ["--지시문", 꾸러미]
        else:
            못함.append(f"꾸러미(영상 지시문) 폴더가 없다: {꾸러미}")
    else:
        명령 = [sys.executable, "-I", "-X", "utf8", 연속성도구, 컷표, "--영상", 최종]
    결과파일 = 연속성출력 / "결과.json"
    if 결과파일.exists():
        결과파일.unlink()
    입력 = None
    if o.관문 == "굽기전":
        읽은.관문칸열쇠기록(관문그림)
        입력 = json.dumps({"표": 표, "그림": 관문그림}, default=str)
    코드, 나옴, 오류 = 돌리기(명령 + ["--출력", 연속성출력, "--json"], 입력=입력)
    항목들 = []
    try:
        항목들 = json.loads(결과파일.read_text(encoding="utf-8")).get("항목", []) if 결과파일.exists() else json.loads(나옴)
    except (json.JSONDecodeError, AttributeError):
        못함.append(f"컷연속성검사 결과를 못 읽음(끝 코드 {코드}): {(오류 or 나옴).strip()[:200]}")
    편항목 = []
    for x in 항목들 if isinstance(항목들, list) else []:
        if not isinstance(x, dict) or x.get("등급") not in ("걸림", "확인"):
            continue  # 주의 · 알림은 판 안의 점 후보처럼 컷마다 나와 잡음이 크다 — 결과 파일에는 남는다
        c, 글 = str(x.get("컷")), f"{x.get('등급')} · {x.get('항목')} · {str(x.get('글'))[:200]}"
        if c in 숫자:
            숫자[c].setdefault("연속성", []).append(글)
        else:
            편항목.append(f"{c} · {글}")
    걸림 = sum(1 for x in 항목들 if isinstance(x, dict) and x.get("등급") == "걸림")
    확인 = sum(1 for x in 항목들 if isinstance(x, dict) and x.get("등급") == "확인")
    도구.append({"이름": "컷연속성검사", "끝코드": 코드, "요약": f"걸림 {걸림} · 확인 {확인}" + (f" · 오류 {오류.strip()[:160]}" if 코드 not in (0, 1, 2) else ""),
               "결과": str((연속성출력 / "결과.json").resolve())})
    if o.관문 == "마감":
        코드, 나옴, 오류 = 돌리기([sys.executable, "-X", "utf8", 끝판도구, 최종], 600)
        도구.append({"이름": "끝판검사", "끝코드": 코드, "요약": ("⚠ 끝에 납작한 판 — 끝 판을 눈으로" if "⚠" in 나옴 else "끝에 납작한 판 없음") if 코드 is not None else f"못 돌림 {오류[:160]}"})
        _, _, fps, _ = 영상정보(최종)
        시간 = {}
        for c, tt in zip(순서, 컷시간(표)): 시간.setdefault(c, tt)
        사람컷 = [c for c in 컷들 if any(k.사람있음(d, "컷") for d in 읽은.토막(c)) and 시간.get(c, (None, None))[0] is not None and (시간[c][1] or 0) > 0.3]

        def 움직임재기(c):
            t, dur = 시간[c]
            쓸 = min(dur - 0.1, 움직임초)
            a, k = int(round((t + (dur - 쓸) / 2) * fps)), max(8, int(쓸 * fps))
            코드, 나옴, 오류 = 돌리기([sys.executable, "-X", "utf8", 사람움직임도구, 최종, a, k, "--이름", 파일이름(c)], 600)
            m = re.search(r"\{.*\}", 나옴 or "")
            try:
                return c, json.loads(m.group(0)) if m else {"못 잼": (나옴 or 오류).strip()[:160]}
            except json.JSONDecodeError:
                return c, {"못 잼": 나옴.strip()[:160]}

        with ThreadPoolExecutor(max_workers=4) as 일꾼:
            for c, r in 일꾼.map(움직임재기, 사람컷):
                숫자[c]["사람움직임"] = r
                사람값 = r.get("사람") if isinstance(r, dict) else None
                if 사람값 is None or 사람값 < 굳음 or "굳음" in str(r.get("판정", "")) or "눈으로" in str(r.get("판정", "")) or "멈춘" in str(r.get("판정", "")):
                    살펴볼.append(c)
        도구.append({"이름": "사람움직임", "끝코드": 0, "요약": f"사람 컷 {len(사람컷)} · 살펴볼 {len(살펴볼)}(0.12 아래 · 굳음 · 극접사 · 못 잼)"})
        if 최종본일 is not None:
            최종본받기(최종본일, 출력, 최종, 표, 순서, 숫자, 살펴볼, 컷목록, 편항목, 도구, 못함)
        if 모션색켬:
            모션색값 = 모션색받기(모션색일, 모션색탈, 출력, 표, 순서, 카본입력["최종"], 숫자, 살펴볼, 도구, 못함)
        if 귀일 is not None:
            귀상태 = 귀받기(*귀일, 출력, 도구, 못함)
        직시청값 = 직시청받기(o.직시청, 출력, 표, 순서, 카본입력["최종"], 숫자, 살펴볼, 도구, 못함)

    # ── 쓰기 ──
    if o.관문 == "굽기전" and 검수폴더 is not None:   # 관문결과검사(내기 도구)가 이 파일만 읽어 낼 1_시작과 견준다 — 결과.json과 함께 올라간다(.gitignore는 판/만 뺀다)
        (검수폴더 / "그림지문.json").write_text(json.dumps({"도구": "tools/영상관문판.py", "컷": 그림지문표}, ensure_ascii=False, indent=1), encoding="utf-8")
    (출력 / "숫자.json").write_text(json.dumps({"관문": o.관문, "컷표": str(컷표), "최종": str(최종) if 최종 else "", "문턱": {"겹침": 겹침문턱, "밝기": 밝기문턱, "붉푸": 붉푸문턱, "사람": 굳음},
                                               "튐": 튐, "겹침": 겹침, "연속성_편": 편항목, "컷": 숫자}, ensure_ascii=False, indent=1), encoding="utf-8")
    if 그림문["막힘"]:
        막힌 = 그림문["막힘"]
        못함.append(f"판 그림 {len(막힌)}장을 쓰지 않음: git 작업 폴더 안인데 무시 규칙에 걸리지 않아 공개 저장소에 올라갈 수 있음(예: {Path(막힌[0]).name}) — "
                  "판은 <편>/검수/<관문>_<YYYYMMDD-HHmm>/판(무시되는 자리)에 짓는다")
    판목록 = {
        "끝코드": 2 if 못함 else 0,
        "관문": o.관문, "편": str(편), "컷표": str(컷표), "최종": str(최종) if 최종 else "",
        "비율": (표.get("편") or {}).get("비율") or "",
        "컷": 컷목록, "기준": 기준목록, "판": 판,
        "숫자": str((출력 / "숫자.json").resolve()),
        "살펴볼움직임": 살펴볼, "도구": 도구, "못함": 못함,
        "메모자리": 메모자리(출력.parent, 출력, 견줌목록, 등급=등급본보기, 관문=o.관문),
    }
    if 카본입력 is not None:   # 마감 — 이번 회차 최종본 지문과 마감귀 상태(마감귀.js 싣기가 옛 귀.json을 싣지 않게, GPT 검수 GC6)
        판목록["최종지문"] = 카본입력["최종"]
        판목록["컷표지문"] = hashlib.sha256(표내용).hexdigest()   # 마감귀.js 싣기가 옛 원고로 잰 귀.json을 싣지 않게(origin-261205-…-close-r2 GA14)
        판목록["마감귀"] = 귀상태
    if 모션색값 is not None:   # 마감 · 모션색연속성을 정상 계측한 회차에만(끈 회차 · 계측 실패는 칸 없이 「도구」 · 「못함」에만)
        판목록["모션색"] = 모션색값
    if 직시청값 is not None:
        판목록["직시청"] = 직시청값
    if 견줌목록:   # 견줌이 실린 회차에만 — 없어도 되는 칸이다
        판목록["견줌"] = 견줌목록
    if 등급본보기:   # 등급 본보기가 실린 회차에만 — 없어도 되는 칸이다(창고가 없으면 판이 그 전과 같다)
        판목록["등급본보기"] = 등급본보기
    if 견줌안실음:   # 켠 칸이 있는 회차에만 — 꺼 둔 칸의 까닭(「못함」 · 끝 코드에는 넣지 않는다)
        판목록["견줌안실음"] = 견줌안실음
    try:
        카드모듈경로 = 뿌리 / "tools" / "lib" / "현장주입.py"
        if 카드모듈경로.is_file():
            import importlib.util as _iu
            _sp = _iu.spec_from_file_location("현장주입", str(카드모듈경로))
            _cm = _iu.module_from_spec(_sp)
            _sp.loader.exec_module(_cm)
            관문단계 = ["굽기전검수", "시드림", "시댄스"] if o.관문 == "굽기전" else ["마감검수", "받은뒤검수"]
            현장주의 = _cm.줄목록(단계=관문단계, 도구=["영상관문판.py"], 최대=5, 뿌리=뿌리)
            if 현장주의:
                판목록["현장주의"] = 현장주의
    except Exception:
        pass
    if 카본입력 is not None:
        마지막 = 최종.stat()
        if (영상상태.st_size, 영상상태.st_mtime_ns, 영상상태.st_ino) != (마지막.st_size, 마지막.st_mtime_ns, 마지막.st_ino) or 컷표.read_bytes() != 표내용:
            print("판을 만드는 동안 최종 영상이나 컷표가 바뀌었습니다. 새 출력 위치에서 판을 다시 만드세요.", file=sys.stderr)
            return 1
        카본입력["판배치"] = [있는컷[i:i + 판칸] for i in range(0, len(있는컷), 판칸)]
        카본입력["그림순서"] = [*판["전체"], 판["끝"]]
        판목록["카본입력"] = 카본입력
    (출력 / "판목록.json").write_text(json.dumps(판목록, ensure_ascii=False, indent=1), encoding="utf-8")
    그림수 = sum(len(c["그림"]) for c in 컷목록) + len(기준목록) + len(판["전체"]) + len(판["장면"]) + len(판["얼굴"]) + (1 if 판["끝"] else 0)
    print(f"판목록 {출력 / '판목록.json'}")
    print(f"{time.monotonic() - 시작시각:.0f}초 · 컷 {len(컷목록)} · 판 {그림수}장 · 튐 {len(튐)} · 겹침 {len(겹침)} · 살펴볼 움직임 {len(살펴볼)} · " + " · ".join(f"{d['이름']} {d['요약']}" for d in 도구))
    for m in 못함:
        print(f"  못함: {m}")
    for m in 견줌화면:
        print(m)
    return 판목록["끝코드"]


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
