package scan

import (
	"context"
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// A save bar that is shown on a page whose <html> has no data-void-save-bar: reported only where the source says so.
func TestCheckSaveBar(t *testing.T) {
	const bar = `<void-save-bar><p>1 unsaved change</p></void-save-bar>`
	tests := []struct {
		name string
		lang domain.Lang
		src  string
		want int
	}{
		{"whole page", domain.LangHTML, `<!doctype html><html lang="en"><body><main>` + bar + `</main></body></html>`, 1},
		{"with the attribute", domain.LangHTML, `<html lang="en" data-void-save-bar><body>` + bar + `</body></html>`, 0},
		{"a script of the page writes it", domain.LangHTML, `<html><body>` + bar + `<script>document.documentElement.toggleAttribute('data-void-save-bar', true)</script></body></html>`, 0},
		{"a script writes it through dataset", domain.LangHTML, `<html><body>` + bar + `<script>document.documentElement.dataset.voidSaveBar = ''</script></body></html>`, 0},
		{"a partial", domain.LangHTML, `<main>` + bar + `</main>`, 0},
		{"after the page", domain.LangHTML, `<html><body></body></html>` + bar, 0},
		{"hidden", domain.LangHTML, `<html><body><void-save-bar hidden></void-save-bar></body></html>`, 0},
		{"in a hidden shell", domain.LangHTML, `<html><body><void-shell hidden><main>` + bar + `</main></void-shell></body></html>`, 0},
		{"only its status", domain.LangHTML, `<html><body><void-save-bar-status role="status"></void-save-bar-status></body></html>`, 0},
		{"a comment", domain.LangHTML, `<html><body><!-- ` + bar + ` --></body></html>`, 0},
		{"erb layout", domain.LangERB, `<html lang="<%= I18n.locale %>"><body><%= yield %>` + bar + `</body></html>`, 1},
		{"erb attributes that are not known", domain.LangERB, `<html <%= html_attributes %>><body>` + bar + `</body></html>`, 0},
		{"vue v-show", domain.LangVue, `<html><body><void-save-bar v-show="dirty"></void-save-bar></body></html>`, 0},
		{"vue :hidden", domain.LangVue, `<html><body><void-save-bar :hidden="!dirty"></void-save-bar></body></html>`, 0},
		{"jsx layout", domain.LangJSX, `export default () => (<html lang="en"><body><main>` + bar + `</main></body></html>);`, 1},
		{"jsx in an expression", domain.LangJSX, `export default () => (<html lang="en"><body>{dirty && ` + bar + `}</body></html>);`, 0},
		{"jsx spread on html", domain.LangJSX, `export default () => (<html {...props}><body>` + bar + `</body></html>);`, 0},
		{"markdown, each fence by itself", domain.LangMarkdown, "```html\n<html><body></body></html>\n```\n\n```html\n" + bar + "\n```\n", 0},
		{"markdown, a whole page", domain.LangMarkdown, "```html\n<html><body>" + bar + "</body></html>\n```\n", 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tags, err := Scanner{}.Scan(context.Background(), []byte(tt.src), tt.lang)
			if err != nil {
				t.Fatal(err)
			}
			got := domain.CheckSaveBar("page", []byte(tt.src), tags)
			if len(got) != tt.want {
				t.Fatalf("findings = %+v, want %d", got, tt.want)
			}
			for _, f := range got {
				if f.Rule != domain.RuleMissingAttribute || f.Severity != domain.SeverityWarning || f.Attr != "data-void-save-bar" {
					t.Errorf("finding = %+v", f)
				}
			}
		})
	}
}
