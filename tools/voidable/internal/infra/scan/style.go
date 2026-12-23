package scan

import (
	"bytes"
	"context"
	"regexp"
	"strings"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

var (
	styleOpenRe  = regexp.MustCompile(`(?i)<style(?:\s[^>]*)?>`)
	styleCloseRe = regexp.MustCompile(`(?i)</style\s*>`)
	styleLangRe  = regexp.MustCompile(`(?i)\slang\s*=\s*["']?([a-z]+)`)
	cssReadRe    = regexp.MustCompile(`var\(\s*(--[\w-]+)`)
	cssNameRe    = regexp.MustCompile(`^[\w\x00-]+$`)
	// templateRe is the expressions a template language writes into CSS.
	templateRe = regexp.MustCompile(`(?s)<%.*?%>|\{!!.*?!!\}|\{\{.*?\}\}|[$#]\{[^{}]*\}`)
)

// ScanStyles returns the stylesheets of src: all of a CSS file, or each
// `<style>` block and each CSS code fence of markup.
func (Scanner) ScanStyles(_ context.Context, src []byte, lang domain.Lang) ([]domain.Stylesheet, error) {
	s := &state{src: src, lines: lineStarts(src)}
	regions := []region{{0, len(src), lang}}
	if lang == domain.LangMarkdown {
		regions = fences(src)
	}
	var out []domain.Stylesheet
	for _, r := range regions {
		if r.lang == domain.LangCSS {
			out = append(out, s.stylesheet(r.start, r.end, false))
			continue
		}
		out = append(out, s.styleBlocks(r)...)
	}
	reads := map[string]bool{}
	for _, m := range cssReadRe.FindAllSubmatch(src, -1) {
		reads[string(m[1])] = true
	}
	for i := range out {
		out[i].Reads = reads
	}
	return out, nil
}

func (s *state) styleBlocks(r region) []domain.Stylesheet {
	src := s.src[:r.end]
	var out []domain.Stylesheet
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
		if src[i] != '<' || i+6 > r.end || !strings.EqualFold(string(src[i:i+6]), "<style") {
			continue
		}
		open := styleOpenRe.FindIndex(src[i:])
		if open == nil || open[0] != 0 || src[i+open[1]-2] == '/' || r.lang == domain.LangMarkdown && inInlineCode(src, i) {
			continue
		}
		start := i + open[1]
		end := styleCloseRe.FindIndex(src[start:])
		if end == nil {
			break
		}
		lang := ""
		if m := styleLangRe.FindSubmatch(src[i:start]); m != nil {
			lang = strings.ToLower(string(m[1]))
		}
		i = start + end[1] - 1
		if lang == "sass" || lang == "stylus" || lang == "styl" {
			continue // no braces to read
		}
		from, to := start, start+end[0]
		// JSX: <style>{`...`}</style>
		if body := bytes.TrimSpace(src[from:to]); len(body) > 0 && body[0] == '{' {
			a, b := bytes.IndexByte(src[from:to], '`'), bytes.LastIndexByte(src[from:to], '`')
			if a < 0 || a == b {
				continue
			}
			from, to = from+a+1, from+b
		}
		out = append(out, s.stylesheet(from, to, lang == "scss" || lang == "less"))
	}
	return out
}

// maskCSS copies CSS with comments blanked and template expressions replaced
// by NUL bytes, so every offset stays what it was.
func maskCSS(src []byte, lineComments bool) []byte {
	css := bytes.Clone(src)
	blank := func(from, to int) {
		for ; from < to; from++ {
			if css[from] != '\n' {
				css[from] = ' '
			}
		}
	}
	for i := 0; i < len(css); i++ {
		switch {
		case css[i] == '"' || css[i] == '\'':
			i = skipCSSString(css, i)
		case bytes.HasPrefix(css[i:], []byte("/*")):
			end := len(css)
			if e := bytes.Index(css[i+2:], []byte("*/")); e >= 0 {
				end = i + 2 + e + 2
			}
			blank(i, end)
			i = end - 1
		case lineComments && bytes.HasPrefix(css[i:], []byte("//")) && (i == 0 || css[i-1] != ':'):
			end := len(css)
			if e := bytes.IndexByte(css[i:], '\n'); e >= 0 {
				end = i + e
			}
			blank(i, end)
			i = end - 1
		}
	}
	for _, m := range templateRe.FindAllIndex(css, -1) {
		for i := m[0]; i < m[1]; i++ {
			css[i] = 0
		}
	}
	return css
}

// skipCSSString returns the offset of the quote that ends the string opened at
// i, or of the end of its line: an unclosed string ends there.
func skipCSSString(css []byte, i int) int {
	for j := i + 1; j < len(css); j++ {
		switch css[j] {
		case '\\':
			j++
		case css[i]:
			return j
		case '\n':
			return j
		}
	}
	return len(css)
}

// maxSelector bounds a nested selector, which `& &` doubles at every level.
const maxSelector = 1 << 16

// block is one open `{`. An at-rule has the selector of the rule around it,
// so what it declares belongs to that rule.
type block struct {
	selector string
	off      int
	rule     int // index of its rule, or -1 before its first declaration
}

// stylesheet reads the rules of s.src[from:to]. It is tolerant: what it does
// not understand it leaves out.
func (s *state) stylesheet(from, to int, lineComments bool) domain.Stylesheet {
	css := maskCSS(s.src[from:to], lineComments)
	var sheet domain.Stylesheet
	var stack []block
	start, parens := 0, 0
	// statement returns the text since the last boundary and where it starts.
	statement := func(end int) (string, int) {
		text := css[start:end]
		lead := len(text) - len(bytes.TrimLeft(text, " \t\r\n\f"))
		return string(bytes.TrimSpace(text)), from + start + lead
	}
	open := func(b *block) {
		line, col := s.pos(b.off)
		b.rule = len(sheet.Rules)
		sheet.Rules = append(sheet.Rules, domain.StyleRule{Selector: b.selector, Line: line, Col: col})
	}
	declare := func(end int) {
		text, off := statement(end)
		name, value, ok := strings.Cut(text, ":")
		name = strings.TrimSpace(name)
		if !ok || len(stack) == 0 || !cssNameRe.MatchString(name) {
			return
		}
		b := &stack[len(stack)-1]
		if b.selector == "" {
			return // @property, @font-face
		}
		if b.rule < 0 {
			open(b)
		}
		line, col := s.pos(off)
		r := &sheet.Rules[b.rule]
		r.Decls = append(r.Decls, domain.StyleDecl{
			Name: name, Value: strings.Join(strings.Fields(value), " "), Dynamic: strings.ContainsRune(name, 0), Line: line, Col: col,
		})
	}
	for i := 0; i < len(css); i++ {
		switch css[i] {
		case '"', '\'':
			i = skipCSSString(css, i)
		case '(':
			parens++
		case ')':
			parens = max(0, parens-1)
		case ';':
			if parens == 0 {
				declare(i)
				start = i + 1
			}
		case '{':
			prelude, off := statement(i)
			b := block{selector: prelude, off: off, rule: -1}
			if len(stack) > 0 && stack[len(stack)-1].selector != "" {
				parent := stack[len(stack)-1]
				switch {
				case strings.HasPrefix(prelude, "@"):
					b.selector, b.off = parent.selector, parent.off
				case strings.Contains(prelude, "&"):
					b.selector = strings.ReplaceAll(prelude, "&", ":is("+parent.selector+")")
				default:
					b.selector = ":is(" + parent.selector + ") " + prelude
				}
				if len(b.selector) > maxSelector {
					b.selector = parent.selector
				}
			} else if strings.HasPrefix(prelude, "@") {
				b.selector = ""
			}
			stack = append(stack, b)
			start, parens = i+1, 0
		case '}':
			declare(i)
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			start, parens = i+1, 0
		}
	}
	return sheet
}
