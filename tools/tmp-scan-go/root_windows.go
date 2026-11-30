package main

import (
	"path/filepath"
	"strconv"
	"syscall"
)

type directoryID struct {
	Dev string `json:"dev"`
	Ino string `json:"ino"`
}

// Hold each component against rename while this worker reads the target by path.
// Handles allow other reads/writes. If a handle cannot be acquired or checked,
// Node retries the whole section. Only confirmed disappearance or type is missing.
func scanBatchRoot(path string) batchResult {
	result := batchResult{Path: path, Scan: summary{incomplete: true}}
	missing := batchResult{Path: path, Scan: summary{Missing: true}}
	full := nativePath(path)
	if full == "" {
		return result
	}
	components := []string{full}
	for parent := filepath.Dir(full); filepath.Dir(parent) != parent; parent = filepath.Dir(parent) {
		components = append(components, parent)
	}
	handles := make([]syscall.Handle, 0, len(components))
	defer func() {
		for _, handle := range handles {
			syscall.CloseHandle(handle)
		}
	}()
	for i := len(components) - 1; i >= 0; i-- {
		name, err := syscall.UTF16PtrFromString(components[i])
		if err != nil {
			return result
		}
		const readAttributes = 0x80
		handle, err := syscall.CreateFile(name, syscall.FILE_LIST_DIRECTORY|readAttributes,
			syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE, nil, syscall.OPEN_EXISTING,
			syscall.FILE_FLAG_BACKUP_SEMANTICS|syscall.FILE_FLAG_OPEN_REPARSE_POINT, 0)
		if err != nil {
			if pathGone(err) {
				return missing
			}
			return result
		}
		handles = append(handles, handle)
	}
	// Validate the full chain after all handles are held. Each ancestor now has
	// a pinned child, precluding conversion of an empty directory into a link.
	var info syscall.ByHandleFileInformation
	for i, handle := range handles {
		if syscall.GetFileInformationByHandle(handle, &info) != nil {
			return result
		}
		if info.FileAttributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
			if i == len(handles)-1 && nodeReparseLink(full) {
				return missing
			}
			return result
		}
		if info.FileAttributes&syscall.FILE_ATTRIBUTE_DIRECTORY == 0 {
			return missing
		}
	}
	ino := uint64(info.FileIndexHigh)<<32 | uint64(info.FileIndexLow)
	if ino == 0 {
		return result
	}
	result.ID = &directoryID{Dev: strconv.FormatUint(uint64(info.VolumeSerialNumber), 10), Ino: strconv.FormatUint(ino, 10)}
	result.Scan = scan(full, true)
	return result
}
