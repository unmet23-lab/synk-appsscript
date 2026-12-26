// 프로젝트 자료(studio.assets)의 용도와 전체 상한을 한곳에 둔다(12-24 손끝과 선물 설계 5절).
// 컷 클립(cut) · 보너스 꾸러미(bonus) · 선물(gift) 파일은 제 칸으로만 손님에게 열린다. 다른 칸(소식 · 장면 · 콘셉트 · 참고 자료 · 룩 보드 · 방향 안 · 시안 예시)에 붙이면
// 사람이 확인하기 전 파일이 그 칸을 따라 먼저 열리거나, 제 칸의 정리가 다른 칸이 쓰는 파일을 지우게 된다.
// 이 파일은 아무것도 가져오지 않는다 — 어느 모듈이 먼저 열려도 상한 값이 비지 않게.
export const STUDIO_ASSET_LIMIT=160;
const PRIVATE=new Set(['cut','bonus','gift']);
export const privatePurpose=asset=>PRIVATE.has(asset?.purpose);
