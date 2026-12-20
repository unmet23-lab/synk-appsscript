"""컷 연속성 검사 규칙과 기존 단일 모듈을 연결한다."""

from copy import deepcopy
from importlib import import_module
from pathlib import Path
from types import FunctionType

_도구폴더 = Path(__file__).resolve().parents[2]


def 내보내기(대상):
    """기존 호출자가 바꾼 규칙과 캐시를 내부 호출도 같은 이름으로 읽게 한다.

    단순 import로 옮기면 함수는 정의된 모듈의 전역을 계속 읽는다. 코드 객체는
    공유하되 함수의 전역은 진입점에 묶는다. spec_from_file_location으로 여러 번
    읽어도 각 사본의 사전, 집합, 캐시와 대체 함수가 서로 섞이지 않는다.
    """
    모듈들 = (
        "prompt_words", "acting", "sheet", "visual_rules", "camera", "transitions",
        "rhythm", "dialogue", "review", "images", "storyboard", "media",
    )
    노출한이름 = set()
    for 모듈명 in 모듈들:
        모듈 = import_module("." + 모듈명, __name__)
        for 이름, 값 in vars(모듈).items():
            if 이름.startswith("__") or 이름 in 노출한이름:
                continue
            if isinstance(값, FunctionType):
                if 값.__module__ != 모듈.__name__:
                    continue
                함수 = FunctionType(값.__code__, 대상, 이름, 값.__defaults__, 값.__closure__)
                함수.__kwdefaults__ = 값.__kwdefaults__
                값 = 함수
            elif isinstance(값, (dict, set, list)) or type(값) is object:
                값 = deepcopy(값)
            대상[이름] = 값
            노출한이름.add(이름)
