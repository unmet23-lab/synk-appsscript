'use strict';
const path=require('node:path');
function windowsDirectory(value) {
  if(typeof value!=='string'||!value.trim()||/[\u0000-\u001f]/.test(value))return null;
  // Root-relative and drive-relative paths depend on the launching process. Device
  // namespaces are not per-user folders; keep redirected drive/UNC folders valid.
  if(!/^(?:[a-z]:[\\/]|[\\/]{2}(?![.?][\\/])[^\\/]+[\\/][^\\/]+(?:[\\/]|$))/i.test(value))return null;
  return path.win32.normalize(value);
}
function unavailable(code) {return Object.assign(new Error(code),{code});}
function resolveProgramRoot({platform,env={},getHome}={}) {
  if(platform!=='win32')return '/Applications';
  const provided=env.LOCALAPPDATA;
  if(provided!==undefined&&provided!==null&&!(typeof provided==='string'&&!provided.trim())) {
    const local=windowsDirectory(provided);
    if(!local)throw unavailable('INVALID_LOCAL_APP_DATA');
    return path.win32.join(local,'Programs');
  }
  // LOCALAPPDATA may be absent from a launcher environment. Electron appData is
  // Roaming on Windows, so use the documented per-user Local default, never it.
  let profile=windowsDirectory(env.USERPROFILE);
  if(!profile){try{profile=windowsDirectory(getHome?.());}catch{}}
  if(!profile)throw unavailable('INSTALLATION_ROOT_UNAVAILABLE');
  return path.win32.join(profile,'AppData','Local','Programs');
}
// Electron 44 for Windows can create a Start Menu shortcut and register a toast
// activator even on Notification.isSupported(). The shortcut name comes from the
// executable product name, so an isolated userData folder or AppID cannot protect it.
function ownsNativeNotifications({platform,packaged,smoke,executable,executableName,env,getHome},fs=require('node:fs')) {
  if(platform!=='win32')return true;
  if(!packaged||smoke||!executableName||!executable)return false;
  try {
    const win=path.win32;
    const programs=resolveProgramRoot({platform,env,getHome});
    const root=win.join(programs,executableName),file=executableName+'.exe';
    // A redirected user profile may put Programs on a different volume. Resolve
    // only that parent, not a link which redirects this product into a QA build.
    const physical=win.join(fs.realpathSync.native(programs),executableName,file).toLowerCase();
    const launched=win.normalize(executable).toLowerCase();
    if(launched!==win.join(root,file).toLowerCase()&&launched!==physical)return false;
    // Unpacked builds also have synk-install.json. Only the installer adds the uninstaller.
    if(!fs.lstatSync(win.join(root,'Uninstall '+executableName+'.exe')).isFile())return false;
    return fs.realpathSync.native(executable).toLowerCase()===physical;
  } catch {return false;}
}
module.exports={resolveProgramRoot,ownsNativeNotifications};
