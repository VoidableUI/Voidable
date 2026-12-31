// Package install implements `voidable install`.
package install

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// NewCmd creates the install subcommand.
func NewCmd(assets domain.AssetSource) *cobra.Command {
	var dir, baseURL string
	var force, fonts bool
	cmd := &cobra.Command{
		Use:   "install --dir <path>",
		Short: "Write the embedded @voidable/ui bundle, lit and theme CSS into a project",
		Long: "Vendors the library from the binary alone (no Node toolchain): ES modules for " +
			"@voidable/ui (including the lazy autoloader, ui/autoloader.js, and the development warnings, ui/dev.js) and lit, the theme CSS, and " +
			"importmap.json mapping the bare imports. With --fonts it also writes the typefaces the theme " +
			"names (Inter and JetBrains Mono, SIL Open Font License 1.1). " +
			"Only available in binaries built with -tags assets.",
		RunE: func(cmd *cobra.Command, _ []string) error {
			if dir == "" {
				return errors.New("--dir is required")
			}
			src, err := assets.Assets(cmd.Context())
			if err != nil {
				return err
			}
			n, err := write(cmd.Context(), src, dir, force, fonts)
			if err != nil {
				return err
			}
			im, err := fs.ReadFile(src, "importmap.json")
			if err != nil {
				return err
			}
			// Browsers do not load external import maps, so print it for
			// inlining, with paths made absolute under the served URL.
			base := strings.TrimSuffix(baseURL, "/") + "/"
			inline := strings.ReplaceAll(string(im), `"./`, `"`+base)
			fontsLink, fontsHint := "", "\nThe theme names Inter and JetBrains Mono but this did not write them. To look the same on every\ncomputer, run it again with --fonts --force.\n"
			if fonts {
				fontsLink, fontsHint = fmt.Sprintf("<link rel=\"stylesheet\" href=\"%stheme/fonts.min.css\">\n", base), ""
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(),
				"wrote %d files under %s\nadd to your layout <head> (serve %s at %s):\n<link rel=\"stylesheet\" href=\"%stheme/void.min.css\">\n%s<script type=\"importmap\">\n%s</script>\n<script type=\"module\">import '@voidable/ui/autoloader.js';</script>\n\nThe autoloader loads each component the first time its tag appears on the page (including\ncontent added later by Turbo, LiveView or Livewire). To register every component up front\ninstead, import the whole bundle: <script type=\"module\">import '@voidable/ui';</script>\nImport maps ignore package exports, so subpaths need their .js extension.\n\nIn development only, also load the console warnings for misused <void-*> markup (an attribute a\ncomponent does not have, a value outside its set, a child in the wrong parent). Leave it out of production:\n<script type=\"module\">import '@voidable/ui/dev.js';</script>\n%s",
				n, dir, dir, base, base, fontsLink, inline, fontsHint)
			return err
		},
	}
	cmd.Flags().StringVar(&dir, "dir", "", "Target directory, e.g. public/vendor/voidable or priv/static/vendor/voidable")
	cmd.Flags().BoolVar(&force, "force", false, "Overwrite existing files")
	cmd.Flags().BoolVar(&fonts, "fonts", false, "Also write the theme's typefaces, theme/fonts.min.css and theme/fonts/")
	cmd.Flags().StringVar(&baseURL, "url", "/vendor/voidable/", "URL path the directory is served at (for the printed import map)")
	return cmd
}

func write(ctx context.Context, src fs.FS, dir string, force, fonts bool) (int, error) {
	n := 0
	err := fs.WalkDir(src, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if !fonts && (p == "theme/fonts" || strings.HasPrefix(p, "theme/fonts/") || p == "theme/fonts.min.css") {
			return nil
		}
		dst := filepath.Join(dir, filepath.FromSlash(p))
		if d.IsDir() {
			return os.MkdirAll(dst, 0o755)
		}
		if _, err := os.Stat(dst); err == nil && !force {
			return fmt.Errorf("%s exists (use --force)", dst)
		}
		b, err := fs.ReadFile(src, p)
		if err != nil {
			return err
		}
		n++
		return os.WriteFile(dst, b, 0o644)
	})
	return n, err
}
