package main

import (
	"database/sql"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

func (a *app) cookie(c *gin.Context, name, value, path string, age int) {
	http.SetCookie(c.Writer, &http.Cookie{Name: name, Value: value, Path: path, MaxAge: age, HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteStrictMode})
}
func (a *app) authenticate(c *gin.Context) {
	raw, _ := c.Cookie("district17_session")
	if len(raw) == 64 {
		var role string
		err := a.db.QueryRowContext(c.Request.Context(), "SELECT u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>UTC_TIMESTAMP() AND u.enabled", digest(raw)).Scan(&role)
		if err == nil {
			c.Set("role", role)
			c.Next()
			return
		}
		if err != sql.ErrNoRows && failed(c, err) {
			return
		}
	}
	if c.Request.Method == "GET" && !isAdminAPI(c) {
		c.Redirect(303, "/admin/login")
		c.Abort()
	} else {
		c.AbortWithStatus(401)
	}
}

type credentials struct {
	Name     string `form:"name" json:"name"`
	Password string `form:"password" json:"password"`
}

func (a *app) login(c *gin.Context) {
	var input credentials
	if !bindAdminInput(c, &input) {
		return
	}
	name, password := input.Name, input.Password
	var id uint64
	var hash []byte
	err := a.db.QueryRowContext(c.Request.Context(), "SELECT id,password_hash FROM users WHERE name=? AND enabled", name).Scan(&id, &hash)
	if err != nil && err != sql.ErrNoRows {
		failed(c, err)
		return
	}
	if err == sql.ErrNoRows || len(password) > 72 || bcrypt.CompareHashAndPassword(hash, []byte(password)) != nil {
		c.String(http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	ctx := c.Request.Context()
	// Recheck the same hash on insert, so a concurrent rotation cannot revive a revoked credential.
	raw, key := token()
	res, err := a.db.ExecContext(ctx, "INSERT INTO sessions(token,user_id,expires) SELECT ?,id,UTC_TIMESTAMP()+INTERVAL 8 HOUR FROM users WHERE id=? AND password_hash=? AND enabled", key, id, hash)
	if failed(c, err) {
		return
	}
	n, err := res.RowsAffected()
	if failed(c, err) {
		return
	}
	if n != 1 {
		c.AbortWithStatus(401)
		return
	}
	if _, err = a.db.ExecContext(ctx, "DELETE FROM sessions WHERE expires<=UTC_TIMESTAMP()"); failed(c, err) {
		return
	}
	a.cookie(c, "district17_session", raw, "/admin", int((8 * time.Hour).Seconds()))
	adminWriteResult(c, "/admin/")
}
func (a *app) logout(c *gin.Context) {
	raw, _ := c.Cookie("district17_session")
	_, err := a.db.ExecContext(c.Request.Context(), "DELETE FROM sessions WHERE token=?", digest(raw))
	if failed(c, err) {
		return
	}
	a.cookie(c, "district17_session", "", "/admin", -1)
	adminWriteResult(c, "/admin/login")
}
