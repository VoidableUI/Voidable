package embedded

import (
	"context"
	"testing"
)

// TestAddonsNameTheirPackage checks that each addon element in rules.json
// carries the module it declares (an opt-in package, not @voidable/theme or
// @voidable/ui) and is neither CSS-only nor counted as registered by the core.
func TestAddonsNameTheirPackage(t *testing.T) {
	sup, err := Source{}.Supplement(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"void-mermaid":                "@voidable/mermaid",
		"void-mermaid-source-trigger": "@voidable/mermaid",
		"void-mermaid-copy":           "@voidable/mermaid",
		"void-a2ui-surface":           "@voidable/a2ui",
	}
	for _, e := range sup.Styled {
		mod, ok := want[e.Tag]
		if !ok {
			if e.Addon {
				t.Errorf("%s is an addon this test does not know: add it here", e.Tag)
			}
			continue
		}
		delete(want, e.Tag)
		if !e.Addon || e.CSSOnly {
			t.Errorf("%s: Addon=%v CSSOnly=%v, want an addon that is not CSS-only", e.Tag, e.Addon, e.CSSOnly)
		}
		if e.Module != mod {
			t.Errorf("%s: module %q, want %q", e.Tag, e.Module, mod)
		}
	}
	for tag := range want {
		t.Errorf("%s is missing from the supplement", tag)
	}
}
