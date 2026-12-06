; SYNK 업무 백업 — what the machine-wide installer adds to Tauri's NSIS template
; (STAGE1_DESIGN.md 4.2 「컴퓨터 전체 설치」). The machine setup itself is WorkBackupRun.exe
; --install / --uninstall, run here with the installer's administrator token.
!include LogicLib.nsh

; A file the installer cannot write is never skipped: the question is retry or cancel, and a silent install
; stops (NSIS 3.13: with skipping allowed — the default — a silent install answers 「ignore」 and reports
; success over new and old files mixed, which the resource manifest then refuses at every run; Fable 5.2
; design review 1). The failure callback below then puts the executables back and takes the marker away.
AllowSkipFiles off

; While the marker is in the install folder (administrators-only writes), a run of the installed version
; ends at once, before it touches its lock, state or resources, and the window app does not start, so
; nothing starts and holds the files during an install or an uninstall (review GA3). Nothing after the
; marker asks or stops without first taking it away again (re-review c — NSIS calls the failure callbacks
; only when the failure window is closed); one left by a crash stops mattering after 30 minutes.
!macro SWB_MARK_INSTALLING
  ClearErrors
  FileOpen $0 "$INSTDIR\.installing" w
  ${IfNot} ${Errors}
    FileClose $0
  ${EndIf}
!macroend

; /P shows progress but is unattended. Abort alone leaves a failure page waiting for someone.
; Both callers have finished their rollback before releasing the marker here.
!macro SWB_FAIL_BUSY message
  Delete "$INSTDIR\.installing"
  ClearErrors
  ${GetOptions} $CMDLINE "/P" $0
  ${IfNot} ${Errors}
  ${OrIf} ${Silent}
    SetErrorLevel 2
    Quit
  ${EndIf}
  Abort "${message}"
!macroend

Var SwbExplicitPassive
Var SwbFileTarget
; SetOverwrite on clears the read-only bit before writing. Keep that behavior on the checked
; extraction path too, including for a read-only file that needs repairing.
Function SwbPrepareFileAttributes
  System::Call 'kernel32::GetFileAttributesW(w "$SwbFileTarget") i.r0'
  ${If} $0 != -1
    IntOp $1 $0 & 1
    ${If} $1 != 0
      IntOp $0 $0 & 0xFFFFFFFE
      System::Call 'kernel32::SetFileAttributesW(w "$SwbFileTarget", i r0)'
    ${EndIf}
  ${EndIf}
FunctionEnd

; NSIS File ordinarily prompts on a sharing violation. For /P the progress window stays
; visible but every failed open must roll back and return an error without waiting for input.
!macro SWB_INSTALL_FILE attributes name source
  ${If} $SwbExplicitPassive == 1
    StrCpy $SwbFileTarget "$INSTDIR\${name}"
    Call SwbPrepareFileAttributes
    ClearErrors
    SetOverwrite try
    File ${attributes} "/oname=${name}" "${source}"
    SetOverwrite lastused
    ${If} ${Errors}
      DetailPrint "SYNK: 파일 교체 실패 $SwbFileTarget"
      Call .onInstFailed
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${Else}
    File ${attributes} "/oname=${name}" "${source}"
  ${EndIf}
!macroend

; One pass of Restart Manager over the four images an installed version runs — the window app, the run
; executable, the worker (resources\node.exe) and restic — in one session, so there is one question at
; most. `ask` is 1 on the first pass only; an install is always passive and closes at once, an uninstall
; from Settings asks. A cancel, or a closing that fails (another user's session, no right to close it),
; takes the install's marker away itself and only then stops: so no failure window holds it, and an
; uninstall stops before anything changed (its marker comes after). If Restart Manager itself cannot be
; used this does nothing, as the template's own check does.
!macro SWB_CLOSE_PASS ask
  !insertmacro RestartManager_StartSession $R0
  ${If} $R0 != ""
    StrCpy $R4 0
    !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\${MAINBINARYNAME}.exe"
    IntOp $R4 $R4 | $0
    !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\WorkBackupRun.exe"
    IntOp $R4 $R4 | $0
    !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\resources\node.exe"
    IntOp $R4 $R4 | $0
    !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\resources\restic.exe"
    IntOp $R4 $R4 | $0
    ${If} $R4 = 0
      System::Call 'RSTRTMGR::RmGetList(p R0, *i .r1, *i .r2, p 0, *i .r3) i .r0'
      ${If} $0 = ${ERROR_MORE_DATA}
        !if "${ask}" == "1"
          ${IfNot} ${Silent}
          ${AndIf} $PassiveMode != 1
          ${AndIf} ${Cmd} `MessageBox MB_OKCANCEL "$R2" /SD IDOK IDCANCEL`
            !insertmacro RestartManager_EndSession $R0
            Delete "$INSTDIR\.installing"
            Abort "$R1"
          ${EndIf}
        !endif
        System::Call 'RSTRTMGR::RmShutdown(p R0, i ${RmForceShutdown}, p 0) i .r0'
        ${If} $0 <> 0
          ; Restart Manager cannot close another session's processes — on a PC where people switch users, the
          ; window app left in someone else's tray. Say so, so the person knows what to do (Fable 5.2 review 4).
          IntOp $3 $3 & ${RmRebootReasonSessionMismatch}
          !if "${ask}" == "1"
          ; On the first pass, though, the marker stays 3 seconds first: an MCP server an AI tool started in the other
          ; session ends by itself on seeing it (mcp.rs looks every 2 seconds), and the second pass, in a fresh
          ; session, tries again. A window app there still stops that pass (엔진 쪽 세션 제안, 11-18).
          ${If} $3 <> 0
            Sleep 3000
          ${Else}
          !endif
            !insertmacro RestartManager_EndSession $R0
            ${If} $3 <> 0
              StrCpy $R3 "다른 사용자가 이 컴퓨터에 로그인해 ${PRODUCTNAME}을 쓰고 있습니다. 그 사용자가 로그아웃한 뒤 다시 해 주세요."
            ${EndIf}
            !insertmacro SWB_FAIL_BUSY "$R3"
          !if "${ask}" == "1"
          ${EndIf}
          !endif
        ${EndIf}
      ${EndIf}
    ${EndIf}
    !insertmacro RestartManager_EndSession $R0
  ${EndIf}
!macroend

; Closes everything of the installed version: a first pass that may ask, then a second in a fresh session
; that does not, for what started while the question was open and for another session's MCP server that the
; first pass gave 3 seconds to see the marker.
!macro SWB_CLOSE
  nsis_tauri_utils::StrReplace "$(appRunning)" "{{product_name}}" "${PRODUCTNAME}"
  Pop $R1
  nsis_tauri_utils::StrReplace "$(appRunningOkKill)" "{{product_name}}" "${PRODUCTNAME}"
  Pop $R2
  nsis_tauri_utils::StrReplace "$(failedToKillApp)" "{{product_name}}" "${PRODUCTNAME}"
  Pop $R3
  !insertmacro SWB_CLOSE_PASS 1
  !insertmacro SWB_CLOSE_PASS 0
!macroend

; The read-only inventory and planner the worker starts (resources\WorkBackupInventory.exe, WorkBackupPlanner.exe), in a
; Restart Manager session of their own on uninstall only. An update can rename the mapped images and let both
; scans finish. Registering their paths on update would close unrelated processes holding a file handle too.
; One left running after its worker ended once held its file through a
; 0.8.0 → 0.9.0 update (silent install exit 2, 현장노트 백업_업로드 2026-12-07). Not in the passes above, where another
; user's session would stop the install over a helper that only reads (GPT GA2); one left there is moved aside instead
; (SWB_SET_ASIDE_HELPER). Registered only where they are: versions before them have none. Never asks, never stops.
!macro SWB_CLOSE_HELPERS
  !insertmacro RestartManager_StartSession $R0
  ${If} $R0 != ""
    StrCpy $R4 0
    ${If} ${FileExists} "$INSTDIR\resources\WorkBackupInventory.exe"
      !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\resources\WorkBackupInventory.exe"
      ${If} $0 = 0
        StrCpy $R4 1
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\resources\WorkBackupPlanner.exe"
      !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\resources\WorkBackupPlanner.exe"
      ${If} $0 = 0
        StrCpy $R4 1
      ${EndIf}
    ${EndIf}
    ${If} $R4 = 1
      System::Call 'RSTRTMGR::RmGetList(p R0, *i .r1, *i .r2, p 0, *i .r3) i .r0'
      ${If} $0 = ${ERROR_MORE_DATA}
        System::Call 'RSTRTMGR::RmShutdown(p R0, i ${RmForceShutdown}, p 0) i .r0'
      ${EndIf}
    ${EndIf}
    !insertmacro RestartManager_EndSession $R0
  ${EndIf}
!macroend

; The two executables are moved aside before the new ones are written, not overwritten: a run a trigger
; starts in between maps WorkBackupRun.exe for the moment it takes to see the marker, and a mapped image
; can be renamed but not overwritten (re-review GA3). A trigger that fires after the move finds no file and
; starts nothing. The old copies go once the install is done (at the next restart if one is still mapped);
; a failed install puts them back.
!macro SWB_SET_ASIDE name
  Delete "$INSTDIR\${name}.old"
  ClearErrors
  ${If} ${FileExists} "$INSTDIR\${name}"
    Rename "$INSTDIR\${name}" "$INSTDIR\${name}.old"
  ${EndIf}
!macroend
!macro SWB_PUT_BACK name
  ${IfNot} ${FileExists} "$INSTDIR\${name}"
  ${AndIf} ${FileExists} "$INSTDIR\${name}.old"
    Rename "$INSTDIR\${name}.old" "$INSTDIR\${name}"
  ${EndIf}
  ; The new one was written before the stop (the window app is the template's first file): the moved copy goes.
  Delete /REBOOTOK "$INSTDIR\${name}.old"
!macroend

; The inventory and the planner are moved aside like the executables: one left running in another session keeps its image
; mapped, which can be renamed but not overwritten. A version without it skips it. A moved copy an earlier update left for the
; next restart may still be running in another session too: its name cannot be taken, so this one goes under a numbered name
; beside it (.old.1 to .old.99), and `dest` keeps where this attempt really put it ("" when it moved nothing), so only that
; comes back on a failure and the older copy is never touched (GPT GA2). If it is still there, the rename failed and the
; template could not write the new one: what was moved comes back (`earlier` is the helper moved before this one, if any, and
; `earlierDest` where it went), the marker goes and the install stops before anything new is written.
!macro SWB_UNDO_ASIDE name
  ${IfNot} ${FileExists} "$INSTDIR\${name}"
  ${AndIf} ${FileExists} "$INSTDIR\${name}.old"
    Rename "$INSTDIR\${name}.old" "$INSTDIR\${name}"
  ${EndIf}
!macroend
!macro SWB_SET_ASIDE_HELPER name dest earlier earlierDest
  StrCpy ${dest} ""
  ${If} ${FileExists} "$INSTDIR\${name}"
    Delete "$INSTDIR\${name}.old"
    StrCpy $R5 "$INSTDIR\${name}.old"
    ${If} ${FileExists} "$R5"
      ${For} $R6 1 99
        StrCpy $R5 "$INSTDIR\${name}.old.$R6"
        ${IfNot} ${FileExists} "$R5"
          ${ExitFor}
        ${EndIf}
      ${Next}
    ${EndIf}
    ClearErrors
    ${IfNot} ${FileExists} "$R5"
      Rename "$INSTDIR\${name}" "$R5"
    ${EndIf}
    ${IfNot} ${FileExists} "$INSTDIR\${name}"
      StrCpy ${dest} "$R5"
    ${Else}
      !if "${earlier}" != ""
        ${If} ${earlierDest} != ""
          ${IfNot} ${FileExists} "$INSTDIR\${earlier}"
            Rename "${earlierDest}" "$INSTDIR\${earlier}"
          ${EndIf}
          ${IfNot} ${FileExists} "${earlierDest}"
            StrCpy ${earlierDest} ""
          ${EndIf}
        ${EndIf}
      !endif
      !insertmacro SWB_UNDO_ASIDE "${MAINBINARYNAME}.exe"
      !insertmacro SWB_UNDO_ASIDE "WorkBackupRun.exe"
      !insertmacro SWB_FAIL_BUSY "백업 도우미 파일을 교체할 수 없습니다. 사용 중인 작업이 끝나면 설치를 다시 실행해 주세요. ${name}"
    ${EndIf}
  ${EndIf}
!macroend

; A stopped install puts a moved helper back even where a new one is there: the template may have stopped part way through
; writing it (a full disk), and the moved copy is the one known whole (GPT GA3). Only what this attempt moved (`from`, empty
; when it moved nothing): a stale copy an earlier update left never goes over the installed one (GPT GA2). The new one goes
; first; if it cannot, or the rename fails, the moved copy stays rather than being lost.
!macro SWB_PUT_BACK_HELPER name from
  ${If} ${from} != ""
  ${AndIf} ${FileExists} "${from}"
    ${If} ${FileExists} "$INSTDIR\${name}"
      Delete "$INSTDIR\${name}"
    ${EndIf}
    ${IfNot} ${FileExists} "$INSTDIR\${name}"
      Rename "${from}" "$INSTDIR\${name}"
    ${EndIf}
  ${EndIf}
!macroend

; Where this attempt moved the inventory and the planner ("" until it did).
Var SwbInvOld
Var SwbPlanOld

; Install (always passive): marker, everything closed (never asks), then both executables moved aside
; before the template writes the new ones. The template's own check of the window app after this hook
; then finds nothing: its name is moved aside and the marker keeps it from starting.
!macro NSIS_HOOK_PREINSTALL
  ClearErrors
  ${GetOptions} $CMDLINE "/P" $0
  ${IfNot} ${Errors}
    StrCpy $SwbExplicitPassive 1
  ${EndIf}
  !insertmacro SWB_MARK_INSTALLING
  !insertmacro SWB_CLOSE
  ${If} ${FileExists} "$INSTDIR\resources\manifest.json"
  ${AndIfNot} ${FileExists} "$INSTDIR\.prior-workbackup-manifest.json"
    System::Call 'kernel32::CopyFileW(w "$INSTDIR\resources\manifest.json", w "$INSTDIR\.prior-workbackup-manifest.json", i 1) i.r0'
  ${EndIf}
  !insertmacro SWB_SET_ASIDE "WorkBackupRun.exe"
  !insertmacro SWB_SET_ASIDE "${MAINBINARYNAME}.exe"
  ; The inventory and the planner too, checked: one that cannot be moved stops the install here, everything put back.
  !insertmacro SWB_SET_ASIDE_HELPER "resources\WorkBackupInventory.exe" $SwbInvOld "" ""
  !insertmacro SWB_SET_ASIDE_HELPER "resources\WorkBackupPlanner.exe" $SwbPlanOld "resources\WorkBackupInventory.exe" $SwbInvOld
!macroend

; The Task Scheduler folder every user adds their own scheduled runs to, owned by Administrators, with
; the permission to do so (4.2 「회차 작업」). If it cannot be made the app falls back to the root
; folder, so the install goes on; the result is in the install log.
!macro NSIS_HOOK_POSTINSTALL
  ; Kept out of the installed apps list: SYNK 솔리오 is the one app people see, and it finds this part by the same key
  ; (SOLIO_ONE_CLIENT.md 1 · 3.4). Written again by every install, so an update keeps it hidden. The key the template
  ; writes is the 64-bit machine one; the view is put back as it was.
  SetRegView 64
  WriteRegDWORD HKLM "${UNINSTKEY}" "SystemComponent" 1
  SetRegView lastused
  ExecWait '"$INSTDIR\WorkBackupRun.exe" --install' $0
  ${If} $0 <> 0
    DetailPrint "SYNK: --install exit $0"
  ${EndIf}
  ; The helper task for the desktop's account (4.2 「도우미」). It never stops the install: when that account is not
  ; the one that confirmed the administrator prompt, or the folder is not ours, it says so and exits 0, and a failure
  ; is only written down — that account is then kept by the partial-backup rule. The helper makes its own
  ; %ProgramData%\SynkWorkBackup with no inherited rights; the installer does not create it.
  Delete "$INSTDIR\.prior-workbackup-manifest.json"
  ExecWait '"$INSTDIR\WorkBackupRun.exe" --register-helper' $0
  ${If} $0 <> 0
    DetailPrint "SYNK: --register-helper exit $0"
  ${EndIf}
  Delete /REBOOTOK "$INSTDIR\WorkBackupRun.exe.old"
  Delete /REBOOTOK "$INSTDIR\${MAINBINARYNAME}.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupInventory.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupPlanner.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupInventory.exe.old.*"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupPlanner.exe.old.*"
  ${If} $SwbInvOld != ""
    Delete /REBOOTOK "$SwbInvOld"
  ${EndIf}
  ${If} $SwbPlanOld != ""
    Delete /REBOOTOK "$SwbPlanOld"
  ${EndIf}
  Delete "$INSTDIR\.installing"
!macroend

; What still stops an install after the hooks: a file the template cannot write (something outside SYNK holds
; it) and the person chooses to cancel, or a silent install, which cancels at once. NSIS calls this when the
; failure window is closed (a silent install: at once) — until then no run starts, since the executables are
; moved aside. Then the moved executables come back where their new ones are not there and runs may start
; again; files the template already wrote stay, so after a stopped update the version is mixed and needs an
; install again (the same version installed again runs as before). A function here is read before the
; template defines MAINBINARYNAME, so the window app's name is written out (tauri.conf.json mainBinaryName —
; the template test checks they agree).
Function .onInstFailed
  !insertmacro SWB_PUT_BACK "WorkBackupRun.exe"
  !insertmacro SWB_PUT_BACK "WorkBackup.exe"
  !insertmacro SWB_PUT_BACK_HELPER "resources\WorkBackupInventory.exe" $SwbInvOld
  !insertmacro SWB_PUT_BACK_HELPER "resources\WorkBackupPlanner.exe" $SwbPlanOld
  Delete "$INSTDIR\.installing"
FunctionEnd

; Uninstall: everything closed first — the one question there is, and a cancel or a failure stops before
; anything changed — then the marker, and nothing after it asks or stops. A scheduled run that started in
; between is a task instance, and --uninstall stops it as it deletes the tasks; the window app cannot
; start again while the marker is there, so the template's own check after this hook finds nothing. For a
; real uninstall (not an in-place update), every user's scheduled runs of this installation and their
; folder go, so nothing starts the removed files again. User state and cloud backups stay
; (4.2 「컴퓨터 전체 설치」 지우기). If the window app is opened in the moment between the closing and the
; marker, the template's own check closes it without asking (the person agreed once already — Fable 5.2
; review 5); the setting is put back before the template decides whether the window closes by itself.
Var SwbPassiveMode
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro SWB_CLOSE
  !insertmacro SWB_CLOSE_HELPERS
  !insertmacro SWB_MARK_INSTALLING
  StrCpy $SwbPassiveMode $PassiveMode
  StrCpy $PassiveMode 1
  ${If} $UpdateMode <> 1
    ExecWait '"$INSTDIR\WorkBackupRun.exe" --uninstall' $0
    ${If} $0 <> 0
      DetailPrint "SYNK: --uninstall exit $0"
    ${EndIf}
  ${EndIf}
!macroend

; Nothing after the marker in an uninstall stops it; this only covers a failure there all the same.
Function un.onUninstFailed
  Delete "$INSTDIR\.installing"
FunctionEnd

; A helper the uninstall could not delete is renamed to an unused numbered name no install ever writes (.uninst.1 to
; .uninst.99) and only that name is set to go at the next restart: never the original path, which a reinstall before the
; restart fills with the new helper (GPT 3차 GA1). If it cannot be moved, nothing is set for the restart.
!macro SWB_RETIRE_ON_UNINSTALL name
  ${If} ${FileExists} "$INSTDIR\${name}"
    StrCpy $R5 ""
    ${For} $R6 1 99
      ${IfNot} ${FileExists} "$INSTDIR\${name}.uninst.$R6"
        StrCpy $R5 "$INSTDIR\${name}.uninst.$R6"
        ${ExitFor}
      ${EndIf}
    ${Next}
    ${If} $R5 != ""
      ClearErrors
      Rename "$INSTDIR\${name}" "$R5"
      ${IfNot} ${FileExists} "$INSTDIR\${name}"
      ${AndIf} ${FileExists} "$R5"
        Delete /REBOOTOK "$R5"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; The marker, old executables an install left for the next restart, the folder they kept, and the install
; location Tauri records (our install folder is fixed, so nothing reads it) go too.
!macro NSIS_HOOK_POSTUNINSTALL
  StrCpy $PassiveMode $SwbPassiveMode
  Delete "$INSTDIR\.prior-workbackup-manifest.json"
  Delete "$INSTDIR\.installing"
  Delete /REBOOTOK "$INSTDIR\WorkBackupRun.exe.old"
  Delete /REBOOTOK "$INSTDIR\${MAINBINARYNAME}.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupInventory.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupPlanner.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupInventory.exe.old.*"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupPlanner.exe.old.*"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupInventory.exe.uninst.*"
  Delete /REBOOTOK "$INSTDIR\resources\WorkBackupPlanner.exe.uninst.*"
  ; On an uninstall, an inventory or planner still running in another session (closing it there fails and the uninstall goes
  ; on) kept its file through the template's plain Delete: it is moved to a name of its own and goes from there at the next
  ; restart, so a reinstall before that restart is never removed with it (GPT GA1, 3차 GA1).
  ${If} $UpdateMode <> 1
    !insertmacro SWB_RETIRE_ON_UNINSTALL "resources\WorkBackupInventory.exe"
    !insertmacro SWB_RETIRE_ON_UNINSTALL "resources\WorkBackupPlanner.exe"
  ${EndIf}
  ; The template removed the resources folder before this hook; a moved inventory or planner kept it, so it goes
  ; here once empty, or at the next restart after the files above.
  RMDir "$INSTDIR\resources"
  ${If} $UpdateMode <> 1
  ${AndIf} ${FileExists} "$INSTDIR\resources\*.*"
    RMDir /REBOOTOK "$INSTDIR\resources"
  ${EndIf}
  ${If} $UpdateMode <> 1
    ; What the administrator side of 「다시 깔기」 gave winget (4.6b). Only administrators can write the install
    ; folder, so nobody else can have put a link there.
    RMDir /r "$INSTDIR\reinstall-work"
  ${EndIf}
  RMDir "$INSTDIR"
  ${If} $UpdateMode <> 1
    ${If} ${FileExists} "$INSTDIR\*.*"
      RMDir /REBOOTOK "$INSTDIR"
    ${EndIf}
    DeleteRegKey HKLM "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty HKLM "${MANUKEY}"
  ${EndIf}
!macroend
