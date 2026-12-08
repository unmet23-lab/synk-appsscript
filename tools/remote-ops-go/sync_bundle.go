package main

import (
	"archive/tar"
	"bufio"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	defaultBundleMaxTotalBytes int64 = 100 * 1024 * 1024
	defaultBundleMaxFileBytes  int64 = 10 * 1024 * 1024
	maxBundleRAMCacheBytes     int64 = 32 * 1024 * 1024
)

type SyncBundleRequest struct {
	Root          string   `json:"root"`
	Files         []string `json:"files"`
	OutTarGz      string   `json:"outTarGz"`
	MaxTotalBytes int64    `json:"maxTotalBytes,omitempty"`
	MaxFileBytes  int64    `json:"maxFileBytes,omitempty"`
	Workers       int      `json:"workers,omitempty"`
}

type SyncBundleEntry struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type SyncBundleResponse struct {
	OK            bool              `json:"ok"`
	FileCount     int               `json:"fileCount"`
	TotalBytes    int64             `json:"totalBytes"`
	ArchiveBytes  int64             `json:"archiveBytes"`
	ArchiveSHA256 string            `json:"archiveSha256"`
	Entries       []SyncBundleEntry `json:"entries"`
	ElapsedMs     float64           `json:"elapsedMs"`
	ErrorCode     string            `json:"errorCode,omitempty"`
	Error         string            `json:"error,omitempty"`
}

type validatedBundleItem struct {
	slashPath string
	fullPath  string
	size      int64
	mode      os.FileMode
	modTime   time.Time
	sha256Hex string
	cached    []byte
}

type countingWriter struct {
	w io.Writer
	n int64
}

func (c *countingWriter) Write(p []byte) (int, error) {
	n, err := c.w.Write(p)
	c.n += int64(n)
	return n, err
}

// strictNoSymlinkDirCache caches verified non-symlink directories beneath realRoot
// so bundling hundreds of files never re-stats shared ancestors or calls EvalSymlinks.
type strictNoSymlinkDirCache struct {
	realRoot string
	cache    map[string]string // slashDir -> "" if ok, else errorCode
}

func newStrictNoSymlinkDirCache(realRoot string) *strictNoSymlinkDirCache {
	return &strictNoSymlinkDirCache{
		realRoot: realRoot,
		cache:    map[string]string{"": ""},
	}
}

func (sc *strictNoSymlinkDirCache) verify(parts []string) (string, error) {
	if len(parts) == 0 {
		return "", nil
	}
	key := strings.Join(parts, "/")
	if code, ok := sc.cache[key]; ok {
		if code != "" {
			return code, fmt.Errorf("directory %s rejected (%s)", key, code)
		}
		return "", nil
	}
	if code, err := sc.verify(parts[:len(parts)-1]); code != "" {
		sc.cache[key] = code
		return code, err
	}
	cur := filepath.Join(append([]string{sc.realRoot}, parts...)...)
	info, err := os.Lstat(cur)
	if err != nil {
		code := "STAT_FAILED"
		if errors.Is(err, os.ErrNotExist) {
			code = "FILE_NOT_FOUND"
		}
		sc.cache[key] = code
		return code, err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		sc.cache[key] = "SYMLINK_NOT_ALLOWED"
		return "SYMLINK_NOT_ALLOWED", fmt.Errorf("symlink blocked at %s", key)
	}
	if !info.IsDir() {
		sc.cache[key] = "NOT_REGULAR_FILE"
		return "NOT_REGULAR_FILE", fmt.Errorf("non-directory parent %s", key)
	}
	sc.cache[key] = ""
	return "", nil
}

func executeSyncBundle(req SyncBundleRequest) SyncBundleResponse {
	start := time.Now()
	fail := func(code, msg string) SyncBundleResponse {
		return SyncBundleResponse{
			OK:        false,
			Entries:   []SyncBundleEntry{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: code,
			Error:     msg,
		}
	}

	if req.MaxTotalBytes < 0 || req.MaxFileBytes < 0 || req.Workers < 0 {
		return fail("INVALID_REQUEST", "limits and workers must be non-negative")
	}
	if req.OutTarGz == "" || strings.ContainsRune(req.OutTarGz, 0) {
		return fail("INVALID_REQUEST", "outTarGz is required")
	}
	realRoot, err := validateRootDir(req.Root)
	if err != nil {
		return fail("INVALID_ROOT", err.Error())
	}

	maxTotal := req.MaxTotalBytes
	if maxTotal == 0 {
		maxTotal = defaultBundleMaxTotalBytes
	}
	maxFile := req.MaxFileBytes
	if maxFile == 0 {
		maxFile = defaultBundleMaxFileBytes
	}

	// Step 1: Validate relative syntax, uniqueness, and non-symlink parent directories (cached).
	items := make([]validatedBundleItem, 0, len(req.Files))
	seen := make(map[string]struct{}, len(req.Files))
	dirCache := newStrictNoSymlinkDirCache(realRoot)

	for _, raw := range req.Files {
		slashPath, parts, errCode := validateRelPath(raw, false)
		if errCode != "" {
			return fail(errCode, fmt.Sprintf("invalid file path %q (%s)", raw, errCode))
		}
		dedupKey := slashPath
		if runtime.GOOS == "windows" {
			dedupKey = strings.ToLower(slashPath)
		}
		if _, dup := seen[dedupKey]; dup {
			return fail("DUPLICATE_PATH", fmt.Sprintf("duplicate file path %q", slashPath))
		}
		seen[dedupKey] = struct{}{}

		if len(parts) > 1 {
			if code, derr := dirCache.verify(parts[:len(parts)-1]); code != "" {
				return fail(code, fmt.Sprintf("%s: %v", slashPath, derr))
			}
		}
		fullPath := filepath.Join(append([]string{realRoot}, parts...)...)
		items = append(items, validatedBundleItem{
			slashPath: slashPath,
			fullPath:  fullPath,
		})
	}

	// Step 2: Parallel leaf Lstat (reject symlink/non-regular) + Open + SHA-256 + limit enforcement.
	var (
		runningTotal atomic.Int64
		cachedRAM    atomic.Int64
		firstErrMu   sync.Mutex
		firstErrCode string
		firstErrMsg  string
	)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	setFirstErr := func(code, msg string) {
		firstErrMu.Lock()
		if firstErrCode == "" {
			firstErrCode = code
			firstErrMsg = msg
			cancel()
		}
		firstErrMu.Unlock()
	}

	workers := defaultWorkers(req.Workers)
	if len(items) < workers {
		workers = len(items)
	}
	if workers > 0 {
		jobs := make(chan int, len(items))
		for i := range items {
			jobs <- i
		}
		close(jobs)

		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				buf := make([]byte, 128*1024)
				h := sha256.New()
				for idx := range jobs {
					if ctx.Err() != nil {
						return
					}
					it := &items[idx]
					linfo, lerr := os.Lstat(it.fullPath)
					if lerr != nil {
						if errors.Is(lerr, os.ErrNotExist) {
							setFirstErr("FILE_NOT_FOUND", fmt.Sprintf("%s: %v", it.slashPath, lerr))
						} else {
							setFirstErr("STAT_FAILED", fmt.Sprintf("%s: %v", it.slashPath, lerr))
						}
						return
					}
					if linfo.Mode()&os.ModeSymlink != 0 {
						setFirstErr("SYMLINK_NOT_ALLOWED", fmt.Sprintf("%s is a symlink", it.slashPath))
						return
					}
					if !linfo.Mode().IsRegular() {
						setFirstErr("NOT_REGULAR_FILE", fmt.Sprintf("%s is not a regular file", it.slashPath))
						return
					}
					if linfo.Size() > maxFile {
						setFirstErr("FILE_TOO_LARGE", fmt.Sprintf("%s exceeds maxFileBytes (%d > %d)", it.slashPath, linfo.Size(), maxFile))
						return
					}

					f, err := os.Open(it.fullPath)
					if err != nil {
						setFirstErr("OPEN_FAILED", fmt.Sprintf("%s: %v", it.slashPath, err))
						return
					}
					st, err := f.Stat()
					if err != nil {
						f.Close()
						setFirstErr("STAT_FAILED", fmt.Sprintf("%s: %v", it.slashPath, err))
						return
					}
					if !st.Mode().IsRegular() {
						f.Close()
						setFirstErr("NOT_REGULAR_FILE", fmt.Sprintf("%s is not a regular file", it.slashPath))
						return
					}
					if st.Size() > maxFile {
						f.Close()
						setFirstErr("FILE_TOO_LARGE", fmt.Sprintf("%s exceeds maxFileBytes (%d > %d)", it.slashPath, st.Size(), maxFile))
						return
					}
					newTotal := runningTotal.Add(st.Size())
					if newTotal > maxTotal {
						f.Close()
						setFirstErr("TOTAL_TOO_LARGE", fmt.Sprintf("bundle total size exceeds maxTotalBytes (%d > %d)", newTotal, maxTotal))
						return
					}

					keepInRAM := false
					if st.Size() <= 4*1024*1024 {
						if cachedRAM.Add(st.Size()) <= maxBundleRAMCacheBytes {
							keepInRAM = true
						} else {
							cachedRAM.Add(-st.Size())
						}
					}

					h.Reset()
					var written int64
					if keepInRAM {
						data := make([]byte, st.Size())
						n, rerr := io.ReadFull(f, data)
						if rerr == nil {
							var extra [1]byte
							en, _ := f.Read(extra[:])
							if en > 0 {
								f.Close()
								setFirstErr("FILE_CHANGED", fmt.Sprintf("%s grew while reading", it.slashPath))
								return
							}
						}
						f.Close()
						if rerr != nil {
							if errors.Is(rerr, io.ErrUnexpectedEOF) || errors.Is(rerr, io.EOF) {
								setFirstErr("FILE_CHANGED", fmt.Sprintf("%s shrank while reading", it.slashPath))
							} else {
								setFirstErr("READ_FAILED", fmt.Sprintf("%s: %v", it.slashPath, rerr))
							}
							return
						}
						written = int64(n)
						_, _ = h.Write(data)
						it.cached = data
					} else {
						n, rerr := io.CopyBuffer(h, io.LimitReader(f, maxFile+1), buf)
						f.Close()
						if rerr != nil {
							setFirstErr("READ_FAILED", fmt.Sprintf("%s: %v", it.slashPath, rerr))
							return
						}
						if n > maxFile {
							setFirstErr("FILE_TOO_LARGE", fmt.Sprintf("%s grew beyond maxFileBytes", it.slashPath))
							return
						}
						if n != st.Size() {
							setFirstErr("FILE_CHANGED", fmt.Sprintf("%s changed while reading", it.slashPath))
							return
						}
						written = n
					}

					it.size = written
					it.mode = st.Mode()
					it.modTime = st.ModTime()
					it.sha256Hex = hex.EncodeToString(h.Sum(nil))
				}
			}()
		}
		wg.Wait()
	}

	if firstErrCode != "" {
		return fail(firstErrCode, firstErrMsg)
	}

	// Step 3: Stream buffered tar.gz to a sibling temp file, compute archive sha256, and atomically rename.
	outAbs, err := filepath.Abs(req.OutTarGz)
	if err != nil {
		return fail("OUTPUT_PATH_INVALID", err.Error())
	}
	outDir := filepath.Dir(outAbs)
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return fail("OUTPUT_DIR_FAILED", err.Error())
	}

	tmpFile, err := os.CreateTemp(outDir, ".synk-bundle-*.tar.gz.tmp")
	if err != nil {
		return fail("TEMP_CREATE_FAILED", err.Error())
	}
	tmpPath := tmpFile.Name()
	committed := false
	defer func() {
		if !committed {
			_ = tmpFile.Close()
			_ = os.Remove(tmpPath)
		}
	}()

	bw := bufio.NewWriterSize(tmpFile, 256*1024)
	archiveHasher := sha256.New()
	cw := &countingWriter{w: bw}
	mw := io.MultiWriter(cw, archiveHasher)
	gzw, err := gzip.NewWriterLevel(mw, gzip.BestSpeed)
	if err != nil {
		return fail("GZIP_INIT_FAILED", err.Error())
	}
	tw := tar.NewWriter(gzw)

	entries := make([]SyncBundleEntry, 0, len(items))
	var totalBytes int64
	copyBuf := make([]byte, 128*1024)
	rehash := sha256.New()

	for i := range items {
		it := &items[i]
		perm := int64(it.mode.Perm())
		if perm == 0 {
			perm = 0o644
		}
		hdr := &tar.Header{
			Typeflag: tar.TypeReg,
			Name:     it.slashPath,
			Size:     it.size,
			Mode:     perm,
			ModTime:  it.modTime.UTC(),
		}
		if err := tw.WriteHeader(hdr); err != nil {
			return fail("TAR_WRITE_FAILED", err.Error())
		}
		if it.cached != nil {
			if _, err := tw.Write(it.cached); err != nil {
				return fail("TAR_WRITE_FAILED", err.Error())
			}
			it.cached = nil
		} else {
			f, err := os.Open(it.fullPath)
			if err != nil {
				return fail("OPEN_FAILED", fmt.Sprintf("%s: %v", it.slashPath, err))
			}
			rehash.Reset()
			tee := io.TeeReader(io.LimitReader(f, it.size+1), rehash)
			n, cerr := io.CopyBuffer(tw, tee, copyBuf)
			f.Close()
			if cerr != nil {
				return fail("TAR_WRITE_FAILED", cerr.Error())
			}
			if n != it.size || hex.EncodeToString(rehash.Sum(nil)) != it.sha256Hex {
				return fail("FILE_CHANGED", fmt.Sprintf("%s changed during archive streaming", it.slashPath))
			}
		}
		totalBytes += it.size
		entries = append(entries, SyncBundleEntry{
			Path:   it.slashPath,
			Size:   it.size,
			SHA256: it.sha256Hex,
		})
	}

	if err := tw.Close(); err != nil {
		return fail("TAR_CLOSE_FAILED", err.Error())
	}
	if err := gzw.Close(); err != nil {
		return fail("GZIP_CLOSE_FAILED", err.Error())
	}
	if err := bw.Flush(); err != nil {
		return fail("FLUSH_FAILED", err.Error())
	}
	if err := tmpFile.Close(); err != nil {
		return fail("TEMP_CLOSE_FAILED", err.Error())
	}
	if err := os.Rename(tmpPath, outAbs); err != nil {
		return fail("RENAME_FAILED", err.Error())
	}
	committed = true

	return SyncBundleResponse{
		OK:            true,
		FileCount:     len(entries),
		TotalBytes:    totalBytes,
		ArchiveBytes:  cw.n,
		ArchiveSHA256: hex.EncodeToString(archiveHasher.Sum(nil)),
		Entries:       entries,
		ElapsedMs:     elapsedMs(start),
	}
}

func handleSyncBundle(stdin io.Reader, stdout io.Writer, stderr io.Writer) int {
	start := time.Now()
	var req SyncBundleRequest
	if err := readJSONStdin(stdin, &req); err != nil {
		_ = writeJSON(stdout, SyncBundleResponse{
			OK:        false,
			Entries:   []SyncBundleEntry{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
			Error:     err.Error(),
		})
		return 1
	}
	resp := executeSyncBundle(req)
	if err := writeJSON(stdout, resp); err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	if !resp.OK {
		return 1
	}
	return 0
}
