package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	defaultPullTimeoutMs = 240000
	defaultPullMaxStdout = 64 * 1024 * 1024
	defaultPullMaxStderr = 1 * 1024 * 1024
)

type PullRPCRequest struct {
	SSHBin              string   `json:"sshBin"`
	SSHArgs             []string `json:"sshArgs"`
	Input               string   `json:"input"`
	TimeoutMs           int      `json:"timeoutMs"`
	MaxStdoutBytes      int64    `json:"maxStdoutBytes"`
	MaxStderrBytes      int64    `json:"maxStderrBytes"`
	VerifyPayloadSha256 bool     `json:"verifyPayloadSha256,omitempty"`
	KeyFile             string   `json:"keyFile"`
	KnownHostsFile      string   `json:"knownHostsFile"`
}

type PullRPCResponse struct {
	OK        bool    `json:"ok"`
	ExitCode  int     `json:"exitCode"`
	Stdout    string  `json:"stdout"`
	Stderr    string  `json:"stderr"`
	ElapsedMs float64 `json:"elapsedMs"`
	TimedOut  bool    `json:"timedOut"`
	ErrorCode string  `json:"errorCode,omitempty"`
}

func checkRegularFile(p string) bool {
	if p == "" || strings.ContainsRune(p, 0) {
		return false
	}
	info, err := os.Lstat(p)
	if err != nil {
		return false
	}
	return info.Mode().IsRegular()
}

func parseSSHOption(opt string) (string, string, bool) {
	trimmed := strings.TrimSpace(opt)
	if trimmed == "" {
		return "", "", false
	}
	if idx := strings.IndexByte(trimmed, '='); idx >= 0 {
		k := strings.ToLower(strings.TrimSpace(trimmed[:idx]))
		v := strings.ToLower(strings.TrimSpace(trimmed[idx+1:]))
		return k, v, k != ""
	}
	fields := strings.Fields(trimmed)
	if len(fields) >= 2 {
		return strings.ToLower(fields[0]), strings.ToLower(strings.Join(fields[1:], " ")), true
	}
	return "", "", false
}

func validateSSHArgs(sshBin string, args []string) (string, error) {
	if strings.ContainsRune(sshBin, 0) {
		return "SSH_ARGS_INVALID", fmt.Errorf("sshBin contains NUL byte")
	}
	hasStrict := false
	hasBatch := false
	stopOptions := false

	for i := 0; i < len(args); i++ {
		arg := args[i]
		if strings.ContainsRune(arg, 0) {
			return "SSH_ARGS_INVALID", fmt.Errorf("sshArgs contains NUL byte")
		}
		if stopOptions {
			continue
		}
		if arg == "--" {
			stopOptions = true
			continue
		}
		var opt string
		if arg == "-o" {
			if i+1 >= len(args) {
				return "SSH_ARGS_INVALID", fmt.Errorf("dangling -o option")
			}
			i++
			if strings.ContainsRune(args[i], 0) {
				return "SSH_ARGS_INVALID", fmt.Errorf("sshArgs contains NUL byte")
			}
			opt = args[i]
		} else if strings.HasPrefix(arg, "-o") && len(arg) > 2 {
			opt = arg[2:]
		} else {
			continue
		}

		k, v, ok := parseSSHOption(opt)
		if !ok {
			continue
		}
		switch k {
		case "stricthostkeychecking":
			if v != "yes" {
				return "SSH_ARGS_INVALID", fmt.Errorf("StrictHostKeyChecking must be yes, got %q", v)
			}
			hasStrict = true
		case "batchmode":
			if v != "yes" {
				return "SSH_ARGS_INVALID", fmt.Errorf("BatchMode must be yes, got %q", v)
			}
			hasBatch = true
		case "userknownhostsfile":
			if v == "/dev/null" || v == "none" || v == "nul" {
				return "SSH_ARGS_INVALID", fmt.Errorf("UserKnownHostsFile cannot be disabled (%q)", v)
			}
		}
	}

	if !hasStrict || !hasBatch {
		return "SSH_ARGS_INVALID", fmt.Errorf("required SSH options missing (StrictHostKeyChecking=yes: %v, BatchMode=yes: %v)", hasStrict, hasBatch)
	}
	return "", nil
}

type payloadFileItem struct {
	Rel    string `json:"rel"`
	Size   *int64 `json:"size"`
	SHA256 string `json:"sha256"`
	Body   string `json:"body"`
	Error  string `json:"error"`
}

type payloadEnvelope struct {
	Files []payloadFileItem `json:"files"`
}

func verifyPullPayloadSha256(stdout string) (string, string) {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal([]byte(stdout), &raw); err != nil || raw == nil {
		return "INVALID_JSON", "stdout is not a valid JSON object"
	}
	_, exists := raw["files"]
	if !exists {
		return "", ""
	}
	var env payloadEnvelope
	if err := json.Unmarshal([]byte(stdout), &env); err != nil {
		return "INVALID_JSON", "files field is malformed"
	}
	if len(env.Files) == 0 {
		return "", ""
	}

	workers := defaultWorkers(0)
	if workers > len(env.Files) {
		workers = len(env.Files)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	jobs := make(chan int, len(env.Files))
	for i := range env.Files {
		jobs <- i
	}
	close(jobs)

	var (
		mu       sync.Mutex
		firstErr string
		wg       sync.WaitGroup
	)

	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for idx := range jobs {
				if ctx.Err() != nil {
					return
				}
				item := env.Files[idx]
				if item.Error != "" || (item.Body == "" && item.SHA256 == "") {
					continue
				}
				if item.SHA256 == "" {
					mu.Lock()
					if firstErr == "" {
						firstErr = fmt.Sprintf("missing sha256 for %s", item.Rel)
						cancel()
					}
					mu.Unlock()
					return
				}
				decoded, err := base64.StdEncoding.DecodeString(item.Body)
				if err != nil {
					mu.Lock()
					if firstErr == "" {
						firstErr = fmt.Sprintf("invalid base64 for %s", item.Rel)
						cancel()
					}
					mu.Unlock()
					return
				}
				if item.Size != nil && int64(len(decoded)) != *item.Size {
					mu.Lock()
					if firstErr == "" {
						firstErr = fmt.Sprintf("size mismatch for %s", item.Rel)
						cancel()
					}
					mu.Unlock()
					return
				}
				sum := sha256.Sum256(decoded)
				gotHex := hex.EncodeToString(sum[:])
				if !strings.EqualFold(gotHex, item.SHA256) {
					mu.Lock()
					if firstErr == "" {
						firstErr = fmt.Sprintf("sha256 mismatch for %s", item.Rel)
						cancel()
					}
					mu.Unlock()
					return
				}
			}
		}()
	}
	wg.Wait()

	if firstErr != "" {
		return "PAYLOAD_SHA256_MISMATCH", firstErr
	}
	return "", ""
}

func executePullRPC(req PullRPCRequest) PullRPCResponse {
	start := time.Now()
	if req.TimeoutMs < 0 || req.MaxStdoutBytes < 0 || req.MaxStderrBytes < 0 {
		return PullRPCResponse{
			OK:        false,
			ExitCode:  -1,
			Stderr:    "timeoutMs and output byte limits must be non-negative",
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
		}
	}
	if !checkRegularFile(req.KeyFile) || !checkRegularFile(req.KnownHostsFile) {
		return PullRPCResponse{
			OK:        false,
			ExitCode:  -1,
			Stderr:    "keyFile or knownHostsFile is missing or not a regular file",
			ElapsedMs: elapsedMs(start),
			ErrorCode: "SSH_FILE_MISSING",
		}
	}

	sshBin := req.SSHBin
	if sshBin == "" {
		sshBin = "ssh"
	}
	if code, err := validateSSHArgs(sshBin, req.SSHArgs); code != "" {
		return PullRPCResponse{
			OK:        false,
			ExitCode:  -1,
			Stderr:    err.Error(),
			ElapsedMs: elapsedMs(start),
			ErrorCode: code,
		}
	}

	timeoutMs := req.TimeoutMs
	if timeoutMs == 0 {
		timeoutMs = defaultPullTimeoutMs
	}
	maxOut := req.MaxStdoutBytes
	if maxOut == 0 {
		maxOut = defaultPullMaxStdout
	}
	maxErr := req.MaxStderrBytes
	if maxErr == 0 {
		maxErr = defaultPullMaxStderr
	}

	res := runCommandWithLimits(context.Background(), sshBin, req.SSHArgs, req.Input, timeoutMs, maxOut, maxErr)
	resp := PullRPCResponse{
		OK:        res.OK,
		ExitCode:  res.ExitCode,
		Stdout:    res.Stdout,
		Stderr:    res.Stderr,
		ElapsedMs: res.ElapsedMs,
		TimedOut:  res.TimedOut,
	}

	switch {
	case res.StartFailed:
		resp.OK = false
		resp.ErrorCode = "SSH_START_FAILED"
		if resp.Stderr == "" {
			resp.Stderr = res.StartErrText
		}
	case res.LimitHit:
		resp.OK = false
		resp.ErrorCode = "OUTPUT_LIMIT"
	case res.TimedOut:
		resp.OK = false
		resp.ErrorCode = "SSH_TIMEOUT"
	case res.ExitCode != 0:
		resp.OK = false
		if res.ExitCode == 255 {
			resp.ErrorCode = "SSH_FAILED"
		} else {
			resp.ErrorCode = "REMOTE_EXIT"
		}
	default:
		if req.VerifyPayloadSha256 {
			if code, detail := verifyPullPayloadSha256(resp.Stdout); code != "" {
				resp.OK = false
				resp.ErrorCode = code
				if resp.Stderr != "" {
					resp.Stderr += "\n"
				}
				resp.Stderr += detail
			}
		}
	}
	return resp
}

func handlePullRPC(stdin io.Reader, stdout io.Writer, stderr io.Writer) int {
	start := time.Now()
	var req PullRPCRequest
	if err := readJSONStdin(stdin, &req); err != nil {
		_ = writeJSON(stdout, PullRPCResponse{
			OK:        false,
			ExitCode:  -1,
			Stderr:    err.Error(),
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
		})
		return 1
	}
	resp := executePullRPC(req)
	if err := writeJSON(stdout, resp); err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	if !resp.OK {
		return 1
	}
	return 0
}
