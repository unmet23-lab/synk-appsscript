//go:build !windows

package main

import "os/exec"

func configureCmd(cmd *exec.Cmd) {
	_ = cmd
}
