package embedded

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

type tokensFile struct {
	Grammar struct {
		Roles []string `json:"roles"`
	} `json:"grammar"`
	Roles []struct {
		domain.RoleToken
		Role string `json:"role"`
	} `json:"roles"`
	Components map[string][]domain.ComponentToken `json:"components"`
}

type knobsFile struct {
	Knobs             []domain.Knob     `json:"knobs"`
	ThemeDescriptions map[string]string `json:"themeDescriptions"`
	Skins             []struct {
		ID          string `json:"id"`
		Description string `json:"description"`
	} `json:"skins"`
}

type namesFile struct {
	Tokens  []string `json:"tokens"`
	Runtime []string `json:"runtime"`
}

type themingFile struct {
	Guide []domain.ThemeStep `json:"guide"`
	Roles map[string]string  `json:"roles"`
}

// Theme joins @voidable/theme's component-tokens.json, knobs.json and the list
// of every --void-* name (packages/theme/scripts/token-names.mjs) with the tokens
// of the add-on packages (packages/theme/scripts/addon-tokens.mjs) and the guide in supplement/theming.json.
func (Source) Theme(_ context.Context) (*domain.Theme, error) {
	var tokens, addons tokensFile
	var knobs knobsFile
	var names namesFile
	var guide themingFile
	for _, f := range []struct {
		read func(string) ([]byte, error)
		path string
		into any
	}{
		{manifestFS.ReadFile, "data/manifest/component-tokens.json", &tokens},
		{manifestFS.ReadFile, "data/manifest/addon-tokens.json", &addons},
		{manifestFS.ReadFile, "data/manifest/knobs.json", &knobs},
		{manifestFS.ReadFile, "data/manifest/token-names.json", &names},
		{supplementFS.ReadFile, "data/supplement/theming.json", &guide},
	} {
		raw, err := f.read(f.path)
		if err != nil {
			return nil, fmt.Errorf("read theme data: %w", err)
		}
		if err := json.Unmarshal(raw, f.into); err != nil {
			return nil, fmt.Errorf("decode %s: %w", f.path, err)
		}
	}

	for name, list := range addons.Components {
		if _, ok := tokens.Components[name]; ok {
			return nil, fmt.Errorf("decode theme data: the theme and an add-on package both have tokens for void-%s", name)
		}
		tokens.Components[name] = list
	}

	t := &domain.Theme{Guide: guide.Guide, Knobs: knobs.Knobs, Tokens: tokens.Components, Names: names.Tokens, RuntimeNames: names.Runtime}
	for _, name := range tokens.Grammar.Roles {
		if guide.Roles[name] == "" {
			return nil, fmt.Errorf("decode theme data: supplement/theming.json does not describe the role %q", name)
		}
		r := domain.Role{Name: name, Description: guide.Roles[name]}
		for _, x := range tokens.Roles {
			if x.Role == name {
				r.Tokens = append(r.Tokens, x.RoleToken)
			}
		}
		t.Roles = append(t.Roles, r)
	}
	for name, d := range knobs.ThemeDescriptions {
		t.Themes = append(t.Themes, domain.NamedStyle{Name: name, Description: d})
	}
	slices.SortFunc(t.Themes, func(a, b domain.NamedStyle) int {
		if a.Name < b.Name {
			return -1
		}
		return 1
	})
	for _, s := range knobs.Skins {
		t.Skins = append(t.Skins, domain.NamedStyle{Name: s.ID, Description: s.Description})
	}
	return t, nil
}
