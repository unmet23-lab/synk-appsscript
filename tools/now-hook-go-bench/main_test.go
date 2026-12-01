package main

import (
	"bytes"
	"encoding/binary"
	"strings"
	"testing"
)

func TestOrdinaryUnits(t *testing.T) {
	row := `{"type":"user","message":{"content":"마을과 😀"}}`
	for _, tc := range []struct {
		name string
		line []byte
		take bool
	}{
		{"ordinary", []byte(row), true},
		{"carriage return", []byte(row + "\r"), true},
		{"compact boundary", []byte(`{"type":"system","subtype":"compact_boundary"}`), false},
		{"attachment", []byte(`{"type":"attachment","attachment":{"type":"hook_additional_context"}}`), false},
		{"assistant", []byte(`{"type":"assistant","message":{"content":[]}}`), false},
		{"escaped key and value", []byte(`{"\u0074ype":"assist\u0061nt","message":{"content":[]}}`), false},
		{"duplicate type", []byte(`{"type":"user","type":"assistant","message":{"content":[]}}`), false},
		{"invalid", []byte(row + `:`), false},
		{"malformed utf8", bytes.ReplaceAll([]byte(row), []byte("마"), []byte{0xe0, 0x80}), false},
		{"over limit", []byte(`{"message":"` + strings.Repeat("😀", maxUnits/2) + `"}`), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			n, ok := ordinaryUnits(tc.line)
			if ok != tc.take {
				t.Fatalf("take = %v, want %v", ok, tc.take)
			}
			if ok && n != len([]rune(string(tc.line)))+1 {
				t.Fatalf("UTF-16 units = %d; incorrect supplementary character count", n)
			}
		})
	}
}

func TestScanByteOffsets(t *testing.T) {
	row := []byte(`{"type":"user","message":{"content":"한글😀"}}`)
	input := bytes.Join([][]byte{nil, row, []byte("invalid"), row}, []byte{'\n'})
	out := scan(input)
	word := func(at int) int { return int(binary.LittleEndian.Uint32(out[at:])) }
	if len(out) != 12+2*12 || string(out[:4]) != "JLR1" || word(4) != len(input) || word(8) != 4 ||
		word(12) != 1 || word(16) != len(row) || word(24) != 1+len(row)+1+len("invalid")+1 {
		t.Fatalf("unexpected frame: %v", out)
	}
}
