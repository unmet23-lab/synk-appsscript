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
}
