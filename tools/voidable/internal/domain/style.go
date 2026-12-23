package domain

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// Stylesheet is the style rules of one CSS file or `<style>` block.
type Stylesheet struct {
	Rules []StyleRule
	// Reads is every custom property the source around it reads with var().
	Reads map[string]bool
}

// StyleRule is one selector and what is declared under it. A nested rule has
// its parents' selectors written out, `:is(parent) child`.
type StyleRule struct {
	Selector string
	Line     int
	Col      int
	Decls    []StyleDecl
}

// StyleDecl is one declaration. Dynamic is true when a template expression is
// part of the name, so the name is not known.
type StyleDecl struct {
	Name    string
	Value   string
	Dynamic bool
	Line    int
	Col     int
}

// tokenIndex is what the CSS rules ask of the theme.
type tokenIndex struct {
	known map[string]bool // every --void-* property that exists
	names []string        // the ones to suggest, sorted
	knobs map[string]bool
	// inks maps a component's surface token to the ink token for the same
	// part and state, where the component has one.
	inks map[string]ComponentToken
	// owners maps a component token to its component, without void-.
	owners []string
}

func newTokenIndex(t *Theme) *tokenIndex {
	x := &tokenIndex{known: map[string]bool{}, knobs: map[string]bool{}, inks: map[string]ComponentToken{}}
	add := func(n string) {
		if !x.known[n] {
			x.known[n] = true
			x.names = append(x.names, n)
		}
	}
	for _, k := range t.Knobs {
		x.knobs[k.Name] = true
		add(k.Name)
	}
	for _, r := range t.Roles {
		for _, rt := range r.Tokens {
			add(rt.Name)
		}
	}
	for owner, tokens := range t.Tokens {
		x.owners = append(x.owners, owner)
		byName := map[string]ComponentToken{}
		for _, ct := range tokens {
			add(ct.Name)
			byName[ct.Name] = ct
		}
		for name := range byName {
			if !surfaceRe.MatchString(name) {
				continue
			}
			if ink, ok := byName[surfaceRe.ReplaceAllString(name, "-ink$1")]; ok {
				x.inks[name] = ink
			}
		}
	}
	for _, n := range t.Names {
		add(n)
	}
	for _, n := range t.RuntimeNames {
		x.known[n] = true
	}
	slices.Sort(x.names)
	// Longest first: --void-list-item-* belongs to list-item, not to list.
	slices.SortFunc(x.owners, func(a, b string) int {
		if len(a) != len(b) {
			return len(b) - len(a)
		}
		return strings.Compare(a, b)
	})
	return x
}

var (
	surfaceRe = regexp.MustCompile(`-surface(-[a-z]+)?$`)
	skinRe    = regexp.MustCompile(`\[\s*data-void-skin\s*[~|^$*]?=\s*["']?([^"'\]\s]*)["']?[^\]]*\]`)
	themeRe   = regexp.MustCompile(`\[\s*data-void-theme\s*[~|^$*]?=[^\]]*\][^\s>+~]*$`)
	notRe     = regexp.MustCompile(`:not\([^()]*\)`)
	attrRe    = regexp.MustCompile(`\[[^\]]*\]`)
	voidTagRe = regexp.MustCompile(`(?:^|[^\w.#-])(void-[a-z0-9-]+)`)
	// scopeRe is the surface scopes expandSkin writes a skin out for; they are not styled components.
	scopeRe    = regexp.MustCompile(`:where\([^()]*\bvoid-(?:media|glass|sidebar)\b[^()]*\)`)
	onlyVarRe  = regexp.MustCompile(`^var\(\s*(--[\w-]+)\s*\)$`)
	pageFillRe = regexp.MustCompile(`^--void-(?:color-(?:bg|bg-[a-z]+|surface|page|control-fill)|(?:container|float|field)-surface)$`)
	schemeRe   = regexp.MustCompile(`^--void-preferred-scheme(?:-dark)?$`)
)

// appPrefix starts the names that are left to applications.
const appPrefix = "--void-app-"

// appOwned reports whether an unknown name is the application's: it has the
// prefix and is no typo of the names the theme's own app-shell styles have there.
func (x *tokenIndex) appOwned(name string) bool {
	return strings.HasPrefix(name, appPrefix) && !strings.HasPrefix(x.suggest(name), appPrefix)
}

// cssWords are the CSS words people use for a component token's property.
var cssWords = strings.NewReplacer(
	"-background-color", "-surface", "-background", "-surface", "-bg", "-surface", "-fill", "-surface",
	"-text-color", "-ink", "-foreground", "-ink", "-color", "-ink",
	"-border-color", "-border", "-border-radius", "-radius", "-box-shadow", "-shadow",
)

func (x *tokenIndex) suggest(name string) string {
	if n := cssWords.Replace(name); x.known[n] {
		return n
	}
	return Suggest(name, x.names)
}

// lookup says where the names that exist are listed.
func (x *tokenIndex) lookup(name string) string {
	for _, o := range x.owners {
		if strings.HasPrefix(name, "--void-"+o+"-") {
			return fmt.Sprintf("`voidable ref void-%s` lists the tokens of <void-%s>", o, o)
		}
	}
	return "`voidable ref theming` lists the knobs and role tokens, `voidable ref <tag>` those of a component"
}

// CheckStylesheet validates the --void-* properties a stylesheet sets, and its
// skin and theme rules. One that sets no --void-* property is not judged.
func (c *Checker) CheckStylesheet(file string, s Stylesheet) []Finding {
	if !slices.ContainsFunc(s.Rules, func(r StyleRule) bool {
		return slices.ContainsFunc(r.Decls, func(d StyleDecl) bool { return strings.HasPrefix(d.Name, "--void-") })
	}) {
		return nil
	}
	x := c.tokens
	var out []Finding
	skins := map[string][]StyleDecl{}
	var order []string
	for _, r := range s.Rules {
		selector := notRe.ReplaceAllString(r.Selector, "")
		skin := skinRe.FindStringSubmatch(selector)
		theme := skin == nil && slices.ContainsFunc(splitSelectors(selector), themeRe.MatchString)
		if skin != nil {
			if skins[skin[1]] == nil {
				order = append(order, skin[1])
			}
			skins[skin[1]] = append(skins[skin[1]], r.Decls...)
			bare := attrRe.ReplaceAllString(scopeRe.ReplaceAllString(selector, ""), "")
			if m := voidTagRe.FindStringSubmatch(bare); m != nil && len(r.Decls) > 0 {
				out = append(out, Finding{File: file, Line: r.Line, Col: r.Col, Rule: RuleSkinSelector, Tag: m[1],
					Message: fmt.Sprintf("the skin %q names <%s> in a selector; a skin is one rule, [data-void-skin=%q] { ... }, that assigns tokens: set a role token or a component token there (`voidable ref %s` lists them)", skin[1], m[1], skin[1], m[1])})
			}
		}
		for _, d := range r.Decls {
			if d.Dynamic {
				continue
			}
			f := Finding{File: file, Line: d.Line, Col: d.Col, Attr: d.Name, Value: d.Value}
			switch {
			case strings.HasPrefix(d.Name, "--void-") && !x.known[d.Name]:
				// Set and read in one source, or named --void-app-* (the prefix the
				// Rails generator's layouts use), it is the application's own property.
				// A skin or theme assigns tokens only, so there it is still wrong.
				own := s.Reads[d.Name] || x.appOwned(d.Name)
				if own && skin == nil && !theme {
					continue
				}
				f.Rule, f.Suggestion = RuleUnknownToken, x.suggest(d.Name)
				f.Message = fmt.Sprintf("unknown token %s", d.Name)
				switch {
				case own && skin != nil:
					f.Suggestion = ""
					f.Message += fmt.Sprintf("; a working value of the skin is named --_void-%s-*", skin[1])
				case f.Suggestion != "":
					f.Message += didYouMean(f.Suggestion, "")
				default:
					f.Message += "; nothing in the library reads it: " + x.lookup(d.Name)
				}
			case skin != nil && x.knobs[d.Name]:
				f.Rule = RuleSkinKnob
				f.Message = fmt.Sprintf("%s is a knob, which the skin %q may not set; knobs belong to the theme, so that the two combine: set it on :root or in a [data-void-theme] rule, or assign the role or component token here", d.Name, skin[1])
			case theme && !x.knobs[d.Name] && !schemeRe.MatchString(d.Name):
				f.Rule = RuleThemeKnobs
				f.Message = fmt.Sprintf("%s is not a knob; a [data-void-theme] rule sets knobs only (`voidable ref theming` lists them), and every other token follows from them: change the knob, or assign the token in a skin", d.Name)
				if !strings.HasPrefix(d.Name, "--void-") {
					f.Message = fmt.Sprintf("%s is not a knob; a [data-void-theme] rule sets knobs only (`voidable ref theming` lists them): move it to a rule of your own", d.Name)
				}
			default:
				continue
			}
			out = append(out, f)
		}
	}
	for _, name := range order {
		for _, f := range x.missingInks(name, skins[name]) {
			f.File = file
			out = append(out, f)
		}
	}
	return out
}

// missingInks reports the component surfaces a skin repaints without the ink
// that goes on them. A surface that is one of the theme's own page fills (or
// none) keeps the default ink readable, and an ink whose default reads a token
// the skin sets has been set through it.
func (x *tokenIndex) missingInks(skin string, decls []StyleDecl) []Finding {
	set := map[string]string{}
	for _, d := range decls {
		set[d.Name] = d.Value
	}
	var out []Finding
	seen := map[string]bool{}
	for _, d := range decls {
		ink, ok := x.inks[d.Name]
		if !ok || seen[d.Name] || pageFill(d.Value, set) {
			continue
		}
		seen[d.Name] = true
		if _, ok := set[ink.Name]; ok {
			continue
		}
		if m := onlyVarRe.FindStringSubmatch(ink.Default); m != nil {
			if _, ok := set[m[1]]; ok {
				continue
			}
		}
		out = append(out, Finding{Line: d.Line, Col: d.Col, Rule: RuleSkinInk, Attr: d.Name, Suggestion: ink.Name, Value: d.Value,
			Message: fmt.Sprintf("the skin %q sets %s and not %s, so the text on it keeps a colour chosen for another surface; set %s too", skin, d.Name, ink.Name, ink.Name)})
	}
	return out
}

// pageFill reports whether a surface value is one the default ink is made
// for, following the skin's own working values.
func pageFill(value string, set map[string]string) bool {
	for range 8 { // a chain of working values; the bound stops a cycle
		switch strings.ToLower(value) {
		case "transparent", "none", "initial", "inherit", "unset", "revert", "revert-layer":
			return true
		}
		m := onlyVarRe.FindStringSubmatch(value)
		if m == nil {
			return false
		}
		if pageFillRe.MatchString(m[1]) {
			return true
		}
		value = set[m[1]]
	}
	return false
}

// splitSelectors splits a selector list on its top-level commas.
func splitSelectors(s string) []string {
	var out []string
	depth, start := 0, 0
	for i, ch := range s {
		switch ch {
		case '(', '[':
			depth++
		case ')', ']':
			depth--
		case ',':
			if depth == 0 {
				out = append(out, strings.TrimSpace(s[start:i]))
				start = i + 1
			}
		}
	}
	return append(out, strings.TrimSpace(s[start:]))
}
