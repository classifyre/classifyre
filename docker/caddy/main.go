// Caddy as its own project builds it (cmd/caddy/main.go), compiled here so that
// a fix in Go or in a library reaches the all-in-one image without waiting for
// Caddy's next release. The versions are in go.mod.
package main

import (
	caddycmd "github.com/caddyserver/caddy/v2/cmd"

	_ "github.com/caddyserver/caddy/v2/modules/standard"
)

func main() {
	caddycmd.Main()
}
