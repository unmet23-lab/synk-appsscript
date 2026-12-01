// The benchmark sends the already-opened transcript window. Only ordinary JSON
// rows with no context, boundary, or tool events can bypass the Node parser.
package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"unicode/utf8"
)

const maxWindow = 24 * 1024 * 1024
const maxUnits = 300 * 1024

var specialTypes = [][]byte{[]byte(`"assistant"`), []byte(`"system"`), []byte(`"attachment"`)}

// The producer can escape either a property name or its value. Defer rows
// containing an escape to JSON.parse, including escaped spellings of "type".
func ordinaryUnits(line []byte) (int, bool) {
	if len(line) < 32 || line[0] != '{' || len(line) > maxUnits*4 || bytes.IndexByte(line, '\\') >= 0 {
		return 0, false
	}
	for _, marker := range specialTypes {
		if bytes.Contains(line, marker) {
			return 0, false
		}
	}
	if !json.Valid(line) {
		return 0, false
	}
	units := 0
	for len(line) > 0 {
		r, width := utf8.DecodeRune(line)
		if r == utf8.RuneError && width == 1 {
			return 0, false // Node decides how to replace invalid UTF-8 sequences.
		}
		units++
		if r > 0xffff {
			units++
		}
		line = line[width:]
	}
	return units, units <= maxUnits
}

func scan(input []byte) []byte {
	// Header: magic, input length, number of lines. Entries: byte offset,
	// byte length excluding LF, JavaScript UTF-16 length. All integers are LE.
	out := make([]byte, 12)
	copy(out, "JLR1")
	binary.LittleEndian.PutUint32(out[4:], uint32(len(input)))
	count := 0
	for start := 0; start < len(input); {
		end := len(input)
		if lf := bytes.IndexByte(input[start:], '\n'); lf >= 0 {
			end = start + lf
		}
		if units, ok := ordinaryUnits(input[start:end]); ok {
			out = binary.LittleEndian.AppendUint32(out, uint32(start))
			out = binary.LittleEndian.AppendUint32(out, uint32(end-start))
			out = binary.LittleEndian.AppendUint32(out, uint32(units))
		}
		count++
		start = end + 1
	}
	binary.LittleEndian.PutUint32(out[8:], uint32(count))
	return out
}

func run(r io.Reader, w io.Writer) error {
	input, err := io.ReadAll(io.LimitReader(r, maxWindow+1))
	if err != nil {
		return err
	}
	if len(input) > maxWindow {
		return fmt.Errorf("transcript window exceeds %d bytes", maxWindow)
	}
	_, err = w.Write(scan(input))
	return err
}

func main() {
	if err := run(os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
