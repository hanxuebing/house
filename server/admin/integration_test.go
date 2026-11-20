//go:build integration

package main

import (
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestMySQLAdministration(t *testing.T) {
	// The test only creates data in a newly provisioned empty test database.
	name := os.Getenv("MYSQL_DATABASE")
	if !strings.HasPrefix(name, "district17_test_") {
		t.Fatal("set MYSQL_DATABASE to a fresh district17_test_ database")
	}
	db, err := openDatabase()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var count int
	err = db.QueryRow("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count)
	if err != nil || count != 0 {
		t.Fatal("test database must be empty", err)
	}
	password, _ := token()
	t.Setenv("ADMIN_INITIAL_PASSWORD", password)
	t.Setenv("ADMIN_INITIAL_PASSWORD_FILE", "")
	if err = initialize(db); err != nil {
		t.Fatal(err)
	}
	cat, err := readCatalog(os.Getenv("CONTENT_CATALOG"))
	if err != nil {
		t.Fatal(err)
	}
	gin.SetMode(gin.TestMode)
	a := app{db: db, catalog: cat, web: testAdminWeb}
	srv := httptest.NewServer(a.routes())
	defer srv.Close()
	a.origin = srv.URL
	client := func() *http.Client {
		jar, _ := cookiejar.New(nil)
		return &http.Client{Jar: jar, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	admin, viewer, player := client(), client(), client()
	request := func(cl *http.Client, method, path, body, kind, origin string, status int) string {
		t.Helper()
		req, err := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", kind)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		res, err := cl.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != status {
			t.Fatalf("%s %s: got %d expected %d: %.200s", method, path, res.StatusCode, status, data)
		}
		return string(data)
	}
	post := func(cl *http.Client, path string, form url.Values, status int) {
		t.Helper()
		request(cl, "POST", path, form.Encode(), "application/x-www-form-urlencoded", srv.URL, status)
	}
	postJSON := func(cl *http.Client, path string, values map[string]string, status int) {
		t.Helper()
		body, err := json.Marshal(values)
		if err != nil {
			t.Fatal(err)
		}
		request(cl, "POST", adminAPI+path, string(body), "application/json", srv.URL, status)
	}
	get := func(cl *http.Client, path string, status int) string {
		t.Helper()
		return request(cl, "GET", path, "", "", "", status)
	}
	creds := func(name, pass string) url.Values { return url.Values{"name": {name}, "password": {pass}} }
	get(admin, "/admin/", 303)
	postJSON(admin, "/login", map[string]string{"name": "admin", "password": password}, 204)
	for _, page := range []string{"/admin/", "/admin/players", "/admin/users", "/admin/entry?id=term:item.wood"} {
		if get(admin, page, 200) != testAdminHTML {
			t.Fatal("missing Vue entry at " + page)
		}
	}
	get(admin, "/admin/entry?id=missing", 404)
	page := get(admin, adminAPI+"/catalog?q=wood", 200)
	if !strings.Contains(page, "term:item.wood") {
		t.Fatal("missing item in search")
	}
	if !strings.Contains(get(admin, adminAPI+"/users", 200), `"edit":true`) {
		t.Fatal("administrator should have edit permission")
	}
	postJSON(admin, "/languages", map[string]string{"code": "fr", "label": "Français"}, 204)
	form := map[string]string{"id": "term:item.wood", "locale": "fr", "value": "Bois", "revision": "0"}
	postJSON(admin, "/entry", form, 204)
	postJSON(admin, "/entry", form, 409)
	if !strings.Contains(get(admin, adminAPI+"/entry?id=term:item.wood", 200), "Bois") {
		t.Fatal("edit missing")
	}
	viewerPassword, _ := token()
	postJSON(admin, "/users", map[string]string{"name": "reader", "password": viewerPassword}, 204)
	post(viewer, "/admin/login", creds("reader", viewerPassword), 303)
	for _, path := range []string{"/entry", "/languages", "/users", "/users/status"} {
		postJSON(viewer, path, form, 403)
	}
	page = get(viewer, adminAPI+"/entry?id=term:item.wood", 200)
	if !strings.Contains(page, `"edit":false`) {
		t.Fatal("reader has editor")
	}
	// A form from another site cannot change even an authenticated admin's data.
	request(admin, "POST", adminAPI+"/entry", `{}`, "application/json", "https://other.invalid", 403)
	post(admin, "/admin/users/status", url.Values{"id": {"1"}, "enabled": {"0"}}, 409)
	var data struct{ Translations map[string]map[string]string }
	if err = json.Unmarshal([]byte(get(player, "/api/content", 200)), &data); err != nil || data.Translations["fr"]["term:item.wood"] != "Bois" {
		t.Fatal("publication missing", err)
	}
	for _, mode := range []string{"new", "continue"} {
		body, _ := json.Marshal(map[string]string{"mode": mode, "locale": "fr"})
		request(player, "POST", "/api/player-entry", string(body), "application/json", srv.URL, 204)
	}
	var newGames, continues, num int
	if err = db.QueryRow("SELECT COUNT(*),SUM(new_games),SUM(continues) FROM players").Scan(&num, &newGames, &continues); err != nil || num != 1 || newGames != 1 || continues != 1 {
		t.Fatalf("visits %d/%d/%d: %v", num, newGames, continues, err)
	}
	page = get(viewer, adminAPI+"/players", 200)
	if !strings.Contains(page, `"locale":"fr"`) {
		t.Fatal("missing player row")
	}
	var playerPage struct{ Players []struct{ Key string } }
	if err := json.Unmarshal([]byte(page), &playerPage); err != nil || len(playerPage.Players) != 1 {
		t.Fatalf("cannot open player record: %v", err)
	}
	detailPath := "/player?id=" + url.QueryEscape(playerPage.Players[0].Key)
	get(player, adminAPI+detailPath, 401)
	get(viewer, "/admin"+detailPath, 200)
	if detail := get(viewer, adminAPI+detailPath, 200); strings.Contains(detail, `"progress":`) {
		t.Fatal("an existing player has progress before a report")
	}
	activityPath := "/player-activity?id=" + url.QueryEscape(playerPage.Players[0].Key)
	get(player, adminAPI+activityPath+"&section=entries", 401)
	var entries struct {
		Records []struct{ Action, OccurredAt, Locale string }
	}
	if err := json.Unmarshal([]byte(get(viewer, adminAPI+activityPath+"&section=entries", 200)), &entries); err != nil ||
		len(entries.Records) != 2 || entries.Records[0].Action != "continue" || entries.Records[1].Action != "new" ||
		entries.Records[0].OccurredAt == "" || entries.Records[1].Locale != "fr" {
		t.Fatalf("unexpected entries: %+v (%v)", entries.Records, err)
	}
	snapshot := func(body string, status int) {
		t.Helper()
		request(player, "POST", "/api/player-entry", body, "application/json", srv.URL, status)
	}
	snapshot(`{"mode":"snapshot","observedAt":2000,"stage":"exploration","explored":12.5,"device":{"model":"Example Phone","logicalCores":8}}`, 204)
	snapshot(`{"mode":"snapshot","observedAt":2100,"stage":"exploration","explored":12.5,"device":{"architecture":"arm","bitness":"64","platformVersion":"15.0.0"}}`, 204)
	snapshot(`{"mode":"snapshot","observedAt":2200,"stage":"exploration","explored":12.5,"device":{"browser":"Chrome"}}`, 204)
	snapshot(`{"mode":"snapshot","observedAt":1000,"stage":"camp","explored":0,"exported":true,"device":{"architecture":"x86","bitness":"32","platformVersion":"9.0.0"}}`, 204)
	snapshot(`{"mode":"snapshot","observedAt":3000,"stage":"flight","explored":120}`, 400)
	snapshot(`{"mode":"action","action":"unknown","locale":"fr"}`, 400)
	for i := 0; i < 51; i++ {
		snapshot(`{"mode":"action","action":"save-export","locale":"fr"}`, 204)
	}
	var actions struct {
		Records []struct{ ID, Action, OccurredAt string }
		Next    string
		Prev    string
	}
	if err := json.Unmarshal([]byte(get(viewer, adminAPI+activityPath+"&section=actions", 200)), &actions); err != nil ||
		len(actions.Records) != 50 || actions.Next == "" || actions.Records[0].Action != "save-export" || actions.Records[0].OccurredAt == "" {
		t.Fatalf("unexpected first activity page: %+v (%v)", actions, err)
	}
	lastOnPage := actions.Records[49].ID
	nextPage, err := url.Parse(actions.Next)
	if err != nil || nextPage.Path != "/admin/player" {
		t.Fatalf("invalid activity page link: %q (%v)", actions.Next, err)
	}
	snapshot(`{"mode":"action","action":"expedition-start","locale":"fr"}`, 204)
	actions.Records, actions.Next = nil, ""
	if err := json.Unmarshal([]byte(get(viewer, adminAPI+"/player-activity?"+nextPage.RawQuery, 200)), &actions); err != nil ||
		len(actions.Records) != 1 || actions.Prev == "" || actions.Next != "" || actions.Records[0].ID == lastOnPage {
		t.Fatalf("unexpected second activity page: %+v (%v)", actions, err)
	}
	for _, header := range []string{"DNT", "Sec-GPC"} {
		body := `{"mode":"snapshot","observedAt":4000,"stage":"finished","explored":100}`
		req, err := http.NewRequest("POST", srv.URL+"/api/player-entry", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Origin", srv.URL)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set(header, "1")
		res, err := player.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 204 || len(res.Cookies()) != 0 {
			t.Fatalf("%s should suppress writes and cookies, got %d", header, res.StatusCode)
		}
	}
	detail := get(viewer, adminAPI+detailPath, 200)
	for _, value := range []string{`"model":"Example Phone"`, `"architecture":"arm"`, `"bitness":"64"`, `"platformVersion":"15.0.0"`, `"browser":"Chrome"`, `"stage":"exploration"`, `"explored":12.5`, `"exported":true`, `"new":"1"`, `"continues":"1"`} {
		if !strings.Contains(detail, value) {
			t.Fatalf("missing %s in %s", value, detail)
		}
	}
	legacyKey := digest("legacy player fixture")
	if _, err := db.Exec(`INSERT INTO players(browser_key,new_games,continues,locale) VALUES(?,1,2,'en')`, legacyKey); err != nil {
		t.Fatal(err)
	}
	legacyID := hex.EncodeToString(legacyKey)
	if !strings.Contains(get(viewer, adminAPI+"/player?id="+legacyID, 200), `"continues":"2"`) ||
		!strings.Contains(get(viewer, adminAPI+"/player-activity?section=entries&id="+legacyID, 200), `"records":[]`) {
		t.Fatal("legacy summary must remain visible and must not fabricate entry timestamps")
	}
	form["revision"] = "1"
	form["reset"] = "1"
	postJSON(admin, "/entry", form, 204)
	if strings.Contains(get(player, "/api/content", 200), "Bois") {
		t.Fatal("override not reset")
	}
	postJSON(admin, "/users/status", map[string]string{"id": "2", "enabled": "0"}, 204)
	get(viewer, "/admin/", 303)
	get(viewer, adminAPI+"/catalog", 401)
	postJSON(admin, "/users/status", map[string]string{"id": "2", "enabled": "1"}, 204)
	post(viewer, "/admin/login", creds("reader", viewerPassword), 303)
	next, _ := token()
	if err = rotate(db, next); err != nil {
		t.Fatal(err)
	}
	get(admin, "/admin/", 303)
	post(admin, "/admin/login", creds("admin", password), 401)
	post(admin, "/admin/login", creds("admin", next), 303)
	if err = initialize(db); err != nil {
		t.Fatal(err)
	}
	postJSON(admin, "/logout", nil, 204)
	get(admin, "/admin/", 303)
}
