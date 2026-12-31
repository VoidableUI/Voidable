package domain

import (
	"context"
	"fmt"
	"strings"
)

// Library is the read side of the tool: element lookup, reference views
// and usage snippets. All front-ends (CLI, MCP) go through it.
type Library struct {
	cat    *Catalog
	sup    *Supplement
	theme  *Theme
	owners map[string]string
	parser FragmentParser
}

// NewLibrary loads the catalog, supplement and theme data once. ss and ts may be nil.
func NewLibrary(ctx context.Context, ms ManifestSource, ss SupplementSource, ts ThemeSource, p FragmentParser) (*Library, error) {
	cat, err := ms.Catalog(ctx)
	if err != nil {
		return nil, err
	}
	sup := &Supplement{}
	if ss != nil {
		if sup, err = ss.Supplement(ctx); err != nil {
			return nil, err
		}
	}
	theme := &Theme{}
	if ts != nil {
		if theme, err = ts.Theme(ctx); err != nil {
			return nil, err
		}
	}
	if cat, err = cat.With(sup.Styled); err != nil {
		return nil, err
	}
	// Parents and attribute hints live in the manifest; the supplement fields
	// stay for hand-built test supplements and for anything the manifest lacks.
	if sup.Parents == nil {
		sup.Parents = map[string][]string{}
	}
	if sup.Hints == nil {
		sup.Hints = map[string]map[string]string{}
	}
	if sup.Removed == nil {
		sup.Removed = map[string]string{}
	}
	for i := range cat.Elements {
		el := &cat.Elements[i]
		if len(el.AllowedParents) > 0 {
			sup.Parents[el.Tag] = el.AllowedParents
		}
		if len(el.AttrHints) > 0 {
			sup.Hints[el.Tag] = el.AttrHints
		}
		for tag, advice := range el.Removed {
			sup.Removed[tag] = advice
		}
	}
	return &Library{cat: cat, sup: sup, theme: theme, owners: partOwners(cat), parser: p}, nil
}

// Catalog exposes the underlying catalog (for generators).
func (l *Library) Catalog() *Catalog { return l.cat }

// Supplement exposes the stand-in supplement.
func (l *Library) Supplement() *Supplement { return l.sup }

// Theme is the theming overview: knobs, role tokens, themes, skins and the guide.
func (l *Library) Theme() *Theme { return l.theme }

// Version is the library version the manifest was built from.
func (l *Library) Version() string { return l.cat.Version }

// ReactComponents maps the name of each component of @voidable/ui-react to the
// element it wraps. The package has one for every element and part in the
// Custom Elements Manifest, named after the tag (packages/react/scripts/parts.mjs
// writes those of the parts); page patterns and add-on elements have none.
func (l *Library) ReactComponents() map[string]string {
	out := map[string]string{}
	for _, e := range l.cat.Elements {
		if e.Addon || (e.CSSOnly && e.PartOf == "") {
			continue
		}
		var name strings.Builder
		for _, word := range strings.Split(strings.TrimPrefix(e.Tag, TagPrefix), "-") {
			if word != "" {
				name.WriteString(strings.ToUpper(word[:1]) + word[1:])
			}
		}
		out[name.String()] = e.Tag
	}
	return out
}

// Lookup finds an element by its tag, with or without the void- prefix (an
// exact tag wins), or returns ErrUnknownElement with the closest tags.
func (l *Library) Lookup(tag string) (*Element, error) {
	if e, ok := l.cat.Element(tag); ok {
		return e, nil
	}
	if e, ok := l.cat.Element(TagPrefix + tag); ok {
		return e, nil
	}
	s := SuggestTags(tag, l.cat.Tags())
	if g := l.cat.Guessed(TagPrefix + strings.TrimPrefix(tag, TagPrefix)); g != "" {
		s = []string{g}
	}
	if len(s) > 0 {
		return nil, fmt.Errorf("%w %q (did you mean <%s>?)", ErrUnknownElement, tag, strings.Join(s, "> or <"))
	}
	return nil, fmt.Errorf("%w %q", ErrUnknownElement, tag)
}

// Reference is everything an agent needs about one element.
type Reference struct {
	Element
	Parents []string `json:"parents,omitempty"`
	Example *Snippet `json:"example,omitempty"`
	// ComponentTokens are the element's own override points; empty when it has none.
	ComponentTokens []ComponentToken `json:"componentTokens"`
	// ComponentTokensOn is the component whose tokens style this part, when the part has none of its own.
	ComponentTokensOn string `json:"componentTokensOn,omitempty"`
	// Missing lists the kinds of information the manifest lacks.
	Missing []string `json:"missing,omitempty"`
}

// Reference builds the reference view for a tag.
func (l *Library) Reference(ctx context.Context, tag string) (*Reference, error) {
	e, err := l.Lookup(tag)
	if err != nil {
		return nil, err
	}
	sn, err := l.snippet(ctx, e.Tag, LangHTML, false)
	if err != nil {
		return nil, err
	}
	r := &Reference{Element: *e, Parents: l.sup.Parents[e.Tag], Example: sn}
	r.ComponentTokens, r.ComponentTokensOn = l.componentTokens(e.Tag)
	if e.CSSOnly {
		// Nothing is missing from the manifest: the element is not in it.
		return r, nil
	}
	// Components with explicit parts (#52) take no slots: their parts say where content goes.
	if len(e.Slots) == 0 && e.Parts == nil {
		r.Missing = append(r.Missing, "slots")
	}
	missingDesc := 0
	for _, a := range e.Attributes {
		if a.Description == "" {
			missingDesc++
		}
	}
	if missingDesc > 0 {
		r.Missing = append(r.Missing, fmt.Sprintf("attribute descriptions (%d/%d)", missingDesc, len(e.Attributes)))
	}
	if sn.Source != SnippetSupplement {
		r.Missing = append(r.Missing, "canonical example")
	}
	return r, nil
}

// References builds the reference for every element.
func (l *Library) References(ctx context.Context) ([]*Reference, error) {
	out := make([]*Reference, 0, len(l.cat.Elements))
	for _, e := range l.cat.Elements {
		r, err := l.Reference(ctx, e.Tag)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, nil
}
