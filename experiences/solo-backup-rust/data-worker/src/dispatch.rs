//! The protocol state for one private pipe. The adapter performs the selected asynchronous I/O.
use serde_json::Value;
use std::{cell::RefCell, sync::OnceLock};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Phase {
    Cold,
    Booting,
    Ready,
    Stopping,
}
#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    App,
    Run,
    Mcp,
}

struct Dispatch {
    phase: Phase,
    mode: Mode,
    ran: bool,
    run_finished: bool,
    filled: bool,
}

impl Default for Dispatch {
    fn default() -> Self {
        Self {
            phase: Phase::Cold,
            mode: Mode::App,
            ran: false,
            run_finished: false,
            filled: false,
        }
    }
}

static CONTRACT: OnceLock<Value> = OnceLock::new();
fn app_method(name: &str) -> bool {
    CONTRACT
        .get_or_init(|| {
            serde_json::from_str(include_str!("../../contract/methods.json"))
                .expect("worker contract")
        })
        .get(name)
        .is_some()
}

impl Dispatch {
    fn action(&mut self, method: &str, mode: Mode) -> Option<&'static str> {
        if method == "$boot" && self.phase == Phase::Cold {
            self.phase = Phase::Booting;
            self.mode = mode;
            return Some(match mode {
                Mode::App => "boot-app",
                Mode::Run => "boot-run",
                Mode::Mcp => "boot-mcp",
            });
        }
        if method == "$shutdown" {
            return match self.phase {
                Phase::Ready => {
                    self.phase = Phase::Stopping;
                    Some("shutdown")
                }
                Phase::Stopping => Some("join-shutdown"),
                _ => None,
            };
        }
        if self.phase == Phase::Stopping {
            return Some("stopping");
        }
        if self.phase != Phase::Ready {
            return None;
        }
        match (self.mode, method) {
            (Mode::Run, "$run") if !self.ran => {
                self.ran = true;
                Some("run")
            }
            (Mode::Run, "$fill") if self.ran && !self.run_finished => Some("run-busy"),
            (Mode::Run, "$fill") if self.run_finished && !self.filled => {
                self.filled = true;
                Some("fill")
            }
            (Mode::Mcp, "getState" | "findFiles") => Some("mcp"),
            (Mode::App, "$ending") => Some("ending"),
            (Mode::App, "$takeFirstBackupHandoff") => Some("handoff"),
            (Mode::App, "$activity") => Some("activity"),
            (Mode::App, name) if app_method(name) => Some("app"),
            _ => None,
        }
    }
}

thread_local! { static DISPATCH: RefCell<Dispatch> = RefCell::new(Dispatch::default()); }

#[no_mangle]
pub extern "C" fn route(mode: u32) -> usize {
    super::WORKER.with_borrow_mut(|memory| {
        let Some(action) = std::str::from_utf8(&memory.input).ok().and_then(|name| {
            DISPATCH.with_borrow_mut(|d| {
                d.action(
                    name,
                    match mode {
                        0 => Mode::App,
                        1 => Mode::Run,
                        2 => Mode::Mcp,
                        _ => return None,
                    },
                )
            })
        }) else {
            return 0;
        };
        memory.output.clear();
        memory.output.extend_from_slice(action.as_bytes());
        memory.output.as_ptr() as usize
    })
}
#[no_mangle]
pub extern "C" fn boot_ready() -> bool {
    DISPATCH.with_borrow_mut(|d| {
        if d.phase != Phase::Booting {
            return false;
        }
        d.phase = Phase::Ready;
        true
    })
}
#[no_mangle]
pub extern "C" fn finish_run() {
    DISPATCH.with_borrow_mut(|d| d.run_finished = true);
}
#[no_mangle]
pub extern "C" fn stopping() -> bool {
    DISPATCH.with_borrow(|d| d.phase == Phase::Stopping)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shutdown_during_run_drains_and_forbids_new_work() {
        let mut d = Dispatch::default();
        assert_eq!(d.action("$boot", Mode::Run), Some("boot-run"));
        assert_eq!(d.action("$run", Mode::Run), None);
        d.phase = Phase::Ready;
        assert_eq!(d.action("chooseSources", Mode::Run), None);
        assert_eq!(d.action("$fill", Mode::Run), None);
        assert_eq!(d.action("$run", Mode::Run), Some("run"));
        assert_eq!(d.action("$run", Mode::Run), None);
        assert_eq!(d.action("$fill", Mode::Run), Some("run-busy"));
        assert_eq!(d.action("$shutdown", Mode::Run), Some("shutdown"));
        assert_eq!(d.action("$fill", Mode::Run), Some("stopping"));
        assert_eq!(d.action("$shutdown", Mode::Run), Some("join-shutdown"));
    }
}
