package main

import (
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode"

	"github.com/gin-gonic/gin"
)

type playerDevice struct {
	Model           string  `json:"model,omitempty"`
	Platform        string  `json:"platform,omitempty"`
	PlatformVersion string  `json:"platformVersion,omitempty"`
	Browser         string  `json:"browser,omitempty"`
	Architecture    string  `json:"architecture,omitempty"`
	Bitness         string  `json:"bitness,omitempty"`
	LogicalCores    int     `json:"logicalCores,omitempty"`
	MemoryGiB       float64 `json:"memoryGiB,omitempty"`
}

var (
	playerArchitecture    = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,23}$`)
	playerPlatformVersion = regexp.MustCompile(`^[0-9]{1,5}(\.[0-9]{1,5}){0,3}$`)
)

type playerReport struct {
	Mode       string
	Action     string
	Locale     string
	ObservedAt int64
	Stage      string
	Explored   *float64
	Exported   bool
	Device     *playerDevice
}

func (p playerReport) validSnapshot(now time.Time) bool {
	switch p.Stage {
	case "camp", "exploration", "launch", "flight", "finished":
	default:
		return false
	}
	if p.ObservedAt <= 0 || p.ObservedAt > now.Add(24*time.Hour).UnixMilli() || p.Explored == nil || *p.Explored < 0 || *p.Explored > 100 {
		return false
	}
	if d := p.Device; d != nil {
		for _, label := range []string{d.Model, d.Platform, d.Browser} {
			if len(label) > 128 || strings.IndexFunc(label, unicode.IsControl) >= 0 {
				return false
			}
		}
		if d.Architecture != "" && !playerArchitecture.MatchString(d.Architecture) ||
			d.Bitness != "" && d.Bitness != "32" && d.Bitness != "64" ||
			d.PlatformVersion != "" && (!playerPlatformVersion.MatchString(d.PlatformVersion) || strings.Trim(d.PlatformVersion, "0.") == "") {
			return false
		}
		return d.LogicalCores >= 0 && d.LogicalCores <= 1024 && d.MemoryGiB >= 0 && d.MemoryGiB <= 128
	}
	return true
}

func (a *app) recordEntry(c *gin.Context) {
	if c.GetHeader("DNT") == "1" || c.GetHeader("Sec-GPC") == "1" {
		c.Status(204)
		return
	}
	var body playerReport
	if c.ShouldBindJSON(&body) != nil {
		c.AbortWithStatus(400)
		return
	}
	raw, _ := c.Cookie("district17_browser")
	_, err := hex.DecodeString(raw)
	if body.Mode == "snapshot" {
		if !body.validSnapshot(time.Now()) {
			c.AbortWithStatus(400)
			return
		}
		if len(raw) == 64 && err == nil && !a.recordPlayerSnapshot(c, digest(raw), body) {
			return
		}
		c.Status(204)
		return
	}
	if body.Mode == "action" {
		if !validPlayerAction(body.Action) || !validPlayerLocale(body.Locale) {
			c.AbortWithStatus(400)
			return
		}
		if len(raw) == 64 && err == nil {
			_, err = a.db.ExecContext(c.Request.Context(), `
 INSERT INTO player_activity(browser_key,category,action,locale)
 SELECT browser_key,'action',?,? FROM players WHERE browser_key=?`, body.Action, body.Locale, digest(raw))
			if failed(c, err) {
				return
			}
		}
		c.Status(204)
		return
	}
	if (body.Mode != "new" && body.Mode != "continue") || !validPlayerLocale(body.Locale) {
		c.AbortWithStatus(400)
		return
	}
	if len(raw) != 64 || err != nil {
		raw, _ = token()
	}
	ctx := c.Request.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if failed(c, err) {
		return
	}
	defer tx.Rollback()
	key := digest(raw)
	_, err = tx.ExecContext(ctx, `
 INSERT INTO players(browser_key,new_games,continues,locale) VALUES(?,?,?,?)
 ON DUPLICATE KEY UPDATE last_seen=CURRENT_TIMESTAMP,new_games=new_games+?,continues=continues+?,locale=?`,
		key, body.Mode == "new", body.Mode == "continue", body.Locale, body.Mode == "new", body.Mode == "continue", body.Locale)
	if failed(c, err) {
		return
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO player_activity(browser_key,category,action,locale) VALUES(?,'entry',?,?)`, key, body.Mode, body.Locale)
	if failed(c, err) || failed(c, tx.Commit()) {
		return
	}
	a.cookie(c, "district17_browser", raw, "/api/player-entry", 365*86400)
	c.Status(204)
}

func validPlayerLocale(locale string) bool {
	return len(locale) <= 35 && localePattern.MatchString(locale)
}

func (a *app) recordPlayerSnapshot(c *gin.Context, key []byte, report playerReport) bool {
	var device any
	if report.Device != nil && *report.Device != (playerDevice{}) {
		encoded, err := json.Marshal(report.Device)
		if err != nil {
			c.AbortWithStatus(400)
			return false
		}
		device = string(encoded)
	}
	_, err := a.db.ExecContext(c.Request.Context(), `
 INSERT INTO player_details(browser_key,observed_at,stage,explored,exported,device)
 SELECT browser_key,?,?,?,?,? FROM players WHERE browser_key=?
 ON DUPLICATE KEY UPDATE
 stage=IF(? >= observed_at,?,stage), explored=IF(? >= observed_at,?,explored),
 device=IF(? >= observed_at,COALESCE(JSON_MERGE_PATCH(COALESCE(device,JSON_OBJECT()),?),device),device),
 exported=exported OR ?,
 reported_at=IF(? >= observed_at,CURRENT_TIMESTAMP,reported_at), observed_at=GREATEST(observed_at,?)`,
		report.ObservedAt, report.Stage, *report.Explored, report.Exported, device, key,
		report.ObservedAt, report.Stage, report.ObservedAt, *report.Explored,
		report.ObservedAt, device, report.Exported, report.ObservedAt, report.ObservedAt)
	return !failed(c, err)
}

type playerRow struct {
	ID        string `json:"id"`
	Key       string `json:"key"`
	First     string `json:"first"`
	Last      string `json:"last"`
	Locale    string `json:"locale"`
	New       int64  `json:"new,string"`
	Continues int64  `json:"continues,string"`
}

const playerColumns = `LOWER(HEX(p.browser_key)),DATE_FORMAT(p.first_seen,'%Y-%m-%d %H:%i'),DATE_FORMAT(p.last_seen,'%Y-%m-%d %H:%i'),p.locale,p.new_games,p.continues`

func (a *app) players(c *gin.Context) {
	page := pageNumber(c)
	rows, err := a.db.QueryContext(c.Request.Context(), `SELECT `+playerColumns+` FROM players p ORDER BY p.last_seen DESC,p.browser_key LIMIT 51 OFFSET ?`, (page-1)*50)
	if failed(c, err) {
		return
	}
	defer rows.Close()
	players := []playerRow{}
	for rows.Next() {
		var p playerRow
		if failed(c, rows.Scan(&p.Key, &p.First, &p.Last, &p.Locale, &p.New, &p.Continues)) {
			return
		}
		p.ID = p.Key[:16]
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

func (a *app) playerDetail(c *gin.Context) {
	key, err := hex.DecodeString(c.Query("id"))
	if len(key) != 32 || err != nil {
		c.AbortWithStatus(404)
		return
	}
	var p playerRow
	var stage, reported, device sql.NullString
	var explored sql.NullFloat64
	var exported sql.NullBool
	err = a.db.QueryRowContext(c.Request.Context(), `SELECT `+playerColumns+`,
 d.stage,d.explored,d.exported,d.device,DATE_FORMAT(d.reported_at,'%Y-%m-%d %H:%i:%s')
 FROM players p LEFT JOIN player_details d ON p.browser_key=d.browser_key WHERE p.browser_key=?`, key).
		Scan(&p.Key, &p.First, &p.Last, &p.Locale, &p.New, &p.Continues, &stage, &explored, &exported, &device, &reported)
	if errors.Is(err, sql.ErrNoRows) {
		c.AbortWithStatus(404)
		return
	}
	if failed(c, err) {
		return
	}
	p.ID = p.Key[:16]
	data := gin.H{"player": p}
	if stage.Valid {
		data["progress"] = gin.H{"stage": stage.String, "explored": explored.Float64, "exported": exported.Bool, "reportedAt": reported.String}
	}
	if device.Valid {
		data["device"] = json.RawMessage(device.String)
	}
	c.JSON(200, data)
}
