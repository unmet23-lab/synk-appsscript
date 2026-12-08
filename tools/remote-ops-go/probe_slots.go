package main

import (
	"context"
	"fmt"
	"io"
	"strings"
	"sync"
	"time"
)

const (
	defaultProbeTimeoutMs   = 10000
	defaultProbeOutputBytes = 64 * 1024
)

type ProbeTarget struct {
	ID             string   `json:"id"`
	Command        string   `json:"command"`
	Args           []string `json:"args,omitempty"`
	Input          string   `json:"input,omitempty"`
	TimeoutMs      int      `json:"timeoutMs,omitempty"`
	MaxOutputBytes int64    `json:"maxOutputBytes,omitempty"`
}

type ProbeSlotsRequest struct {
	Targets          []ProbeTarget `json:"targets"`
	TimeoutMs        int           `json:"timeoutMs,omitempty"`
	OverallTimeoutMs int           `json:"overallTimeoutMs,omitempty"`
	MaxConcurrency   int           `json:"maxConcurrency,omitempty"`
	MaxOutputBytes   int64         `json:"maxOutputBytes,omitempty"`
}

type ProbeTargetResult struct {
	ID        string  `json:"id"`
	OK        bool    `json:"ok"`
	ExitCode  int     `json:"exitCode"`
	Stdout    string  `json:"stdout"`
	Stderr    string  `json:"stderr"`
	ElapsedMs float64 `json:"elapsedMs"`
	TimedOut  bool    `json:"timedOut"`
	ErrorCode string  `json:"errorCode,omitempty"`
}

type ProbeSlotsResponse struct {
	OK        bool                `json:"ok"`
	Total     int                 `json:"total"`
	Succeeded int                 `json:"succeeded"`
	Failed    int                 `json:"failed"`
	TimedOut  int                 `json:"timedOut"`
	ElapsedMs float64             `json:"elapsedMs"`
	Results   []ProbeTargetResult `json:"results"`
	ErrorCode string              `json:"errorCode,omitempty"`
	Error     string              `json:"error,omitempty"`
}

func executeProbeSlots(req ProbeSlotsRequest) ProbeSlotsResponse {
	start := time.Now()
	if req.TimeoutMs < 0 || req.OverallTimeoutMs < 0 || req.MaxConcurrency < 0 || req.MaxOutputBytes < 0 {
		return ProbeSlotsResponse{
			OK:        false,
			Results:   []ProbeTargetResult{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
			Error:     "timeouts, concurrency, and output limits must be non-negative",
		}
	}

	defaultTimeout := req.TimeoutMs
	if defaultTimeout == 0 {
		defaultTimeout = defaultProbeTimeoutMs
	}
	defaultMaxOut := req.MaxOutputBytes
	if defaultMaxOut == 0 {
		defaultMaxOut = defaultProbeOutputBytes
	}

	results := make([]ProbeTargetResult, len(req.Targets))
	if len(req.Targets) == 0 {
		return ProbeSlotsResponse{
			OK:        true,
			Total:     0,
			ElapsedMs: elapsedMs(start),
			Results:   results,
		}
	}

	concurrency := req.MaxConcurrency
	if concurrency == 0 {
		concurrency = 8
	}
	if concurrency > 32 {
		concurrency = 32
	}
	if concurrency > len(req.Targets) {
		concurrency = len(req.Targets)
	}

	parentCtx := context.Background()
	var overallCancel context.CancelFunc
	if req.OverallTimeoutMs > 0 {
		parentCtx, overallCancel = context.WithTimeout(parentCtx, time.Duration(req.OverallTimeoutMs)*time.Millisecond)
		defer overallCancel()
	}

	sem := make(chan struct{}, concurrency)
	var wg sync.WaitGroup

	for i, target := range req.Targets {
		idx := i
		t := target
		id := t.ID
		if id == "" {
			id = fmt.Sprintf("target-%d", idx+1)
		}

		wg.Add(1)
		go func() {
			defer wg.Done()

			select {
			case sem <- struct{}{}:
				defer func() { <-sem }()
			case <-parentCtx.Done():
				results[idx] = ProbeTargetResult{
					ID:        id,
					OK:        false,
					ExitCode:  -1,
					TimedOut:  true,
					ErrorCode: "PROBE_TIMEOUT",
				}
				return
			}

			if t.Command == "" || strings.ContainsRune(t.Command, 0) {
				results[idx] = ProbeTargetResult{
					ID:        id,
					OK:        false,
					ExitCode:  -1,
					Stderr:    "invalid target command",
					ErrorCode: "INVALID_COMMAND",
				}
				return
			}
			for _, a := range t.Args {
				if strings.ContainsRune(a, 0) {
					results[idx] = ProbeTargetResult{
						ID:        id,
						OK:        false,
						ExitCode:  -1,
						Stderr:    "target arg contains NUL byte",
						ErrorCode: "INVALID_COMMAND",
					}
					return
				}
			}

			tTimeout := t.TimeoutMs
			if tTimeout <= 0 {
				tTimeout = defaultTimeout
			}
			tMaxOut := t.MaxOutputBytes
			if tMaxOut <= 0 {
				tMaxOut = defaultMaxOut
			}

			r := runCommandWithLimits(parentCtx, t.Command, t.Args, t.Input, tTimeout, tMaxOut, tMaxOut)
			tr := ProbeTargetResult{
				ID:        id,
				OK:        r.OK,
				ExitCode:  r.ExitCode,
				Stdout:    r.Stdout,
				Stderr:    r.Stderr,
				ElapsedMs: r.ElapsedMs,
				TimedOut:  r.TimedOut,
			}
			switch {
			case r.StartFailed:
				tr.OK = false
				tr.ErrorCode = "PROBE_START_FAILED"
				if tr.Stderr == "" {
					tr.Stderr = r.StartErrText
				}
			case r.LimitHit:
				tr.OK = false
				tr.ErrorCode = "OUTPUT_LIMIT"
			case r.TimedOut:
				tr.OK = false
				tr.ErrorCode = "PROBE_TIMEOUT"
			case r.ExitCode != 0:
				tr.OK = false
				tr.ErrorCode = "PROBE_EXIT_NONZERO"
			}
			results[idx] = tr
		}()
	}

	wg.Wait()

	succeeded := 0
	failed := 0
	timedOut := 0
	for _, r := range results {
		if r.OK {
			succeeded++
		} else {
			failed++
			if r.TimedOut {
				timedOut++
			}
		}
	}

	return ProbeSlotsResponse{
		OK:        true,
		Total:     len(results),
		Succeeded: succeeded,
		Failed:    failed,
		TimedOut:  timedOut,
		ElapsedMs: elapsedMs(start),
		Results:   results,
	}
}

func handleProbeSlots(stdin io.Reader, stdout io.Writer, stderr io.Writer) int {
	start := time.Now()
	var req ProbeSlotsRequest
	if err := readJSONStdin(stdin, &req); err != nil {
		_ = writeJSON(stdout, ProbeSlotsResponse{
			OK:        false,
			Results:   []ProbeTargetResult{},
			ElapsedMs: elapsedMs(start),
			ErrorCode: "INVALID_REQUEST",
			Error:     err.Error(),
		})
		return 1
	}
	resp := executeProbeSlots(req)
	if err := writeJSON(stdout, resp); err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	if !resp.OK {
		return 1
	}
	return 0
}
