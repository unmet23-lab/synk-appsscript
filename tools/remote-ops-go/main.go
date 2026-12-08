package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

const (
	appName          = "synk-remote-ops"
	appVersion       = "1.0.0"
	maxStdinJSONSize = 64 * 1024 * 1024
)

type versionResponse struct {
	OK        bool     `json:"ok"`
	Name      string   `json:"name"`
	Version   string   `json:"version"`
	GoVersion string   `json:"goVersion"`
	OS        string   `json:"os"`
	Arch      string   `json:"arch"`
	Commands  []string `json:"commands"`
}

type genericErrorResponse struct {
	OK        bool    `json:"ok"`
	ErrorCode string  `json:"errorCode"`
	Error     string  `json:"error"`
	ElapsedMs float64 `json:"elapsedMs"`
}

func elapsedMs(start time.Time) float64 {
	return math.Round(float64(time.Since(start).Microseconds())/10.0) / 100.0
}

func writeJSON(w io.Writer, v any) error {
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	return enc.Encode(v)
}

func readJSONStdin(r io.Reader, dst any) error {
	data, err := io.ReadAll(io.LimitReader(r, maxStdinJSONSize+1))
	if err != nil {
		return fmt.Errorf("failed reading stdin: %w", err)
	}
	if int64(len(data)) > maxStdinJSONSize {
		return errors.New("stdin JSON exceeds maximum size")
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	if err := dec.Decode(dst); err != nil {
		return fmt.Errorf("invalid JSON input: %w", err)
	}
	return nil
}

func defaultWorkers(requested int) int {
	if requested > 0 {
		if requested > 16 {
			return 16
		}
		return requested
	}
	n := runtime.NumCPU()
	if n < 1 {
		return 1
	}
	if n > 8 {
		return 8
	}
	return n
}

func isWithinRoot(realRoot, realTarget string) bool {
	root := filepath.Clean(realRoot)
	target := filepath.Clean(realTarget)
	sep := string(filepath.Separator)
	if runtime.GOOS == "windows" {
		rootL := strings.ToLower(root)
		targetL := strings.ToLower(target)
		if targetL == rootL {
			return true
		}
		if !strings.HasSuffix(rootL, sep) {
			rootL += sep
		}
		return strings.HasPrefix(targetL, rootL)
	}
	if target == root {
		return true
	}
	if !strings.HasSuffix(root, sep) {
		root += sep
	}
	return strings.HasPrefix(target, root)
}

func validateRootDir(root string) (string, error) {
	if root == "" || strings.ContainsRune(root, 0) {
		return "", errors.New("root directory is empty or contains NUL")
	}
	absRoot, err := filepath.Abs(root)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(absRoot)
	if err != nil {
		return "", err
	}
	if !info.IsDir() {
		return "", errors.New("root path is not a directory")
	}
	realRoot, err := filepath.EvalSymlinks(absRoot)
	if err != nil {
		return "", err
	}
	return filepath.Clean(realRoot), nil
}

// validateRelPath checks relative path syntax before filesystem access.
// Returns clean slash-separated segments or an error code (ABSOLUTE_PATH / PATH_ESCAPE / INVALID_PATH).
func validateRelPath(raw string, allowDot bool) (string, []string, string) {
	if raw == "" || strings.ContainsRune(raw, 0) {
		return "", nil, "INVALID_PATH"
	}
	if filepath.IsAbs(raw) || strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "\\") {
		return "", nil, "ABSOLUTE_PATH"
	}
	if len(raw) >= 2 && raw[1] == ':' && ((raw[0] >= 'a' && raw[0] <= 'z') || (raw[0] >= 'A' && raw[0] <= 'Z')) {
		return "", nil, "ABSOLUTE_PATH"
	}
	normalized := strings.ReplaceAll(raw, "\\", "/")
	if allowDot && normalized == "." {
		return ".", nil, ""
	}
	parts := strings.Split(normalized, "/")
	cleanParts := make([]string, 0, len(parts))
	for _, seg := range parts {
		if seg == "" {
			return "", nil, "INVALID_PATH"
		}
		if seg == ".." {
			return "", nil, "PATH_ESCAPE"
		}
		if seg == "." {
			if !allowDot {
				return "", nil, "INVALID_PATH"
			}
			continue
		}
		if runtime.GOOS == "windows" && strings.ContainsRune(seg, ':') {
			return "", nil, "INVALID_PATH"
		}
		cleanParts = append(cleanParts, seg)
	}
	if len(cleanParts) == 0 {
		if allowDot {
			return ".", nil, ""
		}
		return "", nil, "INVALID_PATH"
	}
	return strings.Join(cleanParts, "/"), cleanParts, ""
}

type execResult struct {
	OK           bool
	ExitCode     int
	Stdout       string
	Stderr       string
	ElapsedMs    float64
	TimedOut     bool
	LimitHit     bool
	StartFailed  bool
	StartErrText string
}

func readPipeLimited(r io.Reader, limit int64, onLimit func()) ([]byte, bool, error) {
	if limit < 0 {
		limit = 0
	}
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	exceeded := int64(len(data)) > limit
	if exceeded {
		data = data[:limit]
		if onLimit != nil {
			onLimit()
		}
		_, _ = io.Copy(io.Discard, r)
	}
	return data, exceeded, err
}

func runCommandWithLimits(
	parentCtx context.Context,
	bin string,
	args []string,
	input string,
	timeoutMs int,
	maxStdoutBytes int64,
	maxStderrBytes int64,
) execResult {
	start := time.Now()
	if timeoutMs <= 0 {
		timeoutMs = 10000
	}
	if maxStdoutBytes <= 0 {
		maxStdoutBytes = 64 * 1024 * 1024
	}
	if maxStderrBytes <= 0 {
		maxStderrBytes = 1024 * 1024
	}

	timeoutCtx, timeoutCancel := context.WithTimeout(parentCtx, time.Duration(timeoutMs)*time.Millisecond)
	defer timeoutCancel()

	runCtx, runCancel := context.WithCancel(timeoutCtx)
	defer runCancel()

	cmd := exec.CommandContext(runCtx, bin, args...)
	configureCmd(cmd)
	cmd.WaitDelay = 2 * time.Second
	cmd.Stdin = strings.NewReader(input)

	stdoutPipe, err := cmd.StdoutPipe()
	if err != nil {
		return execResult{
			ExitCode:     -1,
			ElapsedMs:    elapsedMs(start),
			StartFailed:  true,
			StartErrText: err.Error(),
		}
	}
	stderrPipe, err := cmd.StderrPipe()
	if err != nil {
		return execResult{
			ExitCode:     -1,
			ElapsedMs:    elapsedMs(start),
			StartFailed:  true,
			StartErrText: err.Error(),
		}
	}

	if err := cmd.Start(); err != nil {
		return execResult{
			ExitCode:     -1,
			ElapsedMs:    elapsedMs(start),
			StartFailed:  true,
			StartErrText: err.Error(),
		}
	}

	var (
		wg            sync.WaitGroup
		stdoutBytes   []byte
		stderrBytes   []byte
		stdoutOver    bool
		stderrOver    bool
		stdoutReadErr error
		stderrReadErr error
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		stdoutBytes, stdoutOver, stdoutReadErr = readPipeLimited(stdoutPipe, maxStdoutBytes, runCancel)
	}()
	go func() {
		defer wg.Done()
		stderrBytes, stderrOver, stderrReadErr = readPipeLimited(stderrPipe, maxStderrBytes, runCancel)
	}()

	wg.Wait()
	waitErr := cmd.Wait()
	_ = stdoutReadErr
	_ = stderrReadErr

	res := execResult{
		Stdout:    string(stdoutBytes),
		Stderr:    string(stderrBytes),
		ElapsedMs: elapsedMs(start),
	}

	if stdoutOver || stderrOver {
		res.ExitCode = -1
		res.LimitHit = true
		return res
	}
	if errors.Is(timeoutCtx.Err(), context.DeadlineExceeded) || errors.Is(parentCtx.Err(), context.DeadlineExceeded) {
		res.ExitCode = -1
		res.TimedOut = true
		return res
	}
	if waitErr != nil {
		var exitErr *exec.ExitError
		if errors.As(waitErr, &exitErr) {
			res.ExitCode = exitErr.ExitCode()
		} else {
			res.ExitCode = -1
		}
		return res
	}
	res.OK = true
	res.ExitCode = 0
	return res
}

func runCLI(args []string, stdin io.Reader, stdout io.Writer, stderr io.Writer) int {
	if len(args) < 1 {
		fmt.Fprintf(stderr, "usage: %s <pull-rpc|batch-hash|sync-bundle|probe-slots|version>\n", appName)
		return 2
	}
	switch args[0] {
	case "version":
		resp := versionResponse{
			OK:        true,
			Name:      appName,
			Version:   appVersion,
			GoVersion: runtime.Version(),
			OS:        runtime.GOOS,
			Arch:      runtime.GOARCH,
			Commands:  []string{"pull-rpc", "batch-hash", "sync-bundle", "probe-slots", "version"},
		}
		if err := writeJSON(stdout, resp); err != nil {
			fmt.Fprintln(stderr, err)
			return 1
		}
		return 0
	case "pull-rpc":
		return handlePullRPC(stdin, stdout, stderr)
	case "batch-hash":
		return handleBatchHash(stdin, stdout, stderr)
	case "sync-bundle":
		return handleSyncBundle(stdin, stdout, stderr)
	case "probe-slots":
		return handleProbeSlots(stdin, stdout, stderr)
	default:
		fmt.Fprintf(stderr, "unknown subcommand: %s\n", args[0])
		return 2
	}
}

func main() {
	os.Exit(runCLI(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}
