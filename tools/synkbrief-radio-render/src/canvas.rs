//! RGB24 CPU 래스터 기본 도형(클리핑 · 알파 블렌드 · 안티에일리어싱 둥근 모서리).

pub type Rgb = [u8; 3];

pub const fn hex(v: u32) -> Rgb {
    [(v >> 16) as u8, (v >> 8) as u8, v as u8]
}

pub fn lerp(a: Rgb, b: Rgb, t: f32) -> Rgb {
    let t = t.clamp(0.0, 1.0);
    [
        (a[0] as f32 + (b[0] as f32 - a[0] as f32) * t) as u8,
        (a[1] as f32 + (b[1] as f32 - a[1] as f32) * t) as u8,
        (a[2] as f32 + (b[2] as f32 - a[2] as f32) * t) as u8,
    ]
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Rect {
    pub const fn new(x: i32, y: i32, w: i32, h: i32) -> Self {
        Rect { x, y, w, h }
    }
    pub fn inset(&self, d: i32) -> Rect {
        Rect::new(self.x + d, self.y + d, (self.w - 2 * d).max(0), (self.h - 2 * d).max(0))
    }
    pub fn right(&self) -> i32 {
        self.x + self.w
    }
    pub fn bottom(&self) -> i32 {
        self.y + self.h
    }
}

pub struct Canvas<'a> {
    pub w: usize,
    pub h: usize,
    pub px: &'a mut [u8],
}

#[inline]
fn mix(d: u8, c: u8, a: u32) -> u8 {
    ((d as u32 * (255 - a) + c as u32 * a + 127) / 255) as u8
}

impl<'a> Canvas<'a> {
    pub fn new(w: usize, h: usize, px: &'a mut [u8]) -> Self {
        assert_eq!(px.len(), w * h * 3);
        Canvas { w, h, px }
    }

    /// 화면 안으로 자른 (x0, y0, x1, y1).
    fn clip(&self, r: Rect) -> Option<(usize, usize, usize, usize)> {
        let x0 = r.x.max(0);
        let y0 = r.y.max(0);
        let x1 = r.right().min(self.w as i32);
        let y1 = r.bottom().min(self.h as i32);
        if x0 >= x1 || y0 >= y1 {
            None
        } else {
            Some((x0 as usize, y0 as usize, x1 as usize, y1 as usize))
        }
    }

    pub fn fill(&mut self, c: Rgb) {
        for p in self.px.chunks_exact_mut(3) {
            p.copy_from_slice(&c);
        }
    }

    pub fn fill_rect(&mut self, r: Rect, c: Rgb) {
        if let Some((x0, y0, x1, y1)) = self.clip(r) {
            for y in y0..y1 {
                let row = &mut self.px[(y * self.w + x0) * 3..(y * self.w + x1) * 3];
                for p in row.chunks_exact_mut(3) {
                    p.copy_from_slice(&c);
                }
            }
        }
    }

    pub fn blend_rect(&mut self, r: Rect, c: Rgb, a: u8) {
        if let Some((x0, y0, x1, y1)) = self.clip(r) {
            let a = a as u32;
            for y in y0..y1 {
                let row = &mut self.px[(y * self.w + x0) * 3..(y * self.w + x1) * 3];
                for p in row.chunks_exact_mut(3) {
                    p[0] = mix(p[0], c[0], a);
                    p[1] = mix(p[1], c[1], a);
                    p[2] = mix(p[2], c[2], a);
                }
            }
        }
    }

    #[inline]
    pub fn blend_px(&mut self, x: usize, y: usize, c: Rgb, a: u32) {
        if a == 0 {
            return;
        }
        let i = (y * self.w + x) * 3;
        let p = &mut self.px[i..i + 3];
        if a >= 255 {
            p.copy_from_slice(&c);
        } else {
            p[0] = mix(p[0], c[0], a);
            p[1] = mix(p[1], c[1], a);
            p[2] = mix(p[2], c[2], a);
        }
    }

    /// 글리프 커버리지 마스크(w×h, 0~255)를 색으로 섞는다.
    pub fn blend_mask(&mut self, x: i32, y: i32, w: usize, h: usize, mask: &[u8], c: Rgb) {
        for my in 0..h {
            let yy = y + my as i32;
            if yy < 0 || yy >= self.h as i32 {
                continue;
            }
            for mx in 0..w {
                let xx = x + mx as i32;
                if xx < 0 || xx >= self.w as i32 {
                    continue;
                }
                self.blend_px(xx as usize, yy as usize, c, mask[my * w + mx] as u32);
            }
        }
    }

    /// 안티에일리어싱 둥근 사각형 채우기. 모서리 띠만 픽셀 단위로 계산한다.
    pub fn round_rect(&mut self, r: Rect, radius: i32, c: Rgb) {
        let rad = radius.min(r.w / 2).min(r.h / 2).max(0);
        if rad == 0 {
            self.fill_rect(r, c);
            return;
        }
        self.fill_rect(Rect::new(r.x, r.y + rad, r.w, r.h - 2 * rad), c);
        let radf = rad as f32;
        for band in 0..2 {
            let (by, cy) = if band == 0 {
                (r.y, (r.y + rad) as f32)
            } else {
                (r.bottom() - rad, (r.bottom() - rad) as f32)
            };
            for y in by..by + rad {
                if y < 0 || y >= self.h as i32 {
                    continue;
                }
                let py = y as f32 + 0.5;
                for x in r.x..r.right() {
                    if x < 0 || x >= self.w as i32 {
                        continue;
                    }
                    let px = x as f32 + 0.5;
                    let cx = if x < r.x + rad {
                        (r.x + rad) as f32
                    } else if x >= r.right() - rad {
                        (r.right() - rad) as f32
                    } else {
                        px
                    };
                    let d = ((px - cx).powi(2) + (py - cy).powi(2)).sqrt();
                    let cov = (radf - d + 0.5).clamp(0.0, 1.0);
                    self.blend_px(x as usize, y as usize, c, (cov * 255.0) as u32);
                }
            }
        }
    }

    /// 반투명 안티에일리어싱 둥근 사각형. 가운데 밴드는 `blend_rect`, 위·아래 모서리 밴드만 픽셀 단위로 계산한다.
    pub fn blend_round_rect(&mut self, r: Rect, radius: i32, c: Rgb, alpha: u8) {
        if alpha == 0 || r.w <= 0 || r.h <= 0 {
            return;
        }
        let rad = radius.min(r.w / 2).min(r.h / 2).max(0);
        if rad == 0 {
            self.blend_rect(r, c, alpha);
            return;
        }
        self.blend_rect(Rect::new(r.x, r.y + rad, r.w, r.h - 2 * rad), c, alpha);
        let radf = rad as f32;
        let af = alpha as f32;
        for band in 0..2 {
            let (by, cy) = if band == 0 { (r.y, (r.y + rad) as f32) } else { (r.bottom() - rad, (r.bottom() - rad) as f32) };
            for y in by..by + rad {
                if y < 0 || y >= self.h as i32 {
                    continue;
                }
                let py = y as f32 + 0.5;
                for x in r.x.max(0)..r.right().min(self.w as i32) {
                    let px = x as f32 + 0.5;
                    let cx = if x < r.x + rad {
                        (r.x + rad) as f32
                    } else if x >= r.right() - rad {
                        (r.right() - rad) as f32
                    } else {
                        px
                    };
                    let d = ((px - cx).powi(2) + (py - cy).powi(2)).sqrt();
                    let cov = (radf - d + 0.5).clamp(0.0, 1.0);
                    self.blend_px(x as usize, y as usize, c, (cov * af).round() as u32);
                }
            }
        }
    }

    /// 둥근 사각형 커버리지(0..1): 반경 rad의 둥근 사각형 r 안에 픽셀 중심 (px, py)가 얼마나 들어가는지.
    fn round_rect_cov(r: Rect, rad: i32, px: f32, py: f32) -> f32 {
        if r.w <= 0 || r.h <= 0 {
            return 0.0;
        }
        let (x0, y0, x1, y1) = (r.x as f32, r.y as f32, r.right() as f32, r.bottom() as f32);
        let radf = rad as f32;
        let cx = px.clamp(x0 + radf, x1 - radf);
        let cy = py.clamp(y0 + radf, y1 - radf);
        let (dx, dy) = (px - cx, py - cy);
        if dx == 0.0 && dy == 0.0 {
            // 모서리 원 밖이 아닌 곧은 변 구간: 가장 가까운 변까지의 거리로 커버리지.
            let edge = (px - x0).min(x1 - px).min(py - y0).min(y1 - py);
            return (edge + 0.5).clamp(0.0, 1.0);
        }
        let d = (dx * dx + dy * dy).sqrt();
        if rad == 0 {
            return 0.0;
        }
        (radf - d + 0.5).clamp(0.0, 1.0)
    }

    /// 1px 안티에일리어싱 둥근 외곽선(바깥 둥근 사각형 − 1px 안쪽 둥근 사각형). 스모크드 글래스 카드의 림용.
    pub fn blend_round_rect_border(&mut self, r: Rect, radius: i32, c: Rgb, alpha: u8) {
        if alpha == 0 || r.w <= 0 || r.h <= 0 {
            return;
        }
        let rad = radius.min(r.w / 2).min(r.h / 2).max(0);
        let inner = r.inset(1);
        let irad = (rad - 1).max(0);
        let af = alpha as f32;
        let px_at = |s: &mut Self, x: i32, y: i32| {
            if x < 0 || y < 0 || x >= s.w as i32 || y >= s.h as i32 {
                return;
            }
            let (fx, fy) = (x as f32 + 0.5, y as f32 + 0.5);
            let outer = Self::round_rect_cov(r, rad, fx, fy);
            let inn = Self::round_rect_cov(inner, irad, fx, fy);
            let cov = (outer - inn).clamp(0.0, 1.0);
            s.blend_px(x as usize, y as usize, c, (cov * af).round() as u32);
        };
        // 위·아래 모서리 밴드(rad+1 행)는 전체 폭을, 그 사이 곧은 변은 좌우 2열만 본다.
        let band = rad + 1;
        for y in r.y..r.bottom() {
            if y < r.y + band || y >= r.bottom() - band {
                for x in r.x..r.right() {
                    px_at(self, x, y);
                }
            } else {
                for x in [r.x, r.x + 1, r.right() - 2, r.right() - 1] {
                    px_at(self, x, y);
                }
            }
        }
    }

    pub fn card(&mut self, r: Rect, radius: i32, fill: Rgb, border: Rgb, thickness: i32) {
        self.round_rect(r, radius, border);
        self.round_rect(r.inset(thickness), (radius - thickness).max(0), fill);
    }

    pub fn circle(&mut self, cx: i32, cy: i32, radius: i32, c: Rgb) {
        let rf = radius as f32;
        for y in (cy - radius - 1).max(0)..(cy + radius + 1).min(self.h as i32) {
            for x in (cx - radius - 1).max(0)..(cx + radius + 1).min(self.w as i32) {
                let d = ((x as f32 + 0.5 - cx as f32).powi(2) + (y as f32 + 0.5 - cy as f32).powi(2)).sqrt();
                let cov = (rf - d + 0.5).clamp(0.0, 1.0);
                self.blend_px(x as usize, y as usize, c, (cov * 255.0) as u32);
            }
        }
    }

    /// 세로 그라데이션 알파: r 안의 행 y에서 top_alpha → bot_alpha(선형). 범위 밖이면 0.
    pub fn vgrad_alpha(r: Rect, top_alpha: u8, bot_alpha: u8, y: i32) -> u32 {
        if r.h <= 0 || y < r.y || y >= r.bottom() {
            return 0;
        }
        let span = (r.h - 1).max(1) as i64;
        let t = (y - r.y) as i64;
        let (a, b) = (top_alpha as i64, bot_alpha as i64);
        ((a * (span - t) + b * t + span / 2) / span) as u32
    }

    /// 상단 헤더 · 하단 자막용 부드러운 세로 그라데이션 블렌딩(행마다 같은 알파).
    pub fn blend_vgrad(&mut self, r: Rect, color: Rgb, top_alpha: u8, bot_alpha: u8) {
        if let Some((x0, y0, x1, y1)) = self.clip(r) {
            for y in y0..y1 {
                let a = Self::vgrad_alpha(r, top_alpha, bot_alpha, y as i32);
                if a == 0 {
                    continue;
                }
                let row = &mut self.px[(y * self.w + x0) * 3..(y * self.w + x1) * 3];
                for p in row.chunks_exact_mut(3) {
                    p[0] = mix(p[0], color[0], a);
                    p[1] = mix(p[1], color[1], a);
                    p[2] = mix(p[2], color[2], a);
                }
            }
        }
    }

    /// 반투명 사각형(경계 안전). `blend_rect`의 이름 맞춤.
    pub fn fill_rect_alpha(&mut self, r: Rect, c: Rgb, a: u8) {
        if a == 255 {
            self.fill_rect(r, c);
        } else if a > 0 {
            self.blend_rect(r, c, a);
        }
    }

    /// 1px 가로선(경계 안전).
    pub fn hline(&mut self, x: i32, y: i32, w: i32, c: Rgb, a: u8) {
        self.fill_rect_alpha(Rect::new(x, y, w, 1), c, a);
    }

    /// 가산 블렌딩: out = clamp(out + src * gain, 0, 255). 마이크 LED 델타 마스크용.
    pub fn add_rgb_scaled(&mut self, src: &[u8], sw: usize, sh: usize, dx: i32, dy: i32, gain: f32) {
        self.add_rgb_scaled_rows(src, sw, sh, dx, dy, gain, |_| 256);
    }

    /// 가산 블렌딩 + 행별 감쇠(0..=256, 256 = 그대로). 비네트 아래에 있는 LED를 비네트만큼 어둡게 더할 때 쓴다.
    pub fn add_rgb_scaled_rows(&mut self, src: &[u8], sw: usize, sh: usize, dx: i32, dy: i32, gain: f32, row_scale: impl Fn(i32) -> u32) {
        let g = (gain.clamp(0.0, 4.0) * 256.0).round() as u32;
        if g == 0 || src.len() < sw * sh * 3 {
            return;
        }
        let Some((x0, y0, x1, y1)) = self.clip(Rect::new(dx, dy, sw as i32, sh as i32)) else {
            return;
        };
        let sx0 = (x0 as i32 - dx) as usize;
        let n = (x1 - x0) * 3;
        for yy in y0..y1 {
            let k = (g * row_scale(yy as i32).min(256) + 128) >> 8;
            if k == 0 {
                continue;
            }
            let sy = (yy as i32 - dy) as usize;
            let s = &src[(sy * sw + sx0) * 3..(sy * sw + sx0) * 3 + n];
            let d = &mut self.px[(yy * self.w + x0) * 3..(yy * self.w + x0) * 3 + n];
            for (o, &v) in d.iter_mut().zip(s) {
                if v != 0 {
                    *o = (*o as u32 + ((v as u32 * k + 128) >> 8)).min(255) as u8;
                }
            }
        }
    }

    /// 글리프 커버리지 마스크를 추가 알파(0~255)로 약하게 섞는다(그림자용).
    pub fn blend_mask_alpha(&mut self, x: i32, y: i32, w: usize, h: usize, mask: &[u8], c: Rgb, alpha: u8) {
        let a = alpha as u32;
        for my in 0..h {
            let yy = y + my as i32;
            if yy < 0 || yy >= self.h as i32 {
                continue;
            }
            for mx in 0..w {
                let xx = x + mx as i32;
                if xx < 0 || xx >= self.w as i32 {
                    continue;
                }
                self.blend_px(xx as usize, yy as usize, c, (mask[my * w + mx] as u32 * a + 127) / 255);
            }
        }
    }

    /// RGB24 소스(sw×sh)를 (x, y)에 그대로 복사.
    pub fn blit(&mut self, src: &[u8], sw: usize, sh: usize, x: i32, y: i32) {
        let Some((x0, y0, x1, y1)) = self.clip(Rect::new(x, y, sw as i32, sh as i32)) else {
            return;
        };
        let sx0 = (x0 as i32 - x) as usize;
        let n = (x1 - x0) * 3;
        for yy in y0..y1 {
            let sy = (yy as i32 - y) as usize;
            let s = (sy * sw + sx0) * 3;
            let d = (yy * self.w + x0) * 3;
            self.px[d..d + n].copy_from_slice(&src[s..s + n]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clipping_and_blit_stay_in_bounds() {
        let mut buf = vec![0u8; 10 * 6 * 3];
        let mut c = Canvas::new(10, 6, &mut buf);
        c.fill_rect(Rect::new(-5, -5, 8, 8), [255, 0, 0]);
        c.round_rect(Rect::new(4, 1, 30, 30), 6, [0, 255, 0]);
        c.circle(9, 5, 4, [0, 0, 255]);
        let src = vec![7u8; 4 * 4 * 3];
        c.blit(&src, 4, 4, 8, 4);
        assert_eq!(&buf[0..3], &[255, 0, 0]);
        assert_eq!(&buf[(5 * 10 + 9) * 3..], &[7, 7, 7]);
    }

    #[test]
    fn vgrad_and_additive_blend_are_bounded() {
        let mut buf = vec![100u8; 8 * 8 * 3];
        let mut c = Canvas::new(8, 8, &mut buf);
        // 위 0 → 아래 255: 첫 행은 그대로, 마지막 행은 완전히 검정.
        c.blend_vgrad(Rect::new(-3, 0, 20, 8), [0, 0, 0], 0, 255);
        assert_eq!(&c.px[0..3], &[100, 100, 100]);
        assert_eq!(&c.px[(7 * 8) * 3..(7 * 8) * 3 + 3], &[0, 0, 0]);
        assert_eq!(Canvas::vgrad_alpha(Rect::new(0, 10, 4, 5), 0, 200, 9), 0);
        assert_eq!(Canvas::vgrad_alpha(Rect::new(0, 10, 4, 5), 0, 200, 14), 200);
        // 가산: 화면 밖으로 나간 부분은 잘리고, 255에서 포화한다.
        let src = vec![200u8; 4 * 4 * 3];
        c.fill(Rgb::from([100, 100, 100]));
        c.add_rgb_scaled(&src, 4, 4, 6, 6, 1.0);
        assert_eq!(&c.px[(7 * 8 + 7) * 3..], &[255, 255, 255]);
        assert_eq!(&c.px[(5 * 8 + 5) * 3..(5 * 8 + 5) * 3 + 3], &[100, 100, 100]);
        c.fill(Rgb::from([10, 10, 10]));
        c.add_rgb_scaled(&src, 4, 4, -2, -2, 0.5);
        assert_eq!(&c.px[0..3], &[110, 110, 110]);
        c.add_rgb_scaled(&src, 4, 4, 0, 0, 0.0);
        assert_eq!(&c.px[0..3], &[110, 110, 110]);
    }
    #[test]
    fn blend_round_rect_and_border_respect_corners() {
        let (w, h) = (40usize, 30usize);
        let mut buf = vec![200u8; w * h * 3];
        let mut c = Canvas::new(w, h, &mut buf);
        let r = Rect::new(5, 5, 30, 20);
        c.blend_round_rect(r, 8, [0, 0, 0], 128);
        let at = |c: &Canvas, x: usize, y: usize| c.px[(y * w + x) * 3];
        // 모서리 바깥(사각형 꼭짓점)과 사각형 바깥은 그대로.
        assert_eq!(at(&c, 5, 5), 200);
        assert_eq!(at(&c, 34, 24), 200);
        assert_eq!(at(&c, 4, 15), 200);
        assert_eq!(at(&c, 20, 25), 200);
        // 가운데와 모서리 밴드 안쪽은 알파만큼 섞인다.
        let mid = mix(200, 0, 128);
        assert_eq!(at(&c, 20, 15), mid);
        assert_eq!(at(&c, 20, 6), mid);
        assert_eq!(at(&c, 13, 13), mid);
        // 테두리: 안쪽은 건드리지 않고 1px 림만, 꼭짓점 바깥도 그대로.
        c.fill([200, 200, 200]);
        c.blend_round_rect_border(r, 8, [0, 0, 0], 255);
        assert_eq!(at(&c, 20, 15), 200);
        assert_eq!(at(&c, 20, 7), 200);
        assert_eq!(at(&c, 5, 5), 200);
        assert_eq!(at(&c, 4, 15), 200);
        assert_eq!(at(&c, 5, 15), 0);
        assert_eq!(at(&c, 34, 15), 0);
        assert_eq!(at(&c, 20, 5), 0);
        assert_eq!(at(&c, 20, 24), 0);
        assert_eq!(at(&c, 6, 15), 200);
        // 모서리 호 위 어딘가는 부분적으로 섞인다.
        let arc = (5..14).flat_map(|y| (5..14).map(move |x| (x, y))).filter(|&(x, y)| at(&c, x, y) < 200).count();
        assert!(arc > 6, "호 픽셀 {arc}");
        // 반경 0이면 일반 사각형 외곽선.
        c.fill([200, 200, 200]);
        c.blend_round_rect_border(Rect::new(2, 2, 6, 6), 0, [0, 0, 0], 255);
        assert_eq!(at(&c, 2, 2), 0);
        assert_eq!(at(&c, 4, 4), 200);
        assert_eq!(at(&c, 8, 4), 200);
    }
}
