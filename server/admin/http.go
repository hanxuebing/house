package main

import (
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"golang.org/x/time/rate"
)

const adminAPI = "/admin/api/v1"

var assetName = regexp.MustCompile(`^[A-Za-z0-9_-][A-Za-z0-9_.-]*$`)

func failed(c *gin.Context, err error) bool {
	if err == nil {
		return false
	}
	// DB errors can contain submitted data. Keep logs free of query values.
	log.Printf("database request failed on %s (%T)", c.FullPath(), err)
	c.AbortWithStatus(503)
	return true
}
func entryURL(id string) string { return "/admin/entry?id=" + url.QueryEscape(id) }

func isAdminAPI(c *gin.Context) bool {
	return strings.HasPrefix(c.FullPath(), adminAPI+"/")
}

func adminWriteResult(c *gin.Context, destination string) {
	if isAdminAPI(c) {
		c.Status(http.StatusNoContent)
		return
	}
	c.Redirect(http.StatusSeeOther, destination)
}

func bindAdminInput(c *gin.Context, input any) bool {
	var decoder binding.Binding = binding.FormPost
	switch c.ContentType() {
	case binding.MIMEJSON:
		decoder = binding.JSON
	case binding.MIMEMultipartPOSTForm:
		decoder = binding.FormMultipart
	}
	if c.ShouldBindWith(input, decoder) == nil {
		return true
	}
	c.AbortWithStatus(http.StatusBadRequest)
	return false
}

func (a *app) webPage(c *gin.Context) {
	if a.web == nil {
		c.AbortWithStatus(http.StatusServiceUnavailable)
		return
	}
	index, err := fs.ReadFile(a.web, "index.html")
	if err != nil {
		c.AbortWithStatus(http.StatusServiceUnavailable)
		return
	}
	c.Data(http.StatusOK, "text/html; charset=utf-8", index)
}

func (a *app) webAsset(c *gin.Context) {
	name := c.Param("name")
	if a.web == nil || !assetName.MatchString(name) {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	c.FileFromFS("/assets/"+name, http.FS(a.web))
}

func (a *app) routes() *gin.Engine {
	r := gin.New()
	r.Use(gin.Recovery())
	r.SetTrustedProxies(nil)
	r.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
		if c.Request.Method == "POST" {
			if c.GetHeader("Origin") != a.origin {
				c.AbortWithStatus(403)
				return
			}
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32768)
		}
		c.Next()
	})
	r.GET("/api/content", a.publish)
	r.POST("/api/player-entry", limited(rate.NewLimiter(40, 150)), a.recordEntry)
	r.GET("/admin/assets/:name", a.webAsset)
	r.HEAD("/admin/assets/:name", a.webAsset)
	r.GET("/admin/login", a.webPage)
	loginLimit := limited(rate.NewLimiter(2, 12))
	r.POST("/admin/login", loginLimit, a.login)
	r.POST(adminAPI+"/login", loginLimit, a.login)

	admin := r.Group("/admin", a.authenticate)
	admin.GET("/", a.webPage)
	admin.GET("/entry", func(c *gin.Context) {
		if _, ok := a.catalog.ByID[c.Query("id")]; !ok {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		a.webPage(c)
	})
	admin.GET("/players", a.webPage)
	admin.GET("/player", a.webPage)
	admin.GET("/users", a.webPage)
	admin.POST("/logout", a.logout)

	api := admin.Group("/api/v1")
	api.GET("/catalog", a.list)
	api.GET("/entry", a.entry)
	api.GET("/players", a.players)
	api.GET("/player", a.playerDetail)
	api.GET("/player-activity", a.playerActivity)
	api.GET("/users", a.users)
	api.POST("/logout", a.logout)

	adminOnly := func(c *gin.Context) {
		if c.GetString("role") != "admin" {
			c.AbortWithStatus(403)
			return
		}
		c.Next()
	}
	for _, group := range []*gin.RouterGroup{admin, api} {
		edit := group.Group("", adminOnly)
		edit.POST("/entry", a.save)
		edit.POST("/languages", a.addLanguage)
		edit.POST("/users", a.createUser)
		edit.POST("/users/status", a.setUserStatus)
	}
	return r
}
func limited(l *rate.Limiter) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !l.Allow() {
			c.AbortWithStatus(429)
			return
		}
		c.Next()
	}
}
