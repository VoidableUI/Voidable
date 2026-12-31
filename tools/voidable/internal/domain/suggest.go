package domain

import (
	"cmp"
	"slices"
	"strings"
)

// TagPrefix starts every element's tag. Lookups by name may leave it out.
const TagPrefix = "void-"

// maxTagSuggestions keeps an error message to one readable line.
const maxTagSuggestions = 3

// Suggest returns the candidate closest to name, or "" when nothing is
// close enough to be a plausible typo. Names that are equal once dashes,
// underscores and case are removed always match (collapsed-width ->
// collapsedwidth).
func Suggest(name string, candidates []string) string {
	norm := func(s string) string {
		return strings.ToLower(strings.NewReplacer("-", "", "_", "").Replace(s))
	}
	n := norm(name)
	for _, c := range candidates {
		if norm(c) == n {
			return c
		}
	}
	best, bestD := "", 1<<30
	for _, c := range candidates {
		d := levenshtein(strings.ToLower(name), strings.ToLower(c))
		if d < bestD || (d == bestD && c < best) {
			best, bestD = c, d
		}
	}
	limit := 2
	if len(name) > 8 {
		limit = 3
	}
	if bestD <= limit && bestD < len(name) {
		return best
	}
	// Prefix/suffix containment: "void-dropdown" -> "void-dropdown-menu".
	for _, c := range candidates {
		if len(name) >= 4 && (strings.HasPrefix(c, name) || strings.HasPrefix(name, c)) {
			return c
		}
	}
	return ""
}

// valueWords are words people write for a value that is spelled otherwise.
var valueWords = map[string]string{
	"inverted": "inverse", "contrast": "inverse", "neutral": "inverse", "white": "inverse",
}

// valueWord returns the value that a word stands for, or "" when the attribute
// does not take it.
func valueWord(word string, values []string) string {
	if v := valueWords[strings.ToLower(word)]; slices.Contains(values, v) {
		return v
	}
	return ""
}

// SuggestTags returns the tags closest to name, best first, or none when
// nothing is close. The void- prefix counts for neither side, so a short name
// is compared with short names. A clear typo comes first (carusel ->
// carousel), then whole words that both names share at an end (chart ->
// bar-chart, icon-button -> button), then a looser spelling (crad -> card).
func SuggestTags(name string, tags []string) []string {
	bare := func(s string) string {
		return strings.TrimPrefix(strings.ReplaceAll(strings.ToLower(s), "_", "-"), TagPrefix)
	}
	squash := func(s string) string { return strings.ReplaceAll(s, "-", "") }
	n := bare(name)
	if n == "" {
		return nil
	}
	limit := 1
	switch {
	case len(n) > 8:
		limit = 3
	case len(n) > 3:
		limit = 2
	}
	type match struct {
		tag  string
		rank int
	}
	var typo, within, around, loose []match
	for _, tag := range tags {
		c := bare(tag)
		if squash(c) == squash(n) {
			return []string{tag}
		}
		if d := levenshtein(n, c); d <= limit && d < len(n) {
			// One letter in four is a typo; more may well be another word (chart, card).
			if d == 1 || d*4 <= len(n) {
				typo = append(typo, match{tag, d})
			} else {
				loose = append(loose, match{tag, d})
			}
		}
		switch {
		case strings.HasPrefix(c, n+"-"), strings.HasSuffix(c, "-"+n):
			within = append(within, match{tag, len(c)})
		case strings.HasPrefix(n, c+"-"), strings.HasSuffix(n, "-"+c):
			around = append(around, match{tag, -len(c)})
		}
	}
	for _, ms := range [][]match{typo, within, around, loose} {
		if len(ms) == 0 {
			continue
		}
		slices.SortFunc(ms, func(a, b match) int {
			return cmp.Or(cmp.Compare(a.rank, b.rank), cmp.Compare(a.tag, b.tag))
		})
		var out []string
		for _, m := range ms[:min(len(ms), maxTagSuggestions)] {
			out = append(out, m.tag)
		}
		return out
	}
	return nil
}

func levenshtein(a, b string) int {
	prev := make([]int, len(b)+1)
	cur := make([]int, len(b)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(a); i++ {
		cur[0] = i
		for j := 1; j <= len(b); j++ {
			cost := 1
			if a[i-1] == b[j-1] {
				cost = 0
			}
			cur[j] = min(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev, cur = cur, prev
	}
	return prev[len(b)]
}
