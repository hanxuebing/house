//go:build integration

package main

import (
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
	a := app{db: db, catalog: cat}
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
	get := func(cl *http.Client, path string, status int) string {
		t.Helper()
		return request(cl, "GET", path, "", "", "", status)
	}
	creds := func(name, pass string) url.Values { return url.Values{"name": {name}, "password": {pass}} }
	get(admin, "/admin/", 303)
	post(admin, "/admin/login", creds("admin", password), 303)
	page := get(admin, "/admin/?q=wood", 200)
	assertAdminNavigation(t, page, "/admin/", "page")
	if !strings.Contains(page, "term:item.wood") {
		t.Fatal("missing item in search")
	}
	assertAdminNavigation(t, get(admin, "/admin/users", 200), "/admin/users", "page")
	post(admin, "/admin/languages", url.Values{"code": {"fr"}, "label": {"Français"}}, 303)
	form := url.Values{"id": {"term:item.wood"}, "locale": {"fr"}, "value": {"Bois"}, "revision": {"0"}}
	post(admin, "/admin/entry", form, 303)
	post(admin, "/admin/entry", form, 409)
	if !strings.Contains(get(admin, "/admin/entry?id=term:item.wood", 200), "Bois") {
		t.Fatal("edit missing")
	}
	viewerPassword, _ := token()
	post(admin, "/admin/users", creds("reader", viewerPassword), 303)
	post(viewer, "/admin/login", creds("reader", viewerPassword), 303)
	for _, path := range []string{"/admin/entry", "/admin/languages", "/admin/users", "/admin/users/status"} {
		post(viewer, path, form, 403)
	}
	page = get(viewer, "/admin/entry?id=term:item.wood", 200)
	assertAdminNavigation(t, page, "/admin/", "location")
	if strings.Contains(page, "保存译文") {
		t.Fatal("reader has editor")
	}
	// A form from another site cannot change even an authenticated admin's data.
	request(admin, "POST", "/admin/entry", form.Encode(), "application/x-www-form-urlencoded", "https://other.invalid", 403)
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
	page = get(viewer, "/admin/players", 200)
	assertAdminNavigation(t, page, "/admin/players", "page")
	if !strings.Contains(page, "<td>fr</td>") {
		t.Fatal("missing player row")
	}
	form.Set("revision", "1")
	form.Set("reset", "1")
	post(admin, "/admin/entry", form, 303)
	if strings.Contains(get(player, "/api/content", 200), "Bois") {
		t.Fatal("override not reset")
	}
	post(admin, "/admin/users/status", url.Values{"id": {"2"}, "enabled": {"0"}}, 303)
	get(viewer, "/admin/", 303)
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
	post(admin, "/admin/logout", nil, 303)
	get(admin, "/admin/", 303)
}
