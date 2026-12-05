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
  python -X utf8 tools/코랩.py 원격 상태|도구목록|실행 [<py|ipynb>] [--gpu t4] [--시간 3600] [--토큰파일 f] [--공개안전확인] [--hf토큰전달]
         (원격 실행은 짧은 코드용이다. 드라이브 노트북은 연결 때 사람이 승인해야 해서 코랩 화면에서 돌린다.
          --hf토큰전달은 SYNK_COLAB_HF_TOKEN이나 로그인한 허깅페이스 토큰을 첫 실행 요청에 한 번 실어 원격 런타임 메모리에서만 쓰고,
          성공·실패와 무관하게 끝(finally)에서 지운 뒤 런타임도 지운다. 결과·기록·오류 글에는 토큰을 가려 남기지 않는다.
          계정 전체 토큰 대신 그 비공개 Dataset 하나만 읽고 쓸 수 있는 Fine-grained 토큰을 쓰기를 권한다.
          그러면 STORAGE = "hf"인 노트북을 팝업 없이 원격으로 돌릴 수 있다. ipynb의 HF_REPO_ID는 지금 설정한 저장소로 맞춰 보낸다)

끝 코드: 0 됨(열렸나는 유료 열림) / 1 실패 / 2 막음(안전 가드, 유료 닫힘, 잔액 모자람)
상태 자리: %LOCALAPPDATA%/synk/코랩/ (시험은 SYNK_COLAB_STATE). 드라이브 자리: SYNK_COLAB_DRIVE_ROOT.
시험: python -X utf8 tests/코랩.test.py   쓰는 법: docs/코랩_자동화_가이드.md
"""
import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from colab import build_notebooks, common, hf_storage, integrations, job_specs, remote_client  # noqa: E402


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


def 원격(args):
    if args.할일 == "실행":            # 토큰을 읽거나 런타임을 켜기 전에 보낼 파일과 GPU 조건부터 본다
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
        plan = common.resolve_gpu_plan(args.gpu, common.load_ccu_snapshot(), (), estimated_ccu=ccu_need)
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
    client = remote_client.ColabMcpClient(remote_client.load_access_token(args.토큰파일))
    if args.할일 == "실행":
        덧 = {}
        if hf토큰:                           # 토큰은 첫 칸에서 메모리에만 넣고, 성공·실패와 무관하게 run_remote_job의 finally가 지운다
            일, 덧 = hf토큰_감싸기(일, hf토큰), {"cleanup_code": HF_BURN_CELL}
        try:
            r = remote_client.run_remote_job(client, plan["gpu"], timeout=args.시간, **일, **덧)
        except Exception as e:
            if not hf토큰:
                raise
            글 = hf_storage._scrub(str(e), hf토큰)           # 오류 글에 토큰이 섞여 나가지 않게 가리되, 오류 종류와 끝 코드는 그대로 둔다
            if isinstance(e, common.ColabError):
                raise type(e)(글) from None
            raise common.ColabError(f"{type(e).__name__}: {글}") from None
        finally:
            일 = None                        # 토큰이 든 셀을 바로 버린다
        if hf토큰:
            r = _토큰가림(r, hf토큰)
            hf토큰 = None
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
    else:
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
    if any(ch.isspace() for ch in tok) or not 8 <= len(tok) <= 400:
        raise common.ColabError("허깅페이스 토큰 꼴이 잘못됐다. 앞뒤 공백이나 줄바꿈 없이 토큰 한 줄만 넣는다")
    return tok


def hf토큰_감싸기(일, token):
    """원격 런타임 메모리에만 토큰을 넣는 첫 셀을 붙인다. 지우는 코드(HF_BURN_CELL)는 run_remote_job의 cleanup_code로 넘겨
    본문이 실패하거나 시간을 넘겨도 런타임을 지우기 직전에 꼭 돈다."""
    inject = ("import os as _synk_os\n"
              f"_synk_os.environ['HF_TOKEN'] = {token!r}\n"
              "del _synk_os\n")
    cell = lambda src: {"cell_type": "code", "metadata": {}, "source": src, "outputs": [], "execution_count": None}
    if "notebook" in 일:
        nb = dict(일["notebook"])
        nb["cells"] = [cell(inject), *(nb.get("cells") or [])]
    else:
        nb = {"cells": [cell(inject), cell(일["code"])], "metadata": {}, "nbformat": 4, "nbformat_minor": 5}
    return {"notebook": nb}


def _토큰가림(value, token):
    """원격 결과 안의 글에서 토큰을 가린다."""
    if isinstance(value, str):
        return hf_storage._scrub(value, token)
    if isinstance(value, dict):
        return {k: _토큰가림(v, token) for k, v in value.items()}
    if isinstance(value, list):
        return [_토큰가림(v, token) for v in value]
    return value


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
    p.add_argument("할일", choices=("상태", "도구목록", "실행"))
    p.add_argument("파일", nargs="?")
    p.add_argument("--gpu", default="t4", choices=common.GPU_CHOICES)
    p.add_argument("--시간", type=int, default=3600)
    p.add_argument("--토큰파일")
    p.add_argument("--공개안전확인", action="store_true")
    p.add_argument("--hf토큰전달", action="store_true")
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
