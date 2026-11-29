use blake2::{Blake2b512, Digest};
use std::cell::RefCell;
const BLOCK: usize = 65536;
struct Hasher {
    data: [u8; BLOCK],
    state: Blake2b512,
}
thread_local! {
    static HASH: RefCell<Hasher> = RefCell::new(Hasher {
        data: [0; BLOCK],
        state: Blake2b512::new(),
    });
}
#[no_mangle]
pub extern "C" fn input() -> *mut u8 {
    HASH.with(|handle| handle.borrow_mut().data.as_mut_ptr())
}
#[no_mangle]
pub extern "C" fn update(len: usize) {
    HASH.with(|handle| {
        let mut slot = handle.borrow_mut();
        let Hasher { data, state } = &mut *slot;
        state.update(&data[..len]);
    });
}
#[no_mangle]
pub extern "C" fn finish() {
    HASH.with(|handle| {
        let mut slot = handle.borrow_mut();
        let digest = slot.state.finalize_reset();
        slot.data[..64].copy_from_slice(&digest);
    });
}
