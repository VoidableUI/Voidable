package domain

import "testing"

// Typed text has no place in a select-only combobox.
func TestCheckSelectOnly(t *testing.T) {
	a := func(name string) AttrToken {
		return AttrToken{Name: name, Raw: name, Syntax: SyntaxAttr, Line: 2, Col: 7}
	}
	off := a("select-only")
	off.Value, off.HasValue = "false", true
	dyn := a("manual")
	dyn.Dynamic = true
	tests := []struct {
		name  string
		tag   string
		attrs []AttrToken
		want  []string
	}{
		{"alone", "void-combobox", []AttrToken{a("select-only"), a("clearable")}, nil},
		{"with allow-custom", "void-combobox", []AttrToken{a("allow-custom"), a("select-only")}, []string{"allow-custom"}},
		{"with both", "void-combobox", []AttrToken{a("select-only"), a("manual"), a("allow-custom")}, []string{"manual", "allow-custom"}},
		{"without select-only", "void-combobox", []AttrToken{a("manual"), a("allow-custom")}, nil},
		{"select-only is off", "void-combobox", []AttrToken{off, a("manual")}, nil},
		{"an expression", "void-combobox", []AttrToken{a("select-only"), dyn}, nil},
		{"another component", "void-emoji-picker", []AttrToken{a("select-only"), a("manual")}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := checkSelectOnly(Tag{Name: tt.tag, Attrs: tt.attrs})
			if len(got) != len(tt.want) {
				t.Fatalf("findings = %+v, want %v", got, tt.want)
			}
			for i, f := range got {
				if f.Attr != tt.want[i] || f.Rule != RuleAttributeConflict || f.Severity != SeverityWarning || f.Line != 2 {
					t.Errorf("finding = %+v, want %s", f, tt.want[i])
				}
			}
		})
	}
}
