# Codex Tweaks

Codex++ tweaks maintained for The Reality Report.

## Tweaks

- `mode-switcher`: toggles between vanilla Codex and Codex++ from the Config page.
- `better-browser-agent`: custom Better Browser fork with agent inspection and extension analysis.

## Local Development

Link a tweak into the active Codex++ install:

```sh
codexplusplus dev /Users/thomashulihan/Applications/codex-tweaks/mode-switcher
codexplusplus dev /Users/thomashulihan/Applications/codex-tweaks/better-browser-agent --replace
```

Validate both manifests:

```sh
codexplusplus validate-tweak /Users/thomashulihan/Applications/codex-tweaks/mode-switcher
codexplusplus validate-tweak /Users/thomashulihan/Applications/codex-tweaks/better-browser-agent
```
