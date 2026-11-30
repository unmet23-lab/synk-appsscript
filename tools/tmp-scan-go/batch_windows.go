package main

import (
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"sync"
)

const protocolVersion = 2
const maxRequestBytes = 16 << 20

type batchRequest struct {
	Version int      `json:"version"`
	Paths   []string `json:"paths"`
}

type batchResult struct {
	Path string       `json:"path"`
	Scan summary      `json:"scan"`
	ID   *directoryID `json:"identity,omitempty"`
}

func runBatch(input io.Reader, output io.Writer) error {
	data, err := io.ReadAll(io.LimitReader(input, maxRequestBytes+1))
	if err != nil {
		return err
	}
	if len(data) > maxRequestBytes {
		return fmt.Errorf("batch request too large")
	}
	var request batchRequest
	if err := json.Unmarshal(data, &request); err != nil {
		return err
	}
	if request.Version != protocolVersion || request.Paths == nil {
		return fmt.Errorf("invalid batch request")
	}
	for _, path := range request.Paths {
		if path == "" || strings.IndexByte(path, 0) >= 0 {
			return fmt.Errorf("invalid batch path")
		}
	}
	results := scanBatchDirectories(request.Paths)
	for _, result := range results {
		if result.Scan.incomplete {
			return fmt.Errorf("incomplete directory scan")
		}
	}
	return json.NewEncoder(output).Encode(struct {
		Version int           `json:"version"`
		Results []batchResult `json:"results"`
	}{protocolVersion, results})
}

func scanBatchDirectories(paths []string) []batchResult {
	results := make([]batchResult, len(paths))
	record := func(i int) {
		results[i] = scanBatchRoot(paths[i])
	}
	if len(paths) < 128 {
		for i := range paths {
			record(i)
		}
		return results
	}
	// Limit active directory traversals, even for batches with thousands of roots.
	// The input index keeps each reply in the same position as its request.
	const workers = 4
	jobs := make(chan int, workers)
	var finished sync.WaitGroup
	finished.Add(workers)
	for w := 0; w < workers; w++ {
		go func() {
			defer finished.Done()
			for i := range jobs {
				record(i)
			}
		}()
	}
	for i := range paths {
		jobs <- i
	}
	close(jobs)
	finished.Wait()
	return results
}
