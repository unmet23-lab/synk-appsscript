use serde_json::{json, Value};
use std::cmp::Ordering;
use std::error::Error;
use std::fs;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use windows::core::{HSTRING, PCWSTR};
use windows::Globalization::Language;
use windows::Graphics::Imaging::BitmapDecoder;
use windows::Media::Ocr::OcrEngine;
use windows::Storage::{FileAccessMode, StorageFile};
use windows::Win32::Globalization::{
    CompareStringEx, CSTR_EQUAL, CSTR_GREATER_THAN, CSTR_LESS_THAN, NORM_IGNORECASE,
};
use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_HIDDEN;
use windows::Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED};

fn include(path: &Path, metadata: fs::Metadata) -> bool {
    // PowerShell Get-ChildItem -File without -Force excludes hidden files.
    // .NET FileInfo.Extension also accepts an image named just ".png".
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let Some((_, ext)) = name.rsplit_once('.') else {
        return false;
    };
    !metadata.is_dir()
        && metadata.file_attributes() & FILE_ATTRIBUTE_HIDDEN.0 == 0
        && ["png", "jpg", "jpeg"]
            .iter()
            .any(|x| ext.eq_ignore_ascii_case(x))
}

fn images(dir: &Path) -> Result<Vec<PathBuf>, Box<dyn Error>> {
    let path = std::path::absolute(dir)?;
    let meta = fs::metadata(&path)?;
    if !meta.is_dir() {
        if meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN.0 != 0 {
            return Err("hidden OCR input file".into());
        }
        return Ok(if include(&path, meta) {
            vec![path]
        } else {
            vec![]
        });
    }
    let mut files = Vec::new();
    for entry in fs::read_dir(&path)? {
        let entry = entry?;
        let path = entry.path();
        if include(&path, entry.metadata()?) {
            let name: Vec<u16> = entry.file_name().encode_wide().collect();
            files.push((name, path));
        }
    }
    // Windows PowerShell 5.1 uses .NET Framework's current-culture string sort.
    files.sort_by(|(a, _), (b, _)| {
        match unsafe { CompareStringEx(PCWSTR::null(), NORM_IGNORECASE, a, b, None, None, None) } {
            CSTR_LESS_THAN => Ordering::Less,
            CSTR_GREATER_THAN => Ordering::Greater,
            CSTR_EQUAL => Ordering::Equal,
            _ => a.cmp(b),
        }
    });
    Ok(files.into_iter().map(|(_, path)| path).collect())
}

fn recognize(engine: &OcrEngine, path: &Path) -> Result<Value, Box<dyn Error>> {
    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str()))?.join()?;
    let stream = file.OpenAsync(FileAccessMode::Read)?.join()?;
    let decoder = BitmapDecoder::CreateAsync(&stream)?.join()?;
    let bitmap = decoder.GetSoftwareBitmapAsync()?.join()?;
    let result = engine.RecognizeAsync(&bitmap)?.join()?;
    let lines = result.Lines()?;
    let mut output = Vec::new();
    for i in 0..lines.Size()? {
        let line = lines.GetAt(i)?;
        let words = line.Words()?;
        let mut boxes = Vec::new();
        for j in 0..words.Size()? {
            let word = words.GetAt(j)?;
            let r = word.BoundingRect()?;
            // A PowerShell [int] cast rounds midpoint values to the even integer.
            boxes.push(json!({
                "t": word.Text()?.to_string(),
                "x": r.X.round_ties_even() as i32, "y": r.Y.round_ties_even() as i32,
                "w": r.Width.round_ties_even() as i32, "h": r.Height.round_ties_even() as i32,
            }));
        }
        output.push(json!({"text": line.Text()?.to_string(), "words": boxes}));
    }
    let image = json!({
        "name": path.file_name().ok_or("missing image name")?.to_string_lossy(),
        "width": bitmap.PixelWidth()?, "height": bitmap.PixelHeight()?, "lines": output,
    });
    bitmap.Close()?;
    stream.Close()?;
    Ok(image)
}

fn recognize_batch(files: &[PathBuf], tag: &str) -> Result<Vec<Value>, String> {
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|err| err.to_string())?;
    // Each worker owns an apartment, engine, bitmaps and streams.
    let result: Result<Vec<Value>, Box<dyn Error>> = (|| {
        let language = Language::CreateLanguage(&HSTRING::from(tag))?;
        let engine = OcrEngine::TryCreateFromLanguage(&language)?;
        files.iter().map(|path| recognize(&engine, path)).collect()
    })();
    unsafe { RoUninitialize() };
    result.map_err(|err| err.to_string())
}

pub fn run(input: Value) -> Result<Value, Box<dyn Error>> {
    let dir = input["dir"].as_str().ok_or("missing OCR folder")?;
    let tag = input
        .get("lang")
        .map_or(Some("ko"), Value::as_str)
        .ok_or("invalid OCR language")?;
    let files = images(Path::new(dir))?;
    if files.len() < 2 || std::thread::available_parallelism().map_or(1, |n| n.get()) == 1 {
        return Ok(Value::Array(recognize_batch(&files, tag)?));
    }
    let (left, right) = files.split_at(files.len().div_ceil(2));
    let output = std::thread::scope(|scope| -> Result<_, String> {
        let worker = scope.spawn(|| recognize_batch(right, tag));
        let mut images = recognize_batch(left, tag)?;
        images.extend(worker.join().map_err(|_| "OCR worker panicked")??);
        Ok(images)
    })?;
    Ok(Value::Array(output))
}
