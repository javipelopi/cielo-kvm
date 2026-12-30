//! The same offline protocol engine is used by each Android and desktop window.
//! Only numbers and bounded byte slices cross the WebAssembly boundary.
use std::cell::RefCell;

mod display;
mod input;
mod pointer;
mod sdp;
mod session;

thread_local! {
    static BUFFER: RefCell<[u8; 65536]> = const { RefCell::new([0; 65536]) };
}

pub(crate) fn with_buffer<T>(f: impl FnOnce(&mut [u8; 65536]) -> T) -> T {
    BUFFER.with(|cell| f(&mut cell.borrow_mut()))
}

#[no_mangle]
pub extern "C" fn cielo_buffer() -> *mut u8 {
    with_buffer(|bytes| bytes.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn cielo_abi() -> u32 {
    1
}
