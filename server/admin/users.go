package main

import (
	"github.com/gin-gonic/gin"
	"regexp"
	"strconv"
)

var username = regexp.MustCompile(`^[a-zA-Z0-9_.-]{2,48}$`)

type userRow struct {
	ID         uint64
	Name, Role string
	Enabled    bool
}

func (a *app) users(c *gin.Context) {
	rows, err := a.db.QueryContext(c.Request.Context(), "SELECT id,name,role,enabled FROM users ORDER BY id")
	if failed(c, err) {
		return
	}
	defer rows.Close()
	var users []userRow
	for rows.Next() {
		var u userRow
		if failed(c, rows.Scan(&u.ID, &u.Name, &u.Role, &u.Enabled)) {
			return
		}
		users = append(users, u)
	}
	if failed(c, rows.Err()) {
		return
	}
	c.HTML(200, "users", gin.H{"Edit": c.GetString("role") == "admin", "Users": users})
}
func (a *app) createUser(c *gin.Context) {
	name := c.PostForm("name")
	if !username.MatchString(name) {
		c.String(400, "用户名须为 2–48 位字母、数字、点、下划线或短横线。")
		return
	}
	hash, err := newHash(c.PostForm("password"))
	if err != nil {
		c.String(400, "密码须为 12–72 个 UTF-8 字节。")
		return
	}
	_, err = a.db.ExecContext(c.Request.Context(), "INSERT INTO users(name,password_hash,role) VALUES (?,?,'viewer')", name, hash)
	if duplicate(err) {
		c.String(409, "用户名已存在")
		return
	}
	if !failed(c, err) {
		c.Redirect(303, "/admin/users")
	}
}
func (a *app) setUserStatus(c *gin.Context) {
	id, err := strconv.ParseUint(c.PostForm("id"), 10, 64)
	status := c.PostForm("enabled")
	if err != nil || id == 0 || (status != "0" && status != "1") {
		c.String(400, "账号或启用状态无效")
		return
	}
	tx, err := a.db.BeginTx(c.Request.Context(), nil)
	if failed(c, err) {
		return
	}
	defer tx.Rollback()
	enabled := status == "1"
	result, err := tx.Exec("UPDATE users SET enabled=? WHERE id=? AND role='viewer'", enabled, id)
	if failed(c, err) {
		return
	}
	n, err := result.RowsAffected()
	if failed(c, err) {
		return
	}
	if n != 1 {
		c.String(409, "账号受保护或已更新")
		return
	}
	if !enabled {
		_, err = tx.Exec("DELETE FROM sessions WHERE user_id=?", id)
		if failed(c, err) {
			return
		}
	}
	if !failed(c, tx.Commit()) {
		c.Redirect(303, "/admin/users")
	}
}
