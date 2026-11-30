//! The host supplies the stable Node-API functions. Looking them up in
//! the current executable works for both branded Electron names; a missing
//! export leaves the optional module unavailable without aborting the host.
use std::{
    ffi::{c_char, c_void},
    ptr,
    sync::OnceLock,
};
use windows_sys::Win32::Foundation::{HANDLE, HMODULE};
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};

type Env = *mut c_void;
type Value = *mut c_void;
type Info = *mut c_void;
type Callback = unsafe extern "C" fn(Env, Info) -> Value;
type CreateFunction =
    unsafe extern "C" fn(Env, *const c_char, usize, Callback, *mut c_void, *mut Value) -> i32;
type GetArgs =
    unsafe extern "C" fn(Env, Info, *mut usize, *mut Value, *mut Value, *mut *mut c_void) -> i32;
type ReadString = unsafe extern "C" fn(Env, Value, *mut c_char, usize, *mut usize) -> i32;
type CreateNumber = unsafe extern "C" fn(Env, u32, *mut Value) -> i32;

type SetProperty = unsafe extern "C" fn(Env, Value, *const c_char, Value) -> i32;
type ReadDouble = unsafe extern "C" fn(Env, Value, *mut f64) -> i32;
type FileHandle = unsafe extern "C" fn(i32) -> HANDLE;

struct CardApi {
    set_property: SetProperty,
    double: ReadDouble,
    os_handle: FileHandle,
}

struct Api {
    function: CreateFunction,
    args: GetArgs,
    string: ReadString,
    number: CreateNumber,
    card: Option<CardApi>,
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
            set_property: export!(host, "napi_set_named_property", SetProperty),
            double: export!(host, "napi_get_value_double", ReadDouble),
            os_handle: export!(host, "uv_get_osfhandle", FileHandle),
        })
    }
}

impl Api {
    fn load() -> Option<Self> {
        // The Windows main image is resident for the lifetime of this module.
        let host = unsafe { GetModuleHandleW(ptr::null()) };
        if host.is_null() {
            return None;
        }
        Some(Self {
            function: export!(host, "napi_create_function", CreateFunction),
            args: export!(host, "napi_get_cb_info", GetArgs),
            string: export!(host, "napi_get_value_string_utf8", ReadString),
            number: export!(host, "napi_create_uint32", CreateNumber),
            card: CardApi::load(host),
        })
    }

    unsafe fn argument(&self, env: Env, info: Info) -> Option<Value> {
        let mut count = 1;
        let mut arg = ptr::null_mut();
        if (self.args)(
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

    unsafe fn read_command(&self, env: Env, info: Info) -> Option<String> {
        let arg = self.argument(env, info)?;
        let mut len = 0;
        if (self.string)(env, arg, ptr::null_mut(), 0, &mut len) != 0 || !(1..=8192).contains(&len)
        {
            return None;
        }
        let mut data = vec![0u8; len + 1];
        let mut copied = 0;
        if (self.string)(env, arg, data.as_mut_ptr().cast(), data.len(), &mut copied) != 0
            || copied != len
        {
            return None;
        }
        data.truncate(copied);
        String::from_utf8(data).ok()
    }
}

static API: OnceLock<Option<Api>> = OnceLock::new();

unsafe extern "C" fn dispatch(env: Env, info: Info) -> Value {
    let Some(Some(api)) = API.get() else {
        return ptr::null_mut();
    };
    let status = api
        .read_command(env, info)
        .map_or(super::FAILED, |input| super::command(&input));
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
    let Some(Some(api)) = API.get() else {
        return ptr::null_mut();
    };
    let kind = api
        .read_command(env, info)
        .map_or(0, |root| super::volume::drive_type(&root));
    number(api, env, kind)
}

unsafe extern "C" fn local_file(env: Env, info: Info) -> Value {
    let Some(Some(api)) = API.get() else {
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
    number(api, env, u32::from(super::volume::local_handle(handle)))
}

#[no_mangle]
pub unsafe extern "C" fn napi_register_module_v1(env: Env, exports: Value) -> Value {
    let Some(api) = API.get_or_init(Api::load) else {
        return exports;
    };
    let mut function = ptr::null_mut();
    let label = b"trayMemory";
    if (api.function)(
        env,
        label.as_ptr().cast(),
        label.len(),
        dispatch,
        ptr::null_mut(),
        &mut function,
    ) == 0
    {
        if let Some(card) = &api.card {
            for (name, callback) in [
                (b"cardDriveType\0".as_slice(), drive_type as Callback),
                (b"cardLocalFile\0".as_slice(), local_file as Callback),
            ] {
                let mut method = ptr::null_mut();
                if (api.function)(
                    env,
                    name.as_ptr().cast(),
                    name.len() - 1,
                    callback,
                    ptr::null_mut(),
                    &mut method,
                ) == 0
                {
                    (card.set_property)(env, function, name.as_ptr().cast(), method);
                }
            }
        }
        function
    } else {
        exports
    }
}
