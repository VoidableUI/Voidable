package install

import (
	"bytes"
	"context"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

type bundle struct{ fs.FS }

func (b bundle) Assets(context.Context) (fs.FS, error) { return b.FS, nil }

// The typefaces are offered, and written and linked only with --fonts.
func TestFontsAreOptional(t *testing.T) {
	src := bundle{fstest.MapFS{
		"importmap.json":                {Data: []byte(`{"imports":{"lit":"./lit/index.js"}}`)},
		"theme/void.min.css":            {Data: []byte("a{}")},
		"theme/fonts.min.css":           {Data: []byte("b{}")},
		"theme/fonts/inter.woff2":       {Data: []byte("font")},
		"theme/fonts/LICENSE-Inter.txt": {Data: []byte("OFL")},
	}}
	for _, fonts := range []bool{false, true} {
		dir := t.TempDir()
		args := []string{"--dir", dir}
		if fonts {
			args = append(args, "--fonts")
		}
		var out bytes.Buffer
		cmd := NewCmd(src)
		cmd.SetArgs(args)
		cmd.SetOut(&out)
		if err := cmd.Execute(); err != nil {
			t.Fatal(err)
		}
		for _, f := range []string{"theme/fonts.min.css", "theme/fonts/inter.woff2", "theme/fonts/LICENSE-Inter.txt"} {
			if _, err := os.Stat(filepath.Join(dir, f)); (err == nil) != fonts {
				t.Errorf("fonts=%v: %s written: %v", fonts, f, err == nil)
			}
		}
		if got := strings.Contains(out.String(), `href="/vendor/voidable/theme/fonts.min.css"`); got != fonts {
			t.Errorf("fonts=%v: stylesheet linked: %v", fonts, got)
		}
		if got := strings.Contains(out.String(), "--fonts"); got == fonts {
			t.Errorf("fonts=%v: the flag is offered: %v", fonts, got)
		}
	}
}
