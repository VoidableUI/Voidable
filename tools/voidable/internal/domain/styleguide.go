package domain

// StyleGuide is how a screen built with the library should look: the rules
// people read on the docs site and agents read in the skill. Its one source is
// supplement/style-guide.json, which the docs and llms.txt read as well.
type StyleGuide struct {
	// URL is the page of the guide; a rule's anchor on it is its ID.
	URL string `json:"url"`
	// Advice says, in one sentence for agents, that the rules are no limits.
	Advice string       `json:"advice"`
	Groups []StyleGroup `json:"groups"`
}

// StyleGroup is one section of the guide.
type StyleGroup struct {
	ID    string      `json:"id"`
	Title string      `json:"title"`
	Rules []GuideRule `json:"rules"`
}

// GuideRule is one rule of the guide.
type GuideRule struct {
	ID string `json:"id"`
	// Rule is the rule in one sentence; More is the rest of it, or empty.
	Rule string `json:"rule"`
	More string `json:"more"`
}

// Text is the whole rule.
func (r GuideRule) Text() string {
	if r.More == "" {
		return r.Rule
	}
	return r.Rule + " " + r.More
}

// Rule returns the rule with the given ID.
func (g *StyleGuide) Rule(id string) (GuideRule, bool) {
	for _, group := range g.Groups {
		for _, r := range group.Rules {
			if r.ID == id {
				return r, true
			}
		}
	}
	return GuideRule{}, false
}
