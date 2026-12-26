package embedded

import (
	"context"
	"strings"
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
	"github.com/VoidableUI/Voidable/tools/voidable/internal/infra/scan"
)

// TestEveryComponentHasAnExample checks that each registered element has a
// hand-written supplement snippet (the docs site and `voidable gen snippet`
// show it), and that the checker accepts every one of them.
func TestEveryComponentHasAnExample(t *testing.T) {
	ctx := context.Background()
	lib, err := domain.NewLibrary(ctx, Source{}, Source{}, Source{}, scan.Fragments{})
	if err != nil {
		t.Fatal(err)
	}
	checker := domain.NewChecker(lib, scan.Scanner{}, scan.Scanner{})
	for _, tag := range lib.Catalog().Registered().Tags() {
		html, ok := lib.Supplement().Snippets[tag]
		if !ok {
			t.Errorf("%s has no snippet: add supplement/snippets/%s.html", tag, tag)
			continue
		}
		findings, err := checker.Check(ctx, tag+".html", []byte(html), domain.LangHTML)
		if err != nil {
			t.Errorf("%s: %v", tag, err)
		}
		for _, f := range findings {
			t.Errorf("%s snippet: %v", tag, f)
		}
	}
}

// TestSnippetsKeepTheirWhiteSpace checks that the renderer adds no white space
// to text and takes none from it, in every language: inside a line of code it
// is content, and JSX drops a line break between a word and an element.
func TestSnippetsKeepTheirWhiteSpace(t *testing.T) {
	ctx := context.Background()
	lib, err := domain.NewLibrary(ctx, Source{}, Source{}, Source{}, scan.Fragments{})
	if err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct{ tag, want string }{
		{"void-diff", `>timeout: <del>30</del></`},
		{"void-code", "<pre><code>\n    <"},
		{"void-code", `>  "Hello, " + name</`},
		{"void-code", "\n  </code></pre>\n"},
		{"void-image", `>Ada Lovelace <time datetime="2026-12-14T10:42:00Z">10:42</time></`},
	} {
		for _, lang := range domain.SnippetLangs {
			sn, err := lib.Snippet(ctx, tt.tag, lang)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(sn.Code, tt.want) {
				t.Errorf("%s in %s: missing %q in\n%s", tt.tag, lang, tt.want, sn.Code)
			}
		}
	}
}
