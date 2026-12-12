// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = "@synklab.vn";
export const TITLE = "Trong phim Hàn, bạn sẽ đóng vai nào?";
export const SUB = "Tháng sinh + Màu yêu thích";
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['차가운', '다정한', '엉뚱한', '카리스마'],
  ['재벌', '의사', '형사', '배우'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: "Tháng 4 + Đen", ko: "다정한 재벌" };
export const STEP1 = "1. Tháng sinh";
export const ROWS1: Pick[] = [
  { mn: "Tháng 1–3", ko: "차가운", mean: "lạnh lùng" },
  { mn: "Tháng 4–6", ko: "다정한", mean: "ấm áp, dịu dàng" },
  { mn: "Tháng 7–9", ko: "엉뚱한", mean: "tưng tửng, hài hước" },
  { mn: "Tháng 10–12", ko: "카리스마", mean: "cuốn hút, khí chất" },
];
export const STEP2 = "2. Màu yêu thích";
export const ROWS2: Pick[] = [
  { mn: "Đen", ko: "재벌", mean: "tài phiệt" },
  { mn: "Trắng", ko: "의사", mean: "bác sĩ" },
  { mn: "Xanh dương", ko: "형사", mean: "cảnh sát hình sự" },
  { mn: "Đỏ", ko: "배우", mean: "diễn viên" },
];
export const EX1: Example = { eq: "Tháng 4 + Đen", ko: "다정한 재벌", mean: "Tài phiệt ấm áp" };
export const EX2: Example = { eq: "Tháng 11 + Xanh dương", ko: "카리스마 형사", mean: "Cảnh sát khí chất" };
export const CTA = {
  act: "Bình luận vai diễn của bạn bên dưới nhé!",
  badges: ['다정한 재벌', '카리스마 형사'],
  sub: "Gửi cho bạn bè để xem vai của họ!",
} as const;
