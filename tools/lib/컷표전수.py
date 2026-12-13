"""컷표읽기의 전수 회귀 검사. 동일한 번호의 입력과 판정 순서는 실행 위치나 병렬 수와 무관하다."""
import copy
import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor


def 길들(o, 길=()):
    if isinstance(o, (list, dict)):
        for x, v in (o.items() if isinstance(o, dict) else enumerate(o)):
            yield 길 + (x,)
            yield from 길들(v, 길 + (x,))


def 검사(틀, m, 번호, 나눔):
    k = m.컷표읽기()
    나쁜값 = [None, [], {}, 0, False, True, "", "글", ["글"], [None], {"k": "글"}, float("nan")]
    판 = {"id": "C1", "폴더": "001_C1"}
    for i, 길 in enumerate(길들(틀)):
        if i % 나눔 != 번호:
            continue
        for j, v in enumerate(나쁜값):
            s = copy.deepcopy(틀)
            o = s
            for x in 길[:-1]:
                o = o[x]
            # 칸 정리 중 잘못된 목록이나 객체가 바뀌더라도 다음 입력은 원래 값으로 시작한다.
            o[길[-1]] = copy.deepcopy(v)
            n = i * len(나쁜값) + j
            # 모든 입력에서 끝까지 돈다. 예외 위치도 작업을 나누기 전과 같은 순서로 돌려준다.
            try:
                r = m.결과()
                m.표검사(m.장면실내채움(s), r, m.기본항목)
                대조 = None
                뼈대 = k.뼈대검사(s)
                if not 뼈대:
                    정보 = m.판정보(판, s)
                    컷들 = 정보["컷들"] or ["C1"]
                    대조 = [정보, m.빛대조(s, 컷들, "LIGHT: warm"),
                          m.시늉대조(s, 컷들, "ACTION: she mimes eating with an empty hand.")]
                raw = json.dumps([길, v, r.항목들, 뼈대, 대조], ensure_ascii=False, sort_keys=True)
                yield n, hashlib.sha256(raw.encode()).digest(), None
            except Exception as e:
                yield n, b"", [".".join(map(str, 길)), repr(v), type(e).__name__, str(e)[:70]]


def 묶음(번호, 나눔):
    도구 = Path(__file__).resolve().parents[1]
    spec = importlib.util.spec_from_file_location("m", 도구 / "컷연속성검사.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    파일 = 도구.parent / "docs/마케팅/제작양식/영상양식/컷표_틀.json"
    틀 = json.loads(파일.read_text(encoding="utf-8"))
    틀["편"]["만든날"] = "2026-11-20"
    return list(검사(틀, m, 번호, 나눔))


def 전수(나눔):
    if 나눔 == 1:
        rows = 묶음(0, 1)
    else:
        with ProcessPoolExecutor(max_workers=나눔) as pool:
            rows = sorted(r for chunk in pool.map(묶음, range(나눔), [나눔] * 나눔) for r in chunk)
    h = hashlib.sha256()
    죽음 = []
    for i, (n, digest, error) in enumerate(rows):
        if n != i:
            raise RuntimeError("전수 검사 번호 누락 또는 중복")
        if error:
            죽음.append(error)
        h.update(digest)
    return {"돌림": len(rows), "죽음수": len(죽음), "죽음": 죽음[:25], "지문": h.hexdigest()}


if __name__ == "__main__":
    print(json.dumps(전수(8 if sys.argv[1:] == ["--나눔"] else 1), ensure_ascii=False))
