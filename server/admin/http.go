package main

import (
	"embed"
	"html/template"
	"log"
	"net/http"
	"net/url"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"
)

//go:embed templates/*.html
var views embed.FS

//go:embed style.css
var styles []byte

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
func (a *app) routes() *gin.Engine {
	r := gin.New()
	r.Use(gin.Recovery())
	r.SetTrustedProxies(nil)
	r.SetHTMLTemplate(template.Must(template.New("").Funcs(template.FuncMap{"entryURL": entryURL}).ParseFS(views, "templates/*.html")))
	r.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Content-Security-Policy", "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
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
	r.GET("/admin/style.css", func(c *gin.Context) { c.Data(200, "text/css; charset=utf-8", styles) })
	r.GET("/admin/login", func(c *gin.Context) { c.HTML(200, "login", nil) })
	r.POST("/admin/login", limited(rate.NewLimiter(2, 12)), a.login)
	admin := r.Group("/admin", a.authenticate)
	admin.GET("/", a.list)
	admin.GET("/entry", a.entry)
	admin.GET("/players", a.players)
	admin.GET("/users", a.users)
	admin.POST("/logout", a.logout)
	edit := admin.Group("", func(c *gin.Context) {
		if c.GetString("role") != "admin" {
			c.AbortWithStatus(403)
			return
		}
		c.Next()
	})
	edit.POST("/entry", a.save)
	edit.POST("/languages", a.addLanguage)
	edit.POST("/users", a.createUser)
	edit.POST("/users/status", a.setUserStatus)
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
