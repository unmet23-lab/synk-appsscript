//go:build windows

// The Windows comparison CLI for the read-only 훑기 function in tmp정리목록.js.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"syscall"
)

type summary struct {
	Latest     float64 `json:"최신"`
	Bytes      float64 `json:"크기"`
	Files      int64   `json:"파일"`
	Missing    bool    `json:"없음,omitempty"`
	incomplete bool    // A scheduled batch must leave the whole section to Node.
}

// JavaScript's dot excludes all four line terminators, including U+2028 and U+2029.
var gitActivity = regexp.MustCompile(`^(HEAD|ORIG_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|COMMIT_EDITMSG|packed-refs|(refs|logs)/[^\r\n\x{2028}\x{2029}]+)$`)

type directory struct {
	path    string
	gitRoot string
}

func pathGone(err error) bool {
	// ERROR_DIRECTORY (267) is also returned when an ancestor is now a file.
	return errors.Is(err, os.ErrNotExist) || errors.Is(err, syscall.ENOTDIR) || errors.Is(err, syscall.Errno(267))
}

func scan(root string, directoryOnly bool) summary {
	root = nativePath(root)
	info, err := status(root)
	if err != nil {
		if directoryOnly && !pathGone(err) {
			return summary{incomplete: true}
		}
		return summary{Missing: true}
	}
	if directoryOnly && (info.link || !info.directory) {
		return summary{Missing: true}
	}
	result := summary{Latest: info.modified}
	// The legacy positional CLI can enumerate an explicitly requested directory
	// link. A scheduled batch accepts directory roots only.
	pending := []directory{{path: root}}
	for len(pending) > 0 {
		current := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		entries, err := os.ReadDir(current.path)
		if err != nil {
			if directoryOnly && !pathGone(err) {
				// Node can enumerate directories that another process holds with DELETE access.
				return summary{incomplete: true}
			}
			continue
		}
		for _, entry := range entries {
			path := filepath.Join(current.path, entry.Name())
			// NTFS directory listings can carry stale sizes for hard links.
			// Recheck the current path and skip it if it has disappeared.
			child, err := status(path)
			if err != nil {
				if directoryOnly && !pathGone(err) {
					return summary{incomplete: true}
				}
				continue
			}
			gitRoot := current.gitRoot
			if gitRoot == "" && entry.Name() == ".git" && child.directory {
				gitRoot = path
			}
			if gitRoot == "" || (!child.directory && gitActivity.MatchString(filepath.ToSlash(path[len(gitRoot)+1:]))) {
				updated := child.modified
				if updated > result.Latest {
					result.Latest = updated
				}
			}
			if child.link {
				continue
			}
			if child.directory {
				pending = append(pending, directory{path: path, gitRoot: gitRoot})
			} else {
				result.Files++
				result.Bytes += float64(child.size)
			}
		}
	}
	return result
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--batch-stdin" {
		if err := runBatch(os.Stdin, os.Stdout); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	results := make([]summary, 0, len(os.Args)-1)
	for _, root := range os.Args[1:] {
		results = append(results, scan(root, false))
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
