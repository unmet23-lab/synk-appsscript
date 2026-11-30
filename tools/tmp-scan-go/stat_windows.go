//go:build windows

package main

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"unicode/utf16"
	"unsafe"
)

func nodeMillis(written int64) float64 {
	const ticksPerSecond = 10_000_000
	const epochOffset = 11_644_473_600 * ticksPerSecond
	ticks := written - epochOffset
	seconds, fraction := ticks/ticksPerSecond, ticks%ticksPerSecond
	if fraction < 0 {
		seconds--
		fraction += ticksPerSecond
	}
	// Windows Node 26 exposes the low 32 bits of tv_sec even for 1960 and
	// 2263. Match fs.Stats.mtimeMs's operation order, including the rounding.
	return float64(uint32(seconds))*1000 + float64(fraction*100)/1_000_000
}

// GetFileInformationByName is the per-path metadata query that libuv uses
// on recent Windows versions. Go's ordinary Lstat uses GetFileAttributesEx.
var statByName = syscall.NewLazyDLL("kernel32.dll").NewProc("GetFileInformationByName")
var fastStatAvailable = statByName.Find() == nil

// FILE_STAT_BASIC_INFORMATION, used with FileStatBasicByNameInfo in the Windows SDK.
type statBasic struct {
	FileID, Created, Accessed, Written, Changed, Allocated, EndOfFile          int64
	Attributes, ReparseTag, Links, DeviceType, DeviceCharacteristics, Reserved uint32
	Volume                                                                     int64
	FileID128                                                                  [16]byte
}

type fileStatus struct {
	modified        float64
	size            int64
	directory, link bool
}

func nativePath(path string) string {
	path = filepath.FromSlash(path)
	if path == "" || strings.HasPrefix(path, `\\?\`) || strings.HasPrefix(path, `\\.\`) {
		return path
	}
	// Node namespaces even short paths. Otherwise "name." and "name " may
	// both resolve to "name". Namespace the root before building child paths.
	if !filepath.IsAbs(path) {
		if filepath.VolumeName(path) == "" && path[0] != '\\' {
			wd, err := os.Getwd()
			if err != nil {
				return path
			}
			path = filepath.Join(wd, path)
		} else {
			full, err := filepath.Abs(path)
			if err != nil {
				return path
			}
			path = full
		}
	}
	path = filepath.Clean(path)
	if strings.HasPrefix(path, `\\`) {
		return `\\?\UNC\` + path[2:]
	}
	return `\\?\` + path
}

func wideString(b []byte) string {
	units := make([]uint16, len(b)/2)
	for i := range units {
		units[i] = binary.LittleEndian.Uint16(b[i*2:])
	}
	return string(utf16.Decode(units))
}

func drivePath(path string) bool {
	return len(path) >= 2 && path[1] == ':' &&
		(('A' <= path[0] && path[0] <= 'Z') || ('a' <= path[0] && path[0] <= 'z')) &&
		(len(path) == 2 || path[2] == '\\')
}

// libuv's fs__readlink_handle accepts drive junctions, ordinary and WSL
// symlinks, and valid app execution aliases. Go's ModeSymlink only covers
// a subset. Other reparse points (including mounted volumes) use target stat.
func nodeReparseLink(path string) bool {
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return false
	}
	handle, err := syscall.CreateFile(name, 0, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE, nil,
		syscall.OPEN_EXISTING, syscall.FILE_FLAG_BACKUP_SEMANTICS|syscall.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return false
	}
	defer syscall.CloseHandle(handle)
	var buf [syscall.MAXIMUM_REPARSE_DATA_BUFFER_SIZE]byte
	var n uint32
	err = syscall.DeviceIoControl(handle, syscall.FSCTL_GET_REPARSE_POINT, nil, 0, &buf[0], uint32(len(buf)), &n, nil)
	if err != nil || n < 8 {
		return false
	}
	data := buf[8:n]
	switch binary.LittleEndian.Uint32(buf[:4]) {
	case syscall.IO_REPARSE_TAG_SYMLINK, 0xa000001d: // IO_REPARSE_TAG_LX_SYMLINK
		return true
	case 0xa0000003: // IO_REPARSE_TAG_MOUNT_POINT
		if len(data) < 8 {
			return false
		}
		start := 8 + int(binary.LittleEndian.Uint16(data[:2]))
		end := start + int(binary.LittleEndian.Uint16(data[2:4]))
		if end > len(data) {
			return false
		}
		target, ok := strings.CutPrefix(wideString(data[start:end]), `\??\`)
		return ok && drivePath(target)
	case 0x8000001b: // IO_REPARSE_TAG_APPEXECLINK
		if len(data) < 4 || binary.LittleEndian.Uint32(data) < 3 {
			return false
		}
		fields := strings.SplitN(wideString(data[4:]), "\x00", 4)
		return len(fields) >= 3 && fields[0] != "" && fields[1] != "" &&
			len(fields[2]) >= 3 && drivePath(fields[2])
	}
	return false
}

func status(path string) (fileStatus, bool) {
	var data statBasic
	if fastStatAvailable {
		ptr, err := syscall.UTF16PtrFromString(path)
		if err != nil {
			return fileStatus{}, false
		}
		const fileStatBasicByNameInfo = 3
		ok, _, _ := statByName.Call(uintptr(unsafe.Pointer(ptr)), fileStatBasicByNameInfo, uintptr(unsafe.Pointer(&data)), unsafe.Sizeof(data))
		if ok != 0 && data.Attributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT == 0 {
			const fileDeviceNull = 0x15
			if data.DeviceType == fileDeviceNull {
				return fileStatus{}, true
			}
			return fileStatus{modified: nodeMillis(data.Written), size: data.EndOfFile, directory: data.Attributes&syscall.FILE_ATTRIBUTE_DIRECTORY != 0}, true
		}
	}
	info, err := os.Lstat(path)
	if err != nil {
		return fileStatus{}, false
	}
	attrs := info.Sys().(*syscall.Win32FileAttributeData)
	link := false
	if attrs.FileAttributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		link = nodeReparseLink(path)
		if !link {
			info, err = os.Stat(path)
			if err != nil {
				return fileStatus{}, false
			}
			attrs = info.Sys().(*syscall.Win32FileAttributeData)
		}
	}
	ft := attrs.LastWriteTime
	return fileStatus{modified: nodeMillis(int64(ft.HighDateTime)<<32 | int64(ft.LowDateTime)), size: info.Size(), directory: !link && info.IsDir(), link: link}, true
}
