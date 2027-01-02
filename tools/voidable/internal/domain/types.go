// Package domain holds the Voidable library model (elements, attributes,
// events), the services built on it (reference, check, snippet) and the
// ports that infrastructure adapters implement. Stdlib only.
package domain

import (
	"fmt"
	"sort"
	"strings"
)

// ValueKind classifies an attribute's type text.
type ValueKind string

const (
	KindString  ValueKind = "string"
	KindBoolean ValueKind = "boolean"
	KindNumber  ValueKind = "number"
	KindEnum    ValueKind = "enum"
	KindOther   ValueKind = "other"
)

// Attribute is an HTML attribute an element observes.
type Attribute struct {
	Name        string    `json:"name"`
	Field       string    `json:"field,omitempty"`
	Type        string    `json:"type"`
	Kind        ValueKind `json:"kind"`
	Values      []string  `json:"values,omitempty"`
	Nullable    bool      `json:"nullable,omitempty"`
	Default     string    `json:"default,omitempty"`
	Description string    `json:"description,omitempty"`
}

// Slot is a named slot an element projects children into. The default
// slot has an empty Name.
type Slot struct {
	Name        string `json:"name,omitempty"`
	Description string `json:"description,omitempty"`
}

// Property is a public JavaScript property. Attribute is empty for
// property-only members (arrays, objects).
type Property struct {
	Name        string `json:"name"`
	Attribute   string `json:"attribute,omitempty"`
	Type        string `json:"type"`
	Default     string `json:"default,omitempty"`
	Reflects    bool   `json:"reflects,omitempty"`
	Description string `json:"description,omitempty"`
}

// Field is one member of an event detail object.
type Field struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

// Event is a CustomEvent an element dispatches (or that bubbles to it from
// a child of the same family).
type Event struct {
	Name        string  `json:"name"`
	Detail      string  `json:"detail,omitempty"`
	Fields      []Field `json:"fields,omitempty"`
	Description string  `json:"description,omitempty"`
}

// Element is one registered custom element.
type Element struct {
	Tag         string      `json:"tag"`
	Class       string      `json:"class"`
	Module      string      `json:"module"`
	Description string      `json:"description,omitempty"`
	Attributes  []Attribute `json:"attributes"`
	Properties  []Property  `json:"properties"`
	Events      []Event     `json:"events"`
	Slots       []Slot      `json:"slots,omitempty"`

	// AllowedParents, RequiredChildren and AttrHints come from the manifest
	// (voidParents, voidRequires, voidHints; the build writes them from
	// packages/ui/cem/supplement.js). The library merges them into the
	// Supplement so the checker, reference and skill read one place.
	AllowedParents   []string          `json:"-"`
	RequiredChildren []string          `json:"-"`
	AttrHints        map[string]string `json:"-"`
	// Name says what gives the element an accessible name (voidName in the
	// manifest, source accessibleName in packages/ui/cem/supplement.js); nil
	// when the element needs none.
	Name *NameRule `json:"name,omitempty"`

	// CSSOnly marks a styled element: a void-* tag that @voidable/theme
	// styles and @voidable/ui never registers. It has no JavaScript, no
	// properties and no events. The page patterns are declared in the
	// supplement; the CSS-only parts of components come from the manifest's
	// voidParts.
	CSSOnly bool `json:"cssOnly,omitempty"`
	// Addon marks an element an opt-in package registers, not @voidable/ui.
	Addon bool `json:"addon,omitempty"`

	// Parts is the element's explicit parts (#52), from the manifest's
	// voidParts: on a component, and on a part that has parts of its own.
	Parts *Parts `json:"parts,omitempty"`
	// PartOf is the component (or part) this element is a part of.
	PartOf string `json:"partOf,omitempty"`
	// Removed is advice for tags this component's parts replaced (from
	// voidParts.legacy.tags), keyed by the removed tag.
	Removed map[string]string `json:"-"`
	// Guesses are tags people write for this element that do not exist
	// (voidGuesses in the manifest: void-time-input for void-time-picker).
	Guesses []string `json:"-"`
	// Native is the native control the author writes inside the component
	// (voidNative in the manifest: `<select>` in `<void-select>`), or nil.
	Native *NativeControl `json:"native,omitempty"`
	// Natives is advice for native elements written in this part by habit
	// (voidParts legacy.natives: `<optgroup>` in a picker's list), keyed by the
	// native element.
	Natives map[string]string `json:"-"`
	// Linked is set when the component can be one link or button as a whole
	// (voidLinked in the manifest, #116), or nil.
	Linked *LinkedControl `json:"linked,omitempty"`
	// Renamed is what was renamed or removed on this element in 0.8 (#23),
	// from the manifest's voidRenamed (source: `renamed` in
	// packages/ui/cem/supplement.js).
	Renamed *Renamed `json:"-"`
	// Messages are the words the component writes itself (accessible names,
	// placeholders, errors), from the manifest's voidMessages (source:
	// packages/ui/cem/messages-meta.js and src/messages.ts, #29): the English
	// default and what replaces it on an element.
	Messages []Message `json:"messages,omitempty"`
	// Keys are the element's key actions and their default keys (#90), from
	// the manifest's voidKeys (source: src/keymaps/ and cem/keys-meta.js).
	// Nil when the element handles no keys of its own.
	Keys *Keys `json:"keys,omitempty"`
}

// Keys is what an element's `keys` attribute can rebind or turn off, and the
// keys that are not its to remap.
type Keys struct {
	Intro   string      `json:"intro,omitempty"`
	Note    string      `json:"note,omitempty"`
	Actions []KeyAction `json:"actions"`
	// Browser lists keys that belong to a native control the element wraps (or
	// to focus itself); they cannot be remapped.
	Browser []KeyRow `json:"browser,omitempty"`
}

// KeyAction is one named action with its default bindings. Keys are the
// bindings as written (`ArrowInlineEnd` follows the reading direction),
// Labels the same for a reader.
type KeyAction struct {
	Action      string   `json:"action"`
	Keys        []string `json:"keys"`
	Labels      []string `json:"labels"`
	Description string   `json:"description"`
	// Essential: without a key for it the control can become unusable from
	// the keyboard (`close` on a modal, `activate` on a button).
	Essential bool `json:"essential,omitempty"`
}

// KeyRow is one key the browser owns.
type KeyRow struct {
	Keys   string `json:"keys"`
	Action string `json:"action"`
}

// Action returns the named action.
func (k *Keys) Action(name string) (KeyAction, bool) {
	if k != nil {
		for _, a := range k.Actions {
			if a.Action == name {
				return a, true
			}
		}
	}
	return KeyAction{}, false
}

// Message is one built-in string of a component: its key in the messages
// registry (`@voidable/ui/messages`), the English it starts as and what an
// author writes to replace it on one element.
type Message struct {
	Key      string           `json:"key"`
	Default  string           `json:"default"`
	Override *MessageOverride `json:"override"`
}

// MessageOverride says what replaces a Message on an element: an attribute
// (of the element, or of the part On), or a part the author writes. A nil
// override means only registerMessages changes it.
type MessageOverride struct {
	Attribute string `json:"attribute,omitempty"`
	On        string `json:"on,omitempty"`
	Part      string `json:"part,omitempty"`
}

// String says it in a phrase: "aria-label", "aria-label on <x>", "a <x> part" or "registerMessages() only".
func (o *MessageOverride) String() string {
	switch {
	case o == nil:
		return "registerMessages() only"
	case o.Part != "":
		return "a <" + o.Part + "> part"
	case o.On != "":
		return o.Attribute + " on <" + o.On + ">"
	}
	return o.Attribute
}

// NativeControl is a native element a component enhances in place: Tag must
// be inside it, and Fix is the correct markup when it is missing.
type NativeControl struct {
	Tag string `json:"tag"`
	// Or is a second element that will do (`<audio>` for `<video>`).
	Or  string `json:"or,omitempty"`
	Fix string `json:"fix"`
}

// LinkedControl says a component can be one link or one button as a whole
// (#116, `<void-card>`): the author writes the control inside Part, never
// wraps the component in a link or button, and a linked component holds no
// second control, except in the parts named by Beside (and not in a part inside
// them, such as the title), which the theme lays above the link. Controls are the void-* tags that count as a control
// besides the native ones; Fix is the correct markup. Host, when set, is what
// to write instead of making the component itself the control with a role or
// tabindex="0".
type LinkedControl struct {
	Part     string   `json:"part"`
	Beside   []string `json:"beside,omitempty"`
	Controls []string `json:"controls"`
	Fix      string   `json:"fix"`
	Host     string   `json:"host,omitempty"`
}

// RenamedAttribute is one attribute renamed or removed in 0.8 (#23).
type RenamedAttribute struct {
	// To is the new attribute, written with the same value.
	To string `json:"to,omitempty"`
	// Values is the replacement markup for one old value ("" is the
	// attribute written with no value).
	Values map[string]string `json:"values,omitempty"`
	// Fix is what to do when neither applies.
	Fix string `json:"fix,omitempty"`
}

// Replacement is the markup to write instead of the old attribute with value
// (hasValue false: written with no value).
func (r RenamedAttribute) Replacement(value string, hasValue bool) string {
	key := value
	if !hasValue {
		key = ""
	}
	if v, ok := r.Values[key]; ok {
		return v
	}
	if r.To != "" {
		if key == "" {
			return r.To
		}
		return fmt.Sprintf("%s=%q", r.To, value)
	}
	return r.Fix
}

// Renames reports whether the old attribute (with value) has a replacement
// to write, rather than advice for a removed one.
func (r RenamedAttribute) Renames(value string, hasValue bool) bool {
	key := value
	if !hasValue {
		key = ""
	}
	_, ok := r.Values[key]
	return ok || r.To != ""
}

// Renamed is what was renamed or removed on one element in 0.8 (#23).
type Renamed struct {
	Attributes map[string]RenamedAttribute `json:"attributes,omitempty"`
	// Values maps an attribute to its renamed values (old -> new).
	Values map[string]map[string]string `json:"values,omitempty"`
	// Events maps a removed event to what to listen for instead.
	Events map[string]string `json:"events,omitempty"`
	// Since dates the renames the table did not begin with (see RenamedSince).
	Since *RenamedSince `json:"since,omitempty"`
}

// RenamedSince is the release each rename was made in, where it is not the
// release the table began with (0.8): attributes, attributes with renamed
// values, and events, by name, as written in the supplement's `since`.
type RenamedSince struct {
	Attributes map[string]string `json:"attributes,omitempty"`
	Values     map[string]string `json:"values,omitempty"`
	Events     map[string]string `json:"events,omitempty"`
}

// FirstRenamedRelease is the release the renamed table began with: a rename it
// does not date was made in it.
const FirstRenamedRelease = "0.8"

func releaseOf(dated func(*RenamedSince) map[string]string, r *Renamed, name string) string {
	if r != nil && r.Since != nil {
		if v, ok := dated(r.Since)[name]; ok {
			return v
		}
	}
	return FirstRenamedRelease
}

// AttributeRelease is the release the attribute was renamed or removed in.
func (r *Renamed) AttributeRelease(name string) string {
	return releaseOf(func(s *RenamedSince) map[string]string { return s.Attributes }, r, name)
}

// ValueRelease is the release the values of the attribute were renamed in.
func (r *Renamed) ValueRelease(attr string) string {
	return releaseOf(func(s *RenamedSince) map[string]string { return s.Values }, r, attr)
}

// EventRelease is the release the event was removed in.
func (r *Renamed) EventRelease(name string) string {
	return releaseOf(func(s *RenamedSince) map[string]string { return s.Events }, r, name)
}

// Attribute returns the attribute with the given (exact) name.
func (e *Element) Attribute(name string) (*Attribute, bool) {
	for i := range e.Attributes {
		if e.Attributes[i].Name == name {
			return &e.Attributes[i], true
		}
	}
	return nil, false
}

// Property returns the property with the given (exact) name.
func (e *Element) Property(name string) (*Property, bool) {
	for i := range e.Properties {
		if e.Properties[i].Name == name {
			return &e.Properties[i], true
		}
	}
	return nil, false
}

// Event returns the event with the given name.
func (e *Element) Event(name string) (*Event, bool) {
	for i := range e.Events {
		if e.Events[i].Name == name {
			return &e.Events[i], true
		}
	}
	return nil, false
}

// PropertyOnly lists properties that have no attribute.
func (e *Element) PropertyOnly() []Property {
	var out []Property
	for _, p := range e.Properties {
		if p.Attribute == "" {
			out = append(out, p)
		}
	}
	return out
}

// Catalog is the indexed manifest for one library version.
type Catalog struct {
	Version  string
	Elements []Element
	byTag    map[string]int
}

// NewCatalog sorts elements by tag and indexes them.
func NewCatalog(version string, els []Element) *Catalog {
	sorted := append([]Element(nil), els...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].Tag < sorted[j].Tag })
	c := &Catalog{Version: version, Elements: sorted, byTag: make(map[string]int, len(sorted))}
	for i, e := range sorted {
		c.byTag[e.Tag] = i
	}
	return c
}

// With returns a catalog that also holds extra (for the CSS-only elements
// the supplement declares). A tag that is already present is an error.
func (c *Catalog) With(extra []Element) (*Catalog, error) {
	if len(extra) == 0 {
		return c, nil
	}
	for _, e := range extra {
		if _, ok := c.byTag[strings.ToLower(e.Tag)]; ok {
			return nil, fmt.Errorf("%w: supplement declares %s, which the manifest already registers", ErrManifest, e.Tag)
		}
	}
	return NewCatalog(c.Version, append(append([]Element(nil), c.Elements...), extra...)), nil
}

// Registered returns a catalog of the elements @voidable/ui registers,
// without the CSS-only ones (code generators wrap behaviour, and there is
// none to wrap).
func (c *Catalog) Registered() *Catalog {
	var els []Element
	for _, e := range c.Elements {
		if !e.CSSOnly && !e.Addon {
			els = append(els, e)
		}
	}
	return NewCatalog(c.Version, els)
}

// Element looks up a tag.
func (c *Catalog) Element(tag string) (*Element, bool) {
	i, ok := c.byTag[strings.ToLower(tag)]
	if !ok {
		return nil, false
	}
	return &c.Elements[i], true
}

// Guessed is the element people mean by a tag that does not exist, or "".
func (c *Catalog) Guessed(tag string) string {
	for i := range c.Elements {
		for _, g := range c.Elements[i].Guesses {
			if g == tag {
				return c.Elements[i].Tag
			}
		}
	}
	return ""
}

// Tags returns all tags in sorted order.
func (c *Catalog) Tags() []string {
	out := make([]string, len(c.Elements))
	for i, e := range c.Elements {
		out[i] = e.Tag
	}
	return out
}

// Dispatchers returns the tags whose event list contains name.
func (c *Catalog) Dispatchers(event string) []string {
	var out []string
	for _, e := range c.Elements {
		if _, ok := e.Event(event); ok {
			out = append(out, e.Tag)
		}
	}
	return out
}

// NameRule says that an element must have an accessible name and what supplies
// one. It is data from the manifest: the checker has no list of tags.
type NameRule struct {
	// Attributes of the element itself that name it. A non-empty or dynamic
	// value counts.
	Attributes []string `json:"attributes"`
	// Content is true when the element's own text (or a named icon inside it)
	// names it.
	Content bool `json:"content,omitempty"`
	// Parts are descendant part elements whose presence names the element (a
	// dialog's title part).
	Parts []string `json:"parts,omitempty"`
	// Ancestors name the element when an enclosing element has the tag and
	// carries one of the attributes (none listed: the tag alone is enough).
	// The tag `label` is the native element.
	Ancestors []NameAncestor `json:"ancestors,omitempty"`
	// Hint is one sentence on what to do about it.
	Hint string `json:"hint,omitempty"`
}

// NameAncestor is one enclosing element that can name its descendant.
type NameAncestor struct {
	Tag        string   `json:"tag"`
	Attributes []string `json:"attributes,omitempty"`
}
