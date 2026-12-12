# `@voidable/cli`

Thin npm wrapper for the [`voidable`](https://voidable.dev/getting-started/for-agents/) CLI (`ref`, `check`, `gen`, `mcp`, `install`, `skill`).

On first run, `@voidable/cli` downloads the matching release archive for your OS and architecture (`linux`, `darwin`, `windows` on `amd64` / `arm64`), verifies its SHA-256 digest against the release `checksums.txt`, caches the executable locally, and forwards all CLI arguments and stdio.

## Usage

```sh
npx @voidable/cli ref void-button
npx @voidable/cli check src/
npx @voidable/cli gen snippet void-dialog --lang html
npx @voidable/cli mcp
```

## Configuration

| Variable | Effect |
| --- | --- |
| `VOIDABLE_BIN` | Skip downloading and execute the specified local `voidable` binary path |
| `VOIDABLE_CACHE_DIR` | Override the binary cache directory (default: `$XDG_CACHE_HOME/voidable` or `~/.cache/voidable`) |
| `VOIDABLE_VERSION` | Override the release version fetched instead of this package's version |
| `VOIDABLE_RELEASE_BASE_URL` | Override the download base URL for mirrors or enterprise proxies |

For full element documentation, read [`@voidable/ui/reference.md`](https://voidable.dev/getting-started/for-agents/).
