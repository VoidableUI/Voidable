package scan

import (
	"bytes"
	"regexp"
	"strings"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// reactImportRe matches an import from the React package: the names in braces
// (group 1) or the namespace (group 2). `import type` has no value to render.
var reactImportRe = regexp.MustCompile(`(?:^|[;\n])\s*import\s*(?:[\w$]+\s*,\s*)?(?:\{([^}]*)\}|\*\s*as\s+([\w$]+))\s*from\s*["']@voidable/ui-react["']`)

// edit is one replacement in a source: start to end in the new source stands for
// origStart to orig in the old one.
type edit struct{ start, end, origStart, orig int }

// original returns the offset in the old source of an offset in the new one.
func original(edits []edit, off int) int {
	for i := len(edits) - 1; i >= 0; i-- {
		switch e := edits[i]; {
		case off >= e.end:
			return e.orig + off - e.end
		case off >= e.start:
			return e.origStart
		}
	}
	return off
}

// reactNames returns the components a JSX source imports from the React
// package, by the name the source uses for them, with the element each wraps.
func reactNames(src []byte, components map[string]string) map[string]string {
	var code bytes.Buffer
	for i := 0; i < len(src); i++ {
		if end := skipScriptComment(src, i); end > i {
			code.WriteByte(' ')
			i = end - 1
			continue
		}
		code.WriteByte(src[i])
	}
	names := map[string]string{}
	for _, m := range reactImportRe.FindAllSubmatch(code.Bytes(), -1) {
		if ns := string(m[2]); ns != "" {
			for name, tag := range components {
				names[ns+"."+name] = tag
			}
			continue
		}
		for _, spec := range strings.Split(string(m[1]), ",") {
			var name, local string
			switch f := strings.Fields(spec); {
			case len(f) == 1:
				name, local = f[0], f[0]
			case len(f) == 3 && f[1] == "as":
				name, local = f[0], f[2]
			}
			if tag, ok := components[name]; ok {
				names[local] = tag
			}
		}
	}
	return names
}

// unwrapReact writes the tags of the React package's components as the elements
// they render, so the rest of the scan reads a wrapper as its element.
func unwrapReact(src []byte, components map[string]string) ([]byte, []edit) {
	if !bytes.Contains(src, []byte("@voidable/ui-react")) {
		return src, nil
	}
	names := reactNames(src, components)
	if len(names) == 0 {
		return src, nil
	}
	var out []byte
	var edits []edit
	last := 0
	for i := 0; i < len(src); i++ {
		if src[i] != '<' || typeArguments(src, i) {
			continue
		}
		at := i + 1
		if at < len(src) && src[at] == '/' {
			at++
		}
		name := componentNameIn(src, at, domain.LangJSX)
		tag, ok := names[name]
		if !ok {
			continue
		}
		out = append(out, src[last:at]...)
		start := len(out)
		out = append(out, tag...)
		last = at + len(name)
		edits = append(edits, edit{start: start, end: len(out), origStart: at, orig: last})
	}
	return append(out, src[last:]...), edits
}
