package domain

import (
	"context"
	"fmt"
	"sort"
)

// DesignRule is one of the library's design conventions. It is advice about
// markup that is technically right, so the Checker knows nothing of it: a
// project that wants the conventions runs the DesignChecker.
type DesignRule struct {
	ID Rule
	// Style is the ID of the style guide's rule that this one looks for. The
	// text of a finding comes from there.
	Style string
	// Fix is what to write instead.
	Fix string
	// find returns the tags that go against the rule, with what is wrong.
	find func(lib *Library, tags []Tag) []designIssue
}

type designIssue struct {
	tag  int
	what string
}

// DesignRules lists every design rule. A new one is one more entry.
var DesignRules = []DesignRule{
	{
		ID:    "crowded-actions",
		Style: "four-controls",
		Fix:   `keep the one to three that matter most and put the rest in a <void-dropdown-menu> at the end, opened by <void-button variant="ghost" aria-label="More actions"> with a three-dot icon`,
		find:  crowdedActions,
	},
}

// DesignChecker looks for markup that goes against the design rules. It shares
// the scanner with the Checker and nothing else.
type DesignChecker struct {
	lib     *Library
	scanner MarkupScanner
}

// NewDesignChecker wires a design checker.
func NewDesignChecker(lib *Library, s MarkupScanner) *DesignChecker {
	return &DesignChecker{lib: lib, scanner: s}
}

// StyleGuide is the guide the design rules take their text from.
func (c *DesignChecker) StyleGuide() *StyleGuide { return &c.lib.Supplement().StyleGuide }

// Check scans src (named file, in lang) and applies every design rule.
func (c *DesignChecker) Check(ctx context.Context, file string, src []byte, lang Lang) ([]Finding, error) {
	tags, err := c.scanner.Scan(ctx, src, lang)
	if err != nil {
		return nil, fmt.Errorf("scan %s: %w", file, err)
	}
	guide := c.StyleGuide()
	var out []Finding
	for _, r := range DesignRules {
		style, ok := guide.Rule(r.Style)
		if !ok {
			return nil, fmt.Errorf("design rule %s: the style guide has no rule %q", r.ID, r.Style)
		}
		for _, is := range r.find(c.lib, tags) {
			t := tags[is.tag]
			out = append(out, Finding{
				File: file, Line: t.Line, Col: t.Col, Rule: r.ID, Tag: t.Name,
				Message:    fmt.Sprintf("%s. %s To fix it, %s. See %s#%s", is.what, style.Text(), r.Fix, guide.URL, style.ID),
				Suggestion: r.Fix,
			})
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

// maxRowControls is how many controls a row of actions may hold: three and a
// menu, or four.
const maxRowControls = 4

// crowdedActions finds each <void-actions> that directly holds more than four
// controls. A menu is one control, whatever it holds. A <void-toolbar> is not
// judged, because a row of formatting icons is meant to be long. Nor is a row
// that chooses between branches: its controls are not all on the page at once.
// A control in an expression (`&&`, `.map()`) is not counted.
func crowdedActions(lib *Library, tags []Tag) []designIssue {
	rows := map[int]int{}
	for i, t := range tags {
		if t.Name == "void-actions" && !t.Mention && t.Closed && !t.Alternatives {
			rows[i] = t.NativeControls
		}
	}
	for _, t := range tags {
		if _, ok := rows[t.ParentIndex]; ok && !t.Mention && !t.InExpression && isRowControl(lib, t) {
			rows[t.ParentIndex]++
		}
	}
	var out []designIssue
	for i, t := range tags {
		if n := rows[i]; n > maxRowControls {
			out = append(out, designIssue{tag: i, what: fmt.Sprintf("<%s> holds %d controls in one row", t.Name, n)})
		}
	}
	return out
}

// isRowControl reports whether a direct child of a row is one of its controls:
// a control itself, or a wrapper around one (a tooltip on a button). What a
// dialog or drawer holds is not in the row.
func isRowControl(lib *Library, t Tag) bool {
	if t.Name == "void-dialog" || t.Name == "void-drawer" {
		return false
	}
	for _, el := range lib.cat.Elements {
		if el.Linked != nil && (contains(el.Linked.Controls, t.Name) || controlsIn(t, el.Linked) > 0) {
			return true
		}
	}
	return false
}
