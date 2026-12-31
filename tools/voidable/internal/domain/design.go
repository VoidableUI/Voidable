package domain

import (
	"context"
	"fmt"
	"slices"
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
	{
		ID:    "tabs-as-navigation",
		Style: "main-navigation",
		Fix:   `write a link to each page in <void-nav-links>, in the <void-nav-bar> of a <void-shell>, or in a <void-sidebar> with <void-shell nav="side">`,
		find:  tabsAsNavigation,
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

// Elements that may stand between the frame of an application and its
// navigation. Tabs in anything else (a card, a popover, a page) belong to that.
var (
	frameElements  = []string{"void-shell", "void-nav-bar", "void-sidebar"}
	layoutElements = []string{"void-stack", "void-cluster", "void-actions", "void-nav-links"}
)

// tabsAsNavigation finds each <void-tabs> that the markup shows to be the main
// navigation: it is in the bar of the application, a whole page is in one of
// its panels, or one of its tabs holds a link. Where a correct use looks the
// same, it says nothing: tabs in a sidebar may switch what the sidebar lists,
// and tabs around pages are a second level when the source has a navigation.
func tabsAsNavigation(_ *Library, tags []Tag) []designIssue {
	navigation := hasNavigation(tags)
	pages, links := map[int]bool{}, map[int]bool{}
	for i, t := range tags {
		switch {
		case t.Mention:
		case t.Name == "void-page":
			pages[tabsAround(tags, t.ParentIndex, "void-tabs-content")] = true
		case t.HoldsMain:
			pages[tabsAround(tags, i, "void-tabs-content")] = true
		case t.Name == "void-tabs-trigger" && t.Content.Counts["a"] > 0:
			links[tabsAround(tags, i, "void-tabs-trigger")] = true
		}
	}
	var out []designIssue
	for i, t := range tags {
		if t.Name != "void-tabs" || t.Mention || !inFrame(t) || inRegion(t, "section", "article", "dialog") {
			continue
		}
		inMain := inRegion(t, "main")
		switch bar := barAround(tags, i, navigation); {
		case bar != "" && !inMain:
			out = append(out, designIssue{tag: i, what: fmt.Sprintf("<void-tabs> is in the %s of the application", bar)})
		case pages[i] && !navigation:
			out = append(out, designIssue{tag: i, what: "<void-tabs> has a whole page in a panel"})
		case links[i] && !inMain && !t.InComponent:
			out = append(out, designIssue{tag: i, what: "<void-tabs> has a tab that holds a link"})
		}
	}
	return out
}

// hasNavigation reports whether the source has a navigation made of links.
func hasNavigation(tags []Tag) bool {
	return slices.ContainsFunc(tags, func(t Tag) bool {
		switch t.Name {
		case "void-nav-links", "void-navigation-menu":
			return !t.Mention
		case "void-nav-bar", "void-sidebar":
			return t.NativeControls > 0 || slices.Contains(t.Content.Native, "nav")
		}
		return false
	})
}

// climb follows the parents of tags[i], itself included, through elements that
// only lay out what they hold, and returns the first other one, or -1.
func climb(tags []Tag, i int) int {
	for i >= 0 && slices.Contains(layoutElements, tags[i].Name) {
		i = tags[i].ParentIndex
	}
	return i
}

// tabsAround returns the <void-tabs> whose part (a tab or a panel) is tags[i]
// or directly around it, or -1.
func tabsAround(tags []Tag, i int, part string) int {
	i = climb(tags, i)
	if i < 0 || tags[i].Name != part {
		return -1
	}
	i = tags[i].ParentIndex
	if i >= 0 && tags[i].Name == "void-tabs-list" {
		i = tags[i].ParentIndex
	}
	if i < 0 || tags[i].Name != "void-tabs" {
		return -1
	}
	return i
}

// barAround names the part of the application's frame that directly holds
// tags[i], or returns "". A <header> beside a navigation may be a page's own.
func barAround(tags []Tag, i int, navigation bool) string {
	parent := climb(tags, tags[i].ParentIndex)
	switch {
	case parent < 0:
	case tags[parent].Name == "void-nav-bar":
		return "bar"
	case tags[parent].Name == "void-shell" && inRegion(tags[i], "nav"):
		return "navigation"
	case tags[parent].Name == "void-shell" && inRegion(tags[i], "header") && !navigation:
		return "header"
	}
	return ""
}

// inFrame reports whether every void-* element around a tag is part of the
// application's frame.
func inFrame(t Tag) bool {
	return !slices.ContainsFunc(t.Ancestors, func(a Ancestor) bool {
		return !slices.Contains(frameElements, a.Name) && !slices.Contains(layoutElements, a.Name)
	})
}

func inRegion(t Tag, names ...string) bool {
	return slices.ContainsFunc(t.Regions, func(r string) bool { return slices.Contains(names, r) })
}
