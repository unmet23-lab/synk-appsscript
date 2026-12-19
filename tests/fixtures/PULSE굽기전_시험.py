# PULSE 손님 편의 굽기 전 대조를 계정 · 크레딧 없이 시험한다(2026-12-19, tests/PULSE굽기전.test.mjs가 부른다).
#   python -I -X utf8 PULSE굽기전_시험.py 뽑기                        stdin의 {이름: 지시문 글}(JSON)을 손님승인.지시문뽑기로 읽어 낸다.
#   python -I -X utf8 PULSE굽기전_시험.py 잇달아 <크레딧|드리미나|해피완> <꾸러미>
#       굽기전()을 지난 뒤 stdin에서 판 이름을 한 줄씩 받아 그 도구의 진짜 내기 함수를 돌리고, 한 줄에 하나씩 {판, 냄, 올림, 그림(보낸 그림의 지문), 글, 오류}를 낸다. 끝나면 {끝}(실패로 끝낼 까닭).
#       「C2 멈춰」면 첨부를 올리기 바로 앞에서(크레딧은 내기 바로 앞에서) {올리는중}을 내고 한 줄을 기다린다 — 그사이 바뀐 것을 본다.
#   python -I -X utf8 PULSE굽기전_시험.py 끝까지 <크레딧|드리미나|해피완> <집 폴더> <그 도구의 인자…>
#       그 도구의 진짜 main()을 --실행으로 돌린다. 굽기전()을 지나면 {준비}를 내고 한 줄을 기다린다. 끝 코드는 main()의 것이고, {냈다: 낸 판 수, 올림: [첨부를 올린 캔버스]}를 낸다.
#   python -I -X utf8 PULSE굽기전_시험.py 답 <편>                       stdin의 [{끝코드, 답, …}]마다 노드가 그렇게 답했다고 치고 손님승인.대조가 낸 줄을 낸다.
#   python -I -X utf8 PULSE굽기전_시험.py 사이 <꾸러미>                  대조하는 사이 지시문이 바뀐 것, 프리비즈 판의 지문, 못 낸 판을 뺀 목록, 굳힌 사본, 검사를 지나지 않은 판을 본다.
#   python -I -X utf8 PULSE굽기전_시험.py 꾸러미답 <편>                  꾸러미만들기가 검사기의 답을 어떻게 읽는지, 임시 폴더를 어디에 두는지 본다.
#       바깥으로 나가는 함수(힉스필드 hf · 드리미나 cli · 해피완 올리기와 POST)는 모두 가짜다. 손님 승인 대조(node)만 진짜로 돈다.
import hashlib, importlib.util, json, os, sys, tempfile
from pathlib import Path

뿌리 = Path(__file__).resolve().parents[2]
지문 = lambda 자리: hashlib.sha256(Path(자리).read_bytes()).hexdigest()
내기폴더 = 뿌리 / "docs" / "마케팅" / "PULSE_포트폴리오_제작준비_20261012" / "시댄스무제한"


def 불러오기(이름):
    spec = importlib.util.spec_from_file_location(이름, str(뿌리 / "tools" / "lib" / f"{이름}.py"))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


def 자리(*편들):
    """편 폴더의 길마다 손님 편의 자리로 맞는가 → [bool]. Node의 편열기와 나란히 견준다."""
    m = 불러오기("손님승인"); print(json.dumps([not m.자리탈(os.path.join(p, "컷표.json")) for p in 편들]))


def 뽑기():
    sys.path.insert(0, str(뿌리 / "tools"))
    import 컷연속성검사
    m = 불러오기("손님승인")
    print(json.dumps({k: m.지시문뽑기(컷연속성검사, v) for k, v in json.load(sys.stdin).items()}, ensure_ascii=False))


def 답(편):
    m = 불러오기("손님승인"); 나옴 = []

    class 가짜:
        SubprocessError = RuntimeError; DEVNULL = CREATE_NO_WINDOW = 0

        @staticmethod
        def run(명령, **k):
            if "--판" in 명령: 자리들.append(str(Path(명령[명령.index("--판") + 1]).resolve().parent.parent) == str(Path(편).resolve()))
            return type("r", (), dict(stdout=지금["글"], returncode=지금["끝코드"]))
    m.subprocess = 가짜; 자리들 = []
    for x in json.load(sys.stdin):
        지금 = dict(글=x["답"] if isinstance(x["답"], str) else json.dumps(x["답"], ensure_ascii=False), 끝코드=x["끝코드"])
        나옴.append(m.대조(편, {"판들": []} if x.get("낼것") else None, 서버없으면주의=bool(x.get("봐줌"))))
    assert 자리들 and all(자리들), "손님 글이 든 임시 파일이 편 폴더 밖에 있다"
    print(json.dumps(나옴 + [m.지금승인(None), m.검사(None, None, {}, [])], ensure_ascii=False))


def 꾸러미답(편):
    sys.path.insert(0, str(뿌리 / "tools"))
    import 꾸러미만들기 as p
    편, 본것 = Path(편).resolve(), []
    걸린 = [{"항목": "틀", "컷": "C1", "등급": "걸림", "글": "빈 칸"}]

    def 답하기(코드, 글):
        def run(명령, **k):
            본것.extend(Path(명령[i + 1]).resolve() for i, x in enumerate(명령) if x in ("--지시문", "--출력"))
            return type("r", (), dict(stdout=글 if isinstance(글, str) else json.dumps(글, ensure_ascii=False), stderr="", returncode=코드))
        p.subprocess = type("가짜", (), dict(run=staticmethod(run)))
        return [x["글"] for x in p.굽기전검사(편 / "컷표.json", 편 / "꾸러미")[1] if x["등급"] == "걸림"]
    확인 = [{**걸린[0], "등급": "확인"}]; 통과 = [{**걸린[0], "등급": "통과"}]
    out = {"좋음": [답하기(0, 통과), 답하기(2, 확인), 답하기(1, 걸린), 답하기(1, 걸린 + 확인)], "나쁨": [답하기(2, []), 답하기(2, 통과), 답하기(0, 확인), 답하기(2, 걸린), 답하기(0, {"가": 1}), 답하기(3, []), 답하기(0, 걸린), 답하기(1, []), 답하기(0, [{"등급": "모름"}]), 답하기(0, "")]}
    본것.clear()
    답하기(0, []); 바깥 = [x for x in 본것 if 편 not in x.parents]; 본것.clear()
    try: p.main([str(편), "--json"])
    except SystemExit: pass
    out["임시"] = {"자사는 밖": len(바깥), "손님": [str(x.relative_to(편)) for x in 본것], "남음": [str(x) for x in 본것 if x.exists()]}
    print("\n" + json.dumps(out, ensure_ascii=False))


def 사이(pack):
    sys.path[:0] = [str(뿌리 / "tools"), str(내기폴더)]
    import 크레딧내기 as c
    pack = os.path.abspath(pack); 판들 = c.boards(pack); 글자리 = Path(pack, 판들[0]["폴더"], "지시문.txt"); 원본 = 글자리.read_bytes(); out = {}
    m = c.손님승인(); 진짜 = m.검사; 그림자리 = 글자리.with_name("1_시작.png"); 원그림 = 그림자리.read_bytes()

    def 돌려(판, 대조때, 나중):
        """대조하는 동안만 파일을 바꿔 두고 굽기전()을 돌린다 → 멈춘 까닭"""
        def 끼어든(*a, **k):
            글자리.write_bytes(대조때); 그림자리.write_bytes(b"other"); 줄 = 진짜(*a, **k); 글자리.write_bytes(나중); 그림자리.write_bytes(원그림); return 줄
        m.검사 = 끼어든
        try: c.굽기전([(pack, b) for b in 판], "모두: 시험")
        except SystemExit as e: return str(e)
        finally: m.검사 = 진짜

    def 막힌까닭(할일):
        try: 할일()
        except RuntimeError as e: return str(e)
    # 대조가 보는 것은 검사 때 읽은 글과 그림이다 — 그사이 바뀌어도 견준 것은 그대로이고, 바뀐 채면 내기 직전에 막힌다
    out["사이"] = [돌려(판들, b"DIALOGUE: \"x\"", 원본), 막힌까닭(lambda: c.검사한그대로(pack, 판들[0], c.판소스(pack, 판들[0]))), 돌려(판들, 원본, 원본 + b"\n") or ("바뀐 글은 내지 않음" if 막힌까닭(lambda: c.굳힌사본(pack, 판들[0]).__enter__()) else "냈다")]
    나쁜글 = 원본 + "\nVOICE: warm off-screen narrator\nDIALOGUE: \"승인하지 않은 말\" (0.5-2.0s)".encode("utf-8")
    글자리.write_bytes(나쁜글); out["돌아온글"] = 돌려(판들[:1], 원본, 나쁜글); out["걸린판"] = 막힌까닭(lambda: c.굳힌사본(pack, 판들[0]).__enter__()); 글자리.write_bytes(원본)
    # 승인이 바뀌면 앞 승인과 견준 다른 판의 기록도 쓰지 않는다
    승인 = Path(pack).parent / "손님승인.json"; 승인글 = 승인.read_bytes(); c.굽기전([(pack, 판들[0])], "모두: 시험"); 승인.write_bytes(승인글 + b"\n"); c.굽기전([(pack, 판들[1])], "모두: 시험")
    out["새승인"] = 막힌까닭(lambda: c.굳힌사본(pack, 판들[0]).__enter__()); 승인.write_bytes(승인글)
    # 이번에 내지 않는 같은 꾸러미의 대안 판도 넘긴다
    import shutil, 컷연속성검사
    순서 = Path(pack, "_순서.json"); 순서글 = 순서.read_bytes(); c4 = next(b for b in 판들 if b["id"] == "C4"); 대안 = Path(pack, "005_C4b"); shutil.copytree(Path(pack, c4["폴더"]), 대안)
    (대안 / "지시문.txt").write_text("DIALOGUE: \"두 그릇이 되었습니다.\" (0.5-2.0s)", encoding="utf-8"); 순서.write_text(json.dumps([*json.loads(순서글), {**c4, "id": "C4b", "폴더": "005_C4b", "컷": ["C4"]}], ensure_ascii=False), encoding="utf-8")
    표 = json.loads((Path(pack).parent / "컷표.json").read_text(encoding="utf-8")); 넘긴 = m.판글(컷연속성검사, 표, [(c4, "", os.path.join(pack, c4["폴더"]))], Path(pack).parent)
    out["다른대안"] = [[x["판"], x["컷들"], x["발화"]] for x in 넘긴["다른대안"]]; 순서.write_bytes(순서글); shutil.rmtree(대안)
    프리 = {**판들[0], "id": "pv1-01"}; c.굽기전([(pack, 프리)], "모두: 시험"); 글자리.write_bytes(원본 + b"\n")
    try: c.검사한그대로(pack, 프리, c.판소스(pack, 프리)); out["프리비즈"] = None
    except RuntimeError as e: out["프리비즈"] = str(e)
    글자리.write_bytes(원본)
    # 검사한 뒤 원본이 바뀌었다 돌아와도 나가는 것은 검사한 바이트다. 검사하지 않은 판 · 꾸러미는 내지 않는다
    c.CHECKED_SOURCE.clear(); c.굽기전([(pack, 판들[0])], "모두: 시험")
    with c.굳힌사본(pack, 판들[0]) as (사본, _):
        글자리.write_bytes(b"later"); 그림자리.write_bytes(b"later"); out["사본"] = [Path(사본, 판들[0]["폴더"], "지시문.txt").read_bytes() == 원본, Path(사본, 판들[0]["폴더"], "1_시작.png").read_bytes() == 원그림, Path(사본).parent == Path(pack).parent]
        글자리.write_bytes(원본); 그림자리.write_bytes(원그림)
    out["사본"].append(Path(사본).exists())
    out["안본판"] = 막힌까닭(lambda: c.검사한그대로(pack, 판들[1], c.판소스(pack, 판들[1]))); c.손님표.clear(); out["안본꾸러미"] = 막힌까닭(lambda: c.손님확인(pack))
    읽는 = c.판읽기; c.CHECKED_SOURCE.clear(); c.판읽기 = None   # 검사하지 않은 손님 판은 파일을 읽기도 전에 멈춘다
    out["안본사본"] = 막힌까닭(lambda: c.굳힌사본(pack, 판들[0]).__enter__()); c.판읽기 = 읽는
    import 해피완내기 as h
    h.판소스 = None
    try: h.verify({"pack": pack, "board": 판들[0]}, None)
    except h.ToolError as e: out["안본해피완"] = str(e)
    # 파일 목록이 없는 판도 그때 읽은 이름과 지문으로 견준다 — 판 폴더를 다시 열지 않는다
    out["넘긴지문"] = m.판글(컷연속성검사, 표, [({k: v for k, v in c4.items() if k != "파일"}, "", os.path.join(pack, "없는폴더"), {"지시문.txt": "", "1_시작.png": "그때 읽은 지문"})], Path(pack).parent)["판들"][0]["시작지문"]
    # 같은 이름으로 설정이 다른 줄이 둘이면 뒤 줄만 견주고 앞 줄을 내지 않는다
    try: c.굽기전([(pack, 판들[0]), (pack, {**판들[0], "소리만": True})], "모두: 시험"); out["두줄"] = None
    except SystemExit as e: out["두줄"] = str(e)
    두번 = [{"id": "C1"}, {"id": "C1"}, {"id": "C2"}, {"id": "말", "소리만": True}]
    out["잰판"] = [c.잰판들(두번, x) for x in ((), ("C1",), ("C1", "C1"), ("C2",))]
    print(json.dumps(out, ensure_ascii=False))


class 막힌subprocess:
    CalledProcessError = TimeoutExpired = RuntimeError

    @staticmethod
    def run(*a, **k):
        raise AssertionError(f"시험에서 바깥 프로그램을 부르려 했다: {a[:1]}")


def 끝까지(도구, 집, *인자):
    sys.path[:0] = [str(뿌리 / "tools"), str(내기폴더)]
    if 도구 == "드리미나": os.environ["USERPROFILE" if os.name == "nt" else "HOME"] = 집
    낸, 올린 = [], []
    import 크레딧내기 as c
    m, argv = c, [*인자, "--걸림무시", "모두: 시험 — 손님승인만 본다", "--실행"]
    c.LEDGER = os.path.join(집, "_크레딧내기.json")

    class 가짜돌림:
        CalledProcessError = TimeoutExpired = RuntimeError

        @staticmethod
        def run(명령, **k):
            assert 명령[0] == "curl", 명령[:1]
            Path(명령[명령.index("-o") + 1]).write_bytes(b"new")
    c.subprocess = 가짜돌림
    if 도구 == "크레딧":
        칸 = {"--start-image": "start_image", "--end-image": "end_image", "--image-references": "image", "--audio-references": "audio"}

        def 가짜hf(acct, *args):
            if args[:2] == ("generate", "cost"): return {"credits": 1}
            if args[:2] == ("account", "status"): return {"email": "시험", "credits": 1000}
            if args[:2] == ("generate", "create"): 낸.append([칸[x] for x in args if x in 칸]); return [f"job-{len(낸)}"]
            if args[:2] == ("generate", "get"): return {"params": {"medias": [{"role": x} for x in 낸[int(args[2][4:]) - 1]]}}
            if args[:2] == ("generate", "wait"): return {"status": "completed", "result_url": "https://시험/영상", "created_at": "2026-12-19T00:00:00Z"}
            raise AssertionError(args[:2])
        c.hf = 가짜hf
    elif 도구 == "드리미나":
        import 드리미나내기 as m

        def 가짜cli(*args, **옵션):
            if args[:2] == ("auth", "account"): return {"data": {"availableCredits": "100000"}}
            if args[:2] == ("resource", "upload"): 올린.append(args[args.index("--project-id") + 1]); return {"data": {"resourceId": "image-1"}}
            if args[:3] == ("node", "create", "video"): 낸.append(1); return {"ok": False, "error": "시험", "data": {}}
            raise AssertionError(args[:2])
        m.cli = 가짜cli
    else:
        import 해피완내기 as m
        m.load_key = lambda 파일: "TEST-KEY"
        m.upload_references = lambda plan, key: ["https://시험/" + str(i) for i in range(plan["images"])]
        m.job_urls = lambda answer: ("상태", "응답")
        m.send_json = lambda *a, **k: 낸.append(1) or {"request_id": f"r-{len(낸)}"}
        m.wait_for_result = lambda *a: b"new"
    진짜 = m.굽기전

    def 굽기전(*a):
        r = 진짜(*a); print("\n" + json.dumps({"준비": True}, ensure_ascii=False), file=sys.__stdout__, flush=True); sys.stdin.readline(); return r
    m.굽기전, m.첫판계획, m.받은뒤 = 굽기전, lambda pack, out, 판들, *a: (판들, None), lambda *a: None
    sys.argv = [도구, *argv]
    try: 코드 = m.main()
    finally: print("\n" + json.dumps({"냈다": len(낸), "올림": 올린}, ensure_ascii=False), flush=True)
    sys.exit(코드)


def 잇달아(도구, pack):
    sys.path[:0] = [str(뿌리 / "tools"), str(내기폴더)]
    임시 = tempfile.mkdtemp(prefix="synk-pulse-bake-")
    os.environ["USERPROFILE" if os.name == "nt" else "HOME"] = 임시 if 도구 == "드리미나" else os.environ.get("USERPROFILE" if os.name == "nt" else "HOME", "")
    낸, 올림, 멈춰, 그림들 = [], [], [], []

    def 쉼():
        if 멈춰: print("\n" + json.dumps({"올리는중": 멈춰.pop()}, ensure_ascii=False), flush=True); sys.stdin.readline()

    def 올렸다():
        올림.append(1); 쉼()
    import 크레딧내기
    크레딧내기.subprocess = 막힌subprocess
    크레딧내기.LEDGER = os.path.join(임시, "_크레딧내기.json")
    pack = os.path.abspath(pack); out = os.path.join(os.path.dirname(pack), "받음")
    판들 = {b["id"]: b for b in 크레딧내기.boards(pack)}
    if 도구 == "크레딧":
        def 가짜hf(acct, *args):
            if args[:2] == ("generate", "create"): 낸.append(args[args.index("--prompt") + 1]); 그림들.append(지문(args[args.index("--start-image") + 1])); return ["job-1"]
            if args[:2] == ("generate", "get"): return {"status": "failed", "params": {}}
            if args[:2] == ("generate", "wait"): return {"status": "failed", "created_at": "2026-12-19T00:00:00Z"}
            raise AssertionError(args[:2])
        크레딧내기.hf = 가짜hf
        크레딧내기.굽기전([(pack, b) for b in 판들.values()], "모두: 시험 — 손님승인만 본다")
        확인 = 크레딧내기.손님확인; 크레딧내기.손님확인 = lambda p: (확인(p), 쉼())
        내기 = lambda 판: 크레딧내기.run_one("시험", pack, out, 판들[판], 10)
    elif 도구 == "드리미나":
        import 드리미나내기
        드리미나내기.subprocess = 막힌subprocess
        드리미나내기.PROJECT = "시험"

        def 가짜cli(*args, **옵션):
            if args[:2] == ("resource", "upload"): 올렸다(); 그림들.append(지문(args[args.index("--file") + 1])); return {"data": {"resourceId": "image-1"}}
            if args[:3] == ("node", "create", "video"): 낸.append(args[args.index("--prompt") + 1]); return {"ok": False, "error": "시험", "data": {}}
            raise AssertionError(args[:2])
        드리미나내기.cli = 가짜cli
        드리미나내기.굽기전([(pack, b) for b in 판들.values()], "모두: 시험 — 손님승인만 본다")
        내기 = lambda 판: 드리미나내기.run_one(pack, 임시, 판들[판])
    else:
        import 해피완내기 as h

        def 가짜올리기(plan, key):
            올렸다(); 그림들.extend(지문(p) for p, _ in plan["refs"]); return ["https://시험/" + str(i) for i in range(plan["images"])]
        h.upload_references = 가짜올리기
        h.job_urls = lambda answer: ("상태", "응답")

        def 가짜보내기(방식, 주소, 열쇠, 몸, timeout=None):
            낸.append(몸["prompt"]); return {"request_id": "r-1"}
        h.send_json = 가짜보내기
        args = h.arguments([pack, "--걸림무시", "모두: 시험 — 손님승인만 본다"])
        out, 계획들, _ = h.select_plans(args)
        h.굽기전([(p["pack"], {**p["board"], "소리": p["fields"]["audio"]}) for p in 계획들], args.걸림무시, args.컷표)
        for p in 계획들: p["reasons"] = {}
        계획 = {p["board"]["id"]: p for p in 계획들}; 장부 = h.Ledger(Path(임시))
        내기 = lambda 판: h.submit(계획[판], 장부, args, "TEST-KEY")
    print(json.dumps({"준비": sorted(판들)}, ensure_ascii=False), flush=True)
    for 줄 in sys.stdin:
        판, _, 더 = 줄.strip().partition(" "); 앞, 앞올림, 앞그림 = len(낸), len(올림), len(그림들); 멈춰[:] = [판] if 더 else []
        if not 판: break
        try: 내기(판); 오류 = None
        except Exception as e: 오류 = f"{type(e).__name__}: {e}"   # noqa: BLE001
        print("\n" + json.dumps({"판": 판, "냄": len(낸) - 앞, "올림": len(올림) - 앞올림, "그림": 그림들[앞그림:], "글": "".join(낸[앞:]), "오류": 오류}, ensure_ascii=False), flush=True)
    import shutil
    shutil.rmtree(임시, ignore_errors=True)
    try: 크레딧내기.멈춤끝(); 끝 = None
    except SystemExit as e: 끝 = str(e)
    print("\n" + json.dumps({"끝": 끝}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    if "--실행" in sys.argv: raise SystemExit("이 시험 스크립트는 --실행을 받지 않는다(실제 크레딧이 나가는 길).")
    {"자리": 자리, "뽑기": 뽑기, "잇달아": 잇달아, "끝까지": 끝까지, "답": 답, "사이": 사이, "꾸러미답": 꾸러미답}[sys.argv[1]](*sys.argv[2:])
