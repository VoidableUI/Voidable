package domain

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"slices"
	"sort"
	"strconv"
	"strings"
)

// Rule identifies a class of finding.
type Rule string

const (
	RuleUnknownElement   Rule = "unknown-element"
	RuleUnknownAttribute Rule = "unknown-attribute"
	RuleUnknownProperty  Rule = "unknown-property"
	RuleInvalidValue     Rule = "invalid-value"
	RuleBooleanFalse     Rule = "boolean-false"
	RuleInvalidParent    Rule = "invalid-parent"
	RuleUnknownEvent     Rule = "unknown-event"
	RuleSelfClosing      Rule = "self-closing"
	// RuleMissingPart: a component lacks a required part (#52).
	RuleMissingPart Rule = "missing-part"
	// RuleUnknownChild: a component that takes only parts has another void-* child.
	RuleUnknownChild Rule = "unknown-child"
	// RulePartMisuse: a part is repeated more often than allowed, or out of order.
	RulePartMisuse Rule = "part-misuse"
	// RuleLegacyMarkup: a tag that explicit parts replaced, or an attribute,
	// value or event renamed or removed in 0.8 (#23), reported with the fix.
	RuleLegacyMarkup Rule = "legacy-markup"
	RuleMissingName  Rule = "missing-name"
	// RuleNestedControl: a card wrapped in a link or a button, or a linked card
	// (its title holds a control) with a second control inside (#116), or one
	// element that is the trigger of two components.
	RuleNestedControl Rule = "nested-control"
	// RuleHostControl: a row made a control itself, with role="button",
	// role="link" or tabindex="0", in place of a real one in its text.
	RuleHostControl Rule = "host-control"
	// RuleKeys (a warning, #90): a `keys` attribute that is not a JSON object of
	// action names, names an action the element does not have, or leaves an
	// essential action (`close` on a modal, `activate` on a button) with no key.
	RuleKeys Rule = "keys"
	// RuleSelectAll is a hint, a warning that does not fail the check: a
	// `selectable` (many rows) table with no checkbox in a header cell has no
	// select-all.
	RuleSelectAll Rule = "select-all"
	// RuleAttributeConflict (a warning): an attribute that another one on the
	// same element makes without effect (`color` on an inverse button), or that
	// does nothing without another one (`status-label` without a `status`).
	RuleAttributeConflict Rule = "attribute-conflict"
	// RuleMissingAttribute (a warning): something an element needs on another one
	// is not there: data-void-save-bar on <html> while a save bar is shown.
	RuleMissingAttribute Rule = "missing-attribute"
	// RuleBareText is a hint, a warning that does not fail the check: text
	// directly in the <void-row-text> of a row with a control, which the theme
	// cannot measure, so the control drops below it sooner than it has to.
	RuleBareText Rule = "bare-text"
	// RuleBrowserStorage (a warning): code keeps something in the browser, which
	// belongs in the application's database.
	RuleBrowserStorage Rule = "browser-storage"
	// RuleUnknownToken: CSS sets a --void-* property that does not exist.
	RuleUnknownToken Rule = "unknown-token"
	// RuleSkinKnob: a [data-void-skin] rule sets a knob.
	RuleSkinKnob Rule = "skin-knob"
	// RuleSkinSelector: a [data-void-skin] rule names a component.
	RuleSkinSelector Rule = "skin-selector"
	// RuleSkinInk: a skin sets a component's surface and not the ink on it.
	RuleSkinInk Rule = "skin-ink"
	// RuleThemeKnobs: a [data-void-theme] rule sets something that is no knob.
	RuleThemeKnobs Rule = "theme-knobs"
)

// SeverityWarning marks a finding that is reported but does not fail the check.
const SeverityWarning = "warning"

// Finding is one problem in a source file.
type Finding struct {
	File       string `json:"file"`
	Line       int    `json:"line"`
	Col        int    `json:"col"`
	Rule       Rule   `json:"rule"`
	Tag        string `json:"tag"`
	Attr       string `json:"attr,omitempty"`
	Message    string `json:"message"`
	Suggestion string `json:"suggestion,omitempty"`
	// Severity is "warning" for a finding that does not fail the check; empty
	// for every other finding.
	Severity string `json:"severity,omitempty"`
	// Value is the attribute's literal value when it has one (invalid-value
	// findings use it to match allowlist entries).
	Value string `json:"value,omitempty"`
}

// Checker validates markup against the catalog.
type Checker struct {
	lib     *Library
	scanner MarkupScanner
	styles  StyleScanner
	tokens  *tokenIndex
	// Tags counts the void-* tags scanned so far (for --stats).
	Tags int
}

// NewChecker wires a checker. It accepts only the scanner ports it
// needs; without a StyleScanner, CSS is not checked.
func NewChecker(lib *Library, s MarkupScanner, styles StyleScanner) *Checker {
	return &Checker{lib: lib, scanner: s, styles: styles, tokens: newTokenIndex(lib.theme)}
}

// Check scans src (named file, in lang) and validates every void-* tag and
// every stylesheet that sets --void-* properties.
func (c *Checker) Check(ctx context.Context, file string, src []byte, lang Lang) ([]Finding, error) {
	tags, err := c.scanner.Scan(ctx, src, lang)
	if err != nil {
		return nil, fmt.Errorf("scan %s: %w", file, err)
	}
	c.Tags += len(tags)
	var out []Finding
	for _, t := range tags {
		out = append(out, c.CheckTag(file, t)...)
	}
	out = append(out, c.CheckParts(file, tags)...)
	out = append(out, c.CheckLinked(file, tags)...)
	out = append(out, c.CheckHostControl(file, tags)...)
	out = append(out, c.CheckShared(file, tags)...)
	out = append(out, CheckSaveBar(file, src, tags)...)
	out = append(out, c.CheckBareText(file, tags)...)
	out = append(out, CheckBrowserStorage(file, src, lang)...)
	if c.styles != nil {
		sheets, err := c.styles.ScanStyles(ctx, src, lang)
		if err != nil {
			return nil, fmt.Errorf("scan styles of %s: %w", file, err)
		}
		for _, s := range sheets {
			out = append(out, c.CheckStylesheet(file, s)...)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Line != out[j].Line {
			return out[i].Line < out[j].Line
		}
		return out[i].Col < out[j].Col
	})
	return out, nil
}

// ownedFurtherOut reports whether a part sits in a wrapper its owner declares
// transparent, or may sit anywhere in its owner (an attach button in the
// composer of a dropzone) and has that owner above its parent. A framework component above it may render the owner unseen.
func (c *Checker) ownedFurtherOut(t Tag, allowed []string) bool {
	for _, owner := range allowed {
		el, ok := c.lib.cat.Element(owner)
		if !ok {
			continue
		}
		// A wrapper the owner declares transparent (a diff's body, a split row) may stand between them.
		if el.Parts != nil && contains(el.Parts.Transparent, t.Parent) {
			return true
		}
		if part, _ := el.Parts.Part(t.Name); part == nil || !part.Anywhere {
			continue
		}
		if t.InComponent {
			return true
		}
		for _, a := range t.Ancestors {
			if a.Name == owner {
				return true
			}
		}
	}
	return false
}

// CheckTag validates one scanned tag.
func (c *Checker) CheckTag(file string, t Tag) []Finding {
	cat := c.lib.cat
	f := func(line, col int, rule Rule, attr, sugg, msg string, args ...any) Finding {
		return Finding{File: file, Line: line, Col: col, Rule: rule, Tag: t.Name, Attr: attr, Suggestion: sugg, Message: fmt.Sprintf(msg, args...)}
	}
	el, ok := cat.Element(t.Name)
	if !ok {
		if advice, removed := c.lib.sup.Removed[t.Name]; removed {
			return []Finding{f(t.Line, t.Col, RuleLegacyMarkup, "", "", "<%s> no longer exists; %s", t.Name, advice)}
		}
		s := cat.Guessed(t.Name)
		if s == "" {
			s = Suggest(t.Name, cat.Tags())
		}
		msg := fmt.Sprintf("unknown element <%s>", t.Name)
		if s != "" {
			msg += fmt.Sprintf(" (did you mean <%s>?)", s)
		}
		return []Finding{f(t.Line, t.Col, RuleUnknownElement, "", s, "%s", msg)}
	}
	var out []Finding
	if t.SelfClosing && t.Lang.SelfClosingIgnored() {
		out = append(out, f(t.Line, t.Col, RuleSelfClosing, "", "", "<%s /> is not self-closing in HTML: the parser ignores the slash and following content becomes its children; write <%s></%s>", t.Name, t.Name, t.Name))
	}
	if allowed, ok := c.lib.sup.Parents[el.Tag]; ok && t.Parent != "" && !contains(allowed, t.Parent) && !c.ownedFurtherOut(t, allowed) {
		out = append(out, f(t.Line, t.Col, RuleInvalidParent, "", "", "<%s> is not valid inside <%s>; it belongs in %s", el.Tag, t.Parent, joinTags(allowed)))
	}
	for _, a := range t.Attrs {
		fs := c.checkAttr(el, t, a, f)
		for i := range fs {
			if a.HasValue && !a.Dynamic {
				fs[i].Value = a.Value
			}
		}
		out = append(out, fs...)
	}
	for _, nf := range checkName(el, t) {
		nf.File = file
		out = append(out, nf)
	}
	if nf, ok := checkNative(el, t); ok {
		nf.File = file
		out = append(out, nf)
	}
	for _, nf := range checkForeign(el, t) {
		nf.File = file
		out = append(out, nf)
	}
	if nf, ok := checkInverseColor(el, t); ok {
		nf.File = file
		out = append(out, nf)
	}
	if nf, ok := checkStatusLabel(el, t); ok {
		nf.File = file
		out = append(out, nf)
	}
	for _, nf := range checkSelectOnly(t) {
		nf.File = file
		out = append(out, nf)
	}
	if nf, ok := checkSelectAll(t); ok {
		nf.File = file
		out = append(out, nf)
	}
	return out
}

// checkNative reports a component that enhances a native control written
// inside it (#52: `<select>` in `<void-select>`) when the control is missing:
// the form before, with native options straight in the component, is legacy
// markup; nothing at all is a missing part. Content the scanner cannot see in
// full (unclosed, or with template expressions) is not judged.
func checkNative(el *Element, t Tag) (Finding, bool) {
	n := el.Native
	if n == nil || t.Mention || !t.Closed || t.Dynamic || !t.Content.Known || t.Content.Dynamic || contains(t.Content.Native, n.Tag) || (n.Or != "" && contains(t.Content.Native, n.Or)) {
		return Finding{}, false
	}
	if contains(t.Content.Native, "option") || contains(t.Content.Native, "optgroup") {
		return Finding{Line: t.Line, Col: t.Col, Rule: RuleLegacyMarkup, Tag: t.Name,
			Message: fmt.Sprintf("<%s> no longer takes options directly; %s", t.Name, n.Fix)}, true
	}
	tag := "<" + n.Tag + ">"
	if n.Or != "" {
		tag += " or <" + n.Or + ">"
	}
	return Finding{Line: t.Line, Col: t.Col, Rule: RuleMissingPart, Tag: t.Name,
		Message: fmt.Sprintf("<%s> has no native %s inside, which it needs; %s", t.Name, tag, n.Fix)}, true
}

// checkForeign reports native elements written by habit in a part that takes
// the library's own (`<optgroup>` in `<void-combobox-content>`). One in a
// native `<select>` inside the part is where it belongs.
func checkForeign(el *Element, t Tag) []Finding {
	if t.Mention || !t.Content.Known || contains(t.Content.Native, "select") {
		return nil
	}
	names := make([]string, 0, len(el.Natives))
	for name := range el.Natives {
		if contains(t.Content.Native, name) {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	out := make([]Finding, 0, len(names))
	for _, name := range names {
		out = append(out, Finding{Line: t.Line, Col: t.Col, Rule: RuleUnknownChild, Tag: t.Name,
			Message: fmt.Sprintf("<%s> has a native <%s> inside, which it does not read; %s", t.Name, name, el.Natives[name])})
	}
	return out
}

type findingFn func(line, col int, rule Rule, attr, sugg, msg string, args ...any) Finding

func (c *Checker) checkAttr(el *Element, t Tag, a AttrToken, f findingFn) []Finding {
	switch a.Syntax {
	case SyntaxDirective, SyntaxSpread:
		return nil
	case SyntaxEvent:
		if !strings.HasPrefix(a.Name, "void-") {
			return nil
		}
		if _, ok := el.Event(a.Name); ok {
			return nil
		}
		if el.Renamed != nil {
			if advice, ok := el.Renamed.Events[a.Name]; ok {
				return []Finding{f(a.Line, a.Col, RuleLegacyMarkup, a.Name, "", "<%s> no longer dispatches %s (removed in %s); %s", el.Tag, a.Name, el.Renamed.EventRelease(a.Name), advice)}
			}
		}
		var names []string
		for _, e := range el.Events {
			names = append(names, e.Name)
		}
		msg := fmt.Sprintf("<%s> does not dispatch %s", el.Tag, a.Name)
		if len(names) > 0 {
			msg += "; it dispatches " + strings.Join(names, ", ")
		} else {
			msg += "; it dispatches no void-* events"
		}
		if d := c.lib.cat.Dispatchers(a.Name); len(d) > 0 && len(d) <= 6 {
			msg += fmt.Sprintf(" (%s comes from %s)", a.Name, joinTags(d))
		}
		return []Finding{f(a.Line, a.Col, RuleUnknownEvent, a.Name, "", "%s", msg)}
	case SyntaxProperty:
		if _, ok := el.Property(a.Name); ok || isGlobalProperty(a.Name) {
			return nil
		}
		var props []string
		for _, p := range el.Properties {
			props = append(props, p.Name)
		}
		s := Suggest(a.Name, props)
		return []Finding{f(a.Line, a.Col, RuleUnknownProperty, a.Name, s, "unknown property .%s on <%s>%s", a.Name, el.Tag, didYouMean(s, "."))}
	}

	name := a.Name
	if !t.Lang.CaseSensitive() {
		name = strings.ToLower(name)
	}
	if isGlobalAttr(name) || t.Lang.CaseSensitive() && jsxProps[name] {
		return nil
	}
	attr, ok := el.Attribute(name)
	if !ok && t.Lang.CaseSensitive() {
		// JSX: React 19 assigns a property when the name is one.
		if p, ok := el.Property(name); ok {
			if p.Attribute == "" {
				return nil
			}
			attr, _ = el.Attribute(p.Attribute)
		} else if a2, ok2 := el.Attribute(strings.ToLower(name)); ok2 {
			attr = a2
		}
	}
	if attr == nil {
		if el.Renamed != nil {
			if r, ok := el.Renamed.Attributes[name]; ok {
				old := name
				if a.HasValue && !a.Dynamic {
					old = fmt.Sprintf("%s=%q", name, a.Value)
				}
				hasValue := a.HasValue && !a.Dynamic
				repl := r.Replacement(a.Value, hasValue)
				if a.Dynamic && r.To != "" {
					repl = r.To + " (same value)"
				}
				if !r.Renames(a.Value, hasValue) {
					return []Finding{f(a.Line, a.Col, RuleLegacyMarkup, a.Name, "", "%s on <%s> was removed in %s; %s", old, el.Tag, el.Renamed.AttributeRelease(name), repl)}
				}
				return []Finding{f(a.Line, a.Col, RuleLegacyMarkup, a.Name, r.To, "%s on <%s> was renamed in %s; write %s", old, el.Tag, el.Renamed.AttributeRelease(name), repl)}
			}
		}
		return []Finding{c.unknownAttr(el, a, f)}
	}
	if !a.HasValue || a.Dynamic || a.Syntax != SyntaxAttr {
		return nil
	}
	if name == "keys" && el.Keys != nil {
		return checkKeys(el, a, f)
	}
	v := a.Value
	// A value renamed in 0.8 (an enum value, or "false" on a number such as
	// stagger) is reported with its replacement before any type check.
	if el.Renamed != nil && !contains(attr.Values, v) {
		if nv, ok := el.Renamed.Values[attr.Name][v]; ok {
			return []Finding{f(a.Line, a.Col, RuleLegacyMarkup, a.Name, nv, "%s=%q on <%s> was renamed in %s; write %s=%q", a.Name, v, el.Tag, el.Renamed.ValueRelease(attr.Name), a.Name, nv)}
		}
	}
	switch attr.Kind {
	case KindEnum:
		if !contains(attr.Values, v) && (!attr.Nullable || v != "") {
			s := Suggest(v, attr.Values)
			hint := ""
			if w := valueWord(v, attr.Values); w != "" {
				s, hint = w, didYouMean(w, "")
			}
			return []Finding{f(a.Line, a.Col, RuleInvalidValue, a.Name, s, "%s=%q is not valid on <%s>; allowed: %s%s", a.Name, v, el.Tag, strings.Join(attr.Values, "|"), hint)}
		}
	case KindBoolean:
		if strings.EqualFold(v, "false") && attr.Default == "true" {
			return []Finding{f(a.Line, a.Col, RuleBooleanFalse, a.Name, "", "%s=\"false\" on <%s> is true, and %s defaults to true, so its attribute cannot turn it off; set the property (el.%s = false) instead", a.Name, el.Tag, a.Name, attr.Field)}
		}
		if strings.EqualFold(v, "false") {
			return []Finding{f(a.Line, a.Col, RuleBooleanFalse, a.Name, "", "%s=\"false\" on <%s> is true: a boolean attribute is on whenever present; remove it to make it false", a.Name, el.Tag)}
		}
	case KindNumber:
		if _, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err != nil && v != "" {
			return []Finding{f(a.Line, a.Col, RuleInvalidValue, a.Name, "", "%s=%q on <%s> is not a number", a.Name, v, el.Tag)}
		}
	}
	return nil
}

// checkKeys judges a literal `keys` attribute (#90): it must be a JSON object
// of action names, each an action the element has, and no essential action may
// be left without a key. All of it is a warning: the page still works, but a
// control may no longer be usable from the keyboard.
func checkKeys(el *Element, a AttrToken, f findingFn) []Finding {
	warn := func(suggestion, format string, args ...any) Finding {
		x := f(a.Line, a.Col, RuleKeys, a.Name, suggestion, format, args...)
		x.Severity = SeverityWarning
		return x
	}
	var names []string
	for _, k := range el.Keys.Actions {
		names = append(names, k.Action)
	}
	var spec map[string]json.RawMessage
	if err := json.Unmarshal([]byte(html.UnescapeString(a.Value)), &spec); err != nil || spec == nil {
		return []Finding{warn("", "keys on <%s> is not a JSON object of action names to keys, so it is ignored; write keys='{\"%s\":[\"...\"]}'", el.Tag, names[0])}
	}
	actions := make([]string, 0, len(spec))
	for name := range spec {
		actions = append(actions, name)
	}
	sort.Strings(actions)
	var out []Finding
	for _, name := range actions {
		action, ok := el.Keys.Action(name)
		if !ok {
			s := Suggest(name, names)
			out = append(out, warn(s, "<%s> has no key action %q%s; it has: %s", el.Tag, name, didYouMean(s, ""), strings.Join(names, ", ")))
			continue
		}
		var one string
		var many []string
		raw := spec[name]
		if string(raw) != "null" && json.Unmarshal(raw, &one) != nil && json.Unmarshal(raw, &many) != nil {
			out = append(out, warn("", "keys.%s on <%s> must be a key, a list of keys or null", name, el.Tag))
			continue
		}
		if action.Essential && one == "" && len(many) == 0 {
			out = append(out, warn("", "keys on <%s> leaves %q with no key; it is essential, so the control may no longer be usable from the keyboard. Bind it to another key instead of removing it", el.Tag, name))
		}
	}
	return out
}

// checkSelectAll hints that a table which selects many rows (`selectable`, not
// `selectable="single"`) has no checkbox in a header cell, so it has no
// select-all. It is a hint, not a failure: a table may select by row click or
// leave the choice to another control. Content the scanner cannot see in full,
// and a `selectable` that is an expression, are not judged.
func checkSelectAll(t Tag) (Finding, bool) {
	if t.Name != "void-table" || t.Mention || !t.Closed || t.Dynamic || !t.Content.Known || t.Content.Dynamic || t.Content.HeaderCheckbox {
		return Finding{}, false
	}
	for _, a := range t.Attrs {
		if a.Name != "selectable" || a.Syntax != SyntaxAttr {
			continue
		}
		if a.Dynamic || strings.TrimSpace(a.Value) == "single" {
			return Finding{}, false
		}
		return Finding{
			Line: a.Line, Col: a.Col, Rule: RuleSelectAll, Tag: t.Name, Attr: a.Name, Severity: SeverityWarning,
			Message: "<void-table selectable> has no checkbox in a header cell, so it has no select-all; write <th data-stack=\"select\"><input type=\"checkbox\" aria-label=\"Select all rows\"></th> (selectable=\"single\" needs none)",
		}, true
	}
	return Finding{}, false
}

// checkSelectOnly warns about the attributes of a select-only combobox that are
// about typed text. An attribute with an expression for its value may be off, and
// is not judged.
func checkSelectOnly(t Tag) []Finding {
	if t.Name != "void-combobox" {
		return nil
	}
	var only bool
	var typed []AttrToken
	for _, a := range t.Attrs {
		if a.Syntax != SyntaxAttr || a.Dynamic || a.Value == "false" {
			continue
		}
		switch a.Name {
		case "select-only":
			only = true
		case "allow-custom", "manual":
			typed = append(typed, a)
		}
	}
	if !only {
		return nil
	}
	var out []Finding
	for _, a := range typed {
		out = append(out, Finding{
			Line: a.Line, Col: a.Col, Rule: RuleAttributeConflict, Tag: t.Name, Attr: a.Name, Severity: SeverityWarning,
			Message: fmt.Sprintf("%s has no effect on <void-combobox select-only>, where nothing can be typed; remove %s, or remove select-only", a.Name, a.Name),
		})
	}
	return out
}

// checkStatusLabel warns about a `status-label` on an element with no `status`:
// an avatar then has no state to name, and a status dot is drawn as offline
// whatever the word says. A `status` of any kind is enough, an expression
// included, and a tag with a spread, which may hold one, is not judged.
func checkStatusLabel(el *Element, t Tag) (Finding, bool) {
	if t.Mention {
		return Finding{}, false
	}
	if _, ok := el.Attribute("status-label"); !ok {
		return Finding{}, false
	}
	var label *AttrToken
	for i, a := range t.Attrs {
		if a.Syntax == SyntaxSpread || a.Syntax == SyntaxDirective {
			return Finding{}, false
		}
		if a.Syntax == SyntaxEvent {
			continue
		}
		// `statusLabel` in JSX and as a property.
		switch strings.ToLower(strings.ReplaceAll(a.Name, "-", "")) {
		case "status":
			return Finding{}, false
		case "statuslabel":
			if a.Dynamic || strings.TrimSpace(a.Value) != "" {
				label = &t.Attrs[i]
			}
		}
	}
	if label == nil {
		return Finding{}, false
	}
	why := "has no effect without a status"
	if attr, ok := el.Attribute("status"); ok && attr.Default != "" {
		why = fmt.Sprintf("has no status beside it, so the state is drawn as %s whatever the word says", attr.Default)
	}
	return Finding{
		Line: label.Line, Col: label.Col, Rule: RuleAttributeConflict, Tag: t.Name, Attr: label.Name, Severity: SeverityWarning,
		Message: fmt.Sprintf("%s on <%s> %s; add status=\"online\", \"away\" or \"offline\", or remove %s", label.Name, t.Name, why, label.Name),
	}, true
}

// checkInverseColor warns about a `color` on an inverse button, which is always
// the text colour. An expression, and a colour that is not one (reported as an
// invalid value), are not judged.
func checkInverseColor(el *Element, t Tag) (Finding, bool) {
	if el.Tag != "void-button" {
		return Finding{}, false
	}
	var inverse bool
	var color *AttrToken
	for i, a := range t.Attrs {
		if a.Syntax != SyntaxAttr || a.Dynamic || !a.HasValue {
			continue
		}
		switch a.Name {
		case "variant":
			inverse = a.Value == "inverse"
		case "color":
			color = &t.Attrs[i]
		}
	}
	if !inverse || color == nil || color.Value == "default" {
		return Finding{}, false
	}
	if attr, ok := el.Attribute("color"); !ok || !contains(attr.Values, color.Value) {
		return Finding{}, false
	}
	return Finding{
		Line: color.Line, Col: color.Col, Rule: RuleAttributeConflict, Tag: t.Name, Attr: color.Name, Value: color.Value, Severity: SeverityWarning,
		Message: fmt.Sprintf("color=%q has no effect on <%s variant=\"inverse\">, which is always the text colour; remove color, or use variant=\"filled\"", color.Value, el.Tag),
	}, true
}

func (c *Checker) unknownAttr(el *Element, a AttrToken, f findingFn) Finding {
	var cands []string
	for _, at := range el.Attributes {
		cands = append(cands, at.Name)
	}
	s := Suggest(a.Name, cands)
	msg := fmt.Sprintf("unknown attribute %s on <%s>", a.Name, el.Tag)
	if s != "" {
		msg += fmt.Sprintf(" (did you mean %s?)", s)
	}
	if h, ok := c.lib.sup.Hints[el.Tag][strings.ToLower(a.Name)]; ok {
		msg += "; " + h
	} else if s == "" {
		msg += "; valid: " + strings.Join(cands, ", ")
	}
	return f(a.Line, a.Col, RuleUnknownAttribute, a.Name, s, "%s", msg)
}

func didYouMean(s, prefix string) string {
	if s == "" {
		return ""
	}
	return fmt.Sprintf(" (did you mean %s%s?)", prefix, s)
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func joinTags(tags []string) string {
	out := make([]string, len(tags))
	for i, t := range tags {
		out[i] = "<" + t + ">"
	}
	return strings.Join(out, ", ")
}

var globalAttrs = map[string]bool{
	"id": true, "class": true, "style": true, "slot": true, "hidden": true, "title": true,
	"lang": true, "dir": true, "tabindex": true, "role": true, "part": true, "exportparts": true,
	"is": true, "inert": true, "autofocus": true, "accesskey": true, "contenteditable": true,
	"draggable": true, "spellcheck": true, "translate": true, "nonce": true, "popover": true,
	"enterkeyhint": true, "inputmode": true, "autocapitalize": true, "autocorrect": true, "itemscope": true,
	"itemprop": true, "itemtype": true, "itemid": true, "itemref": true, "form": true,
	// JSX spellings and React-only props.
	"className": true, "htmlFor": true, "tabIndex": true, "key": true, "ref": true,
	"children": true, "dangerouslySetInnerHTML": true, "suppressHydrationWarning": true,
	"contentEditable": true, "accessKey": true, "autoFocus": true, "suppressContentEditableWarning": true,
}

// jsxProps are the props JSX frameworks (React, Preact, Solid) set as DOM
// properties or handle themselves, never as attributes of the element.
var jsxProps = map[string]bool{
	"innerHTML": true, "textContent": true, "innerText": true, "classList": true,
}

func isGlobalAttr(name string) bool {
	if globalAttrs[name] {
		return true
	}
	l := strings.ToLower(name)
	return strings.HasPrefix(l, "aria-") || strings.HasPrefix(l, "data-") ||
		strings.HasPrefix(name, "aria") && len(name) > 4 && name[4] >= 'A' && name[4] <= 'Z'
}

func isGlobalProperty(name string) bool {
	switch name {
	case "id", "className", "hidden", "title", "textContent", "innerHTML", "innerText", "style", "tabIndex", "slot":
		return true
	}
	return false
}

// controlsIn counts the controls written inside a tag: the native ones the
// scanner counted (not those inside a <void-button>, which is one control)
// and the void-* tags the element names as controls.
func controlsIn(t Tag, l *LinkedControl) int {
	n := 0
	for name, count := range t.Content.Counts {
		if !strings.HasPrefix(name, "void-") || contains(l.Controls, name) {
			n += count
		}
	}
	return n
}

// withinTag reports whether tags[j] is inside tags[i] (anywhere below it).
func withinTag(tags []Tag, j, i int) bool {
	for k := tags[j].ParentIndex; k >= 0 && k < len(tags); k = tags[k].ParentIndex {
		if k == i {
			return true
		}
	}
	return false
}

// controlsBeside counts the controls of the linked component tags[i] that the
// theme lays above its stretched link: those in a part named by Beside, less
// those in another part inside it (the title and the description of a card's
// header).
func controlsBeside(tags []Tag, i int, l *LinkedControl) int {
	n := 0
	for j, part := range tags {
		if !contains(l.Beside, part.Name) || !withinTag(tags, j, i) {
			continue
		}
		n += controlsIn(part, l)
		for k, inner := range tags {
			if strings.HasPrefix(inner.Name, tags[i].Name+"-") && withinTag(tags, k, j) {
				n -= controlsIn(inner, l)
			}
		}
	}
	return n
}

// CheckLinked validates a component that can be one link or button as a
// whole (#116, `<void-card>`): it must not be wrapped in an `<a href>` or a
// `<button>`, and when its title part holds a control (it is linked) it holds
// no second control the stretched link would cover: anywhere but in the parts
// named by Beside. A component whose content holds template
// expressions is not checked for the second control.
func (c *Checker) CheckLinked(file string, tags []Tag) []Finding {
	var out []Finding
	for i, t := range tags {
		el, ok := c.lib.cat.Element(t.Name)
		if !ok || el.Linked == nil || t.Mention {
			continue
		}
		l := el.Linked
		finding := func(msg string, args ...any) Finding {
			return Finding{File: file, Line: t.Line, Col: t.Col, Rule: RuleNestedControl, Tag: t.Name, Message: fmt.Sprintf(msg, args...) + "; instead " + l.Fix}
		}
		if t.InControl != "" {
			wrapper := "<a href>"
			if t.InControl == "button" {
				wrapper = "<button>"
			}
			out = append(out, finding("<%s> is inside %s; block content inside a link or a button is invalid HTML and announces badly", t.Name, wrapper))
			continue
		}
		if !t.Closed || t.Dynamic || t.Content.Dynamic {
			continue
		}
		linked := false
		for j, part := range tags {
			if part.Name == l.Part && part.Closed && controlsIn(part, l) > 0 && withinTag(tags, j, i) {
				linked = true
			}
		}
		if linked && controlsIn(t, l)-controlsBeside(tags, i, l) > 1 {
			out = append(out, finding("<%s> is a link or button (its <%s> holds a control) and also holds a second control that the stretched link covers, so it cannot be clicked", t.Name, l.Part))
		}
	}
	return out
}

// CheckHostControl reports a component made a control itself (`<void-row
// role="button" tabindex="0">`) where a real control in one of its parts makes
// the whole of it the target: the attributes add no keys, no states and no
// focus ring. One finding per tag, at the first such attribute.
func (c *Checker) CheckHostControl(file string, tags []Tag) []Finding {
	var out []Finding
	for _, t := range tags {
		el, ok := c.lib.cat.Element(t.Name)
		if !ok || el.Linked == nil || el.Linked.Host == "" || t.Mention {
			continue
		}
		for _, a := range t.Attrs {
			name := strings.ToLower(a.Name)
			value := strings.ToLower(strings.TrimSpace(a.Value))
			// A literal 0 is known in an expression too (`tabIndex={0}`, `:tabindex="0"`).
			role := name == "role" && !a.Dynamic && (value == "button" || value == "link")
			if !role && (name != "tabindex" || value != "0") {
				continue
			}
			out = append(out, Finding{File: file, Line: a.Line, Col: a.Col, Rule: RuleHostControl, Tag: t.Name, Attr: a.Name, Value: a.Value,
				Message: fmt.Sprintf("%s=%q does not make <%s> a control: it gets no pointer, hover, focus ring or keys; instead %s", name, value, t.Name, el.Linked.Host)})
			break
		}
	}
	return out
}

// saveBarAttribute is what the application writes on <html> while a save bar is shown.
const saveBarAttribute = "data-void-save-bar"

// CheckSaveBar warns about a save bar that is shown on a page whose <html> has
// no data-void-save-bar: the window keeps no room for the bar, and a control
// reached with Tab can stop under it. Only a source that holds the whole page
// is judged, and only a bar that is shown as written: no `hidden`, directive
// or spread on it, and no `hidden` on a void-* element around it. A source that
// names the attribute anywhere (in its script, for one) writes it itself. It is
// a warning, because a script of another file may write it, and because the
// page may scroll in an element of its own, where the attribute does nothing.
func CheckSaveBar(file string, src []byte, tags []Tag) []Finding {
	if bytes.Contains(src, []byte(saveBarAttribute)) || bytes.Contains(src, []byte("voidSaveBar")) {
		return nil
	}
	hides := func(attrs []AttrToken) bool {
		return slices.ContainsFunc(attrs, func(a AttrToken) bool {
			return a.Name == "hidden" || a.Syntax == SyntaxDirective || a.Syntax == SyntaxSpread
		})
	}
	spread := func(a AttrToken) bool { return a.Syntax == SyntaxSpread }
	var out []Finding
	for _, t := range tags {
		if t.Name != "void-save-bar" || t.Mention || t.Page == nil || slices.ContainsFunc(t.Page.Attrs, spread) || hides(t.Attrs) {
			continue
		}
		if slices.ContainsFunc(t.Ancestors, func(a Ancestor) bool { return hides(a.Attrs) }) {
			continue
		}
		out = append(out, Finding{File: file, Line: t.Line, Col: t.Col, Rule: RuleMissingAttribute, Tag: t.Name, Attr: saveBarAttribute, Severity: SeverityWarning,
			Message: "<void-save-bar> is shown and <html> has no data-void-save-bar, so the window keeps no room for the bar and a control reached with Tab can stop under it; write <html data-void-save-bar> while the bar is shown, and remove it when the bar is hidden or leaves the page"})
	}
	return out
}

// CheckBareText hints at text directly in the <void-row-text> of a <void-row>
// (or of the <void-identity> in one) that has a control beside the text: CSS
// can measure an element, not bare text. Only a row is judged, so the text of a
// list item or a table cell is not, nor is a row inside one.
func (c *Checker) CheckBareText(file string, tags []Tag) []Finding {
	el, ok := c.lib.cat.Element("void-row")
	if !ok || el.Linked == nil {
		return nil
	}
	var out []Finding
	for _, t := range tags {
		if t.Name != "void-row-text" || t.Mention || !t.Closed || !t.Content.BareText || t.ParentIndex < 0 {
			continue
		}
		text := t // the child of the row that holds the text
		if tags[t.ParentIndex].Name == "void-identity" {
			text = tags[t.ParentIndex]
		}
		if text.ParentIndex < 0 {
			continue
		}
		row := tags[text.ParentIndex]
		if row.Name != el.Tag || !row.Closed || controlsIn(row, el.Linked) <= controlsIn(text, el.Linked) {
			continue
		}
		if slices.ContainsFunc(t.Ancestors, func(a Ancestor) bool { return a.Name == "void-table" || a.Name == "void-list-item" }) {
			continue
		}
		out = append(out, Finding{
			File: file, Line: t.Line, Col: t.Col, Rule: RuleBareText, Tag: t.Name, Severity: SeverityWarning,
			Message: "<void-row-text> has text that is in no element, so the row cannot tell how wide the text is and may put its control on a second line though there is room beside it; put each line in an element, such as <void-row-text><span>Label</span></void-row-text>",
		})
	}
	return out
}

// partOf returns the component (or part) that t is a part of, and its entry there.
func (c *Checker) partOf(t Tag) (string, *Part) {
	for _, owner := range c.lib.sup.Parents[t.Name] {
		if el, ok := c.lib.cat.Element(owner); ok {
			if part, _ := el.Parts.Part(t.Name); part != nil {
				return owner, part
			}
		}
	}
	return "", nil
}

// CheckShared reports one element that is the trigger of two components (a
// <void-collapsible-trigger> as the control of a <void-popover-trigger>): both
// write its aria-expanded and aria-controls, and one press acts on both.
func (c *Checker) CheckShared(file string, tags []Tag) []Finding {
	var out []Finding
	for _, t := range tags {
		if t.Mention || t.ParentIndex < 0 || t.ParentIndex >= len(tags) {
			continue
		}
		inner, control := c.partOf(t)
		if control == nil || control.Sole == "" {
			continue
		}
		wrapper := tags[t.ParentIndex]
		outer, part := c.partOf(wrapper)
		if part == nil || !part.Opens {
			continue
		}
		out = append(out, Finding{File: file, Line: t.Line, Col: t.Col, Rule: RuleNestedControl, Tag: t.Name,
			Message: fmt.Sprintf("<%s> is the control of <%s>, so one element is the trigger of both a <%s> and a <%s>: it can say which is open (aria-expanded, aria-controls) for one only, and a press acts on both; instead %s", t.Name, wrapper.Name, inner, outer, control.Sole)})
	}
	return out
}

// CheckParts validates the explicit parts (#52) of every component in one
// scanned source: a required part that is missing, a void-* child that is not
// a part where the component takes only parts (usually the implicit form the
// parts replaced: a bare <void-button> where a trigger part belongs), a part
// repeated more often than allowed, and parts out of order. A component whose
// end tag was not found, or whose content holds template expressions (its
// parts may come from them), is not checked for missing parts.
func (c *Checker) CheckParts(file string, tags []Tag) []Finding {
	children := make([][]int, len(tags))
	for i, t := range tags {
		if t.ParentIndex >= 0 && t.ParentIndex < len(tags) {
			children[t.ParentIndex] = append(children[t.ParentIndex], i)
		}
	}
	var out []Finding
	for i, t := range tags {
		el, ok := c.lib.cat.Element(t.Name)
		if !ok || el.Parts == nil {
			continue
		}
		p := el.Parts
		fix := ""
		if p.Skeleton != "" {
			fix = "; correct markup: " + p.Skeleton
		}
		legacy := ""
		if p.Legacy != nil && p.Legacy.Children != "" {
			legacy = "; " + p.Legacy.Children
		}
		f := func(rule Rule, msg string, args ...any) Finding {
			return Finding{File: file, Line: t.Line, Col: t.Col, Rule: rule, Tag: t.Name, Message: fmt.Sprintf(msg, args...)}
		}
		counts := map[string]int{}
		last, ordered := -1, true
		for _, ci := range children[i] {
			child := tags[ci]
			part, idx := p.Part(child.Name)
			if part == nil {
				// A removed tag is reported once, by legacy-markup.
				_, removed := c.lib.sup.Removed[child.Name]
				// A part of another component is reported once, by invalid-parent.
				_, misplaced := c.lib.sup.Parents[child.Name]
				if p.Children == "parts" && !removed && !misplaced && !slices.Contains(p.Also, child.Name) {
					out = append(out, Finding{
						File: file, Line: child.Line, Col: child.Col, Rule: RuleUnknownChild, Tag: child.Name,
						Message: fmt.Sprintf("<%s> is not a part of <%s>, which takes only %s%s%s", child.Name, t.Name, joinTags(p.Tags()), legacy, fix),
					})
				}
				continue
			}
			counts[child.Name]++
			if idx < last {
				ordered = false
			}
			if idx > last {
				last = idx
			}
		}
		if t.Closed && !t.Dynamic {
			for _, part := range p.Parts {
				if part.Required && counts[part.Tag] == 0 {
					out = append(out, f(RuleMissingPart, "<%s> has no <%s>, which it needs%s%s", t.Name, part.Tag, legacy, fix))
				}
				if counts[part.Tag] > 0 {
					continue
				}
				for _, a := range t.Attrs {
					if a.Dynamic || !slices.Contains(part.NeededBy, a.Name) {
						continue
					}
					if part.NeededWhy != "" {
						out = append(out, f(RuleMissingPart, "%s on <%s> needs a <%s>, and there is none; %s", a.Name, t.Name, part.Tag, part.NeededWhy))
					} else {
						out = append(out, f(RuleMissingPart, "%s on <%s> does nothing without a <%s>, and there is none%s", a.Name, t.Name, part.Tag, fix))
					}
				}
			}
		}
		for _, part := range p.Parts {
			if part.Max > 0 && counts[part.Tag] > part.Max {
				out = append(out, f(RulePartMisuse, "<%s> has %d <%s> parts; it takes at most %d%s", t.Name, counts[part.Tag], part.Tag, part.Max, fix))
			}
		}
		if p.Ordered && !ordered {
			var present []string
			for _, tag := range p.Tags() {
				if counts[tag] > 0 {
					present = append(present, tag)
				}
			}
			out = append(out, f(RulePartMisuse, "the parts of <%s> are out of order; write them as %s, in that order%s", t.Name, joinTags(present), fix))
		}
	}
	return out
}
