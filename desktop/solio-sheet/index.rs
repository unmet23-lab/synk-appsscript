//! Index the common worksheet XML subset. Reject everything else back to
//! the original tokenizer. Offsets are UTF-16 code units like JS String.slice.
use std::cell::RefCell;
#[derive(Default)]
struct Sheet {
    text: Vec<u16>,
    tags: Vec<[u32; 3]>,
}
thread_local! { static SHEET: RefCell<Sheet> = RefCell::default(); }

#[no_mangle]
pub extern "C" fn prepare(size: usize) -> *mut u16 {
    SHEET.with_borrow_mut(|s| {
        s.text.resize(size, 0);
        s.text.as_mut_ptr()
    })
}

fn scan(text: &[u16], tags: &mut Vec<[u32; 3]>) -> Option<()> {
    let mut stack = Vec::new();
    let mut i = 0;
    while i < text.len() {
        if text[i] != 60 {
            i += 1;
            continue;
        }
        let start = i;
        i += 1;
        if text.get(i) == Some(&63) && start == 0 {
            // The opening '?' cannot also terminate the processing instruction.
            i += 1;
            i += text[i..].windows(2).position(|p| p == [63, 62])? + 2;
            continue;
        }
        let close = text.get(i) == Some(&47);
        i += usize::from(close);
        let name = i;
        if !matches!(*text.get(i)?,65..=90|97..=122|95) {
            return None;
        }
        while matches!(*text.get(i)?,65..=90|97..=122|95|48..=57|45|46) {
            i += 1;
        }
        let end = i;
        if !matches!(text[i], 32 | 9 | 10 | 13 | 47 | 62) {
            return None;
        }
        while *text.get(i)? != 62 {
            match text[i] {
                60 => return None,
                47 if close || text.get(i + 1) != Some(&62) => return None,
                quote @ (34 | 39) => {
                    i += 1;
                    while *text.get(i)? != quote {
                        i += 1;
                    }
                }
                _ => {}
            }
            i += 1;
        }
        if text[i - 1] != 47 {
            if close {
                if stack.pop()? != &text[name..end] {
                    return None;
                }
            } else {
                if stack.len() >= 256 {
                    return None;
                }
                stack.push(&text[name..end]);
            }
        }
        i += 1;
        if tags.len() >= 1_000_000 {
            return None;
        }
        tags.push([start as u32, end as u32, i as u32]);
    }
    stack.is_empty().then_some(())
}

#[no_mangle]
pub extern "C" fn index() -> usize {
    SHEET.with_borrow_mut(|s| {
        s.tags.clear();
        let valid = scan(&s.text, &mut s.tags);
        s.text.fill(0);
        if valid.is_some() {
            s.tags.len()
        } else {
            0
        }
    })
}
#[no_mangle]
pub extern "C" fn offsets() -> *const [u32; 3] {
    SHEET.with_borrow(|s| s.tags.as_ptr())
}
