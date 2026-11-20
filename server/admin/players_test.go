package main

import (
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
