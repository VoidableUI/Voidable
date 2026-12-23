package domain

// ThemingTopic is the `ref` argument that prints the theming overview.
const ThemingTopic = "theming"

// Theme is what @voidable/theme offers to restyle with. Everything but the
// guide and the role descriptions is read from the theme's build.
type Theme struct {
	Guide  []ThemeStep  `json:"guide"`
	Knobs  []Knob       `json:"knobs"`
	Roles  []Role       `json:"roles"`
	Themes []NamedStyle `json:"themes"`
	Skins  []NamedStyle `json:"skins"`
	// Tokens maps a component (its tag without void-) to its tokens.
	Tokens map[string][]ComponentToken `json:"-"`
	// Names is every --void-* property an application may set, of every tier.
	Names []string `json:"-"`
	// RuntimeNames are the --void-* properties components set from JavaScript.
	RuntimeNames []string `json:"-"`
}

// ThemeStep is one step of the guide: what to reach for, and an example.
type ThemeStep struct {
	Title string `json:"title"`
	Text  string `json:"text"`
	Lang  string `json:"lang"`
	Code  string `json:"code"`
}

// Knob is one input a theme sets. Min and Max are nil for a font family.
type Knob struct {
	Name        string   `json:"name"`
	Default     string   `json:"default"`
	Min         *float64 `json:"min,omitempty"`
	Max         *float64 `json:"max,omitempty"`
	Unit        string   `json:"unit,omitempty"`
	Description string   `json:"description"`
}

// Role is a kind of component and the tokens it is drawn with.
type Role struct {
	Name        string      `json:"name"`
	Description string      `json:"description"`
	Tokens      []RoleToken `json:"tokens"`
}

// RoleToken is one role token and its default.
type RoleToken struct {
	Name    string `json:"name"`
	Default string `json:"default"`
}

// NamedStyle is a shipped theme or skin.
type NamedStyle struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

// ComponentToken is one override point of a component.
type ComponentToken struct {
	Name        string `json:"name"`
	Default     string `json:"default"`
	Description string `json:"description"`
}

// partOwners maps every part tag to the component or part it belongs to.
func partOwners(cat *Catalog) map[string]string {
	owners := map[string]string{}
	var walk func(owner string, ps *Parts)
	walk = func(owner string, ps *Parts) {
		if ps == nil {
			return
		}
		for _, x := range ps.Parts {
			if _, seen := owners[x.Tag]; seen {
				continue
			}
			owners[x.Tag] = owner
			walk(x.Tag, x.Own)
		}
	}
	for i := range cat.Elements {
		if e := &cat.Elements[i]; e.PartOf == "" {
			walk(e.Tag, e.Parts)
		}
	}
	return owners
}

// componentTokens returns the tokens of tag, or none and the closest
// component around it that has some.
func (l *Library) componentTokens(tag string) (own []ComponentToken, on string) {
	if own = l.theme.tokensOf(tag); len(own) > 0 {
		return own, ""
	}
	for o := l.owners[tag]; o != "" && o != tag; o = l.owners[o] {
		if len(l.theme.tokensOf(o)) > 0 {
			return []ComponentToken{}, o
		}
	}
	return []ComponentToken{}, ""
}

func (t *Theme) tokensOf(tag string) []ComponentToken {
	if len(tag) <= len("void-") {
		return nil
	}
	return t.Tokens[tag[len("void-"):]]
}
