use flate2::bufread::GzDecoder;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::os::fd::{BorrowedFd, RawFd};
use std::{ptr, slice};

struct Decoder {
    member: Option<GzDecoder<BufReader<File>>>,
}
impl Decoder {
    fn into_file(mut self) -> File {
        self.member.take().unwrap().into_inner().into_inner()
    }
}
impl Read for Decoder {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if buf.is_empty() {
            return Ok(0);
        }
        loop {
            let current = self.member.as_mut().unwrap();
            let n = current.read(buf)?;
            if n != 0 {
                return Ok(n);
            }
            // Python's gzip reader accepts zero padding between or after members.
            let input = current.get_mut();
            loop {
                let bytes = input.fill_buf()?;
                if bytes.is_empty() {
                    return Ok(0);
                }
                let zeros = bytes.iter().take_while(|&&byte| byte == 0).count();
                if zeros == 0 {
                    break;
                }
                input.consume(zeros);
            }
            let input = self.member.take().unwrap().into_inner();
            self.member = Some(GzDecoder::new(input));
        }
    }
}
pub struct Cursor {
    input: Option<Decoder>,
    position: u64,
}
fn decoder(mut file: File) -> std::io::Result<Decoder> {
    file.seek(SeekFrom::Start(0))?;
    Ok(Decoder {
        member: Some(GzDecoder::new(BufReader::with_capacity(131072, file))),
    })
}
#[no_mangle]
pub extern "C" fn dr_abi_version() -> u32 {
    1
}

/// The Python file remains open. Its duplicate is owned by this decoder.
#[no_mangle]
pub unsafe extern "C" fn dr_open(fd: RawFd) -> *mut Cursor {
    if fd < 0 {
        return ptr::null_mut();
    }
    let Ok(owned) = BorrowedFd::borrow_raw(fd).try_clone_to_owned() else {
        return ptr::null_mut();
    };
    match decoder(File::from(owned)) {
        Ok(reader) => Box::into_raw(Box::new(Cursor {
            input: Some(reader),
            position: 0,
        })),
        Err(_) => ptr::null_mut(),
    }
}
#[no_mangle]
pub unsafe extern "C" fn dr_read(state: *mut Cursor, out: *mut u8, len: usize) -> i64 {
    let Some(state) = state.as_mut() else {
        return -1;
    };
    let Some(reader) = &mut state.input else {
        return -1;
    };
    if out.is_null() || len > isize::MAX as usize {
        return -1;
    }
    // Python's BufferedReader may pass fresh, uninitialized storage to readinto.
    // Read takes an initialized &mut [u8], even when the decoder overwrites it.
    ptr::write_bytes(out, 0, len);
    match reader.read(slice::from_raw_parts_mut(out, len)) {
        Ok(n) => {
            state.position += n as u64;
            n as i64
        }
        Err(_) => -1,
    }
}
#[no_mangle]
pub unsafe extern "C" fn dr_seek(state: *mut Cursor, target: u64) -> i64 {
    let Some(state) = state.as_mut() else {
        return -1;
    };
    if target < state.position {
        let Some(old) = state.input.take() else {
            return -1;
        };
        let file = old.into_file();
        let Ok(fresh) = decoder(file) else { return -1 };
        state.input = Some(fresh);
        state.position = 0;
    }
    let Some(reader) = &mut state.input else {
        return -1;
    };
    let mut buf = [0u8; 131072];
    while target > state.position {
        let wanted = (target - state.position).min(buf.len() as u64) as usize;
        match reader.read(&mut buf[..wanted]) {
            Ok(0) => break,
            Ok(n) => state.position += n as u64,
            Err(_) => return -1,
        }
    }
    state.position as i64
}
#[no_mangle]
pub unsafe extern "C" fn dr_close(state: *mut Cursor) {
    if !state.is_null() {
        drop(Box::from_raw(state));
    }
}
