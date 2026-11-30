// Reference products and a manual source-review ledger. No live route, reservation or total-cost claims.
export const REAL_COURSE_META = Object.freeze({
  "version": 1,
  "area": "서울 종로·안국·인사동·북촌",
  "verifiedAt": "2026-11-30",
  "freshnessDays": 30,
  "sourceKind": "official-web-notices",
  "liveAvailability": false,
  "routeDurationVerified": false,
  "refreshMode": "manual",
  "priceNote": "선택한 예시 메뉴와 일반 관람의 표시금액만 더해요. 인원별 총비용이나 최저비용이 아니에요.",
  "timeNote": "체류시간과 이동 여유는 계획을 위한 입력값이에요. 실제 보행시간·대기시간은 확인되지 않았어요.",
  "reviewNote": "공식 안내와 기간이 바뀌면 담당자가 원문을 다시 확인해요. 재확인 날짜는 운영 보장 기한이 아니에요."
});

export const REAL_COURSE_OFFERINGS = Object.freeze({
  "gaeseong-mandu-koong": {
    "kind": "sample",
    "label": "개성 만둣국",
    "amount": 15000,
    "currency": "KRW",
    "unit": "menu-item",
    "taxStatus": "not-stated",
    "sourceUrl": "https://www.koong.co.kr/2020/menuinfo/meals.php",
    "verifiedAt": "2026-11-30",
    "availabilityNote": "메뉴 1개 표시가격이에요. 인분·세금·주문 가능 여부는 매장 확인이 필요해요."
  }
});

export const REAL_COURSE_RECHECKS = Object.freeze([
  {
    "placeId": "gaeseong-mandu-koong",
    "name": "개성만두 궁",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://www.koong.co.kr/2020/menuinfo/meals.php",
      "https://www.koong.co.kr/2020/storeinfo/headoffice.php",
      "https://korean.visitseoul.net/restaurants/%EA%B6%81/KOP011155"
    ],
    "note": "매장·관광 안내의 마감시간 차이, 요일별 마지막 주문, 메뉴 표시가격·인분·세금을 재확인해요."
  },
  {
    "placeId": "balwoo-gongyang",
    "name": "발우공양",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://korean.visitseoul.net/restaurants/%EB%B0%9C%EC%9A%B0-%EA%B3%B5%EC%96%91/KOP030871"
    ],
    "note": "점심 1·2부의 시작 시각에 맞춘 입장·예약 조건과 코스의 인원 단위·세금을 확인하기 전에는 표시가격을 합산하지 않아요."
  },
  {
    "placeId": "kyungin-traditional-teahouse",
    "name": "경인미술관 전통다원",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://korean.visitseoul.net/restaurants/%EA%B2%BD%EC%9D%B8%EB%AF%B8%EC%88%A0%EA%B4%80%EC%A0%84%ED%86%B5%EB%8B%A4%EC%9B%90/KOP010878"
    ],
    "note": "차 메뉴별 가격·인분·세금, 마지막 주문과 명절 휴무 범위를 확인해요."
  },
  {
    "placeId": "osulloc-bukchon",
    "name": "오설록 티하우스 북촌점",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://www.osulloc.com/kr/ko/store-introduction/312"
    ],
    "note": "일반 음료 메뉴가격과 티코스 인원·예약·제공시간을 확인해요. 브랜드 안내와 연결 예약 서비스의 시간 범위도 대조해요."
  },
  {
    "placeId": "nine-tree-insadong",
    "name": "나인트리 바이 파르나스 서울 인사동",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://www.ninetreehotels.com/ko/insadong/room/standard-double"
    ],
    "note": "체크인·체크아웃과 방문 영업시간을 구분해요. 날짜·객실·인원별 요금은 코스 금액에서 제외해요."
  },
  {
    "placeId": "orakai-insadong-suites",
    "name": "오라카이 인사동 스위츠",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://insa.orakaihotels.com/kr/page/view.asp?page_code=guest%5Finfo"
    ],
    "note": "체크인·체크아웃과 방문 영업시간을 구분해요. 날짜·객실·인원별 요금은 코스 금액에서 제외해요."
  },
  {
    "placeId": "seoul-museum-craft-art",
    "name": "서울공예박물관",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://craftmuseum.seoul.go.kr/preview/visit"
    ],
    "note": "2027년 1월 야간개관 확대 시간표, 부분 휴관 공지와 대관전시·예약 프로그램의 별도 조건을 확인해요."
  },
  {
    "placeId": "unhyeongung",
    "name": "운현궁",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://www.unhyeongung.or.kr/sub/introduce/preview.php",
      "https://korean.visitseoul.net/attractions/%EC%9A%B4%ED%98%84%EA%B6%81_/471"
    ],
    "note": "동절기 운영과 공휴일 적용 여부, 새 야간 개방 공지가 있는지 확인해요."
  },
  {
    "placeId": "gyeongbokgung",
    "name": "경복궁",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://royal.khs.go.kr/ROYAL/contents/R703000000.do",
      "https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260930144202825885&schM=view",
      "https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260528151556017843&schM=view",
      "https://royal.khs.go.kr/ROYAL/contents/R707000000.do?schGroupCode=gbg"
    ],
    "note": "1월 운영시간, 매월 마지막 수요일 무료와 매주 수요일 무료 확대 여부, 휴궁일을 함께 확인해요."
  },
  {
    "placeId": "changgyeonggung",
    "name": "창경궁",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://royal.khs.go.kr/ROYAL/contents/R703000000.do",
      "https://royal.khs.go.kr/ROYAL/contents/R702000000.do?schGroupCode=cgg",
      "https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20261007095901706396&schM=view",
      "https://royal.khs.go.kr/ROYAL/contents/R707000000.do?schGroupCode=cgg"
    ],
    "note": "매주 수요일 무료 관람, 야간개방구역 이동시간과 대온실 개방, 휴궁일을 함께 확인해요."
  },
  {
    "placeId": "national-folk-museum",
    "name": "국립민속박물관 본관",
    "verifiedAt": "2026-11-30",
    "reviewBy": "2026-12-30",
    "sourceUrls": [
      "https://nfm.go.kr/home/subIndex/1239.do"
    ],
    "note": "상설전시관1 휴관 종료 예정일(12.21)과 실제 재개, 동절기 시간과 옥외 내부 제한을 확인해요."
  }
]);

export const REAL_COURSE_PERIODS = Object.freeze([
  {
    "id": "gyeongbokgung-winter-hours",
    "placeIds": [
      "gyeongbokgung"
    ],
    "kind": "season-change",
    "startsOn": "2026-11-01",
    "reviewOn": "2026-12-30",
    "sourceUrl": "https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260930144202825885&schM=view",
    "verifiedAt": "2026-11-30",
    "note": "11월 일반 관람 09:00~17:00, 입장마감 16:00으로 바뀌어요."
  },
  {
    "id": "changgyeonggung-night-area",
    "placeIds": [
      "changgyeonggung"
    ],
    "kind": "season-change",
    "startsOn": "2026-11-01",
    "reviewOn": "2026-12-30",
    "sourceUrl": "https://royal.khs.go.kr/ROYAL/contents/R702000000.do?schGroupCode=cgg",
    "verifiedAt": "2026-11-30",
    "note": "11~1월은 17:30부터 야간 공개 구역으로 제한되고, 12~1월에는 18:00부터 대온실 내부를 열지 않아요."
  },
  {
    "id": "folk-winter-hours",
    "placeIds": [
      "national-folk-museum"
    ],
    "kind": "season-change",
    "startsOn": "2026-11-01",
    "reviewOn": "2026-12-30",
    "sourceUrl": "https://nfm.go.kr/home/subIndex/1239.do",
    "verifiedAt": "2026-11-30",
    "note": "11~2월 09:00~17:00, 종료 1시간 전 입장마감이며 수요일 야간 연장은 운영하지 않아요."
  },
  {
    "id": "folk-hall1-closure",
    "placeIds": [
      "national-folk-museum"
    ],
    "kind": "partial-closure",
    "from": "2026-09-30",
    "through": "2026-12-21",
    "endIsTentative": true,
    "reviewOn": "2026-12-21",
    "sourceUrl": "https://nfm.go.kr/home/subIndex/1239.do",
    "verifiedAt": "2026-11-30",
    "note": "상설전시관1 휴관 종료는 12월 21일 예정이에요. 확정 재개일로 사용하지 않아요."
  }
]);
