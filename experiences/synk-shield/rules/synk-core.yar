// SYNK Shield 1단계 내장 기본 규칙 (자체 작성, Apache-2.0).
// GPL 규칙(Yara-Rules/rules)은 영구 배제한다. ReversingLabs(MIT) 규칙은 서명 번들(yara-core)로 받은 뒤 기기에서 컴파일 검증 후 적용한다.
// 시험 문자열(EICAR)은 원문 대신 16진수로만 적어 이 파일 자체가 백신에 걸리지 않게 한다.

rule SYNK_EICAR_Test_File : test
{
    meta:
        severity = "danger"
        description = "EICAR 백신 시험 파일"
    strings:
        $eicar = { 58 35 4F 21 50 25 40 41 50 5B 34 5C 50 5A 58 35 34 28 50 5E 29 37 43 43 29 37 7D 24 45 49 43 41 52 2D 53 54 41 4E 44 41 52 44 2D 41 4E 54 49 56 49 52 55 53 2D 54 45 53 54 2D 46 49 4C 45 21 24 48 2B 48 2A }
    condition:
        $eicar in (0..128)
}

rule SYNK_PowerShell_Download_Cradle : script
{
    meta:
        severity = "danger"
        description = "인터넷에서 받은 코드를 바로 실행하는 PowerShell"
    strings:
        $d1 = "DownloadString(" nocase ascii wide
        $d2 = "DownloadData(" nocase ascii wide
        $d3 = "Invoke-WebRequest" nocase ascii wide
        $d4 = "iwr " nocase ascii wide
        $d5 = "Net.WebClient" nocase ascii wide
        $x1 = "IEX" fullword nocase ascii wide
        $x2 = "Invoke-Expression" nocase ascii wide
        $x3 = "| iex" nocase ascii wide
    condition:
        any of ($d*) and any of ($x*)
}

rule SYNK_PowerShell_Hidden_Encoded : script
{
    meta:
        severity = "danger"
        description = "숨은 창에서 인코딩된 PowerShell 명령 실행"
    strings:
        $ps = "powershell" nocase ascii wide
        $h1 = /-w(indowstyle)? +hidden/ nocase
        $e1 = /-e(nc|ncodedcommand)? +[A-Za-z0-9+\/=]{40,}/ nocase
    condition:
        $ps and $h1 and $e1
}

rule SYNK_Mshta_Inline_Script : script
{
    meta:
        severity = "danger"
        description = "mshta로 스크립트 직접 실행"
    strings:
        $m = "mshta" nocase ascii wide
        $j = "javascript:" nocase ascii wide
        $v = "vbscript:" nocase ascii wide
    condition:
        $m and ($j or $v)
}

rule SYNK_Certutil_Download : script
{
    meta:
        severity = "danger"
        description = "certutil로 파일 내려받기"
    strings:
        $c = "certutil" nocase ascii wide
        $u = "-urlcache" nocase ascii wide
        $s = "-split" nocase ascii wide
        $f = " -f " nocase ascii wide
    condition:
        $c and $u and ($s or $f)
}

rule SYNK_Infostealer_Browser_Credentials : stealer
{
    meta:
        severity = "danger"
        description = "브라우저 저장 비밀번호를 모아 밖으로 보내는 정보 탈취 흔적"
    strings:
        $b1 = "\\Google\\Chrome\\User Data" nocase ascii wide
        $b2 = "\\Microsoft\\Edge\\User Data" nocase ascii wide
        $b3 = "\\Naver\\Naver Whale\\User Data" nocase ascii wide
        $b4 = "Login Data" ascii wide
        $b5 = "Local State" ascii wide
        $b6 = "encrypted_key" ascii wide
        $x1 = "discord.com/api/webhooks/" nocase ascii wide
        $x2 = "api.telegram.org/bot" nocase ascii wide
        $x3 = "multipart/form-data" nocase ascii wide
    condition:
        3 of ($b*) and any of ($x*)
}

rule SYNK_HTA_Shell_Exec : script
{
    meta:
        severity = "danger"
        description = "HTA 파일에서 셸 명령 실행"
    strings:
        $h = "<hta:application" nocase ascii wide
        $w = "WScript.Shell" nocase ascii wide
        $r1 = ".Run(" nocase ascii wide
        $r2 = ".Exec(" nocase ascii wide
    condition:
        $h and $w and ($r1 or $r2)
}

rule SYNK_VBS_Downloader : script
{
    meta:
        severity = "danger"
        description = "VBScript 내려받기 후 저장 실행"
    strings:
        $a = "MSXML2.XMLHTTP" nocase ascii wide
        $b = "ADODB.Stream" nocase ascii wide
        $c = "SaveToFile" nocase ascii wide
        $d = "WScript.Shell" nocase ascii wide
    condition:
        all of them
}

rule SYNK_Defender_Tamper : script
{
    meta:
        severity = "danger"
        description = "Windows 보안 실시간 보호 끄기 시도"
    strings:
        // 끄는 값($true·1)일 때만 잡는다. `-DisableRealtimeMonitoring $false`(켜기)는 정상 조작이다.
        // 정규식은 wide 수식어를 지원하지 않으므로 UTF-16LE 꼴($bw)을 따로 적는다.
        $a = "Set-MpPreference" nocase ascii wide
        $b = /-DisableRealtimeMonitoring(\s+|\s*:\s*)(\$true|1)\b/ nocase
        $bw = /-\x00D\x00i\x00s\x00a\x00b\x00l\x00e\x00R\x00e\x00a\x00l\x00t\x00i\x00m\x00e\x00M\x00o\x00n\x00i\x00t\x00o\x00r\x00i\x00n\x00g\x00((\s\x00)+|(\s\x00)*:\x00(\s\x00)*)(\$\x00t\x00r\x00u\x00e\x00|1\x00)/ nocase
        $c = "Add-MpPreference" nocase ascii wide
        $d = "-ExclusionPath" nocase ascii wide
    condition:
        ($a and ($b or $bw)) or ($c and $d)
}

rule SYNK_LNK_Script_Launcher : lnk
{
    meta:
        severity = "caution"
        description = "바로가기 파일 안에 스크립트 실행 명령"
    strings:
        $p = "powershell" nocase wide ascii
        $c = "cmd.exe" nocase wide ascii
        $m = "mshta" nocase wide ascii
        $h = "-w hidden" nocase wide ascii
    condition:
        uint32(0) == 0x0000004C and ($m or (($p or $c) and $h))
}

rule SYNK_JS_Packed_Eval : script
{
    meta:
        severity = "caution"
        description = "압축·난독화된 자바스크립트 실행"
    strings:
        $p = /eval\(function\(p,a,c,k,e,[rd]\)/
        $w = "WScript.Shell" nocase ascii wide
        $a = "ActiveXObject" nocase ascii wide
    condition:
        $p and ($w or $a)
}

rule SYNK_Ransom_Note_Shadow_Delete : script
{
    meta:
        severity = "danger"
        description = "복원 지점 지우기(랜섬웨어 흔적)"
    strings:
        $v = "vssadmin" nocase ascii wide
        $d = "delete shadows" nocase ascii wide
        $w = "wmic shadowcopy delete" nocase ascii wide
        $b = "bcdedit" nocase ascii wide
        $r = "recoveryenabled no" nocase ascii wide
    condition:
        ($v and $d) or $w or ($b and $r)
}
