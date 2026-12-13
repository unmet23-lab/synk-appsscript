use super::{CHUNK, Count, Index, Values, be32, page_size};
use serde::Serialize;
use std::fs::File;
use std::io::{self, BufReader, BufWriter, Read, Seek, SeekFrom, Write};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wal {
    wal_file: Count,
    wal_torn: Count,
    valid_frames: u64,
    valid_marked_frames: u64,
    valid_payload_frames: u64,
    valid_draft_frames: u64,
    pub committed_frames: u64,
    #[serde(skip)]
    pub pages: u32,
}

fn checksum(bytes: &[u8], big: bool, (mut a, mut b): (u32, u32)) -> (u32, u32) {
    let word = if big {
        u32::from_be_bytes
    } else {
        u32::from_le_bytes
    };
    for pair in bytes.as_chunks::<8>().0 {
        a = a
            .wrapping_add(word(pair[..4].try_into().unwrap()))
            .wrapping_add(b);
        b = b
            .wrapping_add(word(pair[4..].try_into().unwrap()))
            .wrapping_add(a);
    }
    (a, b)
}

impl Wal {
    pub fn new() -> Self {
        Self {
            wal_file: Count::new(4),
            wal_torn: Count::new(5),
            valid_frames: 0,
            valid_marked_frames: 0,
            valid_payload_frames: 0,
            valid_draft_frames: 0,
            committed_frames: 0,
            pages: 0,
        }
    }

    pub fn read(
        &mut self,
        file: &mut File,
        usable: usize,
        page: usize,
        values: &mut Values,
    ) -> io::Result<Index> {
        let mut length = file.metadata()?.len();
        let mut input = BufReader::with_capacity(CHUNK, file);
        let mut header = [0; 32];
        if length >= 32 {
            input.read_exact(&mut header)?;
        }
        let magic = be32(&header, 0);
        let unit = be32(&header, 8) as usize;
        if !matches!(magic, 0x377f0682 | 0x377f0683) || !page_size(unit) {
            if length != 0 {
                input.rewind()?;
                self.wal_file.opaque(input, length, values)?;
            }
            return Index::new();
        }
        let big = magic == 0x377f0683;
        let mut sum = checksum(&header[..24], big, (0, 0));
        let mut valid = unit == page && sum == (be32(&header, 24), be32(&header, 28));
        let mut log = BufWriter::new(tempfile::tempfile()?);
        let mut frame = vec![0; unit + 24];
        length -= 32;
        while length >= frame.len() as u64 {
            input.read_exact(&mut frame)?;
            length -= frame.len() as u64;
            let number = be32(&frame, 0);
            let img = &frame[24..];
            let count = &mut self.wal_file;
            let before = (
                count.marked_regions,
                count.payload_regions,
                count.draft_regions,
            );
            // Even stale, aborted and bad-checksum frames can hold residue.
            count.add(img, number, usable, values)?;
            if valid {
                sum = checksum(img, big, checksum(&frame[..8], big, sum));
                valid = number > 0
                    && header[16..24] == frame[8..16]
                    && sum == (be32(&frame, 16), be32(&frame, 20));
                if valid {
                    self.valid_frames += 1;
                    self.valid_marked_frames += count.marked_regions - before.0;
                    self.valid_payload_frames += count.payload_regions - before.1;
                    self.valid_draft_frames += count.draft_regions - before.2;
                    log.write_all(&number.to_le_bytes())?;
                    let pages = be32(&frame, 4);
                    if pages != 0 {
                        self.pages = pages;
                        self.committed_frames = self.valid_frames;
                    }
                }
            }
        }
        if length != 0 {
            let tail = &mut frame[..length as usize];
            input.read_exact(tail)?;
            self.wal_torn.gap(tail, values)?;
        }
        // Keep only the last committed version of each page. Replaying four
        // bytes per frame avoids keeping an entire uncommitted transaction.
        let mut index = Index::new()?;
        if self.pages > 0 {
            let mut log = log.into_inner()?;
            log.seek(SeekFrom::Start(0))?;
            let mut log = BufReader::new(log);
            for k in 0..self.committed_frames {
                let mut number = [0; 4];
                log.read_exact(&mut number)?;
                let n = u32::from_le_bytes(number);
                if n <= self.pages {
                    index.set(n, 56 + k * (unit + 24) as u64)?;
                }
            }
        }
        Ok(index)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn salts_checksum_byte_orders_and_torn_tail() {
        for big in [false, true] {
            let mut file = tempfile::tempfile().unwrap();
            let mut header = [0; 32];
            header[..4].copy_from_slice(&(0x377f0682u32 + big as u32).to_be_bytes());
            header[8..12].copy_from_slice(&512u32.to_be_bytes());
            let mut sum = checksum(&header[..24], big, (0, 0));
            header[24..28].copy_from_slice(&sum.0.to_be_bytes());
            header[28..].copy_from_slice(&sum.1.to_be_bytes());
            file.write_all(&header).unwrap();
            for i in 0..4 {
                let mut f = [0; 536];
                f[3] = 1;
                f[7] = (i == 0) as u8;
                f[8] = (i == 2) as u8;
                f[50..61].copy_from_slice(b"\"payload\":\"");
                sum = checksum(&f[24..], big, checksum(&f[..8], big, sum));
                f[16..20].copy_from_slice(&sum.0.to_be_bytes());
                f[20..24].copy_from_slice(&sum.1.to_be_bytes());
                file.write_all(&f).unwrap();
            }
            file.write_all(b"\"replyDraft\":\"").unwrap();
            file.rewind().unwrap();
            let mut wal = Wal::new();
            let mut index = wal
                .read(&mut file, 512, 512, &mut Values::new().unwrap())
                .unwrap();
            assert_eq!(
                (
                    wal.valid_frames,
                    wal.committed_frames,
                    wal.valid_payload_frames
                ),
                (2, 1, 2)
            );
            assert_eq!((wal.wal_file.regions, wal.wal_torn.marked_regions), (4, 1));
            assert_eq!(index.get(1).unwrap(), 56);
        }
    }
}
