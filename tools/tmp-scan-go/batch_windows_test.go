package main

import (
	"bytes"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
)

func TestBatchPreservesPathsAndResults(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "한글.txt"), []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	missing := filepath.Join(root, "missing")
	paths := []string{root, missing, filepath.Join(root, "한글.txt"), root}
	input, err := json.Marshal(batchRequest{protocolVersion, paths})
	if err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	if err := runBatch(bytes.NewReader(input), &output); err != nil {
		t.Fatal(err)
	}
	var reply struct {
		Version int
		Results []batchResult
	}
	if err := json.Unmarshal(output.Bytes(), &reply); err != nil {
		t.Fatal(err)
	}
	if reply.Version != protocolVersion || len(reply.Results) != len(paths) {
		t.Fatal("batch protocol or output length changed")
	}
	for i, path := range paths {
		expected := scan(path, false)
		if i == 2 {
			expected = summary{Missing: true}
		}
		if got := reply.Results[i]; got.Path != path || got.Scan != expected {
			t.Fatalf("unexpected result at index %d: %+v", i, got)
		}
	}
}

func TestBatchDoesNotEnumerateRootJunction(t *testing.T) {
	root := t.TempDir()
	target := filepath.Join(root, "target")
	link := filepath.Join(root, "junction")
	if err := os.Mkdir(target, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(target, "data"), []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
		"$ErrorActionPreference='Stop'; New-Item -ItemType Junction -Path $env:SYNK_TEST_JUNCTION -Target $env:SYNK_TEST_TARGET | Out-Null")
	cmd.Env = append(os.Environ(), "SYNK_TEST_JUNCTION="+link, "SYNK_TEST_TARGET="+target)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("create junction: %s: %v", out, err)
	}
	if got := scan(link, true); got != (summary{Missing: true}) {
		t.Fatalf("batch traversed root junction: %+v", got)
	}
	if got := scan(link, false); got.Files != 1 || got.Bytes != 3 {
		t.Fatalf("positional CLI changed: %+v", got)
	}
}

func TestInvalidBatchDoesNotEmitPartialResults(t *testing.T) {
	for _, input := range []string{`{}`, `{"version":1,"paths":[]}`, `{"version":2,"paths":[null]}`,
		`{"version":2,"paths":["ok",""]}`, `{"version":2,"paths":["a\u0000b"]}`, `{"version":2,"paths":[]} {}`} {
		var output bytes.Buffer
		if err := runBatch(strings.NewReader(input), &output); err == nil || output.Len() != 0 {
			t.Fatalf("invalid input accepted: %s", input)
		}
	}
}

func TestSharedDirectoryProducesAllFilesOrRequestsNode(t *testing.T) {
	root := t.TempDir()
	sub := filepath.Join(root, "busy")
	if err := os.Mkdir(sub, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(sub, "config.js"), []byte("recent"), 0600); err != nil {
		t.Fatal(err)
	}
	below := filepath.Join(sub, "child")
	if err := os.Mkdir(below, 0700); err != nil {
		t.Fatal(err)
	}
	// Hold an ordinary shared handle with DELETE access, without deleting anything.
	name, err := syscall.UTF16PtrFromString(sub)
	if err != nil {
		t.Fatal(err)
	}
	handle, err := syscall.CreateFile(name, 0x10000, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE,
		nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer syscall.CloseHandle(handle)
	for _, requested := range []string{sub, below} {
		t.Run("shared-root-or-ancestor-"+filepath.Base(requested), func(t *testing.T) {
			input, err := json.Marshal(batchRequest{protocolVersion, []string{requested}})
			if err != nil {
				t.Fatal(err)
			}
			var output bytes.Buffer
			err = runBatch(bytes.NewReader(input), &output)
			if err == nil || err.Error() != "incomplete directory scan" || output.Len() != 0 {
				t.Fatalf("unavailable sharing lock must request a whole-section retry: %v, %s", err, output.Bytes())
			}
		})
	}
	input, err := json.Marshal(batchRequest{protocolVersion, []string{root}})
	if err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	if err := runBatch(bytes.NewReader(input), &output); err != nil {
		if err.Error() != "incomplete directory scan" || output.Len() != 0 {
			t.Fatalf("unexpected batch error or partial reply: %v, %s", err, output.Bytes())
		}
		return
	}
	var response struct{ Results []batchResult }
	if err := json.Unmarshal(output.Bytes(), &response); err != nil || len(response.Results) != 1 || response.Results[0].Scan.Files != 1 {
		t.Fatalf("the readable child was omitted: %s", output.Bytes())
	}
}

func TestBatchOrderAroundParallelThreshold(t *testing.T) {
	base := t.TempDir()
	var roots []string
	for i := 0; i < 17; i++ {
		root := filepath.Join(base, strconv.Itoa(i))
		if err := os.Mkdir(root, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, "file"), make([]byte, i), 0600); err != nil {
			t.Fatal(err)
		}
		roots = append(roots, root)
	}
	roots = append(roots, filepath.Join(base, "missing"))
	for _, n := range []int{127, 128, 129} {
		paths := make([]string, n)
		for i := range paths {
			paths[i] = roots[i%len(roots)]
		}
		got := scanBatchDirectories(paths)
		for i, root := range paths {
			if got[i].Path != root || got[i].Scan != scan(root, true) {
				t.Fatalf("batch of %d, wrong result at index %d", n, i)
			}
		}
	}
}
