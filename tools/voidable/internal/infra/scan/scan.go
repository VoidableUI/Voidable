// Package scan implements a tolerant scanner for `<void-*>` start tags in
// HTML and the template languages agents produce (ERB, HEEx, Blade,
// JSX/TSX, Astro, Vue, Svelte, Lit tagged templates, Markdown fences). It
// does not parse any language fully: it finds tags, splits attributes,
// skips template expressions it cannot evaluate and strips framework
// binding prefixes.
package scan

import (
	"bytes"
	"context"
	"regexp"
	"slices"
	"sort"
	"strings"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// Scanner implements domain.MarkupScanner and domain.StyleScanner.
type Scanner struct {
	// React maps the name of each export of @voidable/ui-react to the element
	// it wraps. When set, a JSX source's imported wrappers are returned as
	// those elements; when nil, a component is left as one whose output is not
	// known.
	React map[string]string
}

var tagNameRe = regexp.MustCompile(`^void-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`)

// region is a byte range with its own dialect (a Markdown code fence).
type region struct {
	start, end int
	lang       domain.Lang
}

// Scan returns every void-* start tag in src.
func (sc Scanner) Scan(_ context.Context, src []byte, lang domain.Lang) ([]domain.Tag, error) {
	s := &state{src: src, lines: lineStarts(src)}
	if lang == domain.LangJSX && len(sc.React) > 0 {
		s.src, s.edits = unwrapReact(src, sc.React)
		src = s.src
	}
	regions := []region{{0, len(src), lang}}
	if lang == domain.LangMarkdown {
		regions = fences(src)
	}
	for _, r := range regions {
		if r.lang == domain.LangCSS {
			continue // ScanStyles reads it
		}
		s.done = append(s.done, s.scanRegion(r)...)
	}
	return s.done, nil
}

type state struct {
	src   []byte
	lines []int
	// edits are where src differs from the file, whose lines are in lines.
	edits []edit
	// done holds the tags of earlier regions, so ParentIndex indexes the
	// whole result.
	done []domain.Tag
}

func lineStarts(src []byte) []int {
	out := []int{0}
	for i, c := range src {
		if c == '\n' {
			out = append(out, i+1)
		}
	}
	return out
}

func (s *state) pos(off int) (int, int) {
	off = original(s.edits, off)
	i := sort.Search(len(s.lines), func(i int) bool { return s.lines[i] > off }) - 1
	return i + 1, off - s.lines[i] + 1
}

var fenceRe = regexp.MustCompile("^\\s*(```+|~~~+)\\s*([A-Za-z0-9_+-]*)")

// fences splits Markdown into prose and fenced blocks, each with a dialect
// taken from the fence's info string.
func fences(src []byte) []region {
	var out []region
	cur := region{0, 0, domain.LangMarkdown}
	var fence string
	off := 0
	for _, line := range bytes.SplitAfter(src, []byte("\n")) {
		m := fenceRe.FindSubmatch(line)
		switch {
		case m != nil && fence == "":
			cur.end = off + len(line)
			out = append(out, cur)
			l, err := domain.ParseLang(string(m[2]))
			if err != nil || string(m[2]) == "" {
				l = domain.LangHTML
			}
			fence = string(m[1])
			cur = region{off + len(line), 0, l}
		case m != nil && strings.HasPrefix(string(m[1]), fence[:1]) && len(m[2]) == 0:
			cur.end = off
			out = append(out, cur)
			fence = ""
			cur = region{off, 0, domain.LangMarkdown}
		}
		off += len(line)
	}
	cur.end = len(src)
	return append(out, cur)
}

// frame is one open element the scanner is inside: a void-* element, a
// native <label>, or a framework component (whose output is not known).
type frame struct {
	name  string
	kind  frameKind
	tag   int // index into the region's tags, for kindVoid
	start int // offset just after the start tag
	attrs []domain.AttrToken
	depth int // how many `{` were open at the tag, in a dialect with expressions
}

type frameKind int

const (
	kindVoid frameKind = iota
	kindLabel
	kindComponent
	// kindControl is an open native link (`<a href>`) or `<button>`, which a
	// block component must not sit inside.
	kindControl
)

// closeFrame pops the innermost frame of the kind and name that the end tag
// closes, and everything above it (elements the source left unclosed). It
// returns the frame, or false when none matches.
func closeFrame(stack []frame, kind frameKind, name string) ([]frame, frame, bool) {
	for k := len(stack) - 1; k >= 0; k-- {
		if stack[k].kind == kind && stack[k].name == name {
			return stack[:k], stack[k], true
		}
	}
	return stack, frame{}, false
}

// componentNameIn reads the name of a framework component's tag at src[i]
// (just after `<`): `Field`, `.field`, `Foo.Bar`, `x-field`, `:slot`,
// `svelte:component`. Plain lowercase HTML names are not components.
// Plain HTML and Lit templates have no components, so their tags are never one.
func componentNameIn(src []byte, i int, lang domain.Lang) string {
	if lang == domain.LangHTML || lang == domain.LangLit {
		return ""
	}
	j := i
	for j < len(src) && (isLower(src[j]) || isDigit(src[j]) || src[j] == '-' || src[j] == '_' || src[j] == '.' || src[j] == ':' || (src[j] >= 'A' && src[j] <= 'Z')) {
		j++
	}
	name := string(src[i:j])
	switch {
	case name == "":
		return ""
	case name[0] >= 'A' && name[0] <= 'Z', name[0] == '.', name[0] == ':', strings.HasPrefix(name, "x-"), strings.Contains(name, ":"):
		return name
	}
	return ""
}

func (s *state) scanRegion(r region) []domain.Tag {
	src := s.src[:r.end]
	var tags []domain.Tag
	var stack []frame
	labelFor := map[string]bool{}
	var open []string // the native regions around this point
	var page *domain.Ancestor // the <html> around it
	pageDepth := 0
	base := len(s.done)
	depth := 0
	for i := r.start; i < r.end; i++ {
		if end := skipComment(src, i); end > i {
			i = end - 1
			continue
		}
		if script(r.lang) {
			if end := skipScriptComment(src, i); end > i {
				i = end - 1
				continue
			}
		}
		if src[i] != '<' {
			if expressions(r.lang) {
				switch src[i] {
				case '{':
					depth++
				case '}':
					depth--
				}
			}
			continue
		}
		if r.lang == domain.LangJSX && typeArguments(src, i) {
			continue
		}
		if bytes.HasPrefix(src[i+1:], []byte("/void-")) {
			name := readName(src, i+2)
			var f frame
			var ok bool
			if stack, f, ok = closeFrame(stack, kindVoid, name); ok {
				tags[f.tag].Content = s.analyzeContent(src, f.start, i, r.lang)
				tags[f.tag].Closed = true
				tags[f.tag].Dynamic = dynamicContent(src[f.start:i])
				tags[f.tag].Alternatives = alternatives(src[f.start:i], r.lang)
				if setsContent(tags[f.tag], r.lang) {
					tags[f.tag].Content.Dynamic, tags[f.tag].Dynamic = true, true
				}
			}
			continue
		}
		if bytes.HasPrefix(src[i+1:], []byte("/label")) && i+7 < len(src) && (src[i+7] == '>' || isSpace(src[i+7])) {
			stack, _, _ = closeFrame(stack, kindLabel, "label")
			continue
		}
		for _, native := range []string{"a", "button"} {
			if bytes.HasPrefix(src[i+1:], []byte("/"+native)) && i+2+len(native) < len(src) && (src[i+2+len(native)] == '>' || isSpace(src[i+2+len(native)])) {
				stack, _, _ = closeFrame(stack, kindControl, native)
			}
		}
		if i+1 < len(src) && src[i+1] == '/' {
			if name := componentNameIn(src, i+2, r.lang); name != "" {
				stack, _, _ = closeFrame(stack, kindComponent, name)
			}
			open = closeRegion(open, regionAt(src, i+2))
			if isPage(src, i+2) {
				page = nil
			}
			continue
		}
		if bytes.HasPrefix(src[i+1:], []byte("label")) && i+6 < len(src) && (isSpace(src[i+6]) || src[i+6] == '>') {
			t, next := s.parseTag(src, i, "label", r.lang)
			for _, a := range t.Attrs {
				if (a.Name == "for" || a.Name == "htmlFor") && a.HasValue && !a.Dynamic {
					labelFor[a.Value] = true
				}
			}
			if !t.SelfClosing {
				stack = append(stack, frame{name: "label", kind: kindLabel})
			}
			i = next - 1
			continue
		}
		if name := componentNameIn(src, i+1, r.lang); name != "" {
			t, next := s.parseTag(src, i, name, r.lang)
			if !t.SelfClosing {
				stack = append(stack, frame{name: name, kind: kindComponent})
			}
			i = next - 1
			continue
		}
		skipped := false
		for _, native := range []string{"a", "button"} {
			if bytes.HasPrefix(src[i+1:], []byte(native)) && i+1+len(native) < len(src) && (src[i+1+len(native)] == '>' || isSpace(src[i+1+len(native)])) {
				// A link or button written in backticks in prose is a mention, not an open element.
				if r.lang == domain.LangMarkdown && inInlineCode(src, i) {
					break
				}
				t, next := s.parseTag(src, i, native, r.lang)
				if owner := holder(stack); owner >= 0 && depth <= stack[owner].depth && isControl(native, t.Attrs) {
					tags[stack[owner].tag].NativeControls++
				}
				if !t.SelfClosing && isControl(native, t.Attrs) {
					stack = append(stack, frame{name: native, kind: kindControl})
				}
				i = next - 1
				skipped = true
				break
			}
		}
		if skipped {
			continue
		}
		if name := regionAt(src, i+1); name != "" && !quoted(src, i, r.lang) {
			if owner := holder(stack); name == "main" && owner >= 0 {
				tags[stack[owner].tag].HoldsMain = true
			}
			open = append(open, name)
			continue
		}
		if isPage(src, i+1) && !quoted(src, i, r.lang) {
			t, next := s.parseTag(src, i, readName(src, i+1), r.lang)
			page, pageDepth = &domain.Ancestor{Name: "html", Attrs: t.Attrs}, depth
			i = next - 1
			continue
		}
		if !bytes.HasPrefix(src[i+1:], []byte("void-")) {
			continue
		}
		name := readName(src, i+1)
		end := i + 1 + len(name)
		if !tagNameRe.MatchString(name) || end >= len(src) || !isTagBoundary(src[end]) {
			continue
		}
		t, next := s.parseTag(src, i, name, r.lang)
		t.ParentIndex = -1
		t.Regions = slices.Clone(open)
		if depth == pageDepth {
			t.Page = page
		}
		// `<void-x>` in backticks is a mention in prose or a doc string,
		// not markup: check the name but do not track nesting.
		// So is one that opens a string literal in JSX (`"<void-tree> needs a label"`):
		// JSX writes markup as elements, and an element never follows a quote
		// directly. (Lit sources keep checking it: a string there is often markup
		// for innerHTML.)
		if i > 0 && src[i-1] == '`' && next < len(src) && src[next] == '`' && len(t.Attrs) == 0 ||
			r.lang == domain.LangMarkdown && inInlineCode(src, i) ||
			r.lang == domain.LangJSX && i > 0 && (src[i-1] == '"' || src[i-1] == '\'') {
			t.Mention = true
			tags = append(tags, t)
			i = next - 1
			continue
		}
		for k := len(stack) - 1; k >= 0; k-- {
			if stack[k].kind == kindVoid {
				t.Parent = stack[k].name
				t.ParentIndex = base + stack[k].tag
				t.InExpression = depth > stack[k].depth
				break
			}
			// A framework component (<.void_menu_item>, <x-voidable::menu-item>) between this tag and the
			// void-* element above it renders a void-* element the scan cannot see: the parent is unknown,
			// not that element above.
			if stack[k].kind == kindComponent {
				break
			}
		}
		for k := len(stack) - 1; k >= 0; k-- {
			if stack[k].kind == kindControl {
				t.InControl = stack[k].name
				break
			}
		}
		for _, f := range stack {
			switch f.kind {
			case kindVoid:
				t.Ancestors = append(t.Ancestors, domain.Ancestor{Name: f.name, Attrs: f.attrs})
			case kindLabel:
				t.Ancestors = append(t.Ancestors, domain.Ancestor{Name: "label"})
				t.Labelled = true
			case kindComponent:
				t.InComponent = true
			}
		}
		if t.SelfClosing {
			t.Content = domain.Content{Known: true}
			if setsContent(t, r.lang) {
				t.Content.Dynamic, t.Dynamic = true, true
			}
		} else {
			stack = append(stack, frame{name: name, kind: kindVoid, tag: len(tags), start: next, attrs: t.Attrs, depth: depth})
		}
		tags = append(tags, t)
		i = next - 1
	}
	// A <label for> names the control with that id wherever it sits in the source.
	for i := range tags {
		for _, a := range tags[i].Attrs {
			if a.Name == "id" && a.HasValue && !a.Dynamic && labelFor[a.Value] {
				tags[i].Labelled = true
			}
		}
	}
	return tags
}

// regions are the native elements that divide a page.
var regions = []string{"header", "nav", "main", "section", "article", "dialog"}

// regionAt returns the native region whose name is at src[i] (just after `<` or
// `</`), or "".
func regionAt(src []byte, i int) string {
	name := readName(src, i)
	if end := i + len(name); slices.Contains(regions, name) && end < len(src) && isTagBoundary(src[end]) {
		return name
	}
	return ""
}

// isPage reports whether src[i] (just after `<` or `</`) is the name of the
// `<html>` element.
func isPage(src []byte, i int) bool {
	name := readName(src, i)
	end := i + len(name)
	return name == "html" && end < len(src) && isTagBoundary(src[end])
}

// closeRegion drops the innermost open region of that name and everything
// inside it, or nothing when none is open.
func closeRegion(open []string, name string) []string {
	for k := len(open) - 1; k >= 0; k-- {
		if open[k] == name {
			return open[:k]
		}
	}
	return open
}

// quoted reports whether the `<` at src[i] is in inline code in prose or opens
// a string literal, so it names an element and does not open one.
func quoted(src []byte, i int, lang domain.Lang) bool {
	return lang == domain.LangMarkdown && inInlineCode(src, i) || i > 0 && (src[i-1] == '"' || src[i-1] == '\'')
}

// script reports whether a dialect's source is JavaScript or TypeScript with
// markup inside it (JSX, or Lit tagged templates), so its comments and type
// arguments are not markup.
func script(lang domain.Lang) bool { return lang == domain.LangJSX || lang == domain.LangLit }

// expressions reports whether a dialect writes branches and lists as JavaScript
// expressions in braces (`{ready && <void-button>}`, `{rows.map(...)}`).
func expressions(lang domain.Lang) bool { return script(lang) || lang == domain.LangAstro }

// skipScriptComment returns the offset after a JavaScript comment starting at
// i (`/* ... */`, or `// ...` to the end of the line), or i when there is none.
// A `//` counts only where a comment can start, so the `//` of a URL in text
// (`https://`) or in a string (`'//'`) is not one.
func skipScriptComment(src []byte, i int) int {
	if src[i] != '/' || i+1 >= len(src) {
		return i
	}
	switch src[i+1] {
	case '*':
		if e := bytes.Index(src[i+2:], []byte("*/")); e >= 0 {
			return i + 2 + e + 2
		}
		return len(src)
	case '/':
		if i > 0 && !isSpace(src[i-1]) && !bytes.ContainsRune([]byte(";{}),"), rune(src[i-1])) {
			return i
		}
		if e := bytes.IndexByte(src[i:], '\n'); e >= 0 {
			return i + e
		}
		return len(src)
	}
	return i
}

// typeArguments reports whether the `<` at src[i] opens TypeScript type
// parameters or arguments rather than a JSX element: it follows an identifier
// (`useRef<HTMLElement>(`, `Array<Entry>`, `function sortBy<T>(`, `n<MAX`), or
// the name in it is followed by `,` or `extends` (`<T,>(x: T) => x`,
// `<T extends object>(`), which an element's name never is.
func typeArguments(src []byte, i int) bool {
	// Only an uppercase name can be taken for a component; a lowercase one
	// (`useState<boolean>`) or an end tag glued to text (`Email</label>`) is
	// left to the rest of the scan.
	if i+1 >= len(src) || src[i+1] < 'A' || src[i+1] > 'Z' {
		return false
	}
	if i > 0 && isIdent(src[i-1]) {
		j := i
		for j > 0 && isIdent(src[j-1]) {
			j--
		}
		return string(src[j:i]) != "return"
	}
	j := i + 1
	for j < len(src) && isIdent(src[j]) {
		j++
	}
	if j < len(src) && src[j] == ',' {
		return true
	}
	return bytes.HasPrefix(src[j:], []byte(" extends "))
}

func isIdent(c byte) bool {
	return isLower(c) || isDigit(c) || (c >= 'A' && c <= 'Z') || c == '_' || c == '$'
}

// contentProps are the JSX props that set an element's content from script
// (React's dangerouslySetInnerHTML, Solid's innerHTML and textContent): what the
// element holds is not known from the source.
var contentProps = map[string]bool{
	"dangerouslySetInnerHTML": true, "innerHTML": true, "textContent": true, "innerText": true, "children": true,
}

func setsContent(t domain.Tag, lang domain.Lang) bool {
	if lang != domain.LangJSX {
		return false
	}
	for _, a := range t.Attrs {
		if contentProps[a.Name] {
			return true
		}
	}
	return false
}

// dynamicMarkers start template expressions or directives that can produce
// elements the scanner cannot see.
var dynamicMarkers = [][]byte{
	[]byte("{"), []byte("<%"), []byte("<?"), []byte("@foreach"), []byte("@for("), []byte("@each"), []byte("@if"),
	[]byte("@include"), []byte("@yield"), []byte("<slot"), []byte("<x-slot"), []byte(":for="), []byte("v-for"),
	[]byte("v-if"), []byte("x-for"), []byte("<template"), []byte("<."), []byte("<x-"), []byte("<%="),
}

// holder returns the stack index of the void-* tag that directly holds what is
// written at this point, or -1 when that is a framework component, another
// control or nothing. A <label> in between does not count.
func holder(stack []frame) int {
	for k := len(stack) - 1; k >= 0; k-- {
		switch stack[k].kind {
		case kindVoid:
			return k
		case kindLabel:
			continue
		}
		return -1
	}
	return -1
}

// A branch of a template condition: `<% else %>`, `<% when %>`, `@else`,
// `@case`, `{:else}`, `v-else`, and a clause of a HEEx case (`<% :ok -> %>`).
var (
	branchRe  = regexp.MustCompile(`(?:<%-?\s*|@|\{:|v-)(?:els|when\b|case\b)|->\s*%>`)
	ternaryRe = regexp.MustCompile(`\s\?\s`)
)

// alternatives reports whether content chooses between branches, so its tags
// are not all rendered together.
func alternatives(b []byte, lang domain.Lang) bool {
	return branchRe.Match(b) || (expressions(lang) && ternaryRe.Match(b))
}

// dynamicContent reports whether element content holds a template expression.
func dynamicContent(b []byte) bool {
	for _, m := range dynamicMarkers {
		if bytes.Contains(b, m) {
			return true
		}
	}
	return false
}

// analyzeContent summarises src[from:to], the children of a tag, without
// parsing them: whether there is static text or something that carries a
// name, and whether anything it cannot evaluate may render content.
func (s *state) analyzeContent(src []byte, from, to int, lang domain.Lang) domain.Content {
	c := domain.Content{Known: true}
	b := src[:to]
	// header is how many <th> are open at this point: a checkbox inside one is a select-all.
	header := 0
	// wrapped is how many <void-button> are open at this point.
	wrapped := 0
	// depth is how many elements are open at this point: text at 0 is bare.
	depth := 0
	// around is true when something at depth 0 may write an element around the text.
	around := false
	for i := from; i < to; i++ {
		if end := skipComment(b, i); end > i {
			i = end - 1
			continue
		}
		switch ch := b[i]; {
		case ch == '<' && i+1 < to && (b[i+1] == '%' || b[i+1] == '?'):
			c.Dynamic = true
			around = around || depth == 0
			i = skipERB(b, i) - 1
		case ch == '<' && i+1 < to && (b[i+1] == '/' || b[i+1] == '!'):
			if b[i+1] == '/' && header > 0 && readTagName(b, i+2) == "th" {
				header--
			}
			if b[i+1] == '/' && wrapped > 0 && readTagName(b, i+2) == "void-button" {
				wrapped--
			}
			if b[i+1] == '/' && depth > 0 {
				depth--
			}
			for i < to && b[i] != '>' {
				i++
			}
		case ch == '<' && i+1 < to && b[i+1] == '>': // a JSX fragment
			depth++
			i++
		case ch == '<' && i+1 < to && (isLower(b[i+1]) || (b[i+1] >= 'A' && b[i+1] <= 'Z') || b[i+1] == '.' || b[i+1] == ':'):
			name := readTagName(b, i+1)
			if componentNameIn(b, i+1, lang) != "" || name == "slot" {
				c.Dynamic = true
			}
			if strings.HasPrefix(name, "void-") && !slices.Contains(c.Tags, name) {
				c.Tags = append(c.Tags, name)
			} else if !strings.HasPrefix(name, "void-") && name != "" && isLower(name[0]) && !slices.Contains(c.Native, name) {
				c.Native = append(c.Native, name)
			}
			t, next := s.parseTag(b, i, name, lang)
			if !t.SelfClosing && !slices.Contains(emptyElements, name) {
				depth++
			}
			// A native link or button inside a <void-button> is that button, not a second control.
			if strings.HasPrefix(name, "void-") || (wrapped == 0 && isControl(name, t.Attrs)) {
				if c.Counts == nil {
					c.Counts = map[string]int{}
				}
				c.Counts[name]++
			}
			if name == "void-button" && !t.SelfClosing {
				wrapped++
			}
			if name == "th" && !t.SelfClosing {
				header++
			}
			if header > 0 && isCheckbox(name, t.Attrs) {
				c.HeaderCheckbox = true
			}
			for _, a := range t.Attrs {
				switch {
				case a.Syntax == domain.SyntaxSpread:
					c.Dynamic = true
				case isNameAttr(a.Name) && (a.Dynamic || (a.HasValue && strings.TrimSpace(a.Value) != "")):
					c.Text = true
				}
			}
			i = next - 1
		case ch == '{':
			c.Dynamic = true
			i = skipBalanced(b, i, '{', '}') - 1
		case ch == '$' && i+1 < to && b[i+1] == '{', ch == '#' && i+1 < to && b[i+1] == '{':
			c.Dynamic = true
			i = skipBalanced(b, i+1, '{', '}') - 1
		case ch == '@' && isBladeDirective(b, i):
			c.Dynamic = true
			around = around || depth == 0
			i = skipBladeDirective(b, i) - 1
		case !isSpace(ch):
			c.Text = true
			c.BareText = c.BareText || depth == 0
		}
	}
	c.BareText = c.BareText && !around
	return c
}

// emptyElements are the HTML elements that have no content and no end tag.
var emptyElements = []string{"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

// isControl reports whether a native element is a control however it is
// written: a link with an href, a button, a select, a textarea, a summary, an
// input that is not hidden.
func isControl(name string, attrs []domain.AttrToken) bool {
	switch name {
	case "button", "select", "textarea", "summary":
		return true
	case "a":
		for _, a := range attrs {
			if a.Name == "href" {
				return true
			}
		}
	case "input":
		for _, a := range attrs {
			if a.Name == "type" && a.HasValue && !a.Dynamic && strings.EqualFold(a.Value, "hidden") {
				return false
			}
		}
		return true
	}
	return false
}

// readTagName reads an element name (lowercase, digits and hyphens, as in svg
// and custom elements) at src[i].
func readTagName(src []byte, i int) string {
	j := i
	for j < len(src) && (isLower(src[j]) || isDigit(src[j]) || src[j] == '-' || src[j] == ':' || src[j] == '.' || (src[j] >= 'A' && src[j] <= 'Z')) {
		j++
	}
	return string(src[i:j])
}

// isCheckbox reports whether a start tag is a checkbox: a <void-checkbox>, or an <input> whose type is
// checkbox (or an expression, which may be).
func isCheckbox(name string, attrs []domain.AttrToken) bool {
	if name == "void-checkbox" {
		return true
	}
	if name != "input" {
		return false
	}
	for _, a := range attrs {
		if strings.EqualFold(a.Name, "type") && (a.Dynamic || strings.EqualFold(strings.TrimSpace(a.Value), "checkbox")) {
			return true
		}
	}
	return false
}

// isNameAttr reports whether a child element's attribute gives it an
// accessible name.
func isNameAttr(name string) bool {
	switch strings.ToLower(strings.ReplaceAll(name, "-", "")) {
	case "arialabel", "arialabelledby", "alt", "title":
		return true
	}
	return false
}

// inInlineCode reports whether offset i sits inside a backtick span on its
// own line (an odd number of backticks precede it on the line).
func inInlineCode(src []byte, i int) bool {
	start := bytes.LastIndexByte(src[:i], '\n') + 1
	return bytes.Count(src[start:i], []byte("`"))%2 == 1
}

var comments = [][2]string{
	{"<!--", "-->"},   // HTML
	{"{{--", "--}}"},  // Blade
	{"<%!--", "--%>"}, // HEEx
	{"<%#", "%>"},     // ERB
}

// skipComment returns the offset after a template comment starting at i,
// or i when there is none. Tags inside comments are not checked.
func skipComment(src []byte, i int) int {
	for _, c := range comments {
		if bytes.HasPrefix(src[i:], []byte(c[0])) {
			if e := bytes.Index(src[i+len(c[0]):], []byte(c[1])); e >= 0 {
				return i + len(c[0]) + e + len(c[1])
			}
			return len(src)
		}
	}
	return i
}

func readName(src []byte, i int) string {
	j := i
	for j < len(src) && (isLower(src[j]) || isDigit(src[j]) || src[j] == '-') {
		j++
	}
	return string(src[i:j])
}

func isLower(c byte) bool { return c >= 'a' && c <= 'z' }
func isDigit(c byte) bool { return c >= '0' && c <= '9' }
func isSpace(c byte) bool { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' }
func isTagBoundary(c byte) bool {
	return isSpace(c) || c == '>' || c == '/' || c == '{' || c == '<'
}

// parseTag reads attributes from the tag starting at `<` (offset lt) and
// returns the tag and the offset after it.
func (s *state) parseTag(src []byte, lt int, name string, lang domain.Lang) (domain.Tag, int) {
	line, col := s.pos(lt)
	t := domain.Tag{Name: name, Lang: lang, Line: line, Col: col}
	j := lt + 1 + len(name)
	n := len(src)
	for j < n {
		for j < n && isSpace(src[j]) {
			j++
		}
		if j >= n {
			break
		}
		c := src[j]
		switch {
		case c == '>':
			return t, j + 1
		case c == '/' && j+1 < n && src[j+1] == '>':
			t.SelfClosing = true
			return t, j + 2
		case c == '/':
			j++
			continue
		case c == '{':
			end := skipBalanced(src, j, '{', '}')
			t.Attrs = append(t.Attrs, s.token(j, string(src[j:end]), "", domain.SyntaxSpread))
			j = end
			continue
		case c == '<' && j+1 < n && (src[j+1] == '%' || src[j+1] == '?'):
			end := skipERB(src, j)
			t.Attrs = append(t.Attrs, s.token(j, string(src[j:end]), "", domain.SyntaxSpread))
			j = end
			continue
		case c == '<':
			return t, j // unterminated tag; next tag starts here
		case c == '$' && j+1 < n && src[j+1] == '{':
			end := skipBalanced(src, j+1, '{', '}')
			t.Attrs = append(t.Attrs, s.token(j, string(src[j:end]), "", domain.SyntaxSpread))
			j = end
			continue
		case c == '@' && isBladeDirective(src, j):
			end := skipBladeDirective(src, j)
			t.Attrs = append(t.Attrs, s.token(j, string(src[j:end]), "", domain.SyntaxDirective))
			j = end
			continue
		case c == '"' || c == '\'' || c == '=':
			j++ // stray character, skip
			continue
		}
		// Attribute name.
		start := j
		for j < n && !isSpace(src[j]) && src[j] != '=' && src[j] != '>' && src[j] != '"' && src[j] != '\'' &&
			(src[j] != '/' || j+1 >= n || src[j+1] != '>') && (src[j] != '{' || j == start) {
			j++
		}
		raw := string(src[start:j])
		k := j
		for k < n && isSpace(src[k]) {
			k++
		}
		tok := s.token(start, raw, "", domain.SyntaxAttr)
		if k < n && src[k] == '=' {
			k++
			for k < n && isSpace(src[k]) {
				k++
			}
			val, dyn, end := readValue(src, k)
			tok.Value, tok.Dynamic, tok.HasValue = val, dyn, true
			j = end
		}
		classify(&tok, lang)
		t.Attrs = append(t.Attrs, tok)
		t.Attrs = append(t.Attrs, boundEvents(tok)...)
	}
	return t, n
}

// boundEvents are the void-* events a framework attribute listens for by
// name in its value: Stimulus actions (`data-action="void-change->search#filter"`)
// and the LiveView bridge (`data-void-events="void-close,void-change"`). Each is
// reported as an event token at the attribute's position, so a listener for an
// event the element does not dispatch is found in ERB and HEEx too.
func boundEvents(tok domain.AttrToken) []domain.AttrToken {
	if !tok.HasValue || tok.Dynamic {
		return nil
	}
	var names []string
	switch strings.ToLower(tok.Raw) {
	case "data-action":
		for _, action := range strings.Fields(tok.Value) {
			i := strings.Index(action, "->")
			if i <= 0 {
				continue
			}
			ev := action[:i]
			if at := strings.IndexByte(ev, '@'); at >= 0 {
				ev = ev[:at]
			}
			if j := strings.IndexByte(ev, ':'); j >= 0 {
				ev = ev[:j]
			}
			names = append(names, ev)
		}
	case "data-void-events":
		for _, ev := range strings.Split(tok.Value, ",") {
			names = append(names, strings.TrimSpace(ev))
		}
	}
	var out []domain.AttrToken
	for _, ev := range names {
		if strings.HasPrefix(ev, "void-") {
			out = append(out, domain.AttrToken{Raw: tok.Raw, Name: ev, Syntax: domain.SyntaxEvent, Line: tok.Line, Col: tok.Col})
		}
	}
	return out
}

func (s *state) token(off int, raw, name string, syn domain.Syntax) domain.AttrToken {
	line, col := s.pos(off)
	if name == "" {
		name = raw
	}
	return domain.AttrToken{Raw: raw, Name: name, Syntax: syn, Line: line, Col: col}
}

// readValue reads an attribute value at k. It returns the value, whether
// it is a template expression, and the offset after it.
func readValue(src []byte, k int) (string, bool, int) {
	n := len(src)
	if k >= n {
		return "", false, k
	}
	switch c := src[k]; {
	case c == '"' || c == '\'':
		var b strings.Builder
		dyn := false
		j := k + 1
		for j < n && src[j] != c {
			switch {
			case src[j] == '<' && j+1 < n && (src[j+1] == '%' || src[j+1] == '?'):
				end := skipERB(src, j)
				b.Write(src[j:end])
				j, dyn = end, true
			case (src[j] == '$' || src[j] == '#' || src[j] == '@') && j+1 < n && src[j+1] == '{':
				end := skipBalanced(src, j+1, '{', '}')
				b.Write(src[j:end])
				j, dyn = end, true
			case src[j] == '{' && j+1 < n && (src[j+1] == '{' || src[j+1] == '!'):
				end := skipBalanced(src, j, '{', '}')
				b.Write(src[j:end])
				j, dyn = end, true
			default:
				b.WriteByte(src[j])
				j++
			}
		}
		if j < n {
			j++
		}
		return b.String(), dyn, j
	case c == '{':
		end := skipBalanced(src, k, '{', '}')
		inner := strings.TrimSpace(string(src[k+1 : max(k+1, end-1)]))
		if lit, ok := stringLiteral(inner); ok {
			return lit, false, end
		}
		return inner, true, end
	case c == '$' && k+1 < n && src[k+1] == '{':
		end := skipBalanced(src, k+1, '{', '}')
		return string(src[k:end]), true, end
	case c == '<' && k+1 < n && src[k+1] == '%':
		end := skipERB(src, k)
		return string(src[k:end]), true, end
	}
	j := k
	for j < n && !isSpace(src[j]) && src[j] != '>' && (src[j] != '/' || j+1 >= n || src[j+1] != '>') {
		j++
	}
	return string(src[k:j]), false, j
}

// stringLiteral unwraps {"x"}, {'x'} and {`x`} (without interpolation).
func stringLiteral(s string) (string, bool) {
	if len(s) < 2 {
		return "", false
	}
	q := s[0]
	if (q != '"' && q != '\'' && q != '`') || s[len(s)-1] != q {
		return "", false
	}
	body := s[1 : len(s)-1]
	if strings.ContainsRune(body, rune(q)) || strings.Contains(body, "${") || strings.Contains(body, "#{") {
		return "", false
	}
	return body, true
}

// skipBalanced returns the offset after the bracket that closes the one at
// i, skipping quoted strings and template literals.
func skipBalanced(src []byte, i int, open, close byte) int {
	depth := 0
	n := len(src)
	for j := i; j < n; j++ {
		switch c := src[j]; c {
		case '"', '\'', '`':
			j = skipString(src, j)
		case open:
			depth++
		case close:
			depth--
			if depth == 0 {
				return j + 1
			}
		}
	}
	return n
}

func skipString(src []byte, i int) int {
	q := src[i]
	for j := i + 1; j < len(src); j++ {
		switch src[j] {
		case '\\':
			j++
		case q:
			return j
		case '$':
			if q == '`' && j+1 < len(src) && src[j+1] == '{' {
				j = skipBalanced(src, j+1, '{', '}') - 1
			}
		case '\n':
			if q != '`' {
				return j // unterminated; do not run away
			}
		}
	}
	return len(src) - 1
}

// skipERB skips <% ... %> (or <? ... ?>), allowing nesting, which occurs
// in Rails generator templates: <%%= "checked" if <%= name %>.x %>.
func skipERB(src []byte, i int) int {
	open, closer := []byte("<%"), []byte("%>")
	if src[i+1] == '?' {
		open, closer = []byte("<?"), []byte("?>")
	}
	depth := 0
	for j := i; j+1 < len(src); j++ {
		switch {
		case bytes.HasPrefix(src[j:], open):
			depth++
			j++
		case bytes.HasPrefix(src[j:], closer):
			depth--
			j++
			if depth == 0 {
				return j + 1
			}
		}
	}
	return len(src)
}

var bladeKeywords = map[string]bool{
	"if": true, "elseif": true, "else": true, "endif": true, "unless": true, "endunless": true,
	"isset": true, "endisset": true, "foreach": true, "endforeach": true, "class": true,
	"style": true, "checked": true, "selected": true, "disabled": true, "readonly": true,
	"required": true, "csrf": true, "method": true, "error": true, "enderror": true, "auth": true, "endauth": true,
}

// bladeNoArgs are the directives that never take parenthesised arguments, so a
// `(` after one of them (and a space) belongs to the next attribute.
var bladeNoArgs = map[string]bool{
	"else": true, "endif": true, "endunless": true, "endisset": true, "endforeach": true,
	"enderror": true, "endauth": true, "csrf": true,
}

// bladeWord returns the directive name at src[i] (which is '@') and the offset
// after it.
func bladeWord(src []byte, i int) (string, int) {
	j := i + 1
	for j < len(src) && (isLower(src[j]) || (src[j] >= 'A' && src[j] <= 'Z')) {
		j++
	}
	return string(src[i+1 : j]), j
}

// bladeArgs returns the offset of the `(` that opens a directive's arguments,
// or -1. Blade allows spaces and tabs between the name and the parenthesis:
// `@if ($a)` and `@if($a)` are the same directive.
func bladeArgs(src []byte, word string, j int) int {
	if bladeNoArgs[word] {
		return -1
	}
	for j < len(src) && (src[j] == ' ' || src[j] == '\t') {
		j++
	}
	if j < len(src) && src[j] == '(' {
		return j
	}
	return -1
}

// isBladeDirective distinguishes `@if(...)`/`@endif` from Lit/Vue/Alpine
// `@event=` shorthand.
func isBladeDirective(src []byte, i int) bool {
	word, j := bladeWord(src, i)
	if word == "" || (j < len(src) && (src[j] == '=' || src[j] == '-' || src[j] == '.' || src[j] == ':')) {
		return false
	}
	return bladeKeywords[word] || bladeArgs(src, word, j) >= 0
}

// skipBladeDirective returns the offset after the directive at i, including
// its balanced, string-aware argument list.
func skipBladeDirective(src []byte, i int) int {
	word, j := bladeWord(src, i)
	if open := bladeArgs(src, word, j); open >= 0 {
		return skipBalanced(src, open, '(', ')')
	}
	return j
}

var directivePrefixes = []string{
	"v-", "x-", "phx-", "wire:", "hx-", "bind:", "use:", "class:", "style:", "let:", "in:", "out:",
	"transition:", "animate:", "client:", "server:", "set:", "is:", "define:", "*", "#", "[(", "[class.", "[style.",
	"up-", "data-turbo", "turbo-",
}

// angularFormDirectives are the Angular forms directives that bind a form
// control to an element (`ngModel`, `formControl`, `formControlName`). They
// configure Angular's ControlValueAccessor (see @voidable/ui/angular), not the
// element, so they are not attributes of it.
var angularFormDirectives = map[string]bool{
	"ngModel": true, "ngDefaultControl": true, "[ngModel]": true, "[ngModelOptions]": true,
	"formControl": true, "[formControl]": true, "formControlName": true, "[formControlName]": true,
}

// classify strips framework prefixes and sets the token's syntax.
func classify(t *domain.AttrToken, lang domain.Lang) {
	raw := t.Raw
	set := func(name string, syn domain.Syntax) { t.Name, t.Syntax = name, syn }
	switch {
	case strings.HasPrefix(raw, "x-void-on.") || strings.HasPrefix(raw, "x-void-on:"):
		set(raw[len("x-void-on."):], domain.SyntaxEvent)
	case strings.HasPrefix(raw, "v-bind:"), strings.HasPrefix(raw, "x-bind:"):
		set(raw[strings.Index(raw, ":")+1:], domain.SyntaxBound)
	case strings.HasPrefix(raw, "v-on:"), strings.HasPrefix(raw, "x-on:"):
		set(trimModifiers(raw[strings.Index(raw, ":")+1:]), domain.SyntaxEvent)
	case strings.HasPrefix(raw, "on:"):
		set(trimModifiers(raw[3:]), domain.SyntaxEvent)
	case strings.HasPrefix(raw, "prop:"):
		set(raw[5:], domain.SyntaxProperty)
	case strings.HasPrefix(raw, "bool:"):
		set(raw[5:], domain.SyntaxBoolBind)
	case strings.HasPrefix(raw, "attr:"):
		t.Name = raw[5:]
	case strings.HasPrefix(raw, "[attr.") && strings.HasSuffix(raw, "]"):
		set(raw[6:len(raw)-1], domain.SyntaxBound)
	case hasAnyPrefix(raw, directivePrefixes), angularFormDirectives[raw]:
		set(raw, domain.SyntaxDirective)
	case strings.HasPrefix(raw, "[") && strings.HasSuffix(raw, "]"):
		set(raw[1:len(raw)-1], domain.SyntaxProperty)
	case strings.HasPrefix(raw, "(") && strings.HasSuffix(raw, ")"):
		set(raw[1:len(raw)-1], domain.SyntaxEvent)
	case strings.HasPrefix(raw, "."):
		set(raw[1:], domain.SyntaxProperty)
	case strings.HasPrefix(raw, "?"):
		set(raw[1:], domain.SyntaxBoolBind)
	case strings.HasPrefix(raw, "@"):
		set(trimModifiers(raw[1:]), domain.SyntaxEvent)
	case strings.HasPrefix(raw, ":"):
		if lang == domain.LangHEEx {
			set(raw, domain.SyntaxDirective) // :if, :for, :let, :key
		} else {
			set(raw[1:], domain.SyntaxBound) // Vue, Alpine, Blade component props
		}
	case len(raw) > 2 && strings.HasPrefix(raw, "on") && (isLower(raw[2]) || (raw[2] >= 'A' && raw[2] <= 'Z')):
		ev := raw[2:]
		if !strings.HasPrefix(ev, "void-") {
			ev = strings.ToLower(ev)
		}
		set(strings.TrimSuffix(ev, "$"), domain.SyntaxEvent) // Qwik: onVoid-change$
	}
	if t.Syntax == domain.SyntaxBound {
		t.Dynamic = true
	}
}

func trimModifiers(s string) string {
	if i := strings.IndexByte(s, '.'); i > 0 {
		return s[:i]
	}
	return s
}

func hasAnyPrefix(s string, ps []string) bool {
	for _, p := range ps {
		if strings.HasPrefix(s, p) {
			return true
		}
	}
	return false
}
