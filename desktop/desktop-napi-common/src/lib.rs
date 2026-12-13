//! Stable Node-API host binding without linking node.lib.
//! Resolves napi_* exports dynamically from the current executable so the addon
//! works identically in Node.js and branded Electron hosts.
//! Exposes synchronous `run(json)` (smoke/compat) and non-blocking `runAsync(json) -> Promise<string>`
//! executed on dedicated OS threads (via `napi_create_threadsafe_function`) so the shared libuv
//! threadpool is never starved and concurrent executions are bounded by `MAX_INFLIGHT`.
use std::{
    ffi::{c_char, c_void},
    panic::{catch_unwind, AssertUnwindSafe},
    ptr,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
};
use windows_sys::Win32::Foundation::{HANDLE, HMODULE};
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleHandleExW, GetModuleHandleW, GetProcAddress, GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS,
    GET_MODULE_HANDLE_EX_FLAG_PIN,
};

pub type Env = *mut c_void;
pub type Value = *mut c_void;
type Info = *mut c_void;
type Deferred = *mut c_void;
type ThreadsafeFunction = *mut c_void;
type Callback = unsafe extern "C" fn(Env, Info) -> Value;
type TsfnFinalizeCb = unsafe extern "C" fn(Env, *mut c_void, *mut c_void);
type TsfnCallJsCb = unsafe extern "C" fn(Env, Value, *mut c_void, *mut c_void);

type CreateFunction =
    unsafe extern "C" fn(Env, *const c_char, usize, Callback, *mut c_void, *mut Value) -> i32;
type GetArgs =
    unsafe extern "C" fn(Env, Info, *mut usize, *mut Value, *mut Value, *mut *mut c_void) -> i32;
type ReadString = unsafe extern "C" fn(Env, Value, *mut c_char, usize, *mut usize) -> i32;
type CreateString = unsafe extern "C" fn(Env, *const c_char, usize, *mut Value) -> i32;
type CreateNumber = unsafe extern "C" fn(Env, u32, *mut Value) -> i32;

type ReadDouble = unsafe extern "C" fn(Env, Value, *mut f64) -> i32;
type FileHandle = unsafe extern "C" fn(i32) -> HANDLE;

struct CardApi {
    double: ReadDouble,
    os_handle: FileHandle,
}

type SetProperty = unsafe extern "C" fn(Env, Value, *const c_char, Value) -> i32;
type CreatePromise = unsafe extern "C" fn(Env, *mut Deferred, *mut Value) -> i32;
type ResolveDeferred = unsafe extern "C" fn(Env, Deferred, Value) -> i32;
type CreateTsfn = unsafe extern "C" fn(
    Env,
    Value,
    Value,
    Value,
    usize,
    usize,
    *mut c_void,
    Option<TsfnFinalizeCb>,
    *mut c_void,
    Option<TsfnCallJsCb>,
    *mut ThreadsafeFunction,
) -> i32;
type CallTsfn = unsafe extern "C" fn(ThreadsafeFunction, *mut c_void, i32) -> i32;
type ReleaseTsfn = unsafe extern "C" fn(ThreadsafeFunction, i32) -> i32;

const MAX_INPUT_BYTES: usize = 262_144;
const MAX_INFLIGHT: usize = 8;
const NAPI_TSFN_BLOCKING: i32 = 1;
const NAPI_TSFN_RELEASE: i32 = 0;
const NAPI_TSFN_ABORT: i32 = 1;
const NAPI_CLOSING: i32 = 16;

static INFLIGHT: AtomicUsize = AtomicUsize::new(0);

struct InflightGuard;

impl InflightGuard {
    fn try_acquire() -> Option<Self> {
        let mut current = INFLIGHT.load(Ordering::Acquire);
        loop {
            if current >= MAX_INFLIGHT {
                return None;
            }
            match INFLIGHT.compare_exchange_weak(
                current,
                current + 1,
                Ordering::AcqRel,
                Ordering::Acquire,
            ) {
                Ok(_) => return Some(Self),
                Err(actual) => current = actual,
            }
        }
    }
}

impl Drop for InflightGuard {
    fn drop(&mut self) {
        INFLIGHT.fetch_sub(1, Ordering::Release);
    }
}

struct AsyncApi {
    create_promise: CreatePromise,
    resolve_deferred: ResolveDeferred,
    create_tsfn: CreateTsfn,
    call_tsfn: CallTsfn,
    release_tsfn: ReleaseTsfn,
}

struct Api {
    number: CreateNumber,
    card: Option<CardApi>,
    create_function: CreateFunction,
    get_cb_info: GetArgs,
    read_utf8: ReadString,
    create_utf8: CreateString,
    set_named_property: SetProperty,
    async_api: Option<AsyncApi>,
}

macro_rules! export {
    ($host:expr, $name:literal, $signature:ty) => {
        unsafe {
            std::mem::transmute::<unsafe extern "system" fn() -> isize, $signature>(GetProcAddress(
                $host,
                concat!($name, "\0").as_ptr(),
            )?)
        }
    };
}

impl CardApi {
    fn load(host: HMODULE) -> Option<Self> {
        Some(Self {
            double: export!(host, "napi_get_value_double", ReadDouble),
            os_handle: export!(host, "uv_get_osfhandle", FileHandle),
        })
    }
}

impl AsyncApi {
    fn load(host: windows_sys::Win32::Foundation::HMODULE) -> Option<Self> {
        Some(Self {
            create_promise: export!(host, "napi_create_promise", CreatePromise),
            resolve_deferred: export!(host, "napi_resolve_deferred", ResolveDeferred),
            create_tsfn: export!(host, "napi_create_threadsafe_function", CreateTsfn),
            call_tsfn: export!(host, "napi_call_threadsafe_function", CallTsfn),
            release_tsfn: export!(host, "napi_release_threadsafe_function", ReleaseTsfn),
        })
    }
}

impl Api {
    fn load() -> Option<Self> {
        // Pin this addon DLL in process memory so terminating a worker_threads
        // environment cannot FreeLibrary() the module while a detached OS worker
        // thread is still finishing work after tsfn_finalize.
        let mut self_module = ptr::null_mut();
        let _ = unsafe {
            GetModuleHandleExW(
                GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN,
                Self::load as *const u16,
                &mut self_module,
            )
        };
        let host = unsafe { GetModuleHandleW(ptr::null()) };
        if host.is_null() {
            return None;
        }
        Some(Self {
            number: export!(host, "napi_create_uint32", CreateNumber),
            card: CardApi::load(host),
            create_function: export!(host, "napi_create_function", CreateFunction),
            get_cb_info: export!(host, "napi_get_cb_info", GetArgs),
            read_utf8: export!(host, "napi_get_value_string_utf8", ReadString),
            create_utf8: export!(host, "napi_create_string_utf8", CreateString),
            set_named_property: export!(host, "napi_set_named_property", SetProperty),
            async_api: AsyncApi::load(host),
        })
    }

    unsafe fn argument(&self, env: Env, info: Info) -> Option<Value> {
        let mut count = 1;
        let mut arg = ptr::null_mut();
        if (self.get_cb_info)(
            env,
            info,
            &mut count,
            &mut arg,
            ptr::null_mut(),
            ptr::null_mut(),
        ) != 0
            || count != 1
        {
            return None;
        }
        Some(arg)
    }

    unsafe fn read_arg_string(&self, env: Env, info: Info, limit: usize) -> Option<String> {
        let arg = self.argument(env, info)?;
        let mut len = 0usize;
        if (self.read_utf8)(env, arg, ptr::null_mut(), 0, &mut len) != 0 || len == 0 || len > limit
        {
            return None;
        }
        let mut data = vec![0u8; len + 1];
        let mut copied = 0usize;
        if (self.read_utf8)(env, arg, data.as_mut_ptr().cast(), data.len(), &mut copied) != 0
            || copied != len
        {
            return None;
        }
        data.truncate(copied);
        String::from_utf8(data).ok()
    }

    unsafe fn make_string(&self, env: Env, s: &str) -> Value {
        let mut out: Value = ptr::null_mut();
        if (self.create_utf8)(env, s.as_ptr().cast(), s.len(), &mut out) == 0 {
            out
        } else {
            ptr::null_mut()
        }
    }
}

pub type Job = Box<dyn FnOnce() -> String + Send>;
struct JsonDispatch {
    run: fn(&str) -> String,
    prepare: fn(String) -> Job,
}
static JSON: OnceLock<JsonDispatch> = OnceLock::new();
static API: OnceLock<Option<Api>> = OnceLock::new();

unsafe extern "C" fn dispatch_sync(env: Env, info: Info) -> Value {
    let Some(Some(api)) = API.get() else {
        return ptr::null_mut();
    };
    let response = match catch_unwind(AssertUnwindSafe(|| {
        match api.read_arg_string(env, info, MAX_INPUT_BYTES) {
            Some(input) => (JSON.get().unwrap().run)(&input),
            None => r#"{"ok":false,"error":"invalid-argument"}"#.to_owned(),
        }
    })) {
        Ok(json) => json,
        Err(_) => r#"{"ok":false,"error":"internal-panic"}"#.to_owned(),
    };
    api.make_string(env, &response)
}

struct TsfnContext {
    deferred: Deferred,
    resolved: bool,
    tsfn: ThreadsafeFunction,
    closed: Arc<Mutex<bool>>,
}

/// Runs on the JS main thread when the dedicated OS worker posts its JSON result.
/// Always reclaims `data` even if `env` is null during environment teardown.
unsafe extern "C" fn tsfn_call_js(
    env: Env,
    _js_cb: Value,
    context: *mut c_void,
    data: *mut c_void,
) {
    let output = if data.is_null() {
        None
    } else {
        Some(Box::from_raw(data as *mut String))
    };
    if env.is_null() || context.is_null() {
        return;
    }
    let Some(Some(api)) = API.get() else {
        return;
    };
    let Some(async_api) = &api.async_api else {
        return;
    };
    let ctx = &mut *(context as *mut TsfnContext);
    if ctx.resolved {
        return;
    }
    ctx.resolved = true;
    let text = output
        .as_deref()
        .map(String::as_str)
        .unwrap_or(r#"{"ok":false,"error":"empty-worker-output"}"#);
    let value = api.make_string(env, text);
    if !value.is_null() {
        let _ = (async_api.resolve_deferred)(env, ctx.deferred, value);
    }
}

/// Runs once when Node-API tears down the TSFN handle (either after normal release or
/// during Node/Electron environment teardown). Coordinates with the worker via `ctx.closed`
/// so the single worker TSFN reference (`initial_thread_count = 1`) is released exactly once:
/// - If the worker ran first, it already released (or `napi_closing` consumed) the reference
///   and set `*closed = true`.
/// - If env teardown runs `tsfn_finalize` first, we mark `*closed = true` (preventing any late
///   worker from touching `tsfn`) and release the worker's reference right here while the TSFN
///   is still alive (`state == kClosing`, before `MaybeDelete` / `EmptyQueueAndDelete`),
///   preventing both UAF and the Node 24.21+/26 deferred-delete TSFN leak.
///
/// Note: during env teardown/abort, queued items may still be drained to
/// `tsfn_call_js(env = null, ...)` after finalize; `tsfn_call_js` checks `env.is_null()`
/// before touching `context`.
unsafe extern "C" fn tsfn_finalize(
    _env: Env,
    finalize_data: *mut c_void,
    _finalize_hint: *mut c_void,
) {
    if !finalize_data.is_null() {
        let ctx = Box::from_raw(finalize_data as *mut TsfnContext);
        let mut closed = ctx.closed.lock().unwrap_or_else(|e| e.into_inner());
        if !*closed {
            *closed = true;
            if !ctx.tsfn.is_null() {
                if let Some(Some(api)) = API.get() {
                    if let Some(async_api) = &api.async_api {
                        let _ = (async_api.release_tsfn)(ctx.tsfn, NAPI_TSFN_RELEASE);
                    }
                }
            }
        }
        drop(closed);
        drop(ctx);
    }
}

unsafe fn resolve_immediate(
    api: &Api,
    async_api: &AsyncApi,
    env: Env,
    deferred: Deferred,
    json: &str,
) {
    let msg = api.make_string(env, json);
    if !msg.is_null() {
        let _ = (async_api.resolve_deferred)(env, deferred, msg);
    }
}

unsafe extern "C" fn dispatch_async(env: Env, info: Info) -> Value {
    let Some(Some(api)) = API.get() else {
        return ptr::null_mut();
    };
    let Some(async_api) = &api.async_api else {
        return ptr::null_mut();
    };

    let mut deferred: Deferred = ptr::null_mut();
    let mut promise: Value = ptr::null_mut();
    if (async_api.create_promise)(env, &mut deferred, &mut promise) != 0 {
        return ptr::null_mut();
    }

    let Some(input) = api.read_arg_string(env, info, MAX_INPUT_BYTES) else {
        resolve_immediate(
            api,
            async_api,
            env,
            deferred,
            r#"{"ok":false,"error":"invalid-argument"}"#,
        );
        return promise;
    };

    let Some(inflight) = InflightGuard::try_acquire() else {
        resolve_immediate(
            api,
            async_api,
            env,
            deferred,
            r#"{"ok":false,"error":"busy"}"#,
        );
        return promise;
    };

    let resource_name = api.make_string(env, "synk_pc_audit_worker");
    if resource_name.is_null() {
        drop(inflight);
        resolve_immediate(
            api,
            async_api,
            env,
            deferred,
            r#"{"ok":false,"error":"async-resource-failed"}"#,
        );
        return promise;
    }

    let closed_gate = Arc::new(Mutex::new(false));
    let ctx_ptr = Box::into_raw(Box::new(TsfnContext {
        deferred,
        resolved: false,
        tsfn: ptr::null_mut(),
        closed: Arc::clone(&closed_gate),
    }));

    let mut tsfn: ThreadsafeFunction = ptr::null_mut();
    if (async_api.create_tsfn)(
        env,
        ptr::null_mut(),
        ptr::null_mut(),
        resource_name,
        1,
        1,
        ctx_ptr.cast(),
        Some(tsfn_finalize),
        ctx_ptr.cast(),
        Some(tsfn_call_js),
        &mut tsfn,
    ) != 0
        || tsfn.is_null()
    {
        drop(Box::from_raw(ctx_ptr));
        drop(inflight);
        resolve_immediate(
            api,
            async_api,
            env,
            deferred,
            r#"{"ok":false,"error":"tsfn-create-failed"}"#,
        );
        return promise;
    }
    (*ctx_ptr).tsfn = tsfn;

    let tsfn_addr = tsfn as usize;
    let worker_closed = closed_gate;
    let job = (JSON.get().unwrap().prepare)(input);
    let spawn_res = thread::Builder::new()
        .name("synk-pc-audit".to_owned())
        .spawn(move || {
            let _inflight = inflight;
            let output = match catch_unwind(AssertUnwindSafe(job)) {
                Ok(json) => json,
                Err(_) => r#"{"ok":false,"error":"internal-panic"}"#.to_owned(),
            };
            // Hold the shared lifecycle gate across call_tsfn + release_tsfn so
            // tsfn_finalize cannot complete (and Node cannot delete the TSFN) while
            // the worker still holds tsfn_ptr, and late workers exit cleanly after teardown.
            let mut closed = worker_closed.lock().unwrap_or_else(|e| e.into_inner());
            if !*closed {
                if let Some(Some(api)) = API.get() {
                    if let Some(async_api) = &api.async_api {
                        let tsfn_ptr = tsfn_addr as ThreadsafeFunction;
                        let payload_ptr = Box::into_raw(Box::new(output));
                        let rc =
                            (async_api.call_tsfn)(tsfn_ptr, payload_ptr.cast(), NAPI_TSFN_BLOCKING);
                        if rc == 0 {
                            let _ = (async_api.release_tsfn)(tsfn_ptr, NAPI_TSFN_RELEASE);
                        } else {
                            // Reclaim the unqueued payload. If Node returned napi_closing (16),
                            // Push() already decremented thread_count; otherwise release once.
                            drop(Box::from_raw(payload_ptr));
                            if rc != NAPI_CLOSING {
                                let _ = (async_api.release_tsfn)(tsfn_ptr, NAPI_TSFN_RELEASE);
                            }
                        }
                    }
                }
                *closed = true;
            }
        });

    if spawn_res.is_err() {
        // Resolve on main thread, mark context resolved and gate closed (since ABORT below
        // consumes the worker reference), so tsfn_finalize frees ctx_ptr without double-release.
        (*ctx_ptr).resolved = true;
        {
            let mut closed = (*ctx_ptr).closed.lock().unwrap_or_else(|e| e.into_inner());
            *closed = true;
        }
        resolve_immediate(
            api,
            async_api,
            env,
            deferred,
            r#"{"ok":false,"error":"thread-spawn-failed"}"#,
        );
        let _ = (async_api.release_tsfn)(tsfn, NAPI_TSFN_ABORT);
    }

    promise
}

/// # Safety
/// Called by Node with the current environment and exports during module registration.
pub unsafe fn register_json(
    env: Env,
    exports: Value,
    run: fn(&str) -> String,
    prepare: fn(String) -> Job,
) -> Value {
    JSON.get_or_init(|| JsonDispatch { run, prepare });
    let Some(api) = API.get_or_init(Api::load) else {
        return exports;
    };
    let mut function: Value = ptr::null_mut();
    let label = b"run";
    if (api.create_function)(
        env,
        label.as_ptr().cast(),
        label.len(),
        dispatch_sync,
        ptr::null_mut(),
        &mut function,
    ) == 0
    {
        // Preserve `typeof addon === 'function'`, `addon.run`, and attach `addon.runAsync`.
        let _ = (api.set_named_property)(env, function, c"run".as_ptr(), function);
        if api.async_api.is_some() {
            let mut async_fn: Value = ptr::null_mut();
            let async_label = b"runAsync";
            if (api.create_function)(
                env,
                async_label.as_ptr().cast(),
                async_label.len(),
                dispatch_async,
                ptr::null_mut(),
                &mut async_fn,
            ) == 0
            {
                let _ = (api.set_named_property)(env, function, c"runAsync".as_ptr(), async_fn);
            }
        }
        function
    } else {
        exports
    }
}

pub struct NumericDispatch {
    pub failed: u32,
    pub command: fn(&str) -> u32,
    pub drive_type: fn(&str) -> u32,
    pub local_handle: fn(HANDLE) -> bool,
}
static NUMERIC: OnceLock<NumericDispatch> = OnceLock::new();

unsafe extern "C" fn dispatch(env: Env, info: Info) -> Value {
    let (Some(Some(api)), Some(cmd)) = (API.get(), NUMERIC.get()) else {
        return ptr::null_mut();
    };
    let status = api
        .read_arg_string(env, info, 8192)
        .map_or(cmd.failed, |input| (cmd.command)(&input));
    number(api, env, status)
}

unsafe fn number(api: &Api, env: Env, status: u32) -> Value {
    let mut result = ptr::null_mut();
    if (api.number)(env, status, &mut result) == 0 {
        result
    } else {
        ptr::null_mut()
    }
}

unsafe extern "C" fn drive_type(env: Env, info: Info) -> Value {
    let (Some(Some(api)), Some(cmd)) = (API.get(), NUMERIC.get()) else {
        return ptr::null_mut();
    };
    let kind = api
        .read_arg_string(env, info, 8192)
        .map_or(0, |root| (cmd.drive_type)(&root));
    number(api, env, kind)
}

unsafe extern "C" fn local_file(env: Env, info: Info) -> Value {
    let (Some(Some(api)), Some(cmd)) = (API.get(), NUMERIC.get()) else {
        return ptr::null_mut();
    };
    let Some(card) = &api.card else {
        return number(api, env, 0);
    };
    let Some(arg) = api.argument(env, info) else {
        return number(api, env, 0);
    };
    let mut descriptor = -1.0;
    if (card.double)(env, arg, &mut descriptor) != 0
        || descriptor.fract() != 0.0
        || !(0.0..=f64::from(i32::MAX)).contains(&descriptor)
    {
        return number(api, env, 0);
    }
    // libuv owns the CRT descriptor table in the host. Borrow its live OS handle;
    // this module never closes the handle or reads the file contents.
    let handle = (card.os_handle)(descriptor as i32);
    number(api, env, u32::from((cmd.local_handle)(handle)))
}

/// # Safety
/// Called by Node with the current environment and exports during module registration.
pub unsafe fn register_numeric(env: Env, exports: Value, dispatchers: NumericDispatch) -> Value {
    NUMERIC.get_or_init(|| dispatchers);
    let Some(api) = API.get_or_init(Api::load) else {
        return exports;
    };
    let mut function = ptr::null_mut();
    let label = b"trayMemory";
    if (api.create_function)(
        env,
        label.as_ptr().cast(),
        label.len(),
        dispatch,
        ptr::null_mut(),
        &mut function,
    ) == 0
    {
        if api.card.is_some() {
            for (name, callback) in [
                (b"cardDriveType\0".as_slice(), drive_type as Callback),
                (b"cardLocalFile\0".as_slice(), local_file as Callback),
            ] {
                let mut method = ptr::null_mut();
                if (api.create_function)(
                    env,
                    name.as_ptr().cast(),
                    name.len() - 1,
                    callback,
                    ptr::null_mut(),
                    &mut method,
                ) == 0
                {
                    (api.set_named_property)(env, function, name.as_ptr().cast(), method);
                }
            }
        }
        function
    } else {
        exports
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inflight_guard_enforces_max_concurrency_and_releases_on_drop() {
        let mut guards = Vec::new();
        for _ in 0..MAX_INFLIGHT {
            guards.push(InflightGuard::try_acquire().expect("slot should be available"));
        }
        assert!(
            InflightGuard::try_acquire().is_none(),
            "exceeding MAX_INFLIGHT must fail"
        );
        guards.pop();
        assert!(
            InflightGuard::try_acquire().is_some(),
            "slot must reopen after drop"
        );
        drop(guards);
        assert_eq!(INFLIGHT.load(Ordering::Acquire), 0);
    }
}
