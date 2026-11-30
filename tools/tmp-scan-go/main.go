//go:build windows

// The Windows comparison CLI for the read-only 훑기 function in tmp정리목록.js.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
)

type summary struct {
	Latest  float64 `json:"최신"`
	Bytes   float64 `json:"크기"`
	Files   int64   `json:"파일"`
	Missing bool    `json:"없음,omitempty"`
}

// JavaScript's dot excludes all four line terminators, including U+2028 and U+2029.
var gitActivity = regexp.MustCompile(`^(HEAD|ORIG_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|COMMIT_EDITMSG|packed-refs|(refs|logs)/[^\r\n\x{2028}\x{2029}]+)$`)

type directory struct {
	path    string
	gitRoot string
}

func scan(root string) summary {
	root = nativePath(root)
	info, ok := status(root)
	if !ok {
		return summary{Missing: true}
	}
	result := summary{Latest: info.modified}
	// As in JS, an explicitly supplied directory link can be enumerated.
	// Encountering that same link below a root contributes only its link time.
	pending := []directory{{path: root}}
	for len(pending) > 0 {
		current := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		entries, err := os.ReadDir(current.path)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			path := filepath.Join(current.path, entry.Name())
			// NTFS directory listings can carry stale sizes for hard links.
			// Recheck the current path and skip it if it has disappeared.
			child, ok := status(path)
			if !ok {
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
	results := make([]summary, 0, len(os.Args)-1)
	for _, root := range os.Args[1:] {
		results = append(results, scan(root))
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
