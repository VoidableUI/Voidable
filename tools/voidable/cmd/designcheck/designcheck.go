// Package designcheck implements `voidable design-check`.
package designcheck

import (
	"context"
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	checkcmd "github.com/VoidableUI/Voidable/tools/voidable/cmd/check"
	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
	"github.com/VoidableUI/Voidable/tools/voidable/internal/infra/render"
)

// CheckerProvider yields the design checker.
type CheckerProvider func(ctx context.Context) (*domain.DesignChecker, error)

// NewCmd creates the design-check subcommand.
func NewCmd(checker CheckerProvider) *cobra.Command {
	var format, lang string
	var strict bool
	var rules strings.Builder
	if c, err := checker(context.Background()); err == nil { // running the command reports the error
		for _, r := range domain.DesignRules {
			style, _ := c.StyleGuide().Rule(r.Style)
			fmt.Fprintf(&rules, "\n  %s: %s", r.ID, style.Text())
		}
		fmt.Fprintf(&rules, "\n\nThe whole style guide: %s", c.StyleGuide().URL)
	}
	cmd := &cobra.Command{
		Use:   "design-check [file|dir|-]...",
		Short: "Optional: advice on Void UI's design conventions",
		Long: "Scans files (or directories, recursively; the current one by default) for markup that goes " +
			"against Void UI's design conventions. They are our recommendations, not correctness: following " +
			"them is optional, and `voidable check` is what validates markup. One finding per line as " +
			"file:line:col. Exit 0 whatever it finds, or 1 on findings with --strict.\n\nRules:" + rules.String(),
		RunE: func(cmd *cobra.Command, args []string) error {
			f, err := render.ParseFormat(format)
			if err != nil {
				return err
			}
			if len(args) == 0 {
				args = []string{"."}
			}
			c, err := checker(cmd.Context())
			if err != nil {
				return err
			}
			all, err := checkcmd.Paths(cmd.Context(), c, args, lang, cmd.InOrStdin())
			if err != nil {
				return err
			}
			if err := render.Findings(cmd.OutOrStdout(), all, f); err != nil {
				return err
			}
			if strict && len(all) > 0 {
				return checkcmd.ErrProblems
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&format, "format", "text", "Output format: text or json")
	cmd.Flags().StringVar(&lang, "lang", "", "Force a dialect (html, erb, heex, blade, jsx, astro, vue, svelte, lit, markdown, css)")
	cmd.Flags().BoolVar(&strict, "strict", false, "Exit 1 when there are findings, for a project that wants the conventions in its CI")
	return cmd
}
