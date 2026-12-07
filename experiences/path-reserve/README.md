# SYNK PATH 사전예약 (`experiences/path-reserve/`)

공개 주소: `https://synk.im/reserve/path/`. 이 폴더 안의 파일만으로 돌아가는 정적 쪽이다(다른 폴더를 부르지 않는다).

| 파일 | 하는 일 |
|---|---|
| `index.html` | 화면 짜임. 기본 글은 한국어이고 `data-t`, `data-t-attr`로 `copy.mjs` 글을 얹는다. |
| `copy.mjs` | 화면 글(`ko`, `en`)과 구글 폼 규격(`FORM`, `INTERESTS`). 문구는 확정 문구표 그대로다. |
| `app.mjs` | 언어 고르기, 들어온 곳, 확인, 보내기, 완료 판, 친구에게 보내기. 순수 함수는 내보내서 시험한다. |
| `style.css` | 딥 에스프레소 첫 칸 + 아이보리 미리 보기 칸. |
| `og.html` | 1200x630 OG 카드 캡처용 틀. |
| `assets/` | `SUIT.woff2`, `InterTight.woff2`(path-vr-expo 글꼴 복사), `hero.webp`(path-vr-expo `cinema/poster_eunjeong.webp` 복사). |
| `tests/path_reserve.test.mjs` | 폼 규격, 문구 키 맞춤, 금지 표현, 순수 함수, 짜임 시험. |

## 보내는 내용

홈페이지 문의 구글 폼 `formResponse`에 `no-cors`로 바로 보낸다. 받는 쪽 집계는
`docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs`의 `app-reserve`다.

```
[SYNK 사전예약]
관심: 유학 · 취업
들어온 곳: <from> · 화면 언어 한국어|영어
다시 등록: ...   (이메일을 고쳐 다시 보낸 때만)
```

- `?from=`은 영소문자, 숫자, 하이픈 40자까지(아니면 `path-reserve`). 호텔 프런트 실사 VR 완료 카드는 `?from=path-workday&lang=ko`로, 해외영업과 무역 실사 VR 완료 카드는 `?from=path-trade-vr&lang=ko`로, 의료 코디네이터 실사 VR 완료 카드는 `?from=path-medical-vr&lang=ko`로, K-뷰티 어드바이저 실사 VR 완료 카드는 `?from=path-kbeauty-vr&lang=ko`로, 카페 바리스타 실사 VR 완료 카드는 `?from=path-cafe-vr&lang=ko`로, 요양보호사 면접 연습 완료 화면은 `?from=path-care-interview&lang=ko`로, 통합 로비는 `?from=path-vr-hub&lang=ko`로 들어온다. 머리줄 실사 VR 링크와 미리 보기 칸의 주 단추는 통합 로비(`/path/vr/`)로 가고, 그 아래 칩으로 다섯 체험(`/path/workday/`, `/path/trade/`, `/path/medical/`, `/path/kbeauty/`, `/path/cafe/`)과 앱 미리 보기(`/path/app/`)에 바로 갈 수 있다. 영어 화면에서는 VR 링크에 `?lang=en`이 붙는다.
- `?lang=ko|en`, 없으면 기기 언어가 `ko`로 시작할 때 한국어, 아니면 영어.
- 폼 칸 이름이나 표시 글을 한 글자라도 바꾸면 받는 쪽이 사람이 읽는 쪽으로 넘긴다. 바꿀 때는 받는 쪽과 시험을 함께 고친다.
- 화면 글에는 가운뎃점, 줄표, 금지 낱말을 쓰지 않는다. 관심 줄의 구분 글자는 받는 쪽 규격이라 `app.mjs` 안에만 있다.

## 시험

```
node --test experiences/path-reserve/tests/path_reserve.test.mjs
```

로컬로 보려면 이 폴더를 정적 서버로 열면 된다(예: `npx serve experiences/path-reserve`). 구글 폼으로 실제 보내지 않으려면 개발자 도구에서 네트워크를 막고 본다.
