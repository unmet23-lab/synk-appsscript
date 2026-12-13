use super::*;
use flate2::bufread::GzDecoder;
use std::io::{self, BufRead, BufReader};
use tar::{Header, PaxExtensions};

pub(super) struct Hashed<'a>(pub &'a mut File, pub &'a mut Sha256);

impl Read for Hashed<'_> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.0.read(buf)?;
        self.1.update(&buf[..n]);
        Ok(n)
    }
}

// GzipFile also accepts zero padding between gzip members.
struct Gzip<R: BufRead>(Option<GzDecoder<R>>);
impl<R: BufRead> Read for Gzip<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if buf.is_empty() {
            return Ok(0);
        }
        while let Some(decoder) = self.0.as_mut() {
            let n = decoder.read(buf)?;
            if n > 0 {
                return Ok(n);
            }
            let mut input = self.0.take().unwrap().into_inner();
            loop {
                let rest = input.fill_buf()?;
                if rest.is_empty() {
                    return Ok(0);
                }
                if rest[0] != 0 {
                    break;
                }
                let zeros = rest.iter().take_while(|&&v| v == 0).count();
                input.consume(zeros);
            }
            self.0 = Some(GzDecoder::new(input));
        }
        Ok(0)
    }
}

#[derive(Default)]
struct Overrides {
    path: Option<String>,
    size: Option<u64>,
}

impl Overrides {
    fn extend(&mut self, kind: u8, body: &[u8]) -> Result<()> {
        if kind == b'L' {
            let raw = body.strip_suffix(&[0]).unwrap_or(body);
            self.path = Some(std::str::from_utf8(raw).map_err(|_| BAD)?.to_owned());
        } else {
            ensure(
                body.ends_with(b"\n")
                    && !body.starts_with(b"\n")
                    && !body.windows(2).any(|w| w == b"\n\n"),
                BAD,
            )?;
            for item in PaxExtensions::new(body) {
                let field = item.map_err(|_| BAD)?;
                let key = field.key().map_err(|_| BAD)?;
                ensure(!key.starts_with("GNU.sparse."), "LINK_OR_SPECIAL_FILE")?;
                match key {
                    "path" => {
                        ensure(kind != b'g', BAD)?;
                        self.path = Some(field.value().map_err(|_| BAD)?.to_owned());
                    }
                    "size" => {
                        ensure(kind != b'g', BAD)?;
                        self.size = Some(
                            field
                                .value()
                                .map_err(|_| BAD)?
                                .parse()
                                .map_err(|_| "INVALID_MEMBER_SIZE")?,
                        );
                    }
                    _ => {}
                }
            }
        }
        Ok(())
    }
}

// Read the raw tar header before any extension can allocate from its declared
// length. PAX "size" is authoritative for files above the ustar octal limit.
pub(super) fn parse(input: impl Read) -> Result<Archive> {
    let input = BufReader::with_capacity(256 << 10, input);
    let mut reader = BufReader::with_capacity(256 << 10, Gzip(Some(GzDecoder::new(input))));
    let mut out = Archive::default();
    let mut block = vec![0; 1 << 20];
    let mut total = 0u64;
    let mut extra = None;
    let mut extensions = 0;
    let mut path_bytes = 0;
    let mut header = [0u8; 512];
    loop {
        reader.read_exact(&mut header).map_err(|_| BAD)?;
        if header.iter().all(|&v| v == 0) {
            ensure(extra.is_none(), BAD)?;
            // Verify the gzip CRC/trailer, with bounded trailing tar padding.
            let n = io::copy(&mut reader.take(META + 1), &mut io::sink()).map_err(|_| BAD)?;
            ensure(n <= META, EXCEEDED)?;
            break;
        }
        let h = Header::from_byte_slice(&header);
        let checksum = header[..148]
            .iter()
            .chain(&header[156..])
            .map(|c| *c as u32)
            .sum::<u32>()
            + 8 * 32;
        ensure(h.cksum().ok() == Some(checksum), BAD)?;
        let kind = header[156];
        // Reject negative GNU sizes and values with nonzero high bytes
        // before tar's u64 conversion discards the high part of a base-256 field.
        if header[124] & 0x80 != 0 {
            ensure(header[124] == 0x80, "INVALID_MEMBER_SIZE")?;
            ensure(header[125..128] == [0, 0, 0], EXCEEDED)?;
        }
        let mut size = h.entry_size().map_err(|_| "INVALID_MEMBER_SIZE")?;
        if matches!(kind, b'L' | b'x' | b'g' | b'X') {
            extensions += 1;
            ensure(size <= META && extensions <= MAX_FILES + 1, EXCEEDED)?;
            ensure(extra.is_none(), BAD)?;
            let mut buf = vec![0; size as usize];
            reader.read_exact(&mut buf).map_err(|_| BAD)?;
            let mut update = Overrides::default();
            update.extend(kind, &buf)?;
            if kind != b'g' {
                extra = Some(update);
            }
        } else {
            let change = extra.take().unwrap_or_default();
            size = change.size.unwrap_or(size);
            let path = h.path_bytes();
            let mut name = match change.path {
                Some(path) => path,
                None => std::str::from_utf8(&path).map_err(|_| BAD)?.to_owned(),
            };
            let dir = kind == b'5';
            if dir {
                name.truncate(name.trim_end_matches('/').len());
            }
            safe(&name)?;
            // Valid file paths already fit the 8 MiB recovery manifest.
            // Bound retained directory names as well, even on a bogus archive.
            path_bytes += name.len() as u64;
            ensure(path_bytes <= 4 * META, EXCEEDED)?;
            ensure(!out.members.contains_key(&name), "DUPLICATE_ARCHIVE_PATH")?;
            ensure(
                dir || matches!(kind, 0 | b'0' | b'7'),
                "LINK_OR_SPECIAL_FILE",
            )?;
            ensure(
                out.members.len() < MAX_FILES && size <= LIMIT - total,
                EXCEEDED,
            )?;
            total += size;
            ensure(!dir || size == 0, "INVALID_MEMBER_SIZE")?;
            let keep = size <= META
                && !dir
                && (name == MANIFEST
                    || name.ends_with("/release-manifest.json")
                    || ha::needed(&name));
            let mut bytes = Vec::new();
            let mut hash = Sha256::new();
            let mut left = size;
            while left > 0 {
                let buf = &mut block[..left.min(1 << 20) as usize];
                reader.read_exact(buf).map_err(|_| BAD)?;
                hash.update(&*buf);
                if keep {
                    bytes.extend_from_slice(buf);
                }
                left -= buf.len() as u64;
            }
            if keep {
                out.keep(&name, bytes)?;
            }
            if !dir && name != MANIFEST {
                out.order.push(name.clone());
            }
            out.members.insert(
                name,
                Member {
                    dir,
                    size,
                    digest: format!("{:x}", hash.finalize()),
                },
            );
        }
        reader
            .read_exact(&mut block[..((512 - size % 512) % 512) as usize])
            .map_err(|_| BAD)?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{Compression, write::GzEncoder};
    fn gzip(data: &[u8]) -> Vec<u8> {
        let mut w = GzEncoder::new(Vec::new(), Compression::fast());
        w.write_all(data).unwrap();
        w.finish().unwrap()
    }
    #[test]
    fn concatenated_and_bad_trailer() {
        let mut data = gzip(&[0; 123]);
        data.extend([0; 64]);
        data.extend(gzip(&[0; 901]));
        assert!(parse(&data[..]).is_ok());
        data.pop();
        assert!(parse(&data[..]).is_err());
    }
    #[test]
    fn limit_before_payload() {
        let mut header = Header::new_gnu();
        header.set_path("safe").unwrap();
        header.set_size(LIMIT + 1);
        header.set_cksum();
        assert_eq!(parse(&gzip(header.as_bytes())[..]).err(), Some(EXCEEDED));
    }
}
