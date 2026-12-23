package domain

import "testing"

// TestCheckStylesheet covers what the fixtures in internal/cli do not: names that
// belong to others, and values that need following.
func TestCheckStylesheet(t *testing.T) {
	x := newTokenIndex(&Theme{
		Knobs:        []Knob{{Name: "--void-radius"}},
		Tokens:       map[string][]ComponentToken{"tip": {{Name: "--void-tip-surface"}, {Name: "--void-tip-ink", Default: "var(--void-item-ink)"}}},
		Names:        []string{"--void-app-detail-width"},
		RuntimeNames: []string{"--void-tip-offset"},
	})
	c := &Checker{tokens: x}
	rule := func(selector string, decls ...StyleDecl) Stylesheet {
		return Stylesheet{Rules: []StyleRule{{Selector: selector, Decls: decls}}}
	}
	tests := []struct {
		name  string
		sheet Stylesheet
		want  []Rule
	}{
		{"application property", rule(":root", StyleDecl{Name: "--void-app-width"}), nil},
		{"typo of a theme property with the prefix", rule(":root", StyleDecl{Name: "--void-app-detail-widht"}), []Rule{RuleUnknownToken}},
		{"application property in a skin", rule(`[data-void-skin="a"]`, StyleDecl{Name: "--void-app-width"}), []Rule{RuleUnknownToken}},
		{"set by a component", rule(":root", StyleDecl{Name: "--void-tip-offset"}), nil},
		{"dynamic name", rule(":root", StyleDecl{Name: "--void-\x00", Dynamic: true}), nil},
		{"surface without ink", rule(`[data-void-skin="a"]`, StyleDecl{Name: "--void-tip-surface", Value: "red"}), []Rule{RuleSkinInk}},
		{"ink through its default", rule(`[data-void-skin="a"]`, StyleDecl{Name: "--void-tip-surface", Value: "red"}, StyleDecl{Name: "--void-item-ink", Value: "white"}), []Rule{RuleUnknownToken}},
		{"a cycle of working values ends", rule(`[data-void-skin="a"]`, StyleDecl{Name: "--void-tip-surface", Value: "var(--_a)"}, StyleDecl{Name: "--_a", Value: "var(--_a)"}), []Rule{RuleSkinInk}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := c.CheckStylesheet("a.css", tt.sheet)
			if len(got) != len(tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
			for i := range got {
				if got[i].Rule != tt.want[i] {
					t.Errorf("got %v, want %v", got[i].Rule, tt.want[i])
				}
			}
		})
	}
}
