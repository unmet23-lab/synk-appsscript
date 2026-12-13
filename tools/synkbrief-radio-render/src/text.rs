//! fontdue 기반 한글 텍스트 래스터라이즈(글리프 캐시 · 폴백 · 줄바꿈).
use crate::canvas::{Canvas, Rgb};
use fontdue::{Font, FontSettings};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Face {
    Bold = 0,
    Semi = 1,
    Regular = 2,
    Mono = 3,
}

pub struct Glyph {
    pub w: usize,
    pub h: usize,
    pub xmin: i32,
    pub ymin: i32,
    pub advance: f32,
    pub data: Vec<u8>,
}

#[derive(Clone, Debug, Default)]
pub struct FontPaths {
    pub bold: Option<PathBuf>,
    pub semi: Option<PathBuf>,
    pub regular: Option<PathBuf>,
    pub mono: Option<PathBuf>,
}

pub struct FontSet {
    faces: Vec<Font>,
    pub sources: Vec<String>,
    fallback: Option<Font>,
    cache: HashMap<(u8, char, u32), Glyph>,
    pub warnings: Vec<String>,
    /// 실제로 연(읽은) 모든 글꼴 파일. 출력 충돌 검사의 보호 입력으로 쓴다.
    pub opened_paths: Vec<PathBuf>,
}

/// 글꼴 후보 경로를 열기 직전 검사: 원문 + 조상 정규화로 UNC · 원격을 막는다.
fn checked_font_path(p: &Path) -> Result<PathBuf, String> {
    let base = std::env::current_dir().unwrap_or_default();
    crate::manifest::validate_local_path(&p.to_string_lossy(), &base).map_err(|e| format!("글꼴 경로 오류: {e}"))
}

const REPO_FONT_DIR: &str = "docs/브랜드_폰트";

/// 저장소 루트 후보에서 docs/브랜드_폰트를 찾는다.
pub fn find_repo_font_dir(extra_roots: &[PathBuf]) -> Option<PathBuf> {
    let mut roots: Vec<PathBuf> = extra_roots.to_vec();
    if let Ok(r) = std::env::var("SYNK_REPO_ROOT") {
        roots.push(PathBuf::from(r));
    }
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        roots.push(exe);
    }
    roots.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")));
    find_font_dir_in(roots)
}

/// 후보 루트에서 글꼴 폴더를 찾는다. UNC · 원격 루트는 건드리지도 않고 건너뛴다.
pub fn find_font_dir_in(roots: Vec<PathBuf>) -> Option<PathBuf> {
    for root in roots {
        if crate::manifest::reject_remote_or_unc(&root.to_string_lossy(), &root).is_err() {
            continue;
        }
        for anc in root.ancestors() {
            let d = anc.join(REPO_FONT_DIR);
            if d.join("SUIT").join("SUIT-ExtraBold.otf").is_file() {
                return Some(d);
            }
        }
    }
    None
}

/// OS 한글 폰트 폴백 후보(굵은 것 우선).
pub fn os_korean_fonts() -> Vec<PathBuf> {
    [
        "C:/Windows/Fonts/malgunbd.ttf",
        "C:/Windows/Fonts/malgun.ttf",
        "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf",
        "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        "/System/Library/Fonts/AppleSDGothicNeo.ttc",
    ]
    .iter()
    .map(PathBuf::from)
    .filter(|p| p.is_file())
    .collect()
}

pub fn load_font(p: &Path) -> Result<Font, String> {
    let bytes = std::fs::read(p).map_err(|e| format!("폰트 읽기 실패 {}: {e}", p.display()))?;
    Font::from_bytes(bytes, FontSettings::default()).map_err(|e| format!("폰트 해석 실패 {}: {e}", p.display()))
}

/// '한' 글리프의 잉크 합(0이면 CFF 글리프가 비었거나 깨진 것).
pub fn hangul_ink(font: &Font) -> u64 {
    if font.lookup_glyph_index('한') == 0 {
        return 0;
    }
    let (_, bmp) = font.rasterize('한', 48.0);
    bmp.iter().map(|&v| v as u64).sum()
}

impl FontSet {
    pub fn load(req: &FontPaths, roots: &[PathBuf]) -> Result<FontSet, String> {
        let repo = find_repo_font_dir(roots);
        let def = |sub: &str| repo.as_ref().map(|d| d.join(sub)).filter(|p| p.is_file());
        let wanted = [
            req.bold.clone().or_else(|| def("SUIT/SUIT-ExtraBold.otf")),
            req.semi.clone().or_else(|| req.bold.clone()).or_else(|| def("SUIT/SUIT-SemiBold.otf")),
            req.regular.clone().or_else(|| def("SUIT/SUIT-Medium.otf")),
            req.mono.clone().or_else(|| def("DM_Mono/DMMono-Medium.ttf")),
        ];
        let os = os_korean_fonts();
        let mut warnings = Vec::new();
        let mut opened_paths: Vec<PathBuf> = Vec::new();
        let mut open = |p: &Path| -> Result<Font, String> {
            let p = checked_font_path(p)?;
            if !opened_paths.contains(&p) {
                opened_paths.push(p.clone());
            }
            load_font(&p)
        };
        let fallback = match os.first() {
            Some(p) => Some(open(p)?),
            None => None,
        };
        let mut faces = Vec::new();
        let mut sources = Vec::new();
        for (i, w) in wanted.iter().enumerate() {
            let is_mono = i == 3;
            let mut chosen: Option<(Font, String)> = None;
            if let Some(p) = w {
                checked_font_path(p)?;
                match open(p) {
                    Ok(f) if is_mono || hangul_ink(&f) > 0 => chosen = Some((f, p.display().to_string())),
                    Ok(_) => warnings.push(format!("{}: 한글 글리프가 비어 OS 폰트로 폴백", p.display())),
                    Err(e) => warnings.push(e),
                }
            } else {
                warnings.push(format!("저장소 브랜드 폰트를 찾지 못함(슬롯 {i}) — OS 한글 폰트로 폴백"));
            }
            if chosen.is_none() {
                let p = os.first().ok_or("쓸 수 있는 한글 폰트가 없습니다(SUIT·맑은 고딕·나눔 모두 없음)")?;
                chosen = Some((open(p)?, p.display().to_string()));
            }
            let (f, s) = chosen.unwrap();
            faces.push(f);
            sources.push(s);
        }
        Ok(FontSet { faces, sources, fallback, cache: HashMap::new(), warnings, opened_paths })
    }

    fn raster(&self, face: Face, ch: char, px: f32) -> Glyph {
        let primary = &self.faces[face as usize];
        let font = if primary.lookup_glyph_index(ch) != 0 || ch.is_whitespace() {
            primary
        } else if let Some(fb) = self.fallback.as_ref().filter(|f| f.lookup_glyph_index(ch) != 0) {
            fb
        } else if face == Face::Mono && self.faces[0].lookup_glyph_index(ch) != 0 {
            &self.faces[0]
        } else {
            primary
        };
        let (m, data) = font.rasterize(ch, px);
        Glyph { w: m.width, h: m.height, xmin: m.xmin, ymin: m.ymin, advance: m.advance_width, data }
    }

    pub fn glyph(&mut self, face: Face, ch: char, px: f32) -> &Glyph {
        let key = (face as u8, ch, px.to_bits());
        if !self.cache.contains_key(&key) {
            let g = self.raster(face, ch, px);
            self.cache.insert(key, g);
        }
        &self.cache[&key]
    }

    pub fn ascent(&self, face: Face, px: f32) -> f32 {
        self.faces[face as usize].horizontal_line_metrics(px).map(|m| m.ascent).unwrap_or(px * 0.8)
    }

    /// 문자열 글리프들의 가장 작은 xmin(음수면 시작점보다 왼쪽으로 잉크가 나간다).
    pub fn min_xmin(&mut self, face: Face, px: f32, chars: &str) -> i32 {
        chars.chars().map(|c| self.glyph(face, c, px).xmin).min().unwrap_or(0)
    }

    pub fn measure(&mut self, face: Face, px: f32, text: &str) -> f32 {
        text.chars().map(|c| self.glyph(face, c, px).advance).sum()
    }

    /// (x, y_top)에서 그리고 그린 너비를 돌려준다.
    #[expect(clippy::too_many_arguments, reason = "preserve the existing call signature")]
    pub fn draw(&mut self, c: &mut Canvas, face: Face, px: f32, x: i32, y_top: i32, color: Rgb, text: &str) -> f32 {
        let baseline = y_top as f32 + self.ascent(face, px);
        let mut pen = x as f32;
        for ch in text.chars() {
            let g = self.glyph(face, ch, px);
            let gx = (pen + g.xmin as f32).round() as i32;
            let gy = (baseline - g.h as f32 - g.ymin as f32).round() as i32;
            c.blend_mask(gx, gy, g.w, g.h, &g.data, color);
            pen += g.advance;
        }
        pen - x as f32
    }

    /// 추가 알파를 준 글자 그리기(은은한 그림자용).
    #[expect(clippy::too_many_arguments, reason = "preserve the existing call signature")]
    pub fn draw_alpha(&mut self, c: &mut Canvas, face: Face, px: f32, x: i32, y_top: i32, color: Rgb, alpha: u8, text: &str) -> f32 {
        let baseline = y_top as f32 + self.ascent(face, px);
        let mut pen = x as f32;
        for ch in text.chars() {
            let g = self.glyph(face, ch, px);
            let gx = (pen + g.xmin as f32).round() as i32;
            let gy = (baseline - g.h as f32 - g.ymin as f32).round() as i32;
            c.blend_mask_alpha(gx, gy, g.w, g.h, &g.data, color, alpha);
            pen += g.advance;
        }
        pen - x as f32
    }

    pub fn ellipsize(&mut self, face: Face, px: f32, text: &str, max_w: f32) -> String {
        if self.measure(face, px, text) <= max_w {
            return text.to_string();
        }
        let ell = self.measure(face, px, "…");
        let mut out = String::new();
        let mut w = 0.0;
        for ch in text.chars() {
            let a = self.glyph(face, ch, px).advance;
            if w + a + ell > max_w {
                break;
            }
            w += a;
            out.push(ch);
        }
        out.trim_end().to_string() + "…"
    }

    /// 공백 기준 줄바꿈(긴 낱말은 글자 단위로 자름). max_lines를 넘으면 마지막 줄을 말줄임.
    pub fn wrap(&mut self, face: Face, px: f32, text: &str, max_w: f32, max_lines: usize) -> Vec<String> {
        let space = self.measure(face, px, " ");
        let mut lines: Vec<String> = Vec::new();
        let mut cur = String::new();
        let mut cur_w = 0.0;
        for word in text.split_whitespace() {
            let ww = self.measure(face, px, word);
            if !cur.is_empty() && cur_w + space + ww <= max_w {
                cur.push(' ');
                cur.push_str(word);
                cur_w += space + ww;
                continue;
            }
            if !cur.is_empty() {
                lines.push(std::mem::take(&mut cur));
            }
            if ww <= max_w {
                cur = word.to_string();
                cur_w = ww;
            } else {
                cur_w = 0.0;
                for ch in word.chars() {
                    let a = self.glyph(face, ch, px).advance;
                    if cur_w + a > max_w && !cur.is_empty() {
                        lines.push(std::mem::take(&mut cur));
                        cur_w = 0.0;
                    }
                    cur.push(ch);
                    cur_w += a;
                }
            }
        }
        if !cur.is_empty() {
            lines.push(cur);
        }
        if lines.len() > max_lines {
            let rest = lines[max_lines - 1..].join(" ");
            lines.truncate(max_lines - 1);
            let last = self.ellipsize(face, px, &(rest + "  "), max_w);
            lines.push(last);
        }
        lines
    }

    /// 시네마 자막용 균형 줄바꿈(최대 2줄). SRT의 자연스러운 `\n` 2줄은 균형이 맞으면 그대로 쓰고,
    /// 아니면 낱말 사이 모든 분할을 재서 두 줄 폭이 가장 비슷한 곳(구두점 호흡 우대 · 외톨이 낱말 회피)에서 끊는다.
    pub fn wrap_balanced(&mut self, face: Face, px: f32, text: &str, max_w: f32) -> Vec<String> {
        let explicit: Vec<String> = text
            .lines()
            .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
            .filter(|l| !l.is_empty())
            .collect();
        if explicit.len() == 2 {
            let (w1, w2) = (self.measure(face, px, &explicit[0]), self.measure(face, px, &explicit[1]));
            let n1 = explicit[0].split_whitespace().count();
            let n2 = explicit[1].split_whitespace().count();
            let balanced = w1.min(w2) >= 0.48 * w1.max(w2);
            let no_orphan = n2 > 1 || n1 <= 2;
            if w1 <= max_w && w2 <= max_w && balanced && no_orphan {
                return explicit;
            }
        }
        let flat = explicit.join(" ");
        if flat.is_empty() {
            return Vec::new();
        }
        if self.measure(face, px, &flat) <= max_w {
            return vec![flat];
        }
        let words: Vec<&str> = flat.split_whitespace().collect();
        let mut best: Option<(f32, usize)> = None;
        for k in 1..words.len() {
            let l1 = words[..k].join(" ");
            let l2 = words[k..].join(" ");
            let (w1, w2) = (self.measure(face, px, &l1), self.measure(face, px, &l2));
            if w1 > max_w || w2 > max_w {
                continue;
            }
            let mut score = (w1 - w2).abs();
            if l1.ends_with([',', '.', '?', '!', '·', ':', ';', '…', '，', '。']) {
                score -= 95.0;
            }
            if words.len() - k == 1 && k >= 3 {
                score += 260.0;
            }
            if w1 >= w2 && (w1 - w2) <= max_w * 0.18 {
                score -= 10.0;
            }
            if best.is_none_or(|(b, _)| score < b) {
                best = Some((score, k));
            }
        }
        match best {
            Some((_, k)) => vec![words[..k].join(" "), words[k..].join(" ")],
            None => self.wrap(face, px, &flat, max_w, 2),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repo_fonts() -> PathBuf {
        find_repo_font_dir(&[]).expect("저장소 docs/브랜드_폰트 를 찾지 못함")
    }

    #[test]
    fn suit_otf_cff_hangul_glyphs_have_ink() {
        let dir = repo_fonts();
        for name in ["SUIT-ExtraBold.otf", "SUIT-SemiBold.otf", "SUIT-Medium.otf"] {
            let f = load_font(&dir.join("SUIT").join(name)).unwrap();
            for ch in ['한', '글', '브', '리', '핑', '쟁', '뷁'] {
                assert_ne!(f.lookup_glyph_index(ch), 0, "{name} {ch} 글리프 없음");
                let (m, bmp) = f.rasterize(ch, 48.0);
                let ink = bmp.iter().filter(|&&v| v > 128).count();
                assert!(m.width > 20 && m.height > 20, "{name} {ch} 크기 {m:?}");
                assert!(ink > 150, "{name} {ch} 잉크 픽셀 {ink}");
            }
            assert!(hangul_ink(&f) > 0);
        }
    }

    #[test]
    fn fontset_draws_hangul_onto_canvas() {
        let mut fs = FontSet::load(&FontPaths::default(), &[]).unwrap();
        assert!(fs.sources[0].ends_with("SUIT-ExtraBold.otf"), "{:?}", fs.sources);
        assert!(fs.sources[3].ends_with("DMMono-Medium.ttf"));
        let (w, h) = (600usize, 80usize);
        let mut buf = vec![0u8; w * h * 3];
        let mut c = Canvas::new(w, h, &mut buf);
        let drawn = fs.draw(&mut c, Face::Bold, 48.0, 4, 8, [255, 255, 255], "SYNK 브리핑 한글");
        assert!(drawn > 200.0);
        let lit = buf.as_chunks::<3>().0.iter().filter(|p| p[0] > 200).count();
        assert!(lit > 1500, "켜진 픽셀 {lit}");
        // 숫자 타이머는 DM Mono 고정폭
        let a = fs.measure(Face::Mono, 28.0, "00:00:00");
        let b = fs.measure(Face::Mono, 28.0, "18:47:39");
        assert!((a - b).abs() < 0.01);
    }

    #[test]
    fn unc_font_roots_and_paths_are_rejected() {
        let b = std::path::MAIN_SEPARATOR;
        let unc = PathBuf::from(format!("{b}{b}server{b}share{b}repo"));
        // SYNK_REPO_ROOT 같은 자동 탐색 루트가 UNC면 그 공유의 글꼴을 찾지도 읽지도 않는다.
        assert_eq!(find_font_dir_in(vec![unc.clone()]), None);
        let got = find_font_dir_in(vec![unc.clone(), repo_fonts()]).unwrap();
        assert!(!got.to_string_lossy().starts_with(r"\\") && !got.to_string_lossy().starts_with("//"), "{}", got.display());
        // 최종 후보(명시 · 자동 · 폴백)는 열기 전에 검사한다.
        let req = FontPaths { bold: Some(unc.join("docs/브랜드_폰트/SUIT/SUIT-ExtraBold.otf")), ..FontPaths::default() };
        let e = FontSet::load(&req, &[]).err().expect("UNC 글꼴이 열림");
        assert!(e.contains("글꼴 경로 오류"), "{e}");
        let fs = FontSet::load(&FontPaths::default(), &[]).unwrap();
        assert!(!fs.opened_paths.is_empty());
        for p in &fs.opened_paths {
            assert!(p.is_file(), "{}", p.display());
            assert!(fs.sources.iter().any(|s| Path::new(s) == p) || os_korean_fonts().contains(p), "{}", p.display());
        }
    }

    #[test]
    fn wrap_breaks_and_ellipsizes() {
        let mut fs = FontSet::load(&FontPaths::default(), &[]).unwrap();
        let lines = fs.wrap(Face::Bold, 40.0, "AI 에이전트 속도전인가 빅테크 종속인가 독자 생태계는 가능한가", 400.0, 2);
        assert_eq!(lines.len(), 2);
        assert!(lines[1].ends_with('…'));
        for l in &lines {
            assert!(fs.measure(Face::Bold, 40.0, l) <= 400.5, "{l}");
        }
    }
    #[test]
    fn wrap_balanced_avoids_orphans_and_balances_lines() {
        let mut fs = FontSet::load(&FontPaths::default(), &[]).unwrap();
        let (px, mw) = (42.0, 780.0);
        let check = |fs: &mut FontSet, lines: &[String]| {
            assert_eq!(lines.len(), 2, "{lines:?}");
            let (w1, w2) = (fs.measure(Face::Semi, px, &lines[0]), fs.measure(Face::Semi, px, &lines[1]));
            assert!(w1 <= mw && w2 <= mw, "{lines:?} {w1} {w2}");
            assert!(lines[1].split_whitespace().count() > 1, "외톨이 낱말: {lines:?}");
            assert!(w1.min(w2) >= 0.5 * w1.max(w2), "불균형: {lines:?} {w1} {w2}");
            (w1, w2)
        };
        let a = "30% 정도가 동료 개발자가 아니라 밤새워 일한 자율형 AI 에이전트가";
        // 예전 탐욕 줄바꿈은 둘째 줄에 외톨이를 남긴다(이 폭에서 재현되는 경우).
        let la = fs.wrap_balanced(Face::Semi, px, a, mw);
        check(&mut fs, &la);
        assert_ne!(la[1], "에이전트가");
        assert_eq!(la.join(" "), a);
        let b = "당장 어제였죠. 12월 2일에 7개 부처가 합동으로 글로벌 AI 전략적";
        let lb = fs.wrap_balanced(Face::Semi, px, b, mw);
        check(&mut fs, &lb);
        assert_ne!(lb[1], "전략적");
        assert_eq!(lb.join(" "), b);
        // 균형 잡힌 명시적 \n은 그대로 보존.
        let keep = fs.wrap_balanced(Face::Semi, px, "오늘은 AI 에이전트 이야기를\n조금 깊게 해 보려고 해요", mw);
        assert_eq!(keep, vec!["오늘은 AI 에이전트 이야기를".to_string(), "조금 깊게 해 보려고 해요".to_string()]);
        // 불균형 \n(둘째 줄 외톨이)은 다시 균형을 잡는다.
        let rb = fs.wrap_balanced(Face::Semi, px, "30% 정도가 동료 개발자가 아니라 밤새워 일한 자율형 AI\n에이전트가", mw);
        assert_ne!(rb.last().unwrap(), "에이전트가");
        assert_eq!(rb.join(" "), a);
        // 짧으면 한 줄, 빈 글은 빈 결과.
        assert_eq!(fs.wrap_balanced(Face::Semi, px, "  짧은   한 줄  ", mw), vec!["짧은 한 줄".to_string()]);
        assert!(fs.wrap_balanced(Face::Semi, px, " \n ", mw).is_empty());
        // 두 줄로도 넘치면 기존 wrap(말줄임)으로 폴백.
        let long = "아주 긴 자막 ".repeat(40);
        let ll = fs.wrap_balanced(Face::Semi, px, &long, mw);
        assert_eq!(ll.len(), 2);
        assert!(ll[1].ends_with('…'));
    }
}
