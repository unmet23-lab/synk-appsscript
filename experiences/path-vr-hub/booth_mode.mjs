// Offline expo / university booth kiosk mode (?booth=1) helper.
// Handles idle attract screen timing, 6-workplace highlight slides, and safe next-visitor reset.
import { STAMP_STORAGE_KEY } from './passport_card.mjs?v=3';
import { PRACTICED_STORAGE_KEY } from './shadow_recorder.mjs?v=3';

export const BOOTH_SESSION_KEY = 'synk-path-vr-booth';
export const DEFAULT_BOOTH_IDLE_SEC = 30;
export const MIN_BOOTH_IDLE_SEC = 10;
export const MAX_BOOTH_IDLE_SEC = 300;

export const BOOTH_SLIDES = Object.freeze([
  { id: 'hotel', img: 'assets/cards/hotel.webp' },
  { id: 'trade', img: 'assets/cards/trade.webp' },
  { id: 'medical', img: 'assets/cards/medical.webp' },
  { id: 'kbeauty', img: 'assets/cards/kbeauty.webp' },
  { id: 'cafe', img: 'assets/cards/cafe.webp' },
  { id: 'startup', img: 'assets/cards/startup.webp' },
]);

function clampIdleSec(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0
    ? Math.min(MAX_BOOTH_IDLE_SEC, Math.max(MIN_BOOTH_IDLE_SEC, Math.round(n)))
    : DEFAULT_BOOTH_IDLE_SEC;
}

export function parseBoothConfig(search = '', session = null) {
  const store = session || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  const params = new URLSearchParams(search || '');
  const hasBooth = params.has('booth');
  const rawBooth = String(params.get('booth') || '').trim().toLowerCase();

  if (hasBooth && (rawBooth === '0' || rawBooth === 'false' || rawBooth === 'off')) {
    if (store) { try { store.removeItem(BOOTH_SESSION_KEY); } catch {} }
    return { enabled: false, idleSec: DEFAULT_BOOTH_IDLE_SEC, startAttract: false };
  }

  if (rawBooth === '1' || rawBooth === 'true' || rawBooth === 'on') {
    const idleSec = clampIdleSec(params.get('idle'));
    const startAttract = params.get('attract') === '1';
    if (store) {
      try { store.setItem(BOOTH_SESSION_KEY, JSON.stringify({ enabled: true, idleSec })); } catch {}
    }
    return { enabled: true, idleSec, startAttract };
  }

  if (!hasBooth && store) {
    try {
      const raw = store.getItem(BOOTH_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.enabled === true) {
          const idleSec = params.has('idle') ? clampIdleSec(params.get('idle')) : clampIdleSec(parsed.idleSec);
          const startAttract = params.get('attract') === '1';
          return { enabled: true, idleSec, startAttract };
        }
      }
    } catch {}
  }

  return { enabled: false, idleSec: DEFAULT_BOOTH_IDLE_SEC, startAttract: false };
}

export function withBoothParams(href, boothCfg = null) {
  if (!href || !boothCfg?.enabled) return href;
  const [base, hash = ''] = String(href).split('#');
  if (/(?:^|[?&])booth=/.test(base)) return href;
  const sep = base.includes('?') ? '&' : '?';
  const idleSec = clampIdleSec(boothCfg.idleSec);
  const extra = idleSec !== DEFAULT_BOOTH_IDLE_SEC ? `booth=1&idle=${idleSec}` : 'booth=1';
  return `${base}${sep}${extra}${hash ? `#${hash}` : ''}`;
}

export function resetBoothStorage(storage = null) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    store.removeItem(STAMP_STORAGE_KEY);
    store.removeItem(PRACTICED_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export const BOOTH_COPY = Object.freeze({
  ko: {
    barBadge: '박람회 키오스크 모드',
    barInfo: '손님이 {sec}초 동안 조작하지 않으면 대기 화면으로 돌아가며 앞 손님 기록을 자동으로 비웁니다.',
    attractBtn: '대기 화면 보기',
    resetBtn: '다음 손님 초기화',
    resetToast: '새 손님용으로 체험 기록을 비웠습니다',
    attractTag: 'SYNK PATH 한국 일터 실사 VR',
    attractTitle: '한국 일터의 첫 출근을 지금 바로 겪어 보세요',
    attractSub: '호텔, 무역, 국제진료실, K-뷰티, 카페, IT 스타트업까지 화면 속 인물과 직접 한국어로 대화하는 실사 VR 체험입니다.',
    attractTap: '화면을 터치해 새 체험 시작하기',
    attractQrHint: '내 휴대폰으로 이어서 보려면 QR을 찍어 보세요',
    attractDialogLabel: '박람회 무인 대기 화면',
  },
  mn: {
    barBadge: 'Үзэсгэлэнгийн киоск горим',
    barInfo: '{sec} секундийн турш дэлгэцэнд хүрэхгүй бол хүлээлгийн дэлгэц рүү шилжиж өмнөх зочны бүртгэлийг цэвэрлэнэ.',
    attractBtn: 'Хүлээлгийн дэлгэц',
    resetBtn: 'Дараагийн зочинд бэлдэх',
    resetToast: 'Шинэ зочинд зориулж туршлагын бүртгэлийг цэвэрлэлээ',
    attractTag: 'SYNK PATH Солонгос ажлын бодит VR',
    attractTitle: 'Солонгос дахь анхны ажлын өдрөө одоо туршаарай',
    attractSub: 'Зочид буудал, худалдаа, эмнэлэг, K-Beauty, кафе, IT стартап хүртэл дэлгэц дээрх хүнтэй солонгосоор шууд ярина.',
    attractTap: 'Дэлгэц дээр дарж шинэ туршлага эхлүүлэх',
    attractQrHint: 'Өөрийн утсаараа үргэлжлүүлэх бол QR уншуулна уу',
    attractDialogLabel: 'Үзэсгэлэнгийн хүлээлгийн дэлгэц',
  },
  en: {
    barBadge: 'Expo Kiosk Mode',
    barInfo: 'Returns to the attract screen after {sec}s idle and clears the previous visitor automatically.',
    attractBtn: 'Show attract screen',
    resetBtn: 'Reset for next visitor',
    resetToast: 'Cleared local progress for the next visitor',
    attractTag: 'SYNK PATH Live VR Korean Workplaces',
    attractTitle: 'Experience your first day at a Korean workplace now',
    attractSub: 'Speak Korean face-to-face across six live-action workplaces: Hotel, Trade, Clinic, K-Beauty, Cafe, and IT Startup.',
    attractTap: 'Tap anywhere to start a fresh session',
    attractQrHint: 'Scan QR to continue on your own phone',
    attractDialogLabel: 'Expo kiosk attract screen',
  },
  vi: {
    barBadge: 'Chế độ Kiosk sự kiện',
    barInfo: 'Tự động quay về màn hình chờ sau {sec} giây không thao tác và làm mới cho khách tiếp theo.',
    attractBtn: 'Mở màn hình chờ',
    resetBtn: 'Làm mới cho khách sau',
    resetToast: 'Đã làm mới dữ liệu cho lượt trải nghiệm tiếp theo',
    attractTag: 'SYNK PATH VR thực cảnh nơi làm việc Hàn Quốc',
    attractTitle: 'Trải nghiệm ngay ngày đầu làm việc tại Hàn Quốc',
    attractSub: 'Đối thoại trực tiếp bằng tiếng Hàn tại sáu nơi làm việc thực cảnh: Khách sạn, Xuất nhập khẩu, Phòng khám, K-Beauty, Cà phê và IT Startup.',
    attractTap: 'Chạm màn hình để bắt đầu lượt trải nghiệm mới',
    attractQrHint: 'Quét mã QR để tiếp tục trên điện thoại của bạn',
    attractDialogLabel: 'Màn hình chờ sự kiện',
  },
});
