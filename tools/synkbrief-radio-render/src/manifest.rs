//! render_manifest.json 해석 · 검증 · 2순위 10초 클램핑 · 프레임 타임라인.
use crate::broll::ShortClipPolicy;
use crate::text::FontPaths;
use serde::Deserialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub const FPS: f64 = 30.0;
pub const TIER1_MAX_FRAMES: u64 = 15 * 30;
pub const TIER2_MAX_FRAMES: u64 = 10 * 30;
pub const TIER2_CUMULATIVE_FRAMES: u64 = 10 * 30;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    #[serde(rename = "16x9")]
    Landscape,
    #[serde(rename = "9x16")]
    Portrait,
}

impl Mode {
    pub fn size(&self) -> (usize, usize) {
        match self {
            Mode::Landscape => (1920, 1080),
            Mode::Portrait => (1080, 1920),
        }
    }
    pub fn label(&self) -> &'static str {
        match self {
            Mode::Landscape => "16x9",
            Mode::Portrait => "9x16",
        }
    }
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Speaker {
    HostLeft = 0,
    HostRight = 1,
    HostShared = 2,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Layout {
    SingleCard,
    SplitVs,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AssetKind {
    Video,
    Image,
}

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ManifestFonts {
    pub bold: Option<String>,
    pub semibold: Option<String>,
    pub regular: Option<String>,
    pub mono: Option<String>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Chapter {
    #[serde(default)]
    pub corner_index: u32,
    pub title: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub side_a_label: Option<String>,
    #[serde(default)]
    pub side_b_label: Option<String>,
    #[serde(default)]
    pub audio_start_sec: f64,
    #[serde(default)]
    pub jingle_start_sec: Option<f64>,
    /// 실사 스튜디오 OLED의 번호형 핵심 요점(최대 3줄만 쓴다).
    #[serde(default)]
    pub key_points: Vec<String>,
    /// OLED 하단의 출처 한 줄(예: "출처: 과학기술정보통신부").
    #[serde(default)]
    pub source_note: Option<String>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SpeakerSegment {
    pub start_sec: f64,
    pub end_sec: f64,
    pub speaker: Speaker,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub path: String,
    pub kind: AssetKind,
    #[serde(default)]
    pub short_clip_policy: Option<ShortClipPolicy>,
    #[serde(default)]
    pub label: Option<String>,
    /// 자산별 등급(1 · 2). 없으면 큐의 `tier`를 따른다.
    #[serde(default)]
    pub tier: Option<u8>,
    /// 2순위 자산의 권리 확인. 없으면 큐의 `rightsVerified`를 따르고, 둘 다 없으면 미확인으로 본다.
    #[serde(default)]
    pub rights_verified: Option<bool>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Cue {
    pub id: String,
    pub start_sec: f64,
    pub duration_sec: f64,
    pub tier: u8,
    pub layout: Layout,
    #[serde(default)]
    pub source_badge: String,
    pub assets: Vec<Asset>,
    #[serde(default)]
    pub caption: Option<String>,
    /// 큐 전체의 권리 확인(자산에 `rightsVerified`가 없을 때 쓴다).
    #[serde(default)]
    pub rights_verified: Option<bool>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Hardsub {
    pub start_sec: f64,
    pub end_sec: f64,
    pub text: String,
    #[serde(default)]
    pub speaker: Option<Speaker>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub mode: Mode,
    pub audio_wav_path: String,
    #[serde(default)]
    pub output_path: Option<String>,
    #[serde(default)]
    pub title: String,
    #[serde(default = "default_brand")]
    pub brand_label: String,
    #[serde(default)]
    pub fonts: ManifestFonts,
    #[serde(default)]
    pub chapters: Vec<Chapter>,
    #[serde(default)]
    pub speaker_segments: Vec<SpeakerSegment>,
    #[serde(default)]
    pub cue_sheet: Vec<Cue>,
    #[serde(default)]
    pub hardsubs: Vec<Hardsub>,
    /// 미리보기 PNG를 남길 시각(초). 비우면 챕터 시작 · 큐 중간 · 첫 자막을 자동 선택.
    #[serde(default)]
    pub preview_at_sec: Vec<f64>,
    /// 실사 3D 스튜디오 테마. 없으면 기존 classic 렌더 경로 그대로.
    #[serde(default)]
    pub studio: Option<StudioConfig>,
}

fn default_theme() -> String {
    "studio3d".into()
}

/// `studio` 명세(16:9 · 9:16). 모든 파일 경로는 B-roll과 같은 로컬 경로 검사와 출력 충돌 검사를 받는다.
#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StudioConfig {
    #[serde(default = "default_theme")]
    pub theme: String,
    pub plate_left: String,
    pub plate_right: String,
    pub plate_shared: String,
    /// [x, y, w, h] (16:9는 1920×1080, 9:16은 1080×1920 기준)
    pub oled_rect: [i32; 4],
    #[serde(default)]
    pub led_left: Option<String>,
    #[serde(default)]
    pub led_left_rect: Option<[i32; 4]>,
    #[serde(default)]
    pub led_right: Option<String>,
    #[serde(default)]
    pub led_right_rect: Option<[i32; 4]>,
    #[serde(default)]
    pub dolly_video: Option<String>,
    #[serde(default)]
    pub dolly_rects: Option<String>,
    #[serde(default, rename = "hardsubs16x9")]
    pub hardsubs_16x9: bool,
}

impl StudioConfig {
    /// 보호 입력 · 계획에서 쓰는 (이름, 원문 경로) 전량.
    fn paths(&self) -> Vec<(&'static str, &str)> {
        let mut v = vec![("plateLeft", self.plate_left.as_str()), ("plateRight", self.plate_right.as_str()), ("plateShared", self.plate_shared.as_str())];
        for (n, p) in [("ledLeft", &self.led_left), ("ledRight", &self.led_right), ("dollyVideo", &self.dolly_video), ("dollyRects", &self.dolly_rects)] {
            if let Some(p) = p {
                v.push((n, p.as_str()));
            }
        }
        v
    }
}

/// 검증을 마친 스튜디오 계획.
#[derive(Clone, Debug)]
pub struct PlannedStudio {
    pub plate_left: PathBuf,
    pub plate_right: PathBuf,
    pub plate_shared: PathBuf,
    pub oled_rect: [i32; 4],
    pub led_left: Option<(PathBuf, [i32; 4])>,
    pub led_right: Option<(PathBuf, [i32; 4])>,
    pub dolly_video: Option<PathBuf>,
    pub dolly_rects_path: Option<PathBuf>,
    /// 돌리 프레임별 OLED 사각형(프레임 수 = 돌리 길이, 전체 프레임 수를 넘지 않게 잘림).
    pub dolly_rects: Vec<[f64; 4]>,
    pub hardsubs_16x9: bool,
}

impl PlannedStudio {
    pub fn dolly_frames(&self) -> u64 {
        if self.dolly_video.is_some() {
            self.dolly_rects.len() as u64
        } else {
            0
        }
    }
}

/// 돌리 사각형 JSON 상한(크기 · 프레임 수).
const DOLLY_RECTS_MAX_BYTES: u64 = 8 << 20;
const DOLLY_MAX_FRAMES: usize = 60 * 30;

fn check_rect(name: &str, r: [i32; 4], min_w: i32, min_h: i32, (fw, fh): (usize, usize)) -> Result<(), String> {
    let [x, y, w, h] = r;
    if w < min_w || h < min_h {
        return Err(format!("studio.{name}: 크기가 너무 작습니다(최소 {min_w}×{min_h}, 받음 {w}×{h})"));
    }
    if x < 0 || y < 0 || x as i64 + w as i64 > fw as i64 || y as i64 + h as i64 > fh as i64 {
        return Err(format!("studio.{name}: {fw}×{fh} 화면 밖입니다 {r:?}"));
    }
    Ok(())
}

/// 돌리 OLED 사각형 JSON: `[[x,y,w,h], …]` 또는 `{ "rects": [[x,y,w,h], …] }`. 화면 크기 `(fw, fh)` 안이어야 한다.
pub fn parse_dolly_rects(raw: &str, (fw, fh): (usize, usize)) -> Result<Vec<[f64; 4]>, String> {
    let v: serde_json::Value = serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|e| format!("studio.dollyRects 해석 실패: {e}"))?;
    let arr = match &v {
        serde_json::Value::Array(a) => a,
        serde_json::Value::Object(o) => o.get("rects").and_then(|r| r.as_array()).ok_or("studio.dollyRects: rects 배열이 없습니다")?,
        _ => return Err("studio.dollyRects: 배열이 아닙니다".into()),
    };
    if arr.is_empty() {
        return Err("studio.dollyRects: 프레임이 1개 이상이어야 합니다".into());
    }
    if arr.len() > DOLLY_MAX_FRAMES {
        return Err(format!("studio.dollyRects: 프레임이 너무 많습니다({}개, 최대 {DOLLY_MAX_FRAMES})", arr.len()));
    }
    let mut out = Vec::with_capacity(arr.len());
    for (i, r) in arr.iter().enumerate() {
        let nums: Vec<f64> = r.as_array().map(|a| a.iter().filter_map(|n| n.as_f64()).collect()).unwrap_or_default();
        if nums.len() != 4 || r.as_array().map(|a| a.len()) != Some(4) || nums.iter().any(|n| !n.is_finite()) {
            return Err(format!("studio.dollyRects[{i}]: [x, y, w, h] 숫자 4개가 아닙니다"));
        }
        let [x, y, w, h] = [nums[0], nums[1], nums[2], nums[3]];
        if w <= 0.0 || h <= 0.0 || x < 0.0 || y < 0.0 || x + w > fw as f64 || y + h > fh as f64 {
            return Err(format!("studio.dollyRects[{i}]: {fw}×{fh} 화면 밖입니다 {nums:?}"));
        }
        out.push([x, y, w, h]);
    }
    Ok(out)
}

/// `studio` 검증 → 계획(16:9 · 9:16, 사각형은 해당 화면 크기 기준, 모든 경로 로컬 검사).
pub fn plan_studio(s: &StudioConfig, mode: Mode, base: &Path, total_frames: u64) -> Result<PlannedStudio, String> {
    let size = mode.size();
    if s.theme != "studio3d" {
        return Err(format!("studio.theme: 알 수 없는 테마입니다(studio3d만 지원, 받음 {:?})", s.theme));
    }
    let path = |name: &str, raw: &str| validate_local_path(raw, base).map_err(|e| format!("studio.{name}: {e}"));
    check_rect("oledRect", s.oled_rect, 200, 120, size)?;
    let led = |name: &str, p: &Option<String>, r: Option<[i32; 4]>| -> Result<Option<(PathBuf, [i32; 4])>, String> {
        match (p, r) {
            (None, None) => Ok(None),
            (Some(p), Some(r)) => {
                check_rect(&format!("{name}Rect"), r, 1, 1, size)?;
                Ok(Some((path(name, p)?, r)))
            }
            _ => Err(format!("studio.{name} 와 studio.{name}Rect 는 함께 주어야 합니다")),
        }
    };
    let led_left = led("ledLeft", &s.led_left, s.led_left_rect)?;
    let led_right = led("ledRight", &s.led_right, s.led_right_rect)?;
    let (dolly_video, dolly_rects_path, mut dolly_rects) = match (&s.dolly_video, &s.dolly_rects) {
        (None, None) => (None, None, Vec::new()),
        (Some(v), Some(r)) => {
            let vp = path("dollyVideo", v)?;
            let rp = path("dollyRects", r)?;
            let len = std::fs::metadata(&rp).map_err(|e| format!("studio.dollyRects 읽기 실패: {e}"))?.len();
            if len > DOLLY_RECTS_MAX_BYTES {
                return Err(format!("studio.dollyRects: 파일이 너무 큽니다({len}바이트)"));
            }
            let raw = std::fs::read_to_string(&rp).map_err(|e| format!("studio.dollyRects 읽기 실패 {}: {e}", rp.display()))?;
            (Some(vp), Some(rp), parse_dolly_rects(&raw, size)?)
        }
        _ => return Err("studio.dollyVideo 와 studio.dollyRects 는 함께 주어야 합니다".into()),
    };
    dolly_rects.truncate(total_frames as usize);
    Ok(PlannedStudio {
        plate_left: path("plateLeft", &s.plate_left)?,
        plate_right: path("plateRight", &s.plate_right)?,
        plate_shared: path("plateShared", &s.plate_shared)?,
        oled_rect: s.oled_rect,
        led_left,
        led_right,
        dolly_video,
        dolly_rects_path,
        dolly_rects,
        hardsubs_16x9: s.hardsubs_16x9,
    })
}

fn default_brand() -> String {
    "SYNK 브리핑".into()
}

#[derive(Clone, Debug)]
pub struct PlannedAsset {
    pub path: PathBuf,
    pub kind: AssetKind,
    pub policy: ShortClipPolicy,
    pub label: Option<String>,
    /// 유효 등급: `asset.tier`가 없으면 큐의 `tier`.
    pub tier: u8,
}

#[derive(Clone, Debug)]
pub struct PlannedCue {
    pub id: String,
    pub start_frame: u64,
    pub end_frame: u64,
    /// 큐의 유효 등급: 2순위 자산이 하나라도 있으면 2(단일 상한 10초), 모두 1순위면 1(15초).
    pub tier: u8,
    pub layout: Layout,
    pub badge: String,
    pub caption: Option<String>,
    pub assets: Vec<PlannedAsset>,
}

impl PlannedCue {
    pub fn frames(&self) -> u64 {
        self.end_frame - self.start_frame
    }
}

#[derive(Debug)]
pub struct Timeline {
    pub chapter: Vec<u16>,
    pub speaker: Vec<Speaker>,
    pub cue: Vec<i32>,
    pub sub: Vec<i32>,
}

#[derive(Debug)]
pub struct Plan {
    pub mode: Mode,
    pub title: String,
    pub brand: String,
    pub chapters: Vec<Chapter>,
    pub cues: Vec<PlannedCue>,
    pub subs: Vec<Hardsub>,
    pub total_frames: u64,
    pub timeline: Timeline,
    pub warnings: Vec<String>,
    pub preview_frames: Vec<u64>,
    /// 2순위 자산별 최종 누적 노출 프레임.
    pub tier2_exposure: HashMap<String, u64>,
    /// 실사 3D 스튜디오(16:9 · 9:16). 없으면 classic.
    pub studio: Option<PlannedStudio>,
}

impl Manifest {
    pub fn from_file(p: &Path) -> Result<Manifest, String> {
        let raw = std::fs::read_to_string(p).map_err(|e| format!("매니페스트 읽기 실패 {}: {e}", p.display()))?;
        serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|e| format!("매니페스트 해석 실패: {e}"))
    }

    /// 폰트 경로를 해석하고 원격 · UNC 경로를 거부한다(파일 존재는 폰트 로더가 본다).
    pub fn font_paths(&self, base: &Path) -> Result<FontPaths, String> {
        let r = |s: &Option<String>| -> Result<Option<PathBuf>, String> {
            match s {
                None => Ok(None),
                Some(v) => {
                    let p = resolve(base, v.trim());
                    reject_remote_or_unc(v, &p).map_err(|e| format!("폰트 경로 오류: {e}"))?;
                    Ok(Some(p))
                }
            }
        };
        Ok(FontPaths { bold: r(&self.fonts.bold)?, semi: r(&self.fonts.semibold)?, regular: r(&self.fonts.regular)?, mono: r(&self.fonts.mono)? })
    }
}

pub fn resolve(base: &Path, p: &str) -> PathBuf {
    let pb = PathBuf::from(p);
    if pb.is_absolute() {
        pb
    } else {
        base.join(pb)
    }
}

/// 원문 문자열(URL 스킴, `\\`, `//`)과 해석된 절대 · 정규 경로의 접두(UNC · 장치 이름공간)를 둘 다 검사한다.
/// 로컬 디스크(`C:\`, `\\?\C:\`)만 허용한다. 경로(또는 아직 없는 출력의 부모 폴더)가 있으면
/// 정규 경로까지 확인해 매핑된 네트워크 드라이브와 UNC를 가리키는 링크도 막는다.
pub fn reject_remote_or_unc(raw: &str, resolved: &Path) -> Result<(), String> {
    let t = raw.trim();
    if let Some(i) = t.find(':') {
        let scheme = &t[..i];
        if scheme.len() >= 2 && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)) {
            return Err(format!("원격·프로토콜 경로는 받지 않습니다(로컬 파일만): {t}"));
        }
    }
    let lead: String = t.chars().take(2).collect();
    if lead.len() == 2 && lead.chars().all(|c| c == '\\' || c == '/') && !is_local_verbatim_disk(t) {
        return Err(format!("네트워크(UNC) 경로는 받지 않습니다: {t}"));
    }
    let abs = std::path::absolute(resolved).unwrap_or_else(|_| resolved.to_path_buf());
    check_prefix(&abs, t)?;
    // FFmpeg에는 `file:` + 글자 그대로의 경로로 넘긴다. 손실 변환되거나 제어 문자가 든 경로는 여기서 막는다.
    crate::ffmpeg::check_ffmpeg_path(&abs)?;
    // 가장 깊은 '존재하는' 조상(링크 자체 포함)까지 올라가 정규화한다(아직 없는 하위 폴더 위의 UNC 링크도 잡는다).
    // 그 조상이 있는데 정규화가 안 되면(끊긴 링크 · 닿지 않는 공유) 원격일 수 있으니 거부한다.
    if let Some(a) = abs.ancestors().find(|a| std::fs::symlink_metadata(a).is_ok()) {
        let c = std::fs::canonicalize(a).map_err(|e| format!("경로의 실제 위치를 확인할 수 없어 받지 않습니다: {t} ({}: {e})", a.display()))?;
        check_prefix(&c, t)?;
    }
    Ok(())
}

/// `\\?\C:\…` 형태의 로컬 디스크 verbatim 경로인지(`\\?\UNC\…`, `\\.\…`는 아님).
fn is_local_verbatim_disk(t: &str) -> bool {
    let b = t.as_bytes();
    t.starts_with(r"\\?\") && b.len() >= 6 && b[4].is_ascii_alphabetic() && b[5] == b':' && (b.len() == 6 || b[6] == b'\\')
}

fn check_prefix(p: &Path, raw: &str) -> Result<(), String> {
    use std::path::{Component, Prefix};
    match p.components().next() {
        Some(Component::Prefix(pc)) => match pc.kind() {
            Prefix::Disk(_) | Prefix::VerbatimDisk(_) => Ok(()),
            _ => Err(format!("네트워크(UNC)·장치 경로로 해석되어 받지 않습니다: {raw} → {}", p.display())),
        },
        _ => {
            let s = p.to_string_lossy();
            let lead: String = s.chars().take(2).collect();
            if lead.len() == 2 && lead.chars().all(|c| c == '\\' || c == '/') {
                Err(format!("네트워크(UNC) 경로로 해석되어 받지 않습니다: {raw} → {s}"))
            } else {
                Ok(())
            }
        }
    }
}

/// URL 스킴(두 글자 이상 + ':')·UNC 네트워크 경로(해석 뒤 포함)·없는 파일을 거부하고 로컬 파일 경로를 돌려준다.
pub fn validate_local_path(raw: &str, base: &Path) -> Result<PathBuf, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Err("B-roll 경로가 비어 있습니다".into());
    }
    let p = resolve(base, t);
    reject_remote_or_unc(t, &p)?;
    if !p.is_file() {
        return Err(format!("B-roll 파일이 없습니다: {}", p.display()));
    }
    Ok(p)
}

/// 출력 경로: 파일 존재 여부는 묻지 않고 원격 · UNC만 막는다.
pub fn validate_output_path(raw: &str, base: &Path) -> Result<PathBuf, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Err("출력 경로가 비어 있습니다".into());
    }
    let p = resolve(base, t);
    reject_remote_or_unc(t, &p)?;
    Ok(p)
}

/// OS 파일 정체성(Windows: 볼륨 일련번호 + 파일 인덱스, Unix: dev + ino). 하드 링크는 같은 값을 낸다.
pub fn file_identity(p: &Path) -> Option<String> {
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        #[repr(C)]
        struct ByHandleFileInformation {
            file_attributes: u32,
            creation_time: [u32; 2],
            last_access_time: [u32; 2],
            last_write_time: [u32; 2],
            volume_serial_number: u32,
            file_size_high: u32,
            file_size_low: u32,
            number_of_links: u32,
            file_index_high: u32,
            file_index_low: u32,
        }
        extern "system" {
            fn GetFileInformationByHandle(h: isize, info: *mut ByHandleFileInformation) -> i32;
        }
        use std::os::windows::fs::OpenOptionsExt;
        // 메타데이터 전용(읽기 권한 없음) + 모든 공유 허용으로 연다. 다른 프로세스가 읽기 공유를 막고
        // 쓰기 전용으로 열어 둔 파일(하드 링크)도 파일 ID를 얻는다. 폴더도 열 수 있게 BACKUP_SEMANTICS를 준다.
        const FILE_SHARE_ALL: u32 = 1 | 2 | 4;
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        let f = std::fs::OpenOptions::new()
            .access_mode(0)
            .share_mode(FILE_SHARE_ALL)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(p)
            .ok()?;
        let mut info: ByHandleFileInformation = unsafe { std::mem::zeroed() };
        let ok = unsafe { GetFileInformationByHandle(f.as_raw_handle() as isize, &mut info) };
        if ok == 0 {
            return None;
        }
        Some(format!("win:{}:{}:{}", info.volume_serial_number, info.file_index_high, info.file_index_low))
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let m = std::fs::metadata(p).ok()?;
        Some(format!("unix:{}:{}", m.dev(), m.ino()))
    }
    #[cfg(not(any(windows, unix)))]
    {
        let _ = p;
        None
    }
}

fn normalized_path_key(p: &Path) -> String {
    let abs = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    // 가장 깊은 존재하는 조상을 정규화하고 나머지 꼬리를 그대로 붙인다.
    let c = abs.ancestors().find_map(|a| {
        let canon = std::fs::canonicalize(a).ok()?;
        let rest = abs.strip_prefix(a).ok()?;
        Some(if rest.as_os_str().is_empty() { canon } else { canon.join(rest) })
    });
    let s = c.unwrap_or(abs).display().to_string();
    if cfg!(windows) {
        s.to_lowercase()
    } else {
        s
    }
}

/// 2순위 누적 키: OS 파일 정체성(하드 링크도 같은 키), 얻지 못하면 정규화 경로.
fn asset_key(p: &Path) -> String {
    file_identity(p).unwrap_or_else(|| format!("path:{}", normalized_path_key(p)))
}

/// 출력이 입력 파일(명세 · WAV · B-roll · 폰트)과 같은 파일이면 인코더(-y)를 띄우기 전에 거부한다.
pub fn ensure_output_distinct(out: &Path, inputs: &[PathBuf]) -> Result<(), String> {
    let out_key = normalized_path_key(out);
    let out_id = if out.exists() { file_identity(out) } else { None };
    for i in inputs {
        let same_path = normalized_path_key(i) == out_key;
        let same_file = out_id.is_some() && file_identity(i) == out_id;
        if same_path || same_file {
            return Err(format!("출력 경로가 입력 파일과 같습니다(덮어쓰기 방지): {} = {}", out.display(), i.display()));
        }
    }
    Ok(())
}

/// 덮어쓰면 안 되는 입력 전량: 명세, WAV, 큐 시트 원본의 모든 자산(계획에서 제외된 큐 포함), 실제로 연 글꼴.
pub fn protected_inputs(m: &Manifest, base: &Path, manifest_path: &Path, wav: &Path, fonts: &[PathBuf]) -> Result<Vec<PathBuf>, String> {
    let mut v = vec![manifest_path.to_path_buf(), wav.to_path_buf()];
    for c in &m.cue_sheet {
        for a in &c.assets {
            v.push(validate_local_path(&a.path, base).map_err(|e| format!("큐 {}: {e}", c.id))?);
        }
    }
    // 스튜디오 플레이트 · LED 마스크 · 돌리 영상 · 돌리 사각형도 덮어쓰지 못하게 보호한다.
    if let Some(s) = &m.studio {
        for (name, raw) in s.paths() {
            v.push(validate_local_path(raw, base).map_err(|e| format!("studio.{name}: {e}"))?);
        }
    }
    v.extend(fonts.iter().cloned());
    Ok(v)
}

/// 미리보기 PNG 경로(렌더 루프와 사전 충돌 검사가 같은 이름을 쓴다).
pub fn preview_path(dir: &Path, f: u64) -> PathBuf {
    dir.join(format!("frame_{:06}_{:.2}s.png", f, f as f64 / 30.0))
}

/// 최종 출력과 예정된 모든 미리보기 PNG가 보호 입력(하드 링크 포함)이나 서로와 겹치면 렌더 전에 거부한다.
pub fn ensure_outputs_distinct(out: &Path, previews: &[PathBuf], inputs: &[PathBuf]) -> Result<(), String> {
    ensure_output_distinct(out, inputs)?;
    let mut with_out = inputs.to_vec();
    with_out.push(out.to_path_buf());
    for p in previews {
        ensure_output_distinct(p, &with_out).map_err(|e| format!("미리보기 {e}"))?;
    }
    Ok(())
}

fn sec_to_frame(s: f64) -> u64 {
    (s.max(0.0) * FPS).round() as u64
}

pub fn plan(m: &Manifest, base: &Path, total_frames: u64) -> Result<Plan, String> {
    let mut warnings = Vec::new();

    // 실사 스튜디오(16:9 · 9:16): 경로 · 사각형 · 돌리 검증.
    let studio = match &m.studio {
        Some(s) => Some(plan_studio(s, m.mode, base, total_frames)?),
        None => None,
    };
    let keep_16x9_subs = studio.as_ref().is_some_and(|s| s.hardsubs_16x9);

    // 자막: 16:9 본편은 대사 자막을 굽지 않는다(스튜디오가 hardsubs16x9: true로 명시했을 때만 예외).
    let mut subs = m.hardsubs.clone();
    if m.mode == Mode::Landscape && !subs.is_empty() && !keep_16x9_subs {
        warnings.push(format!("16x9 본편: hardsubs {}건을 무시합니다(소프트섭 .srt 전용)", subs.len()));
        subs.clear();
    }
    subs.retain(|s| s.end_sec > s.start_sec && !s.text.trim().is_empty());
    subs.sort_by(|a, b| a.start_sec.total_cmp(&b.start_sec));

    // 큐 검증 (같은 물리 파일에 1순위와 2순위를 섞어 적는 우회도 함께 차단한다)
    let mut raw: Vec<(PlannedCue, f64)> = Vec::new();
    let mut seen_asset_tier: HashMap<String, u8> = HashMap::new();
    for c in &m.cue_sheet {
        if c.tier != 1 && c.tier != 2 {
            return Err(format!("큐 {}: tier 는 1 또는 2 여야 합니다(받음 {})", c.id, c.tier));
        }
        if c.source_badge.trim().is_empty() {
            return Err(format!("큐 {}: 출처 배지(sourceBadge)가 빈 B-roll 은 쓸 수 없습니다", c.id));
        }
        if !c.start_sec.is_finite() || !c.duration_sec.is_finite() || c.duration_sec <= 0.0 || c.start_sec < 0.0 {
            return Err(format!("큐 {}: 시작·길이가 올바르지 않습니다", c.id));
        }
        let need = match c.layout {
            Layout::SingleCard => 1,
            Layout::SplitVs => 2,
        };
        if c.assets.len() != need {
            return Err(format!("큐 {}: {:?} 는 자산 {need}개가 필요합니다(받음 {})", c.id, c.layout, c.assets.len()));
        }
        let has_asset_tier = c.assets.iter().any(|a| a.tier.is_some());
        let mut assets = Vec::new();
        for a in &c.assets {
            let p = validate_local_path(&a.path, base).map_err(|e| format!("큐 {}: {e}", c.id))?;
            let tier = a.tier.unwrap_or(c.tier);
            if tier != 1 && tier != 2 {
                return Err(format!("큐 {}: 자산 tier 는 1 또는 2 여야 합니다(받음 {tier}): {}", c.id, a.path));
            }
            // 2순위 자산은 권리 확인(rightsVerified: true)이 명시되어야만 쓴다.
            // 자산별 tier를 나눠 적은 큐(혼합 split_vs 등)에서는 큐 수준 rightsVerified 폴백을 허용하지 않는다.
            let verified = if has_asset_tier { a.rights_verified } else { a.rights_verified.or(c.rights_verified) };
            if tier == 2 && verified != Some(true) {
                return Err(format!("큐 {}: 2순위 자산의 권리 확인(rightsVerified: true)이 없어 쓸 수 없습니다: {}", c.id, a.path));
            }
            let key = asset_key(&p);
            if let Some(&prev) = seen_asset_tier.get(&key) {
                if prev != tier {
                    return Err(format!("큐 {}: 같은 파일이 {}순위와 {}순위로 중복 지정되었습니다: {}", c.id, prev, tier, a.path));
                }
            } else {
                seen_asset_tier.insert(key, tier);
            }
            assets.push(PlannedAsset { path: p, kind: a.kind, policy: a.short_clip_policy.unwrap_or_default(), label: a.label.clone(), tier });
        }
        let tier = if assets.iter().any(|a| a.tier == 2) { 2 } else { 1 };
        if tier != c.tier {
            warnings.push(format!("큐 {}: 자산별 등급으로 큐 등급을 {}순위로 판정(명세 {}순위)", c.id, tier, c.tier));
        }
        let s = sec_to_frame(c.start_sec).min(total_frames);
        let e = sec_to_frame(c.start_sec + c.duration_sec).min(total_frames);
        raw.push((
            PlannedCue {
                id: c.id.clone(),
                start_frame: s,
                end_frame: e,
                tier,
                layout: c.layout,
                badge: c.source_badge.trim().to_string(),
                caption: c.caption.clone().filter(|x| !x.trim().is_empty()),
                assets,
            },
            c.duration_sec,
        ));
    }
    raw.sort_by_key(|(c, _)| c.start_frame);

    // 겹침 정리 → 단일 상한 → 2순위 자산별 누적 상한
    let mut exposure: HashMap<String, u64> = HashMap::new();
    let mut cues: Vec<PlannedCue> = Vec::new();
    let n = raw.len();
    for i in 0..n {
        let next_start = if i + 1 < n { raw[i + 1].0.start_frame } else { u64::MAX };
        let (mut c, req) = raw[i].clone();
        if c.end_frame > next_start {
            c.end_frame = next_start.max(c.start_frame);
            warnings.push(format!("큐 {}: 다음 큐와 겹쳐 {}프레임에서 자름", c.id, c.end_frame));
        }
        let single_cap = if c.tier == 2 { TIER2_MAX_FRAMES } else { TIER1_MAX_FRAMES };
        if c.frames() > single_cap {
            c.end_frame = c.start_frame + single_cap;
            warnings.push(format!(
                "큐 {}: {}순위 단일 큐 상한 {}초로 클램핑(요청 {:.2}초)",
                c.id,
                c.tier,
                single_cap / 30,
                req
            ));
        }
        // 2순위 누적에는 유효 등급이 2인 자산만 센다(같은 split_vs의 1순위 자산은 묶지 않는다).
        if c.tier == 2 {
            let mut keys: Vec<String> = c.assets.iter().filter(|a| a.tier == 2).map(|a| asset_key(&a.path)).collect();
            keys.sort();
            keys.dedup();
            let remaining = keys
                .iter()
                .map(|k| TIER2_CUMULATIVE_FRAMES.saturating_sub(*exposure.get(k).unwrap_or(&0)))
                .min()
                .unwrap_or(0);
            if c.frames() > remaining {
                c.end_frame = c.start_frame + remaining;
                warnings.push(format!(
                    "큐 {}: 2순위 자산 누적 노출 10초 상한으로 {:.2}초로 클램핑",
                    c.id,
                    remaining as f64 / FPS
                ));
            }
            for k in keys {
                *exposure.entry(k).or_insert(0) += c.frames();
            }
        }
        if c.frames() == 0 {
            warnings.push(format!("큐 {}: 노출 0초가 되어 제외", c.id));
            continue;
        }
        cues.push(c);
    }

    // 챕터
    let mut chapters = m.chapters.clone();
    if chapters.is_empty() {
        chapters.push(Chapter {
            corner_index: 1,
            title: if m.title.is_empty() { m.brand_label.clone() } else { m.title.clone() },
            subtitle: None,
            side_a_label: None,
            side_b_label: None,
            audio_start_sec: 0.0,
            jingle_start_sec: None,
            key_points: Vec::new(),
            source_note: None,
        });
    }
    chapters.sort_by(|a, b| a.audio_start_sec.total_cmp(&b.audio_start_sec));

    let mut segs = m.speaker_segments.clone();
    segs.retain(|s| s.end_sec > s.start_sec);
    segs.sort_by(|a, b| a.start_sec.total_cmp(&b.start_sec));

    // 프레임 타임라인(프레임 중앙 시각 기준)
    let nf = total_frames as usize;
    let mut tl = Timeline { chapter: vec![0; nf], speaker: vec![Speaker::HostShared; nf], cue: vec![-1; nf], sub: vec![-1; nf] };
    let (mut ci, mut si) = (0usize, 0usize);
    let mut last: Option<(f64, Speaker)> = None;
    for f in 0..nf {
        let t = (f as f64 + 0.5) / FPS;
        while ci + 1 < chapters.len() && chapters[ci + 1].audio_start_sec <= t {
            ci += 1;
        }
        tl.chapter[f] = ci as u16;
        while si < segs.len() && segs[si].end_sec <= t {
            last = Some((segs[si].end_sec, segs[si].speaker));
            si += 1;
        }
        tl.speaker[f] = if si < segs.len() && segs[si].start_sec <= t {
            segs[si].speaker
        } else {
            match last {
                Some((end, sp)) if t - end < 1.0 => sp, // 짧은 숨 고르기는 직전 화자 유지
                _ => Speaker::HostShared,
            }
        };
    }
    for (i, c) in cues.iter().enumerate() {
        for f in c.start_frame..c.end_frame {
            tl.cue[f as usize] = i as i32;
        }
    }
    for (i, s) in subs.iter().enumerate() {
        let a = sec_to_frame(s.start_sec).min(total_frames);
        let b = sec_to_frame(s.end_sec).min(total_frames);
        for f in a..b {
            tl.sub[f as usize] = i as i32;
        }
    }

    let mut preview: Vec<u64> = if !m.preview_at_sec.is_empty() {
        m.preview_at_sec.iter().map(|&s| sec_to_frame(s)).collect()
    } else {
        let mut v: Vec<u64> = chapters.iter().map(|c| sec_to_frame(c.audio_start_sec + 2.0)).collect();
        v.extend(cues.iter().map(|c| (c.start_frame + c.end_frame) / 2));
        if let Some(s) = subs.first() {
            v.push(sec_to_frame((s.start_sec + s.end_sec) / 2.0));
        }
        v
    };
    if let Some(st) = &studio {
        let dolly = st.dolly_frames();
        for c in cues.iter().filter(|c| c.start_frame < dolly) {
            warnings.push(format!("큐 {}: 돌리인 구간(0~{:.1}초)과 겹친 부분은 OLED 제목만 보입니다", c.id, dolly as f64 / FPS));
        }
    }
    preview.retain(|&f| f < total_frames);
    preview.sort();
    preview.dedup();

    Ok(Plan {
        mode: m.mode,
        title: m.title.clone(),
        brand: m.brand_label.clone(),
        chapters,
        cues,
        subs,
        total_frames,
        timeline: tl,
        warnings,
        preview_frames: preview,
        tier2_exposure: exposure,
        studio,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // Own only a directory we successfully created. Another run may have
    // left one behind under a reused process ID.
    struct TestDir(PathBuf);

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn tmpdir() -> (TestDir, PathBuf) {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static SEQ: AtomicUsize = AtomicUsize::new(0);
        let d = loop {
            let path = std::env::temp_dir().join(format!(
                "synk-radio-unit-{}-{}", std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed)
            ));
            match std::fs::create_dir(&path) {
                Ok(()) => break path,
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(e) => panic!("create test directory: {e}"),
            }
        };
        let guard = TestDir(d.clone());
        for n in ["a.mp4", "b.mp4", "c.png"] {
            std::fs::write(d.join(n), b"x").unwrap();
        }
        (guard, d)
    }

    fn cue(id: &str, start: f64, dur: f64, tier: u8, layout: &str, paths: &[&str], badge: &str) -> serde_json::Value {
        // 2순위 픽스처는 권리 확인을 명시한다(없으면 렌더 전에 막힌다).
        json!({ "id": id, "startSec": start, "durationSec": dur, "tier": tier, "layout": layout, "sourceBadge": badge,
            "assets": paths.iter().map(|p| if tier == 2 { json!({"path": p, "kind": "video", "rightsVerified": true}) } else { json!({"path": p, "kind": "video"}) }).collect::<Vec<_>>() })
    }

    fn manifest(mode: &str, cues: Vec<serde_json::Value>, subs: serde_json::Value) -> Manifest {
        serde_json::from_value(json!({ "mode": mode, "audioWavPath": "x.wav", "cueSheet": cues, "hardsubs": subs,
            "chapters": [{"cornerIndex": 1, "title": "코너", "audioStartSec": 0}],
            "speakerSegments": [{"startSec": 0, "endSec": 5, "speaker": "host_left"}, {"startSec": 5.5, "endSec": 9, "speaker": "host_right"}] }))
        .unwrap()
    }

    #[test]
    fn tier2_single_and_cumulative_10s_clamp() {
        let (_guard, d) = tmpdir();
        std::fs::write(d.join("t1.mp4"), b"x").unwrap();
        let m = manifest(
            "16x9",
            vec![
                cue("t2-long", 10.0, 14.0, 2, "single_card", &["a.mp4"], "출처: X"), // 14 → 10초
                cue("t2-again", 40.0, 6.0, 2, "single_card", &["a.mp4"], "출처: X"), // 누적 0초 남음 → 제외
                cue("t2-vs", 60.0, 7.0, 2, "split_vs", &["b.mp4", "c.png"], "출처: Y"), // b 7초
                cue("t2-b", 80.0, 9.0, 2, "single_card", &["b.mp4"], "출처: Y"), // b 3초만 남음
                cue("t1", 100.0, 20.0, 1, "single_card", &["t1.mp4"], "SYNK 실측 화면"), // 1순위 15초
            ],
            json!([]),
        );
        let p = plan(&m, &d, 200 * 30).unwrap();
        let got: Vec<(&str, u64)> = p.cues.iter().map(|c| (c.id.as_str(), c.frames())).collect();
        assert_eq!(got, vec![("t2-long", 300), ("t2-vs", 210), ("t2-b", 90), ("t1", 450)]);
        assert!(p.tier2_exposure.values().all(|&v| v <= TIER2_CUMULATIVE_FRAMES));
        assert_eq!(p.tier2_exposure.values().copied().max(), Some(300));
        assert!(p.warnings.iter().any(|w| w.contains("t2-again") && w.contains("제외")));
    }

    #[test]
    fn empty_badge_and_bad_tier_rejected() {
        let (_guard, d) = tmpdir();
        let m = manifest("16x9", vec![cue("x", 1.0, 3.0, 2, "single_card", &["a.mp4"], "  ")], json!([]));
        assert!(plan(&m, &d, 300).unwrap_err().contains("출처 배지"));
        let m = manifest("16x9", vec![cue("x", 1.0, 3.0, 3, "single_card", &["a.mp4"], "b")], json!([]));
        assert!(plan(&m, &d, 300).is_err());
        let m = manifest("16x9", vec![cue("x", 1.0, 3.0, 1, "split_vs", &["a.mp4"], "b")], json!([]));
        assert!(plan(&m, &d, 300).unwrap_err().contains("2개"));
    }

    #[test]
    fn remote_urls_and_missing_files_rejected() {
        let (_guard, d) = tmpdir();
        for bad in [
            "https://example.com/clip.mp4",
            "http://10.0.0.1/a.mp4",
            "rtmp://live/x",
            "HTTPS://EXAMPLE.COM/a.m3u8",
            "file:///etc/passwd",
            "concat:a.mp4|b.mp4",
            "\\\\server\\share\\a.mp4",
            "//server/share/a.mp4",
            "nope.mp4",
            "",
        ] {
            assert!(validate_local_path(bad, &d).is_err(), "{bad} 가 통과됨");
            let m = manifest("16x9", vec![cue("x", 1.0, 3.0, 1, "single_card", &[bad], "b")], json!([]));
            assert!(plan(&m, &d, 300).is_err());
        }
        assert!(validate_local_path("a.mp4", &d).is_ok());
        assert!(validate_local_path(&d.join("a.mp4").display().to_string(), &d).is_ok());
    }

    #[test]
    fn landscape_ignores_hardsubs_portrait_keeps() {
        let (_guard, d) = tmpdir();
        let subs = json!([{ "startSec": 1.0, "endSec": 3.0, "text": "자막", "speaker": "host_left" }]);
        let p = plan(&manifest("16x9", vec![], subs.clone()), &d, 300).unwrap();
        assert!(p.subs.is_empty());
        assert!(p.timeline.sub.iter().all(|&s| s < 0));
        assert!(p.warnings.iter().any(|w| w.contains("hardsubs")));
        let p = plan(&manifest("9x16", vec![], subs), &d, 300).unwrap();
        assert_eq!(p.subs.len(), 1);
        assert_eq!(p.timeline.sub[60], 0);
    }

    #[test]
    fn timeline_speaker_and_overlap_trim() {
        let (_guard, d) = tmpdir();
        let m = manifest(
            "16x9",
            vec![cue("a", 1.0, 5.0, 1, "single_card", &["a.mp4"], "b"), cue("b", 3.0, 2.0, 1, "single_card", &["b.mp4"], "b")],
            json!([]),
        );
        let p = plan(&m, &d, 400).unwrap();
        assert_eq!(p.cues[0].end_frame, 90);
        assert_eq!(p.timeline.speaker[30], Speaker::HostLeft);
        assert_eq!(p.timeline.speaker[155], Speaker::HostLeft); // 5.18초 숨 고르기 → 직전 유지
        assert_eq!(p.timeline.speaker[200], Speaker::HostRight);
        assert_eq!(p.timeline.speaker[330], Speaker::HostShared); // 11초: 1초 넘게 공백
    }

    #[test]
    fn unc_base_and_unc_output_rejected_after_resolution() {
        // UNC 공유에 있는 명세의 상대 경로는 원문 검사를 통과해도 해석 뒤 UNC라 거절한다.
        let unc_base = if cfg!(windows) { PathBuf::from(r"\\server\share\ep") } else { PathBuf::from("//server/share/ep") };
        let e = validate_local_path("a.mp4", &unc_base).unwrap_err();
        assert!(e.contains("UNC"), "{e}");
        let e = validate_output_path("out.mp4", &unc_base).unwrap_err();
        assert!(e.contains("UNC"), "{e}");
        let (_guard, d) = tmpdir();
        for bad in [r"\\server\share\o.mp4", "//server/share/o.mp4", r"\/server/share/o.mp4", "https://x/o.mp4", r"\\.\pipe\x"] {
            assert!(validate_output_path(bad, &d).is_err(), "{bad} 출력이 통과됨");
        }
        #[cfg(windows)]
        {
            assert!(reject_remote_or_unc("x", Path::new(r"\\?\UNC\server\share\a.mp4")).is_err());
            assert!(reject_remote_or_unc("x", Path::new(r"\\.\COM1")).is_err());
            assert!(reject_remote_or_unc("x", Path::new(r"\\?\C:\a.mp4")).is_ok());
        }
        // 출력은 아직 없어도 된다.
        assert!(validate_output_path("new_dir/out.mp4", &d).is_ok());
        // 폰트 경로도 같은 검사를 받는다.
        let m: Manifest = serde_json::from_value(json!({ "mode": "16x9", "audioWavPath": "x.wav", "fonts": { "mono": "//server/share/f.ttf" } })).unwrap();
        assert!(m.font_paths(&d).is_err());
        let m: Manifest = serde_json::from_value(json!({ "mode": "16x9", "audioWavPath": "x.wav", "fonts": { "mono": "f.ttf" } })).unwrap();
        assert!(m.font_paths(&unc_base).is_err());
        assert!(m.font_paths(&d).is_ok());
    }

    #[test]
    fn output_colliding_with_input_is_rejected() {
        let (_guard, d) = tmpdir();
        let inputs = vec![d.join("a.mp4"), d.join("b.mp4")];
        assert!(ensure_output_distinct(&d.join("a.mp4"), &inputs).is_err());
        assert!(ensure_output_distinct(&d.join(".").join("b.mp4"), &inputs).is_err());
        if cfg!(windows) {
            assert!(ensure_output_distinct(&d.join("A.MP4"), &inputs).is_err());
        }
        // 하드 링크 이름으로 출력해도 같은 파일이면 막는다.
        let hl = d.join("a_out_link.mp4");
        let _ = std::fs::remove_file(&hl);
        std::fs::hard_link(d.join("a.mp4"), &hl).unwrap();
        assert!(ensure_output_distinct(&hl, &inputs).is_err());
        assert!(ensure_output_distinct(&d.join("fresh_out.mp4"), &inputs).is_ok());
    }

    #[test]
    fn local_verbatim_input_allowed_but_verbatim_unc_rejected() {
        let (_guard, d) = tmpdir();
        #[cfg(windows)]
        {
            let abs = std::fs::canonicalize(d.join("a.mp4")).unwrap(); // \\?\C:\…
            let raw = abs.display().to_string();
            assert!(raw.starts_with(r"\\?\") && !raw.starts_with(r"\\?\UNC"), "{raw}");
            assert_eq!(validate_local_path(&raw, Path::new("C:\\")).unwrap(), abs);
            let out_raw = format!(r"{}\new_sub\o.mp4", std::fs::canonicalize(&d).unwrap().display());
            assert!(validate_output_path(&out_raw, Path::new("C:\\")).is_ok());
            for bad in [r"\\?\UNC\server\share\a.mp4", r"\\server\share\a.mp4", r"\\.\C:\a.mp4", r"\\?\GLOBALROOT\x", r"//?/UNC/s/a.mp4"] {
                assert!(validate_output_path(bad, &d).is_err(), "{bad} 가 통과됨");
            }
        }
        let _ = d;
    }

    #[test]
    fn missing_subdirs_under_unc_link_are_rejected() {
        // 아직 없는 하위 폴더 위의 조상이 UNC를 가리키는 링크면 거부한다(가장 깊은 존재하는 조상 정규화).
        let (_guard, root) = tmpdir();
        let d = root.join("unc_link_case");
        std::fs::create_dir_all(&d).unwrap();
        let link = d.join("share");
        let local = d.join("local_target");
        std::fs::create_dir_all(&local).unwrap();
        let local_link = d.join("local_link");
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir(&local_link);
        #[cfg(windows)]
        let (unc_ok, local_ok) = (
            std::os::windows::fs::symlink_dir(r"\\127.0.0.1\synk-no-such-share\x", &link).is_ok(),
            std::os::windows::fs::symlink_dir(&local, &local_link).is_ok(),
        );
        #[cfg(unix)]
        let (unc_ok, local_ok) = (std::os::unix::fs::symlink("//server/share/x", &link).is_ok(), std::os::unix::fs::symlink(&local, &local_link).is_ok());
        if !unc_ok || !local_ok {
            eprintln!("심볼릭 링크를 만들 권한이 없어 링크 시험을 건너뜀");
            return;
        }
        let deep = link.join("new").join("sub");
        for raw in [deep.join("out.mp4"), deep.join("previews")] {
            let e = validate_output_path(&raw.to_string_lossy(), &d).unwrap_err();
            assert!(e.contains("받지 않습니다"), "{e}");
        }
        assert!(validate_output_path(&local_link.join("new").join("sub").join("out.mp4").to_string_lossy(), &d).is_ok());
    }

    #[test]
    fn excluded_cue_assets_and_previews_are_protected() {
        let (_guard, root) = tmpdir();
        let d = root.join("protect_case");
        std::fs::create_dir_all(&d).unwrap();
        for n in ["late.mp4", "early.mp4", "font.ttf", "x.wav", "m.json"] {
            std::fs::write(d.join(n), b"x").unwrap();
        }
        // 60초 WAV에 61초 큐: 계획에서는 빠지지만 원본 자산은 보호한다.
        let m = manifest("16x9", vec![cue("early", 1.0, 2.0, 1, "single_card", &["early.mp4"], "출처: A"), cue("late", 61.0, 3.0, 1, "single_card", &["late.mp4"], "출처: B")], json!([]));
        let p = plan(&m, &d, 60 * 30).unwrap();
        assert!(p.cues.iter().all(|c| c.id != "late"), "61초 큐가 계획에 남음");
        let font_link = d.join("font_link.mp4");
        let _ = std::fs::remove_file(&font_link);
        std::fs::hard_link(d.join("font.ttf"), &font_link).unwrap();
        let inputs = protected_inputs(&m, &d, &d.join("m.json"), &d.join("x.wav"), &[d.join("font.ttf")]).unwrap();
        assert!(ensure_outputs_distinct(&d.join("late.mp4"), &[], &inputs).is_err(), "제외 큐 자산을 출력으로 덮어씀");
        assert!(ensure_outputs_distinct(&font_link, &[], &inputs).is_err(), "자동 선택 글꼴 하드 링크를 출력으로 덮어씀");
        assert!(ensure_outputs_distinct(&d.join("m.json"), &[], &inputs).is_err());
        assert!(ensure_outputs_distinct(&d.join("x.wav"), &[], &inputs).is_err());
        // 미리보기: 예정 PNG 이름이 입력의 하드 링크이거나 최종 출력과 같으면 거부한다.
        let pv = d.join("pv");
        std::fs::create_dir_all(&pv).unwrap();
        let png0 = preview_path(&pv, 0);
        assert!(png0.ends_with("frame_000000_0.00s.png"));
        let _ = std::fs::remove_file(&png0);
        std::fs::hard_link(d.join("late.mp4"), &png0).unwrap();
        let previews = vec![png0.clone(), preview_path(&pv, 45)];
        assert!(ensure_outputs_distinct(&d.join("out.mp4"), &previews, &inputs).is_err(), "미리보기가 입력 하드 링크를 덮어씀");
        std::fs::remove_file(&png0).unwrap();
        assert!(ensure_outputs_distinct(&d.join("out.mp4"), &previews, &inputs).is_ok());
        assert!(ensure_outputs_distinct(&previews[1], &previews, &inputs).is_err(), "미리보기가 최종 출력과 겹침");
    }

    #[test]
    fn hard_links_share_tier2_cumulative_cap() {
        let (_guard, d) = tmpdir();
        let (h1, h2) = (d.join("hl_1.mp4"), d.join("hl_2.mp4"));
        let _ = std::fs::remove_file(&h1);
        let _ = std::fs::remove_file(&h2);
        std::fs::write(&h1, b"same").unwrap();
        std::fs::hard_link(&h1, &h2).unwrap();
        assert_eq!(asset_key(&h1), asset_key(&h2));
        assert_ne!(asset_key(&h1), asset_key(&d.join("a.mp4")));
        let m = manifest(
            "16x9",
            vec![
                cue("l1", 10.0, 10.0, 2, "single_card", &["hl_1.mp4"], "출처: X"),
                cue("l2", 40.0, 10.0, 2, "single_card", &["hl_2.mp4"], "출처: X"),
            ],
            json!([]),
        );
        let p = plan(&m, &d, 100 * 30).unwrap();
        let total: u64 = p.cues.iter().map(|c| c.frames()).sum();
        assert_eq!(total, 300, "하드 링크로 10초 상한 우회: {:?}", p.cues.iter().map(|c| (&c.id, c.frames())).collect::<Vec<_>>());
        assert!(p.warnings.iter().any(|w| w.contains("l2") && w.contains("제외")));
    }

    fn mixed_vs(id: &str, start: f64, dur: f64, left: serde_json::Value, right: serde_json::Value) -> serde_json::Value {
        json!({ "id": id, "startSec": start, "durationSec": dur, "tier": 2, "layout": "split_vs", "sourceBadge": "출처: 혼합", "assets": [left, right] })
    }

    #[test]
    fn mixed_split_vs_counts_only_tier2_assets_toward_cumulative_cap() {
        let (_guard, d) = tmpdir();
        let t1 = |p: &str| json!({ "path": p, "kind": "video", "tier": 1 });
        let t2 = |p: &str| json!({ "path": p, "kind": "video", "tier": 2, "rightsVerified": true });
        let m = manifest(
            "16x9",
            vec![
                // 1순위 a + 2순위 b: 큐는 2순위(12 → 10초), 누적은 b만 300프레임.
                mixed_vs("vs-mix", 10.0, 12.0, t1("a.mp4"), t2("b.mp4")),
                // b는 소진 → 제외. a는 1순위라 2순위 누적에 묶이지 않아 1순위 단독 큐로 다시 써도 10초를 다 받는다.
                cue("b-again", 40.0, 5.0, 2, "single_card", &["b.mp4"], "출처: Y"),
                cue("a-again-t1", 60.0, 10.0, 1, "single_card", &["a.mp4"], "출처: X"),
                // 큐 tier 2라도 자산이 모두 1순위면 1순위(15초 상한).
                mixed_vs("vs-all-t1", 80.0, 20.0, t1("a.mp4"), t1("c.png")),
            ],
            json!([]),
        );
        let p = plan(&m, &d, 200 * 30).unwrap();
        let got: Vec<(&str, u8, u64)> = p.cues.iter().map(|c| (c.id.as_str(), c.tier, c.frames())).collect();
        assert_eq!(got, vec![("vs-mix", 2, 300), ("a-again-t1", 1, 300), ("vs-all-t1", 1, 450)]);
        assert_eq!(p.cues[0].assets.iter().map(|a| a.tier).collect::<Vec<_>>(), vec![1, 2]);
        assert_eq!(p.tier2_exposure.get(&asset_key(&d.join("b.mp4"))), Some(&300));
        assert!(!p.tier2_exposure.contains_key(&asset_key(&d.join("a.mp4"))), "1순위 a가 2순위 누적에 들어감");
        assert!(!p.tier2_exposure.contains_key(&asset_key(&d.join("c.png"))), "1순위 c가 2순위 누적에 들어감");
        assert!(p.warnings.iter().any(|w| w.contains("b-again") && w.contains("제외")));
        assert!(p.warnings.iter().any(|w| w.contains("vs-all-t1") && w.contains("1순위로 판정")));
        // 같은 파일을 한 큐에서는 1순위, 다른 큐에서는 2순위로 섞어 적는 우회는 거부한다.
        let conflict = manifest("16x9", vec![mixed_vs("vs-mix", 10.0, 6.0, t1("a.mp4"), t2("b.mp4")), cue("a-as-t2", 40.0, 6.0, 2, "single_card", &["a.mp4"], "출처: X")], json!([]));
        assert!(plan(&conflict, &d, 200 * 30).unwrap_err().contains("중복 지정"));
        // 큐 tier 1이어도 2순위 자산이 섞이면 2순위(10초 상한).
        let m = manifest("16x9", vec![json!({ "id": "up", "startSec": 1.0, "durationSec": 14.0, "tier": 1, "layout": "split_vs", "sourceBadge": "출처: Z",
            "assets": [t1("a.mp4"), t2("b.mp4")] })], json!([]));
        let p = plan(&m, &d, 60 * 30).unwrap();
        assert_eq!((p.cues[0].tier, p.cues[0].frames()), (2, 300));
    }

    #[test]
    fn tier2_asset_without_rights_verified_is_rejected() {
        let (_guard, d) = tmpdir();
        let run = |left: serde_json::Value, right: serde_json::Value, cue_rv: Option<bool>| {
            let mut c = mixed_vs("rv", 1.0, 5.0, left, right);
            if let Some(v) = cue_rv {
                c["rightsVerified"] = json!(v);
            }
            plan(&manifest("16x9", vec![c], json!([])), &d, 300)
        };
        let a = |tier: Option<u8>, rv: Option<bool>| {
            let mut v = json!({ "path": "b.mp4", "kind": "video" });
            if let Some(t) = tier {
                v["tier"] = json!(t);
            }
            if let Some(r) = rv {
                v["rightsVerified"] = json!(r);
            }
            v
        };
        let t1 = json!({ "path": "a.mp4", "kind": "video", "tier": 1 });
        // 명시 안 함 · false · 큐는 true인데 자산이 false → 차단
        for (asset, cue_rv) in [(a(Some(2), None), None), (a(Some(2), Some(false)), None), (a(Some(2), Some(false)), Some(true)), (a(None, None), Some(false)), (a(None, None), None)] {
            let e = run(t1.clone(), asset.clone(), cue_rv).unwrap_err();
            assert!(e.contains("rightsVerified") && e.contains("b.mp4"), "{asset} / {cue_rv:?}: {e}");
        }
        // 자산 true → 통과. 자산별 tier가 적힌 혼합 큐에서 2순위 자산 rightsVerified 누락은 큐 true로도 우회 차단.
        assert!(run(t1.clone(), a(Some(2), Some(true)), None).is_ok());
        assert!(run(t1.clone(), a(None, None), Some(true)).unwrap_err().contains("rightsVerified"));
        // 자산별 tier가 없는 단일·동일 등급 큐는 큐 수준 rightsVerified: true 폴백 허용
        assert!(run(json!({ "path": "a.mp4", "kind": "video" }), a(None, None), Some(true)).is_ok());
        // 1순위 자산은 rightsVerified가 없어도(false여도) 기존 규칙대로 통과
        assert!(run(t1.clone(), json!({ "path": "c.png", "kind": "image", "tier": 1, "rightsVerified": false }), None).is_ok());
        // 자산 tier 3은 거부
        assert!(run(t1, json!({ "path": "b.mp4", "kind": "video", "tier": 3, "rightsVerified": true }), None).unwrap_err().contains("자산 tier"));
        // 단일 2순위 큐(자산 칸 없음)도 큐 rightsVerified가 없으면 차단
        let bare = json!({ "id": "bare", "startSec": 1.0, "durationSec": 3.0, "tier": 2, "layout": "single_card", "sourceBadge": "출처: X", "assets": [{ "path": "a.mp4", "kind": "video" }] });
        assert!(plan(&manifest("16x9", vec![bare], json!([])), &d, 300).unwrap_err().contains("rightsVerified"));
    }

    fn studio_dir() -> (TestDir, PathBuf) {
        let (guard, root) = tmpdir();
        let d = root.join("studio_case");
        std::fs::create_dir_all(&d).unwrap();
        for n in ["pl.jpg", "pr.jpg", "ps.jpg", "ll.png", "lr.png", "dolly.mp4", "m.json", "x.wav"] {
            std::fs::write(d.join(n), b"x").unwrap();
        }
        std::fs::write(d.join("rects.json"), r#"{"schema":"x","rects":[[596.8,267.6,725.1,409.3],[476.5,177.8,966.9,543.9]]}"#).unwrap();
        std::fs::write(d.join("rects_plain.json"), "[[0,0,100,100]]").unwrap();
        std::fs::write(d.join("rects_portrait.json"), "[[120.5,300.2,840.0,472.5],[62,231,956,538]]").unwrap();
        (guard, d)
    }

    fn studio_json() -> serde_json::Value {
        json!({ "plateLeft": "pl.jpg", "plateRight": "pr.jpg", "plateShared": "ps.jpg", "oledRect": [477, 178, 966, 544],
            "ledLeft": "ll.png", "ledLeftRect": [135, 784, 327, 261], "ledRight": "lr.png", "ledRightRect": [1385, 844, 363, 236],
            "dollyVideo": "dolly.mp4", "dollyRects": "rects.json", "hardsubs16x9": true })
    }

    fn studio_json_portrait() -> serde_json::Value {
        json!({ "theme": "studio3d", "plateLeft": "pl.jpg", "plateRight": "pr.jpg", "plateShared": "ps.jpg", "oledRect": [62, 231, 956, 538],
            "ledLeft": "ll.png", "ledLeftRect": [80, 860, 320, 280], "ledRight": "lr.png", "ledRightRect": [680, 880, 320, 260],
            "dollyVideo": "dolly.mp4", "dollyRects": "rects_portrait.json" })
    }

    fn studio_manifest(mode: &str, studio: serde_json::Value) -> Manifest {
        let mut v = json!({ "mode": mode, "audioWavPath": "x.wav",
            "chapters": [{"cornerIndex": 3, "title": "코너", "audioStartSec": 0, "keyPoints": ["하나", "둘"], "sourceNote": "출처: 시험"}],
            "hardsubs": [{ "startSec": 1.0, "endSec": 3.0, "text": "자막입니다.", "speaker": "host_left" }] });
        if !studio.is_null() {
            v["studio"] = studio;
        }
        serde_json::from_value(v).unwrap()
    }

    #[test]
    fn studio_plan_validates_paths_rects_and_dolly() {
        let (_guard, d) = studio_dir();
        let p = plan(&studio_manifest("16x9", studio_json()), &d, 300).unwrap();
        let st = p.studio.as_ref().expect("studio 계획");
        assert_eq!(st.oled_rect, [477, 178, 966, 544]);
        assert_eq!(st.dolly_frames(), 2);
        assert_eq!(st.dolly_rects[1], [476.5, 177.8, 966.9, 543.9]);
        assert_eq!(p.chapters[0].key_points, vec!["하나", "둘"]);
        assert_eq!(p.chapters[0].source_note.as_deref(), Some("출처: 시험"));
        // 평범한 배열 형식의 돌리 사각형도 받는다. 전체 프레임보다 길면 잘린다.
        let mut s = studio_json();
        s["dollyRects"] = json!("rects_plain.json");
        assert_eq!(plan(&studio_manifest("16x9", s), &d, 300).unwrap().studio.unwrap().dolly_frames(), 1);
        assert_eq!(plan(&studio_manifest("16x9", studio_json()), &d, 1).unwrap().studio.unwrap().dolly_frames(), 1);
        let bad = |k: &str, v: serde_json::Value| {
            let mut s = studio_json();
            if v.is_null() {
                s.as_object_mut().unwrap().remove(k);
            } else {
                s[k] = v;
            }
            plan(&studio_manifest("16x9", s), &d, 300).unwrap_err()
        };
        // 경로: 원격 · UNC · 없는 파일 · 빈 값은 B-roll과 같은 검사로 거부
        for (k, v) in [("plateLeft", "https://x/p.jpg"), ("plateRight", r"\\server\share\p.jpg"), ("plateShared", "nope.jpg"), ("ledLeft", "//server/s/l.png"), ("dollyVideo", "concat:a|b"), ("dollyRects", "")] {
            let e = bad(k, json!(v));
            assert!(e.contains(&format!("studio.{k}")), "{k}={v}: {e}");
        }
        // 사각형 범위 · 크기
        assert!(bad("oledRect", json!([1000, 178, 966, 544])).contains("화면 밖"));
        assert!(bad("oledRect", json!([0, 0, 199, 544])).contains("작습니다"));
        assert!(bad("oledRect", json!([0, 0, 966, 119])).contains("작습니다"));
        assert!(bad("ledRightRect", json!([1800, 844, 363, 236])).contains("화면 밖"));
        // 짝: LED 경로 ↔ 사각형, 돌리 영상 ↔ 사각형 JSON
        assert!(bad("ledLeftRect", json!(null)).contains("함께"));
        assert!(bad("dollyRects", json!(null)).contains("함께"));
        assert!(bad("dollyVideo", json!(null)).contains("함께"));
        // 알 수 없는 테마
        assert!(bad("theme", json!("neon")).contains("theme"));
        // 돌리 사각형 내용 검증
        let land = Mode::Landscape.size();
        for raw in ["[]", r#"{"rects":[]}"#, "[[0,0,100]]", "[[0,0,1921,10]]", "[[-1,0,10,10]]", "[[0,0,0,10]]", r#"[["a",0,1,1]]"#, "{}", "3"] {
            assert!(parse_dolly_rects(raw, land).is_err(), "{raw} 가 통과됨");
        }
        assert_eq!(parse_dolly_rects("\u{feff}[[0,0,1920,1080]]", land).unwrap().len(), 1);
        // 9:16은 1080×1920 기준으로 검사한다.
        let port = Mode::Portrait.size();
        assert_eq!(parse_dolly_rects("[[0,0,1080,1920]]", port).unwrap().len(), 1);
        assert!(parse_dolly_rects("[[0,0,1920,1080]]", port).unwrap_err().contains("1080×1920 화면 밖"));
        assert!(parse_dolly_rects("[[0,0,1080,1920]]", land).unwrap_err().contains("1920×1080 화면 밖"));
    }

    #[test]
    fn studio_portrait_9x16_plan_and_hardsubs_policy() {
        let (_guard, d) = studio_dir();
        // 9:16 studio: 1080×1920 기준 사각형 · 돌리 검증을 통과하고, hardsubs16x9 값과 무관하게 자막을 보존한다.
        for v in [json!(false), json!(true), json!(null)] {
            let mut s = studio_json_portrait();
            if !v.is_null() {
                s["hardsubs16x9"] = v;
            }
            let p = plan(&studio_manifest("9x16", s), &d, 300).unwrap();
            let st = p.studio.as_ref().expect("9:16 studio 계획");
            assert_eq!(st.oled_rect, [62, 231, 956, 538]);
            assert_eq!(st.dolly_frames(), 2);
            assert_eq!(p.subs.len(), 1);
            assert_eq!(p.timeline.sub[60], 0);
            assert!(!p.warnings.iter().any(|w| w.contains("hardsubs")));
        }
        let bad = |k: &str, v: serde_json::Value| {
            let mut s = studio_json_portrait();
            s[k] = v;
            plan(&studio_manifest("9x16", s), &d, 300).unwrap_err()
        };
        // 16:9 좌표를 그대로 주면 1080×1920 화면 밖으로 거부
        let e = plan(&studio_manifest("9x16", studio_json()), &d, 300).unwrap_err();
        assert!(e.contains("studio.oledRect") && e.contains("1080×1920 화면 밖"), "{e}");
        assert!(bad("oledRect", json!([200, 231, 956, 538])).contains("1080×1920 화면 밖"));
        assert!(bad("oledRect", json!([0, 1500, 956, 538])).contains("화면 밖"));
        assert!(bad("oledRect", json!([0, 0, 199, 538])).contains("작습니다"));
        assert!(bad("ledRightRect", json!([900, 880, 320, 260])).contains("studio.ledRightRect"));
        assert!(bad("dollyRects", json!("rects.json")).contains("studio.dollyRects[0]"));
        assert!(bad("plateLeft", json!("https://x/p.jpg")).contains("studio.plateLeft"));
        assert!(bad("theme", json!("neon")).contains("theme"));
        // 9:16 화면 안이면 16:9에서는 밖이던 세로로 긴 사각형도 받는다.
        let mut s = studio_json_portrait();
        s["oledRect"] = json!([0, 1200, 1080, 700]);
        assert!(plan(&studio_manifest("9x16", s.clone()), &d, 300).is_ok());
        assert!(plan(&studio_manifest("16x9", s), &d, 300).unwrap_err().contains("1920×1080 화면 밖"));
    }

    #[test]
    fn studio_landscape_hardsubs_policy() {
        let (_guard, d) = studio_dir();
        // studio + hardsubs16x9: true → 16:9에서도 자막 보존
        let p = plan(&studio_manifest("16x9", studio_json()), &d, 300).unwrap();
        assert_eq!(p.subs.len(), 1);
        assert_eq!(p.timeline.sub[60], 0);
        assert!(!p.warnings.iter().any(|w| w.contains("hardsubs")));
        // hardsubs16x9: false · 생략 → 기존대로 비우고 경고
        for v in [json!(false), json!(null)] {
            let mut s = studio_json();
            if v.is_null() {
                s.as_object_mut().unwrap().remove("hardsubs16x9");
            } else {
                s["hardsubs16x9"] = v;
            }
            let p = plan(&studio_manifest("16x9", s), &d, 300).unwrap();
            assert!(p.subs.is_empty() && p.timeline.sub.iter().all(|&x| x < 0));
            assert!(p.warnings.iter().any(|w| w.contains("hardsubs")));
        }
        // studio 없음: classic 그대로(자막 비움, studio 계획 없음)
        let p = plan(&studio_manifest("16x9", serde_json::Value::Null), &d, 300).unwrap();
        assert!(p.studio.is_none() && p.subs.is_empty());
    }

    #[test]
    fn studio_files_are_protected_from_output_overwrite() {
        let (_guard, d) = studio_dir();
        let m = studio_manifest("16x9", studio_json());
        let inputs = protected_inputs(&m, &d, &d.join("m.json"), &d.join("x.wav"), &[]).unwrap();
        for n in ["pl.jpg", "pr.jpg", "ps.jpg", "ll.png", "lr.png", "dolly.mp4", "rects.json"] {
            assert!(ensure_outputs_distinct(&d.join(n), &[], &inputs).is_err(), "{n} 를 출력으로 덮어씀");
            assert!(ensure_outputs_distinct(&d.join("out.mp4"), &[d.join(n)], &inputs).is_err(), "미리보기가 {n} 를 덮어씀");
        }
        // 하드 링크 이름으로 플레이트를 덮는 우회도 막는다.
        let hl = d.join("plate_link.mp4");
        let _ = std::fs::remove_file(&hl);
        std::fs::hard_link(d.join("ps.jpg"), &hl).unwrap();
        assert!(ensure_outputs_distinct(&hl, &[], &inputs).is_err());
        assert!(ensure_outputs_distinct(&d.join("out.mp4"), &[], &inputs).is_ok());
        // 보호 입력 수집도 원격 경로를 거부한다.
        let mut s = studio_json();
        s["plateShared"] = json!("https://x/p.jpg");
        assert!(protected_inputs(&studio_manifest("16x9", s), &d, &d.join("m.json"), &d.join("x.wav"), &[]).is_err());
    }

    /// 다른 프로세스가 쓰기 전용 · 읽기 공유 없음(FILE_SHARE_WRITE만)으로 열어 둔 파일의 하드 링크도 같은 ID를 내고 충돌로 잡힌다.
    #[cfg(windows)]
    #[test]
    fn identity_works_when_read_share_is_blocked() {
        use std::os::windows::fs::OpenOptionsExt;
        let (_guard, root) = tmpdir();
        let d = root.join("noshare_case");
        std::fs::create_dir_all(&d).unwrap();
        let (a, b) = (d.join("asset.mp4"), d.join("frame_000000_0.00s.png"));
        let _ = std::fs::remove_file(&b);
        std::fs::write(&a, b"asset").unwrap();
        std::fs::hard_link(&a, &b).unwrap();
        let _hold = std::fs::OpenOptions::new().write(true).share_mode(2).open(&a).unwrap();
        assert!(std::fs::File::open(&b).is_err(), "읽기 공유 차단이 걸리지 않음(시험 전제)");
        let (ia, ib) = (file_identity(&a), file_identity(&b));
        assert!(ia.is_some(), "읽기 공유가 막힌 파일의 ID를 얻지 못함");
        assert_eq!(ia, ib);
        assert!(ensure_output_distinct(&b, std::slice::from_ref(&a)).is_err(), "하드 링크 충돌을 놓침");
        assert!(ensure_outputs_distinct(&d.join("out.mp4"), std::slice::from_ref(&b), std::slice::from_ref(&a)).is_err());
    }
}
