package main

import (
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

type listItem struct {
	ID    string `json:"id"`
	Group string `json:"group"`
	Text  string `json:"text"`
}

func pageNumber(c *gin.Context) int {
	return parsePageNumber(c.Query("page"))
}

func parsePageNumber(raw string) int {
	v, _ := strconv.Atoi(raw)
	if v < 1 || v > 1000000 {
		return 1
	}
	return v
}
func pageLink(c *gin.Context, path string, page int) string {
	q := c.Request.URL.Query()
	q.Set("page", strconv.Itoa(page))
	return path + "?" + q.Encode()
}
func (a *app) list(c *gin.Context) {
	edits, err := a.overrides(c)
	if failed(c, err) {
		return
	}
	query, group := strings.ToLower(strings.TrimSpace(c.Query("q"))), c.Query("group")
	result := []listItem{}
	for _, e := range a.catalog.Entries {
		if group != "" && group != e.Group {
			continue
		}
		match := strings.Contains(strings.ToLower(e.ID), query)
		for _, v := range e.Defaults {
			match = match || strings.Contains(strings.ToLower(v), query)
		}
		for _, v := range edits[e.ID] {
			match = match || strings.Contains(strings.ToLower(v.Value.String), query)
		}
		if match {
			v := edits[e.ID]["zh-Hans"].Value
			text := e.Defaults["zh-Hans"]
			if v.Valid {
				text = v.String
			}
			result = append(result, listItem{e.ID, e.Group, text})
		}
	}
	page := pageNumber(c)
	start := min((page-1)*50, len(result))
	end := min(start+50, len(result))
	data := gin.H{"edit": c.GetString("role") == "admin", "items": result[start:end], "total": len(result), "query": c.Query("q"), "group": group, "groups": a.catalog.Groups}
	if page > 1 {
		data["prev"] = pageLink(c, "/admin/", page-1)
	}
	if end < len(result) {
		data["next"] = pageLink(c, "/admin/", page+1)
	}
	c.JSON(200, data)
}

type cell struct {
	Code     string `json:"code"`
	Label    string `json:"label"`
	Source   string `json:"source"`
	Value    string `json:"value"`
	Revision uint64 `json:"revision,string"`
}

func (a *app) entry(c *gin.Context) {
	e, ok := a.catalog.ByID[c.Query("id")]
	if !ok {
		c.AbortWithStatus(404)
		return
	}
	langs, err := a.languages(c)
	if failed(c, err) {
		return
	}
	edits, err := a.overrides(c)
	if failed(c, err) {
		return
	}
	cells := make([]cell, 0, len(langs))
	for _, l := range langs {
		def := source(e, l.Code)
		v := edits[e.ID][l.Code]
		value := def
		if _, exists := e.Defaults[l.Code]; !exists && edits[e.ID]["zh-Hans"].Value.Valid {
			value = edits[e.ID]["zh-Hans"].Value.String
		}
		if v.Value.Valid {
			value = v.Value.String
		}
		cells = append(cells, cell{l.Code, l.Label, def, value, v.Revision})
	}
	c.JSON(200, gin.H{"edit": c.GetString("role") == "admin", "id": e.ID, "group": e.Group, "cells": cells})
}
