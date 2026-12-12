// The same service as apps/node, in Go with its standard library and one database driver.
package main

import (
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"strconv"

	_ "github.com/lib/pq"
)

type item struct {
	ID int    `json:"id"`
	V  string `json:"v"`
}

func must[T any](v T, err error) T {
	if err != nil {
		log.Fatal(err)
	}
	return v
}

func main() {
	db := must(sql.Open("postgres", "host=appdb user=postgres sslmode=disable"))
	db.SetMaxOpenConns(16)
	db.SetMaxIdleConns(16)
	read := must(db.Prepare("select id, v from kv where id = $1"))
	write := must(db.Prepare("update kv set v = $2 where id = $1"))

	http.HandleFunc("/ping", func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("{}")) })
	http.HandleFunc("/item", func(w http.ResponseWriter, r *http.Request) {
		id, _ := strconv.Atoi(r.URL.Query().Get("id"))
		var it item
		err := read.QueryRow(id).Scan(&it.ID, &it.V)
		if err == nil && r.Method == http.MethodPost {
			b := []byte(it.V)
			for i, j := 0, len(b)-1; i < j; i, j = i+1, j-1 {
				b[i], b[j] = b[j], b[i]
			}
			it.V = string(b)
			_, err = write.Exec(id, it.V)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(it)
	})
	log.Fatal(http.ListenAndServe(":8080", nil))
}
