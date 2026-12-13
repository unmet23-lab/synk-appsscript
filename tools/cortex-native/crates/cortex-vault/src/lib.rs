//! SYNK-ENC-1 operates on opaque bytes. Compression and SYNK-KEY-1
//! passphrase handling remain upstream. Keys never appear on the command line.
mod scan;

use aes::{
    cipher::{BlockEncrypt, KeyInit, KeyIvInit, StreamCipher},
    Aes256,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use chrono::{SecondsFormat, Utc};
use cortex_core::{Deadline, RequestFrame};
use ghash::{universal_hash::UniversalHash, GHash};
use md5::Md5;
use rand::{rngs::OsRng, RngCore};
use rsa::{
    pkcs8::{DecodePrivateKey, DecodePublicKey, EncodePublicKey},
    traits::PublicKeyParts,
    Oaep, RsaPrivateKey, RsaPublicKey,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader, Read, Write},
    path::Path,
    sync::mpsc::sync_channel,
    thread,
};
use subtle::ConstantTimeEq;

const MAGIC: &[u8] = b"SYNK-ENC-1\n";
const ALG: &str = "RSA-OAEP-256+AES-256-GCM";
const HEAD_MAX: usize = 8192;
const BLOCK: usize = 1 << 20;
const MAX_BODY: u64 = (1 << 36) - 32;
const INVALID: &str = "VAULT_INVALID_INPUT";
const AUTH: &str = "VAULT_AUTH_FAILED";
const IO: &str = "VAULT_IO_FAILED";

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Header {
    alg: String,
    key_id: String,
    wrapped_key: String,
    iv: String,
    name: String,
    at: String,
}

fn key_id(public: &RsaPublicKey) -> Result<String, String> {
    if !matches!(public.size(), 256 | 384 | 512) {
        return Err(INVALID.into());
    }
    let der = public.to_public_key_der().map_err(|_| INVALID)?;
    Ok(format!("{:x}", Sha256::digest(der.as_bytes()))[..16].to_owned())
}

struct Gcm {
    ctr: ctr::Ctr32BE<Aes256>,
    hash: GHash,
    mask: [u8; 16],
    bytes: u64,
}

impl Gcm {
    fn new(key: &[u8; 32], iv: &[u8; 12]) -> Self {
        let aes = Aes256::new(key.into());
        let mut h = [0; 16];
        aes.encrypt_block((&mut h).into());
        let mut counter = [0; 16];
        counter[..12].copy_from_slice(iv);
        counter[15] = 1;
        let mut mask = counter;
        aes.encrypt_block((&mut mask).into());
        counter[15] = 2;
        Self {
            ctr: ctr::Ctr32BE::new(key.into(), (&counter).into()),
            hash: GHash::new((&h).into()),
            mask,
            bytes: 0,
        }
    }

    // The caller fills every non-final buffer to a multiple of 16. Only
    // ciphertext enters GHASH. The legacy envelope uses no associated data.
    fn apply(&mut self, buf: &mut [u8], decrypt: bool) -> Result<(), String> {
        self.bytes += buf.len() as u64;
        if self.bytes > MAX_BODY {
            return Err(INVALID.into());
        }
        if decrypt {
            self.hash.update_padded(buf);
        }
        self.ctr.try_apply_keystream(buf).map_err(|_| INVALID)?;
        if !decrypt {
            self.hash.update_padded(buf);
        }
        Ok(())
    }

    fn tag(mut self) -> [u8; 16] {
        let mut lengths = [0; 16];
        lengths[8..].copy_from_slice(&(self.bytes * 8).to_be_bytes());
        self.hash.update(&[lengths.into()]);
        for (out, mac) in self.mask.iter_mut().zip(self.hash.finalize()) {
            *out ^= mac;
        }
        self.mask
    }
}

// Explicit end frame prevents a broken producer pipe from committing a prefix.
struct Frames<R> {
    input: R,
    remaining: usize,
    done: bool,
}

impl<R: Read> Read for Frames<R> {
    fn read(&mut self, dst: &mut [u8]) -> io::Result<usize> {
        if self.done || dst.is_empty() {
            return Ok(0);
        }
        if self.remaining == 0 {
            let mut len = [0; 4];
            self.input.read_exact(&mut len)?;
            self.remaining = u32::from_be_bytes(len) as usize;
            if self.remaining == 0 {
                if self.input.read(&mut [0])? != 0 {
                    return Err(io::ErrorKind::InvalidData.into());
                }
                self.done = true;
                return Ok(0);
            }
        }
        let n = dst.len().min(self.remaining);
        self.input.read_exact(&mut dst[..n])?;
        self.remaining -= n;
        Ok(n)
    }
}

fn field<'a>(p: &'a Value, k: &str) -> Result<&'a str, String> {
    p[k].as_str().ok_or_else(|| INVALID.into())
}

fn output(
    p: &Value,
    write: impl FnOnce(&mut File) -> Result<Value, String>,
) -> Result<Value, String> {
    let path = Path::new(field(p, "outPath")?);
    let dir = path.parent().ok_or(INVALID)?;
    fs::create_dir_all(dir).map_err(|_| IO)?;
    // Exclusive creation, mode 0600 on Unix, unlink on every error.
    let mut part = tempfile::Builder::new()
        .suffix(".part")
        .tempfile_in(dir)
        .map_err(|_| IO)?;
    let result = write(part.as_file_mut())?;
    part.persist(path).map_err(|_| IO)?;
    Ok(result)
}

// Bound the producer/consumer queue even on a fast SSD. SHA-256 runs
// alongside MD5 and the optional cipher, without a second file pass.
fn process(
    mut src: impl Read,
    deadline: Deadline,
    mut transform: impl FnMut(&mut [u8]) -> Result<(), String>,
    mut consume: impl FnMut(&mut [u8]) -> Result<(), String>,
) -> Result<Value, String> {
    thread::scope(|scope| {
        let (tx, rx) = sync_channel::<Vec<u8>>(2);
        let sha = scope.spawn(move || {
            let mut digest = Sha256::new();
            for chunk in rx {
                digest.update(chunk);
            }
            format!("{:x}", digest.finalize())
        });
        let mut buf = vec![0; BLOCK];
        let mut md5 = Md5::new();
        let mut bytes = 0u64;
        loop {
            deadline.check()?;
            let mut n = 0;
            while n < BLOCK {
                match src.read(&mut buf[n..]) {
                    Ok(0) => break,
                    Ok(count) => n += count,
                    Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                    Err(_) => return Err(IO.into()),
                }
            }
            let data = &mut buf[..n];
            transform(data)?;
            tx.send(data.to_vec()).map_err(|_| IO)?;
            md5.update(&*data);
            bytes += n as u64;
            consume(data)?;
            if n < BLOCK {
                break;
            }
        }
        drop(tx);
        let md5 = md5.finalize();
        Ok(
            json!({"bytes":bytes,"md5":format!("{md5:x}"),"md5b64":B64.encode(md5),
            "sha256":sha.join().map_err(|_| IO)?}),
        )
    })
}

fn encrypt(p: &Value, src: impl Read, deadline: Deadline) -> Result<Value, String> {
    let public = RsaPublicKey::from_public_key_pem(field(p, "pubPem")?).map_err(|_| INVALID)?;
    let mut key = [0; 32];
    let mut iv = [0; 12];
    OsRng.fill_bytes(&mut key);
    OsRng.fill_bytes(&mut iv);
    let wrapped = public
        .encrypt(&mut OsRng, Oaep::new::<Sha256>(), &key)
        .map_err(|_| INVALID)?;
    let head = Header {
        alg: ALG.into(),
        key_id: key_id(&public)?,
        wrapped_key: B64.encode(wrapped),
        iv: B64.encode(iv),
        name: field(p, "name")?.into(),
        at: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
    };
    let mut prefix = MAGIC.to_vec();
    serde_json::to_writer(&mut prefix, &head).map_err(|_| INVALID)?;
    prefix.push(b'\n');
    if prefix.len() > HEAD_MAX {
        return Err(INVALID.into());
    }
    output(p, |out| {
        let mut cipher = Gcm::new(&key, &iv);
        let mut encrypted = Md5::new();
        let mut write = |b: &[u8]| {
            encrypted.update(b);
            out.write_all(b).map_err(|_| IO.to_string())
        };
        write(&prefix)?;
        let mut info = process(
            src,
            deadline,
            |_| Ok(()),
            |b| {
                cipher.apply(b, false)?;
                write(b)
            },
        )?;
        write(&cipher.tag())?;
        info["keyId"] = json!(head.key_id);
        info["encryptedMd5"] = json!(format!("{:x}", encrypted.finalize()));
        Ok(info)
    })
}

fn decrypt(p: &Value, deadline: Deadline) -> Result<Value, String> {
    let file = File::open(field(p, "inPath")?).map_err(|_| IO)?;
    let size = file.metadata().map_err(|_| IO)?.len();
    let mut src = BufReader::new(file);
    let mut magic = [0; MAGIC.len()];
    src.read_exact(&mut magic).map_err(|_| INVALID)?;
    if magic != MAGIC {
        return Err(INVALID.into());
    }
    let mut line = Vec::new();
    (&mut src)
        .take((HEAD_MAX - MAGIC.len()) as u64)
        .read_until(b'\n', &mut line)
        .map_err(|_| IO)?;
    if line.last() != Some(&b'\n') {
        return Err(INVALID.into());
    }
    let len = size
        .checked_sub((MAGIC.len() + line.len() + 16) as u64)
        .ok_or(INVALID)?;
    let h: Header = serde_json::from_slice(&line).map_err(|_| INVALID)?;
    let der = B64
        .decode(field(p, "privateKeyDer")?)
        .map_err(|_| INVALID)?;
    let private = RsaPrivateKey::from_pkcs8_der(&der).map_err(|_| INVALID)?;
    let wrapped = B64.decode(&h.wrapped_key).map_err(|_| INVALID)?;
    if len > MAX_BODY
        || h.alg != ALG
        || h.key_id != key_id(&private.to_public_key())?
        || wrapped.len() != private.size()
        || chrono::DateTime::parse_from_rfc3339(&h.at).is_err()
    {
        return Err(INVALID.into());
    }
    let iv = B64
        .decode(&h.iv)
        .map_err(|_| INVALID)?
        .try_into()
        .map_err(|_| INVALID)?;
    let key = private
        .decrypt_blinded(&mut OsRng, Oaep::new::<Sha256>(), &wrapped)
        .map_err(|_| AUTH)?
        .try_into()
        .map_err(|_| AUTH)?;
    output(p, |out| {
        let mut cipher = Gcm::new(&key, &iv);
        let mut info = process(
            (&mut src).take(len),
            deadline,
            |b| cipher.apply(b, true),
            |b| out.write_all(b).map_err(|_| IO.to_string()),
        )?;
        let mut tag = [0; 16];
        src.read_exact(&mut tag).map_err(|_| AUTH)?;
        if !bool::from(cipher.tag().ct_eq(&tag)) || !src.fill_buf().map_err(|_| IO)?.is_empty() {
            return Err(AUTH.into());
        }
        info["name"] = json!(h.name);
        Ok(info)
    })
}

pub fn execute(req: &RequestFrame, deadline: Deadline, input: impl Read) -> Result<Value, String> {
    let p = &req.payload;
    match req.cmd.as_str() {
        "secret-token-scan" => scan::scan(p, deadline),
        "vault-decrypt" => decrypt(p, deadline),
        "vault-encrypt" if p["stream"] == true => encrypt(
            p,
            Frames {
                input,
                remaining: 0,
                done: false,
            },
            deadline,
        ),
        "vault-encrypt" => encrypt(
            p,
            File::open(field(p, "inPath")?).map_err(|_| IO)?,
            deadline,
        ),
        "vault-hash-md5-sha256" => process(
            File::open(field(p, "inPath")?).map_err(|_| IO)?,
            deadline,
            |_| Ok(()),
            |_| Ok(()),
        ),
        _ => Err(INVALID.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nist_aes256_gcm_zeroes() {
        let mut cipher = Gcm::new(&[0; 32], &[0; 12]);
        let mut block = [0; 16];
        cipher.apply(&mut block, false).unwrap();
        assert_eq!(B64.encode(block), "zqdAPU1ga24HTsXTuvOdGA==");
        assert_eq!(B64.encode(cipher.tag()), "0NHIp5mZa/AmW5i11Iq5GQ==");
    }

    #[test]
    fn interrupted_pipe_is_not_eof() {
        let mut src = Frames {
            input: &[0, 0, 0, 1, 7][..],
            remaining: 0,
            done: false,
        };
        assert!(src.read_to_end(&mut Vec::new()).is_err());
    }
}
