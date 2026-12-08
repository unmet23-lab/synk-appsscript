package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

type BatchHashRequest struct {
	Root         string   `json:"root"`
	Paths        []string `json:"paths"`
	MaxFileBytes int64    `json:"maxFileBytes,omitempty"`
	Workers      int      `json:"workers,omitempty"`
}

type BatchHashEntry struct {
	Path    string `json:"path"`
	Exists  bool   `json:"exists"`
	Size    int64  `json:"size"`
	MtimeNs int64  `json:"mtimeNs"`
	SHA256  string `json:"sha256"`
	Error   string `json:"error,omitempty"`
}

type BatchHashResponse struct {
	OK         bool             `json:"ok"`
	Files      []BatchHashEntry `json:"files"`
	TotalBytes int64            `json:"totalBytes"`
	ElapsedMs  float64          `json:"elapsedMs"`
	ErrorCode  string           `json:"errorCode,omitempty"`
	Error      string           `json:"error,omitempty"`
}

type hashJob struct {
	resultIdx  int
	fullPath   string
	knownReg   bool // true if parent directory walk already verified no symlink
}

type dirCheckResult struct {
	resolved string
	errCode  string // "", "NOT_EXIST", "SYMLINK_ESCAPE", "STAT_FAILED"
}

type dirVerifier struct {
	realRoot string
	cache    map[string]dirCheckResult
}

func newDirVerifier(realRoot string) *dirVerifier {
	return &dirVerifier{
		realRoot: realRoot,
		cache: map[string]dirCheckResult{
			"": {resolved: realRoot},
		},
	}
}

// verifyParent resolves and caches ancestor directories from realRoot down through parts.
// Avoids calling filepath.EvalSymlinks unless an actual symlink is present.
func (dv *dirVerifier) verifyParent(parts []string) dirCheckResult {
	if len(parts) == 0 {
		return dirCheckResult{resolved: dv.realRoot}
	}
	key := strings.Join(parts, "/")
	if cached, ok := dv.cache[key]; ok {
		return cached
	}
	parentRes := dv.verifyParent(parts[:len(parts)-1])
	if parentRes.errCode != "" {
		dv.cache[key] = parentRes
		return parentRes
	}
	cur := filepath.Join(parentRes.resolved, parts[len(parts)-1])
	info, err := os.Lstat(cur)
	if err != nil {
		var res dirCheckResult
		if errors.Is(err, os.ErrNotExist) {
			res = dirCheckResult{errCode: "NOT_EXIST"}
		} else {
			res = dirCheckResult{errCode: "STAT_FAILED"}
		}
		dv.cache[key] = res
		return res
	}
	if info.Mode()&os.ModeSymlink != 0 {
		resolved, rerr := filepath.EvalSymlinks(cur)
		if rerr != nil || !isWithinRoot(dv.realRoot, resolved) {
			res := dirCheckResult{errCode: "SYMLINK_ESCAPE"}
			dv.cache[key] = res
			return res
		}
		res := dirCheckResult{resolved: filepath.Clean(resolved)}
		dv.cache[key] = res
		return res
	}
	res := dirCheckResult{resolved: cur}
	dv.cache[key] = res
	return res
}

func prepareBatchHashJobs(realRoot string, rawPaths []string) ([]BatchHashEntry, []hashJob, bool) {
	entries := make([]BatchHashEntry, 0, len(rawPaths))
	jobs := make([]hashJob, 0, len(rawPaths))
	seen := make(map[string]struct{}, len(rawPaths))
	dv := newDirVerifier(realRoot)
	hasErrors := false

	addError := func(p string, exists bool, code string) {
		hasErrors = true
		entries = append(entries, BatchHashEntry{Path: p, Exists: exists, Error: code})
	}

	addFileJob := func(slashPath, fullPath string, knownReg bool) {
		if _, dup := seen[slashPath]; dup {
			return
		}
		seen[slashPath] = struct{}{}
		idx := len(entries)
		entries = append(entries, BatchHashEntry{Path: slashPath})
		jobs = append(jobs, hashJob{resultIdx: idx, fullPath: fullPath, knownReg: knownReg})
	}

	var walkDir func(dirSlash, dirFull string)
	walkDir = func(dirSlash, dirFull string) {
		dirEntries, err := os.ReadDir(dirFull)
		if err != nil {
			addError(dirSlash, true, "READDIR_FAILED")
			return
		}
		sort.Slice(dirEntries, func(i, j int) bool {
			return dirEntries[i].Name() < dirEntries[j].Name()
		})
		for _, de := range dirEntries {
			name := de.Name()
			childSlash := name
			if dirSlash != "" && dirSlash != "." {
				childSlash = dirSlash + "/" + name
			}
			childFull := filepath.Join(dirFull, name)
			typ := de.Type()
			if typ&os.ModeSymlink != 0 {
				resolved, rerr := filepath.EvalSymlinks(childFull)
				if rerr != nil || !isWithinRoot(realRoot, resolved) {
					addError(childSlash, false, "SYMLINK_ESCAPE")
					continue
				}
				tinfo, serr := os.Stat(resolved)
				if serr != nil {
					addError(childSlash, false, "SYMLINK_ESCAPE")
					continue
				}
				if tinfo.IsDir() {
					continue
				}
				if tinfo.Mode().IsRegular() {
					addFileJob(childSlash, resolved, true)
				}
				continue
			}
			if typ.IsDir() {
				walkDir(childSlash, childFull)
				continue
			}
			if typ.IsRegular() {
				addFileJob(childSlash, childFull, true)
				continue
			}
			// Fallback Lstat if filesystem returned ModeIrregular / unknown DirEntry type
			linfo, lerr := os.Lstat(childFull)
			if lerr != nil {
				if errors.Is(lerr, os.ErrNotExist) {
					continue
				}
				addError(childSlash, false, "STAT_FAILED")
				continue
			}
			if linfo.Mode()&os.ModeSymlink != 0 {
				resolved, rerr := filepath.EvalSymlinks(childFull)
				if rerr != nil || !isWithinRoot(realRoot, resolved) {
					addError(childSlash, false, "SYMLINK_ESCAPE")
					continue
				}
				if tinfo, serr := os.Stat(resolved); serr == nil && tinfo.Mode().IsRegular() {
					addFileJob(childSlash, resolved, true)
				}
			} else if linfo.IsDir() {
				walkDir(childSlash, childFull)
			} else if linfo.Mode().IsRegular() {
				addFileJob(childSlash, childFull, true)
			}
		}
	}

	// Fast path: pre-check unique parent directories (only ~tens of dirs for thousands of files),
	// then defer leaf Lstat + Open + SHA-256 into the parallel worker pool unless target is a directory.
	for _, raw := range rawPaths {
		slashPath, parts, errCode := validateRelPath(raw, true)
		if errCode != "" {
			addError(raw, false, errCode)
			continue
		}
		if len(parts) == 0 {
			walkDir(".", realRoot)
			continue
		}
		parentRes := dv.verifyParent(parts[:len(parts)-1])
		if parentRes.errCode == "NOT_EXIST" {
			if _, dup := seen[slashPath]; !dup {
				seen[slashPath] = struct{}{}
				entries = append(entries, BatchHashEntry{Path: slashPath, Exists: false})
			}
			continue
		}
		if parentRes.errCode != "" {
			addError(slashPath, false, parentRes.errCode)
			continue
		}
		fullPath := filepath.Join(parentRes.resolved, parts[len(parts)-1])
		// Check if it's already seen before doing anything
		if _, dup := seen[slashPath]; dup {
			continue
		}
		// Queue directly into worker pool; if a worker discovers it's a directory, we expand it after!
		seen[slashPath] = struct{}{}
		idx := len(entries)
		entries = append(entries, BatchHashEntry{Path: slashPath})
		jobs = append(jobs, hashJob{resultIdx: idx, fullPath: fullPath, knownReg: false})
	}

	return entries, jobs, hasErrors
}

type hashResetter interface {
	io.Writer
	Reset()
	Sum(b []byte) []byte
}

func hashPathInWorker(realRoot string, job hashJob, maxFileBytes int64, buf []byte, h hashResetter) (entry BatchHashEntry, isDir string) {
	targetPath := job.fullPath
	if !job.knownReg {
		linfo, lerr := os.Lstat(targetPath)
		if lerr != nil {
			if errors.Is(lerr, os.ErrNotExist) {
				return BatchHashEntry{Exists: false}, ""
			}
			return BatchHashEntry{Exists: false, Error: "STAT_FAILED"}, ""
		}
		if linfo.Mode()&os.ModeSymlink != 0 {
			resolved, rerr := filepath.EvalSymlinks(targetPath)
			if rerr != nil || !isWithinRoot(realRoot, resolved) {
				return BatchHashEntry{Exists: false, Error: "SYMLINK_ESCAPE"}, ""
			}
			tinfo, serr := os.Stat(resolved)
			if serr != nil {
				return BatchHashEntry{Exists: false, Error: "SYMLINK_ESCAPE"}, ""
			}
			if tinfo.IsDir() {
				return BatchHashEntry{}, resolved
			}
			if !tinfo.Mode().IsRegular() {
				return BatchHashEntry{Exists: true, Error: "NOT_REGULAR_FILE"}, ""
			}
			targetPath = resolved
		} else if linfo.IsDir() {
			return BatchHashEntry{}, targetPath
		} else if !linfo.Mode().IsRegular() {
			return BatchHashEntry{Exists: true, Error: "NOT_REGULAR_FILE"}, ""
		}
	}

	f, err := os.Open(targetPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return BatchHashEntry{Exists: false}, ""
		}
		return BatchHashEntry{Exists: true, Error: "OPEN_FAILED"}, ""
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		return BatchHashEntry{Exists: true, Error: "STAT_FAILED"}, ""
	}
	if !info.Mode().IsRegular() {
		return BatchHashEntry{Exists: true, Error: "NOT_REGULAR_FILE"}, ""
	}
	if maxFileBytes > 0 && info.Size() > maxFileBytes {
		return BatchHashEntry{Exists: true, Size: info.Size(), MtimeNs: info.ModTime().UnixNano(), Error: "TOO_LARGE"}, ""
	}

	h.Reset()
	var r io.Reader = f
	if maxFileBytes > 0 {
		r = io.LimitReader(f, maxFileBytes+1)
	}
	written, err := io.CopyBuffer(h, r, buf)
	if err != nil {
		return BatchHashEntry{Exists: true, Error: "READ_FAILED"}, ""
	}
	if maxFileBytes > 0 && written > maxFileBytes {
		return BatchHashEntry{Exists: true, Size: written, MtimeNs: info.ModTime().UnixNano(), Error: "TOO_LARGE"}, ""
	}
	return BatchHashEntry{
		Exists:  true,
		Size:    written,
		MtimeNs: info.ModTime().UnixNano(),
		SHA256:  hex.EncodeToString(h.Sum(nil)),
	}, ""
}

func runHashPool(realRoot string, entries []BatchHashEntry, jobs []hashJob, maxFileBytes int64, reqWorkers int) []int {
	workers := defaultWorkers(reqWorkers)
	if len(jobs) < workers {
		workers = len(jobs)
	}
	if workers <= 0 {
		return nil
	}
	dirIndices := make([]int, 0)
	dirPaths := make(map[int]string)
	var dirMu sync.Mutex

	jobCh := make(chan hashJob, len(jobs))
	for _, j := range jobs {
		jobCh <- j
	}
	close(jobCh)

	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			buf := make([]byte, 128*1024)
			h := sha256.New()
			for job := range jobCh {
				res, dirResolved := hashPathInWorker(realRoot, job, maxFileBytes, buf, h)
				if dirResolved != "" {
					dirMu.Lock()
					dirIndices = append(dirIndices, job.resultIdx)
					dirPaths[job.resultIdx] = dirResolved
					dirMu.Unlock()
					continue
				}
				res.Path = entries[job.resultIdx].Path
				entries[job.resultIdx] = res
			}
		}()
	}
	wg.Wait()

	if len(dirIndices) == 0 {
		return nil
	}
	sort.Ints(dirIndices)
	// Store resolved dir paths temporarily in Error field? Better return via separate slice.
	// We'll handle directory expansion cleanly in executeBatchHash.
	for _, idx := range dirIndices {
		entries[idx].SHA256 = dirPaths[idx] // internal handoff marker, cleared during expansion
	}
	return dirIndices
}

func expandDirectoryEntries(realRoot, dirSlash, dirFull string, seen map[string]struct{}) ([]BatchHashEntry, []hashJob, bool) {
	var entries []BatchHashEntry
	var jobs []hashJob
	hasErrors := false

	var walk func(slash, full string)
	walk = func(slash, full string) {
		dirEntries, err := os.ReadDir(full)
		if err != nil {
			hasErrors = true
			entries = append(entries, BatchHashEntry{Path: slash, Exists: true, Error: "READDIR_FAILED"})
			return
		}
		sort.Slice(dirEntries, func(i, j int) bool {
			return dirEntries[i].Name() < dirEntries[j].Name()
		})
		for _, de := range dirEntries {
			name := de.Name()
			childSlash := name
			if slash != "" && slash != "." {
				childSlash = slash + "/" + name
			}
			childFull := filepath.Join(full, name)
			typ := de.Type()
			if typ&os.ModeSymlink != 0 {
				resolved, rerr := filepath.EvalSymlinks(childFull)
				if rerr != nil || !isWithinRoot(realRoot, resolved) {
					hasErrors = true
					entries = append(entries, BatchHashEntry{Path: childSlash, Exists: false, Error: "SYMLINK_ESCAPE"})
					continue
				}
				tinfo, serr := os.Stat(resolved)
				if serr != nil {
					hasErrors = true
					entries = append(entries, BatchHashEntry{Path: childSlash, Exists: false, Error: "SYMLINK_ESCAPE"})
					continue
				}
				if tinfo.IsDir() {
					continue
				}
				if tinfo.Mode().IsRegular() {
					if _, dup := seen[childSlash]; !dup {
						seen[childSlash] = struct{}{}
						jobs = append(jobs, hashJob{resultIdx: len(entries), fullPath: resolved, knownReg: true})
						entries = append(entries, BatchHashEntry{Path: childSlash})
					}
				}
				continue
			}
			if typ.IsDir() {
				walk(childSlash, childFull)
				continue
			}
			if typ.IsRegular() {
				if _, dup := seen[childSlash]; !dup {
					seen[childSlash] = struct{}{}
					jobs = append(jobs, hashJob{resultIdx: len(entries), fullPath: childFull, knownReg: true})
					entries = append(entries, BatchHashEntry{Path: childSlash})
				}
				continue
			}
			linfo, lerr := os.Lstat(childFull)
			if lerr != nil {
				if errors.Is(lerr, os.ErrNotExist) {
					continue
				}
				hasErrors = true
				entries = append(entries, BatchHashEntry{Path: childSlash, Exists: false, Error: "STAT_FAILED"})
				continue
			}
			if linfo.Mode()&os.ModeSymlink != 0 {
				resolved, rerr := filepath.EvalSymlinks(childFull)
				if rerr != nil || !isWithinRoot(realRoot, resolved) {
					hasErrors = true
					entries = append(entries, BatchHashEntry{Path: childSlash, Exists: false, Error: "SYMLINK_ESCAPE"})
					continue
				}
				if tinfo, serr := os.Stat(resolved); serr == nil && tinfo.Mode().IsRegular() {
					if _, dup := seen[childSlash]; !dup {
						seen[childSlash] = struct{}{}
						jobs = append(jobs, hashJob{resultIdx: len(entries), fullPath: resolved, knownReg: true})
						entries = append(entries, BatchHashEntry{Path: childSlash})
					}
				}
			} else if linfo.IsDir() {
				walk(childSlash, childFull)
			} else if linfo.Mode().IsRegular() {
				if _, dup := seen[childSlash]; !dup {
					seen[childSlash] = struct{}{}
					jobs = append(jobs, hashJob{resultIdx: len(entries), fullPath: childFull, knownReg: true})
					entries = append(entries, BatchHashEntry{Path: childSlash})
				}
			}
		}
	}

	walk(dirSlash, dirFull)
	return entries, jobs, hasErrors
}

func executeBatchHash(req BatchHashRequest) BatchHashResponse {
	start := time.Now()
	if req.MaxFileBytes < 0 || req.Workers < 0 {
		return BatchHashResponse{
			OK:        false,
			Files:     []BatchHashEntry{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
			Error:     "maxFileBytes and workers must be non-negative",
		}
	}
	realRoot, err := validateRootDir(req.Root)
	if err != nil {
		return BatchHashResponse{
			OK:        false,
			Files:     []BatchHashEntry{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_ROOT",
			Error:     err.Error(),
		}
	}

	entries, jobs, hasErrors := prepareBatchHashJobs(realRoot, req.Paths)
	dirIndices := runHashPool(realRoot, entries, jobs, req.MaxFileBytes, req.Workers)

	// If any input paths turned out to be directories, expand them in place and hash their files in parallel.
	if len(dirIndices) > 0 {
		dirSet := make(map[int]string, len(dirIndices))
		for _, idx := range dirIndices {
			dirSet[idx] = entries[idx].SHA256
			entries[idx].SHA256 = ""
		}
		seen := make(map[string]struct{}, len(entries))
		for i, e := range entries {
			if _, isDir := dirSet[i]; !isDir {
				seen[e.Path] = struct{}{}
			}
		}
		expanded := make([]BatchHashEntry, 0, len(entries))
		var extraJobs []hashJob
		for i, e := range entries {
			dirFull, isDir := dirSet[i]
			if !isDir {
				expanded = append(expanded, e)
				continue
			}
			subEntries, subJobs, subErr := expandDirectoryEntries(realRoot, e.Path, dirFull, seen)
			if subErr {
				hasErrors = true
			}
			baseOffset := len(expanded)
			expanded = append(expanded, subEntries...)
			for _, sj := range subJobs {
				sj.resultIdx += baseOffset
				extraJobs = append(extraJobs, sj)
			}
		}
		entries = expanded
		if len(extraJobs) > 0 {
			runHashPool(realRoot, entries, extraJobs, req.MaxFileBytes, req.Workers)
		}
	}

	var totalBytes int64
	for i := range entries {
		if entries[i].Error != "" {
			hasErrors = true
		} else if entries[i].Exists {
			totalBytes += entries[i].Size
		}
	}

	resp := BatchHashResponse{
		OK:         !hasErrors,
		Files:      entries,
		TotalBytes: totalBytes,
		ElapsedMs:  elapsedMs(start),
	}
	if hasErrors {
		resp.ErrorCode = "PARTIAL_OR_POLICY_ERROR"
		var failedPaths []string
		for _, e := range entries {
			if e.Error != "" {
				failedPaths = append(failedPaths, fmt.Sprintf("%s(%s)", e.Path, e.Error))
				if len(failedPaths) >= 5 {
					break
				}
			}
		}
		resp.Error = strings.Join(failedPaths, ", ")
	}
	return resp
}

func handleBatchHash(stdin io.Reader, stdout io.Writer, stderr io.Writer) int {
	start := time.Now()
	var req BatchHashRequest
	if err := readJSONStdin(stdin, &req); err != nil {
		_ = writeJSON(stdout, BatchHashResponse{
			OK:        false,
			Files:     []BatchHashEntry{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
			Error:     err.Error(),
		})
		return 1
	}
	resp := executeBatchHash(req)
	if err := writeJSON(stdout, resp); err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	if !resp.OK {
		return 1
	}
	return 0
}
