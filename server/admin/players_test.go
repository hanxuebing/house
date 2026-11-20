package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestPlayerSnapshotValidation(t *testing.T) {
	now := time.Unix(1710000000, 0)
	zero, high := 0.0, 100.1
	valid := playerReport{ObservedAt: now.UnixMilli(), Stage: "camp", Explored: &zero}
	if !valid.validSnapshot(now) {
		t.Fatal("zero exploration and unavailable device must be accepted")
	}
	for name, change := range map[string]func(*playerReport){
		"unknown stage":        func(p *playerReport) { p.Stage = "other" },
		"missing exploration":  func(p *playerReport) { p.Explored = nil },
		"invalid exploration":  func(p *playerReport) { p.Explored = &high },
		"future timestamp":     func(p *playerReport) { p.ObservedAt = now.Add(48 * time.Hour).UnixMilli() },
		"invalid device label": func(p *playerReport) { p.Device = &playerDevice{Model: "broken\nlabel"} },
	} {
		t.Run(name, func(t *testing.T) {
			report := valid
			change(&report)
			if report.validSnapshot(now) {
				t.Fatal("invalid snapshot was accepted")
			}
		})
	}
}

func TestPlayerHardwareHintsValidation(t *testing.T) {
	now := time.Unix(1710000000, 0)
	for _, tc := range []struct {
		device string
		valid  bool
	}{
		{`{"architecture":"x86","bitness":"64","platformVersion":"15.0.0"}`, true},
		{`{"architecture":"arm"}`, true},
		{`{"architecture":"Intel Core i7"}`, false},
		{`{"bitness":"arbitrary"}`, false},
		{`{"platformVersion":"Windows 11 Pro"}`, false},
		{`{"platformVersion":"0.0.0"}`, false},
	} {
		t.Run(tc.device, func(t *testing.T) {
			var report playerReport
			if err := json.Unmarshal([]byte(`{"observedAt":1710000000000,"stage":"camp","explored":0,"device":`+tc.device+`}`), &report); err != nil {
				t.Fatal(err)
			}
			if report.validSnapshot(now) != tc.valid {
				t.Fatalf("expected valid=%t", tc.valid)
			}
		})
	}
}
