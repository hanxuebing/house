package main

import (
	"bytes"
	"html/template"
	"strings"
	"testing"
)

func assertAdminNavigation(t *testing.T, page, activeURL, currentKind string) {
	t.Helper()
	_, sidebar, hasSidebar := strings.Cut(page, `<aside class="admin-sidebar">`)
	sidebar, content, hasEnd := strings.Cut(sidebar, `</aside>`)
	if !hasSidebar || !hasEnd || !strings.Contains(sidebar, `<nav aria-label="主导航">`) {
		t.Error("missing primary navigation in sidebar")
	}
	for _, href := range []string{"/admin/", "/admin/players", "/admin/users"} {
		if !strings.Contains(sidebar, `href="`+href+`"`) {
			t.Errorf("sidebar missing link to %s", href)
		}
	}
	if strings.Count(sidebar, `aria-current=`) != 1 || !strings.Contains(sidebar, `href="`+activeURL+`" aria-current="`+currentKind+`"`) {
		t.Errorf("expected only %s to be current (%s)", activeURL, currentKind)
	}
	if !strings.Contains(sidebar, `method="post" action="/admin/logout"`) {
		t.Error("sidebar missing logout form")
	}
	if !strings.HasPrefix(strings.TrimSpace(content), `<main`) {
		t.Error("main content must follow the sidebar")
	}
}

func TestAdminPageNavigation(t *testing.T) {
	layout, err := template.New("").Funcs(template.FuncMap{"entryURL": entryURL}).ParseFS(views, "templates/*.html")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		page, activeURL, currentKind, heading string
	}{
		{"catalog", "/admin/", "page", "内容目录"},
		{"entry", "/admin/", "location", "term:item.wood"},
		{"players", "/admin/players", "page", "玩家记录"},
		{"users", "/admin/users", "page", "用户管理"},
		{"login", "", "", "17 区管理登录"},
	} {
		t.Run(tc.page, func(t *testing.T) {
			var body bytes.Buffer
			data := map[string]any{"Entry": map[string]string{"ID": "term:item.wood"}}
			if err := layout.ExecuteTemplate(&body, tc.page, data); err != nil {
				t.Fatal(err)
			}
			page := body.String()
			_, main, hasMain := strings.Cut(page, `<main`)
			_, heading, hasHeading := strings.Cut(main, `<h1`)
			_, heading, _ = strings.Cut(heading, `>`)
			if !hasMain || !hasHeading || !strings.HasPrefix(heading, tc.heading+"</h1>") {
				t.Errorf("missing %q in main content", tc.heading)
			}
			if tc.page == "login" {
				if strings.Contains(page, `<nav aria-label="主导航">`) {
					t.Error("login shows authenticated navigation")
				}
				return
			}
			assertAdminNavigation(t, page, tc.activeURL, tc.currentKind)
		})
	}
}
