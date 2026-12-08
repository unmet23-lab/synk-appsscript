package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// TestHelperProcess is invoked via os.Executable() to act as a deterministic cross-platform fake ssh/probe binary.
func TestHelperProcess(t *testing.T) {
	mode := os.Getenv("SYNK_TEST_HELPER_MODE")
	if mode == "" {
		return
	}
	switch mode {
	case "echo-stdin-json":
		in, _ := io.ReadAll(os.Stdin)
		payload := map[string]any{
			"received": string(in),
			"args":     os.Args,
		}
		_ = json.NewEncoder(os.Stdout).Encode(payload)
		os.Exit(0)
	case "concurrent-flood":
		// Emit 256 KiB to both stdout and stderr concurrently to catch pipe deadlocks.
		done := make(chan struct{})
		chunkOut := strings.Repeat("O", 4096)
		chunkErr := strings.Repeat("E", 4096)
		go func() {
			for i := 0; i < 64; i++ {
				_, _ = os.Stderr.WriteString(chunkErr)
			}
			close(done)
		}()
		for i := 0; i < 64; i++ {
			_, _ = os.Stdout.WriteString(chunkOut)
		}
		<-done
		os.Exit(0)
	case "big-stdout":
		chunk := strings.Repeat("X", 8192)
		for i := 0; i < 128; i++ {
			_, _ = os.Stdout.WriteString(chunk)
		}
		os.Exit(0)
	case "sleep":
		ms := 2000
		if v := os.Getenv("SYNK_TEST_HELPER_SLEEP_MS"); v != "" {
			_, _ = fmt.Sscanf(v, "%d", &ms)
		}
		time.Sleep(time.Duration(ms) * time.Millisecond)
		fmt.Print("slept:" + os.Getenv("SYNK_TEST_HELPER_TAG"))
		os.Exit(0)
	case "exit-255":
		fmt.Fprint(os.Stderr, "ssh: connection refused")
		os.Exit(255)
	case "exit-7":
		fmt.Fprint(os.Stderr, "remote error")
		os.Exit(7)
	case "payload-valid":
		body := []byte("hello synk payload")
		sum := sha256.Sum256(body)
		out := map[string]any{
			"files": []map[string]any{
				{
					"rel":    "info/2026-12-09/a.md",
					"size":   len(body),
					"sha256": hex.EncodeToString(sum[:]),
					"body":   base64.StdEncoding.EncodeToString(body),
				},
			},
		}
		_ = json.NewEncoder(os.Stdout).Encode(out)
		os.Exit(0)
	case "payload-bad-sha":
		body := []byte("tampered payload")
		out := map[string]any{
			"files": []map[string]any{
				{
					"rel":    "info/2026-12-09/a.md",
					"size":   len(body),
					"sha256": strings.Repeat("0", 64),
					"body":   base64.StdEncoding.EncodeToString(body),
				},
			},
		}
		_ = json.NewEncoder(os.Stdout).Encode(out)
		os.Exit(0)
	case "not-json":
		fmt.Print("plain text not json")
		os.Exit(0)
	case "probe-arg":
		// Args after "--" carry action: ok:<msg> | sleep:<ms>:<msg> | fail:<code>
		action := "ok:default"
		for i, a := range os.Args {
			if a == "--" && i+1 < len(os.Args) {
				action = os.Args[i+1]
				break
			}
		}
		parts := strings.Split(action, ":")
		switch parts[0] {
		case "ok":
			if len(parts) > 1 {
				fmt.Print(parts[1])
			}
			os.Exit(0)
		case "sleep":
			ms := 200
			msg := "done"
			if len(parts) > 1 {
				_, _ = fmt.Sscanf(parts[1], "%d", &ms)
			}
			if len(parts) > 2 {
				msg = parts[2]
			}
			time.Sleep(time.Duration(ms) * time.Millisecond)
			fmt.Print(msg)
			os.Exit(0)
		case "fail":
			code := 3
			if len(parts) > 1 {
				_, _ = fmt.Sscanf(parts[1], "%d", &code)
			}
			fmt.Fprintf(os.Stderr, "failed-%d", code)
			os.Exit(code)
		}
		os.Exit(0)
	default:
		os.Exit(99)
	}
}

func makeDummySSHFiles(t *testing.T) (string, string) {
	t.Helper()
	dir := t.TempDir()
	key := filepath.Join(dir, "id_ed25519")
	known := filepath.Join(dir, "known_hosts")
	if err := os.WriteFile(key, []byte("dummy-key"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(known, []byte("synk-auto ssh-ed25519 AAAA"), 0o600); err != nil {
		t.Fatal(err)
	}
	return key, known
}

func TestVersionCLI(t *testing.T) {
	var stdout, stderr bytes.Buffer
	code := runCLI([]string{"version"}, strings.NewReader(""), &stdout, &stderr)
	if code != 0 {
		t.Fatalf("expected exit 0, got %d stderr=%s", code, stderr.String())
	}
	var resp versionResponse
	if err := json.Unmarshal(stdout.Bytes(), &resp); err != nil {
		t.Fatalf("invalid json: %v (%s)", err, stdout.String())
	}
	if !resp.OK || resp.OS != runtime.GOOS || resp.Arch != runtime.GOARCH || !strings.HasPrefix(resp.GoVersion, "go") {
		t.Fatalf("unexpected version response: %+v", resp)
	}
}

func TestPullRPCSecurityValidation(t *testing.T) {
	key, known := makeDummySSHFiles(t)
	dir := t.TempDir()

	// Missing key file
	r := executePullRPC(PullRPCRequest{
		SSHBin:         "ssh",
		SSHArgs:        []string{"-o", "StrictHostKeyChecking=yes", "-o", "BatchMode=yes"},
		KeyFile:        filepath.Join(dir, "missing"),
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_FILE_MISSING" {
		t.Fatalf("expected SSH_FILE_MISSING, got %+v", r)
	}

	// Directory passed instead of regular file
	r = executePullRPC(PullRPCRequest{
		SSHBin:         "ssh",
		SSHArgs:        []string{"-o", "StrictHostKeyChecking=yes", "-o", "BatchMode=yes"},
		KeyFile:        dir,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_FILE_MISSING" {
		t.Fatalf("expected SSH_FILE_MISSING for directory keyFile, got %+v", r)
	}

	// Missing StrictHostKeyChecking=yes
	r = executePullRPC(PullRPCRequest{
		SSHBin:         "ssh",
		SSHArgs:        []string{"-o", "BatchMode=yes", "user@host"},
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_ARGS_INVALID" {
		t.Fatalf("expected SSH_ARGS_INVALID without StrictHostKeyChecking, got %+v", r)
	}

	// Missing BatchMode=yes
	r = executePullRPC(PullRPCRequest{
		SSHBin:         "ssh",
		SSHArgs:        []string{"-o", "StrictHostKeyChecking=yes", "user@host"},
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_ARGS_INVALID" {
		t.Fatalf("expected SSH_ARGS_INVALID without BatchMode, got %+v", r)
	}

	// Conflicting StrictHostKeyChecking=no override
	r = executePullRPC(PullRPCRequest{
		SSHBin:         "ssh",
		SSHArgs:        []string{"-o", "StrictHostKeyChecking=yes", "-o", "BatchMode=yes", "-oStrictHostKeyChecking=no"},
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_ARGS_INVALID" {
		t.Fatalf("expected SSH_ARGS_INVALID on conflicting StrictHostKeyChecking, got %+v", r)
	}

	// UserKnownHostsFile=/dev/null rejected
	r = executePullRPC(PullRPCRequest{
		SSHBin:         "ssh",
		SSHArgs:        []string{"-o", "StrictHostKeyChecking=yes", "-o", "BatchMode=yes", "-o", "UserKnownHostsFile=/dev/null"},
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_ARGS_INVALID" {
		t.Fatalf("expected SSH_ARGS_INVALID on UserKnownHostsFile=/dev/null, got %+v", r)
	}
}

func TestMain(m *testing.M) {
	if os.Getenv("SYNK_TEST_HELPER_MODE") != "" {
		TestHelperProcess(nil)
		return
	}
	os.Exit(m.Run())
}

func TestPullRPCEndToEndWithHelper(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	key, known := makeDummySSHFiles(t)
	validArgs := []string{"-o", "StrictHostKeyChecking=yes", "-o", "BatchMode=yes", "-o", "UserKnownHostsFile=" + known}

	// 1. Normal echo success
	t.Setenv("SYNK_TEST_HELPER_MODE", "echo-stdin-json")
	r := executePullRPC(PullRPCRequest{
		SSHBin:         exe,
		SSHArgs:        validArgs,
		Input:          `{"mode":"list"}`,
		TimeoutMs:      5000,
		MaxStdoutBytes: 1024 * 1024,
		MaxStderrBytes: 1024 * 1024,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if !r.OK || r.ExitCode != 0 || r.TimedOut || r.ErrorCode != "" {
		t.Fatalf("expected ok, got %+v", r)
	}
	if !strings.Contains(r.Stdout, `{\"mode\":\"list\"}`) {
		t.Fatalf("unexpected stdout: %s", r.Stdout)
	}

	// 2. Concurrent 256 KiB stdout + 256 KiB stderr without pipe deadlock
	t.Setenv("SYNK_TEST_HELPER_MODE", "concurrent-flood")
	r = executePullRPC(PullRPCRequest{
		SSHBin:         exe,
		SSHArgs:        validArgs,
		TimeoutMs:      5000,
		MaxStdoutBytes: 512 * 1024,
		MaxStderrBytes: 512 * 1024,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if !r.OK || len(r.Stdout) != 256*1024 || len(r.Stderr) != 256*1024 {
		t.Fatalf("concurrent flood failed: ok=%v out=%d err=%d code=%s", r.OK, len(r.Stdout), len(r.Stderr), r.ErrorCode)
	}

	// 3. Output limit enforcement
	t.Setenv("SYNK_TEST_HELPER_MODE", "big-stdout")
	r = executePullRPC(PullRPCRequest{
		SSHBin:         exe,
		SSHArgs:        validArgs,
		TimeoutMs:      5000,
		MaxStdoutBytes: 4096,
		MaxStderrBytes: 4096,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "OUTPUT_LIMIT" || len(r.Stdout) > 4096 {
		t.Fatalf("expected OUTPUT_LIMIT, got ok=%v code=%s len=%d", r.OK, r.ErrorCode, len(r.Stdout))
	}

	// 4. Timeout cancellation
	t.Setenv("SYNK_TEST_HELPER_MODE", "sleep")
	t.Setenv("SYNK_TEST_HELPER_SLEEP_MS", "5000")
	r = executePullRPC(PullRPCRequest{
		SSHBin:         exe,
		SSHArgs:        validArgs,
		TimeoutMs:      250,
		MaxStdoutBytes: 64 * 1024,
		MaxStderrBytes: 64 * 1024,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || !r.TimedOut || r.ErrorCode != "SSH_TIMEOUT" {
		t.Fatalf("expected SSH_TIMEOUT, got %+v", r)
	}

	// 5. SSH exit 255 vs remote non-zero exit
	t.Setenv("SYNK_TEST_HELPER_MODE", "exit-255")
	r = executePullRPC(PullRPCRequest{
		SSHBin:         exe,
		SSHArgs:        validArgs,
		TimeoutMs:      5000,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ExitCode != 255 || r.ErrorCode != "SSH_FAILED" {
		t.Fatalf("expected SSH_FAILED(255), got %+v", r)
	}

	t.Setenv("SYNK_TEST_HELPER_MODE", "exit-7")
	r = executePullRPC(PullRPCRequest{
		SSHBin:         exe,
		SSHArgs:        validArgs,
		TimeoutMs:      5000,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ExitCode != 7 || r.ErrorCode != "REMOTE_EXIT" {
		t.Fatalf("expected REMOTE_EXIT(7), got %+v", r)
	}

	// 6. VerifyPayloadSha256 success, mismatch, and invalid JSON
	t.Setenv("SYNK_TEST_HELPER_MODE", "payload-valid")
	r = executePullRPC(PullRPCRequest{
		SSHBin:              exe,
		SSHArgs:             validArgs,
		TimeoutMs:           5000,
		VerifyPayloadSha256: true,
		KeyFile:             key,
		KnownHostsFile:      known,
	})
	if !r.OK || r.ErrorCode != "" {
		t.Fatalf("expected valid payload sha256 to succeed, got %+v", r)
	}

	t.Setenv("SYNK_TEST_HELPER_MODE", "payload-bad-sha")
	r = executePullRPC(PullRPCRequest{
		SSHBin:              exe,
		SSHArgs:             validArgs,
		TimeoutMs:           5000,
		VerifyPayloadSha256: true,
		KeyFile:             key,
		KnownHostsFile:      known,
	})
	if r.OK || r.ErrorCode != "PAYLOAD_SHA256_MISMATCH" {
		t.Fatalf("expected PAYLOAD_SHA256_MISMATCH, got %+v", r)
	}

	t.Setenv("SYNK_TEST_HELPER_MODE", "not-json")
	r = executePullRPC(PullRPCRequest{
		SSHBin:              exe,
		SSHArgs:             validArgs,
		TimeoutMs:           5000,
		VerifyPayloadSha256: true,
		KeyFile:             key,
		KnownHostsFile:      known,
	})
	if r.OK || r.ErrorCode != "INVALID_JSON" {
		t.Fatalf("expected INVALID_JSON, got %+v", r)
	}

	// 7. Non-existent binary -> SSH_START_FAILED
	t.Setenv("SYNK_TEST_HELPER_MODE", "")
	r = executePullRPC(PullRPCRequest{
		SSHBin:         filepath.Join(t.TempDir(), "does-not-exist-ssh-bin"),
		SSHArgs:        validArgs,
		TimeoutMs:      2000,
		KeyFile:        key,
		KnownHostsFile: known,
	})
	if r.OK || r.ErrorCode != "SSH_START_FAILED" {
		t.Fatalf("expected SSH_START_FAILED, got %+v", r)
	}
}

func TestIsWithinRootBoundary(t *testing.T) {
	base := t.TempDir()
	realBase, err := filepath.EvalSymlinks(base)
	if err != nil {
		t.Fatal(err)
	}
	if !isWithinRoot(realBase, realBase) {
		t.Fatal("root itself must be within root")
	}
	if !isWithinRoot(realBase, filepath.Join(realBase, "sub", "a.txt")) {
		t.Fatal("nested child must be within root")
	}
	if isWithinRoot(realBase, realBase+"-sibling") {
		t.Fatal("sibling prefix-collision directory must NOT be within root")
	}
	if isWithinRoot(realBase, filepath.Dir(realBase)) {
		t.Fatal("parent directory must NOT be within root")
	}
}

func TestBatchHash(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	outsideFile := filepath.Join(outside, "secret.txt")
	_ = os.WriteFile(outsideFile, []byte("secret"), 0o600)

	if err := os.MkdirAll(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	f1Body := []byte("alpha content\n")
	f2Body := []byte("beta content 12345\n")
	_ = os.WriteFile(filepath.Join(root, "a.txt"), f1Body, 0o644)
	_ = os.WriteFile(filepath.Join(root, "sub", "b.txt"), f2Body, 0o644)

	sum1 := sha256.Sum256(f1Body)
	sum2 := sha256.Sum256(f2Body)

	// Normal file + directory + missing file
	resp := executeBatchHash(BatchHashRequest{
		Root:    root,
		Paths:   []string{"a.txt", "sub", "missing.txt"},
		Workers: 4,
	})
	if !resp.OK {
		t.Fatalf("expected ok, got %+v", resp)
	}
	if len(resp.Files) != 3 {
		t.Fatalf("expected 3 entries, got %d (%+v)", len(resp.Files), resp.Files)
	}
	if !resp.Files[0].Exists || resp.Files[0].SHA256 != hex.EncodeToString(sum1[:]) || resp.Files[0].Size != int64(len(f1Body)) || resp.Files[0].MtimeNs == 0 {
		t.Fatalf("unexpected entry 0: %+v", resp.Files[0])
	}
	if resp.Files[1].Path != "sub/b.txt" || !resp.Files[1].Exists || resp.Files[1].SHA256 != hex.EncodeToString(sum2[:]) {
		t.Fatalf("unexpected entry 1: %+v", resp.Files[1])
	}
	if resp.Files[2].Path != "missing.txt" || resp.Files[2].Exists {
		t.Fatalf("unexpected entry 2: %+v", resp.Files[2])
	}
	if resp.TotalBytes != int64(len(f1Body)+len(f2Body)) {
		t.Fatalf("unexpected totalBytes: %d", resp.TotalBytes)
	}

	// Path escape and absolute path rejection
	bad := executeBatchHash(BatchHashRequest{
		Root:  root,
		Paths: []string{"../secret.txt", outsideFile},
	})
	if bad.OK || len(bad.Files) != 2 || bad.Files[0].Error != "PATH_ESCAPE" || bad.Files[1].Error != "ABSOLUTE_PATH" {
		t.Fatalf("expected PATH_ESCAPE and ABSOLUTE_PATH, got %+v", bad)
	}

	// MaxFileBytes rejection
	over := executeBatchHash(BatchHashRequest{
		Root:         root,
		Paths:        []string{"sub/b.txt"},
		MaxFileBytes: 5,
	})
	if over.OK || over.Files[0].Error != "TOO_LARGE" {
		t.Fatalf("expected TOO_LARGE, got %+v", over)
	}

	// Out-of-root symlink rejection (skip symlink creation if Windows privilege blocks it)
	linkPath := filepath.Join(root, "escape-link.txt")
	if err := os.Symlink(outsideFile, linkPath); err == nil {
		symResp := executeBatchHash(BatchHashRequest{
			Root:  root,
			Paths: []string{"escape-link.txt"},
		})
		if symResp.OK || symResp.Files[0].Error != "SYMLINK_ESCAPE" {
			t.Fatalf("expected SYMLINK_ESCAPE, got %+v", symResp)
		}
	} else {
		t.Logf("skipping OS symlink creation test (privilege restricted): %v", err)
	}
}

func TestSyncBundle(t *testing.T) {
	root := t.TempDir()
	outDir := t.TempDir()
	outTar := filepath.Join(outDir, "bundle.tar.gz")

	if err := os.MkdirAll(filepath.Join(root, "dir", "nested"), 0o755); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{
		"hello.txt":           "hello world\n",
		"dir/nested/data.txt": strings.Repeat("synk-bundle-", 200),
	}
	for rel, content := range files {
		full := filepath.Join(root, filepath.FromSlash(rel))
		if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	resp := executeSyncBundle(SyncBundleRequest{
		Root:     root,
		Files:    []string{"hello.txt", "dir/nested/data.txt"},
		OutTarGz: outTar,
	})
	if !resp.OK || resp.FileCount != 2 || len(resp.Entries) != 2 || resp.ArchiveBytes <= 0 || len(resp.ArchiveSHA256) != 64 {
		t.Fatalf("unexpected sync-bundle response: %+v", resp)
	}

	// Verify archive sha256 matches file on disk
	rawArchive, err := os.ReadFile(outTar)
	if err != nil {
		t.Fatal(err)
	}
	if int64(len(rawArchive)) != resp.ArchiveBytes {
		t.Fatalf("archiveBytes mismatch: %d vs %d", len(rawArchive), resp.ArchiveBytes)
	}
	arcSum := sha256.Sum256(rawArchive)
	if hex.EncodeToString(arcSum[:]) != resp.ArchiveSHA256 {
		t.Fatalf("archiveSha256 mismatch")
	}

	// Verify tar.gz contents match exact source bytes
	gzr, err := gzip.NewReader(bytes.NewReader(rawArchive))
	if err != nil {
		t.Fatal(err)
	}
	defer gzr.Close()
	tr := tar.NewReader(gzr)
	extracted := map[string]string{}
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(tr)
		if err != nil {
			t.Fatal(err)
		}
		extracted[hdr.Name] = string(b)
	}
	if len(extracted) != len(files) {
		t.Fatalf("extracted count mismatch: %d vs %d", len(extracted), len(files))
	}
	for k, want := range files {
		if extracted[k] != want {
			t.Fatalf("content mismatch for %s", k)
		}
	}

	// Ensure no leftover .tmp files in outDir
	outEntries, _ := os.ReadDir(outDir)
	if len(outEntries) != 1 || outEntries[0].Name() != "bundle.tar.gz" {
		t.Fatalf("unexpected files in outDir: %+v", outEntries)
	}

	// Security & limit rejections
	for _, tc := range []struct {
		name     string
		req      SyncBundleRequest
		wantCode string
	}{
		{
			name:     "path escape",
			req:      SyncBundleRequest{Root: root, Files: []string{"../evil.txt"}, OutTarGz: filepath.Join(outDir, "e1.tar.gz")},
			wantCode: "PATH_ESCAPE",
		},
		{
			name:     "absolute path",
			req:      SyncBundleRequest{Root: root, Files: []string{filepath.Join(root, "hello.txt")}, OutTarGz: filepath.Join(outDir, "e2.tar.gz")},
			wantCode: "ABSOLUTE_PATH",
		},
		{
			name:     "duplicate path",
			req:      SyncBundleRequest{Root: root, Files: []string{"hello.txt", "hello.txt"}, OutTarGz: filepath.Join(outDir, "e3.tar.gz")},
			wantCode: "DUPLICATE_PATH",
		},
		{
			name:     "file too large",
			req:      SyncBundleRequest{Root: root, Files: []string{"dir/nested/data.txt"}, OutTarGz: filepath.Join(outDir, "e4.tar.gz"), MaxFileBytes: 100},
			wantCode: "FILE_TOO_LARGE",
		},
		{
			name:     "total too large",
			req:      SyncBundleRequest{Root: root, Files: []string{"hello.txt", "dir/nested/data.txt"}, OutTarGz: filepath.Join(outDir, "e5.tar.gz"), MaxTotalBytes: 500},
			wantCode: "TOTAL_TOO_LARGE",
		},
		{
			name:     "directory not regular",
			req:      SyncBundleRequest{Root: root, Files: []string{"dir"}, OutTarGz: filepath.Join(outDir, "e6.tar.gz")},
			wantCode: "NOT_REGULAR_FILE",
		},
	} {
		r := executeSyncBundle(tc.req)
		if r.OK || r.ErrorCode != tc.wantCode {
			t.Fatalf("%s: expected %s, got %+v", tc.name, tc.wantCode, r)
		}
		if _, err := os.Stat(tc.req.OutTarGz); !os.IsNotExist(err) {
			t.Fatalf("%s: output archive must not exist on failure", tc.name)
		}
	}

	// Symlink rejection if OS allows symlink creation
	linkPath := filepath.Join(root, "sym.txt")
	if err := os.Symlink(filepath.Join(root, "hello.txt"), linkPath); err == nil {
		r := executeSyncBundle(SyncBundleRequest{
			Root:     root,
			Files:    []string{"sym.txt"},
			OutTarGz: filepath.Join(outDir, "sym.tar.gz"),
		})
		if r.OK || r.ErrorCode != "SYMLINK_NOT_ALLOWED" {
			t.Fatalf("expected SYMLINK_NOT_ALLOWED, got %+v", r)
		}
	}
}

func TestProbeSlotsParallelAndTimeout(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("SYNK_TEST_HELPER_MODE", "probe-arg")

	// Parallelism + mixed success/fail/timeout
	targets := []ProbeTarget{
		{ID: "slot-1", Command: exe, Args: []string{"--", "sleep:180:s1"}, TimeoutMs: 3000},
		{ID: "slot-2", Command: exe, Args: []string{"--", "sleep:180:s2"}, TimeoutMs: 3000},
		{ID: "slot-3", Command: exe, Args: []string{"--", "sleep:180:s3"}, TimeoutMs: 3000},
		{ID: "slot-4", Command: exe, Args: []string{"--", "sleep:180:s4"}, TimeoutMs: 3000},
		{ID: "slot-fail", Command: exe, Args: []string{"--", "fail:9"}, TimeoutMs: 3000},
		{ID: "slot-timeout", Command: exe, Args: []string{"--", "sleep:5000:late"}, TimeoutMs: 250},
	}

	start := time.Now()
	resp := executeProbeSlots(ProbeSlotsRequest{
		Targets:        targets,
		MaxConcurrency: 6,
	})
	wall := time.Since(start)

	if !resp.OK {
		t.Fatalf("expected ok, got %+v", resp)
	}
	if resp.Total != 6 || resp.Succeeded != 4 || resp.Failed != 2 || resp.TimedOut != 1 {
		t.Fatalf("unexpected counts: total=%d ok=%d fail=%d timeout=%d results=%+v",
			resp.Total, resp.Succeeded, resp.Failed, resp.TimedOut, resp.Results)
	}
	// If sequential, 4*180ms + 250ms = 970ms+; parallel should comfortably beat sequential and definitely not wait 5s.
	if wall > 2500*time.Millisecond {
		t.Fatalf("probe-slots took too long (%v), parallelism or timeout cancellation broken", wall)
	}
	for i := 0; i < 4; i++ {
		if !resp.Results[i].OK || resp.Results[i].Stdout != fmt.Sprintf("s%d", i+1) {
			t.Fatalf("slot %d mismatch: %+v", i+1, resp.Results[i])
		}
	}
	if resp.Results[4].OK || resp.Results[4].ExitCode != 9 || resp.Results[4].ErrorCode != "PROBE_EXIT_NONZERO" {
		t.Fatalf("slot-fail mismatch: %+v", resp.Results[4])
	}
	if resp.Results[5].OK || !resp.Results[5].TimedOut || resp.Results[5].ErrorCode != "PROBE_TIMEOUT" {
		t.Fatalf("slot-timeout mismatch: %+v", resp.Results[5])
	}
}
