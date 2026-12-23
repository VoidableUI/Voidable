package render

import (
	"fmt"
	"io"
	"regexp"
	"strconv"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

func tokensText(p *printer, r *domain.Reference) {
	switch {
	case len(r.ComponentTokens) > 0:
		p.f("%s", "component tokens (CSS custom properties; set on :root, an ancestor or the element):\n")
		for _, t := range r.ComponentTokens {
			p.f(" %s =%s # %s\n", t.Name, t.Default, t.Description)
		}
	case r.ComponentTokensOn != "":
		p.f("component tokens: none of its own; see <%s>\n", r.ComponentTokensOn)
	default:
		p.f("%s", "component tokens: none; the knobs and role tokens style it (`voidable ref theming`)\n")
	}
}

func tokensMarkdown(p *printer, r *domain.Reference) {
	switch {
	case len(r.ComponentTokens) > 0:
		p.f("%s", "Component tokens (CSS custom properties; set on `:root`, an ancestor or the element):\n\n| Token | Default | Styles |\n|---|---|---|\n")
		for _, t := range r.ComponentTokens {
			p.f("| `%s` | %s | %s |\n", t.Name, mdCode(t.Default), mdEscape(codeTags(t.Description)))
		}
		p.f("%s", "\n")
	case r.ComponentTokensOn != "":
		p.f("Component tokens: none of its own; see `<%s>`.\n\n", r.ComponentTokensOn)
	default:
		p.f("%s", "Component tokens: none; the theme's knobs and role tokens style it.\n\n")
	}
}

var bareTag = regexp.MustCompile("(^|[^`])(<void-[a-z0-9-]+>)")

// codeTags puts tags named in prose in backticks: Markdown drops a bare one as HTML.
func codeTags(s string) string { return bareTag.ReplaceAllString(s, "$1`$2`") }

// knobRange is the range of a knob, "" for a font family.
func knobRange(k domain.Knob) string {
	if k.Min == nil || k.Max == nil {
		return ""
	}
	n := func(f float64) string { return strconv.FormatFloat(f, 'f', -1, 64) }
	return fmt.Sprintf("%s to %s%s", n(*k.Min), n(*k.Max), k.Unit)
}

// Theming writes the theming overview: the guide, knobs, roles, themes and skins.
func Theming(w io.Writer, version string, t *domain.Theme, f Format) error {
	p := &printer{w: w}
	switch f {
	case FormatJSON:
		return writeJSON(w, struct {
			Version string `json:"version"`
			*domain.Theme
		}{version, t})
	case FormatMarkdown:
		themingMarkdown(p, version, t)
		return p.err
	}
	p.f("Theming @voidable/theme %s. Pick the first step that can say what you want.\n", version)
	for i, s := range t.Guide {
		p.f("%d. %s\n%s%s", i+1, s.Title, indent(s.Text, "   "), indent(s.Code, "     "))
	}
	p.f("%s", "knobs (step 1):\n")
	for _, k := range t.Knobs {
		line := fmt.Sprintf(" %s =%s", k.Name, k.Default)
		if r := knobRange(k); r != "" {
			line += " (" + r + ")"
		}
		p.f("%s # %s\n", line, k.Description)
	}
	p.f("%s", "role tokens (step 2):\n")
	for _, r := range t.Roles {
		p.f(" %s # %s\n", r.Name, r.Description)
		for _, x := range r.Tokens {
			p.f("  %s =%s\n", x.Name, x.Default)
		}
	}
	p.f("%s", "component tokens (step 2, exceptions): `voidable ref <tag>` lists the ones an element has\n")
	p.f("%s", "shipped themes (data-void-theme):\n")
	for _, s := range t.Themes {
		p.f(" %s # %s\n", s.Name, s.Description)
	}
	p.f("%s", "shipped skins (data-void-skin):\n")
	for _, s := range t.Skins {
		p.f(" %s # %s\n", s.Name, s.Description)
	}
	return p.err
}

func themingMarkdown(p *printer, version string, t *domain.Theme) {
	p.f("# Theming (@voidable/theme %s)\n\nPick the first step that can say what you want.\n\n", version)
	for i, s := range t.Guide {
		p.f("## %d. %s\n\n%s\n\n```%s\n%s\n```\n\n", i+1, s.Title, s.Text, s.Lang, s.Code)
	}
	p.f("%s", "## Knobs\n\n| Knob | Default | Range | Changes |\n|---|---|---|---|\n")
	for _, k := range t.Knobs {
		p.f("| `%s` | %s | %s | %s |\n", k.Name, mdCode(k.Default), knobRange(k), mdEscape(k.Description))
	}
	p.f("%s", "\n## Role tokens\n")
	for _, r := range t.Roles {
		p.f("\n%s: %s\n\n| Token | Default |\n|---|---|\n", r.Name, r.Description)
		for _, x := range r.Tokens {
			p.f("| `%s` | %s |\n", x.Name, mdCode(x.Default))
		}
	}
	p.f("%s", "\n## Shipped themes (`data-void-theme`)\n\n")
	for _, s := range t.Themes {
		p.f("- `%s`: %s\n", s.Name, s.Description)
	}
	p.f("%s", "\n## Shipped skins (`data-void-skin`)\n\n")
	for _, s := range t.Skins {
		p.f("- `%s`: %s\n", s.Name, s.Description)
	}
}
