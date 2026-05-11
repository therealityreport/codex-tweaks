# Better Browser Agent

Built for Codex++, a tweak system for the Codex desktop app.

<img width="2944" height="2196" alt="image" src="https://github.com/user-attachments/assets/afc31248-af43-435f-86fc-2f5ad7c3752c" />

Better Browser Agent is a custom Better Browser fork for agent inspection and extension analysis. It improves the Codex desktop in-app browser side panel as a main-process Codex++ tweak that patches Electron `webContents` behavior and selected Codex renderer bundles at runtime.

## Custom Fork Identity

This fork is intentionally isolated from the store-managed original Better Browser package.

- Tweak id: `co.thomashulihan.better-browser-agent`
- Display name: `Better Browser Agent`
- Repository: `therealityreport/codex-tweaks`
- Main-process state key: `__codexpp_better_browser_agent_state__`

Install this checkout as a local or dev tweak under the custom id path:

```sh
codexplusplus dev /Users/thomashulihan/Applications/codex-tweaks/better-browser-agent --replace
```

If a manual install path is needed, keep it separate from the original package:

```sh
~/Library/Application Support/codex-plusplus/tweaks/co.thomashulihan.better-browser-agent
```

Codex++ store installs are keyed by tweak id. As long as this fork is installed under `co.thomashulihan.better-browser-agent`, original Better Browser store installs or updates land in their own package directory and cannot overwrite this custom checkout.

## Original Better Browser Conflict

Only one browser-patching Better Browser variant should run at a time. At startup, Better Browser Agent checks for the original Better Browser main-process global state key, `__codexpp_better_browser_state__`.

If that key is already present, Better Browser Agent:

- logs a clear warning;
- registers minimal custom status on `__codexpp_better_browser_agent_state__`;
- skips renderer, IPC, protocol, shortcut, reload, and `webContents` patching.

Disable the original Better Browser package before enabling Better Browser Agent. If Better Browser Agent is started twice, it disposes the prior custom instance before registering the replacement instance.

## Upstream Sync Boundary

Treat Bennett's original Better Browser repository as upstream source material only. Pull upstream changes into a review branch, then keep the custom manifest id, repository slug, main-process global namespace, symbols, IPC ownership key, and conflict guard intact. See [UPSTREAM.md](UPSTREAM.md) for the checklist.

## Features

- Opens up to 25 browser tabs from the side-panel plus menu.
- Keeps browser tab metadata, titles, favicons, snapshots, and annotation routing separate per tab.
- Opens browser DevTools inline inside the browser panel instead of in a detached external window.
- Supports DevTools docking on the left, bottom, or right.
- Adds a resize handle for inline DevTools.
- Adds an Inspect Element toolbar button next to screenshot and annotation controls.
- Adds a browser Theme picker with Dark and Light options.
- Adds keyboard shortcuts for browser tab switching, DevTools, and browser navigation.
- Adds trackpad swipe gestures for browser back and forward navigation, with visible gesture feedback.

## Agent DevTools Bridge

This section documents the bridge direction and operator contract for the next implementation slice. It is intentionally conservative: the browser remains usable without any agent bridge enabled, and this README does not claim broader capabilities than the code actually exposes.

- Default mode is read-only.
- Bridge-facing output is limited to tab metadata, console errors, failed network requests, screenshots, and bounded DOM/accessibility summaries.
- Sensitive data stays out of the default surface: cookies, local/session storage, authorization headers, request bodies, tokens, secrets, and full page text are excluded or redacted unless a future opt-in mode explicitly expands the contract.
- The evidence bundle goal is a compact, copyable handoff artifact with the current URL, a screenshot reference, console summary, network failures, and a bridge call trace.
- If shell access to `http://127.0.0.1:9222/json/list` is unavailable, the in-tweak Electron `webContents.debugger` path is the fallback transport. Endpoint reachability is a convenience check, not the source of truth for bridge health.

Accepted follow-ups from the revised plan are tracked as future work, not as shipped defaults:

- Evidence timeline ordering for URL changes, console errors, failed requests, screenshots, and bridge calls.
- Project session presets for common tab sets.
- Selector confidence ranking for `Agent Inspect`.
- Console message grouping and safe network reproduction snippets.
- Privacy redaction and a bridge usage audit log viewer.

## Extension Analysis Lab

Better Browser Agent includes local, dependency-free analysis helpers for studying how a Chrome extension affects a page before building a clean-room Codex++ version of the behavior.

Static analysis parses an unpacked extension without executing it:

```sh
node extension-analysis.js /path/to/unpacked-extension --json
```

The static profile reports manifest permissions, host access, content scripts, background/service-worker files, popup/action files, DNR rules, selectors, DOM writes, storage/message APIs, network calls, CSS injection, and a clean-room implementation brief.

Dynamic analysis scaffolding prepares an external Chrome/Chromium launch plan and shapes baseline-vs-extension observations into redacted behavior deltas. The dynamic runner tests do not require Chrome, but live observation should use a disposable Chrome profile with `--load-extension` and localhost-only remote debugging.

## Controls

### Browser Tabs

- Use the side-panel plus menu to open additional Browser tabs.
- Up to 25 Browser tabs can be open at once.
- `Ctrl+1` through `Ctrl+9` switches between right-panel tabs while the right panel or browser has focus.
- On macOS, `Cmd+1` through `Cmd+9` is also handled by the renderer shortcut path.

### Navigation

- macOS: `Cmd+Left` and `Cmd+Right` navigate browser history.
- Windows/Linux: `Ctrl+Left` and `Ctrl+Right` navigate browser history.
- Horizontal trackpad swipes trigger back/forward when browser history is available.
- Gesture UI is disabled when the active browser cannot go in that direction.

### DevTools

- Click the Inspect Element toolbar button to toggle inline DevTools.
- Keyboard shortcut:
  - macOS: `Cmd+Option+I`
  - Windows/Linux: `Ctrl+Shift+I`
  - `F12` also toggles DevTools.
- The browser tools menu contains `Dock DevTools` controls for left, bottom, and right docking.
- DevTools open/closed state is tracked per browser tab.

### Theme

- The browser tools menu contains a `Theme` row with `Dark` and `Light` choices.
- Theme changes are applied to browser `webContents` with Chromium `Emulation.setEmulatedMedia` for `prefers-color-scheme`.
- A page-level fallback also updates `color-scheme` and common theme attributes such as `data-color-mode`, `data-theme`, and `data-bs-theme` for sites that respond to DOM theme hints.

## Implementation Notes

The tweak runs in the Electron main process and installs these hooks:

- `protocol.handle("app", ...)` wraps selected renderer assets as they are served.
- `ipcMain.handle(...)` observes renderer messages sent through `codex_desktop:message-from-view`.
- `app.on("web-contents-created", ...)` patches browser `webContents` methods.
- `globalShortcut` registers right-panel tab switching while a Codex window is focused.

Renderer asset patches currently target:

- `use-model-settings-*`: multi-tab browser creation, browser tab metadata, and annotation routing.
- `review-runtime-bridge-*`: plus-menu browser availability and browser tab detection.
- `app-shell-*`: active browser tab shortcut state and right-panel tab switching.

Main-process `webContents` patches currently override:

- `openDevTools`
- `closeDevTools`
- `inspectElement`
- `send`

Inline DevTools is implemented with Electron `BrowserView` instances:

- one `BrowserView` hosts the DevTools frontend;
- one small `BrowserView` hosts the resize handle;
- bounds are recomputed against the visible browser panel area.

## Verification

Run these from the tweaks directory:

```sh
node --check index.js
BETTER_BROWSER_TEST=1 node index.js
```

For live debugging, use the Codex app CDP endpoint:

```sh
curl -s http://127.0.0.1:9222/json/list
```

Useful live checks:

- Confirm the app shell injected menu script version:

```js
window.__codexppBetterBrowserDevToolsDockMenu?.version
```

- Confirm a browser page is seeing the intended theme:

```js
matchMedia("(prefers-color-scheme: dark)").matches
matchMedia("(prefers-color-scheme: light)").matches
getComputedStyle(document.body).backgroundColor
```

Bridge validation notes:

- If `curl -s http://127.0.0.1:9222/json/list` fails from the shell, verify the same browser tab through the Electron `webContents.debugger` fallback instead of treating the endpoint as a hard dependency.
- Keep bridge validation read-only unless and until a future opt-in mutation path is documented.
- Treat a successful evidence bundle as the main operator handoff artifact: it should be enough to explain the tab state, the failure mode, and the remaining work without exposing secrets.

## Troubleshooting

- If DevTools opens as a separate window, the target browser `webContents` was not resolved to an inline entry. Check active browser conversation hints and `webContentsId` resolution.
- If the theme menu changes UI state but the page does not change, verify `Emulation.setEmulatedMedia` is reaching the webview target. Some external CDP clients can block Electron's `webContents.debugger`; the fallback handles common DOM-driven theme systems but cannot fully replace media emulation for every site.
- If the shell endpoint at `127.0.0.1:9222` is unavailable, use the Electron fallback path and note that the browser can still be healthy even when the external CDP endpoint is not reachable.
- If annotations work on the first tab but not later tabs, check direct-comment conversation alias routing and the base conversation mirror in `patchUseModelSettings`.
- If inline DevTools lags behind panel resizing, check BrowserView bounds polling and `getBrowserPageContentBounds`.
