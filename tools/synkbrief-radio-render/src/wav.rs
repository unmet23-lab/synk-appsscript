//! WAV 헤더 해석(프레임 수 단일 기준)과 프레임별 파형 바 사전 계산.
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

pub const SAMPLE_RATE: u32 = 48_000;
pub const FPS: u32 = 30;
/// 1/30초 = 1,600 샘플(프레임).
pub const SAMPLES_PER_FRAME: usize = (SAMPLE_RATE / FPS) as usize;
pub const BARS: usize = 32;

#[derive(Debug, Clone, PartialEq)]
pub struct WavInfo {
    pub data_offset: u64,
    pub data_bytes: u64,
    /// 채널당 샘플 수(= 샘플 프레임 수).
    pub total_samples: u64,
}

impl WavInfo {
    pub fn duration_sec(&self) -> f64 {
        self.total_samples as f64 / SAMPLE_RATE as f64
    }
}

/// 목표 영상 프레임 수: round(total_samples / 1600). 부동소수점 오차 없이 정수로 반올림한다(0.5프레임 = 800샘플).
pub fn frame_count(total_samples: u64) -> u64 {
    ((total_samples as u128 + 800) / 1600) as u64
}

pub fn read_wav_info(path: &Path) -> Result<WavInfo, String> {
    let mut f = File::open(path).map_err(|e| format!("WAV 열기 실패 {}: {e}", path.display()))?;
    let len = f.metadata().map_err(|e| e.to_string())?.len();
    parse_wav_header(&mut f, len).map_err(|e| format!("{}: {e}", path.display()))
}

fn u16le(b: &[u8], i: usize) -> u16 {
    u16::from_le_bytes([b[i], b[i + 1]])
}
fn u32le(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])
}

pub fn parse_wav_header<R: Read + Seek>(r: &mut R, file_len: u64) -> Result<WavInfo, String> {
    let mut hdr = [0u8; 12];
    r.read_exact(&mut hdr).map_err(|_| "WAV 헤더가 너무 짧습니다".to_string())?;
    if &hdr[0..4] != b"RIFF" || &hdr[8..12] != b"WAVE" {
        return Err("RIFF/WAVE 형식이 아닙니다".into());
    }
    let mut pos = 12u64;
    let mut fmt: Option<(u16, u16, u32, u16)> = None;
    loop {
        let mut ch = [0u8; 8];
        if r.read_exact(&mut ch).is_err() {
            break;
        }
        pos += 8;
        let size = u32le(&ch, 4) as u64;
        match &ch[0..4] {
            b"fmt " => {
                if !(16..=1024).contains(&size) {
                    return Err(format!("fmt 청크 크기가 이상합니다({size})"));
                }
                let mut b = vec![0u8; size as usize];
                r.read_exact(&mut b).map_err(|_| "fmt 청크 읽기 실패".to_string())?;
                let mut tag = u16le(&b, 0);
                if tag == 0xFFFE && size >= 26 {
                    tag = u16le(&b, 24); // WAVE_FORMAT_EXTENSIBLE 하위 형식
                }
                fmt = Some((tag, u16le(&b, 2), u32le(&b, 4), u16le(&b, 14)));
                let skip = size & 1;
                if skip == 1 {
                    r.seek(SeekFrom::Current(1)).map_err(|e| e.to_string())?;
                }
                pos += size + skip;
            }
            b"data" => {
                let (tag, chans, rate, bits) = fmt.ok_or("data 청크 앞에 fmt 청크가 없습니다")?;
                if tag != 1 {
                    return Err(format!("정수 PCM WAV만 받습니다(format tag {tag})"));
                }
                if chans != 2 || rate != SAMPLE_RATE || bits != 16 {
                    return Err(format!(
                        "48kHz 스테레오 16-bit PCM WAV만 받습니다(현재 {rate}Hz · {chans}ch · {bits}bit)"
                    ));
                }
                let avail = file_len.saturating_sub(pos);
                let mut bytes = if size == 0xFFFF_FFFF || size > avail { avail } else { size };
                bytes -= bytes % 4;
                return Ok(WavInfo { data_offset: pos, data_bytes: bytes, total_samples: bytes / 4 });
            }
            _ => {
                let skip = size + (size & 1);
                r.seek(SeekFrom::Current(skip as i64)).map_err(|e| e.to_string())?;
                pos += skip;
            }
        }
    }
    Err("data 청크를 찾지 못했습니다".into())
}

/// 프레임별 BARS개 바 진폭(0~255). O(N) 단일 스트리밍 패스.
pub struct Waveform {
    pub frames: u64,
    pub data: Vec<u8>,
}

impl Waveform {
    pub fn bars(&self, f: u64) -> &[u8] {
        let f = f.min(self.frames.saturating_sub(1)) as usize;
        &self.data[f * BARS..(f + 1) * BARS]
    }
}

fn fill(r: &mut impl Read, buf: &mut [u8]) -> usize {
    let mut n = 0;
    while n < buf.len() {
        match r.read(&mut buf[n..]) {
            Ok(0) | Err(_) => break,
            Ok(k) => n += k,
        }
    }
    n
}

pub fn compute_waveform<R: Read>(reader: R, frames: u64) -> Waveform {
    let mut r = BufReader::with_capacity(1 << 20, reader);
    let mut buf = vec![0u8; SAMPLES_PER_FRAME * 4];
    let per_bar = SAMPLES_PER_FRAME / BARS;
    let mut smooth = [0f32; BARS];
    let mut data = Vec::with_capacity(frames as usize * BARS);
    for _ in 0..frames {
        let n = fill(&mut r, &mut buf);
        buf[n..].fill(0);
        for b in 0..BARS {
            let mut acc = 0f64;
            for s in 0..per_bar {
                let i = (b * per_bar + s) * 4;
                let l = i16::from_le_bytes([buf[i], buf[i + 1]]) as f64;
                let rr = i16::from_le_bytes([buf[i + 2], buf[i + 3]]) as f64;
                let m = (l + rr) * 0.5 / 32768.0;
                acc += m * m;
            }
            let rms = (acc / per_bar as f64).sqrt().max(1e-6);
            let db = 20.0 * rms.log10();
            let target = (((db + 50.0) / 44.0) as f32).clamp(0.0, 1.0);
            let k = if target > smooth[b] { 0.6 } else { 0.22 };
            smooth[b] += (target - smooth[b]) * k;
            data.push((smooth[b] * 255.0).round() as u8);
        }
    }
    Waveform { frames, data }
}

pub fn waveform_from_file(path: &Path, info: &WavInfo, frames: u64) -> Result<Waveform, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    f.seek(SeekFrom::Start(info.data_offset)).map_err(|e| e.to_string())?;
    Ok(compute_waveform(f.take(info.data_bytes), frames))
}

#[cfg(test)]
pub(crate) fn make_wav(rate: u32, chans: u16, bits: u16, tag: u16, samples: u32) -> Vec<u8> {
    let block = chans as u32 * bits as u32 / 8;
    let data = samples * block;
    let mut v = Vec::new();
    v.extend_from_slice(b"RIFF");
    v.extend_from_slice(&(36 + 12 + data).to_le_bytes());
    v.extend_from_slice(b"WAVE");
    v.extend_from_slice(b"LIST");
    v.extend_from_slice(&4u32.to_le_bytes());
    v.extend_from_slice(b"INFO");
    v.extend_from_slice(b"fmt ");
    v.extend_from_slice(&16u32.to_le_bytes());
    v.extend_from_slice(&tag.to_le_bytes());
    v.extend_from_slice(&chans.to_le_bytes());
    v.extend_from_slice(&rate.to_le_bytes());
    v.extend_from_slice(&(rate * block).to_le_bytes());
    v.extend_from_slice(&(block as u16).to_le_bytes());
    v.extend_from_slice(&bits.to_le_bytes());
    v.extend_from_slice(b"data");
    v.extend_from_slice(&data.to_le_bytes());
    for i in 0..samples {
        let s = ((i as f32 * 0.05).sin() * 12000.0) as i16;
        for _ in 0..chans {
            let bytes = (bits / 8) as usize;
            let le = s.to_le_bytes();
            for k in 0..bytes {
                v.push(if k < 2 { le[k] } else { 0 });
            }
        }
    }
    v
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn parse(v: Vec<u8>) -> Result<WavInfo, String> {
        let len = v.len() as u64;
        parse_wav_header(&mut Cursor::new(v), len)
    }

    #[test]
    fn frame_count_is_round_of_samples() {
        assert_eq!(frame_count(48_000 * 60), 1800);
        assert_eq!(frame_count(48_000 * 900), 27_000);
        assert_eq!(frame_count(48_000 * 2700), 81_000);
        assert_eq!(frame_count(1_599), 1); // 0.999 프레임 → 1
        assert_eq!(frame_count(799), 0); // 0.499 → 0
        assert_eq!(frame_count(800), 1); // 0.5 → 1 (반올림)
        assert_eq!(frame_count(48_000 * 60 + 2_399), 1801); // 1801.4993
        assert_eq!(frame_count(48_000 * 60 + 2_400), 1802); // 1801.5 → 1802
        assert_eq!(frame_count(98_400), 62); // 61.5 → 62 (부동소수점이면 61.49999… → 61)
        assert_eq!(frame_count(u64::MAX), ((u64::MAX as u128 + 800) / 1600) as u64);
    }

    #[test]
    fn reads_total_samples_from_header_and_skips_chunks() {
        let info = parse(make_wav(48_000, 2, 16, 1, 48_000 * 2 + 123)).unwrap();
        assert_eq!(info.total_samples, 96_123);
        assert_eq!(info.data_offset, 12 + 12 + 24 + 8);
        assert_eq!(frame_count(info.total_samples), 60);
    }

    #[test]
    fn rejects_wrong_formats() {
        assert!(parse(make_wav(44_100, 2, 16, 1, 100)).unwrap_err().contains("48kHz"));
        assert!(parse(make_wav(48_000, 1, 16, 1, 100)).unwrap_err().contains("48kHz"));
        assert!(parse(make_wav(48_000, 2, 24, 1, 100)).unwrap_err().contains("48kHz"));
        assert!(parse(make_wav(48_000, 2, 32, 3, 100)).unwrap_err().contains("PCM"));
        assert!(parse(b"RIFX\0\0\0\0WAVEfmt ".to_vec()).is_err());
        assert!(parse(vec![1, 2, 3]).is_err());
    }

    #[test]
    fn waveform_is_one_row_per_frame_and_silence_is_zero() {
        let silent = vec![0u8; SAMPLES_PER_FRAME * 4 * 3];
        let w = compute_waveform(Cursor::new(silent), 4); // 모자란 마지막 프레임은 0으로 채움
        assert_eq!(w.data.len(), 4 * BARS);
        assert!(w.data.iter().all(|&v| v == 0));
        let v = make_wav(48_000, 2, 16, 1, 1600 * 5);
        let info = parse(v.clone()).unwrap();
        let w = compute_waveform(Cursor::new(v[info.data_offset as usize..].to_vec()), 5);
        assert!(w.bars(4).iter().all(|&a| a > 100), "{:?}", w.bars(4));
    }
}
