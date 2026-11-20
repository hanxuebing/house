package main

import (
	"encoding/hex"
	"github.com/gin-gonic/gin"
	"strings"
)

func (a *app) recordEntry(c *gin.Context) {
	if c.GetHeader("DNT") == "1" || c.GetHeader("Sec-GPC") == "1" {
		c.Status(204)
		return
	}
	var body struct {
		Mode   string
		Locale string
	}
	if c.ShouldBindJSON(&body) != nil || (body.Mode != "new" && body.Mode != "continue") || len(body.Locale) > 35 || !localePattern.MatchString(body.Locale) {
		c.AbortWithStatus(400)
		return
	}
	raw, _ := c.Cookie("district17_browser")
	_, err := hex.DecodeString(raw)
	if len(raw) != 64 || err != nil {
		raw, _ = token()
	}
	_, err = a.db.ExecContext(c.Request.Context(), `
 INSERT INTO players(browser_key,new_games,continues,locale) VALUES(?,?,?,?)
 ON DUPLICATE KEY UPDATE last_seen=CURRENT_TIMESTAMP,new_games=new_games+?,continues=continues+?,locale=?`,
		digest(raw), body.Mode == "new", body.Mode == "continue", body.Locale, body.Mode == "new", body.Mode == "continue", body.Locale)
	if failed(c, err) {
		return
	}
	a.cookie(c, "district17_browser", raw, "/api/player-entry", 365*86400)
	c.Status(204)
}

type playerRow struct {
	ID        string `json:"id"`
	First     string `json:"first"`
	Last      string `json:"last"`
	Locale    string `json:"locale"`
	New       int64  `json:"new,string"`
	Continues int64  `json:"continues,string"`
}

func (a *app) players(c *gin.Context) {
	page := pageNumber(c)
	rows, err := a.db.QueryContext(c.Request.Context(), `SELECT LEFT(HEX(browser_key),16),DATE_FORMAT(first_seen,'%Y-%m-%d %H:%i'),DATE_FORMAT(last_seen,'%Y-%m-%d %H:%i'),locale,new_games,continues FROM players ORDER BY last_seen DESC,browser_key LIMIT 51 OFFSET ?`, (page-1)*50)
	if failed(c, err) {
		return
	}
	defer rows.Close()
	players := []playerRow{}
	for rows.Next() {
		var p playerRow
		if failed(c, rows.Scan(&p.ID, &p.First, &p.Last, &p.Locale, &p.New, &p.Continues)) {
			return
		}
		p.ID = strings.ToLower(p.ID)
		players = append(players, p)
	}
	if failed(c, rows.Err()) {
		return
	}
	data := gin.H{"players": players[:min(len(players), 50)]}
	if len(players) > 50 {
		data["next"] = pageLink(c, "/admin/players", page+1)
	}
	if page > 1 {
		data["prev"] = pageLink(c, "/admin/players", page-1)
	}
	c.JSON(200, data)
}
