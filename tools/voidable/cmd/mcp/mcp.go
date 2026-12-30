// Package mcp implements `voidable mcp`, the stdio MCP server.
package mcp

import (
	"context"
	"log/slog"
	"os"

	"github.com/spf13/cobra"

	mcpinfra "github.com/VoidableUI/Voidable/tools/voidable/internal/infra/mcp"
)

// ServicesProvider yields the services the MCP tools call.
type ServicesProvider func(ctx context.Context) (mcpinfra.Services, error)

// NewCmd creates the mcp subcommand.
func NewCmd(svc ServicesProvider, version string) *cobra.Command {
	return &cobra.Command{
		Use:   "mcp",
		Short: "Serve voidable_ref, voidable_check, voidable_design_check, voidable_snippet and the voidable skill over MCP (stdio)",
		RunE: func(cmd *cobra.Command, _ []string) error {
			// stdout carries JSON-RPC; logs go to stderr.
			slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, nil)))
			services, err := svc(cmd.Context())
			if err != nil {
				return err
			}
			s, err := mcpinfra.NewServer(services, version)
			if err != nil {
				return err
			}
			return mcpinfra.Serve(cmd.Context(), s, cmd.InOrStdin(), cmd.OutOrStdout())
		},
	}
}
