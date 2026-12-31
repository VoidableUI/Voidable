package domain

import (
	"strings"
	"testing"
)

// `variant="inverse"` on a button: a colour does nothing there, and the names people guess lead to it.
func TestCheckInverseButton(t *testing.T) {
	a := func(name, value string) AttrToken {
		return AttrToken{Name: name, Raw: name, Value: value, HasValue: true, Syntax: SyntaxAttr, Line: 2, Col: 7}
	}
	dyn := func(tok AttrToken) AttrToken { tok.Dynamic = true; return tok }
	el := &Element{Tag: "void-button", Attributes: []Attribute{
		attr("variant", "'outline' | 'filled' | 'inverse' | 'ghost'", "outline"),
		attr("color", "'default' | 'error'", "default"),
	}}
	tests := []struct {
		name  string
		attrs []AttrToken
		want  bool
	}{
		{"a colour", []AttrToken{a("variant", "inverse"), a("color", "error")}, true},
		{"a colour, written first", []AttrToken{a("color", "error"), a("variant", "inverse")}, true},
		{"the default colour", []AttrToken{a("variant", "inverse"), a("color", "default")}, false},
		{"no colour", []AttrToken{a("variant", "inverse")}, false},
		{"another variant", []AttrToken{a("variant", "filled"), a("color", "error")}, false},
		{"an invalid colour is reported as one", []AttrToken{a("variant", "inverse"), a("color", "pink")}, false},
		{"an expression", []AttrToken{a("variant", "inverse"), dyn(a("color", "{c}"))}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f, got := checkInverseColor(el, Tag{Name: "void-button", Attrs: tt.attrs})
			if got != tt.want {
				t.Fatalf("finding = %v, want %v", got, tt.want)
			}
			if got && (f.Rule != RuleAttributeConflict || f.Severity != SeverityWarning || f.Attr != "color" || f.Line != 2 || !strings.Contains(f.Message, "no effect")) {
				t.Errorf("finding = %+v", f)
			}
		})
	}
	for _, word := range []string{"inverted", "contrast", "neutral", "white"} {
		if got := valueWord(word, []string{"outline", "filled", "inverse", "ghost"}); got != "inverse" {
			t.Errorf("valueWord(%q) = %q, want inverse", word, got)
		}
		if got := valueWord(word, []string{"outline", "filled"}); got != "" {
			t.Errorf("valueWord(%q) without inverse = %q, want none", word, got)
		}
	}
	if got := valueWord("primary", []string{"outline", ""}); got != "" {
		t.Errorf("valueWord of an unknown word = %q, want none", got)
	}
}
