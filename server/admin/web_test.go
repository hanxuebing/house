package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

const testAdminHTML = `<!doctype html><script type="module" src="/admin/assets/index-C42.js"></script><div id="app"></div>`

var testAdminWeb = fstest.MapFS{
	"index.html":          {Data: []byte(testAdminHTML)},
	"assets/index-C42.js": {Data: []byte(`console.log('admin')`)},
}

func TestAdminWebRoutes(t *testing.T) {
	a := app{web: testAdminWeb}
	router := a.routes()
	for _, tc := range []struct {
		path, contentType string
		status            int
	}{
		{"/admin/login", "text/html", 200},
		{"/admin/assets/index-C42.js", "javascript", 200},
		{"/admin/entry?id=term:item.wood", "text/html", 303},
		{"/admin/pending", "", 404},
		{"/admin/api/v1/missing", "", 404},
		{"/admin/assets/missing.js", "", 404},
		{"/admin/assets/..%5Cindex.html", "", 404},
	} {
		t.Run(tc.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, tc.path, nil))
			if response.Code != tc.status || !strings.Contains(response.Header().Get("Content-Type"), tc.contentType) {
				t.Fatalf("got status %d (%s), expected %d (%s)", response.Code, response.Header().Get("Content-Type"), tc.status, tc.contentType)
			}
			if tc.path == "/admin/login" {
				if response.Body.String() != testAdminHTML || !strings.Contains(response.Header().Get("Content-Security-Policy"), "script-src 'self'") {
					t.Fatal("expected Vite entry and same-origin script policy")
				}
			}
		})
	}
}

func TestAdminAPIAuthentication(t *testing.T) {
	a := app{origin: "https://example.test"}
	router := a.routes()
	for _, path := range []string{"catalog", "entry", "players", "users"} {
		request := httptest.NewRequest(http.MethodGet, "/admin/api/v1/"+path, nil)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized || response.Header().Get("Location") != "" {
			t.Errorf("%s: expected 401 without redirect, got %d", path, response.Code)
		}
	}
}
