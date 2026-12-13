//! 방송 스튜디오 화면 합성. 정적 베이스(배경 · 헤더 · 카드 · 글자 · 정지 이미지)는 상태가 바뀔 때만
//! 래스터라이즈해 캐시하고, 매 프레임은 베이스 memcpy + 파형 · 진행률 · 타이머 · 동영상 B-roll · 출처 배지만 덧그린다.
use crate::broll::{ImageCache, PolicyClip, VideoDecoder};
use crate::canvas::{hex, lerp, Canvas, Rect, Rgb};
use crate::manifest::{AssetKind, Layout, Mode, Plan, PlannedCue, Speaker};
use crate::text::{Face, FontSet};
use crate::wav::Waveform;
use crate::yuv::{convert_region_diff, rgb_to_yuv420p, yuv420_len, Region};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

mod studio;
pub use studio::trim_sub_period;

pub const BG: Rgb = hex(0x0E1117);
pub const CARD: Rgb = hex(0x161B22);
pub const BORDER: Rgb = hex(0x262D3A);
pub const GOLD: Rgb = hex(0xF5C445);
pub const BLUE: Rgb = hex(0x60A5FA);
pub const TEXT: Rgb = hex(0xF8FAFC);
pub const SUB: Rgb = hex(0x94A3B8);
pub const DIM_BAR: Rgb = hex(0x2B3342);
pub const BOX_BG: Rgb = hex(0x0B0E14);
const BOX_BG_HEX: &str = "0B0E14";

/// 모드별 고정 배치.
struct Geo {
    progress: Rect,
    left_card: Rect,
    right_card: Rect,
    shared_card: Rect,
    broll_card: Rect,
    single_box: Rect,
    split_boxes: [Rect; 2],
    strip_card: Rect,
    footer: Rect,
    sub_box: Rect,
    timer_right: i32,
    timer_y: i32,
    timer_px: f32,
}

impl Geo {
    fn new(mode: Mode) -> Geo {
        match mode {
            Mode::Landscape => Geo {
                progress: Rect::new(80, 166, 1760, 6),
                left_card: Rect::new(80, 200, 860, 620),
                right_card: Rect::new(980, 200, 860, 620),
                shared_card: Rect::new(80, 200, 1760, 620),
                broll_card: Rect::new(80, 200, 1760, 500),
                single_box: Rect::new(100, 220, 1720, 460),
                split_boxes: [Rect::new(100, 220, 840, 460), Rect::new(980, 220, 840, 460)],
                strip_card: Rect::new(80, 716, 1760, 104),
                footer: Rect::new(80, 850, 1760, 190),
                sub_box: Rect::new(0, 0, 0, 0),
                timer_right: 1840,
                timer_y: 46,
                timer_px: 28.0,
            },
            Mode::Portrait => Geo {
                progress: Rect::new(60, 380, 960, 8),
                left_card: Rect::new(60, 420, 470, 820),
                right_card: Rect::new(550, 420, 470, 820),
                shared_card: Rect::new(60, 420, 960, 820),
                broll_card: Rect::new(60, 420, 960, 600),
                single_box: Rect::new(76, 436, 928, 568),
                split_boxes: [Rect::new(76, 436, 928, 276), Rect::new(76, 728, 928, 276)],
                strip_card: Rect::new(60, 1040, 960, 200),
                footer: Rect::new(60, 1700, 960, 170),
                sub_box: Rect::new(60, 1280, 960, 390),
                timer_right: 1020,
                timer_y: 76,
                timer_px: 28.0,
            },
        }
    }

    /// 카드 안쪽 파형 영역.
    fn wave_in(&self, mode: Mode, card: Rect) -> Rect {
        match mode {
            Mode::Landscape => Rect::new(card.x + 32, card.y + 160, card.w - 64, card.h - 200),
            Mode::Portrait => Rect::new(card.x + 24, card.y + 170, card.w - 48, card.h - 210),
        }
    }

    /// B-roll 활성 시 아래 띠 안의 (왼쪽, 오른쪽, 공용) 파형 영역.
    fn strip_waves(&self) -> (Rect, Rect, Rect) {
        let s = self.strip_card.inset(16);
        let half = (s.w - 32) / 2;
        (Rect::new(s.x, s.y, half, s.h), Rect::new(s.x + half + 32, s.y, half, s.h), s)
    }
}

/// 변환 단계로 넘기는 베이스 묶음.
pub struct YuvJobParts {
    pub base_rgb: Arc<Vec<u8>>,
    pub base_yuv: Arc<Vec<u8>>,
    pub regions: Vec<Region>,
}

struct ActiveClips {
    cue: i32,
    clips: Vec<(Rect, PolicyClip<VideoDecoder>)>,
}

pub struct Renderer {
    pub plan: Plan,
    pub fonts: FontSet,
    wave: Waveform,
    pub w: usize,
    pub h: usize,
    geo: Geo,
    images: ImageCache,
    scope: Option<(u16, i32, i32)>,
    bases: HashMap<u8, Arc<Vec<u8>>>,
    bases_yuv: HashMap<u8, Arc<Vec<u8>>>,
    pub base_builds: u64,
    /// yuv420p 출력 시 dirty rect 변환에 쓰는 스레드 수.
    pub yuv_threads: usize,
    clips: Option<ActiveClips>,
    timer_total: String,
    timer_w: f32,
    /// 타이머 글리프의 가장 작은 xmin(0 이하).
    timer_min_xmin: i32,
    /// `studio3d` 실사 스튜디오(없으면 classic 경로 그대로).
    studio: Option<studio::Studio>,
}

fn fmt_time(sec: u64) -> String {
    format!("{:02}:{:02}:{:02}", sec / 3600, (sec / 60) % 60, sec % 60)
}

/// 한 패널의 파형 막대(가운데 기준 위아래 대칭).
fn draw_bars(c: &mut Canvas, r: Rect, amps: &[u8], color: &dyn Fn(usize, usize) -> Rgb, gain: f32, min_h: i32) {
    let n = amps.len();
    if n == 0 || r.w <= 0 {
        return;
    }
    let slot = r.w as f32 / n as f32;
    let bw = ((slot * 0.58).round() as i32).max(2);
    for (i, &a) in amps.iter().enumerate() {
        let env = 0.55 + 0.45 * (std::f32::consts::PI * (i as f32 + 0.5) / n as f32).sin();
        let x = r.x + (i as f32 * slot + (slot - bw as f32) / 2.0).round() as i32;
        let hh = ((a as f32 / 255.0) * env * gain * r.h as f32) as i32;
        let hh = hh.clamp(min_h, r.h);
        let y = r.y + (r.h - hh) / 2;
        c.round_rect(Rect::new(x, y, bw, hh), bw / 2, color(i, n));
    }
}

impl Renderer {
    pub fn new(plan: Plan, fonts: FontSet, wave: Waveform) -> Result<Renderer, String> {
        let (w, h) = plan.mode.size();
        // 정지 이미지는 헤더만 확인하고, 픽셀은 해당 큐가 활성화될 때 박스 크기로 지연 로드한다.
        for c in &plan.cues {
            for a in &c.assets {
                if a.kind == AssetKind::Image {
                    ImageCache::check(&a.path)?;
                }
            }
        }
        let images = ImageCache::default();
        let total_sec = (plan.total_frames as f64 / 30.0).round() as u64;
        let studio = match &plan.studio {
            Some(cfg) => Some(studio::Studio::load(cfg, w, h)?),
            None => None,
        };
        let mut geo = Geo::new(plan.mode);
        if studio.is_some() {
            // 미니멀 방송 바: 얇은 진행 트랙과 작은 우상단 타이머.
            match plan.mode {
                Mode::Landscape => {
                    geo.progress = Rect::new(64, 74, 1792, 2);
                    geo.timer_right = 1856;
                    geo.timer_y = 32;
                    geo.timer_px = 20.0;
                }
                Mode::Portrait => {
                    // 쇼츠 상단 UI(0~120px) 아래 안전 구역.
                    geo.progress = Rect::new(64, 194, 952, 3);
                    geo.timer_right = 1016;
                    geo.timer_y = 132;
                    geo.timer_px = 22.0;
                }
            }
        }
        let mut r = Renderer {
            geo,
            plan,
            fonts,
            wave,
            w,
            h,
            images,
            scope: None,
            bases: HashMap::new(),
            bases_yuv: HashMap::new(),
            base_builds: 0,
            yuv_threads: 4,
            clips: None,
            timer_total: fmt_time(total_sec),
            timer_w: 0.0,
            timer_min_xmin: 0,
            studio,
        };
        // 비례 글꼴이 와도 타이머가 잘리지 않게, 가장 넓은 숫자로 채운 경과 시간 기준의 최대 폭을 쓴다.
        let px = r.geo.timer_px;
        let widest = ('0'..='9')
            .map(|d| (d, r.fonts.measure(Face::Mono, px, &d.to_string())))
            .fold(('0', f32::MIN), |a, b| if b.1 > a.1 { b } else { a })
            .0;
        let elapsed_max: String = "00:00:00".chars().map(|c| if c == '0' { widest } else { c }).collect();
        r.timer_w = r.fonts.measure(Face::Mono, px, &format!("{elapsed_max} / {}", r.timer_total));
        // 타이머에 나올 수 있는 모든 글자의 가장 왼쪽 잉크(음수 베어링 포함).
        r.timer_min_xmin = r.fonts.min_xmin(Face::Mono, px, "0123456789:/ ").min(0);
        Ok(r)
    }

    pub fn frame_bytes(&self) -> usize {
        self.w * self.h * 3
    }

    fn box_rects(&self, cue: &PlannedCue) -> Vec<Rect> {
        if let Some(s) = &self.studio {
            return s.box_rects(cue.layout);
        }
        match cue.layout {
            Layout::SingleCard => vec![self.geo.single_box],
            Layout::SplitVs => self.geo.split_boxes.to_vec(),
        }
    }

    /// 열린 B-roll · 돌리 디코더를 모두 닫고, 그 전에 디코더가 낸 오류(비정상 종료 · stderr)를 전파한다.
    pub fn finish(&mut self) -> Result<(), String> {
        let clips = self.finish_clips();
        let dolly = match self.studio.as_mut().and_then(|s| s.dolly.as_mut()) {
            Some(d) => d.close(),
            None => Ok(()),
        };
        clips.and(dolly)
    }

    /// B-roll 디코더만 닫는다(큐 전환 때. 돌리 디코더는 건드리지 않는다).
    fn finish_clips(&mut self) -> Result<(), String> {
        let mut first: Option<String> = None;
        if let Some(active) = self.clips.take() {
            for (_, mut c) in active.clips {
                if let Err(e) = c.finish() {
                    first.get_or_insert(e);
                }
            }
        }
        first.map_or(Ok(()), Err)
    }

    fn switch_clips(&mut self, cue: i32) -> Result<(), String> {
        self.finish_clips()?; // 이전 큐의 디코더를 닫으며 오류를 확인한다
        // 이전 큐의 정지 이미지를 해제하고 새 큐가 쓰는 것만 남긴다.
        let keep: Vec<PathBuf> = if cue >= 0 {
            self.plan.cues[cue as usize].assets.iter().filter(|a| a.kind == AssetKind::Image).map(|a| a.path.clone()).collect()
        } else {
            Vec::new()
        };
        self.images.retain_only(&keep.iter().map(|p| p.as_path()).collect::<Vec<_>>());
        if cue < 0 {
            return Ok(());
        }
        let c = &self.plan.cues[cue as usize];
        let rects = self.box_rects(c);
        let (pad_hex, pad_byte) = if self.studio.is_some() { (studio::OLED_BG_HEX, studio::OLED_BG[0]) } else { (BOX_BG_HEX, BOX_BG[0]) };
        let mut clips = Vec::new();
        for (a, r) in c.assets.iter().zip(rects) {
            if a.kind == AssetKind::Video {
                let dec = VideoDecoder::open(&a.path, r.w as usize, r.h as usize, pad_hex)?;
                clips.push((r, PolicyClip::new(dec, a.policy, (r.w * r.h * 3) as usize, pad_byte)));
            }
        }
        self.clips = Some(ActiveClips { cue, clips });
        Ok(())
    }

    /// 프레임 상태를 확인하고 필요하면 베이스를 다시 만든다. (베이스 키, 화자, 큐)
    fn prepare(&mut self, f: u64, want_yuv: bool) -> Result<(u8, Speaker, i32), String> {
        if self.studio.is_some() {
            self.studio_release_dolly(f)?;
        }
        let fi = (f as usize).min(self.plan.timeline.chapter.len().saturating_sub(1));
        let tl = &self.plan.timeline;
        let (ch, sp, cue, sub) = (tl.chapter[fi], tl.speaker[fi], tl.cue[fi], tl.sub[fi]);
        let scope = (ch, cue, sub);
        if self.scope != Some(scope) {
            self.bases.clear();
            self.bases_yuv.clear();
            self.scope = Some(scope);
        }
        if self.clips.as_ref().map(|a| a.cue) != Some(cue) {
            self.switch_clips(cue)?;
        }
        let key = sp as u8;
        if !self.bases.contains_key(&key) {
            let b = self.build_base(ch as usize, sp, cue, sub)?;
            self.base_builds += 1;
            self.bases.insert(key, Arc::new(b));
        }
        if want_yuv && !self.bases_yuv.contains_key(&key) {
            let mut y = vec![0u8; yuv420_len(self.w, self.h)];
            rgb_to_yuv420p(&self.bases[&key], self.w, self.h, &mut y, self.yuv_threads);
            self.bases_yuv.insert(key, Arc::new(y));
        }
        Ok((key, sp, cue))
    }

    /// RGB24 프레임 합성: 베이스 memcpy + 동적 요소.
    pub fn render_frame(&mut self, f: u64, out: &mut [u8]) -> Result<(), String> {
        let (key, sp, cue) = self.prepare(f, false)?;
        if self.studio_in_dolly(f) {
            return self.compose_dolly(f, key, out);
        }
        out.copy_from_slice(&self.bases[&key]);
        let mut c = Canvas::new(self.w, self.h, out);
        self.draw_dynamic(&mut c, f, sp, cue)
    }

    /// yuv420p용 작업: RGB 프레임을 완성하고, 변환 단계가 쓸 베이스(RGB · YUV)와 바뀔 수 있는 영역을 돌려준다.
    pub fn render_frame_job(&mut self, f: u64, rgb: &mut [u8]) -> Result<YuvJobParts, String> {
        let (key, sp, cue) = self.prepare(f, true)?;
        if self.studio_in_dolly(f) {
            self.compose_dolly(f, key, rgb)?;
        } else {
            rgb.copy_from_slice(&self.bases[&key]);
            let mut c = Canvas::new(self.w, self.h, rgb);
            self.draw_dynamic(&mut c, f, sp, cue)?;
        }
        Ok(YuvJobParts { base_rgb: self.bases[&key].clone(), base_yuv: self.bases_yuv[&key].clone(), regions: self.dirty_regions_at(f, cue) })
    }

    /// 변환 단계: YUV 베이스를 복사하고, 바뀔 수 있는 영역 안에서 베이스와 실제로 달라진 블록만 다시 변환한다.
    pub fn compose_yuv(rgb: &[u8], w: usize, h: usize, parts: &YuvJobParts, yuv_out: &mut [u8]) -> usize {
        yuv_out.copy_from_slice(&parts.base_yuv);
        parts.regions.iter().map(|r| convert_region_diff(rgb, &parts.base_rgb, w, h, yuv_out, *r)).sum()
    }

    /// 한 스레드에서 바로 yuv420p 프레임을 만든다(시험 · 단순 경로).
    pub fn render_frame_yuv(&mut self, f: u64, rgb: &mut [u8], yuv_out: &mut [u8]) -> Result<(), String> {
        let parts = self.render_frame_job(f, rgb)?;
        Renderer::compose_yuv(rgb, self.w, self.h, &parts, yuv_out);
        Ok(())
    }

    /// 타이머 문자열의 시작 x(오른쪽 정렬 기준점 - 최대 폭).
    fn timer_x(&self) -> i32 {
        self.geo.timer_right - self.timer_w.ceil() as i32
    }

    /// 타이머: 시작점에서 가장 왼쪽 잉크(음수 xmin)와 여백만큼 더 왼쪽부터 화면 오른쪽 끝까지.
    fn timer_rect(&self) -> Rect {
        let g = &self.geo;
        let x0 = self.timer_x() + self.timer_min_xmin - 8 - 16;
        Rect::new(x0, g.timer_y - 12, self.w as i32 - x0, (g.timer_px * 2.2) as i32)
    }

    /// draw_dynamic이 손대는 모든 영역(돌리 구간 뒤 기준).
    pub fn dirty_regions(&self, cue: i32) -> Vec<Region> {
        self.dirty_regions_at(u64::MAX, cue)
    }

    /// 프레임 f에서 바뀔 수 있는 모든 영역(겹치지 않게 정리하지 않아도 결과는 같다).
    /// 스튜디오 돌리 구간은 전체 화면, 그 뒤는 진행선 · 타이머 · LED · (B-roll 때) OLED.
    pub fn dirty_regions_at(&self, f: u64, cue: i32) -> Vec<Region> {
        if self.studio.is_some() {
            return self.studio_regions(f, cue);
        }
        let g = &self.geo;
        let mut rects = vec![Rect::new(g.progress.x - 2, g.progress.y - 2, g.progress.w + 4, g.progress.h + 4), self.timer_rect()];
        if cue >= 0 {
            rects.push(g.broll_card);
            rects.push(g.strip_card);
        } else {
            rects.push(g.wave_in(self.plan.mode, g.shared_card)); // 좌/우 파형 영역을 모두 덮는다
        }
        rects.into_iter().filter_map(|r| Region::aligned(r.x, r.y, r.w, r.h, self.w, self.h)).collect()
    }

    // ---------- 프레임마다 ----------

    fn draw_dynamic(&mut self, c: &mut Canvas, f: u64, sp: Speaker, cue: i32) -> Result<(), String> {
        if self.studio.is_some() {
            return self.draw_dynamic_studio(c, f, sp, cue);
        }
        let g = &self.geo;
        let total = self.plan.total_frames.max(1);
        // 진행률
        let pw = ((g.progress.w as u64 * (f + 1)) / total) as i32;
        c.round_rect(Rect::new(g.progress.x, g.progress.y, pw.max(g.progress.h), g.progress.h), g.progress.h / 2, GOLD);
        // 타이머(DM Mono, 글리프 캐시)
        let t = format!("{} / {}", fmt_time(f / 30), self.timer_total);
        let (tx, ty, tp) = (self.timer_x(), g.timer_y, g.timer_px);
        self.fonts.draw(c, Face::Mono, tp, tx, ty, SUB, &t);
        // 파형
        let amps: Vec<u8> = self.wave.bars(f).to_vec();
        let (lr, rr, sr) = if cue >= 0 {
            self.geo.strip_waves()
        } else {
            (
                self.geo.wave_in(self.plan.mode, self.geo.left_card),
                self.geo.wave_in(self.plan.mode, self.geo.right_card),
                self.geo.wave_in(self.plan.mode, self.geo.shared_card),
            )
        };
        let min_h = if cue >= 0 { 4 } else { 6 };
        match sp {
            Speaker::HostLeft => {
                draw_bars(c, lr, &amps, &|_, _| GOLD, 1.0, min_h);
                draw_bars(c, rr, &amps, &|_, _| DIM_BAR, 0.22, min_h);
            }
            Speaker::HostRight => {
                draw_bars(c, lr, &amps, &|_, _| DIM_BAR, 0.22, min_h);
                draw_bars(c, rr, &amps, &|_, _| BLUE, 1.0, min_h);
            }
            Speaker::HostShared => {
                let n = amps.len();
                let wide: Vec<u8> = (0..n * 2).map(|i| if i < n { amps[n - 1 - i] } else { amps[i - n] }).collect();
                draw_bars(c, sr, &wide, &|i, n| lerp(GOLD, BLUE, i as f32 / (n - 1).max(1) as f32), 1.0, min_h);
            }
        }
        // 동영상 B-roll
        if let Some(active) = self.clips.as_mut() {
            for (r, clip) in active.clips.iter_mut() {
                let fr = clip.next()?;
                c.blit(fr, r.w as usize, r.h as usize, r.x, r.y);
            }
        }
        // B-roll 위 오버레이(출처 배지 · 자산 이름 · VS)
        if cue >= 0 {
            self.draw_cue_overlay(c, cue as usize);
        }
        Ok(())
    }

    #[expect(clippy::too_many_arguments, reason = "preserve the existing call signature")]
    fn pill(&mut self, c: &mut Canvas, face: Face, px: f32, x: i32, y: i32, fg: Rgb, bg: Rgb, alpha: u8, text: &str, right_align: bool) {
        let tw = self.fonts.measure(face, px, text).ceil() as i32;
        let pad = (px * 0.6) as i32;
        let h = (px * 1.6) as i32;
        let w = tw + pad * 2;
        let x0 = if right_align { x - w } else { x };
        let r = Rect::new(x0, y, w, h);
        if alpha == 255 {
            c.round_rect(r, h / 2, bg);
        } else {
            c.blend_rect(Rect::new(r.x + h / 2, r.y, r.w - 2 * (h / 2), r.h), bg, alpha);
            // 둥근 끝: 반투명 대신 불투명 원 끝을 피하려 같은 알파로 원 근사
            for side in [r.x + h / 2, r.right() - h / 2] {
                let rad = h / 2;
                for yy in r.y.max(0)..r.bottom().min(c.h as i32) {
                    for xx in (side - rad).max(0)..(side + rad).min(c.w as i32) {
                        let inside_mid = xx >= r.x + h / 2 && xx < r.right() - h / 2;
                        if inside_mid {
                            continue;
                        }
                        let d = ((xx as f32 + 0.5 - side as f32).powi(2) + (yy as f32 + 0.5 - (r.y + rad) as f32).powi(2)).sqrt();
                        let cov = (rad as f32 - d + 0.5).clamp(0.0, 1.0);
                        c.blend_px(xx as usize, yy as usize, bg, (cov * alpha as f32) as u32);
                    }
                }
            }
        }
        let ty = y + (h as f32 - px * 1.18) as i32 / 2;
        self.fonts.draw(c, face, px, x0 + pad, ty, fg, text);
    }

    fn draw_cue_overlay(&mut self, c: &mut Canvas, ci: usize) {
        let cue = self.plan.cues[ci].clone();
        let rects = self.box_rects(&cue);
        let portrait = self.plan.mode == Mode::Portrait;
        let badge_px = if portrait { 24.0 } else { 22.0 };
        let card = self.geo.broll_card;
        // 우측 상단 출처 배지(필수)
        let badge = self.fonts.ellipsize(Face::Semi, badge_px, &cue.badge, card.w as f32 * 0.6);
        self.pill(c, Face::Semi, badge_px, card.right() - 28, card.y + 28, TEXT, hex(0x05070A), 215, &badge, true);
        // 자산 이름
        for (a, r) in cue.assets.iter().zip(rects.iter()) {
            if let Some(l) = a.label.as_deref().filter(|l| !l.trim().is_empty()) {
                let l = self.fonts.ellipsize(Face::Bold, 26.0, l, r.w as f32 - 80.0);
                self.pill(c, Face::Bold, 26.0, r.x + 16, r.bottom() - 60, TEXT, hex(0x05070A), 200, &l, false);
            }
        }
        if cue.layout == Layout::SplitVs {
            let (cx, cy) = if portrait {
                (rects[0].x + rects[0].w / 2, (rects[0].bottom() + rects[1].y) / 2)
            } else {
                ((rects[0].right() + rects[1].x) / 2, rects[0].y + rects[0].h / 2)
            };
            c.circle(cx, cy, 46, BG);
            c.circle(cx, cy, 40, GOLD);
            let w = self.fonts.measure(Face::Bold, 34.0, "VS");
            self.fonts.draw(c, Face::Bold, 34.0, cx - (w / 2.0) as i32, cy - 21, BG, "VS");
        }
    }

    // ---------- 상태가 바뀔 때만 ----------

    fn build_base(&mut self, ch: usize, sp: Speaker, cue: i32, sub: i32) -> Result<Vec<u8>, String> {
        if self.studio.is_some() {
            return self.build_base_studio(ch, sp, cue, sub);
        }
        let mut buf = vec![0u8; self.frame_bytes()];
        let mut c = Canvas::new(self.w, self.h, &mut buf);
        c.fill(BG);
        let chap = self.plan.chapters[ch].clone();
        let portrait = self.plan.mode == Mode::Portrait;
        let side_a = chap.side_a_label.clone().unwrap_or_else(|| "A 입장".into());
        let side_b = chap.side_b_label.clone().unwrap_or_else(|| "B 입장".into());
        let corner = if chap.corner_index > 0 { chap.corner_index as usize } else { ch + 1 };

        // 헤더
        let brand = self.plan.brand.clone();
        let title = self.plan.title.clone();
        if portrait {
            let bw = self.fonts.draw(&mut c, Face::Bold, 34.0, 60, 70, GOLD, &brand);
            let _ = bw;
            self.pill(&mut c, Face::Bold, 28.0, 60, 140, BG, GOLD, 255, &format!("코너 {corner}"), false);
            if !title.is_empty() {
                let t = self.fonts.ellipsize(Face::Semi, 24.0, &title, 700.0);
                let pw = self.fonts.measure(Face::Bold, 28.0, &format!("코너 {corner}")) as i32 + 34 + 24;
                self.fonts.draw(&mut c, Face::Semi, 24.0, 60 + pw, 152, SUB, &t);
            }
            let lines = self.fonts.wrap(Face::Bold, 54.0, &chap.title, 960.0, 2);
            for (i, l) in lines.iter().enumerate() {
                self.fonts.draw(&mut c, Face::Bold, 54.0, 60, 220 + i as i32 * 70, TEXT, l);
            }
        } else {
            let bw = self.fonts.draw(&mut c, Face::Bold, 30.0, 80, 44, GOLD, &brand) as i32;
            if !title.is_empty() {
                let max = (self.geo.timer_right - self.timer_w as i32 - 60) - (80 + bw + 28);
                let t = self.fonts.ellipsize(Face::Semi, 24.0, &title, max as f32);
                self.fonts.draw(&mut c, Face::Semi, 24.0, 80 + bw + 28, 50, SUB, &t);
            }
            let label = format!("코너 {corner}");
            let lw = self.fonts.measure(Face::Bold, 26.0, &label) as i32 + 32;
            self.pill(&mut c, Face::Bold, 26.0, 80, 98, BG, GOLD, 255, &label, false);
            let t = self.fonts.ellipsize(Face::Bold, 40.0, &chap.title, (1760 - lw - 24) as f32);
            self.fonts.draw(&mut c, Face::Bold, 40.0, 80 + lw + 24, 96, TEXT, &t);
        }
        let g = &self.geo;
        let prog = g.progress;
        c.round_rect(prog, prog.h / 2, BORDER);

        // 본문
        if cue >= 0 {
            let cue_c = self.plan.cues[cue as usize].clone();
            let card = self.geo.broll_card;
            c.card(card, 20, CARD, BORDER, 1);
            let rects = self.box_rects(&cue_c);
            for (a, r) in cue_c.assets.iter().zip(rects.iter()) {
                c.round_rect(*r, 12, BOX_BG);
                if a.kind == AssetKind::Image {
                    let (iw, ih, px) = self.images.fitted(&a.path, r.w as u32, r.h as u32)?;
                    let (iw, ih) = (*iw as i32, *ih as i32);
                    c.blit(px, iw as usize, ih as usize, r.x + (r.w - iw) / 2, r.y + (r.h - ih) / 2);
                }
            }
            let strip = self.geo.strip_card;
            let accent = match sp {
                Speaker::HostLeft => GOLD,
                Speaker::HostRight => BLUE,
                Speaker::HostShared => BORDER,
            };
            c.card(strip, 18, CARD, if sp == Speaker::HostShared { BORDER } else { accent }, if sp == Speaker::HostShared { 1 } else { 2 });
        } else {
            match sp {
                Speaker::HostShared => {
                    let card = self.geo.shared_card;
                    c.card(card, 24, CARD, BORDER, 1);
                    let (x, y) = (card.x + if portrait { 24 } else { 32 }, card.y + 28);
                    c.circle(x + 8, y + 14, 8, GOLD);
                    c.circle(x + 30, y + 14, 8, BLUE);
                    self.fonts.draw(&mut c, Face::Semi, 24.0, x + 50, y, SUB, "진행자 1 · 진행자 2 함께");
                    self.fonts.draw(&mut c, Face::Bold, if portrait { 36.0 } else { 40.0 }, x, y + 40, TEXT, "공통 쟁점 정리");
                }
                _ => {
                    let cards = [
                        (self.geo.left_card, GOLD, "진행자 1 · 저음", side_a.clone(), sp == Speaker::HostLeft),
                        (self.geo.right_card, BLUE, "진행자 2 · 고음", side_b.clone(), sp == Speaker::HostRight),
                    ];
                    for (card, color, who, side, active) in cards {
                        c.card(card, 24, CARD, if active { color } else { BORDER }, if active { 3 } else { 1 });
                        let (x, y) = (card.x + if portrait { 24 } else { 32 }, card.y + 28);
                        c.circle(x + 8, y + 14, 8, if active { color } else { DIM_BAR });
                        self.fonts.draw(&mut c, Face::Semi, 24.0, x + 26, y, if active { color } else { SUB }, who);
                        let px = if portrait { 34.0 } else { 40.0 };
                        let maxw = (card.w - 64) as f32;
                        let lines = self.fonts.wrap(Face::Bold, px, &side, maxw, 2);
                        for (i, l) in lines.iter().enumerate() {
                            self.fonts.draw(&mut c, Face::Bold, px, x, y + 42 + i as i32 * (px as i32 + 8), if active { TEXT } else { SUB }, l);
                        }
                        if active && !portrait {
                            self.pill(&mut c, Face::Bold, 22.0, card.right() - 28, card.y + 26, BG, color, 255, "발언 중", true);
                        }
                    }
                }
            }
        }

        // 하단 핵심 안건 · 입장 요약
        let footer = self.geo.footer;
        c.card(footer, 20, CARD, BORDER, 1);
        let (label, body) = match (cue >= 0).then(|| self.plan.cues[cue as usize].caption.clone()).flatten() {
            Some(cap) => ("자료", cap),
            None => ("핵심 안건", chap.subtitle.clone().unwrap_or_else(|| chap.title.clone())),
        };
        let fx = footer.x + 32;
        self.fonts.draw(&mut c, Face::Semi, 22.0, fx, footer.y + 22, GOLD, label);
        let bpx = if portrait { 32.0 } else { 34.0 };
        let body = self.fonts.ellipsize(Face::Bold, bpx, &body, (footer.w - 64) as f32);
        self.fonts.draw(&mut c, Face::Bold, bpx, fx, footer.y + 56, TEXT, &body);
        let ry = footer.y + if portrait { 112 } else { 128 };
        let half = (footer.w - 64) / 2;
        c.circle(fx + 8, ry + 15, 8, GOLD);
        let a = self.fonts.ellipsize(Face::Semi, 26.0, &format!("진행자 1 · {side_a}"), (half - 40) as f32);
        self.fonts.draw(&mut c, Face::Semi, 26.0, fx + 26, ry, TEXT, &a);
        c.circle(fx + half + 8, ry + 15, 8, BLUE);
        let b = self.fonts.ellipsize(Face::Semi, 26.0, &format!("진행자 2 · {side_b}"), (half - 40) as f32);
        self.fonts.draw(&mut c, Face::Semi, 26.0, fx + half + 26, ry, TEXT, &b);

        // 9:16 한국어 하드섭(16:9는 계획 단계에서 비워짐)
        if portrait && sub >= 0 {
            let s = self.plan.subs[sub as usize].clone();
            let bx = self.geo.sub_box;
            c.card(bx, 24, hex(0x0A0D12), BORDER, 1);
            let (who, color) = match s.speaker {
                Some(Speaker::HostLeft) => (Some("진행자 1"), GOLD),
                Some(Speaker::HostRight) => (Some("진행자 2"), BLUE),
                Some(Speaker::HostShared) => (Some("함께"), TEXT),
                None => (None, TEXT),
            };
            let lines = self.fonts.wrap(Face::Bold, 52.0, &s.text, (bx.w - 80) as f32, 3);
            let line_h = 70;
            let label_h = if who.is_some() { 52 } else { 0 };
            let block = label_h + lines.len() as i32 * line_h;
            let mut y = bx.y + (bx.h - block) / 2;
            if let Some(wl) = who {
                let ww = self.fonts.measure(Face::Bold, 26.0, wl) as i32 + 32;
                self.pill(&mut c, Face::Bold, 26.0, bx.x + (bx.w - ww) / 2, y, BG, color, 255, wl, false);
                y += label_h;
            }
            for l in &lines {
                let lw = self.fonts.measure(Face::Bold, 52.0, l) as i32;
                self.fonts.draw(&mut c, Face::Bold, 52.0, bx.x + (bx.w - lw) / 2, y, TEXT, l);
                y += line_h;
            }
        }
        Ok(buf)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{plan, Manifest};
    use crate::text::FontPaths;
    use crate::wav::BARS;
    use serde_json::json;

    fn renderer(test: &str, mode: &str) -> Renderer {
        renderer_with(test, mode, FontPaths::default())
    }

    fn renderer_with(test: &str, mode: &str, font_paths: FontPaths) -> Renderer {
        let d = std::env::temp_dir().join(format!("synk-radio-render-unit-{}-{test}-{mode}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let img = image::RgbImage::from_fn(320, 180, |x, y| image::Rgb([(x % 256) as u8, (y % 256) as u8, 128]));
        img.save(d.join("still.png")).unwrap();
        let m: Manifest = serde_json::from_value(json!({
            "mode": mode, "audioWavPath": "x.wav", "title": "시험 회차",
            "chapters": [{"cornerIndex": 1, "title": "첫 코너 제목", "subtitle": "핵심 안건 문장", "sideALabel": "찬성", "sideBLabel": "반대", "audioStartSec": 0},
                         {"cornerIndex": 2, "title": "둘째 코너", "audioStartSec": 6}],
            "speakerSegments": [{"startSec": 0, "endSec": 2, "speaker": "host_left"}, {"startSec": 2, "endSec": 4, "speaker": "host_right"}, {"startSec": 4, "endSec": 10, "speaker": "host_shared"}],
            "cueSheet": [{"id": "img", "startSec": 3, "durationSec": 2, "tier": 1, "layout": "split_vs", "sourceBadge": "출처: 시험",
                          "assets": [{"path": "still.png", "kind": "image", "label": "왼쪽"}, {"path": "still.png", "kind": "image", "label": "오른쪽"}]}],
            "hardsubs": [{"startSec": 0, "endSec": 5, "text": "세로 쇼츠 자막입니다", "speaker": "host_left"}]
        }))
        .unwrap();
        let p = plan(&m, &d, 300).unwrap();
        let data: Vec<u8> = (0..300 * BARS).map(|i| ((i * 37) % 256) as u8).collect();
        let fonts = crate::text::FontSet::load(&font_paths, &[]).unwrap();
        Renderer::new(p, fonts, Waveform { frames: 300, data }).unwrap()
    }

    #[test]
    fn dirty_rect_yuv_equals_full_conversion_and_bases_are_cached() {
        for mode in ["16x9", "9x16"] {
            let mut r = renderer("dirty_rect", mode);
            let (w, h) = (r.w, r.h);
            let mut rgb = vec![0u8; w * h * 3];
            let mut yuv = vec![0u8; yuv420_len(w, h)];
            let mut full = vec![0u8; yuv420_len(w, h)];
            for f in [0u64, 1, 30, 70, 95, 100, 130, 200, 299] {
                r.render_frame_yuv(f, &mut rgb, &mut yuv).unwrap();
                rgb_to_yuv420p(&rgb, w, h, &mut full, 2);
                assert!(yuv == full, "{mode} 프레임 {f}: dirty rect 밖에서 바뀐 픽셀이 있음");
                let mut rgb2 = vec![0u8; w * h * 3];
                r.render_frame(f, &mut rgb2).unwrap();
                assert!(rgb == rgb2);
            }
            // 1~59 프레임은 같은 상태(챕터1 · 왼쪽 화자 · 큐 없음)라 베이스를 다시 만들지 않는다.
            r.render_frame(2, &mut rgb).unwrap(); // 299 → 2: 상태가 바뀌어 한 번 다시 만든다
            let before = r.base_builds;
            for f in 3..59 {
                r.render_frame(f, &mut rgb).unwrap();
            }
            assert_eq!(r.base_builds, before, "{mode}");
        }
    }
    #[test]
    fn proportional_mono_timer_stays_inside_dirty_rect() {
        // fonts.mono에 비례 글꼴(SUIT)을 주면 숫자마다 폭이 달라 타이머 끝이 고정 폭 추정 밖으로 나갈 수 있다.
        let dir = crate::text::find_repo_font_dir(&[]).expect("docs/브랜드_폰트 를 찾지 못함");
        let prop = dir.join("SUIT").join("SUIT-ExtraBold.otf");
        for mode in ["16x9", "9x16"] {
            let mut r = renderer_with("prop_timer", mode, FontPaths { mono: Some(prop.clone()), ..FontPaths::default() });
            let (w, h) = (r.w, r.h);
            let digit_w: Vec<f32> = ('0'..='9').map(|d| r.fonts.measure(Face::Mono, r.geo.timer_px, &d.to_string())).collect();
            let spread = digit_w.iter().cloned().fold(f32::MIN, f32::max) - digit_w.iter().cloned().fold(f32::MAX, f32::min);
            assert!(spread > 0.5, "비례 글꼴이 아님(숫자 폭 차 {spread})");
            // 타이머 영역이 화면 오른쪽 끝까지 덮는지
            let regs = r.dirty_regions(-1);
            assert!(regs.iter().any(|g| g.x1 == w && g.y0 <= r.geo.timer_y as usize), "{mode}: 타이머 영역이 오른쪽 끝까지 닿지 않음");
            // 왼쪽: 시작점 + 가장 작은 xmin(음수 베어링)보다 더 왼쪽부터 덮는다.
            let ink_left = r.timer_x() + r.timer_min_xmin;
            assert!(r.timer_min_xmin <= 0);
            assert!(regs.iter().any(|g| g.x1 == w && (g.x0 as i32) <= ink_left - 8), "{mode}: 타이머 왼쪽 오버행이 dirty rect 밖");
            let mut rgb = vec![0u8; w * h * 3];
            let mut yuv = vec![0u8; yuv420_len(w, h)];
            let mut full = vec![0u8; yuv420_len(w, h)];
            // 00:00:00 → 00:00:01 → … 00:00:09: 초가 바뀔 때마다 타이머 폭이 달라진다.
            for f in (0u64..300).step_by(30).chain([31, 59, 61, 299]) {
                r.render_frame_yuv(f, &mut rgb, &mut yuv).unwrap();
                rgb_to_yuv420p(&rgb, w, h, &mut full, 2);
                assert!(yuv == full, "{mode} 프레임 {f}: 타이머가 dirty rect 밖으로 나감");
            }
        }
    }

    #[test]
    fn still_images_load_lazily_and_release_after_cue() {
        let mut r = renderer("lazy_images", "16x9");
        assert!(r.images.is_empty(), "시작 시 정지 이미지를 미리 디코딩함");
        let mut rgb = vec![0u8; r.frame_bytes()];
        r.render_frame(100, &mut rgb).unwrap(); // 3.33초: 이미지 큐 활성
        assert!(!r.images.is_empty() && r.images.len() <= crate::broll::IMAGE_CACHE_MAX);
        r.render_frame(200, &mut rgb).unwrap(); // 큐 종료
        assert!(r.images.is_empty(), "큐가 끝났는데 이미지가 남음");
    }
}
