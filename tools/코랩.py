"""구글 코랩 통합 실행기. PC에서 작업을 준비해 드라이브에 놓고, 코랩에서 돌린 결과를 확인해 가져온다.

왜 있나:
  한국 계정은 아직 무료 T4만 된다. 지금은 T4로 쓰고, 유료 GPU가 열리면 --gpu만 바꿔 같은 흐름으로 쓴다.
  유료 GPU가 닫혔거나 남은 단위가 모자라면 기다리거나 결제하지 않고 끝 코드 2(FALLBACK_LOCAL)로 돌아온다.

사용:
  python -X utf8 tools/코랩.py 열렸나 [--응답파일 ccu.txt | --응답 '<글>' | --표준입력 | --초기화] [--json]
  python -X utf8 tools/코랩.py 상태 [--보관 auto|drive|hf] [--hf레포 owner/name] [--json]
  python -X utf8 tools/코랩.py 설정 [--보관 drive|hf] [--hf레포 owner/name] [--초기화] [--json]
         (작업을 주고받을 곳. hf는 허깅페이스 비공개 저장소라 코랩에서 드라이브 연결 팝업이 뜨지 않는다. 기본 drive)
  python -X utf8 tools/코랩.py 준비 라디오 <wav…> [--브리프 f] [--용어사전 f] [--챕터 f] [--대본 f…] [--언어 ko] [--정렬] --공개안전확인
  python -X utf8 tools/코랩.py 준비 후반공방 <영상|프레임폴더…> [--작업 mask,color_grade,rife_blur,upscale_seedvr2]
         [--대상 face|skin_hand|person] [--프롬프트 글] [--노출 0.25] [--흐림 18] [--보간 24fps_shutter_blur|30fps|60fps] --공개안전확인
  python -X utf8 tools/코랩.py 준비 자동검수 <영상…> [--참조얼굴 f] [--대본 f] [--컷초 3.9,5.87] [--종류 말|노래] --공개안전확인
  python -X utf8 tools/코랩.py 준비 패턴분석 [--모드 pattern_analysis|finetune_prepare|finetune_unsloth] [--저장소 루트]
         [--수집파일 f… --공개안전확인] [--최근일수 90] [--대상모델 qwen3-4b|qwen3-8b|qwen3-14b]
         (준비는 모두 [--gpu auto|t4|l4|a100|h100|g4] [--노트북갱신] [--보관 auto|drive|hf] [--hf레포 owner/name] [--json])
         (--보관 hf면 노트북과 작업을 비공개 허깅페이스 저장소에 올린다. 코랩에서는 00_synk_colab_all.ipynb 하나만 돌리면 된다)
         드라이브에 이미 있는 노트북은 고쳐 두었을 수 있어 덮지 않는다. 새 판으로 바꿀 때만 --노트북갱신을 붙인다
  python -X utf8 tools/코랩.py 회수 <작업폴더|job_id> --받을곳 <폴더> [--덮어쓰기] [--검증만] [--json]
  python -X utf8 tools/코랩.py 노트북빌드 [--검증만] [--드라이브복사]
  python -X utf8 tools/코랩.py 노트북동기화 [--보관 auto|drive|hf] [--hf레포 owner/name] [--json]
         (drive면 드라이브의 네 작업 노트북을 STORAGE = "drive"로 맞춰 새 판으로 덮는다. hf면 통합 노트북까지 다섯 개를
          STORAGE = "hf"와 고른 저장소로 맞춰 허깅페이스 저장소에 올린다. auto나 생략은 설정을 따르고, 결과 글에 실제로 올린 곳을 적는다)
  python -X utf8 tools/코랩.py 오리진반영 <job_id|회수폴더> [--출력 폴더] [--실행] [--덮어쓰기]
  python -X utf8 tools/코랩.py 라디오준비 <회차폴더> [--gpu auto] [--정렬 --대본 f…] --공개안전확인 [--노트북갱신]
  python -X utf8 tools/코랩.py 라디오적용 <회차폴더> <job_id|회수폴더> [--실행] [--덮어쓰기]
  python -X utf8 tools/코랩.py 편준비 <편폴더> (--검수|--후반) [--영상 f…] [--참조얼굴 f] [--대본 f] [--종류 말|노래] [--언어 ko]
         [--대상 person] [--노출 0.25] [--흐림 18] [--보간 24fps_shutter_blur] [--컷표적용] [--gpu auto] --공개안전확인 [--노트북갱신]
         (--영상을 생략해 최종.mp4가 골렸을 때만 컷표.json을 기본 적용한다. 게시본이나 직접 고른 영상이 같은 타이밍이면 --컷표적용을 붙인다)
  python -X utf8 tools/코랩.py 검수적용 <편폴더> <job_id|회수폴더> [--실행] [--덮어쓰기]
         (적용하는 세 명령은 --실행이 없으면 아무것도 쓰지 않고 미리 보기만 한다. 모두 [--json])
         (회수, 오리진반영, 라디오적용, 검수적용은 [--보관 auto|drive|hf] [--hf레포 owner/name]을 받는다. job_id가 드라이브에 없으면
          보관 설정이 hf나 auto일 때 허깅페이스 저장소에서 받아 같은 해시 검증을 거친다)
  python -X utf8 tools/코랩.py 원격 상태|도구목록|실행 [<py|ipynb>] [--gpu t4] [--시간 3600] [--토큰파일 f] [--공개안전확인] [--hf토큰전달] [--백그라운드]
         (원격 실행은 짧은 코드용이다. 드라이브 노트북은 연결 때 사람이 승인해야 해서 코랩 화면에서 돌린다.
          셀은 기본으로 그대로(동기로) 돈다. --백그라운드는 몇 분씩 걸리는 셀을 커널 안 스레드와 짧은 폴링으로 돌린다
          (그 셀에서는 signal.signal과 display() 출력을 쓰지 않는다).
          --hf토큰전달은 SYNK_COLAB_HF_TOKEN이나 로그인한 허깅페이스 토큰을 첫 실행 요청에 한 번 실어 원격 런타임 메모리에서만 쓰고,
          성공·실패와 무관하게 끝(finally)에서 지운 뒤 런타임도 지운다. 결과·기록·오류 글에는 토큰을 가려 남기지 않는다.
          계정 전체 토큰 대신 그 비공개 Dataset 하나만 읽고 쓸 수 있는 Fine-grained 토큰을 쓰기를 권한다.
          그러면 STORAGE = "hf"인 노트북을 팝업 없이 원격으로 돌릴 수 있다. ipynb의 HF_REPO_ID는 지금 설정한 저장소로 맞춰 보낸다.
          SYNK_COLAB_HF_MODEL_TOKEN이나 HF_MODEL_TOKEN이 있으면 모델 내려받기용 HF_MODEL_TOKEN도 같은 방식으로 넣고 지운다)
  python -X utf8 tools/코랩.py 원격 로그인 [--계정 <별명> | --계정목록 <a,b,c,d>] [--같은계정허용] [--클라이언트 <json>] [--브라우저안열기] [--시간 300]
  python -X utf8 tools/코랩.py 원격 상태 [--계정 <별명>] [--클라이언트 <json>] [--오프라인]     (저장한 OAuth 토큰 상태와 구독 등급)
  python -X utf8 tools/코랩.py 원격 구독 [--계정 <별명>] | 원격 로그아웃 [--계정 <별명>] [--원격폐기] | 원격 계정선택 <별명>
         (로그인은 처음 한 번만 한다. 그 뒤 원격 명령은 토큰을 저절로 갱신한다. 로그아웃은 이 PC의 토큰 파일만 지운다.
          업무 백업과 같이 쓰는 공용 클라이언트는 --원격폐기를 막는다.
          --계정을 주면 구글 계정마다 따로 저장한다. 별명과 순서는 상태 폴더에만 두고, 같은 구글 계정을 다른 별명으로 또 고르면 막는다.
          이름 있는 계정이 있으면 원격 상태는 모든 계정을 한 표로 보이고, 계정선택은 활성 계정을 고정하고 한도 대기를 푼다)
  python -X utf8 tools/코랩.py 자동실행 --공개안전확인 [--gpu auto|T4|L4|A100|H100|G4] [--시간 3600] [--hf레포 owner/repo]
         [--작업번호 id1,id2] [--재실행] [--회수] [--받을곳 폴더] [--계정 <별명>] [--토큰파일 f] [--클라이언트 json] [--json]
         (허깅페이스 저장소의 대기 작업을 원격 코랩 GPU에서 통합 노트북으로 돌리고, --회수면 SHA-256 검증을 거쳐 받아 온다.
          대기 작업이 없으면 런타임을 켜지 않는다. --gpu auto는 무료 T4만 고르고 유료 GPU는 직접 적을 때만 쓴다.
          --계정 없이 이름 있는 계정이 있으면 활성 계정부터 쓰다가, 코드를 보내기 전에 한도나 인증으로 막힌 계정만
          한도 대기로 적고 곧바로 다음 계정으로 넘어간다. 코드를 보낸 뒤의 실패는 다른 계정으로 다시 돌리지 않는다)

끝 코드: 0 됨(열렸나는 유료 열림) / 1 실패 / 2 막음(안전 가드, 유료 닫힘, 잔액 모자람)
상태 자리: %LOCALAPPDATA%/synk/코랩/ (시험은 SYNK_COLAB_STATE). 드라이브 자리: SYNK_COLAB_DRIVE_ROOT.
시험: python -X utf8 tests/코랩.test.py   쓰는 법: docs/코랩_자동화_가이드.md
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from colab import build_notebooks, common, hf_storage, integrations, job_specs, oauth, remote_client  # noqa: E402


def _출력(args, 값, 글):
    print(json.dumps(값, ensure_ascii=False, indent=2) if getattr(args, "json", False) else 글)


def _구독글(info):
    if info.get("error"):
        return f"유료 코랩을 확인하지 못했거나 오래됐다: {info['error']} (무료 T4로 본다)"
    머리 = "유료 코랩이 열렸다" if info["paidUnlocked"] else "아직 무료 T4만 된다"
    return f"{머리}. 남은 단위 {info['currentBalance']:g}, 쓸 수 있는 GPU {', '.join(info['eligibleGpus']) or '없음'}"


def 열렸나(args):
    글 = None
    if args.응답파일:
        글 = Path(args.응답파일).read_text(encoding="utf-8-sig")
    elif args.응답 is not None:
        글 = args.응답
    elif args.표준입력:
        글 = sys.stdin.read()
    if args.초기화:                  # 저장본을 지워 다시 확인할 때까지 무료로 본다
        (common.state_dir() / "ccu_snapshot.json").unlink(missing_ok=True)
    if 글 is None:
        info = common.load_ccu_snapshot()
    else:
        info = common.parse_ccu_info(글)
        if not info["ok"]:           # 저장하지 않았으므로 앞으로도 직전 저장본을 쓴다. 안내도 그대로 말한다
            전 = common.load_ccu_snapshot()
            _출력(args, {**info, "saved": False, "kept_snapshot": 전},
                f"응답이 깨져 저장하지 않았습니다(직전 저장본 유지): {info['error']}\n지금 쓰는 저장본: {_구독글(전)}\n무료로 되돌리려면 열렸나 --초기화를 쓴다.")
            return common.EXIT_FAIL
        common.save_ccu_snapshot(info)
    _출력(args, info, _구독글(info))
    return common.EXIT_OK if info["paidUnlocked"] else common.EXIT_BLOCKED


def _만든때(path):
    """작업을 만든 시각(초). 기록에 없거나 깨졌으면 파일 시각을 쓴다."""
    try:
        at = dt.datetime.fromisoformat(common.read_json(path)["created_at"])
        return (at if at.tzinfo else at.replace(tzinfo=common.KST)).timestamp()
    except (ValueError, TypeError, KeyError, OSError):
        try:
            return path.stat().st_mtime
        except OSError:
            return 0.0


def 상태(args):
    info, root = common.load_ccu_snapshot(), common.drive_root()
    jobs = []
    for path in sorted((root / "jobs").glob("*/*/manifest.json"), key=_만든때, reverse=True)[:20]:
        try:
            result = path.with_name("result.json")
            jobs.append({"job_id": path.parent.name, "status": common.read_json(result).get("status") if result.exists() else "waiting"})
        except (ValueError, OSError, AttributeError):
            jobs.append({"job_id": path.parent.name, "status": "unreadable"})
    값 = {"subscription": info, "drive_root": str(root), "drive_ready": root.parent.exists(), "jobs": jobs}
    글 = [_구독글(info), f"드라이브: {root} ({'쓸 수 있음' if 값['drive_ready'] else '드라이브 앱이 꺼져 있음'})"]
    글 += [f"  {j['job_id']}: {j['status']}" for j in jobs] or ["  작업 없음"]
    보관 = getattr(args, "보관", None)
    값["storage"] = common.resolve_storage(보관)
    if 보관 == "auto" or 값["storage"] == "hf":     # 보관 설정이 drive면 허깅페이스에 묻지 않는다(망이 없어도 상태는 늘 된다)
        repo = common.resolve_hf_repo(getattr(args, "hf레포", None))
        값["hf_repo"] = repo
        try:
            값["hf_jobs"] = hf_storage.list_jobs(repo)
            글.append(f"허깅페이스 비공개 저장소: {repo}")
            글 += [f"  {j['job_id']}: {j['status']}" for j in 값["hf_jobs"]] or ["  작업 없음"]
        except Exception as e:              # 토큰이 없거나 망이 끊겨도 상태 명령은 실패하지 않는다
            값["hf_jobs"], 값["hf_error"] = [], hf_storage.describe_error(e)
            글.append(f"허깅페이스 비공개 저장소: {repo} (확인 못 함: {값['hf_error']})")
    _출력(args, 값, "\n".join(글))
    return common.EXIT_OK


def 설정(args):
    if args.초기화 or args.보관 is not None or args.hf레포 is not None:
        common.save_storage_config(args.보관, args.hf레포, reset=args.초기화)
    saved = common.load_storage_config()
    값 = {"ok": True, "storage": common.resolve_storage(None), "hf_repo": common.resolve_hf_repo(None), "saved": saved,
         "config": str(common.state_dir() / "config.json")}
    글 = [f"보관: {값['storage']} ({'허깅페이스 비공개 저장소, 코랩 팝업 없음' if 값['storage'] == 'hf' else '구글 드라이브'})",
         f"허깅페이스 저장소: {값['hf_repo']}", f"설정 파일: {값['config']}"]
    _출력(args, 값, "\n".join(글))
    return common.EXIT_OK


def _보관(args):
    """--보관과 --hf레포를 넘길 키워드. 둘 다 없으면 비워 기존 호출과 똑같이 둔다."""
    kw = {}
    if getattr(args, "보관", None) is not None:
        kw["storage"] = args.보관
    if getattr(args, "hf레포", None) is not None:
        kw["hf_repo"] = args.hf레포
    return kw


def 준비(args):
    보관 = _보관(args)
    if args.일 == "라디오":
        r = job_specs.prepare_radio(args.입력, args.브리프, args.용어사전, args.챕터, args.대본 or (), args.언어, args.정렬, args.공개안전확인, args.gpu, update_notebook=args.노트북갱신, **보관)
    elif args.일 == "후반공방":
        steps = [s.strip() for s in args.작업.split(",") if s.strip()] if args.작업 is not None else None
        r = job_specs.prepare_post(args.입력, steps, args.대상, args.프롬프트, args.노출, args.흐림, args.보간, args.프레임속도, args.공개안전확인, args.gpu,
                                   update_notebook=args.노트북갱신, **보관)
    elif args.일 == "자동검수":
        r = job_specs.prepare_qa(args.입력, args.참조얼굴, args.대본, args.컷초, args.종류, args.언어, args.공개안전확인, args.gpu, update_notebook=args.노트북갱신, **보관)
    else:
        r = job_specs.prepare_pattern(args.모드, args.저장소, args.수집파일 or (), args.최근일수, args.대상모델, args.gpu, args.공개안전확인, update_notebook=args.노트북갱신, **보관)
    return _준비결과(args, r)


def _준비결과(args, r, 덧=()):
    if not r["ok"]:
        까닭 = "고른 단계가 모두 더 큰 GPU에서만 된다" if r["reason"] == "requires_paid_gpu" else f"{args.gpu}를 쓸 수 없다"
        _출력(args, r, f"FALLBACK_LOCAL: {까닭}({r['reason']}). 기다리거나 결제하지 않았다. 로컬로 돌린다.")
        return r["exit_code"]
    plan = r["gpu_plan"]
    if r.get("storage") == "hf":
        글 = [f"준비됨: {r['job_id']} (GPU {plan['gpu']}, 허깅페이스 비공개 저장소 {r['hf_repo']})",
             f"코랩에서 열 노트북: {r['notebook']} (드라이브 연결 없이 대기 작업을 모두 돈다. 보안 비밀 HF_TOKEN이 필요하다)", *덧]
    else:
        글 = [f"준비됨: {r['job_id']} (GPU {plan['gpu']})", f"코랩에서 열 노트북: {r['notebook']}", *덧]
    글 += [f"  미룬 단계: {d['step']} ({d['reason']})" for d in plan["deferred_steps"]]
    if r["notebook_differs"]:
        글.append("  드라이브의 노트북이 새 판과 다르다. 직접 고친 것이면 그대로 쓰고, 새 판으로 바꾸려면 --노트북갱신을 붙이거나 노트북동기화를 돌린다")
    _출력(args, r, "\n".join(글))
    return common.EXIT_OK


def 오리진반영(args):
    r = integrations.reflect_origin(args.작업, args.출력, args.실행, args.덮어쓰기, **_보관(args))
    s = r["summary"]
    글 = [f"{'썼다' if args.실행 else '미리 보기(쓰지 않음)'}: {r['out_dir']}",
         f"  잘된 무리 {len(s['top_clusters'])}개, 반복 흠 {len(s['watch_flaws'])}개, 차트 {len(s['charts'])}장"
         f"{'' if r['verified'] else ' (로컬 회수 폴더라 해시 검증 없음)'}"]
    if r["conflicts"]:
        글.append(f"  이미 있는 파일: {', '.join(r['conflicts'])}{'' if args.덮어쓰기 else ' (쓰려면 --덮어쓰기)'}")
    if not args.실행:
        글.append("  쓰려면 --실행을 붙인다")
    _사용기록경고(r, 글)
    if not args.실행 and not getattr(args, "json", False):
        # 정규식이 못 거르는 이름이나 낯선 연락처를 반영 전에 눈으로 보도록 쓸 요약 본문을 그대로 보여 준다.
        글 += ["", "──── 쓸 요약 본문(latest.md) ────", r["markdown"].rstrip(), "────"]
    _출력(args, r, "\n".join(글))
    return common.EXIT_OK


def _사용기록경고(r, 글):
    if r.get("recovered_journal"):
        글.append("  알림: 앞선 적용이 커밋 도중 끊겨 남긴 저널을 읽어, 그 적용 전 상태로 되돌린 뒤 적용했다")
    elif r.get("pending_journal"):
        글.append("  알림: 앞선 적용이 커밋 도중 끊긴 흔적(저널)이 있다. --실행하면 먼저 그 적용 전 상태로 되돌린다")
    if r.get("usage_warning"):
        글.append(f"  경고: 결과는 들였지만 {r['usage_warning']}")


def 라디오준비(args):
    r = integrations.prepare_radio_episode(args.회차, args.gpu, args.정렬, args.공개안전확인, args.노트북갱신, scripts=args.대본 or (), **_보관(args))
    e = r.get("episode") or {}
    덧 = [f"  회차 코너 {len(e.get('corners', []))}개, 브리프 {'넘김' if e.get('brief') else '없음'}, 용어 {e.get('glossary_terms', 0)}개, 챕터 {e.get('chapters')}"] if e else []
    return _준비결과(args, r, 덧)


def 라디오적용(args):
    r = integrations.apply_radio(args.회차, args.작업, args.실행, args.덮어쓰기, **_보관(args))
    글 = [f"{'들였다' if args.실행 else '미리 보기(쓰지 않음)'}: 코너 {len(r['corners'])}개{'' if r['verified'] else ' (로컬 회수 폴더라 해시 검증 없음)'}"]
    글 += [f"  {x['index']}부: 낱말 {x['words']}개 → {x['file']}" for x in r["corners"]]
    글.append(f"  보관: {', '.join(r['colab_post'])}")
    if r["hold_publish"] is True:
        글.append("  사실 불일치가 있어 사람이 들어 보기 전에는 올리지 않는다(colab_post/fact_mismatch.json)")
    elif r["hold_publish"] is None:
        글.append("  주의: 사실 대조 결과(fact_mismatch.json)가 없어 발행 보류 여부를 확인하지 못했다. 사람이 확인하기 전에는 올리지 않는다")
    if r["missing"]:
        글.append("  빠진 결과 파일: " + ", ".join(r["missing"]))
    if r.get("removed_stale"):
        글.append("  이번 결과에 없어 지운 옛 보관본: " + ", ".join(r["removed_stale"]))
    elif r.get("stale") and not args.실행:
        글.append("  이번 결과에 없는 옛 보관본(--덮어쓰기로 적용하면 지운다): " + ", ".join(r["stale"]))
    if r["conflicts"]:
        글.append(f"  이미 있는 파일: {', '.join(r['conflicts'])}{'' if args.덮어쓰기 else ' (쓰려면 --덮어쓰기)'}")
    _사용기록경고(r, 글)
    _출력(args, r, "\n".join(글))
    return common.EXIT_OK


def 편준비(args):
    r = integrations.prepare_episode_video(args.편, "qa" if args.검수 else "post", args.영상, args.참조얼굴, args.대본, args.대상, args.노출, args.흐림,
                                           args.보간, args.종류, args.gpu, args.공개안전확인, args.노트북갱신, language=args.언어,
                                           apply_cut_table=args.컷표적용, **_보관(args))
    e, 덧 = r.get("episode") or {}, []
    if e:
        덧.append(f"  영상: {', '.join(Path(v).name for v in e['videos'])}")
        if e.get("cut_table") is not None:
            t = e["cut_table"]
            덧.append(f"  컷 경계 {len(t['cuts'])}곳" + (f" (컷표를 못 읽음: {t['error']})" if t.get("error") else "")
                     + (f" ({t['note']})" if t.get("note") else ""))
    return _준비결과(args, r, 덧)


def 검수적용(args):
    r = integrations.apply_qa(args.편, args.작업, args.실행, args.덮어쓰기, **_보관(args))
    n = r["counts"]
    글 = [f"{'들였다' if args.실행 else '미리 보기(쓰지 않음)'}: {r['dest']} (걸림 {n['걸림']}, 확인 {n['확인']}, 통과 {n['통과']})"]
    머리 = "  최종본검사: " if args.실행 else "  적용 뒤 최종본검사(--실행 필요): "
    글 += [f"{머리}{cmd}" for cmd in r["commands"]] or ["  최종본검사에 넘길 검증된 낱말 시각이 없다"]
    글 += [f"  경고: {w['file']}은 최종본검사 명령에서 뺐다. {w['note']}" for w in r["words"] if not w["final_check_compatible"]]
    글 += [f"  들이지 않음(미검증): {u['file']}" for u in r["unverified_words"]]
    if r.get("removed_stale"):
        글.append("  이번 결과에 없어 지운 옛 낱말 시각: " + ", ".join(r["removed_stale"]))
    elif r.get("stale") and not args.실행:
        글.append("  이번 결과에 없는 옛 낱말 시각(--덮어쓰기로 적용하면 지운다): " + ", ".join(r["stale"]))
    if r.get("kept_modified"):
        글.append("  들인 뒤 고쳤거나 고쳤는지 알 수 없어 지우지 않고 남긴 옛 낱말 시각: " + ", ".join(r["kept_modified"]))
    if r["conflicts"]:
        글.append(f"  이미 있는 파일: {', '.join(r['conflicts'])}{'' if args.덮어쓰기 else ' (쓰려면 --덮어쓰기)'}")
    if not args.실행:
        글.append("  쓰려면 --실행을 붙인다")
    _사용기록경고(r, 글)
    _출력(args, r, "\n".join(글))
    return common.EXIT_OK


def 회수(args):
    r = job_specs.recover(args.작업, args.받을곳, args.덮어쓰기, args.검증만, **_보관(args))
    _출력(args, r, f"{'확인만 함' if args.검증만 else '가져옴'}: {r['job_id']} 산출물 {r['files']}개, 작업 상태 {r['job_status']}")
    return common.EXIT_OK


def 노트북빌드(args):
    report = build_notebooks.build_all(check_only=args.검증만)
    나쁨 = any(r["problems"] for r in report)
    if args.드라이브복사 and not 나쁨:
        root = common.ensure_drive_layout()
        for r in report:
            if r["notebook"] not in build_notebooks.NOTEBOOKS:      # 통합 노트북은 허깅페이스 전용이라 드라이브에 두지 않는다
                continue
            # 드라이브에 둘 작업 노트북은 STORAGE = "drive"로 맞춰, 드라이브에 준비한 작업을 열자마자 돌 수 있게 한다
            job_specs.write_drive_notebook(build_notebooks.OUT_DIR / r["notebook"],
                                           common.assert_drive_write_path(root / "notebooks" / r["notebook"]))
    글 = "\n".join(f"{r['notebook']}: 셀 {r['cells']}개, {'문제 ' + '; '.join(r['problems']) if r['problems'] else '이상 없음'}" for r in report)
    _출력(args, report, 글)
    return common.EXIT_FAIL if 나쁨 else common.EXIT_OK


def 노트북동기화(args):
    info = job_specs.sync_notebooks_info(**_보관(args))
    곳 = f"허깅페이스 저장소({info['hf_repo']})" if info["storage"] == "hf" else "드라이브"
    _출력(args, {"ok": True, **info}, "\n".join([f"{곳}의 노트북을 새 판으로 바꿨다"] + [f"  {p}" for p in info["notebooks"]]))
    return common.EXIT_OK


끝상태_RE = re.compile(r"(?m)^끝:\s*(failed|partial)\b")


def _작업노트북인가(notebook):
    """finalize 표시가 붙은 칸이 있는 SYNK 작업 노트북(01 · 02 · 03 · 05)인가."""
    cells = notebook.get("cells") if isinstance(notebook, dict) else None
    return any(isinstance(cell, dict) and cell.get("cell_type") == "code"
               and "finalize" in (((cell.get("metadata") or {}).get("tags")) or [])
               for cell in cells or [])


def _글모음(value):
    """원격 셀 결과 안의 모든 글을 모은다(출력 꼴이 stdout, outputs[].text, data의 text/plain 무엇이든)."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _글모음(v)
    elif isinstance(value, list):
        for v in value:
            yield from _글모음(v)


def _작업노트북_끝상태(r):
    """마지막으로 돈 셀(finalize) 출력에서 줄 첫머리의 「끝: failed」나 「끝: partial」을 찾는다. 없으면 None."""
    results = r.get("results") or []
    if not results:
        return None
    for text in _글모음(results[-1]):
        m = 끝상태_RE.search(text)
        if m:
            return m.group(1)
    return None


def _시각글(ts):
    try:
        return dt.datetime.fromtimestamp(float(ts), common.KST).strftime("%Y-%m-%d %H:%M")
    except (TypeError, ValueError, OverflowError, OSError):
        return "모름"


def _로그인결과글(r):
    이름 = f"[{r['account']}] " if r.get("account") else ""
    if r.get("verified"):
        s = r.get("subscription") or {}
        글 = [f"{이름}코랩 로그인 됨: 등급 {s.get('tier')}, 쓸 수 있는 GPU {', '.join(s.get('eligibleGpus') or []) or '없음'}",
             f"토큰 자리: {r['token_path']} (이 PC, 이 윈도우 계정에서만 풀린다)"]
    else:
        글 = [f"{이름}토큰은 저장했지만 코랩을 부르지 못했다: {r.get('error')}"]
        if r.get("hint"):
            글.append(r["hint"])
    if r.get("shared_client"):
        글.append("알림: 업무 백업과 같이 쓰는 OAuth 클라이언트다. 로그아웃은 로컬 토큰만 지우고 원격 폐기는 하지 않는다")
    return 글


def _원격로그인(args):
    if args.계정 is not None and args.계정목록 is not None:
        raise common.ColabError("--계정과 --계정목록은 함께 쓰지 않는다")
    kw = {"client_path": args.클라이언트, "open_browser": not args.브라우저안열기,
          "timeout": args.시간 if args.시간 is not None else 300}
    if args.계정 is not None:
        kw.update(account=args.계정, allow_duplicate_subject=args.같은계정허용)
    if args.계정목록 is None:
        r = oauth.login(**kw)
        _출력(args, r, "\n".join(_로그인결과글(r)))
        return common.EXIT_OK if r.get("verified") else common.EXIT_FAIL
    이름들 = list(dict.fromkeys(x.strip() for x in args.계정목록.split(",") if x.strip()))
    if not 이름들:
        raise common.ColabError("--계정목록이 비었다")
    for 이름 in 이름들:                   # 브라우저를 열기 전에 별명 꼴부터 모두 본다
        oauth.validate_account_name(이름)
    결과, 글 = [], []
    for i, 이름 in enumerate(이름들, 1):
        print(f"[{i}/{len(이름들)}] {이름} 로그인...", file=sys.stderr, flush=True)
        try:
            r = oauth.login(**kw, account=이름, allow_duplicate_subject=args.같은계정허용)
        except common.SafetyError:
            raise
        except common.ColabError as e:   # 한 계정이 막혀도(같은 구글 계정 중복 등) 나머지 계정은 이어서 한다
            r = {"ok": False, "account": 이름, "verified": False, "error": oauth.mask(str(e))[:300]}
            글.append(f"[{이름}] 로그인하지 못했다: {r['error']}")
        else:
            글 += _로그인결과글(r)
        결과.append(r)
    모두 = all(r.get("verified") for r in 결과)
    풀 = oauth.pool_status()
    값 = {"ok": 모두, "accounts": 결과, "active": 풀["active"], "order": 풀["order"]}
    글.append(f"활성 계정: {풀['active'] or '없음'} (풀 순서: {', '.join(풀['order']) or '없음'})")
    _출력(args, 값, "\n".join(글))
    return common.EXIT_OK if 모두 else common.EXIT_FAIL


def _원격상태(args):
    if args.계정 is None and args.토큰파일 is None and oauth.list_accounts():
        return _원격상태_풀(args)
    return _원격상태_하나(args, args.계정)


def _토큰글(s):
    if not s["exists"]:
        return "토큰 없음"
    if not s["decrypt_ok"]:
        return "토큰을 풀지 못함"
    남은 = s["expires_in_sec"]
    return (f"{남은 // 60}분 남음" if 남은 is not None and 남은 > 0 else "만료됨") + (", 다음 호출 때 갱신" if s["needs_refresh"] else "")


def _원격상태_풀(args):
    """이름 있는 계정 모두를 한 표로 보여 준다(활성 계정은 *)."""
    풀 = oauth.pool_status()
    값 = {"active": 풀["active"], "order": 풀["order"], "legacy": 풀["legacy"], "next_available_at": 풀["next_available_at"], "accounts": {}}
    오류있음 = False
    글 = [f"코랩 계정 {len(풀['order'])}개 (* 표시가 지금 쓰는 활성 계정)"]
    for 이름 in 풀["order"]:
        a = {**풀["accounts"][이름], **oauth.token_status(client_path=args.클라이언트, account=이름)}
        원격 = None
        쓸만함 = a["exists"] and a["decrypt_ok"] and a.get("client_match", True)
        if not args.오프라인 and 쓸만함 and not a["env_shadowed"]:
            try:
                client = remote_client.build_client(None, args.클라이언트, account=이름)
                client.initialize()
                info = client.subscription_info()
                a["subscription"] = info
                a["snapshot"] = oauth._update_snapshot(info, 이름)       # 이 계정의 저장본만 고친다
                원격 = f"등급 {info['tier']}, GPU {', '.join(info['eligibleGpus']) or '없음'}"
            except Exception as e:  # noqa: BLE001 - 한 계정이 실패해도 표는 끝까지 낸다
                a["remote_error"] = oauth.mask(f"{type(e).__name__}: {e}")[:300]
                원격, 오류있음 = f"코랩을 부르지 못함({a['remote_error']})", True
            a.update(oauth.token_status(client_path=args.클라이언트, account=이름))
        if 원격 is None:
            snap = a.get("snapshot") or {}
            원격 = f"저장본 등급 {snap.get('tier') or '모름'}, GPU {', '.join(snap.get('eligibleGpus') or []) or '모름'}"
        cd = a.get("cooldown")
        대기 = f"한도 대기 {_시각글(cd['until'])}까지({cd['reason'] or '까닭 모름'})" if cd else "한도 대기 없음"
        경고 = ", 클라이언트 JSON이 다름" if a.get("client_match") is False else ""
        글.append(f"{'*' if 이름 == 풀['active'] else ' '} {이름}: {_토큰글(a)}{경고} | {대기} | {원격}")
        값["accounts"][이름] = a
    if 풀["next_available_at"] and not oauth.candidate_accounts():
        글.append(f"  모든 계정이 한도 대기 중이다. 가장 빨리 풀리는 시각: {_시각글(풀['next_available_at'])}")
    if 풀["legacy"]:
        글.append("  별명 없는 기본 토큰(oauth_token.json)도 있다. 이름 있는 계정이 있으면 원격 명령은 이름 있는 계정을 먼저 쓴다")
    if os.environ.get("SYNK_COLAB_ACCESS_TOKEN") is not None:
        글.append("  경고: SYNK_COLAB_ACCESS_TOKEN 환경변수가 있어 원격 명령은 계정 풀 대신 그 값을 쓴다(그 값은 갱신되지 않는다)")
    _출력(args, 값, "\n".join(글))
    return common.EXIT_FAIL if 오류있음 else common.EXIT_OK


def _원격상태_하나(args, account=None):
    s = oauth.token_status(client_path=args.클라이언트, account=account)
    값, 원격글, 원격오류 = {}, [], None
    쓸만함 = s["exists"] and s["decrypt_ok"] and s.get("client_match", True)
    if not args.오프라인 and (쓸만함 or s["env_shadowed"] or args.토큰파일):
        try:                             # 망 호출이 실패해도 아래 로컬 진단 줄은 잃지 않는다
            client = remote_client.build_client(args.토큰파일, args.클라이언트, account=account)
            client.initialize()
            info = client.subscription_info()
            값["subscription"] = info
            if account is not None and not s["env_shadowed"] and args.토큰파일 is None:
                oauth._update_snapshot(info, account)              # 그 계정으로 확인한 값만 그 계정 저장본에 적는다
            원격글.append(f"등급 {info['tier']}, 쓸 수 있는 GPU {', '.join(info['eligibleGpus']) or '없음'} (잔액은 이 길로 알 수 없다)")
        except Exception as e:  # noqa: BLE001 - 까닭을 함께 알리고 끝 코드 1로 끝낸다
            원격오류 = oauth.mask(f"{type(e).__name__}: {e}")[:300]
            값["remote_error"] = 원격오류
            원격글.append(f"코랩을 부르지 못했다: {원격오류}")
        s = oauth.token_status(client_path=args.클라이언트, account=account)      # 망 호출 중 갱신됐을 수 있어 최신 만료 시각으로 다시 읽는다
    값 = {"token": s, **값}
    머리 = f"코랩 계정 '{account}'의 OAuth 토큰" if account else "저장한 코랩 OAuth 토큰"
    if not s["exists"]:
        글 = [f"{머리}: 없음 (tools/코랩.py 원격 로그인{' --계정 ' + account if account else ''}으로 한 번 로그인한다)"]
    elif not s["decrypt_ok"]:
        글 = [f"{머리}: 풀지 못함 ({s['decrypt_error']})"]
    else:
        남은 = s["expires_in_sec"]
        글 = [f"{머리}: 있음 (프로젝트 {s['project_id'] or '모름'}, "
             f"{'공용 클라이언트' if s['shared_client'] else '전용 클라이언트'}, "
             + (f"{남은 // 60}분 남음" if 남은 is not None and 남은 > 0 else "만료됨") + (", 다음 호출 때 갱신" if s["needs_refresh"] else "") + ")"]
        if s.get("client_match") is False:
            글.append("  경고: 지금 고른 OAuth 클라이언트 JSON이 토큰을 만든 것과 다르다. 원격 로그인을 다시 한다")
    if s["env_shadowed"]:
        글.append("  경고: SYNK_COLAB_ACCESS_TOKEN 환경변수가 있어 저장한 OAuth 토큰 대신 그 값을 쓴다(그 값은 갱신되지 않는다)")
    글 += 원격글
    _출력(args, 값, "\n".join(글))
    return common.EXIT_FAIL if 원격오류 else common.EXIT_OK


def _원격로그아웃(args):
    r = oauth.logout(revoke_remote=args.원격폐기, account=args.계정)
    이름 = f"계정 '{args.계정}'의 " if args.계정 else ""
    글 = (f"이 PC의 {이름}코랩 OAuth 토큰을 지웠다" + (" (구글 쪽 토큰도 폐기함)" if r["revoked"] else "")) if r["removed"] \
        else f"지울 {이름}코랩 OAuth 토큰이 없다"
    if args.계정:
        글 += f"\n활성 계정: {r.get('active') or '없음'}"
    _출력(args, r, 글)
    return common.EXIT_OK


def _원격계정선택(args):
    이름 = args.파일 or args.계정
    if not 이름:
        raise common.ColabError("고를 계정 별명이 필요하다: tools/코랩.py 원격 계정선택 <별명>")
    if args.파일 and args.계정 and args.파일 != args.계정:
        raise common.ColabError("계정 별명을 두 번 다르게 주었다")
    풀 = oauth.set_active_account(이름)
    _출력(args, {"ok": True, "active": 풀["active"], "order": 풀["order"]},
        f"활성 코랩 계정을 '{풀['active']}'으로 고정했다(이 계정의 한도 대기도 풀었다). 풀 순서: {', '.join(풀['order'])}")
    return common.EXIT_OK


def _원격계정(args):
    """원격 명령이 쓸 계정. --계정이 우선이고(SYNK_COLAB_ACCESS_TOKEN보다도 먼저다), 정적 토큰이 없으면 풀의 첫 후보,
    이름 있는 계정이 없으면 None이다. --계정과 --토큰파일은 함께 받지 않는다."""
    if args.계정 is not None:
        if args.토큰파일 is not None:
            raise common.ColabError("--계정과 --토큰파일은 함께 쓸 수 없다")
        return oauth._resolve_existing_alias(args.계정)
    if _정적토큰인가(args):
        return None
    return oauth.default_account()


def _정적토큰인가(args):
    """--계정 없이 --토큰파일이나 SYNK_COLAB_ACCESS_TOKEN으로 부르나. 그 토큰이 어느 구글 계정 것인지 이 PC는 모른다."""
    return args.계정 is None and (args.토큰파일 is not None or os.environ.get("SYNK_COLAB_ACCESS_TOKEN") is not None)


# 정적 토큰은 어느 계정 것인지 몰라, 다른 계정이 남긴 기본 구독 저장본(ccu_snapshot.json)의 유료 잔액을 믿지 않는다. 무료 T4만 된다
정적토큰_저장본 = {"ok": True, "currentBalance": 0.0, "balanceKnown": False, "eligibleGpus": ["T4"], "ineligibleGpus": [],
               "paidUnlocked": False, "tier": None, "source": "static_token"}


def 원격(args):
    if args.할일 == "로그인":
        return _원격로그인(args)
    if args.할일 == "로그아웃":
        return _원격로그아웃(args)
    if args.할일 == "상태":
        return _원격상태(args)
    if args.할일 == "계정선택":
        return _원격계정선택(args)
    계정 = _원격계정(args)
    if args.할일 == "실행":            # 토큰을 읽거나 런타임을 켜기 전에 보낼 파일과 GPU 조건부터 본다
        if args.시간 is None:
            args.시간 = 3600
        if not args.파일:
            raise common.ColabError("돌릴 py나 ipynb 파일이 필요하다")
        if args.시간 <= 0:
            raise common.ColabError("--시간은 1초 이상이다")
        path = common.assert_safe_input_path(args.파일)
        if not args.공개안전확인:
            raise common.SafetyError("공개해도 되는 자료인지 확인한 뒤 --공개안전확인을 붙인다")
        if path.suffix.lower() not in (".py", ".ipynb"):
            raise common.ColabError("py나 ipynb만 돌린다")
        text = path.read_bytes().decode("utf-8-sig").replace("\r\n", "\n")      # 한 번만 읽어, 검사한 글을 그대로 보낸다
        common.check_public_text(text, path.name, code=True)
        hours = max(0.5, args.시간 / 3600.0)
        ccu_need = None if args.gpu == "auto" else round(hours * common.GPU_CCU_PER_HOUR[args.gpu.upper()], 2)
        저장본 = 정적토큰_저장본 if _정적토큰인가(args) else oauth.load_account_snapshot(계정)
        plan = common.resolve_gpu_plan(args.gpu, 저장본, (), estimated_ccu=ccu_need)
        if plan["status"] != "OK":
            _출력(args, {"ok": False, **plan}, f"FALLBACK_LOCAL: {args.gpu}를 쓸 수 없다({plan['reason']})")
            return plan["exit_code"]
        is_synk_workflow_nb = False
        if path.suffix.lower() == ".ipynb":
            일 = {"notebook": json.loads(text)}
            remote_client.notebook_code_cells(일["notebook"])     # 돌릴 코드 칸이 없으면(설명만 있는 노트북) 토큰과 런타임 전에 막는다
            is_synk_workflow_nb = _작업노트북인가(일["notebook"])
            hf_repo = common.resolve_hf_repo()                 # 지금 설정한 허깅페이스 저장소를 노트북도 읽게 HF_REPO_ID를 늘 맞춘다
            일["notebook"] = build_notebooks.adapt_notebook_dict(일["notebook"], hf_repo=hf_repo, strict=False)      # 그 줄이 없는 노트북은 그대로
        else:
            if not text.strip():
                raise common.ColabError("돌릴 코드가 없다")
            일 = {"code": text}
        전달 = getattr(args, "hf토큰전달", False)
        hf토큰 = _hf토큰_읽기() if 전달 else None      # 런타임을 켜기 전에 토큰부터 확인한다
        모델토큰 = _hf모델토큰_읽기() if 전달 else None
    # 백그라운드 셀은 원격 실행에서 --백그라운드를 줄 때만 켠다(기본은 signal과 display 출력을 지키는 동기 실행)
    client = remote_client.build_client(args.토큰파일 if 계정 is None else None, getattr(args, "클라이언트", None), account=계정,
                                        background=args.할일 == "실행" and bool(getattr(args, "백그라운드", False)))
    if args.할일 == "실행":
        덧 = {}
        if hf토큰:                           # 토큰은 첫 칸에서 메모리에만 넣고, 성공·실패와 무관하게 run_remote_job의 finally가 지운다
            일, 덧 = hf토큰_감싸기(일, hf토큰, 모델토큰), {"cleanup_code": HF_BURN_CELL}
        try:
            r = remote_client.run_remote_job(client, plan["gpu"], timeout=args.시간, **일, **덧)
        except Exception as e:
            if not hf토큰:
                raise
            글 = _가림글(str(e), hf토큰, 모델토큰)           # 오류 글에 토큰이 섞여 나가지 않게 가리되, 오류 종류와 끝 코드는 그대로 둔다
            if isinstance(e, common.ColabError):
                raise type(e)(글) from None
            raise common.ColabError(f"{type(e).__name__}: {글}") from None
        finally:
            일 = None                        # 토큰이 든 셀을 바로 버린다
        if hf토큰:
            r = _토큰가림(r, hf토큰, 모델토큰)
            hf토큰 = 모델토큰 = None
        상태 = _작업노트북_끝상태(r) if is_synk_workflow_nb and r["ok"] else None     # 작업 노트북은 실패해도 셀은 끝까지 돈다
        if 상태:
            r["ok"], r["error"] = False, f"노트북 작업 미완료(끝: {상태})"
        경고 = list(r.get("warnings") or [])
        common.append_usage({"kind": "원격", "gpu": plan["gpu"], "ok": r["ok"], "cleanup": r["cleanup"], "runtime_id": r["runtime_id"],
                             **({"hf_token_passed": bool(r.get("code_sent"))} if 전달 else {}), **({"warnings": 경고} if 경고 else {})})
        _출력(args, r, f"{'됨' if r['ok'] else '실패: ' + str(r['error'])} (런타임 정리: {r['cleanup']})"
                       + (f" (경고: {', '.join(map(str, 경고))})" if 경고 else ""))
        return common.EXIT_OK if r["ok"] else common.EXIT_FAIL
    client.initialize()
    if args.할일 == "도구목록":
        names = [t.get("name") for t in client.list_tools()]
        _출력(args, names, "\n".join(names))
    else:                                # 구독
        info = client.subscription_info()
        _출력(args, info, f"등급 {info['tier']}, 쓸 수 있는 GPU {', '.join(info['eligibleGpus']) or '없음'} (잔액은 이 길로 알 수 없다)")
    return common.EXIT_OK


HF_BURN_CELL = ('try:\n'                     # 실패나 시간 초과로 끝났으면 토큰을 지우기 전에 원격 잠금부터 푼다
                '    if callable(globals().get("hf_abort")) and globals().get("HF_JOB_ID"):\n'
                '        globals()["hf_abort"]()\n'
                'except Exception:\n'
                '    pass\n'
                'import os as _synk_os\n'
                'for _synk_k in ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HUGGINGFACEHUB_API_TOKEN", "HF_MODEL_TOKEN"):\n'
                '    _synk_os.environ.pop(_synk_k, None)\n'
                'globals().pop("_HF_STORE_TOKEN", None)\n'
                'globals().pop("_HF_MODEL_TOKEN", None)\n'
                'globals().pop("_HF_MODEL_TOKEN_FROM_RUNNER", None)\n'
                'globals().pop("HF_TOKEN", None)\n'
                '_synk_api = globals().get("HF_API")\n'
                'if _synk_api is not None:\n'
                '    try:\n'
                '        _synk_api.token = None\n'
                '    except Exception:\n'
                '        pass\n'
                'globals().pop("HF_API", None)\n'
                'globals().pop("_synk_api", None)\n'
                'for _synk_h in ("In", "_ih", "Out", "_oh"):\n'
                '    _synk_v = globals().get(_synk_h)\n'
                '    if isinstance(_synk_v, (list, dict)):\n'
                '        _synk_v.clear()\n'
                'for _synk_k in [k for k in list(globals()) if k in ("_i", "_ii", "_iii") or (k.startswith("_i") and k[2:].isdigit())]:\n'
                '    globals().pop(_synk_k, None)\n'
                'try:\n'
                '    import linecache as _synk_lc\n'
                '    for _synk_k in [k for k in list(_synk_lc.cache) if "<ipython-input-" in k or "ipykernel_" in k or "tmp" in k]:\n'
                '        _synk_lc.cache.pop(_synk_k, None)\n'
                'except Exception:\n'
                '    pass\n'
                'try:\n'
                '    _synk_hm = get_ipython().history_manager\n'
                '    _synk_hm.input_hist_raw.clear()\n'
                '    _synk_hm.input_hist_parsed.clear()\n'
                'except Exception:\n'
                '    pass\n'
                'globals().pop("_synk_hm", None)\n')


def _hf토큰_읽기():
    """SYNK_COLAB_HF_TOKEN을 먼저, 없으면 이 PC에 로그인한 허깅페이스 토큰을 쓴다. 값은 어디에도 찍지 않는다."""
    import os
    tok = os.environ.get("SYNK_COLAB_HF_TOKEN") or hf_storage._known_token()
    if not tok:
        raise common.ColabError("허깅페이스 토큰이 없다. SYNK_COLAB_HF_TOKEN 환경변수에 넣거나 이 PC에서 huggingface-cli login을 한다")
    if any(ch.isspace() for ch in tok) or not 8 <= len(tok) <= 4096:
        raise common.ColabError("허깅페이스 토큰 꼴이 잘못됐다. 앞뒤 공백이나 줄바꿈 없이 토큰 한 줄만 넣는다")
    return tok


def _hf모델토큰_읽기():
    """모델 내려받기용 토큰(SYNK_COLAB_HF_MODEL_TOKEN, 없으면 HF_MODEL_TOKEN). 없으면 None이다."""
    tok = os.environ.get("SYNK_COLAB_HF_MODEL_TOKEN") or os.environ.get("HF_MODEL_TOKEN")
    if not tok:
        return None
    if any(ch.isspace() for ch in tok) or not 8 <= len(tok) <= 4096:
        raise common.ColabError("HF_MODEL_TOKEN 꼴이 잘못됐다. 앞뒤 공백이나 줄바꿈 없이 토큰 한 줄만 넣는다")
    return tok


def _가림글(text, token, model_token=None):
    text = hf_storage._scrub(text, token)
    return hf_storage._scrub(text, model_token) if model_token else text


def hf토큰_감싸기(일, token, model_token=None):
    """원격 런타임 메모리에만 토큰을 넣는 첫 셀을 붙인다. 지우는 코드(HF_BURN_CELL)는 run_remote_job의 cleanup_code로 넘겨
    본문이 실패하거나 시간을 넘겨도 런타임을 지우기 직전에 꼭 돈다. model_token을 주면 HF_MODEL_TOKEN도 같이 넣는다."""
    inject = ("import os as _synk_os\n"
              f"_synk_os.environ['HF_TOKEN'] = {token!r}\n"
              + (f"_synk_os.environ['HF_MODEL_TOKEN'] = {model_token!r}\n" if model_token else "")
              + "del _synk_os\n")
    cell = lambda src, meta=None: {"cell_type": "code", "metadata": meta or {}, "source": src, "outputs": [], "execution_count": None}
    first = cell(inject, {remote_client.SYNC_CELL_KEY: "sync"})     # 짧은 토큰 셀은 백그라운드 없이 바로 돈다
    if "notebook" in 일:
        nb = dict(일["notebook"])
        nb["cells"] = [first, *(nb.get("cells") or [])]
    else:
        nb = {"cells": [first, cell(일["code"])], "metadata": {}, "nbformat": 4, "nbformat_minor": 5}
    return {"notebook": nb}


def _토큰가림(value, token, model_token=None):
    """원격 결과 안의 글에서 토큰을 가린다."""
    if isinstance(value, str):
        return _가림글(value, token, model_token)
    if isinstance(value, dict):
        return {k: _토큰가림(v, token, model_token) for k, v in value.items()}
    if isinstance(value, list):
        return [_토큰가림(v, token, model_token) for v in value]
    return value


# ── 자동실행: 대기 작업을 원격 코랩 GPU에서 통합 노트북으로 돌리고 받아 온다 ──

자동실행_대기상태 = ("waiting", "stale_lock")
자동실행_유료 = ("L4", "A100", "H100", "G4")


def assert_safe_output_path(path):
    """회수 결과를 둘 자리. 공개 저장소 밖이고, 보호 폴더가 아니며, 링크나 정션을 거치지 않아야 한다."""
    raw = str(path or "")
    if not raw.strip() or "\0" in raw:
        raise common.SafetyError("받을 곳이 비었다")
    if ".." in common._components(raw):
        raise common.SafetyError("받을 곳에 상위 경로(..)를 쓸 수 없다")
    p = Path(os.path.abspath(raw))
    for cand in (p, Path(os.path.realpath(p))):
        try:
            cand.relative_to(Path(os.path.realpath(common.REPO_ROOT)))
        except ValueError:
            continue
        raise common.SafetyError("받을 곳은 공개 저장소 밖에 둔다")
    if common._protected_hit(p) or common._protected_hit(os.path.realpath(p)):
        raise common.SafetyError("보호 폴더로는 회수하지 않는다")
    if any(common.is_link(x) for x in (p, *p.parents)):
        raise common.SafetyError("받을 곳이 링크나 정션을 거친다")
    return p


def _작업번호들(text):
    ids = [x.strip() for x in str(text).split(",") if x.strip()]
    if not ids:
        raise common.ColabError("--작업번호가 비었다")
    for x in ids:
        if not build_notebooks.JOB_ID_RE.fullmatch(x):
            raise common.SafetyError(f"작업 번호 꼴이 잘못됐다: {x[:60]!r}")
    return list(dict.fromkeys(ids))


def _자동실행_GPU(args, snapshot=None, defer=False):
    """snapshot을 주면 그 (계정의) 구독 저장본으로, 아니면 기본 저장본으로 유료 GPU를 본다.
    defer면 여러 계정을 차례로 볼 것이라 지금은 이름만 정하고, 실제 검사는 계정마다 따로 한다."""
    gpu = str(args.gpu or "auto").upper()
    if gpu in ("AUTO", "T4"):            # auto는 무료 T4까지만 고른다. 유료 등급으로 저절로 올리지 않는다
        return {"status": "OK", "gpu": "T4", "requested": gpu.lower(), "exit_code": common.EXIT_OK, "paid": False}
    if gpu not in 자동실행_유료:
        raise common.ColabError(f"모르는 GPU: {args.gpu}")
    if defer:
        return {"status": "OK", "gpu": gpu, "requested": gpu.lower(), "exit_code": common.EXIT_OK, "paid": True, "deferred": True}
    hours = max(0.5, args.시간 / 3600.0)
    ccu = snapshot if snapshot is not None else common.load_ccu_snapshot()
    plan = common.resolve_gpu_plan(gpu.lower(), ccu, (), estimated_ccu=round(hours * common.GPU_CCU_PER_HOUR[gpu], 2))
    return {**plan, "paid": True}


def _자동실행_풀인가(args):
    """여러 계정 풀로 돌릴까. --계정을 주면 SYNK_COLAB_ACCESS_TOKEN이 남아 있어도 그 계정 하나로 돈다(--토큰파일과는 함께 받지 않는다).
    --계정이 없으면 정적 토큰(--토큰파일, SYNK_COLAB_ACCESS_TOKEN)이 없고 이름 있는 계정이 있을 때만 참이다."""
    if args.계정 is not None:
        if args.토큰파일 is not None:
            raise common.ColabError("--계정과 --토큰파일은 함께 쓸 수 없다")
        return True
    if _정적토큰인가(args):
        return False
    return bool(oauth.list_accounts())


_인증거절 = ("UNAUTHENTICATED", "HTTP 401", "OAuthDecryptError", "인증이 만료되거나 취소")
_한도거절 = ("RESOURCE_EXHAUSTED", "FAILED_PRECONDITION", "PERMISSION_DENIED", "HTTP 403", "HTTP 429")
# 「limit」 한 낱말은 「HTTP 400 request size limit」 같은 일반 오류에도 들어가 계정을 잘못 쉬게 한다. 분명한 한도 문구만 본다
_한도문구 = ("rate limit", "usage limit", "quota", "resource_exhausted", "too many requests")
_429_RE = re.compile(r"(?<!\d)429(?!\d)")          # 런타임 이름 같은 긴 숫자 속 429는 빼고 상태 번호 429만 본다


def _한도오류종류(text):
    """계정 한도 · 인증 · 용량 거절이면 "auth"나 "quota", 그 밖의 오류면 None이다."""
    t = str(text or "")
    low = t.lower()
    if any(k in t for k in _인증거절) or "invalid_grant" in low:
        return "auth"
    if any(k in t for k in _한도거절) or any(k in low for k in _한도문구) or _429_RE.search(low):
        return "quota"
    return None


def _계정전환종류(r):
    """다른 계정으로 넘어가도 되는 실패인가. 코드를 한 줄도 보내지 않았고, 남은 런타임이 없다고 확실하며,
    오류가 계정 한도 · 인증 거절일 때만 그 종류("auth" | "quota")를 돌려준다. 아니면 None(넘어가지 않는다)."""
    if r.get("ok") or r.get("code_sent") or r.get("runtime_id") is not None or r.get("cleanup") not in ("not_created", "deleted"):
        return None
    return _한도오류종류(r.get("error"))


def _자동실행_계정고르기(args, plan):
    """(써 볼 [(계정, GPU 계획)], GPU 때문에 건너뛴 계정 기록, 마지막 막힌 계획). 쓸 계정이 하나도 없으면 ColabError다."""
    후보 = oauth.candidate_accounts(args.계정)
    if not 후보:
        풀림 = oauth.next_available_at()
        if 풀림:
            raise common.ColabError(f"모든 코랩 계정이 한도 대기(쿨다운) 중이다. 가장 빨리 풀리는 시각: {_시각글(풀림)}. "
                                    "기다리지 않고 멈췄다(바로 쓰려면 tools/코랩.py 원격 계정선택 <별명>)")
        raise common.ColabError("쓸 수 있는 코랩 계정이 없다(토큰을 풀지 못했거나 없다). tools/코랩.py 원격 상태로 확인하고 "
                                "원격 로그인 --계정 <별명>을 다시 한다")
    고른, 건너뜀, 막힘 = [], [], None
    for 계정 in 후보:
        p = _자동실행_GPU(args, snapshot=oauth.load_account_snapshot(계정)) if plan.get("deferred") else plan
        if p["status"] == "OK":
            고른.append((계정, p))
        else:                            # 유료 GPU가 이 계정에서 닫혔다. 결제하거나 기다리지 않고 다음 계정을 본다
            건너뜀.append({"account": 계정, "result": "gpu_unavailable", "reason": p.get("reason")})
            막힘 = p
    return 고른, 건너뜀, 막힘


def _자동실행_계정돌기(args, 계정들, 일, 시도, hf토큰, 모델토큰):
    """후보 계정을 차례로 써서 원격 실행한다. 아무 코드도 보내기 전에 한도 · 인증으로 막힌 계정만 한도 대기로 적고 다음 계정으로 넘어간다.
    코드를 보냈거나 런타임이 남았을 수 있으면 다른 계정으로 다시 돌리지 않는다(같은 작업이 두 번 돌지 않게). (결과, 쓴 계정, 계획)"""
    r, 쓴, 쓴계획 = None, None, 계정들[0][1]
    기대활성 = oauth._read_pool()["active"]         # 이 실행이 마지막으로 본(또는 스스로 옮긴) 활성 계정

    def 쉬게(계정, 초, 까닭):
        nonlocal 기대활성
        oauth.mark_cooldown(계정, 초, 까닭)
        기대활성 = oauth._read_pool()["active"]     # 한도 대기가 옮긴 활성 계정을 다시 적어 둔다

    for 계정, p in 계정들:
        try:
            client = remote_client.build_client(client_path=args.클라이언트, account=계정, background=True)
        except common.SafetyError:
            raise
        except common.ColabError as e:   # 토큰을 못 풀거나 갱신이 거절됐다. 런타임은 아직 없다
            글 = oauth.mask(_가림글(str(e), hf토큰, 모델토큰))[:300]
            종류 = "auth" if isinstance(e, oauth.OAuthDecryptError) or "토큰이 없다" in 글 else _한도오류종류(글)
            if not 종류:                 # 망 끊김 같은 일반 오류는 계정 탓이 아니다. 계정을 쉬게 하거나 넘어가지 않고 바로 멈춘다
                raise common.ColabError(글) from None
            쉬게(계정, oauth.COOLDOWN_AUTH_SEC if 종류 == "auth" else oauth.COOLDOWN_QUOTA_SEC, 글)
            시도.append({"account": 계정, "result": "switched", "kind": 종류, "error": 글})
            print(f"[계정 전환] {계정}: 토큰을 쓰지 못해 다음 계정으로 넘어간다({글[:120]})", file=sys.stderr)
            r = {"ok": False, "runtime_id": None, "results": [], "error": 글, "cleanup": "not_created", "warnings": [], "code_sent": False}
            continue
        r = _토큰가림(remote_client.run_remote_job(client, p["gpu"], timeout=args.시간, cleanup_code=HF_BURN_CELL, **일),
                   hf토큰, 모델토큰)
        종류 = _계정전환종류(r)
        if 종류:
            초 = oauth.COOLDOWN_AUTH_SEC if 종류 == "auth" else oauth.COOLDOWN_QUOTA_SEC
            쉬게(계정, 초, r.get("error"))
            시도.append({"account": 계정, "result": "switched", "kind": 종류, "cooldown_sec": 초, "error": oauth.mask(str(r.get("error")))[:300]})
            print(f"[계정 전환] {계정}: 코드를 보내기 전에 {'인증' if 종류 == 'auth' else '한도'}로 막혀 {초 // 3600}시간 쉬게 하고 다음 계정으로 넘어간다",
                  file=sys.stderr)
            continue
        쓴, 쓴계획 = 계정, p
        시도.append({"account": 계정, "result": "ok" if r["ok"] else "failed", "cleanup": r.get("cleanup"), "code_sent": bool(r.get("code_sent"))})
        break
    # 런타임을 잡은 계정을 활성으로 고정해 다음에도 한도가 닳을 때까지 쓴다. 다만 바뀔 때만 적고, 긴 실행 도중 사람이
    # 다른 터미널에서 원격 계정선택으로 바꾼 활성 계정은 덮지 않는다(잠금 안에서 지금 활성이 기대한 값일 때만 바꾼다)
    if 쓴 and 쓴 != 기대활성 and (r["ok"] or r.get("runtime_id")):
        try:
            oauth.set_active_account(쓴, expect=기대활성)
        except common.ColabError:
            pass
    return r, 쓴, 쓴계획


def 자동실행(args):
    if not args.공개안전확인:
        raise common.SafetyError("허깅페이스 저장소의 작업을 원격으로 돌려도 되는지 확인한 뒤 --공개안전확인을 붙인다")
    if args.시간 <= 0:
        raise common.ColabError("--시간은 1초 이상이다")
    hf_repo = hf_storage.validate_repo_id(common.resolve_hf_repo(args.hf레포))
    고른번호 = _작업번호들(args.작업번호) if args.작업번호 is not None else None      # --작업번호= 빈 값도 오류다
    if args.재실행 and not 고른번호:
        raise common.ColabError("--재실행은 --작업번호와 함께 쓴다(저절로 고른 작업은 다시 돌리지 않는다)")
    받을곳 = assert_safe_output_path(args.받을곳) if args.받을곳 else None
    풀 = _자동실행_풀인가(args)
    if 풀 and args.계정 is not None:     # 한 계정만 쓰면 그 계정의 구독 저장본으로만 유료 GPU를 본다
        args.계정 = oauth._resolve_existing_alias(args.계정)
        plan = _자동실행_GPU(args, snapshot=oauth.load_account_snapshot(args.계정))
    elif _정적토큰인가(args):            # 정적 토큰은 어느 계정 것인지 몰라 다른 계정의 기본 저장본 잔액을 쓰지 않는다
        plan = _자동실행_GPU(args, snapshot=정적토큰_저장본)
    else:
        plan = _자동실행_GPU(args, defer=풀)
    if plan["status"] != "OK":
        _출력(args, {"ok": False, **plan}, f"FALLBACK_LOCAL: {args.gpu}를 쓸 수 없다({plan['reason']}). 기다리거나 결제하지 않았다")
        return plan["exit_code"]
    잠금 = oauth.PidFileLock(common.state_dir() / "autorun.lock", stale_after=args.시간 + 1800, wait=0,
                           busy_message="다른 자동실행이 이미 돌고 있다")
    with 잠금:
        return _자동실행_본문(args, hf_repo, 고른번호, 받을곳, plan, 풀=풀)


def _결과지문(hf_repo, job, required=False):
    """원격 result.json 내용의 SHA-256. 없거나 읽지 못하면 None이다. required면 None 대신 ColabError로 멈춘다."""
    try:
        value = hf_storage._read_remote_json(hf_storage._make_api(), hf_repo, f"jobs/{job['workflow']}/{job['job_id']}/result.json")
    except Exception:  # noqa: BLE001 - 아직 결과가 없거나 망이 끊겼다
        if required:
            raise common.ColabError(f"재실행 전 기존 result.json을 읽지 못해 실행을 멈췄다: {job['job_id']}") from None
        return None
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def _자동실행_검증(hf_repo, 대상, 전지문):
    """원격 실행 뒤 대상 작업이 실제로 끝났는지 본다.
    (완료한 작업 번호, 끝나지 않은 작업 [{job_id, status, reason}], 실행 뒤 상태, 받을 수 있는 작업 번호)

    상태가 completed가 아니면 끝나지 않은 것이다. partial(부분 완료)도 끝나지 않은 것으로 알리지만, 이번 실행이 남긴
    산출물은 받을 수 있는 작업에 넣는다(무료 T4의 후반공방처럼 일부 단계만 끝나도 쓸 산출물이 있다).
    --재실행으로 다시 돌린 작업은 result.json이 실행 전과 같으면 새 결과가 올라오지 않은 것으로 본다.
    """
    after = {j["job_id"]: j for j in hf_storage.list_jobs(hf_repo, limit=None)}
    완료, 미완료, 받을것 = [], [], []
    for x in 대상:
        st = (after.get(x) or {}).get("status")
        if st not in ("completed", "partial"):
            미완료.append({"job_id": x, "status": st or "목록에 없음", "reason": "완료 표시가 없다"})
            continue
        if 전지문.get(x) is not None:
            지금 = _결과지문(hf_repo, after[x])
            if 지금 is None or 지금 == 전지문[x]:
                미완료.append({"job_id": x, "status": st, "reason": "result.json이 실행 전과 같아 새 결과를 확인하지 못했다"})
                continue
        받을것.append(x)
        if st == "completed":
            완료.append(x)
        else:
            미완료.append({"job_id": x, "status": st, "reason": "일부 단계만 끝났다(부분 완료)"})
    return 완료, 미완료, {x: (after.get(x) or {}).get("status") for x in 대상}, 받을것


def _자동실행_마무리(args, hf_repo, 대상, 전지문, 전상태, 받을자리, r, 값, 글):
    """원격 실행 뒤 대상 작업이 실제로 끝났는지 보고, --회수면 받을 수 있는 작업을 SHA-256 검증을 거쳐 받는다. 값과 글을 고친다."""
    받을것 = []
    try:                                 # --회수와 상관없이 늘 실제로 끝났는지 본다. 셀이 다 돌았어도 작업이 안 끝났을 수 있다
        _, 미완료, 값["after_status"], 받을것 = _자동실행_검증(hf_repo, 대상, 전지문)
    except Exception as e:  # noqa: BLE001 - 확인하지 못하면 끝났다고 보지 않는다
        미완료 = [{"job_id": x, "status": None, "reason": f"실행 뒤 상태를 확인하지 못했다({hf_storage.describe_error(e)})"} for x in 대상]
    값["incomplete"] = 미완료
    if 미완료:
        값["ok"] = False
        자세히 = ", ".join(f"{m['job_id']}({m['status'] or '모름'}: {m['reason']})" for m in 미완료)
        값["error"] = (f"원격 실행 실패: {r['error']}; " if not r["ok"] and r.get("error") else "") + f"대상 작업이 완료되지 않았다: {자세히}"
    elif not r["ok"]:
        값["error"] = str(r.get("error"))
    if not args.회수:
        return
    if not r.get("code_sent"):
        # 코드를 한 줄도 보내지 않았으면 이번 실행이 만든 결과가 없다. 저장소에 있는 남의 PC 결과를 받아 덮지 않는다
        글.append("  코드를 원격에 보내지 못해 회수하지 않았다")
        return
    if not r["ok"] and not 받을것:
        글.append("  원격 실행이 끝나지 않아 회수하지 않았다")
        return
    # 일부 작업이 실패해도 이번 실행으로 새로 끝났거나 부분 완료된 작업의 산출물은 받는다(전체 끝 코드는 1로 알린다)
    값["recovered"], 값["recover_errors"] = [], []
    for x in 받을것:
        dest = 받을자리[x]
        try:                             # 덮어쓰기는 이미 끝났던 작업을 --재실행으로 다시 돌린 때만 한다
            rr = job_specs.recover(x, str(dest), overwrite=bool(args.재실행 and 전상태.get(x) == "completed"),
                                   storage="hf", hf_repo=hf_repo)
            값["recovered"].append({"job_id": x, "dest": str(dest), "files": rr["files"], "job_status": rr["job_status"]})
            글.append(f"  받아 옴(SHA-256 확인): {x} → {dest} (산출물 {rr['files']}개, 상태 {rr['job_status']})")
        except Exception as e:  # noqa: BLE001 - 한 작업을 못 받아도 나머지는 받고, 까닭은 결과에 남긴다
            까닭 = str(e) if isinstance(e, common.ColabError) else f"{type(e).__name__}: {e}"
            값["recover_errors"].append({"job_id": x, "error": oauth.mask(까닭)[:300]})
    글 += [f"  받지 못함: {e['job_id']} ({e['error']})" for e in 값["recover_errors"]]
    if 값["recover_errors"]:
        값["ok"] = False
        값.setdefault("error", "받지 못한 작업이 있다")


def _자동실행_본문(args, hf_repo, 고른번호, 받을곳, plan, 풀=False):
    jobs = {j["job_id"]: j for j in hf_storage.list_jobs(hf_repo, limit=None)}     # 작업이 많아도 빠짐없이 본다
    건너뜀 = []
    if 고른번호:
        없음 = [x for x in 고른번호 if x not in jobs]
        if 없음:
            raise common.ColabError(f"허깅페이스 저장소({hf_repo})에 없는 작업: {', '.join(없음)}")
        대상 = []
        for x in 고른번호:
            st = jobs[x]["status"]
            if st in 자동실행_대기상태 or (args.재실행 and st != "running"):
                대상.append(x)
            else:
                건너뜀.append({"job_id": x, "status": st})
    else:
        대상 = [x for x, j in jobs.items() if j["status"] in 자동실행_대기상태]
    값 = {"ok": True, "hf_repo": hf_repo, "gpu": plan["gpu"], "targets": 대상, "skipped": 건너뜀, "ran": False,
         "before_status": {x: jobs[x]["status"] for x in 대상}}
    if not 대상:
        글 = ["기다리는 작업이 없어 GPU 런타임을 켜지 않았다"]
        글 += [f"  건너뜀: {s['job_id']} ({s['status']}{', 다시 돌리려면 --재실행' if s['status'] != 'running' else ''})" for s in 건너뜀]
        _출력(args, 값, "\n".join(글))
        return common.EXIT_OK
    전상태 = 값["before_status"]
    받을자리 = {x: (받을곳 / x) if 받을곳 else (common.state_dir() / "recovered" / x) for x in 대상}
    if args.회수:                        # 받을 자리가 링크·정션이나 보호 폴더면 GPU를 켜기 전에 막는다
        for dest in 받을자리.values():
            assert_safe_output_path(dest)
    계정들, 시도 = None, []
    if 풀:                               # 노트북을 올리거나 런타임을 켜기 전에 쓸 계정부터 고른다(모두 한도 대기면 여기서 멈춘다)
        계정들, 시도, 막힘 = _자동실행_계정고르기(args, plan)
        if not 계정들:
            값.update(ok=False, tried_accounts=시도, **{k: 막힘.get(k) for k in ("status", "reason", "exit_code")})
            _출력(args, 값, f"FALLBACK_LOCAL: 어느 계정에서도 {args.gpu}를 쓸 수 없다({막힘.get('reason')}). 기다리거나 결제하지 않았다")
            return 막힘["exit_code"]
    hf토큰, 모델토큰 = _hf토큰_읽기(), _hf모델토큰_읽기()     # 런타임을 켜기 전에 토큰부터 확인한다
    # 다시 돌리는 끝난 작업은 실행 전 result.json 지문을 적어 두어, 실행 뒤 새 결과가 올라왔는지 가린다.
    # 이미 completed인 작업의 지문을 못 읽으면 전후 대조를 건너뛰지 않고 실행 전에 멈춘다
    전지문 = {x: _결과지문(hf_repo, jobs[x], required=전상태[x] == "completed")
             for x in 대상 if args.재실행 and 전상태[x] not in 자동실행_대기상태}
    sync = job_specs.sync_notebooks_info(storage="hf", hf_repo=hf_repo)
    path = build_notebooks.OUT_DIR / build_notebooks.ALL_NOTEBOOK
    nb = json.loads(path.read_bytes().decode("utf-8-sig"))        # 메모리 사본만 바꾼다. 저장소의 노트북 파일은 건드리지 않는다
    nb = build_notebooks.adapt_notebook_dict(nb, storage="hf", hf_repo=hf_repo, only_job_ids=대상, allow_rerun=bool(args.재실행))
    common.check_public_text(build_notebooks.notebook_bytes(nb).decode("utf-8"), build_notebooks.ALL_NOTEBOOK, code=True)
    remote_client.notebook_code_cells(nb)
    쓴계정 = None
    if 계정들 is None:                   # 통합 노트북의 런너 셀은 몇 분씩 돌아 백그라운드 스레드와 짧은 폴링으로 돌린다
        client = remote_client.build_client(args.토큰파일, args.클라이언트, background=True)
    일 = hf토큰_감싸기({"notebook": nb}, hf토큰, 모델토큰)
    try:
        if 계정들 is None:
            r = remote_client.run_remote_job(client, plan["gpu"], timeout=args.시간, cleanup_code=HF_BURN_CELL, **일)
        else:
            r, 쓴계정, plan = _자동실행_계정돌기(args, 계정들, 일, 시도, hf토큰, 모델토큰)
    except Exception as e:
        글 = _가림글(str(e), hf토큰, 모델토큰)
        if isinstance(e, common.ColabError):
            raise type(e)(글) from None
        raise common.ColabError(f"{type(e).__name__}: {글}") from None
    finally:
        일 = nb = None
    r = _토큰가림(r, hf토큰, 모델토큰)
    hf토큰 = 모델토큰 = None
    경고 = list(r.get("warnings") or [])
    값.update(ran=True, ok=r["ok"], remote={k: r.get(k) for k in ("ok", "runtime_id", "error", "cleanup", "warnings", "code_sent")},
             notebooks_synced=sync.get("notebooks"), gpu=plan["gpu"])
    글 = [f"  작업: {x}" for x in 대상]
    계정기록 = {}
    if 계정들 is not None:
        계정기록 = {"account": 쓴계정, "tried_accounts": 시도}
        값.update(계정기록)
        글.append(f"  계정: {쓴계정 or '없음(모든 후보가 한도 · 인증으로 막혔다)'}")
        글 += [f"  넘어간 계정: {t['account']} ({t.get('kind') or t.get('reason')})" for t in 시도 if t["result"] in ("switched", "gpu_unavailable")]
    if 경고:
        글.append(f"  경고: {', '.join(map(str, 경고))}")
    try:
        _자동실행_마무리(args, hf_repo, 대상, 전지문, 전상태, 받을자리, r, 값, 글)
    except BaseException:
        값["ok"] = False                 # 마무리 도중 멈췄으면 사용 기록도 실패로 남긴다
        raise
    finally:                             # 사용 기록은 사후 검증과 회수가 모두 끝난 최종 값으로, 무슨 일이 있어도 한 번 남긴다
        common.append_usage({"kind": "자동실행", "gpu": plan["gpu"], "ok": 값["ok"], "remote_ok": r["ok"], "cleanup": r["cleanup"],
                             "runtime_id": r["runtime_id"], "jobs": 대상, "hf_token_passed": bool(r.get("code_sent")),
                             **계정기록, **({"warnings": 경고} if 경고 else {})})
    머리 = f"{'됨' if 값['ok'] else '실패: ' + str(값.get('error') or r.get('error'))} (GPU {plan['gpu']}, 작업 {len(대상)}개, 런타임 정리: {r['cleanup']})"
    _출력(args, 값, "\n".join([머리, *글]))
    return common.EXIT_OK if 값["ok"] else common.EXIT_FAIL


def 인자틀():
    ap = argparse.ArgumentParser(description="SYNK 코랩 통합 실행기")
    sub = ap.add_subparsers(dest="명령", required=True)

    def 새(이름, 함수, 부모=sub):
        p = 부모.add_parser(이름)
        p.add_argument("--json", action="store_true")
        p.set_defaults(함수=함수)
        return p
    p = 새("열렸나", 열렸나)
    g = p.add_mutually_exclusive_group()
    g.add_argument("--응답파일")
    g.add_argument("--응답")
    g.add_argument("--표준입력", action="store_true")
    g.add_argument("--초기화", action="store_true")
    def 보관칸(p, choices=common.STORAGE_CHOICES):
        p.add_argument("--보관", choices=choices, default=None)
        p.add_argument("--hf레포", default=None)
        return p
    보관칸(새("상태", 상태))
    p = 새("설정", 설정)
    보관칸(p, ("drive", "hf"))
    p.add_argument("--초기화", action="store_true")
    일들 = sub.add_parser("준비").add_subparsers(dest="일", required=True)

    def 새일(이름):
        p = 새(이름, 준비, 일들)
        p.add_argument("--gpu", default="auto", choices=common.GPU_CHOICES)
        p.add_argument("--공개안전확인", action="store_true")
        p.add_argument("--노트북갱신", action="store_true")
        return 보관칸(p)
    p = 새일("라디오")
    p.add_argument("입력", nargs="+")
    for 칸 in ("--브리프", "--용어사전", "--챕터"):
        p.add_argument(칸)
    p.add_argument("--대본", nargs="+")
    p.add_argument("--언어", default="ko")
    p.add_argument("--정렬", action="store_true")
    p = 새일("후반공방")
    p.add_argument("입력", nargs="+")
    p.add_argument("--작업")
    p.add_argument("--대상", default="person", choices=("face", "skin_hand", "person"))
    p.add_argument("--프롬프트")
    p.add_argument("--노출", type=float, default=0.25)
    p.add_argument("--흐림", type=float, default=18)
    p.add_argument("--보간", default="24fps_shutter_blur", choices=("24fps_shutter_blur", "30fps", "60fps"))
    p.add_argument("--프레임속도", type=float, default=24)
    p = 새일("자동검수")
    p.add_argument("입력", nargs="+")
    for 칸 in ("--참조얼굴", "--대본", "--컷초"):
        p.add_argument(칸)
    p.add_argument("--종류", default="말", choices=("말", "노래"))
    p.add_argument("--언어", default="ko")
    p = 새일("패턴분석")
    p.add_argument("--모드", default="pattern_analysis", choices=("pattern_analysis", "finetune_prepare", "finetune_unsloth"))
    p.add_argument("--저장소")
    p.add_argument("--수집파일", nargs="+")
    p.add_argument("--최근일수", type=int, default=90)
    p.add_argument("--대상모델", default="qwen3-4b", choices=job_specs.MODELS)
    p = 보관칸(새("오리진반영", 오리진반영))
    p.add_argument("작업")
    p.add_argument("--출력")
    p.add_argument("--실행", action="store_true")
    p.add_argument("--덮어쓰기", action="store_true")
    p = 보관칸(새("라디오준비", 라디오준비))
    p.add_argument("회차")
    p.add_argument("--gpu", default="auto", choices=common.GPU_CHOICES)
    p.add_argument("--정렬", action="store_true")
    p.add_argument("--대본", nargs="+")
    p.add_argument("--공개안전확인", action="store_true")
    p.add_argument("--노트북갱신", action="store_true")
    p = 보관칸(새("라디오적용", 라디오적용))
    p.add_argument("회차")
    p.add_argument("작업")
    p.add_argument("--실행", action="store_true")
    p.add_argument("--덮어쓰기", action="store_true")
    p = 보관칸(새("편준비", 편준비))
    p.add_argument("편")
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--검수", action="store_true")
    g.add_argument("--후반", action="store_true")
    p.add_argument("--영상", nargs="+")
    for 칸 in ("--참조얼굴", "--대본"):
        p.add_argument(칸)
    p.add_argument("--대상", default="person", choices=("face", "skin_hand", "person"))
    p.add_argument("--노출", type=float, default=0.25)
    p.add_argument("--흐림", type=float, default=18)
    p.add_argument("--보간", default="24fps_shutter_blur", choices=("24fps_shutter_blur", "30fps", "60fps"))
    p.add_argument("--종류", default="말", choices=("말", "노래"))
    p.add_argument("--언어", default="ko")
    p.add_argument("--컷표적용", action="store_true")
    p.add_argument("--gpu", default="auto", choices=common.GPU_CHOICES)
    p.add_argument("--공개안전확인", action="store_true")
    p.add_argument("--노트북갱신", action="store_true")
    p = 보관칸(새("검수적용", 검수적용))
    p.add_argument("편")
    p.add_argument("작업")
    p.add_argument("--실행", action="store_true")
    p.add_argument("--덮어쓰기", action="store_true")
    p = 보관칸(새("회수", 회수))
    p.add_argument("작업")
    p.add_argument("--받을곳")
    p.add_argument("--덮어쓰기", action="store_true")
    p.add_argument("--검증만", action="store_true")
    p = 새("노트북빌드", 노트북빌드)
    p.add_argument("--검증만", action="store_true")
    p.add_argument("--드라이브복사", action="store_true")
    보관칸(새("노트북동기화", 노트북동기화))
    p = 새("원격", 원격)
    p.add_argument("할일", choices=("상태", "도구목록", "실행", "구독", "로그인", "로그아웃", "계정선택"))
    p.add_argument("파일", nargs="?")
    p.add_argument("--gpu", default="t4", choices=common.GPU_CHOICES)
    p.add_argument("--시간", type=int, default=None)          # 실행은 3600초, 로그인은 300초가 기본이다
    p.add_argument("--토큰파일")
    p.add_argument("--공개안전확인", action="store_true")
    p.add_argument("--hf토큰전달", action="store_true")
    p.add_argument("--백그라운드", action="store_true")         # 실행: 긴 셀을 커널 안 스레드와 짧은 폴링으로 돌린다
    p.add_argument("--클라이언트")
    p.add_argument("--브라우저안열기", action="store_true")
    p.add_argument("--오프라인", action="store_true")
    p.add_argument("--원격폐기", action="store_true")
    p.add_argument("--계정", default=None)                    # 이름 있는 구글 계정 별명(상태 폴더에만 저장)
    p.add_argument("--계정목록", default=None)                # 로그인: 쉼표로 나눈 여러 별명을 차례로
    p.add_argument("--같은계정허용", action="store_true")
    p = 새("자동실행", 자동실행)
    p.add_argument("--계정", default=None)
    p.add_argument("--gpu", default="auto", type=str.upper, choices=("AUTO", "T4", *자동실행_유료))
    p.add_argument("--시간", type=int, default=3600)
    p.add_argument("--hf레포", default=None)
    p.add_argument("--작업번호")
    p.add_argument("--재실행", action="store_true")
    p.add_argument("--회수", action="store_true")
    p.add_argument("--받을곳")
    p.add_argument("--토큰파일")
    p.add_argument("--클라이언트")
    p.add_argument("--공개안전확인", action="store_true")
    return ap


def main(argv=None):
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(encoding="utf-8")
    try:
        args = 인자틀().parse_args(argv)
    except SystemExit as e:          # 끝 코드 2는 안전 막음에만 쓴다. 인자 잘못은 1이다.
        return common.EXIT_FAIL if e.code else common.EXIT_OK
    try:
        return args.함수(args)
    except common.ColabError as e:
        if getattr(args, "json", False):
            print(json.dumps({"ok": False, "error": str(e), "exit_code": e.exit_code}, ensure_ascii=False))
        print(f"{'막음' if e.exit_code == common.EXIT_BLOCKED else '실패'}: {e}", file=sys.stderr)
        return e.exit_code
    except (OSError, ValueError, SyntaxError) as e:
        if getattr(args, "json", False):
            print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}", "exit_code": common.EXIT_FAIL}, ensure_ascii=False))
        print(f"실패: {type(e).__name__}: {e}", file=sys.stderr)
        return common.EXIT_FAIL


if __name__ == "__main__":
    sys.exit(main())
