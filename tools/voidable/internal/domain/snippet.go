package domain

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"unicode"
)

// SnippetSource says where an example came from.
type SnippetSource string

const (
	// SnippetSupplement is a hand-written stand-in example.
	SnippetSupplement SnippetSource = "supplement"
	// SnippetSynthesized is built from the manifest alone.
	SnippetSynthesized SnippetSource = "synthesized"
)

// SnippetLangs are the languages Snippet can emit.
var SnippetLangs = []Lang{LangHTML, LangJSX, LangHEEx, LangERB, LangBlade}

// Snippet is an example usage in one language.
type Snippet struct {
	Tag    string        `json:"tag"`
	Lang   Lang          `json:"lang"`
	Source SnippetSource `json:"source"`
	Code   string        `json:"code"`
}

// Snippet renders an example usage of tag in lang.
func (l *Library) Snippet(ctx context.Context, tag string, lang Lang) (*Snippet, error) {
	return l.snippet(ctx, tag, lang, true)
}

// Markup renders the example markup alone, without the event-wiring example
// that Snippet appends. The docs site renders it live.
func (l *Library) Markup(ctx context.Context, tag string, lang Lang) (*Snippet, error) {
	return l.snippet(ctx, tag, lang, false)
}

// snippet renders the example; wiring adds the event listener example.
func (l *Library) snippet(ctx context.Context, tag string, lang Lang, wiring bool) (*Snippet, error) {
	e, err := l.Lookup(tag)
	if err != nil {
		return nil, err
	}
	switch lang {
	case LangHTML, LangJSX, LangHEEx, LangERB, LangBlade:
	default:
		return nil, fmt.Errorf("%w %q for snippets (use html, jsx, heex, erb or blade)", ErrUnknownLang, lang)
	}
	var nodes []*Node
	src := SnippetSynthesized
	// A part has no example of its own: its component's example shows it in place.
	if _, own := l.sup.Snippets[e.Tag]; !own && e.PartOf != "" {
		root := e
		for root.PartOf != "" {
			parent, ok := l.cat.Element(root.PartOf)
			if !ok {
				break
			}
			root = parent
		}
		if root != e {
			return l.snippet(ctx, root.Tag, lang, wiring)
		}
	}
	if html, ok := l.sup.Snippets[e.Tag]; ok && l.parser != nil {
		if nodes, err = l.parser.ParseFragment(ctx, html); err != nil {
			return nil, fmt.Errorf("parse snippet for %s: %w", e.Tag, err)
		}
		src = SnippetSupplement
	} else {
		nodes = []*Node{synthesize(e)}
	}
	r := snippetRenderer{lib: l, lang: lang, root: e}
	var b strings.Builder
	for _, n := range nodes {
		r.node(&b, n, 0, n.Tag == e.Tag)
	}
	if tail := r.eventTail() + r.pageTail(); wiring && tail != "" {
		b.WriteString(tail)
	}
	return &Snippet{Tag: e.Tag, Lang: lang, Source: src, Code: strings.TrimRight(b.String(), "\n") + "\n"}, nil
}

// synthesize builds a minimal example from the manifest: the element with
// its first enumerated attribute set to a non-default value.
func synthesize(e *Element) *Node {
	n := &Node{Tag: e.Tag}
	for _, a := range e.Attributes {
		if a.Kind != KindEnum {
			continue
		}
		for _, v := range a.Values {
			if v != a.Default {
				n.Attrs = append(n.Attrs, NodeAttr{Name: a.Name, Value: v})
				return n
			}
		}
	}
	return n
}

type snippetRenderer struct {
	lib  *Library
	lang Lang
	root *Element
}

// firstEvent returns the root's most useful event and an example detail access:
// the first event that is not an overlay's void-open / void-close (a dropdown's
// void-select, say), else void-close, else the first event.
func (r snippetRenderer) firstEvent() (*Event, string) {
	if len(r.root.Events) == 0 {
		return nil, ""
	}
	ev := &r.root.Events[0]
	rank := func(name string) int {
		switch name {
		case "void-open":
			return 2
		case "void-close":
			return 1
		}
		return 0
	}
	for i := range r.root.Events {
		if rank(r.root.Events[i].Name) < rank(ev.Name) {
			ev = &r.root.Events[i]
		}
	}
	access := "e.detail"
	if len(ev.Fields) > 0 {
		access += "." + ev.Fields[0].Name
	}
	return ev, access
}

// node writes n on lines of its own at depth: an element that holds only
// elements puts each on its own line, and one that holds text is written by
// inline, so that no white space is added to or taken from the text.
func (r snippetRenderer) node(b *strings.Builder, n *Node, depth int, isRoot bool) {
	ind := strings.Repeat("  ", depth)
	if n.Tag == "" {
		if t := strings.TrimSpace(n.Text); t != "" {
			b.WriteString(ind + textEscaper.Replace(t) + "\n")
		}
		return
	}
	hasElement, hasText := false, false
	for _, c := range n.Children {
		if c.Tag != "" {
			hasElement = true
		} else if strings.TrimSpace(c.Text) != "" {
			hasText = true
		}
	}
	b.WriteString(ind)
	if hasText || !hasElement || keepsSpace(n.Tag) {
		r.inline(b, n, isRoot, false)
		b.WriteString("\n")
		return
	}
	name := r.open(b, n, isRoot)
	b.WriteString(">\n")
	for _, c := range n.Children {
		r.node(b, c, depth+1, false)
	}
	b.WriteString(ind + "</" + name + ">\n")
}

// inline writes n and its content without adding white space. Text is written
// as it is in the example; only a run of white space with a line break in it,
// which is there for the layout of the example's file, becomes one space (none
// at the ends of the element), because JSX drops such a run. In a <pre> or a
// <textarea> (verbatim) nothing changes.
func (r snippetRenderer) inline(b *strings.Builder, n *Node, isRoot, verbatim bool) {
	name := r.open(b, n, isRoot)
	verbatim = verbatim || keepsSpace(n.Tag)
	var content strings.Builder
	for i, c := range n.Children {
		if c.Tag != "" {
			r.inline(&content, c, false, verbatim)
			continue
		}
		t := c.Text
		if !verbatim {
			t = layoutSpace.ReplaceAllString(t, "\n")
			if i == 0 {
				t = strings.TrimPrefix(t, "\n")
			}
			if i == len(n.Children)-1 {
				t = strings.TrimSuffix(t, "\n")
			}
			t = strings.ReplaceAll(t, "\n", " ")
		}
		content.WriteString(textEscaper.Replace(t))
	}
	switch {
	case content.Len() == 0 && (r.lang == LangJSX || r.lang == LangHEEx):
		b.WriteString(" />")
	case content.Len() == 0 && isVoidHTML(n.Tag):
		b.WriteString(">")
	default:
		b.WriteString(">" + content.String() + "</" + name + ">")
	}
}

// open writes the start of n's tag, up to its attributes, and returns the
// name to close it with.
func (r snippetRenderer) open(b *strings.Builder, n *Node, isRoot bool) string {
	name := n.Tag
	el, isVoid := r.lib.cat.Element(n.Tag)
	if r.lang == LangHEEx && isVoid && !el.CSSOnly {
		name = "." + FunctionName(n.Tag)
	}
	if r.lang == LangBlade && isVoid && !el.CSSOnly {
		name = "x-voidable::" + strings.TrimPrefix(n.Tag, "void-")
	}
	b.WriteString("<" + name)
	for _, a := range n.Attrs {
		b.WriteString(" " + r.attr(el, a))
	}
	if isRoot {
		b.WriteString(r.rootEventAttrs())
	}
	return name
}

// layoutSpace is a run of white space with a line break in it.
var layoutSpace = regexp.MustCompile(`[ \t]*[\r\n]\s*`)

// textEscaper writes parsed text as markup again.
var textEscaper = strings.NewReplacer("&", "&amp;", "<", "&lt;")

// keepsSpace says whether white space in the element is content in plain HTML.
func keepsSpace(tag string) bool {
	return tag == "pre" || tag == "textarea"
}

func (r snippetRenderer) attr(el *Element, a NodeAttr) string {
	name := a.Name
	switch r.lang {
	case LangJSX:
		switch name {
		case "class":
			name = "className"
		case "for":
			name = "htmlFor"
		}
	case LangHEEx:
		if el != nil && !el.CSSOnly {
			if ma, ok := el.Attribute(a.Name); ok {
				name = AssignName(*ma)
			}
		}
	}
	if a.Bare {
		return name
	}
	return name + `="` + strings.ReplaceAll(a.Value, `"`, "&quot;") + `"`
}

func (r snippetRenderer) rootEventAttrs() string {
	ev, access := r.firstEvent()
	if ev == nil {
		return ""
	}
	switch r.lang {
	case LangJSX:
		return fmt.Sprintf(" on%s={(e) => console.log(%s)}", ev.Name, access)
	case LangERB:
		return fmt.Sprintf(` data-controller="void-event" data-void-event-events-value="%s" data-action="%s->my-controller#handle"`, ev.Name, ev.Name)
	}
	return ""
}

// eventTail adds wiring that does not live on the element itself.
func (r snippetRenderer) eventTail() string {
	ev, access := r.firstEvent()
	if ev == nil {
		return ""
	}
	switch r.lang {
	case LangHTML:
		return fmt.Sprintf("<script type=\"module\">\n  document.querySelector('%s')\n    .addEventListener('%s', (e) => console.log(%s));\n</script>\n", r.root.Tag, ev.Name, access)
	case LangHEEx:
		return fmt.Sprintf("<%%!-- Use phx-click / phx-change where they apply; else add events={[\"%s\"]} to bridge it (the VoidEvent hook), and handle_event(\"%s\", %s, socket) receives the detail. --%%>\n", ev.Name, ev.Name, elixirDetail(ev))
	case LangBlade:
		return fmt.Sprintf("{{-- Alpine: add x-void-on:%s=\"handle($event.detail)\" to the tag, or void_attrs('%s', 'handler') from voidable/laravel. --}}\n", ev.Name, ev.Name)
	case LangERB:
		return fmt.Sprintf("<%%# Stimulus: my-controller#handle receives event.detail %s. Helper: void_attrs(\"%s\", \"my-controller#handle\") %%>\n", ev.Detail, ev.Name)
	}
	return ""
}

// pageTail says what the application writes on <html> for the element to work.
func (r snippetRenderer) pageTail() string {
	if r.root.Tag != "void-save-bar" && r.root.Tag != "void-save-bar-status" {
		return ""
	}
	const text = "While the bar is shown, <html> has " + saveBarAttribute + ", or a field with focus can be under the bar: document.documentElement.toggleAttribute('" + saveBarAttribute + "', shown). Remove it when the bar leaves the page."
	switch r.lang {
	case LangJSX:
		return "{/* " + text + " */}\n"
	case LangHEEx:
		return "<%!-- " + text + " --%>\n"
	case LangBlade:
		return "{{-- " + text + " --}}\n"
	case LangERB:
		return "<%# " + text + " %>\n"
	}
	return "<!-- " + text + " -->\n"
}

func elixirDetail(ev *Event) string {
	if len(ev.Fields) == 0 {
		return "_params"
	}
	var parts []string
	for _, f := range ev.Fields {
		parts = append(parts, fmt.Sprintf("%q => %s", f.Name, SnakeCase(f.Name)))
	}
	return "%{" + strings.Join(parts, ", ") + "}"
}

func isVoidHTML(tag string) bool {
	switch tag {
	case "input", "br", "hr", "img", "meta", "link", "source", "col", "wbr":
		return true
	}
	return false
}

// FunctionName is the Elixir/PHP-friendly component name for a tag:
// void-status-dot -> status_dot.
func FunctionName(tag string) string {
	return strings.ReplaceAll(strings.TrimPrefix(tag, "void-"), "-", "_")
}

// AssignName is the snake_case assign/prop name for an attribute, derived
// from the JS field name when there is one (collapsedWidth -> collapsed_width).
func AssignName(a Attribute) string {
	if a.Field != "" {
		return SnakeCase(a.Field)
	}
	return SnakeCase(a.Name)
}

// SnakeCase converts camelCase or kebab-case to snake_case.
func SnakeCase(s string) string {
	var b strings.Builder
	for i, r := range s {
		switch {
		case r == '-':
			b.WriteByte('_')
		case unicode.IsUpper(r):
			if i > 0 {
				b.WriteByte('_')
			}
			b.WriteRune(unicode.ToLower(r))
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}
