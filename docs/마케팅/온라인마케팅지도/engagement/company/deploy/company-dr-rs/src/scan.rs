mod count;
mod values;
mod wal;

use crate::regular;
use count::Count;
use serde::Serialize;
use serde_json::Value;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use values::Values;
use wal::Wal;

const CHUNK: usize = 4 << 20;
fn lock_page(page: usize) -> u32 {
    0x4000_0000 / page as u32 + 1
}
fn invalid() -> io::Error {
    io::ErrorKind::InvalidData.into()
}
fn be16(data: &[u8], off: usize) -> usize {
    u16::from_be_bytes(data[off..off + 2].try_into().unwrap()) as usize
}
fn be32(data: &[u8], off: usize) -> u32 {
    u32::from_be_bytes(data[off..off + 4].try_into().unwrap())
}
fn page_size(n: usize) -> bool {
    (512..=65536).contains(&n) && n.is_power_of_two()
}

// One disk word per indexed page. WAL offsets are 8-byte aligned. The two
// low bits denote free leaf (1) or trunk (2). No DB-sized bitmap in RAM.
struct Index {
    file: File,
    end: u64,
}
impl Index {
    fn new() -> io::Result<Self> {
        Ok(Self {
            file: tempfile::tempfile()?,
            end: 0,
        })
    }
    fn set(&mut self, n: u32, word: u64) -> io::Result<()> {
        let at = (n as u64 - 1) * 8;
        self.file.seek(SeekFrom::Start(at))?;
        self.file.write_all(&word.to_le_bytes())?;
        self.end = self.end.max(at + 8);
        Ok(())
    }
    fn read(&mut self, n: u32, bytes: &mut [u8]) -> io::Result<()> {
        let at = (n as u64 - 1) * 8;
        let len = self.end.saturating_sub(at).min(bytes.len() as u64) as usize;
        if len != 0 {
            self.file.seek(SeekFrom::Start(at))?;
            self.file.read_exact(&mut bytes[..len])?;
        }
        bytes[len..].fill(0);
        Ok(())
    }
    fn get(&mut self, n: u32) -> io::Result<u64> {
        let mut buf = [0; 8];
        self.read(n, &mut buf)?;
        Ok(u64::from_le_bytes(buf))
    }
    fn mark(&mut self, n: u32, kind: u64) -> io::Result<()> {
        let offset = self.get(n)?;
        if offset & 3 != 0 {
            return Err(invalid());
        }
        self.set(n, offset | kind)
    }
}

struct Pages {
    db: File,
    wal: Option<File>,
    index: Index,
    page: usize,
    usable: usize,
}

impl Pages {
    fn overlay(&mut self, offset: u64, buf: &mut [u8]) -> io::Result<()> {
        let f = self.wal.as_mut().ok_or_else(invalid)?;
        f.seek(SeekFrom::Start(offset))?;
        f.read_exact(buf)
    }
    fn read(&mut self, n: u32, buf: &mut [u8]) -> io::Result<()> {
        let offset = self.index.get(n)? & !3;
        if offset != 0 {
            return self.overlay(offset, buf);
        }
        self.db
            .seek(SeekFrom::Start((n as u64 - 1) * self.page as u64))?;
        self.db.read_exact(buf)
    }

    fn mark_free(&mut self, report: &mut Report) -> io::Result<()> {
        let mut buf = vec![0; self.page];
        self.read(1, &mut buf)?;
        let mut trunk = be32(&buf, 32);
        while trunk != 0 {
            if trunk > report.pages {
                return Err(invalid());
            }
            self.index.mark(trunk, 2)?;
            report.free_trunks += 1;
            self.read(trunk, &mut buf)?;
            let leaves = be32(&buf, 4) as usize;
            if leaves > (self.page - 8) / 4 {
                return Err(invalid());
            }
            for k in 0..leaves {
                let leaf = be32(&buf, 8 + 4 * k);
                if leaf == 0 || leaf > report.pages {
                    return Err(invalid());
                }
                self.index.mark(leaf, 1)?;
                report.free_leaves += 1;
            }
            trunk = be32(&buf, 0);
        }
        report.free_pages = report.free_trunks + report.free_leaves;
        Ok(())
    }

    fn walk(&mut self, report: &mut Report, values: &mut Values, length: u64) -> io::Result<()> {
        self.mark_free(report)?;
        self.db.rewind()?;
        let mut chunk = vec![0; CHUNK];
        let mut offsets = vec![0; CHUNK / self.page * 8];
        let mut replacement = vec![0; self.page];
        let locked = lock_page(self.page);
        let stride = (self.usable / 5 + 1) as u32;
        let mut ptrmap = Vec::new();
        let mut auto_vacuum = false;
        let end = length.max(report.pages as u64 * self.page as u64);
        for at in (0..end).step_by(CHUNK) {
            let bytes = (end - at).min(CHUNK as u64) as usize;
            let db_len = length.saturating_sub(at).min(CHUNK as u64) as usize;
            self.db.read_exact(&mut chunk[..db_len])?;
            let first = (at / self.page as u64 + 1) as u32;
            self.index.read(first, &mut offsets)?;
            for (i, raw) in chunk[..bytes].chunks(self.page).enumerate() {
                let n = first + i as u32;
                let present = db_len.saturating_sub(i * self.page).min(self.page);
                if present != 0 {
                    report
                        .db_file
                        .add(&raw[..present], n, self.usable, values)?;
                }
                if n > report.pages {
                    continue;
                }
                let entry = u64::from_le_bytes(offsets[i * 8..i * 8 + 8].try_into().unwrap());
                let offset = entry & !3;
                // sqlite3_serialize leaves the pending-byte page zero-filled.
                // Still audit its physical bytes above, just as for other pages.
                let page = if n == locked {
                    replacement.fill(0);
                    &replacement[..]
                } else if offset != 0 {
                    self.overlay(offset, &mut replacement)?;
                    &replacement[..]
                } else {
                    if present != self.page {
                        return Err(invalid());
                    }
                    raw
                };
                report.logical.add(page, n, self.usable, values)?;
                // In auto-vacuum databases each pointer map describes the
                // following pages. Types 3 and 4 are overflow, not B-trees.
                let mut skip_btree = n == locked;
                if n == 1 {
                    auto_vacuum = be32(page, 52) != 0;
                } else if auto_vacuum && n != locked {
                    let base = n - (n - 2) % stride;
                    let map = base + u32::from(base == locked);
                    if n == map {
                        ptrmap.clear();
                        ptrmap.extend_from_slice(page);
                        skip_btree = true;
                    } else {
                        skip_btree = matches!(ptrmap.get(5 * (n - map - 1) as usize), Some(3 | 4));
                    }
                }
                match entry & 3 {
                    1 => report.freelist.gap(page, values)?,
                    2 => {
                        let start = 8 + be32(page, 4) as usize * 4;
                        report
                            .freelist
                            .gap(page.get(start..).ok_or_else(invalid)?, values)?;
                    }
                    0 if !skip_btree => report.btree(page, n, values)?,
                    _ => (),
                }
            }
        }
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Report {
    page_size: usize,
    pages: u32,
    free_pages: u32,
    free_trunks: u32,
    free_leaves: u32,
    fragment_bytes: u64,
    freeblock_bytes: u64,
    unused_bytes: u64,
    freelist: Count,
    in_page: Count,
    logical: Count,
    db_file: Count,
    #[serde(flatten)]
    wal: Wal,
}

impl Report {
    fn btree(&mut self, data: &[u8], number: u32, values: &mut Values) -> io::Result<()> {
        let h = if number == 1 { 100 } else { 0 };
        let head = match data[h] {
            2 | 5 => 12,
            10 | 13 => 8,
            _ => return Ok(()),
        };
        let mut block = be16(data, h + 1);
        let start = h + head + 2 * be16(data, h + 3);
        let mut end = be16(data, h + 5);
        if end == 0 && data.len() == 65536 {
            end = 65536;
        }
        if end < start || end > data.len() {
            return Ok(());
        }
        self.fragment_bytes += data[h + 7] as u64;
        if start < end {
            let gap = &data[start..end];
            self.in_page.gap(gap, values)?;
            self.unused_bytes += gap.len() as u64;
        }
        for _ in 0..1000 {
            if block == 0 || block + 4 > data.len() {
                break;
            }
            let len = be16(data, block + 2);
            if len > 4 && block + len <= data.len() {
                self.in_page.gap(&data[block + 4..block + len], values)?;
                self.freeblock_bytes += (len - 4) as u64;
            }
            block = be16(data, block);
        }
        Ok(())
    }
}

pub fn scan(args: &[String]) -> io::Result<Value> {
    let path = args.first().ok_or_else(invalid)?;
    let mut sidecar = format!("{path}-wal");
    let mut values = Values::new()?;
    let mut opts = args[1..].iter();
    while let Some(opt) = opts.next() {
        match opt.as_str() {
            "--live" => values.load(io::stdin().lock())?,
            "--wal" => sidecar = opts.next().ok_or_else(invalid)?.clone(),
            _ => return Err(invalid()),
        }
    }
    let mut db = regular(Path::new(path))?;
    let len = db.metadata()?.len();
    let mut header = [0; 100];
    db.read_exact(&mut header)?;
    let page = match be16(&header, 16) {
        1 => 65536,
        n => n,
    };
    if &header[..16] != b"SQLite format 3\0"
        || !page_size(page)
        || page - (header[20] as usize) < 480
    {
        return Err(invalid());
    }
    let usable = page - header[20] as usize;
    let mut wal = Wal::new();
    let mut side = match regular(Path::new(&sidecar)) {
        Ok(file) => Some(file),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(e),
    };
    let index = if let Some(f) = side.as_mut() {
        wal.read(f, usable, page, &mut values)?
    } else {
        Index::new()?
    };
    let full = len / page as u64;
    let pages = if wal.pages != 0 {
        wal.pages
    } else if be32(&header, 28) != 0 && be32(&header, 24) == be32(&header, 92) {
        be32(&header, 28)
    } else {
        u32::try_from(full).map_err(|_| invalid())?
    };
    if pages == 0
        || pages as u64
            > full
                + wal.committed_frames
                + u64::from(wal.pages > lock_page(page) && full < u64::from(lock_page(page)))
        || len.div_ceil(page as u64) > u32::MAX as u64
    {
        return Err(invalid());
    }
    let mut report = Report {
        page_size: page,
        pages,
        free_pages: 0,
        free_trunks: 0,
        free_leaves: 0,
        fragment_bytes: 0,
        freeblock_bytes: 0,
        unused_bytes: 0,
        freelist: Count::new(0),
        in_page: Count::new(1),
        logical: Count::new(2),
        db_file: Count::new(3),
        wal,
    };
    Pages {
        db,
        wal: side,
        index,
        page,
        usable,
    }
    .walk(&mut report, &mut values, len)?;
    Ok(serde_json::to_value(report)?)
}
