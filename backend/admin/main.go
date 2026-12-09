package main

import (
	"bufio"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	"golang.org/x/crypto/bcrypt"
)

//go:embed schema.sql
var schema string

type app struct {
	db      *sql.DB
	catalog catalog
	origin  string
	secure  bool
	web     fs.FS
}

func secret(name string) (string, error) {
	if path := os.Getenv(name + "_FILE"); path != "" {
		data, err := os.ReadFile(path)
		return strings.TrimRight(string(data), "\r\n"), err
	}
	return os.Getenv(name), nil
}

func newHash(password string) ([]byte, error) {
	if len(password) < 12 || len(password) > 72 {
		return nil, errors.New("password must contain 12 to 72 UTF-8 bytes")
	}
	return bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
}

func openDatabase() (*sql.DB, error) {
	pass, err := secret("MYSQL_PASSWORD")
	if err != nil {
		return nil, err
	}
	cfg := mysql.NewConfig()
	cfg.User = os.Getenv("MYSQL_USER")
	cfg.Passwd = pass
	cfg.DBName = os.Getenv("MYSQL_DATABASE")
	cfg.Net = "tcp"
	cfg.Addr = os.Getenv("MYSQL_ADDRESS")
	cfg.ParseTime = true
	cfg.Params = map[string]string{"time_zone": "'+00:00'"}
	cfg.Timeout = 4 * time.Second
	cfg.ReadTimeout = 5 * time.Second
	cfg.WriteTimeout = 5 * time.Second
	conn, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, err
	}
	db := sql.OpenDB(conn)
	db.SetMaxOpenConns(16)
	db.SetConnMaxLifetime(5 * time.Minute)
	return db, nil
}

func initialize(db *sql.DB) error {
	for _, stmt := range strings.Split(schema, ";") {
		if strings.TrimSpace(stmt) != "" {
			if _, err := db.Exec(stmt); err != nil {
				return err
			}
		}
	}
	if _, err := db.Exec("INSERT IGNORE INTO languages(code,label) VALUES ('zh-Hans','简体中文'),('en','English')"); err != nil {
		return err
	}
	var exists bool
	if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM users WHERE name='admin' AND role='admin')").Scan(&exists); err != nil || exists {
		return err
	}
	password, err := secret("ADMIN_INITIAL_PASSWORD")
	if err != nil {
		return err
	}
	hash, err := newHash(password)
	if err != nil {
		return fmt.Errorf("bootstrap admin: %w", err)
	}
	_, err = db.Exec("INSERT INTO users(name,password_hash,role) VALUES ('admin',?,'admin')", hash)
	return err
}

func rotate(db *sql.DB, password string) error {
	hash, err := newHash(password)
	if err != nil {
		return err
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := tx.Exec("UPDATE users SET password_hash=? WHERE role='admin' AND name='admin'", hash)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil || n != 1 {
		return errors.New("admin account missing")
	}
	if _, err = tx.Exec("DELETE s FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.role='admin'"); err != nil {
		return err
	}
	return tx.Commit()
}

func token() (string, []byte) {
	var bytes [32]byte
	rand.Read(bytes[:])
	raw := hex.EncodeToString(bytes[:])
	return raw, digest(raw)
}
func digest(raw string) []byte { sum := sha256.Sum256([]byte(raw)); return sum[:] }

func run() error {
	if len(os.Args) == 2 && os.Args[1] == "health" {
		client := http.Client{Timeout: 3 * time.Second}
		res, err := client.Get("http://127.0.0.1:4180/api/content")
		if err != nil {
			return err
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			return errors.New("catalog unavailable")
		}
		return nil
	}
	db, err := openDatabase()
	if err != nil {
		return err
	}
	defer db.Close()
	if len(os.Args) > 1 {
		if len(os.Args) != 2 || os.Args[1] != "rotate-admin" {
			return errors.New("unknown command")
		}
		scanner := bufio.NewScanner(os.Stdin)
		if !scanner.Scan() {
			return errors.New("supply new password on stdin")
		}
		return rotate(db, scanner.Text())
	}
	origin := os.Getenv("PUBLIC_ORIGIN")
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || u.User != nil || origin != u.Scheme+"://"+u.Host || (u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1"))) {
		return errors.New("set PUBLIC_ORIGIN to the exact HTTPS origin (HTTP loopback permitted for development)")
	}
	contents, err := readCatalog(os.Getenv("CONTENT_CATALOG"))
	if err != nil {
		return err
	}
	webRoot := os.Getenv("ADMIN_WEB_ROOT")
	if webRoot == "" {
		webRoot = "../../frontend/admin/dist"
	}
	web := os.DirFS(webRoot)
	if _, err = fs.Stat(web, "index.html"); err != nil {
		return fmt.Errorf("admin web build: %w", err)
	}
	if err = initialize(db); err != nil {
		return err
	}
	a := app{db: db, catalog: contents, origin: origin, secure: u.Scheme == "https", web: web}
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:4180"
	}
	srv := http.Server{Addr: addr, Handler: a.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 12 * time.Second, IdleTimeout: 45 * time.Second}
	return srv.ListenAndServe()
}
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
