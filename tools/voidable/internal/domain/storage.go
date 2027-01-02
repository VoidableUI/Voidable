package domain

import (
	"bytes"
	"fmt"
	"regexp"
)

// storageRe matches the ways a page keeps something in the browser. "caches"
// and "storage" are English words too, so those need the call around them.
var storageRe = regexp.MustCompile(`\b(?:localStorage|sessionStorage|indexedDB|openDatabase|cookieStore)\b` +
	`|\bdocument\s*\??\.\s*cookie\b|\bnavigator\s*\??\.\s*storage\b|\bcaches\s*\??\.\s*(?:open|match|has|keys|delete)\s*\(|\bserviceWorker\s*\??\.\s*register\b`)

// commentRe matches a line that is only a comment, in the languages the checker reads.
var commentRe = regexp.MustCompile(`^\s*(?://|/?\*|#|<!--|<%#|<%--|\{/\*|\{\{--)`)

// CheckBrowserStorage warns, once for each line, about code that keeps
// something in the browser. It is a warning that does not fail the check: a
// page without a server has nowhere else. Prose is not judged, so Markdown is
// left out, and neither is CSS.
func CheckBrowserStorage(file string, src []byte, lang Lang) []Finding {
	if lang == LangMarkdown || lang == LangCSS {
		return nil
	}
	var out []Finding
	for i, line := range bytes.Split(src, []byte("\n")) {
		at := storageRe.FindIndex(line)
		if at == nil || commentRe.Match(line) {
			continue
		}
		name := bytes.TrimRight(line[at[0]:at[1]], "( ")
		out = append(out, Finding{
			File: file, Line: i + 1, Col: at[0] + 1, Rule: RuleBrowserStorage, Attr: string(name), Severity: SeverityWarning,
			Message: fmt.Sprintf("%s keeps this in the browser, where it can be cleared at any time and is not there on the person's other devices; save it in the application's database and let the server write it into the page (data-theme and data-void-touch on <html>, width on <void-sidebar>)", name),
		})
	}
	return out
}
