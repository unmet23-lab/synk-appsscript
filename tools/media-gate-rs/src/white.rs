use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{Read, Seek, SeekFrom};
pub const W: usize = 540;
pub const H: usize = 960;
#[derive(Deserialize)]
struct Line {
    frame: u64,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

fn ratio(x: usize, n: usize) -> f64 {
    x as f64 / n.max(1) as f64
}
fn measure(gray: &[u8], line: &Line) -> Value {
    let x0 = (line.x0 * 0.5).floor() as usize;
    let y0 = (line.y0 * 0.5).floor() as usize;
    let x1 = W.min((line.x1 * 0.5).ceil() as usize);
    let y1 = H.min((line.y1 * 0.5).ceil() as usize);
    let w = x1.saturating_sub(x0);
    let h = y1.saturating_sub(y0);
    if w < 8 || h < 6 {
        return Value::Null;
    }
    let pixel = |x: usize, y: usize| gray[y * W + x];
    let mut bright = 0;
    let mut edges = 0;
    let mut panel = 0;
    for y in y0.saturating_sub(6)..(y1 + 6).min(H) {
        for x in x0.saturating_sub(6)..(x1 + 6).min(W) {
            let v = (pixel(x, y) >= 215) as usize;
            if (x0..x1).contains(&x) && (y0..y1).contains(&y) {
                bright += v
            } else {
                edges += 1;
                panel += v
            }
        }
    }
    let frac = ratio(bright, w * h);
    if !(0.05..=0.42).contains(&frac) {
        return json!({"frac":frac,"plain":false});
    }
    let panel = ratio(panel, edges);
    if panel > 0.6 {
        return json!({"frac":frac,"panel":panel,"plain":false});
    }
    let (mut ring, mut dark, mut n, mut sum, mut sq) = (0, 0, 0, 0., 0.);
    for y in y0..y1 {
        for x in x0..x1 {
            let v = pixel(x, y);
            if v >= 215 {
                continue;
            }
            let near = (y.saturating_sub(2).max(y0)..(y + 3).min(y1)).any(|j| {
                (x.saturating_sub(2).max(x0)..(x + 3).min(x1)).any(|i| pixel(i, j) >= 215)
            });
            if near {
                ring += 1;
                dark += (v < 80) as usize
            } else {
                n += 1;
                sum += v as f64;
                sq += (v as f64) * (v as f64)
            }
        }
    }
    let rd = ratio(dark, ring);
    let m = sum / n.max(1) as f64;
    let std = (sq / n.max(1) as f64 - m * m).max(0.0).sqrt();
    json!({"frac":frac,"panel":panel,"ringDark":rd,"bgMean":m,"bgStd":std,"plain":n>=20 && rd<0.5 && (25.0..60.0).contains(&std)})
}

// OCR chooses the middle of each steady run only after seeing the last JPEG.
// Seek in the lossless gray sidecar from that decode, never re-decode the MP4.
pub fn query(path: &std::path::Path) -> Result<Value, String> {
    let lines: Vec<Line> =
        serde_json::from_reader(std::io::stdin().lock()).map_err(|e| e.to_string())?;
    let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let count = f.metadata().map_err(|e| e.to_string())?.len() / (W * H) as u64;
    let mut buf = vec![0; W * H];
    let mut last = None;
    let mut out = vec![];
    for l in lines {
        if l.frame >= count {
            out.push(Value::Null);
            continue;
        }
        if last != Some(l.frame) {
            f.seek(SeekFrom::Start(l.frame * (W * H) as u64))
                .and_then(|_| f.read_exact(&mut buf))
                .map_err(|e| e.to_string())?;
            last = Some(l.frame)
        }
        out.push(measure(&buf, &l))
    }
    Ok(json!({"engine":"rust","results":out}))
}
