package embedded

import (
	"context"
	"slices"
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
		"void-model-viewer":           "@voidable/model-viewer",
		"void-model-viewer-caption":   "@voidable/model-viewer",
		"void-model-viewer-actions":   "@voidable/model-viewer",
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

// TestAddonsDeclareTheirScriptAPI checks that the properties and events of an
// addon element reach the checker, which otherwise calls them unknown.
func TestAddonsDeclareTheirScriptAPI(t *testing.T) {
	sup, err := Source{}.Supplement(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range sup.Styled {
		if e.Tag != "void-a2ui-surface" {
			continue
		}
		for _, name := range []string{"payload", "renderers", "surfaceId"} {
			if _, ok := e.Property(name); !ok {
				t.Errorf("property %s is not declared", name)
			}
		}
		for _, name := range []string{"void-a2ui-message", "void-a2ui-submit", "void-a2ui-error"} {
			if _, ok := e.Event(name); !ok {
				t.Errorf("event %s is not declared", name)
			}
		}
		return
	}
	t.Error("void-a2ui-surface is missing from the supplement")
}

// TestThemeNames checks that the list of --void-* names the theme's build
// writes is embedded: `voidable check` calls every other name unknown.
func TestThemeNames(t *testing.T) {
	theme, err := Source{}.Theme(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range []string{"--void-radius", "--void-color-bg", "--void-stone-500", "--void-container-shadow", "--void-card-shadow", "--void-media-height"} {
		if !slices.Contains(theme.Names, n) {
			t.Errorf("%s is not in the names", n)
		}
	}
	if !slices.Contains(theme.RuntimeNames, "--void-slider-fill") {
		t.Error("--void-slider-fill is not in the runtime names")
	}
}
