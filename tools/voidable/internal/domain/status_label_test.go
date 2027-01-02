package domain

import (
	"strings"
	"testing"
)

// A word for a state needs a state.
func TestCheckStatusLabel(t *testing.T) {
	a := func(name, value string, syntax Syntax) AttrToken {
		return AttrToken{Name: name, Raw: name, Value: value, HasValue: true, Syntax: syntax, Line: 2, Col: 7}
	}
	dyn := func(tok AttrToken) AttrToken { tok.Dynamic, tok.Value = true, ""; return tok }
	avatar := &Element{Tag: "void-avatar", Attributes: []Attribute{attr("status", "'online' | 'away' | 'offline'", ""), attr("status-label", "string", "")}}
	dot := &Element{Tag: "void-status-dot", Attributes: []Attribute{attr("status", "'online' | 'away' | 'offline'", "offline"), attr("status-label", "string", "")}}
	other := &Element{Tag: "void-badge"}
	label := a("status-label", "working", SyntaxAttr)
	tests := []struct {
		name  string
		el    *Element
		attrs []AttrToken
		want  string
	}{
		{"an avatar without a status", avatar, []AttrToken{label}, "no effect without a status"},
		{"a dot without a status", dot, []AttrToken{label}, "drawn as offline"},
		{"an expression", avatar, []AttrToken{dyn(label)}, "no effect"},
		{"the property in JSX", avatar, []AttrToken{dyn(a("statusLabel", "", SyntaxAttr))}, "statusLabel on"},
		{"with a status", avatar, []AttrToken{label, a("status", "online", SyntaxAttr)}, ""},
		{"with a status that is an expression", avatar, []AttrToken{label, dyn(a("status", "", SyntaxBound))}, ""},
		{"with a status set as a property", dot, []AttrToken{label, dyn(a("status", "", SyntaxProperty))}, ""},
		{"with a spread", avatar, []AttrToken{label, a("{...props}", "", SyntaxSpread)}, ""},
		{"empty", avatar, []AttrToken{a("status-label", " ", SyntaxAttr)}, ""},
		{"a status alone", avatar, []AttrToken{a("status", "online", SyntaxAttr)}, ""},
		{"another component", other, []AttrToken{label}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f, got := checkStatusLabel(tt.el, Tag{Name: tt.el.Tag, Attrs: tt.attrs})
			if got != (tt.want != "") {
				t.Fatalf("finding = %v %+v, want %q", got, f, tt.want)
			}
			if got && (f.Rule != RuleAttributeConflict || f.Severity != SeverityWarning || f.Line != 2 || !strings.Contains(f.Message, tt.want)) {
				t.Errorf("finding = %+v, want %q", f, tt.want)
			}
		})
	}
	if _, got := checkStatusLabel(avatar, Tag{Name: "void-avatar", Mention: true, Attrs: []AttrToken{label}}); got {
		t.Error("a tag named in prose is reported")
	}
}
