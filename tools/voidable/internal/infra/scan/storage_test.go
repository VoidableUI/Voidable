package scan

import (
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// Code that keeps something in the browser is pointed out, as a warning.
func TestCheckBrowserStorage(t *testing.T) {
	for _, tc := range []struct {
		name string
		lang domain.Lang
		src  string
		want string // the API named, empty for no finding
		line int
	}{
		{"a script of a page", domain.LangHTML, "<html>\n<script>\n  localStorage.setItem('theme', 'dark');\n</script>", "localStorage", 3},
		{"erb", domain.LangERB, `<script>sessionStorage.getItem("a")</script>`, "sessionStorage", 1},
		{"jsx", domain.LangJSX, `const [w] = useState(() => localStorage.getItem('w'));`, "localStorage", 1},
		{"a script file", domain.LangLit, `indexedDB.open('a')`, "indexedDB", 1},
		{"cookie", domain.LangVue, `<script>document.cookie = 'a=b'</script>`, "document.cookie", 1},
		{"cache storage", domain.LangLit, `await caches.open('v1')`, "caches.open", 1},
		{"service worker", domain.LangLit, `navigator.serviceWorker.register('/sw.js')`, "serviceWorker.register", 1},
		{"once for a line", domain.LangLit, `localStorage.a = localStorage.b`, "localStorage", 1},
		{"a comment", domain.LangLit, "// localStorage is not used", "", 0},
		{"the word", domain.LangHTML, "<p>The browser caches. Open the page again, or clear its storage.</p>", "", 0},
		{"prose", domain.LangMarkdown, "Do not use `localStorage`.", "", 0},
		{"css", domain.LangCSS, ".localStorage { color: red }", "", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := domain.CheckBrowserStorage("f", []byte(tc.src), tc.lang)
			if tc.want == "" {
				if len(got) != 0 {
					t.Fatalf("findings: %+v", got)
				}
				return
			}
			if len(got) != 1 {
				t.Fatalf("want one finding, got %+v", got)
			}
			f := got[0]
			if f.Rule != domain.RuleBrowserStorage || f.Severity != domain.SeverityWarning || f.Attr != tc.want || f.Line != tc.line {
				t.Errorf("got %+v", f)
			}
		})
	}
}
