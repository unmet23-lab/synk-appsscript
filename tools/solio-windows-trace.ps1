#Requires -Version 7.2
# Separate diagnostic run. The observer is outside the job and results are
# deliberately never mixed into the scheduled benchmark or its baseline.
param([ValidateRange(1,30)][int]$Samples = 3)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or [IntPtr]::Size -ne 8) {throw 'Windows x64 required'}
if (-not ('SolioTiming.Job' -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
namespace SolioTiming {
  public sealed class Job : IDisposable {
    [StructLayout(LayoutKind.Sequential)]
    public struct Totals {
      public long User100ns, Kernel100ns, PeriodUser, PeriodKernel;
      public uint PageFaults, Processes, Active, Terminated;
      public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes;
    }
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern SafeFileHandle CreateJobObjectW(IntPtr attr, IntPtr name);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool AssignProcessToJobObject(SafeFileHandle job, SafeProcessHandle process);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool IsProcessInJob(SafeProcessHandle process, SafeFileHandle job, out bool member);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool QueryInformationJobObject(SafeFileHandle job, int info, out Totals data, int size, IntPtr written);
    [DllImport("kernel32.dll", SetLastError=true, EntryPoint="QueryInformationJobObject")]
    static extern bool QueryIds(SafeFileHandle job, int info, [Out] long[] ids, int size, IntPtr written);
    readonly SafeFileHandle handle = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    public void Attach(Process p) {
      if (handle.IsInvalid || !AssignProcessToJobObject(handle,p.SafeHandle))
        throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    public Totals Read() {
      Totals t;
      if (!QueryInformationJobObject(handle,8,out t,Marshal.SizeOf<Totals>(),IntPtr.Zero))
        throw new Win32Exception(Marshal.GetLastWin32Error());
      return t;
    }
    public int Polls, Ready, Running, Waiting, Other, Missed;
    public void Sample() {
      var ids = new long[65];
      if (!QueryIds(handle,3,ids,ids.Length*8,IntPtr.Zero)) { Missed++; return; }
      Polls++;
      int count=(int)(ids[0]>>32);
      for (int i=1;i<=Math.Min(count,ids.Length-1);i++) {
        try {
          using (var p=Process.GetProcessById(checked((int)ids[i]))) {
            bool member;
            if (!IsProcessInJob(p.SafeHandle,handle,out member) || !member || p.HasExited) { Missed++; continue; }
            foreach (ProcessThread thread in p.Threads) {
              switch (thread.ThreadState) {
                case ThreadState.Ready: Ready++; break;
                case ThreadState.Running: Running++; break;
                case ThreadState.Wait: Waiting++; break;
                default: Other++; break;
              }
            }
          }
        } catch (ArgumentException) { Missed++; }
          catch (InvalidOperationException) { Missed++; }
          catch (Win32Exception) { Missed++; }
      }
    }
    public void Dispose() { handle.Dispose(); }
  }
}
'@
}
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
foreach ($mode in 'scan','single') {
    $job = [SolioTiming.Job]::new()
    $p = [System.Diagnostics.Process]::new()
    $started = $false
    try {
        $info = $p.StartInfo
        $info.WorkingDirectory = $root
        $info.FileName = $node
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardInput = $true
        $info.RedirectStandardOutput = $true
        $info.RedirectStandardError = $true
        $info.Environment['SYNK_CORTEX_NATIVE'] = 'require'
        $info.ArgumentList.Add('-e')
        # Child actions start only after successful assignment. No customer paths
        # are arguments. stdout contains only PIDs and durations, never file text.
        $info.ArgumentList.Add(@"
const cp = require('node:child_process'), assert = require('node:assert/strict');
process.stdin.once('data', token => {
  if (token.toString().trim() !== 'go') process.exit(2);
  const scan = '$mode' === 'scan', rows = [];
  const args = scan ? ['tools/check-solio-isolation.mjs','--저장소',process.cwd(),'--json']
                    : ['tools/cortex-cold-times.cjs','--one'];
  for(let i=0; i<$Samples; i++) {
    const t = performance.now();
    const text = cp.execFileSync(process.execPath,args,{encoding:'utf8',windowsHide:true,timeout:90000});
    const elapsed = performance.now()-t, r = JSON.parse(text);
    if(scan) assert(r.ok && r.meta.engine==='rust' && r.scannedSourceFiles>0);
    else assert(r.ms>0 && r.timing.engineMs>=0);
    rows.push({elapsedMs:elapsed,measuredMs:scan?elapsed:r.ms,engineMs:scan?r.meta.elapsedMs:r.timing.engineMs});
  }
  console.log(JSON.stringify(rows));
});
"@)
        $started = $p.Start()
        if (!$started) { throw 'trace launcher failed' }
        $job.Attach($p)
        $out = $p.StandardOutput.ReadToEndAsync()
        $err = $p.StandardError.ReadToEndAsync()
        $p.StandardInput.WriteLine('go')
        $p.StandardInput.Close()
        $watch = [Diagnostics.Stopwatch]::StartNew()
        while (!$p.WaitForExit(25)) {
            if ($watch.Elapsed.TotalSeconds -gt (95*$Samples+15)) { throw 'trace timeout' }
            $job.Sample()
        }
        if ($p.ExitCode -ne 0) { throw "Failed $mode diagnostic (exit $($p.ExitCode))" }
        # Process exit may precede Windows updating the final active count.
        # Wait outside every measured interval. Never accept a partial job.
        $drain = [Diagnostics.Stopwatch]::StartNew()
        $totals = $job.Read()
        while ($totals.Active -and $drain.ElapsedMilliseconds -lt 3000) {
            Start-Sleep -Milliseconds 25
            $totals = $job.Read()
        }
        if ($totals.Active -or !$out.Wait(3000) -or !$err.Wait(3000)) {
            throw "Failed to drain $mode diagnostic"
        }
        $rows = @($out.GetAwaiter().GetResult() | ConvertFrom-Json)
        if ($rows.Count -ne $Samples -or $totals.Active -ne 0 -or $totals.Processes -lt (1+2*$Samples)) {
            throw 'incomplete process accounting'
        }
        [ordered]@{ mode=$mode; rows=$rows; processes=$totals.Processes
            userMs=$totals.User100ns/10000; kernelMs=$totals.Kernel100ns/10000
            readOperations=$totals.ReadOps; writeOperations=$totals.WriteOps
            readBytes=$totals.ReadBytes; writeBytes=$totals.WriteBytes
            polls=$job.Polls; missed=$job.Missed; ready=$job.Ready; running=$job.Running
            waiting=$job.Waiting; other=$job.Other } | ConvertTo-Json -Depth 4 -Compress
    } finally {
        if ($started -and !$p.HasExited) {
            $p.StandardInput.Close()
            if (!$p.WaitForExit(1000)) { $p.Kill($true) }
        }
        $p.Dispose()
        $job.Dispose()
    }
}
