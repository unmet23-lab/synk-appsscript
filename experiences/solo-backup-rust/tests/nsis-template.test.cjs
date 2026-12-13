'use strict';
// The machine-wide installer (STAGE1_DESIGN.md 4.2 「컴퓨터 전체 설치」): Tauri's own NSIS template, pinned by hash,
// with each of our changes applied exactly once; the hooks that run the machine setup; the bundle settings.
// The installer itself is built, installed and removed on a clean runner (workbackup-clean-windows).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { patched, changes, CHANGES, START_MENU, REMOVE_START_MENU, upstream: read } = require('../scripts/nsis-template.cjs');

const upstream = read();
// The end must be there too: a missing one would quietly run the block to the end of the file (카본 끝판 D1).
const block = (text, start, end) => {
  const at = text.indexOf(start); assert.ok(at >= 0, start);
  const stop = text.indexOf(end, at + start.length); assert.ok(stop > at, `${start} … ${end}`);
  return text.slice(at, stop);
};
// The hooks as NSIS reads them: whole-line and block comments out, so a step that is commented out (or only
// named in a comment) never counts (카본 끝판 D2). The hooks keep no comment after a statement on its line.
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((line) => !/^\s*[;#]/.test(line)).join('\n');
const hooksSource = fs.readFileSync(path.join(__dirname, '../src-tauri/nsis/hooks.nsh'), 'utf8').replace(/\r\n/g, '\n');
const hooks = code(hooksSource);
const macro = (name) => block(hooks, `!macro ${name}\n`, '!macroend');

// What each change must leave in the template. Every one fails if its change is taken out (checked below).
function properties(out) {
  const init = block(out, 'Function .onInit', 'FunctionEnd');
  // Our own assignment at function level (upstream only sets it inside the /P check), before the downgrade check (review GA5).
  const passive = init.search(/\$\{EndIf\}\n\n(?: *;[^\n]*\n)* {2}StrCpy \$PassiveMode 1\n/);
  const success = block(out, 'Function .onInstSuccess', 'FunctionEnd');
  const install = block(out, 'Section Install', 'SectionEnd');
  return {
    passive: passive > 0 && passive < init.indexOf('!if "${ALLOWDOWNGRADES}" == "false"'),
    programFiles: /\n {2}\$\{EndIf\}\n(?: *;[^\n]*\n)* {2}StrCpy \$INSTDIR "\$PROGRAMFILES64\\\$\{PRODUCTNAME\}"\n/.test(init),
    // Right after the WiX case, unconditionally: the existing version's uninstaller (which removes every user's runs) never runs.
    inPlace: /\$\{If\} \$WixMode = 1\n\s+Goto reinst_uninstall\n\s+\$\{EndIf\}\n(?: *;[^\n]*\n)* {2}Goto reinst_done\n/.test(block(out, 'Function PageLeaveReinstall', 'FunctionEnd')),
    noDesktop: !/CreateOrUpdateDesktopShortcut/.test(block(out, 'Section Install', 'SectionEnd')),
    checkedPayload: ['"" "${MAINBINARYNAME}.exe"', '"/a" "{{this.[1]}}"', '"/a" "{{this}}"'].every(args => install.includes('!insertmacro SWB_INSTALL_FILE ' + args)),
    // The app opens only through WorkBackupRun.exe --open-app (the shell's token, no fallback — review GA4), a silent install only with /R.
    openApp: /ClearErrors\n {2}\$\{GetOptions\} \$CMDLINE "\/R" \$R0\n {2}\$\{IfNot\} \$\{Silent\}\n {2}\$\{OrIfNot\} \$\{Errors\}\n {4}Exec '"\$INSTDIR\\WorkBackupRun\.exe" --open-app'\n {2}\$\{EndIf\}\n/.test(success)
      && !/nsis_tauri_utils::RunAsUser/.test(success),
    finishPage: /Function RunMainBinary\n(?: *;[^\n]*\n)* {2}Exec '"\$INSTDIR\\WorkBackupRun\.exe" --open-app'\nFunctionEnd/.test(out),
    // No Start menu shortcut is made, and one that points at this install goes, in any mode (SOLIO_ONE_CLIENT.md 3.4).
    noStartMenu: !/CreateOrUpdateStartMenuShortcut|CreateShortcut|MUI_STARTMENU_WRITE/.test(install)
      && /\n {2}!insertmacro IsShortcutTarget "\$SMPROGRAMS\\\$\{PRODUCTNAME\}\.lnk" "\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe"\n {2}Pop \$0\n {2}\$\{If\} \$0 = 1\n {4}!insertmacro UnpinShortcut "\$SMPROGRAMS\\\$\{PRODUCTNAME\}\.lnk"\n {4}Delete "\$SMPROGRAMS\\\$\{PRODUCTNAME\}\.lnk"\n {2}\$\{EndIf\}\n/.test(install),
  };
}

test('the upstream template is the pinned one and every change applies exactly once', () => {
  const out = patched(upstream);
  assert.equal(out.split('; SYNK:').length - 1, changes().length);
  assert.throws(() => patched(upstream + '\n'), /upstream NSIS template changed/);
  assert.equal(patched(upstream), out, 'the same input gives the same template');
});

test('an install shows only progress, lands in Program Files, updates in place and opens the app only as the person at the desktop', () => {
  const out = patched(upstream);
  assert.deepEqual(properties(out), { passive: true, programFiles: true, inPlace: true, noDesktop: true, checkedPayload: true, openApp: true, finishPage: true, noStartMenu: REMOVE_START_MENU });
  assert.doesNotMatch(out, /nsis_tauri_utils::RunAsUser/, 'no start that can fall back to the installer token is left');
  // Upstream has none of them, so each property is the change's own doing.
  assert.deepEqual(properties(upstream), { passive: false, programFiles: false, inPlace: false, noDesktop: false, checkedPayload: false, openApp: false, finishPage: false, noStartMenu: false });
});

test('taking out any one change fails a property', () => {
  const names = ['passive', 'programFiles', 'inPlace', 'noDesktop', 'openApp', 'finishPage', 'checkedPayload', 'noStartMenu'];
  const all = changes(true);
  assert.equal(all.length, names.length);
  all.forEach((change, index) => {
    let out = upstream;
    all.forEach((other, at) => { if (at !== index) out = out.replace(other.find, () => other.replace); });
    assert.equal(properties(out)[names[index]], false, change.why);
  });
});

test('the Start menu change is one switch, off by default: off, the installer makes the shortcut as before', () => {
  assert.equal(REMOVE_START_MENU, false, 'off until the notification test T-한몸1 passes on Windows 10 22H2 and 11 (SOLIO_ONE_CLIENT.md 2.7 · F8)');
  // The clean-Windows install check runs with test-support/ only and carries its own copy of the switch.
  const check = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'test-support', 'installer-check.ps1'), 'utf8');
  assert.match(check, new RegExp(`^\\$noStartMenu = \\$${REMOVE_START_MENU}\\r?$`, 'm'), 'installer-check.ps1 follows REMOVE_START_MENU');
  assert.doesNotMatch(check, /nsis-template\.cjs'?\)/, 'the install check does not read the template: the CI job has test-support/ only');
  assert.deepEqual(changes(true), [...CHANGES, START_MENU]);
  assert.deepEqual(changes(false), CHANGES);
  const off = patched(upstream, false), on = patched(upstream, true);
  assert.equal(off.split('; SYNK:').length - 1, CHANGES.length);
  assert.match(block(off, 'Section Install', 'SectionEnd'), /Call CreateOrUpdateStartMenuShortcut/);
  assert.equal(properties(off).noStartMenu, false);
  assert.equal(properties(on).noStartMenu, true);
  // Only the shortcut: every other change is the same either way.
  const { noStartMenu: _a, ...restOff } = properties(off), { noStartMenu: _b, ...restOn } = properties(on);
  assert.deepEqual(restOff, restOn);
  assert.equal(patched(upstream), off, 'the default is off');
  // The uninstaller's own clean-up of a shortcut is untouched either way.
  assert.match(block(on, 'Section Uninstall', 'SectionEnd'), /Delete "\$SMPROGRAMS\\\$\{PRODUCTNAME\}\.lnk"/);
});

// Every part there, first occurrences in this order — and each exactly once, so a step that comes again
// after a later one is caught as well (카본 끝판 D2).
const inOrder = (text, parts) => {
  const at = parts.map((part) => text.indexOf(part));
  return at.every((p, i) => p >= 0 && (i === 0 || p > at[i - 1])) && parts.every((part) => text.split(part).length === 2);
};
// Anything that stops NSIS — with or without a message, in any case (카본 끝판 D3).
const STOP = /\b(?:Abort|Quit)\b/gi;

test('the hooks keep runs from starting, never overwrite a mapped executable, ask first, and an update never removes tasks', () => {
  // Install: marker, then everything closed (an install never asks), then both executables moved aside before the template writes the new ones (review GA3).
  assert.ok(inOrder(macro('NSIS_HOOK_PREINSTALL'), ['SWB_MARK_INSTALLING', 'SWB_CLOSE\n', 'SWB_SET_ASIDE "WorkBackupRun.exe"', 'SWB_SET_ASIDE "${MAINBINARYNAME}.exe"']));
  assert.match(macro('SWB_SET_ASIDE name'), /Rename "\$INSTDIR\\\$\{name\}" "\$INSTDIR\\\$\{name\}\.old"/);
  // The helper is asked for after the machine setup and never stops the install: its exit is only written down (4.2 「도우미」).
  assert.match(macro('NSIS_HOOK_POSTINSTALL'), /ExecWait '"\$INSTDIR\\WorkBackupRun\.exe" --register-helper' \$0\n\s*\$\{If\} \$0 <> 0\n\s*DetailPrint "SYNK: --register-helper exit \$0"\n\s*\$\{EndIf\}\n/);
  assert.doesNotMatch(hooks, /ProgramData|\$APPDATA\\\.\.\\SynkWorkBackup|CreateDirectory[^\n]*SynkWorkBackup/i, 'the installer never makes the helper\'s data folder');
  // Kept out of the installed apps list on every install, in the 64-bit machine key the template writes, the view put back
  // after (SOLIO_ONE_CLIENT.md 3.4).
  assert.ok(inOrder(macro('NSIS_HOOK_POSTINSTALL'), ['SetRegView 64\n', 'WriteRegDWORD HKLM "${UNINSTKEY}" "SystemComponent" 1\n', 'SetRegView lastused\n', 'ExecWait \'"$INSTDIR\\WorkBackupRun.exe" --install\' $0']));
  assert.match(fs.readFileSync(path.join(__dirname, '../src-tauri/nsis/upstream-installer.nsi'), 'utf8'), /!define UNINSTKEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\$\{PRODUCTNAME\}"/);
  assert.doesNotMatch(hooks, /SystemComponent" 0|DeleteRegValue[^\n]*SystemComponent/);
  assert.ok(inOrder(macro('NSIS_HOOK_POSTINSTALL'), ['ExecWait \'"$INSTDIR\\WorkBackupRun.exe" --install\' $0', 'ExecWait \'"$INSTDIR\\WorkBackupRun.exe" --register-helper\' $0','Delete /REBOOTOK "$INSTDIR\\WorkBackupRun.exe.old"',
    'Delete /REBOOTOK "$INSTDIR\\${MAINBINARYNAME}.exe.old"', 'Delete "$INSTDIR\\.installing"']));
  // A stopped install puts the moved executables back, drops a moved copy whose new file was written, and lets runs start again (re-review GA1 · GA3).
  const failed = block(hooks, 'Function .onInstFailed\n', 'FunctionEnd');
  assert.ok(inOrder(failed, ['SWB_PUT_BACK "WorkBackupRun.exe"', 'SWB_PUT_BACK "WorkBackup.exe"', 'Delete "$INSTDIR\\.installing"']));
  // Put back only where the new file is not there (카본 끝판 D4): with the test turned round the moved copy would be deleted instead.
  assert.ok(inOrder(macro('SWB_PUT_BACK name'), ['${IfNot} ${FileExists} "$INSTDIR\\${name}"\n', '${AndIf} ${FileExists} "$INSTDIR\\${name}.old"\n',
    'Rename "$INSTDIR\\${name}.old" "$INSTDIR\\${name}"', '${EndIf}', 'Delete /REBOOTOK "$INSTDIR\\${name}.old"']));
  // A file the installer cannot write is never skipped (NSIS skips it by default — a silent install then reports success over
  // mixed files; Fable 5.2 design review 1): set before any macro, and nothing turns overwriting off.
  assert.ok(hooks.indexOf('\nAllowSkipFiles off\n') > 0 && hooks.indexOf('\nAllowSkipFiles off\n') < hooks.indexOf('!macro '), 'AllowSkipFiles off at the top');
  const checked = macro('SWB_INSTALL_FILE attributes name source');
  assert.ok(inOrder(checked, ['${If} $SwbExplicitPassive == 1', 'Call SwbPrepareFileAttributes', 'ClearErrors', 'SetOverwrite try',
    'SetOverwrite lastused', '${If} ${Errors}', 'Call .onInstFailed', 'SetErrorLevel 2', 'Quit', '${Else}']));
  assert.equal(checked.split('File ${attributes} "/oname=${name}" "${source}"').length, 3);
  assert.doesNotMatch(hooks.replace(checked, '') + patched(upstream), /^\s*SetOverwrite\b/m);
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../src-tauri/tauri.conf.json'), 'utf8'));
  assert.equal(`${config.mainBinaryName}.exe`, 'WorkBackup.exe', 'the name written out in .onInstFailed is the window app');
  // Uninstall: everything closed first (the one question there is — a cancel stops before anything changed), then the marker,
  // and nothing after the marker asks or stops (review GA1 · re-review c).
  const before = macro('NSIS_HOOK_PREUNINSTALL');
  const uninstall = 'ExecWait \'"$INSTDIR\\WorkBackupRun.exe" --uninstall\' $0';
  assert.ok(inOrder(before, ['SWB_CLOSE\n', 'SWB_MARK_INSTALLING', uninstall]));
  assert.doesNotMatch(before.slice(before.indexOf('SWB_MARK_INSTALLING')), /CheckIfAppIsRunning|SWB_CLOSE|MessageBox|\bAbort\b|\bQuit\b/i, 'nothing after the marker asks or stops');
  assert.match(before, /\$\{If\} \$UpdateMode <> 1\n\s+ExecWait '"\$INSTDIR\\WorkBackupRun\.exe" --uninstall' \$0/);
  // After the marker the template's own check closes without asking (Fable 5.2 review 5); the setting comes back first thing after.
  assert.ok(inOrder(before, ['SWB_MARK_INSTALLING', 'StrCpy $SwbPassiveMode $PassiveMode', 'StrCpy $PassiveMode 1', uninstall]));
  assert.equal(before.split('StrCpy $PassiveMode').length - 1, 1, 'the setting is not put back before --uninstall');
  assert.match(macro('NSIS_HOOK_POSTUNINSTALL'), /^!macro NSIS_HOOK_POSTUNINSTALL\n\s*StrCpy \$PassiveMode \$SwbPassiveMode\n/);
  assert.match(block(hooks, 'Function un.onUninstFailed\n', 'FunctionEnd'), /Delete "\$INSTDIR\\\.installing"/);
  // Both moved executables, or the install folder the RMDir removes only when empty stays (카본 끝판 D5).
  assert.ok(inOrder(macro('NSIS_HOOK_POSTUNINSTALL'), ['Delete "$INSTDIR\\.installing"', 'Delete /REBOOTOK "$INSTDIR\\WorkBackupRun.exe.old"',
    'Delete /REBOOTOK "$INSTDIR\\${MAINBINARYNAME}.exe.old"', 'RMDir "$INSTDIR"', 'DeleteRegKey HKLM "${MANUPRODUCTKEY}"']));
  // The 「다시 깔기」 work folder goes on an uninstall, before the install folder, and stays through an update (4.6b).
  assert.match(macro('NSIS_HOOK_POSTUNINSTALL'), /\$\{If\} \$UpdateMode <> 1\n(\s*;[^\n]*\n)*\s*RMDir \/r "\$INSTDIR\\reinstall-work"\n\s*\$\{EndIf\}\n\s*RMDir "\$INSTDIR"/);
  // One Restart Manager session over all four images: one question at most, on the first pass only, and every stop takes the
  // install's marker away itself first, so no failure window holds it (re-review c GA2 · GA3).
  assert.ok(inOrder(macro('SWB_CLOSE'), ['$(appRunning)', '$(appRunningOkKill)', '$(failedToKillApp)', 'SWB_CLOSE_PASS 1', 'SWB_CLOSE_PASS 0']));
  const pass = macro('SWB_CLOSE_PASS ask');
  for (const exe of ['${MAINBINARYNAME}.exe', 'WorkBackupRun.exe', 'resources\\node.exe', 'resources\\restic.exe']) {
    assert.ok(pass.includes(`RestartManager_RegisterFile $R0 "$INSTDIR\\${exe}"`), exe);
  }
  assert.equal(pass.split('MessageBox').length - 1, 1);
  assert.match(block(pass, '!if "${ask}" == "1"', '!endif'), /\$\{IfNot\} \$\{Silent\}\n\s+\$\{AndIf\} \$PassiveMode != 1\n\s+\$\{AndIf\} \$\{Cmd\} `MessageBox MB_OKCANCEL/, 'asks only on the first pass, never silent or passive');
  const stops = [...pass.matchAll(STOP)].map((m) => m.index);
  assert.equal(stops.length, 1, 'only a user cancellation stops directly');
  assert.equal([...macro('SWB_CLOSE').matchAll(STOP)].length, 0, 'the passes are the only stops');
  for (const at of stops) assert.match(pass.slice(0, at), /Delete "\$INSTDIR\\\.installing"\n\s*$/, 'every stop takes the marker away first');
  // When another session holds the files, the message says so (Restart Manager cannot close another session's processes — review 4).
  assert.match(pass, /\n\s+\$\{If\} \$3 <> 0\n\s+StrCpy \$R3 "다른 사용자가 [^"]+"\n\s+\$\{EndIf\}\n\s+!insertmacro SWB_FAIL_BUSY "\$R3"/);
  // Except on the first pass: there another session leaves the marker 3 seconds, so an MCP server there can see it and
  // end, and the second pass tries again (엔진 쪽 세션 제안, 11-18). It is the pass's only wait, and its other failures stop.
  assert.match(pass, /IntOp \$3 \$3 & \$\{RmRebootReasonSessionMismatch\}\n\s+!if "\$\{ask\}" == "1"\n(\s*;[^\n]*\n)*\s+\$\{If\} \$3 <> 0\n\s+Sleep 3000\n\s+\$\{Else\}\n\s+!endif\n\s+!insertmacro RestartManager_EndSession \$R0\n/);
  assert.match(pass, /SWB_FAIL_BUSY "\$R3"\n\s+!if "\$\{ask\}" == "1"\n\s+\$\{EndIf\}\n\s+!endif\n\s+\$\{EndIf\}/);
  assert.equal(pass.split('Sleep').length - 1, 1);
  assert.doesNotMatch(macro('SWB_CLOSE') + pass, /\bGoto\b|^\s*\w+:\s*$/m, 'no hand-written labels: the pass goes in twice');
  // The template's own check (a session and a question per file, its stop after our marker) is not used by the hooks.
  assert.doesNotMatch(hooks, /CheckIfAppIsRunning/);
  assert.match(macro('SWB_MARK_INSTALLING'), /FileOpen \$0 "\$INSTDIR\\\.installing" w/);
  // Functions are read before the template's defines: no define may appear in them.
  for (const name of ['.onInstFailed', 'un.onUninstFailed']) assert.doesNotMatch(block(hooks, `Function ${name}\n`, 'FunctionEnd'), /\$\{[A-Z]+\}/, name);
  // The template has no failure callbacks of its own, so these are the ones that run.
  assert.doesNotMatch(upstream, /Function (?:\.onInstFailed|un\.onUninstFailed)\b/);
  // The marker the hooks write is the one the run executable reads.
  assert.match(fs.readFileSync(path.join(__dirname, '../src-tauri/backup-core/src/platform.rs'), 'utf8'), /pub const INSTALLING: &str = "\.installing";/);
});

// A 0.8.0 → 0.9.0 update stopped (silent install exit 2) on resources\WorkBackupInventory.exe that an inventory left
// running after its worker had ended still held (현장노트 백업_업로드 2026-12-07). The inventory and the planner the
// worker starts are closed apart from the four images, best effort; moved aside, checked, so one that cannot be moved stops
// the install with everything put back; put back whole on a failure; and cleaned up after (GPT GA2 · GA3).
test('the inventory and the planner are closed apart, moved aside with a check, put back whole on a failure and cleaned up', () => {
  const HELPERS = ['resources\\WorkBackupInventory.exe', 'resources\\WorkBackupPlanner.exe'];
  const CORE = ['${MAINBINARYNAME}.exe', 'WorkBackupRun.exe', 'resources\\node.exe', 'resources\\restic.exe'];
  // The passes keep the four images only: another user's session holding a helper that only reads never stops the install there.
  const pass = macro('SWB_CLOSE_PASS ask');
  assert.equal(pass.split('RestartManager_RegisterFile').length - 1, 4);
  assert.equal(pass.split('IntOp $R4 $R4 | $0').length - 1, 4);
  for (const exe of CORE) assert.ok(pass.includes(`RestartManager_RegisterFile $R0 "$INSTDIR\\${exe}"`), exe);
  assert.doesNotMatch(pass, /WorkBackupInventory|WorkBackupPlanner/);
  // Updates rename the helpers without stopping the scan or any unrelated process with a file
  // handle. Uninstall still closes the helpers before removing their images.
  assert.doesNotMatch(macro('SWB_CLOSE') + macro('NSIS_HOOK_PREINSTALL'), /SWB_CLOSE_HELPERS/);
  assert.ok(inOrder(macro('NSIS_HOOK_PREUNINSTALL'), ['SWB_CLOSE\n', 'SWB_CLOSE_HELPERS\n', 'SWB_MARK_INSTALLING']));
  const helpers = macro('SWB_CLOSE_HELPERS');
  // Registered only where the file is (versions before them have none), and the list is read only if one was registered.
  for (const exe of HELPERS) {
    const guard = `\${If} \${FileExists} "$INSTDIR\\${exe}"\n      !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\\${exe}"\n      \${If} $0 = 0\n        StrCpy $R4 1\n      \${EndIf}\n    \${EndIf}\n`;
    assert.ok(helpers.includes(guard), `${exe} registered only where it is`);
  }
  assert.equal(helpers.split('RestartManager_RegisterFile').length - 1, 2);
  assert.doesNotMatch(helpers, /node\.exe|restic\.exe|WorkBackupRun\.exe|MAINBINARYNAME/, 'only the helpers');
  assert.ok(inOrder(helpers, ['RestartManager_StartSession $R0', 'StrCpy $R4 0', ...HELPERS.map((exe) => `RestartManager_RegisterFile $R0 "$INSTDIR\\${exe}"`),
    '${If} $R4 = 1', 'RmGetList', '${If} $0 = ${ERROR_MORE_DATA}', `RmShutdown(p R0, i \${RmForceShutdown}, p 0)`, 'RestartManager_EndSession $R0']));
  // Best effort: never asks, never stops, never takes the marker away.
  assert.equal([...helpers.matchAll(STOP)].length, 0);
  assert.doesNotMatch(helpers, /MessageBox|\.installing|Sleep|\bGoto\b|^\s*\w+:\s*$/m);
  // Moved aside after the marker, the closing and the two executables, before the template writes anything, each checked.
  const pre = macro('NSIS_HOOK_PREINSTALL');
  assert.ok(inOrder(pre, ['SWB_MARK_INSTALLING', 'SWB_CLOSE\n', 'SWB_SET_ASIDE "WorkBackupRun.exe"', 'SWB_SET_ASIDE "${MAINBINARYNAME}.exe"',
    `SWB_SET_ASIDE_HELPER "${HELPERS[0]}" $SwbInvOld "" ""`, `SWB_SET_ASIDE_HELPER "${HELPERS[1]}" $SwbPlanOld "${HELPERS[0]}" $SwbInvOld`]));
  assert.doesNotMatch(pre, /SWB_SET_ASIDE "resources\\/, 'the helpers only through the checked move');
  // The checked move: where this attempt put it starts empty; only a helper that is there is moved; the plain .old name is
  // freed if it can be, and where an earlier update's copy still holds it (running in another session), a numbered name that is
  // free is taken instead, so the install does not stop over it (GPT GA2). If the file is still there the rename failed, so what
  // was moved before comes back from where it really went, the marker goes, and only then the install stops.
  const aside = macro('SWB_SET_ASIDE_HELPER name dest earlier earlierDest');
  assert.ok(inOrder(aside, ['StrCpy ${dest} ""\n', '${If} ${FileExists} "$INSTDIR\\${name}"\n', 'Delete "$INSTDIR\\${name}.old"\n', 'StrCpy $R5 "$INSTDIR\\${name}.old"\n',
    '${If} ${FileExists} "$R5"\n', '${For} $R6 1 99\n', 'StrCpy $R5 "$INSTDIR\\${name}.old.$R6"\n', '${ExitFor}', '${Next}',
    'Rename "$INSTDIR\\${name}" "$R5"', '${IfNot} ${FileExists} "$INSTDIR\\${name}"\n', 'StrCpy ${dest} "$R5"\n', '${Else}',
    '!if "${earlier}" != ""', '${If} ${earlierDest} != ""\n', 'Rename "${earlierDest}" "$INSTDIR\\${earlier}"', '!endif',
    'SWB_UNDO_ASIDE "${MAINBINARYNAME}.exe"', 'SWB_UNDO_ASIDE "WorkBackupRun.exe"', 'SWB_FAIL_BUSY "백업 도우미']));
  // The numbered name is the first one free, and the rename is tried only into a name that is free, so a stale copy is never
  // overwritten or taken.
  assert.match(aside, /StrCpy \$R5 "\$INSTDIR\\\$\{name\}\.old\.\$R6"\n\s*\$\{IfNot\} \$\{FileExists\} "\$R5"\n\s*\$\{ExitFor\}\n/);
  assert.match(aside, /\$\{IfNot\} \$\{FileExists\} "\$R5"\n\s*Rename "\$INSTDIR\\\$\{name\}" "\$R5"\n/);
  assert.doesNotMatch(aside, /SWB_SET_ASIDE "|SWB_UNDO_ASIDE "\$\{earlier\}"|Delete[^\n]*\.old\./, 'an earlier update\'s numbered copy is never deleted here');
  assert.doesNotMatch(aside, STOP, 'all helper failures use the common exit');
  const busy = macro('SWB_FAIL_BUSY message');
  assert.match(busy, /Delete "\$INSTDIR\\\.installing"\n\s+ClearErrors\n\s+\$\{GetOptions\} \$CMDLINE "\/P" \$0\n\s+\$\{IfNot\} \$\{Errors\}\n\s+\$\{OrIf\} \$\{Silent\}\n\s+SetErrorLevel 2\n\s+Quit\n\s+\$\{EndIf\}\n\s+Abort "\$\{message\}"/, 'both exits release the marker, and unattended mode never opens the failure page');
  // Undo puts a moved copy back only where nothing is in its place.
  assert.ok(inOrder(macro('SWB_UNDO_ASIDE name'), ['${IfNot} ${FileExists} "$INSTDIR\\${name}"\n', '${AndIf} ${FileExists} "$INSTDIR\\${name}.old"\n',
    'Rename "$INSTDIR\\${name}.old" "$INSTDIR\\${name}"', '${EndIf}']));
  assert.doesNotMatch(macro('SWB_UNDO_ASIDE name'), /Delete/);
  // A stopped install puts back only what this attempt moved, from where it went, before runs may start again: a stale copy an
  // earlier update left is never put over the installed one (no flag needed — an empty place means nothing was moved).
  const failed = block(hooks, 'Function .onInstFailed\n', 'FunctionEnd');
  assert.ok(inOrder(failed, ['SWB_PUT_BACK "WorkBackupRun.exe"', 'SWB_PUT_BACK "WorkBackup.exe"',
    `SWB_PUT_BACK_HELPER "${HELPERS[0]}" $SwbInvOld`, `SWB_PUT_BACK_HELPER "${HELPERS[1]}" $SwbPlanOld`, 'Delete "$INSTDIR\\.installing"']));
  assert.doesNotMatch(failed, /SWB_PUT_BACK "resources\\/, 'the helpers never through the put-back that drops the moved copy');
  assert.doesNotMatch(hooks, /SwbHelpersMoved/);
  assert.match(hooks, /^Var SwbInvOld$/m);
  assert.match(hooks, /^Var SwbPlanOld$/m);
  // The variables are declared before the failure callback that reads them.
  assert.ok(hooks.indexOf('Var SwbPlanOld') < hooks.indexOf('Function .onInstFailed'));
  // The new one may be cut short (a full disk): it goes first, the moved copy comes back where its place is free, and the moved
  // copy is never deleted. Nothing when this attempt moved nothing.
  const back = macro('SWB_PUT_BACK_HELPER name from');
  assert.ok(inOrder(back, ['${If} ${from} != ""\n', '${AndIf} ${FileExists} "${from}"\n', '${If} ${FileExists} "$INSTDIR\\${name}"\n', 'Delete "$INSTDIR\\${name}"\n',
    '${IfNot} ${FileExists} "$INSTDIR\\${name}"\n', 'Rename "${from}" "$INSTDIR\\${name}"']));
  assert.doesNotMatch(back, /Delete[^\n]*(?:\.old|\$\{from\})/, 'the moved copy is kept if it cannot come back');
  assert.doesNotMatch(back, /\.old/, 'never a fixed .old name: only where this attempt put it');
  // The executables' put-back is unchanged.
  assert.ok(inOrder(macro('SWB_PUT_BACK name'), ['${IfNot} ${FileExists} "$INSTDIR\\${name}"\n', '${AndIf} ${FileExists} "$INSTDIR\\${name}.old"\n',
    'Rename "$INSTDIR\\${name}.old" "$INSTDIR\\${name}"', '${EndIf}', 'Delete /REBOOTOK "$INSTDIR\\${name}.old"']));
  // A finished install drops the moved copies (at the next restart if one is still mapped), before the marker goes.
  assert.ok(inOrder(macro('NSIS_HOOK_POSTINSTALL'), ['Delete /REBOOTOK "$INSTDIR\\WorkBackupRun.exe.old"', 'Delete /REBOOTOK "$INSTDIR\\${MAINBINARYNAME}.exe.old"',
    ...HELPERS.map((exe) => `Delete /REBOOTOK "$INSTDIR\\${exe}.old"`), ...HELPERS.map((exe) => `Delete /REBOOTOK "$INSTDIR\\${exe}.old.*"`),
    '${If} $SwbInvOld != ""\n', 'Delete /REBOOTOK "$SwbInvOld"', '${If} $SwbPlanOld != ""\n', 'Delete /REBOOTOK "$SwbPlanOld"', 'Delete "$INSTDIR\\.installing"']));
  // An uninstall drops them too, numbered ones included, and on a real uninstall the helpers themselves at the next restart (one
  // still running in another session kept its file through the template's plain Delete — GPT GA1); then the resources folder
  // they kept (the template removed it before this hook), at the next restart if it is not empty yet, before the install folder,
  // likewise.
  const post = macro('NSIS_HOOK_POSTUNINSTALL');
  assert.ok(inOrder(post, ['Delete /REBOOTOK "$INSTDIR\\${MAINBINARYNAME}.exe.old"',
    ...HELPERS.map((exe) => `Delete /REBOOTOK "$INSTDIR\\${exe}.old"`), ...HELPERS.map((exe) => `Delete /REBOOTOK "$INSTDIR\\${exe}.old.*"`),
    ...HELPERS.map((exe) => `Delete /REBOOTOK "$INSTDIR\\${exe}.uninst.*"`),
    ...HELPERS.map((exe) => `!insertmacro SWB_RETIRE_ON_UNINSTALL "${exe}"\n`), 'RMDir "$INSTDIR\\resources"\n', 'RMDir /REBOOTOK "$INSTDIR\\resources"\n',
    'RMDir /r "$INSTDIR\\reinstall-work"', 'RMDir "$INSTDIR"\n', 'RMDir /REBOOTOK "$INSTDIR"\n', 'DeleteRegKey HKLM "${MANUPRODUCTKEY}"']));
  // The helpers themselves only on a real uninstall, never on an in-place update, and never at their own path: a reinstall
  // before the restart would lose its new helper there (GPT 3차 GA1). They move to an unused .uninst.N name, and only that
  // name is set for the restart, once the move really happened.
  assert.match(post, /\$\{If\} \$UpdateMode <> 1\n(\s*;[^\n]*\n)*\s*!insertmacro SWB_RETIRE_ON_UNINSTALL "resources\\WorkBackupInventory\.exe"\n\s*!insertmacro SWB_RETIRE_ON_UNINSTALL "resources\\WorkBackupPlanner\.exe"\n\s*\$\{EndIf\}\n/);
  for (const exe of HELPERS) assert.ok(!post.includes(`Delete /REBOOTOK "$INSTDIR\\${exe}"`), `${exe} is never set for the restart at its own path`);
  const retire = macro('SWB_RETIRE_ON_UNINSTALL name');
  assert.doesNotMatch(retire, /Delete[^\n]*"\$INSTDIR\\\$\{name\}"/, 'the original path is never deleted, now or at the restart');
  assert.ok(inOrder(retire, ['${If} ${FileExists} "$INSTDIR\\${name}"', '${For} $R6 1 99', '${IfNot} ${FileExists} "$INSTDIR\\${name}.uninst.$R6"',
    'StrCpy $R5 "$INSTDIR\\${name}.uninst.$R6"', '${ExitFor}', '${If} $R5 != ""', 'Rename "$INSTDIR\\${name}" "$R5"',
    '${IfNot} ${FileExists} "$INSTDIR\\${name}"\n', '${AndIf} ${FileExists} "$R5"', 'Delete /REBOOTOK "$R5"']));
  assert.equal(retire.split('/REBOOTOK').length - 1, 1, 'only the moved name goes at the restart');
  // No install ever writes or moves anything to a .uninst name, so a reinstall's helper is never the one set to go.
  assert.ok(!macro('NSIS_HOOK_PREINSTALL').includes('.uninst') && !macro('SWB_SET_ASIDE_HELPER name dest earlier earlierDest').includes('.uninst'));
  assert.match(post, /RMDir "\$INSTDIR\\resources"\n\s*\$\{If\} \$UpdateMode <> 1\n\s*\$\{AndIf\} \$\{FileExists\} "\$INSTDIR\\resources\\\*\.\*"\n\s*RMDir \/REBOOTOK "\$INSTDIR\\resources"\n\s*\$\{EndIf\}\n/);
  assert.match(post, /RMDir "\$INSTDIR"\n\s*\$\{If\} \$UpdateMode <> 1\n\s*\$\{If\} \$\{FileExists\} "\$INSTDIR\\\*\.\*"\n\s*RMDir \/REBOOTOK "\$INSTDIR"\n\s*\$\{EndIf\}\n/);
  assert.doesNotMatch(post, /RMDir \/r \/REBOOTOK|RMDir \/REBOOTOK \/r/, 'never a whole tree at the next restart');
  // The staged bundle really carries them at these places (stage-resources.cjs puts them at the resources root).
  const stage = fs.readFileSync(path.join(__dirname, '../scripts/stage-resources.cjs'), 'utf8');
  assert.match(stage, /for\(const name of \['WorkBackupInventory\.exe','WorkBackupPlanner\.exe'\]\)await put\(name,/);
});

test('the bundle is the machine-wide Korean NSIS installer without downgrades, its staged paths given by the build', () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../src-tauri/tauri.conf.json'), 'utf8'));
  assert.equal(config.identifier, 'im.synk.workbackup');
  assert.equal(config.mainBinaryName, 'WorkBackup');
  assert.equal(config.bundle.active, true);
  assert.deepEqual(config.bundle.targets, ['nsis']);
  assert.equal(config.bundle.windows.allowDowngrades, false);
  assert.deepEqual(config.bundle.windows.nsis, { installMode: 'perMachine', languages: ['Korean'] });
  assert.equal(config.bundle.resources, undefined, 'build.ps1 gives the staged resources, so a plain cargo build needs none');
  const build = fs.readFileSync(path.join(__dirname, '../scripts/build.ps1'), 'utf8');
  assert.match(build, /tauri build --ci --bundles nsis --config \$bundleConfig -- --locked/);
  assert.match(build, /nsis-template\.cjs/);
});
