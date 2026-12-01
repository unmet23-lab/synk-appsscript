// Bench-only reader for a fixed checkout. Output follows input order.
package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
	"unicode/utf8"
)

const maxFile = 4 << 20
const maxBatch = 128 << 20
const skipped = ^uint32(0)

type result struct {
	body  []byte
	hash  [sha256.Size]byte
	mtime int64
}

func readFile(rel string) result {
	name := filepath.FromSlash(rel)
	if !filepath.IsLocal(name) {
		return result{}
	}
	initial, err := os.Lstat(name)
	if err != nil || !initial.Mode().IsRegular() || initial.Size() > maxFile {
		return result{}
	}
	f, err := os.Open(name)
	if err != nil {
		return result{}
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxFile+1))
	if err != nil || !utf8.Valid(data) || int64(len(data)) != initial.Size() {
		return result{}
	}
	end, err := f.Stat()
	if err != nil || !os.SameFile(initial, end) || initial.ModTime() != end.ModTime() || end.Size() != initial.Size() {
		return result{}
	}
	return result{body: data, hash: sha256.Sum256(data), mtime: end.ModTime().UnixNano()}
}

func run() error {
	var paths []string
	if err := json.NewDecoder(os.Stdin).Decode(&paths); err != nil {
		return err
	}
	if len(paths) > 100000 {
		return fmt.Errorf("too many paths")
	}
	out := bufio.NewWriter(os.Stdout)
	if _, err := out.WriteString("SGB1"); err != nil {
		return err
	}
	if err := binary.Write(out, binary.LittleEndian, uint32(len(paths))); err != nil {
		return err
	}
	written := 0
	const workers = 8
	for start := 0; start < len(paths); start += workers {
		n := min(workers, len(paths)-start)
		rows := make([]result, n)
		var wg sync.WaitGroup
		for i := range n {
			wg.Add(1)
			go func(i int) { defer wg.Done(); rows[i] = readFile(paths[start+i]) }(i)
		}
		wg.Wait()
		for _, r := range rows {
			if r.body == nil || len(r.body) > maxBatch-written {
				if err := binary.Write(out, binary.LittleEndian, skipped); err != nil {
					return err
				}
				continue
			}
			if err := binary.Write(out, binary.LittleEndian, uint32(len(r.body))); err != nil {
				return err
			}
			if err := binary.Write(out, binary.LittleEndian, r.mtime); err != nil {
				return err
			}
			if _, err := out.Write(r.hash[:]); err != nil {
				return err
			}
			if _, err := out.Write(r.body); err != nil {
				return err
			}
			written += len(r.body)
		}
	}
	return out.Flush()
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
