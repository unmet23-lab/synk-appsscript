# 윈도우 검색 색인 상태 보기, 폴더 빼기, 색인 새로 만들기 (관리자 권한 없이 된다)
#   pwsh -NoProfile -File tools/PC상태기록/검색색인.ps1                       상태와 작업 폴더들이 색인 대상인지
#   pwsh -NoProfile -File tools/PC상태기록/검색색인.ps1 -Paths <폴더…> -Exclude  색인에서 뺀다
#   pwsh -NoProfile -File tools/PC상태기록/검색색인.ps1 -Reset                 색인을 새로 만든다
# 폴더를 빼기만 하면 색인 프로그램이 옛 항목을 하나씩 지우느라 하루 넘게 CPU를 쓴다.
# 빼고 나면 -Reset까지 한다(docs/현장노트/윈도우_셸.md#search-index-reset).
param([string[]]$Paths, [switch]$Exclude, [switch]$Reset)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

namespace SynkSearchIndex {
  [ComImport, Guid("AB310581-AC80-11D1-8DF3-00C04FB6EF55"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ISearchCrawlScopeManager {
    void _AddDefaultScopeRule(); void _AddRoot(); void _RemoveRoot(); void _EnumerateRoots(); void _AddHierarchicalScope();
    void AddUserScopeRule([MarshalAs(UnmanagedType.LPWStr)] string url, int include, int overrideChildren, uint followFlags);
    void RemoveScopeRule([MarshalAs(UnmanagedType.LPWStr)] string rule);
    void _EnumerateScopeRules(); void _HasParentScopeRule(); void _HasChildScopeRule();
    int IncludedInCrawlScope([MarshalAs(UnmanagedType.LPWStr)] string url);
    void _IncludedInCrawlScopeEx(); void _RevertToDefaultScopes();
    void SaveAll();
  }

  [ComImport, Guid("AB310581-AC80-11D1-8DF3-00C04FB6EF50"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ISearchCatalogManager {
    void _GetName(); void _GetParameter(); void _SetParameter(); void _GetCatalogStatus();
    void Reset();
    void _Reindex(); void _ReindexMatchingURLs(); void _ReindexSearchRoot();
    void _PutConnectTimeout(); void _GetConnectTimeout(); void _PutDataTimeout(); void _GetDataTimeout();
    int NumberOfItems();
    void NumberOfItemsToIndex(out int incremental, out int notification, out int highPriority);
    [return: MarshalAs(UnmanagedType.LPWStr)] string URLBeingIndexed();
    void _GetURLIndexingState(); void _GetPersistentItemsChangedSink(); void _RegisterViewForNotification();
    void _GetItemsChangedSink(); void _UnregisterViewForNotification(); void _SetExtensionClusion();
    void _EnumerateExcludedExtensions(); void _GetQueryHelper(); void _PutDiacriticSensitivity(); void _GetDiacriticSensitivity();
    [return: MarshalAs(UnmanagedType.Interface)] ISearchCrawlScopeManager GetCrawlScopeManager();
  }

  [ComImport, Guid("AB310581-AC80-11D1-8DF3-00C04FB6EF69"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ISearchManager {
    void _GetIndexerVersionStr(); void _GetIndexerVersion(); void _GetParameter(); void _SetParameter();
    void _GetProxyName(); void _GetBypassList(); void _SetProxy();
    [return: MarshalAs(UnmanagedType.Interface)] ISearchCatalogManager GetCatalog([MarshalAs(UnmanagedType.LPWStr)] string name);
  }

  [ComImport, Guid("7D096C5F-AC08-4F1F-BEB7-5C22C517CE39")]
  public class CSearchManager {}

  public static class Index {
    static ISearchCatalogManager Catalog() { return ((ISearchManager)new CSearchManager()).GetCatalog("SystemIndex"); }
    static string Url(string path) { return "file:///" + path.TrimEnd('\\') + "\\"; }
    public static string Status() {
      var c = Catalog(); int a, b, h; c.NumberOfItemsToIndex(out a, out b, out h);
      return string.Format("색인 항목 {0:N0}개, 대기열 {1:N0}건, 지금 색인 중: {2}", c.NumberOfItems(), a + b + h, c.URLBeingIndexed());
    }
    public static bool Included(string path) { return Catalog().GetCrawlScopeManager().IncludedInCrawlScope(Url(path)) != 0; }
    public static void Exclude(string path) { var s = Catalog().GetCrawlScopeManager(); s.AddUserScopeRule(Url(path), 0, 1, 1); s.SaveAll(); }
    public static void Reset() { Catalog().Reset(); }
  }
}
'@

$home_ = [Environment]::GetFolderPath('UserProfile')
if (-not $Paths) {
  $Paths = @(
    (Join-Path $home_ 'Documents\SYNK-appsscript'),
    (Join-Path $home_ 'Documents\.claude-worktrees'),
    (Join-Path $home_ 'security-audit-skill'),
    (Join-Path $home_ 'SYNK_정리대기')
  ) | Where-Object { Test-Path -LiteralPath $_ }
}

foreach ($p in $Paths) {
  if ($Exclude -and [SynkSearchIndex.Index]::Included($p)) { [SynkSearchIndex.Index]::Exclude($p) }
  '{0}  색인 대상: {1}' -f $p, ([SynkSearchIndex.Index]::Included($p) ? '예' : '아니오')
}
if ($Reset) { [SynkSearchIndex.Index]::Reset(); '색인을 새로 만들기 시작했다.' }
[SynkSearchIndex.Index]::Status()
