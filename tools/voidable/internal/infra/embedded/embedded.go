// Package embedded serves the data compiled into the binary: the manifest
// copied from @voidable/ui's build, the theme data from @voidable/theme's, the stand-in supplement, the generator
// templates and (with -tags assets) the library bundle.
package embedded

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"strings"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
	"github.com/VoidableUI/Voidable/tools/voidable/internal/infra/cem"
)

// The manifest and theme data files are copied here by `mise run build:manifest`.
//
//go:embed data/manifest/custom-elements.json data/manifest/components.json data/manifest/component-tokens.json data/manifest/addon-tokens.json data/manifest/knobs.json data/manifest/token-names.json
var manifestFS embed.FS

//go:embed data/supplement
var supplementFS embed.FS

//go:embed templates
var templateFS embed.FS

// Source implements ManifestSource, SupplementSource, ThemeSource and AssetSource from
// embedded files.
type Source struct{}

// Catalog decodes the embedded manifest.
func (Source) Catalog(_ context.Context) (*domain.Catalog, error) {
	m, err := manifestFS.ReadFile("data/manifest/custom-elements.json")
	if err != nil {
		return nil, fmt.Errorf("read embedded manifest: %w", err)
	}
	s, err := manifestFS.ReadFile("data/manifest/components.json")
	if err != nil {
		return nil, fmt.Errorf("read embedded summary: %w", err)
	}
	return cem.Decode(m, s)
}

type rules struct {
	Note string `json:"note"`

	Styled []styled `json:"styled"`
	// Addons are the elements of opt-in packages, written the same way.
	Addons []styled `json:"addons"`
}

// styled is one CSS-only element as rules.json writes it.
type styled struct {
	Tag         string `json:"tag"`
	Description string `json:"description"`
	// Parents lists the tags this element may be a direct void-* child of;
	// the manifest keeps this for registered elements, styled ones are not in it.
	Parents []string `json:"parents"`
	// Hints is advice for attributes people guess that do not exist (attribute -> advice).
	Hints      map[string]string `json:"hints"`
	Attributes []styledAttr      `json:"attributes"`
	// Linked: the element can be one link or button as a whole (#116).
	Linked *domain.LinkedControl `json:"linked"`
	// Module is the package an addon element comes from (addons only).
	Module string `json:"module"`
	// Properties and Events are what an addon element's JavaScript has (addons only).
	Properties []domain.Property `json:"properties"`
	Events     []domain.Event    `json:"events"`
}

type styledAttr struct {
	Name        string `json:"name"`
	Type        string `json:"type"`
	Default     string `json:"default"`
	Description string `json:"description"`
}

func (s styled) element() domain.Element {
	e := domain.Element{Tag: s.Tag, Module: "@voidable/theme", Description: s.Description, CSSOnly: true, AllowedParents: s.Parents, AttrHints: s.Hints, Linked: s.Linked}
	for _, a := range s.Attributes {
		kind, values, nullable := domain.ParseType(a.Type)
		e.Attributes = append(e.Attributes, domain.Attribute{
			Name: a.Name, Type: a.Type, Kind: kind, Values: values, Nullable: nullable,
			Default: a.Default, Description: a.Description,
		})
	}
	return e
}

// Supplement reads rules.json, style-guide.json and snippets/<tag>.html.
func (Source) Supplement(_ context.Context) (*domain.Supplement, error) {
	raw, err := supplementFS.ReadFile("data/supplement/rules.json")
	if err != nil {
		return nil, fmt.Errorf("read supplement: %w", err)
	}
	var r rules
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, fmt.Errorf("decode supplement: %w", err)
	}
	sup := &domain.Supplement{Note: r.Note, Snippets: map[string]string{}}
	if raw, err = supplementFS.ReadFile("data/supplement/style-guide.json"); err != nil {
		return nil, fmt.Errorf("read style guide: %w", err)
	}
	if err := json.Unmarshal(raw, &sup.StyleGuide); err != nil {
		return nil, fmt.Errorf("decode style guide: %w", err)
	}
	for _, s := range r.Styled {
		if !strings.HasPrefix(s.Tag, "void-") {
			return nil, fmt.Errorf("decode supplement: styled element %q is not a void-* tag", s.Tag)
		}
		sup.Styled = append(sup.Styled, s.element())
	}
	for _, a := range r.Addons {
		if !strings.HasPrefix(a.Tag, "void-") {
			return nil, fmt.Errorf("decode supplement: addon element %q is not a void-* tag", a.Tag)
		}
		if a.Module == "" {
			return nil, fmt.Errorf("decode supplement: addon element %q has no module", a.Tag)
		}
		e := a.element()
		e.CSSOnly, e.Addon, e.Module = false, true, a.Module
		e.Properties, e.Events = a.Properties, a.Events
		sup.Styled = append(sup.Styled, e)
	}
	entries, err := fs.ReadDir(supplementFS, "data/supplement/snippets")
	if err != nil {
		return nil, fmt.Errorf("read snippets: %w", err)
	}
	for _, e := range entries {
		b, err := supplementFS.ReadFile(path.Join("data/supplement/snippets", e.Name()))
		if err != nil {
			return nil, fmt.Errorf("read snippet %s: %w", e.Name(), err)
		}
		sup.Snippets[strings.TrimSuffix(e.Name(), ".html")] = string(b)
	}
	return sup, nil
}

// Templates returns the generator templates (one file per target).
func Templates() fs.FS {
	sub, err := fs.Sub(templateFS, "templates")
	if err != nil {
		panic(err) // the directory is embedded at compile time
	}
	return sub
}

// Assets returns the embedded library bundle, or ErrNoAssets.
func (Source) Assets(_ context.Context) (fs.FS, error) {
	if !hasAssets {
		return nil, domain.ErrNoAssets
	}
	return fs.Sub(assetFS, "data/assets")
}

// HasAssets reports whether this binary was built with -tags assets, which
// `voidable install` needs.
func HasAssets() bool { return hasAssets }
