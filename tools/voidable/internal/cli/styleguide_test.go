package cli

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

var repo = filepath.Join("..", "..", "..", "..")

func readRepo(t *testing.T, path ...string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(append([]string{repo}, path...)...))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func styleGuide(t *testing.T, svc *services) *domain.StyleGuide {
	t.Helper()
	lib, err := svc.library(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return &lib.Supplement().StyleGuide
}

// Each rule of style-guide.json is in the skill, in the llms.txt of the package
// and on the page of the docs, which draws every rule of the groups it names
// with the rule's two examples. All three say that the rules are advice.
// (`mise run build` writes dist/llms.txt.)
func TestStyleGuideRulesReachTheSkill(t *testing.T) {
	svc := &services{}
	sk, err := svc.skill(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	md, _ := sk.File("SKILL.md")
	texts := map[string]string{
		"SKILL.md": string(md.Content),
		"llms.txt": readRepo(t, "packages", "ui", "dist", "llms.txt"),
	}
	page := readRepo(t, "docs", "src", "content", "docs", "guides", "style-guide.mdx")
	advice := styleGuide(t, svc).Advice
	for name, text := range texts {
		if advice == "" || !strings.Contains(text, "\n"+advice+"\n") {
			t.Errorf("%s does not say that the rules are advice: %q", name, advice)
		}
	}
	if !strings.Contains(page, "These rules are advice, not limits.") {
		t.Error("the page does not say that the rules are advice")
	}
	seen := map[string]bool{}
	for _, g := range styleGuide(t, svc).Groups {
		if want := "## " + g.Title + "\n\n<StyleRules group=\"" + g.ID + "\" />"; !strings.Contains(page, want) {
			t.Errorf("the page lacks %q", want)
		}
		for _, r := range g.Rules {
			if seen[r.ID] || r.ID == "" || r.Rule == "" {
				t.Errorf("rule %q needs an ID of its own and a text", r.ID)
			}
			seen[r.ID] = true
			for name, text := range texts {
				if !strings.Contains(text, "- "+r.Text()+"\n") {
					t.Errorf("%s lacks the rule %s: %s", name, r.ID, r.Text())
				}
			}
			for _, kind := range []string{"do", "dont"} {
				if strings.TrimSpace(readRepo(t, "docs", "src", "data", "style-guide", r.ID+"."+kind+".html")) == "" {
					t.Errorf("rule %s has an empty %s example", r.ID, kind)
				}
			}
		}
	}
	if len(seen) == 0 {
		t.Fatal("the style guide has no rules")
	}
}

// Each design-check rule names a rule of the guide, finds that rule's "don't"
// example, and has nothing to say about any "do" example.
func TestDesignCheckRulesAreInTheStyleGuide(t *testing.T) {
	examples := filepath.Join(repo, "docs", "src", "data", "style-guide")
	guide := styleGuide(t, &services{})
	for _, r := range domain.DesignRules {
		style, ok := guide.Rule(r.Style)
		if !ok {
			t.Errorf("design-check rule %s names %q, which the style guide does not have", r.ID, r.Style)
			continue
		}
		out, err := run(t, "design-check", filepath.Join(examples, style.ID+".dont.html"))
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(out, "["+string(r.ID)+"]") || !strings.Contains(out, style.Text()) {
			t.Errorf("design-check does not report the \"don't\" example of %s:\n%s", style.ID, out)
		}
	}
	good, err := filepath.Glob(filepath.Join(examples, "*.do.html"))
	if err != nil || len(good) == 0 {
		t.Fatalf("no \"do\" examples: %v", err)
	}
	if out, err := run(t, append([]string{"design-check", "--strict"}, good...)...); err != nil {
		t.Errorf("design-check reports a \"do\" example: %v\n%s", err, out)
	}
}
