package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/go-sql-driver/mysql"
	"golang.org/x/text/language"
)

type entry struct {
	ID       string
	Group    string
	Defaults map[string]string
}
type catalog struct {
	Entries []entry
	ByID    map[string]entry
	Groups  []string
}

func readCatalog(path string) (catalog, error) {
	var c catalog
	data, err := os.ReadFile(path)
	if err != nil {
		return c, err
	}
	if err = json.Unmarshal(data, &c.Entries); err != nil {
		return c, err
	}
	if len(c.Entries) == 0 {
		return c, errors.New("empty catalog")
	}
	c.ByID = make(map[string]entry)
	groups := map[string]bool{}
	for _, e := range c.Entries {
		c.ByID[e.ID] = e
		groups[e.Group] = true
	}
	for g := range groups {
		c.Groups = append(c.Groups, g)
	}
	sort.Strings(c.Groups)
	sort.Slice(c.Entries, func(i, j int) bool { return c.Entries[i].ID < c.Entries[j].ID })
	return c, nil
}

var placeholder = regexp.MustCompile(`\{(?:\d+|term:[^{}]+)\}`)

func validTranslation(source, value string) bool {
	if strings.TrimSpace(value) == "" || len(value) > 8192 || strings.ContainsAny(value, "<>\x00") {
		return false
	}
	if strings.ContainsAny(placeholder.ReplaceAllString(value, ""), "{}") {
		return false
	}
	a, b := placeholder.FindAllString(source, -1), placeholder.FindAllString(value, -1)
	sort.Strings(a)
	sort.Strings(b)
	return slices.Equal(a, b)
}

type languageRow struct{ Code, Label string }

func (a *app) languages(c *gin.Context) ([]languageRow, error) {
	rows, err := a.db.QueryContext(c.Request.Context(), "SELECT code,label FROM languages ORDER BY FIELD(code,'zh-Hans','en')=0, FIELD(code,'en'),code")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []languageRow{}
	for rows.Next() {
		var l languageRow
		if err = rows.Scan(&l.Code, &l.Label); err != nil {
			return nil, err
		}
		list = append(list, l)
	}
	return list, rows.Err()
}

type override struct {
	Value    sql.NullString
	Revision uint64
}

func (a *app) overrides(c *gin.Context) (map[string]map[string]override, error) {
	rows, err := a.db.QueryContext(c.Request.Context(), "SELECT content_id,locale,value,revision FROM translations")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]map[string]override{}
	for rows.Next() {
		var id, locale string
		var o override
		if err = rows.Scan(&id, &locale, &o.Value, &o.Revision); err != nil {
			return nil, err
		}
		if _, ok := a.catalog.ByID[id]; !ok {
			continue
		}
		if out[id] == nil {
			out[id] = map[string]override{}
		}
		out[id][locale] = o
	}
	return out, rows.Err()
}

func source(e entry, locale string) string {
	if v, ok := e.Defaults[locale]; ok {
		return v
	}
	return e.Defaults["zh-Hans"]
}

func (a *app) publish(c *gin.Context) {
	langs, err := a.languages(c)
	if failed(c, err) {
		return
	}
	edits, err := a.overrides(c)
	if failed(c, err) {
		return
	}
	names := map[string]string{}
	texts := map[string]map[string]string{}
	for _, l := range langs {
		names[l.Code] = l.Label
	}
	for id, values := range edits {
		for locale, v := range values {
			if !v.Value.Valid || !validTranslation(source(a.catalog.ByID[id], locale), v.Value.String) {
				continue
			}
			if texts[locale] == nil {
				texts[locale] = map[string]string{}
			}
			texts[locale][id] = v.Value.String
		}
	}
	c.JSON(http.StatusOK, gin.H{"languages": names, "translations": texts})
}

func (a *app) addLanguage(c *gin.Context) {
	var input struct {
		Code  string `form:"code" json:"code"`
		Label string `form:"label" json:"label"`
	}
	if !bindAdminInput(c, &input) {
		return
	}
	code, label := strings.TrimSpace(input.Code), strings.TrimSpace(input.Label)
	tag, err := language.Parse(code)
	if err != nil || len(code) > 35 || !localePattern.MatchString(code) || tag.String() != code || label == "" || utf8.RuneCountInString(label) > 64 || strings.ContainsAny(label, "<>") {
		c.String(400, "请使用规范语言代码和 1–64 字名称，例如 fr 或 ja。")
		return
	}
	_, err = a.db.ExecContext(c.Request.Context(), "INSERT INTO languages(code,label) VALUES(?,?)", code, label)
	if duplicate(err) {
		c.String(409, "语言已存在")
		return
	}
	if !failed(c, err) {
		adminWriteResult(c, "/admin/")
	}
}

var localePattern = regexp.MustCompile(`^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$`)

func duplicate(err error) bool {
	var e *mysql.MySQLError
	return errors.As(err, &e) && e.Number == 1062
}

func (a *app) save(c *gin.Context) {
	var input struct {
		ID       string `form:"id" json:"id"`
		Locale   string `form:"locale" json:"locale"`
		Revision string `form:"revision" json:"revision"`
		Value    string `form:"value" json:"value"`
		Reset    string `form:"reset" json:"reset"`
	}
	if !bindAdminInput(c, &input) {
		return
	}
	id, locale, value := input.ID, input.Locale, input.Value
	e, ok := a.catalog.ByID[id]
	rev, err := strconv.ParseUint(input.Revision, 10, 64)
	if !ok || err != nil {
		c.String(400, "条目或版本无效")
		return
	}
	var exists bool
	err = a.db.QueryRowContext(c.Request.Context(), "SELECT EXISTS(SELECT 1 FROM languages WHERE code=?)", locale).Scan(&exists)
	if failed(c, err) {
		return
	}
	if !exists {
		c.String(400, "语言无效")
		return
	}
	var next any
	if input.Reset != "1" {
		if !validTranslation(source(e, locale), value) {
			c.String(400, "请输入纯文本并保留原文中的参数和术语占位符。")
			return
		}
		next = value
	}
	var res sql.Result
	if rev == 0 {
		res, err = a.db.ExecContext(c.Request.Context(), "INSERT INTO translations(content_id,locale,value) VALUES(?,?,?)", id, locale, next)
	} else {
		res, err = a.db.ExecContext(c.Request.Context(), "UPDATE translations SET value=?,revision=revision+1 WHERE content_id=? AND locale=? AND revision=?", next, id, locale, rev)
	}
	if duplicate(err) {
		conflict(c)
		return
	}
	if failed(c, err) {
		return
	}
	n, err := res.RowsAffected()
	if failed(c, err) {
		return
	}
	if n != 1 {
		conflict(c)
		return
	}
	adminWriteResult(c, entryURL(id))
}
func conflict(c *gin.Context) {
	c.String(409, "此译文已被更新。请重新打开条目，核对最新内容。")
}
