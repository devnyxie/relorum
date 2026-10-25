// Package redirect guards the return paths that round-trip through a third
// party (OAuth providers, the bank's consent screen) before the browser is
// sent back to them.
package redirect

import "strings"

// SafePath keeps p to this app's own pages, so a return path can't be
// turned into an open redirect. Anything else becomes "".
func SafePath(p string) string {
	if strings.HasPrefix(p, "/") && !strings.HasPrefix(p, "//") && !strings.Contains(p, "\\") {
		return p
	}
	return ""
}
