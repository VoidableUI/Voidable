package cli

import (
	"context"
	"encoding/json"
	"regexp"
	"strings"
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
	"github.com/VoidableUI/Voidable/tools/voidable/internal/infra/embedded"
)

func TestRefComponentTokens(t *testing.T) {
	tests := []struct {
		tag  string
		want string
	}{
		{"void-card", " --void-card-shadow =var(--void-container-shadow) # Shadow of the default card.\n"},
		// A pattern, which is not in the manifest.
		{"void-page", "component tokens (CSS custom properties; set on :root, an ancestor or the element):\n --void-page-"},
		{"void-card-title", "component tokens: none of its own; see <void-card>\n"},
		{"void-spinner", "component tokens: none; the knobs and role tokens style it (`voidable ref theming`)\n"},
	}
	for _, tt := range tests {
		t.Run(tt.tag, func(t *testing.T) {
			out, err := run(t, "ref", tt.tag)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(out, tt.want) {
				t.Errorf("ref %s misses %q:\n%s", tt.tag, tt.want, out)
			}
		})
	}
	out, err := run(t, "ref", "void-card", "--format", "markdown")
	if err != nil {
		t.Fatal(err)
	}
	if want := "| `--void-card-shadow` | `var(--void-container-shadow)` | Shadow of the default card. |"; !strings.Contains(out, want) {
		t.Errorf("markdown misses %q", want)
	}
}

// TestTokenDescriptionTagsAreCode: Markdown drops a bare <void-x> as HTML.
func TestTokenDescriptionTagsAreCode(t *testing.T) {
	out, err := run(t, "ref", "void-lightbox", "--format", "markdown")
	if err != nil {
		t.Fatal(err)
	}
	if want := "| Corner radius of the content of a `<void-lightbox>` in the lightbox. |"; !strings.Contains(out, want) {
		t.Errorf("misses %q", want)
	}
}

// TestEveryComponentTokenIsShown fails when the theme has tokens for a name
// that is no element, which no `ref` would then print.
func TestEveryComponentTokenIsShown(t *testing.T) {
	out, err := run(t, "ref", "--all", "--format", "json")
	if err != nil {
		t.Fatal(err)
	}
	var refs []domain.Reference
	if err := json.Unmarshal([]byte(out), &refs); err != nil {
		t.Fatal(err)
	}
	shown := map[string]bool{}
	for _, r := range refs {
		if r.ComponentTokens == nil {
			t.Errorf("%s: componentTokens is null, want a list", r.Tag)
		}
		for _, x := range r.ComponentTokens {
			shown[x.Name] = true
			if x.Default == "" || x.Description == "" {
				t.Errorf("%s: %s has no default or description", r.Tag, x.Name)
			}
		}
	}
	theme := embeddedTheme(t)
	n := 0
	for component, tokens := range theme.Tokens {
		for _, x := range tokens {
			n++
			if !shown[x.Name] {
				t.Errorf("%s of %s is on no element", x.Name, component)
			}
		}
	}
	if n < 100 || n != len(shown) {
		t.Errorf("%d tokens in the theme, %d shown", n, len(shown))
	}
}

func TestRefTheming(t *testing.T) {
	theme := embeddedTheme(t)
	if len(theme.Guide) != 3 || len(theme.Knobs) < 10 || len(theme.Roles) != 6 || len(theme.Themes) < 8 || len(theme.Skins) < 2 {
		t.Fatalf("incomplete theme data: %d steps, %d knobs, %d roles, %d themes, %d skins",
			len(theme.Guide), len(theme.Knobs), len(theme.Roles), len(theme.Themes), len(theme.Skins))
	}
	for _, format := range []string{"text", "markdown", "json"} {
		t.Run(format, func(t *testing.T) {
			out, err := run(t, "ref", "theming", "--format", format)
			if err != nil {
				t.Fatal(err)
			}
			has := func(s string) {
				t.Helper()
				if !strings.Contains(out, s) {
					t.Errorf("misses %q", s)
				}
			}
			for _, s := range theme.Guide {
				has(s.Title)
			}
			for _, k := range theme.Knobs {
				has(k.Name)
			}
			for _, r := range theme.Roles {
				if len(r.Tokens) == 0 {
					t.Errorf("role %s has no tokens", r.Name)
				}
				for _, x := range r.Tokens {
					has(x.Name)
				}
			}
			for _, s := range append(theme.Themes, theme.Skins...) {
				if s.Description == "" {
					t.Errorf("%s has no description", s.Name)
				}
				has(s.Name)
			}
		})
	}
	out, err := run(t, "ref", "theming")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{" --void-accent-hue =250 (0 to 360) # ", " --void-radius =4px (0 to 20px) # ", "  --void-rule =1px solid var(--void-color-border)\n"} {
		if !strings.Contains(out, want) {
			t.Errorf("misses %q", want)
		}
	}
}

// TestThemingGuideExamples keeps the guide's examples to the rules it states:
// step 1 sets knobs only, a skin sets no knob, and the markup passes check.
func TestThemingGuideExamples(t *testing.T) {
	theme := embeddedTheme(t)
	knobs := map[string]bool{}
	for _, k := range theme.Knobs {
		knobs[k.Name] = true
	}
	assigned := regexp.MustCompile(`(--void-[a-z0-9-]+):`)
	for i, step := range theme.Guide[:2] {
		names := assigned.FindAllStringSubmatch(step.Code, -1)
		if len(names) == 0 {
			t.Errorf("step %d assigns nothing", i+1)
		}
		for _, m := range names {
			if knobs[m[1]] != (i == 0) {
				t.Errorf("step %d assigns %s", i+1, m[1])
			}
		}
	}
	svc := &services{}
	c, err := svc.checker(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	findings, err := c.Check(context.Background(), "guide.html", []byte(theme.Guide[2].Code), domain.LangHTML)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range findings {
		t.Errorf("step 3: %v", f)
	}
}

func embeddedTheme(t *testing.T) *domain.Theme {
	t.Helper()
	theme, err := embedded.Source{}.Theme(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return theme
}
