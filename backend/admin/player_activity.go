package main

import (
	"encoding/hex"
	"strconv"

	"github.com/gin-gonic/gin"
)

func validPlayerAction(action string) bool {
	switch action {
	case "save-import", "save-export", "expedition-start", "liftoff", "flight-win":
		return true
	default:
		return false
	}
}

type activityRow struct {
	ID         uint64 `json:"id,string"`
	Action     string `json:"action"`
	Locale     string `json:"locale"`
	OccurredAt string `json:"occurredAt"`
}

func (a *app) playerActivity(c *gin.Context) {
	key, err := hex.DecodeString(c.Query("id"))
	if err != nil || len(key) != 32 {
		c.AbortWithStatus(404)
		return
	}
	var category string
	switch c.Query("section") {
	case "entries":
		category = "entry"
	case "actions":
		category = "action"
	default:
		c.AbortWithStatus(400)
		return
	}
	ctx := c.Request.Context()
	var through uint64
	if bound := c.Query("through"); bound != "" {
		through, err = strconv.ParseUint(bound, 10, 64)
		if err != nil {
			c.AbortWithStatus(400)
			return
		}
	} else if failed(c, a.db.QueryRowContext(ctx, `SELECT COALESCE(MAX(id),0) FROM player_activity`).Scan(&through)) {
		return
	}
	const pageSize = 50
	page := parsePageNumber(c.Query("activityPage"))
	rows, err := a.db.QueryContext(ctx, `SELECT id,action,locale,DATE_FORMAT(occurred_at,'%Y-%m-%d %H:%i:%s')
 FROM player_activity WHERE browser_key=? AND category=? AND id<=?
 ORDER BY occurred_at DESC,id DESC LIMIT ? OFFSET ?`, key, category, through, pageSize+1, (page-1)*pageSize)
	if failed(c, err) {
		return
	}
	defer rows.Close()
	records := make([]activityRow, 0, pageSize+1)
	for rows.Next() {
		var record activityRow
		if failed(c, rows.Scan(&record.ID, &record.Action, &record.Locale, &record.OccurredAt)) {
			return
		}
		records = append(records, record)
	}
	if failed(c, rows.Err()) {
		return
	}
	link := func(page int) string {
		q := c.Request.URL.Query()
		q.Set("activityPage", strconv.Itoa(page))
		q.Set("through", strconv.FormatUint(through, 10))
		return "/admin/player?" + q.Encode()
	}
	data := gin.H{"records": records[:min(len(records), pageSize)]}
	if len(records) > pageSize {
		data["next"] = link(page + 1)
	}
	if page > 1 {
		data["prev"] = link(page - 1)
	}
	c.JSON(200, data)
}
