//! `studio3d` 실사 3D 스튜디오 테마: Blender로 구운 1920×1080 플레이트 위에 OLED 브리핑 · B-roll,
//! 미니멀 방송 바, 실시간 RMS 마이크 LED, 16:9 시네마 자막을 얹는다. 0..돌리 길이 구간은 와이드→고정
//! 돌리인 영상 위에 전체 프레임을 합성하고, 그 뒤로는 classic과 같은 베이스 캐시 + dirty rect 경로를 쓴다.
//! 9:16(1080×1920) 쇼츠는 같은 경로에 세로 전용 헤더 · OLED 판(실시간 스펙트럼 · 풀버전 푸터) · 시네마 자막 카드 하나를 쓴다
//! (유튜브 쇼츠 · 릴스 · 틱톡의 오른쪽 아이콘 x > 940, 아래 채널 · 설명 y > 1530 구역을 비운다).
use super::{fmt_time, Renderer};
use crate::broll::{FrameSource, VideoDecoder};
use crate::canvas::{hex, Canvas, Rect, Rgb};
use crate::manifest::{AssetKind, Layout, Mode, PlannedStudio, Speaker};
use crate::text::Face;
use crate::wav::BARS;
use crate::yuv::Region;
use std::path::{Path, PathBuf};

pub const OLED_BG: Rgb = hex(0x050608);
pub const OLED_BG_HEX: &str = "050608";
const INK: Rgb = hex(0xFBF7F0);
const BRIEF: Rgb = hex(0xC8C4BC);
const HEAD: Rgb = hex(0xE5E1D8);
const TIMER_FG: Rgb = hex(0xD8D4CC);
const TIMER_DIM: Rgb = hex(0x787570);
const AMBER: Rgb = hex(0xF0AD3E);
const SBLUE: Rgb = hex(0x60A5FA);
const LABEL: Rgb = hex(0xAEA9A0);
const ACTIVE: Rgb = hex(0xF8F6F2);
const INACTIVE: Rgb = hex(0x8A867E);
const POINT: Rgb = hex(0xF4F1EA);
const NOTE: Rgb = hex(0x9CA3AF);
const SUBLINE: Rgb = hex(0xE5E1D8);
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/// 상단 방송 바 비네트(위 0.58 → 아래 0).
const TOP_VIGNETTE: Rect = Rect::new(0, 0, 1920, 112);
const TOP_VIGNETTE_ALPHA: u8 = 148;
/// 하단 자막 비네트(위 0 → 아래 212).
const BOTTOM_VIGNETTE: Rect = Rect::new(0, 840, 1920, 240);
const BOTTOM_VIGNETTE_ALPHA: u8 = 212;
/// 16:9 시네마 자막: SUIT SemiBold 42px, 균형 2줄, 가운데 스모크드 글래스 카드.
/// 최대 카드 폭 780 + 34×2 = 848px(x 536..1384)라 좌우 물컵과 마이크 LED(왼쪽 ≤ 462, 오른쪽 ≥ 1385)를 덮지 않는다.
const SUB_PX: f32 = 42.0;
const SUB_LINE_H: i32 = 56;
const SUB_MAX_W: f32 = 780.0;
const SUB_PAD_X: i32 = 34;
/// 카드 위쪽 안 여백(화자 강조 바 포함).
const SUB_PAD_TOP: i32 = 28;
const SUB_PAD_BOTTOM: i32 = 20;
/// 카드 아래 끝 = 1080 − 42 = 1038(유튜브 하단 바 위 안전 여백).
const SUB_BOTTOM_MARGIN: i32 = 42;
const SUB_CARD_BG: Rgb = hex(0x07080B);
const SUB_CARD_ALPHA: u8 = 216;
const SUB_CARD_BORDER: Rgb = hex(0xFBF7F0);
const SUB_CARD_BORDER_ALPHA: u8 = 30;
const SUB_CARD_RADIUS: i32 = 14;
const SUB_MIN_CARD_W: i32 = 240;

// ---------- 9:16 세로(쇼츠) 전용 ----------
/// 상단 헤더 비네트(위 156 → 아래 0). 쇼츠 상단 UI(0~120px) 아래에 헤더를 앉힌다.
const P_TOP_VIGNETTE: Rect = Rect::new(0, 0, 1080, 224);
const P_TOP_VIGNETTE_ALPHA: u8 = 156;
/// 하단 비네트(위 0 → 아래 224): 쇼츠 하단 흰 글씨 가독성용. 마이크 LED(y ≈ 840..1150)는 누르지 않는다.
const P_BOTTOM_VIGNETTE: Rect = Rect::new(0, 1460, 1080, 460);
const P_BOTTOM_VIGNETTE_ALPHA: u8 = 224;
/// 세로 시네마 자막: SUIT SemiBold 44px. 최대 카드 폭 728 + 36×2 = 800px(x 140..940)라 오른쪽 아이콘 열과 겹치지 않는다.
const P_SUB_PX: f32 = 44.0;
const P_SUB_LINE_H: i32 = 58;
const P_SUB_MAX_W: f32 = 728.0;
const P_SUB_PAD_X: i32 = 36;
const P_SUB_PAD_TOP: i32 = 30;
const P_SUB_PAD_BOTTOM: i32 = 22;
/// 카드 아래 끝 고정(본편 안내 필 바로 위).
const P_SUB_BOX_BOTTOM: i32 = 1438;
const P_SUB_CARD_ALPHA: u8 = 222;
const P_SUB_CARD_BORDER_ALPHA: u8 = 34;
const P_SUB_CARD_RADIUS: i32 = 16;
/// 본편 안내 필: y 1460..1498(쇼츠 하단 UI 1530 위), 화면 가운데.
/// 세로 OLED 안쪽 여백과 하단 실시간 스펙트럼 띠(푸터 위).
const P_OLED_PAD_X: i32 = 44;
const P_OLED_PAD_Y: i32 = 36;
const P_WAVE_UP: i32 = 108;
const P_WAVE_H: i32 = 56;
const P_WAVE_MIN: i32 = 4;
const P_WAVE_MAX: i32 = 52;
const P_POINT: Rgb = hex(0xCBD5E1);
const P_FULL_TEXT: &str = "풀버전 @synkbrief";
const P_HEADER_TAG: &str = "AI 시대 트렌드 분석";

pub(super) struct Led {
    pub px: Vec<u8>,
    pub rect: Rect,
}

/// 돌리 영상 디코더. 0..len 구간에서만 열고, 비순차 요청(뒤로 가기)이면 다시 열어 순차로 전진한다.
pub(super) struct Dolly {
    path: PathBuf,
    pub rects: Vec<[f64; 4]>,
    dec: Option<VideoDecoder>,
    buf: Vec<u8>,
    cur: Option<u64>,
    next: u64,
    eof: bool,
    pub opens: u32,
    w: usize,
    h: usize,
}

impl Dolly {
    pub fn len(&self) -> u64 {
        self.rects.len() as u64
    }

    pub fn is_open(&self) -> bool {
        self.dec.is_some() || !self.buf.is_empty()
    }

    /// f번째 돌리 프레임을 buf에 둔다. 영상이 짧으면 마지막 프레임을 유지한다.
    fn seek(&mut self, f: u64) -> Result<&[u8], String> {
        if self.cur == Some(f) && !self.buf.is_empty() {
            return Ok(&self.buf);
        }
        let backwards = self.cur.is_some_and(|c| f < c);
        if self.cur.is_none() || backwards {
            self.close()?;
            self.dec = Some(VideoDecoder::open(&self.path, self.w, self.h, OLED_BG_HEX)?);
            self.buf = vec![0u8; self.w * self.h * 3];
            self.next = 0;
            self.eof = false;
            self.opens += 1;
        }
        while !self.eof && self.next <= f {
            let dec = self.dec.as_mut().ok_or("돌리 디코더가 닫혀 있습니다")?;
            if dec.read_frame(&mut self.buf)? {
                self.next += 1;
            } else {
                // 자연 종료(디코더가 이미 거둠): 마지막 프레임 유지.
                self.eof = true;
                self.dec = None;
            }
        }
        self.cur = Some(f);
        Ok(&self.buf)
    }

    /// 디코더와 프레임 버퍼를 놓는다. 그 전에 디코더가 낸 오류를 돌려준다.
    pub fn close(&mut self) -> Result<(), String> {
        let r = match self.dec.take() {
            Some(mut d) => d.finish(),
            None => Ok(()),
        };
        self.buf = Vec::new();
        self.cur = None;
        self.eof = false;
        r
    }
}

pub(super) struct Studio {
    pub cfg: PlannedStudio,
    pub oled: Rect,
    /// Speaker as u8 순서(왼쪽 · 오른쪽 · 함께).
    plates: [Vec<u8>; 3],
    pub led_left: Option<Led>,
    pub led_right: Option<Led>,
    pub dolly: Option<Dolly>,
}

fn load_rgb(path: &Path, w: u32, h: u32, what: &str) -> Result<Vec<u8>, String> {
    let img = image::open(path).map_err(|e| format!("studio.{what} 디코딩 실패 {}: {e}", path.display()))?.to_rgb8();
    if img.dimensions() != (w, h) {
        return Err(format!("studio.{what}: 크기가 {w}×{h} 가 아닙니다(받음 {}×{}) {}", img.width(), img.height(), path.display()));
    }
    Ok(img.into_raw())
}

fn rect4(r: [i32; 4]) -> Rect {
    Rect::new(r[0], r[1], r[2], r[3])
}

impl Studio {
    pub fn load(cfg: &PlannedStudio, w: usize, h: usize) -> Result<Studio, String> {
        let (fw, fh) = (w as u32, h as u32);
        let plates = [load_rgb(&cfg.plate_left, fw, fh, "plateLeft")?, load_rgb(&cfg.plate_right, fw, fh, "plateRight")?, load_rgb(&cfg.plate_shared, fw, fh, "plateShared")?];
        let led = |v: &Option<(PathBuf, [i32; 4])>, what: &str| -> Result<Option<Led>, String> {
            match v {
                None => Ok(None),
                Some((p, r)) => Ok(Some(Led { px: load_rgb(p, r[2] as u32, r[3] as u32, what)?, rect: rect4(*r) })),
            }
        };
        let dolly = match &cfg.dolly_video {
            Some(p) if !cfg.dolly_rects.is_empty() => Some(Dolly {
                path: p.clone(),
                rects: cfg.dolly_rects.clone(),
                dec: None,
                buf: Vec::new(),
                cur: None,
                next: 0,
                eof: false,
                opens: 0,
                w,
                h,
            }),
            _ => None,
        };
        Ok(Studio {
            oled: rect4(cfg.oled_rect),
            led_left: led(&cfg.led_left, "ledLeft")?,
            led_right: led(&cfg.led_right, "ledRight")?,
            plates,
            dolly,
            cfg: cfg.clone(),
        })
    }

    pub fn dolly_len(&self) -> u64 {
        self.dolly.as_ref().map_or(0, |d| d.len())
    }

    /// B-roll 박스: single은 OLED 안쪽 12px, split은 그 안을 14px 간격 좌우 2칸.
    pub fn box_rects(&self, layout: Layout) -> Vec<Rect> {
        let inner = self.oled.inset(12);
        match layout {
            Layout::SingleCard => vec![inner],
            Layout::SplitVs => {
                let half = (inner.w - 14) / 2;
                vec![Rect::new(inner.x, inner.y, half, inner.h), Rect::new(inner.x + half + 14, inner.y, inner.w - half - 14, inner.h)]
            }
        }
    }
}

fn accent(sp: Speaker) -> Rgb {
    match sp {
        Speaker::HostRight => SBLUE,
        _ => AMBER,
    }
}

/// 말자막 끝 마침표는 지우되 `...` 말줄임표는 남긴다.
pub fn trim_sub_period(t: &str) -> String {
    let t = t.trim();
    if t.ends_with("...") {
        return t.to_string();
    }
    t.trim_end_matches('.').trim_end().to_string()
}

#[inline]
fn mix(d: u8, c: u8, a: u32) -> u8 {
    ((d as u32 * (255 - a) + c as u32 * a + 127) / 255) as u8
}

impl Renderer {
    pub(super) fn studio_dolly_len(&self) -> u64 {
        self.studio.as_ref().map_or(0, |s| s.dolly_len())
    }

    pub(super) fn studio_in_dolly(&self, f: u64) -> bool {
        f < self.studio_dolly_len()
    }

    /// 돌리 구간을 벗어나면 디코더를 바로 닫아 자원을 놓는다.
    pub(super) fn studio_release_dolly(&mut self, f: u64) -> Result<(), String> {
        if let Some(d) = self.studio.as_mut().and_then(|s| s.dolly.as_mut()) {
            if f >= d.len() && d.is_open() {
                d.close()?;
            }
        }
        Ok(())
    }

    pub(super) fn studio_regions(&self, f: u64, cue: i32) -> Vec<Region> {
        let s = self.studio.as_ref().expect("studio");
        if f < s.dolly_len() {
            return Region::aligned(0, 0, self.w as i32, self.h as i32, self.w, self.h).into_iter().collect();
        }
        let g = &self.geo;
        let mut rects = vec![Rect::new(g.progress.x - 2, g.progress.y - 6, g.progress.w + 4, g.progress.h + 12), self.timer_rect()];
        for led in [&s.led_left, &s.led_right].into_iter().flatten() {
            rects.push(led.rect);
        }
        if cue >= 0 {
            rects.push(s.oled);
        } else if self.portrait() {
            rects.push(Self::wave_rect_portrait(s.oled));
        }
        rects.into_iter().filter_map(|r| Region::aligned(r.x, r.y, r.w, r.h, self.w, self.h)).collect()
    }

    // ---------- 베이스(상태가 바뀔 때만) ----------

    pub(super) fn build_base_studio(&mut self, ch: usize, sp: Speaker, cue: i32, sub: i32) -> Result<Vec<u8>, String> {
        let mut buf = self.studio.as_ref().expect("studio").plates[sp as usize].clone();
        let mut c = Canvas::new(self.w, self.h, &mut buf);
        self.studio_header_static(&mut c, ch);
        self.studio_oled_static(&mut c, ch, sp, cue)?;
        self.studio_subtitle(&mut c, sub);
        Ok(buf)
    }

    fn portrait(&self) -> bool {
        self.plan.mode == Mode::Portrait
    }

    /// 상단 미니멀 방송 바: 비네트 + synk 브리핑 | N부 제목 + 진행 트랙.
    fn studio_header_static(&mut self, c: &mut Canvas, ch: usize) {
        if self.portrait() {
            return self.studio_header_portrait(c);
        }
        c.blend_vgrad(TOP_VIGNETTE, BLACK, TOP_VIGNETTE_ALPHA, 0);
        let chap = self.plan.chapters[ch].clone();
        let corner = if chap.corner_index > 0 { chap.corner_index as usize } else { ch + 1 };
        let baseline = 30.0 + self.fonts.ascent(Face::Bold, 24.0);
        let top = |fs: &crate::text::FontSet, face: Face, px: f32| (baseline - fs.ascent(face, px)).round() as i32;
        let mut x = 64;
        let y = top(&self.fonts, Face::Bold, 24.0);
        x += self.fonts.draw(c, Face::Bold, 24.0, x, y, INK, "synk").round() as i32 + 10;
        let y = top(&self.fonts, Face::Regular, 22.0);
        x += self.fonts.draw(c, Face::Regular, 22.0, x, y, BRIEF, "브리핑").round() as i32 + 16;
        c.fill_rect_alpha(Rect::new(x, baseline.round() as i32 - 16, 1, 18), WHITE, 72);
        x += 17;
        let max = (self.timer_x() + self.timer_min_xmin - 40 - x) as f32;
        let label = self.fonts.ellipsize(Face::Semi, 20.0, &format!("{corner}부  {}", chap.title), max.max(0.0));
        let y = top(&self.fonts, Face::Semi, 20.0);
        self.fonts.draw(c, Face::Semi, 20.0, x, y, HEAD, &label);
        c.fill_rect_alpha(self.geo.progress, WHITE, 41);
    }

    /// 딥 블랙 OLED + 왼쪽 위 은은한 유리 광택(최대 4%).
    fn oled_panel(c: &mut Canvas, o: Rect) {
        c.fill_rect(o, OLED_BG);
        let (gw, gh) = ((o.w as f32 * 0.62).max(1.0), (o.h as f32 * 0.58).max(1.0));
        for y in o.y.max(0)..(o.y + gh as i32).min(c.h as i32) {
            for x in o.x.max(0)..(o.x + gw as i32).min(c.w as i32) {
                let t = 1.0 - ((x - o.x) as f32 / gw + (y - o.y) as f32 / gh);
                if t > 0.0 {
                    c.blend_px(x as usize, y as usize, WHITE, (t * t * 10.0) as u32);
                }
            }
        }
    }

    fn studio_oled_static(&mut self, c: &mut Canvas, ch: usize, sp: Speaker, cue: i32) -> Result<(), String> {
        let o = self.studio.as_ref().expect("studio").oled;
        Self::oled_panel(c, o);
        if cue >= 0 {
            let cue_c = self.plan.cues[cue as usize].clone();
            let rects = self.box_rects(&cue_c);
            for (a, r) in cue_c.assets.iter().zip(rects.iter()) {
                c.fill_rect(*r, OLED_BG);
                if a.kind == AssetKind::Image {
                    let (iw, ih, px) = self.images.fitted(&a.path, r.w as u32, r.h as u32)?;
                    let (iw, ih) = (*iw as i32, *ih as i32);
                    c.blit(px, iw as usize, ih as usize, r.x + (r.w - iw) / 2, r.y + (r.h - ih) / 2);
                }
            }
            return Ok(());
        }
        if self.portrait() {
            self.studio_oled_portrait(c, o, ch, sp);
            return Ok(());
        }
        let chap = self.plan.chapters[ch].clone();
        let corner = if chap.corner_index > 0 { chap.corner_index as usize } else { ch + 1 };
        let (pad_x, pad_y) = (54, 42);
        let ox = o.x + pad_x;
        let inner_w = o.w - pad_x * 2;
        let note = chap.source_note.clone().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        let side_a = chap.side_a_label.clone().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        let side_b = chap.side_b_label.clone().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        let points: Vec<String> = chap.key_points.iter().map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).take(3).collect();
        let has_structured = (side_a.is_some() && side_b.is_some()) || !points.is_empty();
        if !has_structured {
            // 비교판 · 요점이 없는 코너(단독 제목 · 부제)는 OLED 세로 중앙에 묵직하게 앉힌다.
            let sub_opt = chap.subtitle.clone().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
            let title_px = 44.0;
            let title_lh = 56;
            let tlines = self.fonts.wrap(Face::Bold, title_px, &chap.title, inner_w as f32, 2);
            let slines = sub_opt
                .as_deref()
                .map(|s| self.fonts.wrap(Face::Regular, 26.0, s, inner_w as f32, 2))
                .unwrap_or_default();
            let block_h = 3 + 16 + 17 + 22 + tlines.len() as i32 * title_lh + if slines.is_empty() { 0 } else { 22 + slines.len() as i32 * 36 };
            let avail_h = o.h - if note.is_some() { 54 } else { 0 };
            let mut y = o.y + ((avail_h - block_h) / 2).max(pad_y);
            match sp {
                Speaker::HostShared => {
                    c.fill_rect(Rect::new(ox, y, 26, 3), AMBER);
                    c.fill_rect(Rect::new(ox + 26, y, 26, 3), SBLUE);
                }
                _ => c.fill_rect(Rect::new(ox, y, 52, 3), accent(sp)),
            }
            y += 3 + 16;
            let label = self.fonts.ellipsize(Face::Semi, 17.0, &format!("synk 브리핑 · {corner}부"), inner_w as f32);
            self.fonts.draw(c, Face::Semi, 17.0, ox, y, LABEL, &label);
            y += 17 + 22;
            for (i, l) in tlines.iter().enumerate() {
                self.fonts.draw(c, Face::Bold, title_px, ox, y + i as i32 * title_lh, INK, l);
            }
            y += tlines.len() as i32 * title_lh + 22;
            for (i, l) in slines.iter().enumerate() {
                self.fonts.draw(c, Face::Regular, 26.0, ox, y + i as i32 * 36, SUBLINE, l);
            }
            if let Some(n) = note {
                let n = self.fonts.ellipsize(Face::Regular, 18.0, &n, inner_w as f32);
                self.fonts.draw(c, Face::Regular, 18.0, ox, o.bottom() - pad_y - 22, NOTE, &n);
            }
            return Ok(());
        }
        let mut y = o.y + pad_y;
        // 강조선 + 라벨
        match sp {
            Speaker::HostShared => {
                c.fill_rect(Rect::new(ox, y, 26, 3), AMBER);
                c.fill_rect(Rect::new(ox + 26, y, 26, 3), SBLUE);
            }
            _ => c.fill_rect(Rect::new(ox, y, 52, 3), accent(sp)),
        }
        y += 3 + 16;
        let label = self.fonts.ellipsize(Face::Semi, 17.0, &format!("synk 브리핑 · {corner}부"), inner_w as f32);
        self.fonts.draw(c, Face::Semi, 17.0, ox, y, LABEL, &label);
        y += 17 + 22;
        // 큰 제목(최대 2줄)
        let lines = self.fonts.wrap(Face::Bold, 36.0, &chap.title, inner_w as f32, 2);
        for (i, l) in lines.iter().enumerate() {
            self.fonts.draw(c, Face::Bold, 36.0, ox, y + i as i32 * 46, INK, l);
        }
        y += lines.len() as i32 * 46 + 30;
        let body_bottom = o.bottom() - pad_y - if note.is_some() { 36 } else { 0 };
        if let (Some(a), Some(b)) = (side_a, side_b) {
            // 같은 축 2열 비교판
            let gap = 48;
            let col_w = (inner_w - gap) / 2;
            let cols = [
                (ox, AMBER, "입장 A", a, matches!(sp, Speaker::HostLeft | Speaker::HostShared)),
                (ox + col_w + gap, SBLUE, "입장 B", b, matches!(sp, Speaker::HostRight | Speaker::HostShared)),
            ];
            for (x, color, tag, text, active) in cols {
                c.fill_rect(Rect::new(x, y, col_w, 2), color);
                self.fonts.draw(c, Face::Semi, 18.0, x, y + 16, color, tag);
                let max_lines = (((body_bottom - (y + 52)) / 34).clamp(1, 3)) as usize;
                let ls = self.fonts.wrap(Face::Semi, 25.0, &text, col_w as f32, max_lines);
                for (i, l) in ls.iter().enumerate() {
                    self.fonts.draw(c, Face::Semi, 25.0, x, y + 52 + i as i32 * 34, if active { ACTIVE } else { INACTIVE }, l);
                }
            }
        } else if !points.is_empty() {
            // 번호형 요점 목록(가로줄 없이 넉넉한 여백)
            let num_px = 18.0;
            let text_x = ox + 46;
            let tw = (o.right() - pad_x - text_x) as f32;
            let num_color = accent(sp);
            for (i, p) in points.iter().enumerate() {
                if y + 34 > body_bottom {
                    break;
                }
                let max_lines = (((body_bottom - y) / 34).clamp(1, 2)) as usize;
                let ls = self.fonts.wrap(Face::Semi, 25.0, p, tw, max_lines);
                let num_top = y + (self.fonts.ascent(Face::Semi, 25.0) - self.fonts.ascent(Face::Mono, num_px)).round() as i32;
                self.fonts.draw(c, Face::Mono, num_px, ox, num_top, num_color, &format!("{:02}", i + 1));
                for (k, l) in ls.iter().enumerate() {
                    self.fonts.draw(c, Face::Semi, 25.0, text_x, y + k as i32 * 34, POINT, l);
                }
                y += ls.len() as i32 * 34 + 18;
            }
        } else if let Some(sub) = chap.subtitle.clone().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
            let max_lines = (((body_bottom - y) / 40).clamp(1, 3)) as usize;
            let ls = self.fonts.wrap(Face::Semi, 28.0, &sub, inner_w as f32, max_lines);
            for (i, l) in ls.iter().enumerate() {
                self.fonts.draw(c, Face::Semi, 28.0, ox, y + i as i32 * 40, SUBLINE, l);
            }
        }
        if let Some(n) = note {
            let n = self.fonts.ellipsize(Face::Regular, 18.0, &n, inner_w as f32);
            self.fonts.draw(c, Face::Regular, 18.0, ox, o.bottom() - pad_y - 22, NOTE, &n);
        }
        Ok(())
    }

    /// 하단 42px 균형 2줄 시네마 자막을 스모크드 글래스 카드에 얹는다(hardsubs16x9가 켜졌을 때만).
    fn studio_subtitle(&mut self, c: &mut Canvas, sub: i32) {
        if self.portrait() {
            return self.studio_subtitle_portrait(c, sub);
        }
        if !self.studio.as_ref().is_some_and(|s| s.cfg.hardsubs_16x9) {
            return;
        }
        c.blend_vgrad(BOTTOM_VIGNETTE, BLACK, 0, BOTTOM_VIGNETTE_ALPHA);
        if sub < 0 {
            return;
        }
        let s = self.plan.subs[sub as usize].clone();
        let text = trim_sub_period(&s.text);
        let lines = self.fonts.wrap_balanced(Face::Semi, SUB_PX, &text, SUB_MAX_W);
        if lines.is_empty() {
            return;
        }
        let card = self.studio_subtitle_card(&lines);
        let widths: Vec<i32> = lines.iter().map(|l| self.fonts.measure(Face::Semi, SUB_PX, l).round() as i32).collect();
        let cx = self.w as i32 / 2;
        let first_top = card.y + SUB_PAD_TOP;
        let bar = match s.speaker {
            Some(Speaker::HostLeft) => AMBER,
            Some(Speaker::HostRight) => SBLUE,
            _ => WHITE,
        };
        c.blend_round_rect(card, SUB_CARD_RADIUS, SUB_CARD_BG, SUB_CARD_ALPHA);
        c.blend_round_rect_border(card, SUB_CARD_RADIUS, SUB_CARD_BORDER, SUB_CARD_BORDER_ALPHA);
        c.round_rect(Rect::new(cx - 22, card.y + 11, 44, 3), 1, bar);
        for (i, (l, lw)) in lines.iter().zip(widths).enumerate() {
            let (x, y) = (cx - lw / 2, first_top + i as i32 * SUB_LINE_H);
            self.fonts.draw_alpha(c, Face::Semi, SUB_PX, x, y + 2, BLACK, 185, l);
            self.fonts.draw(c, Face::Semi, SUB_PX, x, y, INK, l);
        }
    }

    /// 자막 줄들을 담는 카드 사각형. 아래 끝은 고정(1038), 줄 수만큼 위로 자라고 폭은 가장 긴 줄에 맞춘다.
    fn studio_subtitle_card(&mut self, lines: &[String]) -> Rect {
        let max_lw = lines.iter().map(|l| self.fonts.measure(Face::Semi, SUB_PX, l).round() as i32).max().unwrap_or(0);
        let glyph_h = (SUB_PX * 1.18).round() as i32;
        let box_bottom = self.h as i32 - SUB_BOTTOM_MARGIN;
        let last_top = box_bottom - SUB_PAD_BOTTOM - glyph_h;
        let first_top = last_top - (lines.len().max(1) as i32 - 1) * SUB_LINE_H;
        let card_y = first_top - SUB_PAD_TOP;
        let card_w = (max_lw + SUB_PAD_X * 2).clamp(SUB_MIN_CARD_W, SUB_MAX_W as i32 + SUB_PAD_X * 2);
        Rect::new(self.w as i32 / 2 - card_w / 2, card_y, card_w, box_bottom - card_y)
    }

    // ---------- 9:16 세로(쇼츠) ----------

    /// 세로 헤더: 비네트 + synk 브리핑 | AI 시대 트렌드 분석 + 진행 트랙(쇼츠 상단 UI 아래 y 128~197).
    fn studio_header_portrait(&mut self, c: &mut Canvas) {
        c.blend_vgrad(P_TOP_VIGNETTE, BLACK, P_TOP_VIGNETTE_ALPHA, 0);
        let baseline = 128.0 + self.fonts.ascent(Face::Bold, 28.0);
        let top = |fs: &crate::text::FontSet, face: Face, px: f32| (baseline - fs.ascent(face, px)).round() as i32;
        let mut x = 64;
        let y = top(&self.fonts, Face::Bold, 28.0);
        x += self.fonts.draw(c, Face::Bold, 28.0, x, y, INK, "synk").round() as i32 + 10;
        let y = top(&self.fonts, Face::Regular, 25.0);
        x += self.fonts.draw(c, Face::Regular, 25.0, x, y, BRIEF, "브리핑").round() as i32 + 14;
        c.fill_rect_alpha(Rect::new(x, baseline.round() as i32 - 19, 1, 21), WHITE, 76);
        x += 1 + 15;
        let max = (self.timer_x() + self.timer_min_xmin - 32 - x) as f32;
        let tag = self.fonts.ellipsize(Face::Semi, 20.0, P_HEADER_TAG, max.max(0.0));
        let y = top(&self.fonts, Face::Semi, 20.0);
        self.fonts.draw(c, Face::Semi, 20.0, x, y, AMBER, &tag);
        c.fill_rect_alpha(self.geo.progress, WHITE, 44);
    }

    /// 세로 OLED 판(큐 없을 때). 쇼츠는 0.5초 안에 쟁점이 보여야 하므로 부제(실제 안건)를 44px 헤드라인으로
    /// 올리고 코너 이름은 라벨 줄로 내린다(상단 헤더와 겹치는 `synk 브리핑` 접두사는 쓰지 않는다).
    /// 본문은 요점 첫 문장 하나(최대 2줄) 또는 시각 A/B 비교판, 아래는 실시간 스펙트럼 자리와 출처 · 풀버전 푸터.
    fn studio_oled_portrait(&mut self, c: &mut Canvas, o: Rect, ch: usize, sp: Speaker) {
        let chap = self.plan.chapters[ch].clone();
        let corner = if chap.corner_index > 0 { chap.corner_index as usize } else { ch + 1 };
        let clean = |v: &Option<String>| v.clone().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        let (pad_x, pad_y) = (P_OLED_PAD_X, P_OLED_PAD_Y);
        let ox = o.x + pad_x;
        let inner_w = o.w - pad_x * 2;
        let note = clean(&chap.source_note);
        let side_a = clean(&chap.side_a_label);
        let side_b = clean(&chap.side_b_label);
        let subtitle = clean(&chap.subtitle);
        let title = chap.title.trim().to_string();
        let point = chap.key_points.iter().map(|p| p.trim().to_string()).find(|p| !p.is_empty());
        let corner_name = if title.is_empty() { "코너".to_string() } else { title.clone() };
        let (headline, label) = match subtitle {
            Some(s) => (s, format!("{corner}부  {corner_name}")),
            None if title.is_empty() => (String::new(), format!("{corner}부  {corner_name}")),
            None => (title, format!("{corner}부")),
        };
        let mut y = o.y + pad_y;
        match sp {
            Speaker::HostShared => {
                c.fill_rect(Rect::new(ox, y, 26, 3), AMBER);
                c.fill_rect(Rect::new(ox + 26, y, 26, 3), SBLUE);
            }
            _ => c.fill_rect(Rect::new(ox, y, 52, 3), accent(sp)),
        }
        y += 3 + 16;
        let label = self.fonts.ellipsize(Face::Semi, 17.0, &label, inner_w as f32);
        self.fonts.draw(c, Face::Semi, 17.0, ox, y, LABEL, &label);
        y += 17 + 20;
        let (head_px, head_lh) = (44.0, 56);
        let hlines = self.fonts.wrap(Face::Bold, head_px, &headline, inner_w as f32, 3);
        for (i, l) in hlines.iter().enumerate() {
            self.fonts.draw(c, Face::Bold, head_px, ox, y + i as i32 * head_lh, INK, l);
        }
        y += hlines.len() as i32 * head_lh + 24;
        let body_bottom = Self::wave_rect_portrait(o).y - 14;
        if let Some(p) = point {
            // 요점 첫 문장 하나만: 25px Regular, 줄높이 36, 최대 2줄.
            let (pt_px, pt_lh) = (25.0, 36);
            if y + pt_lh <= body_bottom {
                let max_lines = (((body_bottom - y) / pt_lh).clamp(1, 2)) as usize;
                let ls = self.fonts.wrap(Face::Regular, pt_px, &p, inner_w as f32, max_lines);
                for (k, l) in ls.iter().enumerate() {
                    self.fonts.draw(c, Face::Regular, pt_px, ox, y + k as i32 * pt_lh, P_POINT, l);
                }
            }
        } else if let (Some(a), Some(b)) = (side_a, side_b) {
            // 같은 축 2열 비교판: 말하는 쪽은 밝게, 듣는 쪽은 은은하게.
            let (col_px, col_lh) = (22.0, 30);
            let gap = 36;
            let col_w = (inner_w - gap) / 2;
            let cols = [
                (ox, AMBER, "시각 A", a, matches!(sp, Speaker::HostLeft | Speaker::HostShared)),
                (ox + col_w + gap, SBLUE, "시각 B", b, matches!(sp, Speaker::HostRight | Speaker::HostShared)),
            ];
            for (x, color, tag, text, active) in cols {
                if y + 46 + col_lh > body_bottom {
                    break;
                }
                c.fill_rect(Rect::new(x, y, col_w, 2), color);
                self.fonts.draw(c, Face::Semi, 18.0, x, y + 14, if active { color } else { INACTIVE }, tag);
                let max_lines = (((body_bottom - (y + 46)) / col_lh).clamp(1, 3)) as usize;
                let ls = self.fonts.wrap(Face::Semi, col_px, &text, col_w as f32, max_lines);
                for (i, l) in ls.iter().enumerate() {
                    self.fonts.draw(c, Face::Semi, col_px, x, y + 46 + i as i32 * col_lh, if active { ACTIVE } else { INACTIVE }, l);
                }
            }
        }
        // 푸터: 왼쪽 출처, 오른쪽 끝 풀버전 안내(예전 하단 알약 배지를 OLED 안으로 흡수).
        let fy = o.bottom() - pad_y - 24;
        let full_w = self.fonts.measure(Face::Semi, 18.0, P_FULL_TEXT).ceil() as i32;
        self.fonts.draw(c, Face::Semi, 18.0, o.right() - pad_x - full_w, fy, BRIEF, P_FULL_TEXT);
        if let Some(n) = note {
            let n = self.fonts.ellipsize(Face::Regular, 18.0, &n, (inner_w - full_w - 28).max(0) as f32);
            self.fonts.draw(c, Face::Regular, 18.0, ox, fy, NOTE, &n);
        }
    }

    /// 세로 OLED 하단 실시간 스펙트럼 띠(푸터 위). 매 프레임 다시 그리므로 dirty 영역에 들어간다.
    fn wave_rect_portrait(o: Rect) -> Rect {
        Rect::new(o.x + P_OLED_PAD_X, o.bottom() - P_OLED_PAD_Y - P_WAVE_UP, o.w - P_OLED_PAD_X * 2, P_WAVE_H)
    }

    /// 32막대 중앙 대칭 방송 계기판 스펙트럼: 화자 색 라운드 막대(4..52px) + 바닥 1px 기준선. 글로우 · 잔상 없음.
    fn studio_wave_portrait(&self, c: &mut Canvas, f: u64, sp: Speaker) {
        let o = self.studio.as_ref().expect("studio").oled;
        let r = Self::wave_rect_portrait(o);
        let base_y = r.bottom() - 1;
        c.fill_rect_alpha(Rect::new(r.x, base_y, r.w, 1), WHITE, 34);
        let bars = self.wave.bars(f);
        let n = BARS as i32;
        let slot = r.w / n;
        let bw = (slot * 9 / 20).max(2);
        let x0 = r.x + (r.w - slot * n) / 2 + (slot - bw) / 2;
        let color = accent(sp);
        let mid_y = r.y + (r.h - 2) / 2;
        for i in 0..n {
            // 가운데가 현재 프레임, 양옆으로 갈수록 직전 프레임들이 흐르며 중앙 대칭 파형을 만든다.
            let dist = ((2 * i - (n - 1)).unsigned_abs() as u64) / 2;
            let fb = self.wave.bars(f.saturating_sub(dist));
            let b_idx = ((i as usize * 3 + (f as usize % 5)) % fb.len().max(1)).min(fb.len().saturating_sub(1));
            let raw = if fb.is_empty() { 0.0 } else { fb[b_idx] as f32 / 255.0 };
            let t = (2 * i - (n - 1)) as f32 / n as f32;
            let env = (1.0 - 0.72 * t * t).max(0.24);
            let shaped = (raw.powf(1.35) * env).clamp(0.0, 1.0);
            let bh = (P_WAVE_MIN as f32 + (P_WAVE_MAX - P_WAVE_MIN) as f32 * shaped).round() as i32;
            let x = x0 + i * slot;
            c.round_rect(Rect::new(x, mid_y - bh / 2, bw, bh), (bw / 2).min(3), color);
        }
        let _ = bars;
    }

    /// 세로 자막 줄: 균형 1~2줄, 2줄에 다 못 담으면(말줄임이 생기면) 3줄까지 받는다.
    fn studio_subtitle_lines_portrait(&mut self, text: &str) -> Vec<String> {
        let lines = self.fonts.wrap_balanced(Face::Semi, P_SUB_PX, text, P_SUB_MAX_W);
        let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if lines.join(" ") == flat {
            return lines;
        }
        self.fonts.wrap(Face::Semi, P_SUB_PX, &flat, P_SUB_MAX_W, 3)
    }

    /// 세로 하단: 비네트 + 단 하나의 스모크드 글래스 시네마 자막 카드(자막이 있을 때). 풀버전 안내는 OLED 푸터에 있다.
    fn studio_subtitle_portrait(&mut self, c: &mut Canvas, sub: i32) {
        c.blend_vgrad(P_BOTTOM_VIGNETTE, BLACK, 0, P_BOTTOM_VIGNETTE_ALPHA);
        if sub < 0 {
            return;
        }
        let s = self.plan.subs[sub as usize].clone();
        let text = trim_sub_period(&s.text);
        let lines = self.studio_subtitle_lines_portrait(&text);
        if lines.is_empty() {
            return;
        }
        let card = self.studio_subtitle_card_portrait(&lines);
        let widths: Vec<i32> = lines.iter().map(|l| self.fonts.measure(Face::Semi, P_SUB_PX, l).round() as i32).collect();
        let cx = self.w as i32 / 2;
        let first_top = card.y + P_SUB_PAD_TOP;
        let bar = match s.speaker {
            Some(Speaker::HostLeft) => AMBER,
            Some(Speaker::HostRight) => SBLUE,
            _ => WHITE,
        };
        c.blend_round_rect(card, P_SUB_CARD_RADIUS, SUB_CARD_BG, P_SUB_CARD_ALPHA);
        c.blend_round_rect_border(card, P_SUB_CARD_RADIUS, SUB_CARD_BORDER, P_SUB_CARD_BORDER_ALPHA);
        c.round_rect(Rect::new(cx - 24, card.y + 12, 48, 3), 1, bar);
        for (i, (l, lw)) in lines.iter().zip(widths).enumerate() {
            let (x, y) = (cx - lw / 2, first_top + i as i32 * P_SUB_LINE_H);
            self.fonts.draw_alpha(c, Face::Semi, P_SUB_PX, x, y + 2, BLACK, 185, l);
            self.fonts.draw(c, Face::Semi, P_SUB_PX, x, y, INK, l);
        }
    }

    /// 세로 자막 카드: 아래 끝 1438 고정, 줄 수만큼 위로 자라고 폭은 가장 긴 줄(최대 800px, x 140..940).
    fn studio_subtitle_card_portrait(&mut self, lines: &[String]) -> Rect {
        let max_lw = lines.iter().map(|l| self.fonts.measure(Face::Semi, P_SUB_PX, l).round() as i32).max().unwrap_or(0);
        let glyph_h = (P_SUB_PX * 1.18).round() as i32;
        let last_top = P_SUB_BOX_BOTTOM - P_SUB_PAD_BOTTOM - glyph_h;
        let first_top = last_top - (lines.len().max(1) as i32 - 1) * P_SUB_LINE_H;
        let card_y = first_top - P_SUB_PAD_TOP;
        let card_w = (max_lw + P_SUB_PAD_X * 2).clamp(SUB_MIN_CARD_W, P_SUB_MAX_W as i32 + P_SUB_PAD_X * 2);
        Rect::new(self.w as i32 / 2 - card_w / 2, card_y, card_w, P_SUB_BOX_BOTTOM - card_y)
    }

    // ---------- 프레임마다 ----------

    /// 음성 세기(0..1): 최근 8프레임 막대 평균에 지수 감쇠 피크 유지를 건다(프레임 순서와 무관하게 결정적).
    pub(super) fn studio_rms(&self, f: u64) -> f32 {
        let mut best = 0f32;
        for k in 0..8u64 {
            if k > f {
                break;
            }
            let b = self.wave.bars(f - k);
            if b.is_empty() {
                break;
            }
            let m = b.iter().map(|&v| v as u32).sum::<u32>() as f32 / (b.len() as f32 * 255.0);
            best = best.max(m * 0.8f32.powi(k as i32));
        }
        ((best - 0.08) / 0.72).clamp(0.0, 1.0)
    }

    fn studio_progress_timer(&mut self, c: &mut Canvas, f: u64) {
        let g = &self.geo;
        let total = self.plan.total_frames.max(1);
        let p = g.progress;
        let pw = (((p.w as u64 * (f + 1)) / total) as i32).clamp(2, p.w);
        c.fill_rect(Rect::new(p.x, p.y, pw, p.h), INK);
        c.fill_rect(Rect::new(p.x + pw - 1, p.y - 4, 2, p.h + 8), INK);
        let (tx, ty, tp) = (self.timer_x(), g.timer_y, g.timer_px);
        let cw = self.fonts.draw(c, Face::Mono, tp, tx, ty, TIMER_FG, &fmt_time(f / 30));
        let rest = format!(" / {}", self.timer_total);
        self.fonts.draw(c, Face::Mono, tp, tx + cw.round() as i32, ty, TIMER_DIM, &rest);
    }

    pub(super) fn draw_dynamic_studio(&mut self, c: &mut Canvas, f: u64, sp: Speaker, cue: i32) -> Result<(), String> {
        self.studio_progress_timer(c, f);
        // 실시간 RMS 마이크 LED(가산 블렌딩, 하단 비네트 아래면 비네트만큼 어둡게)
        let rms = self.studio_rms(f);
        let (gl, gr) = match sp {
            Speaker::HostLeft => (rms, 0.0),
            Speaker::HostRight => (0.0, rms),
            Speaker::HostShared => (rms * 0.65, rms * 0.65),
        };
        let s = self.studio.as_ref().expect("studio");
        // 9:16은 자막이 늘 켜져 있고 하단 비네트가 y 1460부터라 LED(y ≈ 840..1150)는 거의 그대로 빛난다.
        let (vignette, vrect, valpha) = if self.plan.mode == Mode::Portrait { (true, P_BOTTOM_VIGNETTE, P_BOTTOM_VIGNETTE_ALPHA) } else { (s.cfg.hardsubs_16x9, BOTTOM_VIGNETTE, BOTTOM_VIGNETTE_ALPHA) };
        let row_scale = |y: i32| if vignette { (255 - Canvas::vgrad_alpha(vrect, 0, valpha, y)) * 256 / 255 } else { 256 };
        for (led, g) in [(&s.led_left, gl), (&s.led_right, gr)] {
            if let Some(l) = led {
                c.add_rgb_scaled_rows(&l.px, l.rect.w as usize, l.rect.h as usize, l.rect.x, l.rect.y, g, row_scale);
            }
        }
        // OLED 안 동영상 B-roll + 오버레이
        if let Some(active) = self.clips.as_mut() {
            for (r, clip) in active.clips.iter_mut() {
                let fr = clip.next()?;
                c.blit(fr, r.w as usize, r.h as usize, r.x, r.y);
            }
        }
        if cue >= 0 {
            self.studio_cue_overlay(c, cue as usize);
        } else if self.portrait() {
            // 베이스 OLED의 스펙트럼 자리는 비어 있고 프레임마다 베이스에서 새로 복사되므로, 막대만 얹으면 된다.
            self.studio_wave_portrait(c, f, sp);
        }
        Ok(())
    }

    fn studio_cue_overlay(&mut self, c: &mut Canvas, ci: usize) {
        let cue = self.plan.cues[ci].clone();
        let o = self.studio.as_ref().expect("studio").oled;
        let rects = self.box_rects(&cue);
        let dark = hex(0x05070A);
        let badge = self.fonts.ellipsize(Face::Semi, 18.0, &cue.badge, o.w as f32 * 0.6);
        self.pill(c, Face::Semi, 18.0, o.right() - 26, o.y + 24, INK, dark, 210, &badge, true);
        let cap_h = 50;
        let caption = cue.caption.clone();
        for (a, r) in cue.assets.iter().zip(rects.iter()) {
            if let Some(l) = a.label.as_deref().filter(|l| !l.trim().is_empty()) {
                let l = self.fonts.ellipsize(Face::Bold, 20.0, l, r.w as f32 - 60.0);
                let y = r.bottom() - 14 - 32 - if caption.is_some() { cap_h } else { 0 };
                self.pill(c, Face::Bold, 20.0, r.x + 14, y, INK, dark, 200, &l, false);
            }
        }
        if let Some(cap) = caption {
            let inner = o.inset(12);
            let bar = Rect::new(inner.x, inner.bottom() - cap_h, inner.w, cap_h);
            c.blend_rect(bar, BLACK, 168);
            let t = self.fonts.ellipsize(Face::Semi, 22.0, &cap, (bar.w - 40) as f32);
            let ty = bar.y + (cap_h - (22.0 * 1.18) as i32) / 2;
            self.fonts.draw(c, Face::Semi, 22.0, bar.x + 20, ty, POINT, &t);
        }
        if cue.layout == Layout::SplitVs && rects.len() == 2 {
            let (cx, cy) = ((rects[0].right() + rects[1].x) / 2, rects[0].y + rects[0].h / 2);
            c.circle(cx, cy, 34, OLED_BG);
            c.circle(cx, cy, 29, AMBER);
            let w = self.fonts.measure(Face::Bold, 26.0, "VS");
            self.fonts.draw(c, Face::Bold, 26.0, cx - (w / 2.0) as i32, cy - 16, OLED_BG, "VS");
        }
    }

    /// 돌리 구간 전체 프레임: 돌리 영상 위, 프레임별 소수 사각형에 고정 판의 완성된 OLED 화면을 리니어 라이트
    /// 바이큐빅으로 줄여 얹는다(글자를 다시 그리지 않으므로 크기 계단 · 1px 떨림이 없다). 끝 프레임들은 사각형을
    /// 고정 OLED 자리로 부드럽게 앉혀, 마지막 돌리 프레임의 OLED가 첫 고정 프레임과 픽셀까지 같다.
    pub(super) fn compose_dolly(&mut self, f: u64, key: u8, out: &mut [u8]) -> Result<(), String> {
        let fi = (f as usize).min(self.plan.timeline.chapter.len().saturating_sub(1));
        let (ch, sub) = (self.plan.timeline.chapter[fi] as usize, self.plan.timeline.sub[fi]);
        let (rect, len, oled) = {
            let s = self.studio.as_mut().expect("studio");
            let oled = s.oled;
            let d = s.dolly.as_mut().expect("dolly");
            let fr = d.seek(f)?;
            out.copy_from_slice(fr);
            (d.rects[f as usize], d.len(), oled)
        };
        let (target, settle) = dolly_target(rect, f, len, oled);
        let base = self.bases[&key].clone();
        let mut c = Canvas::new(self.w, self.h, out);
        c.blit_region_bicubic_linear(&base, self.w, self.h, oled, target);
        if settle > 0.0 && settle < 1.0 {
            // 마지막 정착 구간: 바이큐빅의 아주 옅은 번짐을 고정 판의 원본 픽셀로 서서히 넘겨, 끝에서 선명도가 툭 바뀌지 않게 한다.
            let a = (settle * 255.0).round() as u32;
            let (x0, x1) = (oled.x.max(0) as usize, (oled.right().max(0) as usize).min(self.w));
            for y in oled.y.max(0) as usize..(oled.bottom().max(0) as usize).min(self.h) {
                let (i0, i1) = ((y * self.w + x0) * 3, (y * self.w + x1) * 3);
                for (d, b) in c.px[i0..i1].iter_mut().zip(&base[i0..i1]) {
                    *d = mix(*d, *b, a);
                }
            }
        }
        self.studio_header_static(&mut c, ch);
        self.studio_progress_timer(&mut c, f);
        self.studio_subtitle(&mut c, sub);
        // 돌리와 겹친 큐의 동영상은 보이지 않아도 박자를 맞춰 넘긴다.
        if let Some(active) = self.clips.as_mut() {
            for (_, clip) in active.clips.iter_mut() {
                clip.next()?;
            }
        }
        Ok(())
    }
}

/// 돌리 끝에서 사각형을 고정 OLED 자리로 앉히는 프레임 수.
const DOLLY_SETTLE: u64 = 10;

/// 프레임 f의 돌리 사각형과 정착 정도(0 = 영상 그대로, 1 = 고정 OLED와 정확히 같음).
/// 끝 DOLLY_SETTLE 프레임 동안 사각형이 고정 자리와 2px 안이면 smoothstep으로 고정 자리에 붙인다.
fn dolly_target(rect: [f64; 4], f: u64, len: u64, oled: Rect) -> ([f64; 4], f64) {
    let o = [oled.x as f64, oled.y as f64, oled.w as f64, oled.h as f64];
    if len <= DOLLY_SETTLE || f + DOLLY_SETTLE < len {
        return (rect, 0.0);
    }
    if rect.iter().zip(&o).any(|(r, v)| (r - v).abs() >= 2.0) {
        return (rect, 0.0);
    }
    let u = (f + DOLLY_SETTLE + 1 - len) as f64 / DOLLY_SETTLE as f64; // 1/N..=1
    let t = u * u * (3.0 - 2.0 * u);
    if t >= 1.0 {
        return (o, 1.0);
    }
    let mut r = rect;
    for (v, ov) in r.iter_mut().zip(&o) {
        *v += (ov - *v) * t;
    }
    (r, t)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{plan, Manifest};
    use crate::text::{FontPaths, FontSet};
    use crate::wav::{Waveform, BARS};
    use crate::yuv::{rgb_to_yuv420p, yuv420_len};
    use serde_json::json;

    const DOLLY_N: usize = 8;

    /// 시험 자산(한 번만 만든다): 화자별로 다른 1920×1080 플레이트, LED 델타 마스크, 8프레임 돌리 영상과 사각형.
    fn assets() -> PathBuf {
        // 병렬 시험이 같은 자산을 동시에 쓰다 반쯤 쓴 파일을 읽지 않도록 만드는 동안 잠근다.
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let d = std::env::temp_dir().join(format!("synk-radio-studio-unit-{}", std::process::id()));
        if d.join("ready").exists() {
            return d;
        }
        std::fs::create_dir_all(&d).unwrap();
        for (n, tint) in [("plate_left.png", [40u8, 20, 10]), ("plate_right.png", [10, 20, 40]), ("plate_shared.png", [25, 25, 25])] {
            let img = image::RgbImage::from_fn(1920, 1080, |x, y| image::Rgb([tint[0].wrapping_add((x / 8) as u8), tint[1].wrapping_add((y / 6) as u8), tint[2].wrapping_add(((x + y) / 16) as u8)]));
            img.save(d.join(n)).unwrap();
        }
        for (n, w, h) in [("led_left.png", 327u32, 261u32), ("led_right.png", 363, 236)] {
            let img = image::RgbImage::from_fn(w, h, |x, y| if (x / 20 + y / 20) % 2 == 0 { image::Rgb([90, 70, 40]) } else { image::Rgb([0, 0, 0]) });
            img.save(d.join(n)).unwrap();
        }
        image::RgbImage::from_fn(320, 180, |x, y| image::Rgb([(x % 256) as u8, (y % 256) as u8, 200])).save(d.join("still.png")).unwrap();
        // 프레임마다 다른 내용(testsrc2)의 8프레임 돌리 영상.
        let st = std::process::Command::new(crate::ffmpeg::ffmpeg_bin())
            .args(["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30", "-frames:v", &DOLLY_N.to_string(), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"])
            .arg(d.join("dolly.mp4"))
            .status()
            .expect("ffmpeg 실행");
        assert!(st.success());
        // 와이드에서 고정 위치로 다가오는 사각형(마지막 3프레임은 고정 OLED와 같다).
        let rects: Vec<[f64; 4]> = (0..DOLLY_N)
            .map(|i| {
                let t = (i as f64 / (DOLLY_N - 3) as f64).min(1.0);
                let k = 1.0 - (1.0 - t).powi(3);
                [597.0 + (477.0 - 597.0) * k, 268.0 + (178.0 - 268.0) * k, 725.0 + (966.0 - 725.0) * k, 409.0 + (544.0 - 409.0) * k]
            })
            .collect();
        std::fs::write(d.join("rects.json"), serde_json::to_string(&json!({ "rects": rects })).unwrap()).unwrap();
        std::fs::write(d.join("ready"), b"1").unwrap();
        d
    }

    fn studio_renderer(with_dolly: bool, wave: Option<Waveform>) -> (Renderer, PathBuf) {
        let d = assets();
        let mut studio = json!({ "theme": "studio3d", "plateLeft": "plate_left.png", "plateRight": "plate_right.png", "plateShared": "plate_shared.png",
            "oledRect": [477, 178, 966, 544], "ledLeft": "led_left.png", "ledLeftRect": [135, 784, 327, 261],
            "ledRight": "led_right.png", "ledRightRect": [1385, 844, 363, 236], "hardsubs16x9": true });
        if with_dolly {
            studio["dollyVideo"] = json!("dolly.mp4");
            studio["dollyRects"] = json!("rects.json");
        }
        let m: Manifest = serde_json::from_value(json!({
            "mode": "16x9", "audioWavPath": "x.wav", "studio": studio,
            "chapters": [{"cornerIndex": 3, "title": "한국 AI 기본법, 핵심 안전장치", "subtitle": "출발선이 다릅니다", "sideALabel": "단일 규제법 시행", "sideBLabel": "연방 단일법 없음", "audioStartSec": 0},
                         {"cornerIndex": 4, "title": "요점 코너", "keyPoints": ["2026년 1월 전면 시행", "핵심 분야 AI는 사람이 감독", "생성형 AI 결과물 표시 의무", "넷째는 안 보임"], "sourceNote": "출처: 과학기술정보통신부", "audioStartSec": 7}],
            "speakerSegments": [{"startSec": 0, "endSec": 2, "speaker": "host_left"}, {"startSec": 2, "endSec": 4, "speaker": "host_right"}, {"startSec": 4, "endSec": 10, "speaker": "host_shared"}],
            "cueSheet": [{"id": "img", "startSec": 5, "durationSec": 1, "tier": 1, "layout": "split_vs", "sourceBadge": "출처: 시험", "caption": "자료 설명",
                          "assets": [{"path": "still.png", "kind": "image", "label": "왼쪽"}, {"path": "still.png", "kind": "image", "label": "오른쪽"}]}],
            "hardsubs": [{"startSec": 0.1, "endSec": 3, "text": "생명줄이라고 굳게 믿으시겠지만, 현장에서 뛰는 기업들 체감은.", "speaker": "host_left"},
                         {"startSec": 3, "endSec": 6, "text": "그래서요...", "speaker": "host_right"}]
        }))
        .unwrap();
        let p = plan(&m, &d, 300).unwrap();
        let wave = wave.unwrap_or_else(|| Waveform { frames: 300, data: (0..300 * BARS).map(|i| ((i * 37) % 256) as u8).collect() });
        let fonts = FontSet::load(&FontPaths::default(), &[]).unwrap();
        (Renderer::new(p, fonts, wave).unwrap(), d)
    }

    fn px(buf: &[u8], w: usize, x: usize, y: usize) -> [u8; 3] {
        let i = (y * w + x) * 3;
        [buf[i], buf[i + 1], buf[i + 2]]
    }

    #[test]
    fn studio_dirty_rect_yuv_equals_full_and_dolly_hands_off_to_plate() {
        let (mut r, d) = studio_renderer(true, None);
        let (w, h) = (r.w, r.h);
        assert_eq!(r.studio_dolly_len(), DOLLY_N as u64);
        let plate_left = image::open(d.join("plate_left.png")).unwrap().to_rgb8().into_raw();
        let mut rgb = vec![0u8; w * h * 3];
        let mut rgb2 = vec![0u8; w * h * 3];
        let mut yuv = vec![0u8; yuv420_len(w, h)];
        let mut full = vec![0u8; yuv420_len(w, h)];
        let mut last_dolly = Vec::new();
        // 돌리 · 전환 · 화자 전환 · 큐 시작/끝 · 자막 전환 · 챕터 전환 · 뒤로 가기(디코더 다시 열기)까지.
        for f in [0u64, 1, 3, 7, 8, 9, 30, 59, 60, 61, 89, 90, 120, 150, 151, 165, 179, 180, 181, 210, 299, 2, 5, 7, 4, 8, 299] {
            r.render_frame_yuv(f, &mut rgb, &mut yuv).unwrap();
            rgb_to_yuv420p(&rgb, w, h, &mut full, 2);
            assert!(yuv == full, "프레임 {f}: dirty rect 밖에서 바뀐 픽셀이 있음");
            r.render_frame(f, &mut rgb2).unwrap();
            assert!(rgb == rgb2, "프레임 {f}: 같은 프레임을 다시 그리면 결과가 다름");
            let open = r.studio.as_ref().unwrap().dolly.as_ref().unwrap().is_open();
            assert_eq!(open, f < DOLLY_N as u64, "프레임 {f}: 돌리 디코더 열림 상태가 틀림");
            if f == 7 && last_dolly.is_empty() {
                last_dolly = rgb.clone();
            } else if f == 7 {
                assert!(rgb == last_dolly, "뒤로 갔다 다시 연 돌리 프레임 7이 처음과 다름");
            }
            if f == 8 {
                // 고정 판: 비네트 · OLED · LED 밖 픽셀은 왼쪽 화자 플레이트 그대로.
                for (x, y) in [(100usize, 500usize), (1700, 400), (300, 300)] {
                    assert_eq!(px(&rgb, w, x, y), px(&plate_left, w, x, y), "({x},{y})");
                }
                assert!(px(&last_dolly, w, 100, 500) != px(&plate_left, w, 100, 500), "돌리 프레임이 플레이트와 같음(시험 전제)");
                // 마지막 돌리 프레임의 OLED 안은 첫 고정 프레임과 픽셀까지 같다(점프 · 깜박임 없음).
                let o = r.studio.as_ref().unwrap().oled;
                let mut diff = 0usize;
                for y in o.y as usize..o.bottom() as usize {
                    for x in o.x as usize..o.right() as usize {
                        diff += (px(&rgb, w, x, y) != px(&last_dolly, w, x, y)) as usize;
                    }
                }
                assert_eq!(diff, 0, "돌리 끝 → 고정 판 OLED 픽셀 차이");
            }
        }
        assert!(r.studio.as_ref().unwrap().dolly.as_ref().unwrap().opens >= 3, "뒤로 가기에서 디코더를 다시 열지 않음");
        // 돌리 뒤 같은 상태(0.3~1.9초, 왼쪽 화자 · 같은 자막)는 베이스를 다시 만들지 않는다.
        r.render_frame(10, &mut rgb).unwrap();
        let before = r.base_builds;
        for f in 11..57 {
            r.render_frame(f, &mut rgb).unwrap();
        }
        assert_eq!(r.base_builds, before);
        // 돌리 뒤 dirty 영역은 작다(진행선 · 타이머 · LED 2개, 큐 때만 OLED 추가).
        let area = |v: &[Region]| v.iter().map(|g| (g.x1 - g.x0) * (g.y1 - g.y0)).sum::<usize>();
        assert_eq!(r.dirty_regions_at(0, -1).len(), 1);
        assert_eq!(area(&r.dirty_regions_at(0, -1)), w * h);
        assert_eq!(r.dirty_regions_at(100, -1).len(), 4);
        assert!(area(&r.dirty_regions_at(100, -1)) < w * h / 8);
        assert_eq!(r.dirty_regions_at(160, 0).len(), 5);
        r.finish().unwrap();
        assert!(!r.studio.as_ref().unwrap().dolly.as_ref().unwrap().is_open());
    }

    #[test]
    fn studio_broll_draws_only_inside_oled() {
        let (mut r, d) = studio_renderer(false, None);
        let (w, h) = (r.w, r.h);
        let plate_shared = image::open(d.join("plate_shared.png")).unwrap().to_rgb8().into_raw();
        let mut rgb = vec![0u8; w * h * 3];
        let mut yuv = vec![0u8; yuv420_len(w, h)];
        let mut full = vec![0u8; yuv420_len(w, h)];
        r.render_frame_yuv(165, &mut rgb, &mut yuv).unwrap(); // 5.5초: split_vs 이미지 큐 + 함께 말하기
        rgb_to_yuv420p(&rgb, w, h, &mut full, 2);
        assert!(yuv == full);
        let s = r.studio.as_ref().unwrap();
        let o = s.oled;
        let leds: Vec<Rect> = [&s.led_left, &s.led_right].into_iter().flatten().map(|l| l.rect).collect();
        let inside = |r: &Rect, x: i32, y: i32| x >= r.x && x < r.right() && y >= r.y && y < r.bottom();
        // 상하 비네트 사이에서 플레이트와 달라진 픽셀은 모두 OLED(또는 LED) 안에 있다.
        let mut outside = 0usize;
        for y in 112..840 {
            for x in 0..w as i32 {
                if px(&rgb, w, x as usize, y as usize) != px(&plate_shared, w, x as usize, y as usize) && !inside(&o, x, y) && !leds.iter().any(|l| inside(l, x, y)) {
                    outside += 1;
                }
            }
        }
        assert_eq!(outside, 0, "OLED 밖으로 B-roll이 번짐");
        // 두 칸 모두 이미지가 보이고(OLED 바탕색이 아님), VS 배지는 두 칸 사이에 있다.
        let boxes = s.box_rects(Layout::SplitVs);
        assert_eq!(boxes.len(), 2);
        assert_eq!(boxes[1].x - boxes[0].right(), 14);
        for b in &boxes {
            assert!(b.x >= o.x + 12 && b.right() <= o.right() - 12 && b.y == o.y + 12 && b.bottom() == o.bottom() - 12);
            let c = px(&rgb, w, (b.x + b.w / 2 + 30) as usize, (b.y + b.h / 2 - 60) as usize);
            assert!(c != OLED_BG && c[2] > 150, "박스 안 이미지가 안 보임 {c:?}");
        }
        let vs = px(&rgb, w, ((boxes[0].right() + boxes[1].x) / 2) as usize, (boxes[0].y + boxes[0].h / 2 + 20) as usize);
        assert_eq!(vs, AMBER);
        // 큐가 끝나면 OLED가 다시 요점판(챕터 2)으로 돌아오고 이미지 캐시를 놓는다.
        r.render_frame(240, &mut rgb).unwrap();
        assert!(r.images.is_empty());
    }

    #[test]
    fn rms_led_follows_voice_and_speaker() {
        // 0~99 무음, 100~299 큰 소리.
        let data: Vec<u8> = (0..300 * BARS).map(|i| if i / BARS < 100 { 0 } else { 210 }).collect();
        let (mut r, d) = studio_renderer(false, Some(Waveform { frames: 300, data }));
        assert_eq!(r.studio_rms(50), 0.0);
        assert!(r.studio_rms(150) > 0.9);
        // 지수 감쇠: 소리가 막 시작된 프레임 직후에도 단조 증가, 값은 0..1.
        assert!((0.0..=1.0).contains(&r.studio_rms(100)));
        let (w, _) = (r.w, r.h);
        let pl = image::open(d.join("plate_left.png")).unwrap().to_rgb8().into_raw();
        let pr = image::open(d.join("plate_right.png")).unwrap().to_rgb8().into_raw();
        let mut rgb = vec![0u8; r.frame_bytes()];
        let s = r.studio.as_ref().unwrap();
        let (ll, lr) = (s.led_left.as_ref().unwrap().rect, s.led_right.as_ref().unwrap().rect);
        // 마스크의 밝은 칸(0,0 블록) 중 비네트 위쪽 픽셀
        let (lx, ly) = (ll.x as usize + 5, ll.y as usize + 5);
        let (rx, ry) = (lr.x as usize + 5, lr.y as usize + 5);
        r.render_frame(30, &mut rgb).unwrap(); // 무음 · 왼쪽 화자: LED 꺼짐
        assert_eq!(px(&rgb, w, lx, ly), px(&pl, w, lx, ly));
        r.render_frame(110, &mut rgb).unwrap(); // 3.67초 · 오른쪽 화자 · 큰 소리: 오른쪽만 켜짐
        assert!(px(&rgb, w, rx, ry)[0] > px(&pr, w, rx, ry)[0] + 40, "오른쪽 LED가 안 켜짐");
        assert_eq!(px(&rgb, w, lx, ly), px(&pr, w, lx, ly), "오른쪽 화자인데 왼쪽 LED가 켜짐");
    }

    #[test]
    fn studio_subtitle_card_stays_between_leds_and_below_oled() {
        let (mut r, _d) = studio_renderer(false, None);
        let (w, h) = (r.w, r.h);
        let (ll, lr) = {
            let s = r.studio.as_ref().unwrap();
            (s.led_left.as_ref().unwrap().rect, s.led_right.as_ref().unwrap().rect)
        };
        let long = "30% 정도가 동료 개발자가 아니라 밤새워 일한 자율형 AI 에이전트가 직접 짠 코드의 한 줄 한 줄이었다는 거예요".to_string();
        for (text, want_lines) in [("짧게", 1usize), ("당장 어제였죠. 12월 2일에 7개 부처가 합동으로 글로벌 AI 전략적", 2), (long.as_str(), 2)] {
            r.plan.subs[0].text = text.to_string();
            let mut base = vec![30u8; w * h * 3];
            let mut with = base.clone();
            r.studio_subtitle(&mut Canvas::new(w, h, &mut base), -1);
            r.studio_subtitle(&mut Canvas::new(w, h, &mut with), 0);
            let lines = r.fonts.wrap_balanced(Face::Semi, SUB_PX, &trim_sub_period(text), SUB_MAX_W);
            assert_eq!(lines.len(), want_lines, "{lines:?}");
            let card = r.studio_subtitle_card(&lines);
            assert!(card.x >= 536 && card.right() <= 1384, "{card:?}");
            assert!(card.y >= 840 && card.bottom() == 1038, "{card:?}");
            assert!(card.x >= ll.right() && card.right() <= lr.x, "LED와 겹침 {card:?} {ll:?} {lr:?}");
            // 바뀐 픽셀은 모두 카드 안에 있고, 카드 가운데는 어두운 유리로 덮인다.
            let (mut x0, mut y0, mut x1, mut y1) = (i32::MAX, i32::MAX, i32::MIN, i32::MIN);
            for y in 0..h as i32 {
                for x in 0..w as i32 {
                    if px(&base, w, x as usize, y as usize) != px(&with, w, x as usize, y as usize) {
                        (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
                    }
                }
            }
            assert!(x0 >= card.x && x1 < card.right() && y0 >= card.y && y1 < card.bottom(), "카드 밖 픽셀 {x0},{y0}..{x1},{y1} {card:?}");
            assert!(x0 >= 472 && x1 <= 1384 && y0 >= 840);
            let lit = (card.y..card.bottom()).flat_map(|y| (card.x..card.right()).map(move |x| (x, y))).filter(|&(x, y)| px(&with, w, x as usize, y as usize)[0] > 200).count();
            assert!(lit > 200, "글자 픽셀이 안 보임 {lit}");
        }
    }

    /// 9:16 시험 자산: 화자별 1080×1920 플레이트 3종, LED 2종, 8프레임 세로 돌리 영상과 사각형.
    fn portrait_assets() -> PathBuf {
        // 병렬 시험이 같은 자산을 동시에 쓰다 반쯤 쓴 파일을 읽지 않도록 만드는 동안 잠근다.
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let d = std::env::temp_dir().join(format!("synk-radio-studio-portrait-{}", std::process::id()));
        if d.join("ready").exists() {
            return d;
        }
        std::fs::create_dir_all(&d).unwrap();
        for (n, tint) in [("plate_left.png", [40u8, 20, 10]), ("plate_right.png", [10, 20, 40]), ("plate_shared.png", [25, 25, 25])] {
            let img = image::RgbImage::from_fn(1080, 1920, |x, y| image::Rgb([tint[0].wrapping_add((x / 8) as u8), tint[1].wrapping_add((y / 12) as u8), tint[2].wrapping_add(((x + y) / 24) as u8)]));
            img.save(d.join(n)).unwrap();
        }
        for (n, w, h) in [("led_left.png", 320u32, 280u32), ("led_right.png", 320, 260)] {
            let img = image::RgbImage::from_fn(w, h, |x, y| if (x / 20 + y / 20) % 2 == 0 { image::Rgb([90, 70, 40]) } else { image::Rgb([0, 0, 0]) });
            img.save(d.join(n)).unwrap();
        }
        image::RgbImage::from_fn(320, 180, |x, y| image::Rgb([(x % 256) as u8, (y % 256) as u8, 200])).save(d.join("still.png")).unwrap();
        let st = std::process::Command::new(crate::ffmpeg::ffmpeg_bin())
            .args(["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30", "-frames:v", &DOLLY_N.to_string(), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"])
            .arg(d.join("dolly.mp4"))
            .status()
            .expect("ffmpeg 실행");
        assert!(st.success());
        let rects: Vec<[f64; 4]> = (0..DOLLY_N)
            .map(|i| {
                let t = (i as f64 / (DOLLY_N - 3) as f64).min(1.0);
                let k = 1.0 - (1.0 - t).powi(3);
                [180.0 + (62.0 - 180.0) * k, 330.0 + (231.0 - 330.0) * k, 720.0 + (956.0 - 720.0) * k, 405.0 + (538.0 - 405.0) * k]
            })
            .collect();
        std::fs::write(d.join("rects.json"), serde_json::to_string(&json!({ "rects": rects })).unwrap()).unwrap();
        std::fs::write(d.join("ready"), b"1").unwrap();
        d
    }

    const P_LONG_SUB: &str = "30% 정도가 동료 개발자가 아니라 밤새워 일한 자율형 AI 에이전트가 직접 짠 코드의 한 줄 한 줄이었다는 거예요";

    fn portrait_renderer(wave: Option<Waveform>) -> (Renderer, PathBuf) {
        let d = portrait_assets();
        // hardsubs16x9는 주지 않는다: 9:16은 늘 자막을 굽는다.
        let studio = json!({ "theme": "studio3d", "plateLeft": "plate_left.png", "plateRight": "plate_right.png", "plateShared": "plate_shared.png",
            "oledRect": [62, 231, 956, 538], "ledLeft": "led_left.png", "ledLeftRect": [80, 860, 320, 280],
            "ledRight": "led_right.png", "ledRightRect": [680, 880, 320, 260], "dollyVideo": "dolly.mp4", "dollyRects": "rects.json" });
        let m: Manifest = serde_json::from_value(json!({
            "mode": "9x16", "audioWavPath": "x.wav", "studio": studio,
            "chapters": [{"cornerIndex": 3, "title": "금주의 AI·오픈소스 브리핑", "subtitle": "AI 기본법, 기업 부담인가 안전장치인가", "sideALabel": "단일 규제법 시행", "sideBLabel": "연방 단일법 없음", "audioStartSec": 0},
                         {"cornerIndex": 4, "title": "요점 코너", "keyPoints": ["2026년 1월 전면 시행", "핵심 분야 AI는 사람이 감독", "생성형 AI 결과물 표시 의무", "넷째는 안 보임"], "sourceNote": "출처: 과학기술정보통신부", "audioStartSec": 7}],
            "speakerSegments": [{"startSec": 0, "endSec": 2, "speaker": "host_left"}, {"startSec": 2, "endSec": 4, "speaker": "host_right"}, {"startSec": 4, "endSec": 10, "speaker": "host_shared"}],
            "cueSheet": [{"id": "img", "startSec": 5, "durationSec": 1, "tier": 1, "layout": "split_vs", "sourceBadge": "출처: 시험", "caption": "자료 설명",
                          "assets": [{"path": "still.png", "kind": "image", "label": "왼쪽"}, {"path": "still.png", "kind": "image", "label": "오른쪽"}]}],
            "hardsubs": [{"startSec": 0.1, "endSec": 3, "text": "생명줄이라고 굳게 믿으시겠지만, 현장에서 뛰는 기업들 체감은.", "speaker": "host_left"},
                         {"startSec": 3, "endSec": 6, "text": "그래서요...", "speaker": "host_right"},
                         {"startSec": 6, "endSec": 9, "text": P_LONG_SUB, "speaker": "host_shared"}]
        }))
        .unwrap();
        let p = plan(&m, &d, 300).unwrap();
        assert_eq!(p.subs.len(), 3, "9:16은 hardsubs16x9 없이도 자막을 보존해야 함");
        let wave = wave.unwrap_or_else(|| Waveform { frames: 300, data: (0..300 * BARS).map(|i| ((i * 37) % 256) as u8).collect() });
        let fonts = FontSet::load(&FontPaths::default(), &[]).unwrap();
        (Renderer::new(p, fonts, wave).unwrap(), d)
    }

    #[test]
    fn studio_portrait_9x16_dirty_rect_yuv_and_safe_zone() {
        // 0~99 무음, 100~299 큰 소리(LED 확인용). 큰 소리 구간은 막대마다 · 프레임마다 출렁여 스펙트럼이 실제로 바뀐다.
        let data: Vec<u8> = (0..300 * BARS).map(|i| if i / BARS < 100 { 0 } else { 160 + ((i * 37) % 96) as u8 }).collect();
        let (mut r, d) = portrait_renderer(Some(Waveform { frames: 300, data }));
        let (w, h) = (r.w, r.h);
        assert_eq!((w, h), (1080, 1920));
        assert_eq!(r.geo.progress, Rect::new(64, 194, 952, 3));
        assert_eq!((r.geo.timer_right, r.geo.timer_y, r.geo.timer_px), (1016, 132, 22.0));
        let plates: Vec<Vec<u8>> = ["plate_left.png", "plate_right.png", "plate_shared.png"].iter().map(|n| image::open(d.join(n)).unwrap().to_rgb8().into_raw()).collect();
        let mut rgb = vec![0u8; w * h * 3];
        let mut rgb2 = vec![0u8; w * h * 3];
        let mut yuv = vec![0u8; yuv420_len(w, h)];
        let mut full = vec![0u8; yuv420_len(w, h)];
        // 돌리 · 화자 전환 · 자막 전환 · B-roll 큐 시작/끝 · 챕터 전환 · 뒤로 가기.
        for f in [0u64, 3, 7, 8, 9, 30, 59, 60, 61, 89, 90, 91, 120, 150, 151, 165, 179, 180, 181, 210, 211, 269, 270, 299, 2, 8, 299] {
            r.render_frame_yuv(f, &mut rgb, &mut yuv).unwrap();
            rgb_to_yuv420p(&rgb, w, h, &mut full, 2);
            assert!(yuv == full, "프레임 {f}: dirty rect 밖에서 바뀐 픽셀이 있음");
            r.render_frame(f, &mut rgb2).unwrap();
            assert!(rgb == rgb2, "프레임 {f}: 같은 프레임을 다시 그리면 결과가 다름");
            if f >= DOLLY_N as u64 {
                // 쇼츠 하단 UI 구역(y ≥ 1530)은 비네트로 어두워지기만 하고 글자 · 카드가 밝게 올라오지 않는다.
                let sp = r.plan.timeline.speaker[f as usize] as usize;
                for y in 1530..h {
                    for x in (0..w).step_by(3) {
                        let (a, b) = (px(&rgb, w, x, y), px(&plates[sp], w, x, y));
                        assert!(a[0] <= b[0] && a[1] <= b[1] && a[2] <= b[2], "프레임 {f} ({x},{y}): 하단 안전 구역에 그림이 올라옴");
                    }
                }
            }
        }
        // 돌리 뒤 dirty 영역: 진행선 · 타이머 · LED 2개 + (큐가 없으면) OLED 스펙트럼 띠, 큐 때는 띠 대신 OLED 전체.
        let area = |v: &[Region]| v.iter().map(|g| (g.x1 - g.x0) * (g.y1 - g.y0)).sum::<usize>();
        assert_eq!(area(&r.dirty_regions_at(0, -1)), w * h);
        assert_eq!(r.dirty_regions_at(100, -1).len(), 5);
        assert!(area(&r.dirty_regions_at(100, -1)) < w * h / 8);
        assert_eq!(r.dirty_regions_at(160, 0).len(), 5);
        // 스펙트럼 띠는 OLED 안, 푸터 위. 큰 소리 프레임마다 막대가 바뀌고 화자 색으로 칠해진다.
        let o = r.studio.as_ref().unwrap().oled;
        let wr = Renderer::wave_rect_portrait(o);
        assert!(wr.x >= o.x && wr.right() <= o.right() && wr.y > o.y && wr.bottom() < o.bottom() - P_OLED_PAD_Y - 24, "{wr:?}");
        let mut prev = vec![0u8; w * h * 3];
        r.render_frame(120, &mut prev).unwrap(); // 4초 · 함께 · 큰 소리(앰버)
        r.render_frame(121, &mut rgb).unwrap();
        let band = |b: &[u8]| (wr.y..wr.bottom()).flat_map(|y| (wr.x..wr.right()).map(move |x| (x, y))).map(|(x, y)| px(b, w, x as usize, y as usize)).collect::<Vec<_>>();
        assert!(band(&prev) != band(&rgb), "스펙트럼이 프레임마다 움직이지 않음");
        assert!(band(&rgb).iter().filter(|p| **p == AMBER).count() > 400, "화자 색 막대가 안 보임");
        r.render_frame(30, &mut rgb).unwrap(); // 무음이어도 최소 4px 막대는 남는다.
        assert!(band(&rgb).iter().filter(|p| **p == AMBER).count() > 32 * 4);

        // 자막 카드: x 140..940 안, 아래 끝 1438. 바뀐 픽셀은 모두 카드 안.
        for (i, want_lines) in [(0usize, 2usize), (1, 1), (2, 3)] {
            let mut base = vec![30u8; w * h * 3];
            let mut with = base.clone();
            r.studio_subtitle(&mut Canvas::new(w, h, &mut base), -1);
            r.studio_subtitle(&mut Canvas::new(w, h, &mut with), i as i32);
            let text = trim_sub_period(&r.plan.subs[i].text);
            let lines = r.studio_subtitle_lines_portrait(&text);
            assert_eq!(lines.len(), want_lines, "{lines:?}");
            assert_eq!(lines.join(" "), text.split_whitespace().collect::<Vec<_>>().join(" "), "자막이 잘림 {lines:?}");
            let card = r.studio_subtitle_card_portrait(&lines);
            assert!(card.x >= 140 && card.right() <= 940 && card.bottom() == 1438, "{card:?}");
            let (mut x0, mut y0, mut x1, mut y1) = (i32::MAX, i32::MAX, i32::MIN, i32::MIN);
            for y in 0..h as i32 {
                for x in 0..w as i32 {
                    if px(&base, w, x as usize, y as usize) != px(&with, w, x as usize, y as usize) {
                        (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
                    }
                }
            }
            assert!(x0 >= card.x && x1 < card.right() && y0 >= card.y && y1 < card.bottom(), "카드 밖 픽셀 {x0},{y0}..{x1},{y1} {card:?}");
            let lit = (card.y..card.bottom()).flat_map(|y| (card.x..card.right()).map(move |x| (x, y))).filter(|&(x, y)| px(&with, w, x as usize, y as usize)[0] > 200).count();
            assert!(lit > 200, "글자 픽셀이 안 보임 {lit}");
        }
        // 2줄에 안 들어가는 긴 자막(위 3번)은 3줄로 받는다. 그보다 길면 3줄에서 말줄임하고 카드는 여전히 안전 구역 안.
        let very_long = format!("{P_LONG_SUB} 그리고 그 비율은 내년에 두 배가 될 거라는 전망도 함께 나왔습니다");
        let lines = r.studio_subtitle_lines_portrait(&very_long);
        assert_eq!(lines.len(), 3, "{lines:?}");
        // 실제 큐 상한(40자)이면 2줄에 다 들어간다.
        let forty = "당장 어제였죠. 12월 2일에 7개 부처가 합동으로 글로벌 AI 전략을";
        assert!(forty.chars().count() <= 40);
        assert_eq!(r.studio_subtitle_lines_portrait(forty).len(), 2);
        let card = r.studio_subtitle_card_portrait(&lines);
        assert!(card.x >= 140 && card.right() <= 940 && card.bottom() == 1438 && card.y > 1150, "{card:?}");

        // 하단 알약 배지는 없다: 자막이 없으면 하단은 비네트로 어두워지기만 하고, 자막 카드 아래(y ≥ 1438)도 그렇다.
        let mut buf = vec![30u8; w * h * 3];
        r.studio_subtitle(&mut Canvas::new(w, h, &mut buf), -1);
        assert!(buf.iter().all(|&v| v <= 30), "자막이 없는데 하단에 그림이 올라옴");
        // 자막 카드는 오른쪽 아이콘 열(x > 940)과 쇼츠 하단 UI(y ≥ 1504)에 아무것도 그리지 않는다.
        for i in 0..3 {
            let mut with = vec![30u8; w * h * 3];
            r.studio_subtitle(&mut Canvas::new(w, h, &mut with), i);
            for y in 0..h {
                for x in 0..w {
                    if x >= 940 || y >= 1438 {
                        assert!(px(&with, w, x, y)[0] <= 30, "자막 {i} ({x},{y}): 안전 구역 침범");
                    }
                }
            }
        }

        // RMS LED: 무음이면 꺼짐, 오른쪽 화자 · 큰 소리면 오른쪽만 켜짐. 하단 비네트가 LED를 누르지 않는다.
        let (ll, lr) = {
            let s = r.studio.as_ref().unwrap();
            (s.led_left.as_ref().unwrap().rect, s.led_right.as_ref().unwrap().rect)
        };
        assert!(ll.bottom() < 1460 && lr.bottom() < 1460);
        let (lx, ly) = (ll.x as usize + 5, ll.y as usize + 5);
        let (rx, ry) = (lr.x as usize + 5, lr.y as usize + 5);
        r.render_frame(30, &mut rgb).unwrap(); // 무음 · 왼쪽 화자
        assert_eq!(px(&rgb, w, lx, ly), px(&plates[0], w, lx, ly));
        assert_eq!(px(&rgb, w, rx, ry), px(&plates[0], w, rx, ry));
        r.render_frame(110, &mut rgb).unwrap(); // 3.67초 · 오른쪽 화자 · 큰 소리
        assert!(px(&rgb, w, rx, ry)[0] > px(&plates[1], w, rx, ry)[0] + 40, "오른쪽 LED가 안 켜짐");
        assert_eq!(px(&rgb, w, lx, ly), px(&plates[1], w, lx, ly), "오른쪽 화자인데 왼쪽 LED가 켜짐");
        r.render_frame(150, &mut rgb).unwrap(); // 5초 · 함께 · 큰 소리: 양쪽 다
        assert!(px(&rgb, w, lx, ly)[0] > px(&plates[2], w, lx, ly)[0] + 20, "함께인데 왼쪽 LED가 안 켜짐");
        r.finish().unwrap();
    }

    #[test]
    fn studio_portrait_oled_promotes_subtitle_headline() {
        let (mut r, _d) = portrait_renderer(None);
        let (w, h) = (r.w, r.h);
        let o = r.studio.as_ref().unwrap().oled;
        // 부제가 있으면 부제가 헤드라인, 제목은 라벨 줄. 부제가 없으면 제목이 헤드라인.
        let draw = |r: &mut Renderer, ch: usize| {
            let mut buf = vec![0u8; w * h * 3];
            r.studio_oled_portrait(&mut Canvas::new(w, h, &mut buf), o, ch, Speaker::HostLeft);
            buf
        };
        let a = draw(&mut r, 0);
        r.plan.chapters[0].subtitle = None;
        let b = draw(&mut r, 0);
        assert!(a != b, "부제를 지워도 OLED가 같음");
        // 요점 코너는 첫 요점 한 문장만 보인다: 둘째 · 셋째 요점을 바꿔도 화면이 같다.
        let p1 = draw(&mut r, 1);
        r.plan.chapters[1].key_points[1] = "바뀐 둘째 요점".into();
        r.plan.chapters[1].key_points[2] = "바뀐 셋째 요점".into();
        assert!(draw(&mut r, 1) == p1, "둘째 이후 요점이 OLED에 그려짐");
        r.plan.chapters[1].key_points[0] = "바뀐 첫 요점".into();
        assert!(draw(&mut r, 1) != p1, "첫 요점이 OLED에 안 그려짐");
        // 스펙트럼 띠 자리는 베이스에서 비어 있다(프레임마다 막대만 얹는다). 풀버전 안내는 푸터 오른쪽에 있다.
        let wr = Renderer::wave_rect_portrait(o);
        for buf in [&a, &p1] {
            for y in wr.y..wr.bottom() {
                for x in wr.x..wr.right() {
                    assert_eq!(px(buf, w, x as usize, y as usize), [0, 0, 0], "스펙트럼 자리에 정적 그림 ({x},{y})");
                }
            }
            let fy = o.bottom() - P_OLED_PAD_Y - 24;
            let lit = (fy..fy + 24).flat_map(|y| (o.right() - 260..o.right() - P_OLED_PAD_X).map(move |x| (x, y))).filter(|&(x, y)| px(buf, w, x as usize, y as usize)[0] > 120).count();
            assert!(lit > 60, "푸터 풀버전 안내가 안 보임 {lit}");
        }
        // 그린 픽셀은 모두 OLED 안.
        for buf in [&a, &b, &p1] {
            for y in 0..h as i32 {
                for x in 0..w as i32 {
                    if px(buf, w, x as usize, y as usize) != [0, 0, 0] {
                        assert!(x >= o.x && x < o.right() && y >= o.y && y < o.bottom(), "OLED 밖 ({x},{y})");
                    }
                }
            }
        }
    }

    #[test]
    fn subtitle_period_rule_keeps_ellipsis() {
        assert_eq!(trim_sub_period("체감은."), "체감은");
        assert_eq!(trim_sub_period("체감은. "), "체감은");
        assert_eq!(trim_sub_period("그래서요..."), "그래서요...");
        assert_eq!(trim_sub_period("그래서요…"), "그래서요…");
        assert_eq!(trim_sub_period("물음?"), "물음?");
    }

    #[test]
    fn studio_rejects_wrong_plate_and_led_sizes() {
        let d = assets();
        image::RgbImage::new(1280, 720).save(d.join("small_plate.png")).unwrap();
        image::RgbImage::new(10, 10).save(d.join("small_led.png")).unwrap();
        let mk = |plate: &str, led: &str| {
            let m: Manifest = serde_json::from_value(json!({ "mode": "16x9", "audioWavPath": "x.wav",
                "studio": { "plateLeft": plate, "plateRight": "plate_right.png", "plateShared": "plate_shared.png", "oledRect": [477, 178, 966, 544],
                            "ledLeft": led, "ledLeftRect": [135, 784, 327, 261] } }))
            .unwrap();
            let p = plan(&m, &d, 30).unwrap();
            Renderer::new(p, FontSet::load(&FontPaths::default(), &[]).unwrap(), Waveform { frames: 30, data: vec![0; 30 * BARS] }).err()
        };
        assert!(mk("small_plate.png", "led_left.png").unwrap().contains("plateLeft"));
        assert!(mk("plate_left.png", "small_led.png").unwrap().contains("ledLeft"));
        assert!(mk("plate_left.png", "led_left.png").is_none());
    }

    #[test]
    fn dolly_target_settles_smoothly_onto_oled() {
        let oled = Rect::new(477, 178, 966, 544);
        let len = 150u64;
        // 실제 파일럿처럼 끝이 966.921×543.893 근처에서 멈추는 사각형.
        let raw = |f: u64| {
            let t = (f as f64 / (len - 1) as f64).min(1.0);
            let k = 1.0 - (1.0 - t).powi(3);
            [597.4 + (477.3 - 597.4) * k, 268.1 + (178.2 - 268.1) * k, 725.185 + (966.921 - 725.185) * k, 409.343 + (543.893 - 409.343) * k]
        };
        // 정착 전에는 영상 사각형 그대로.
        assert_eq!(dolly_target(raw(10), 10, len, oled), (raw(10), 0.0));
        assert_eq!(dolly_target(raw(139), 139, len, oled).1, 0.0);
        // 마지막 프레임은 고정 OLED와 정확히 같다.
        let (last, t) = dolly_target(raw(len - 1), len - 1, len, oled);
        assert_eq!(t, 1.0);
        assert_eq!(last, [477.0, 178.0, 966.0, 544.0]);
        // 프레임 사이 이동량은 작고(0.5px 미만) 정착 정도는 단조 증가.
        let mut prev = dolly_target(raw(len - 12), len - 12, len, oled);
        for f in len - 11..len {
            let cur = dolly_target(raw(f), f, len, oled);
            assert!(cur.1 >= prev.1);
            for i in 0..4 {
                assert!((cur.0[i] - prev.0[i]).abs() < 0.5, "프레임 {f} 축 {i}: {} → {}", prev.0[i], cur.0[i]);
            }
            prev = cur;
        }
        // 고정 자리와 2px 넘게 떨어지면 억지로 끌어당기지 않는다.
        let far = [400.0, 178.0, 966.0, 544.0];
        assert_eq!(dolly_target(far, len - 1, len, oled), (far, 0.0));
    }
}
