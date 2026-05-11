/**
 * Mode Switcher tweak.
 *
 * Adds a "Mode" section above "Codex++ Updates" in the Codex++ Config page
 * with a two-segment pill (Codex / Codex++). Flipping the pill toggles every
 * OTHER user tweak between enabled and disabled, then reloads the renderer
 * so the change takes effect immediately.
 *
 * Why a tweak instead of a runtime patch: tweaks live under
 *   ~/Library/Application Support/codex-plusplus/tweaks/
 * which is OUTSIDE the codex-plusplus source dir, so codex-plusplus
 * self-updates (which atomically rename the source root) leave it untouched.
 *
 * Coordination: when going to "Codex" mode, we snapshot every other tweak's
 * current `enabled` state into our own data dir, then write `enabled: false`
 * for each in the runtime's config.json. When going back to "Codex++", we
 * restore the snapshot. We do NOT use the v0.1.3 `safeMode` flag, because
 * that would also disable us — leaving no UI to flip back from.
 *
 * Renderer code path uses ONLY DOM APIs and `api.ipc.invoke`. The renderer
 * runs in Codex's sandboxed context (sandbox: true) where Node's `require`
 * is unavailable, so all `require()` calls live inside the main half.
 */

const SELF_ID = "co.thomas.mode-switcher";

module.exports = {
  start(api) {
    if (api.process === "main") {
      return startMain(api);
    }
    return startRenderer(api);
  },
  stop() {
    // Renderer half returns its own teardown; main half has no cleanup.
  },
};

// ────────────────────────────────────────────────────────── main half ──

function startMain(api) {
  const path = require("node:path");
  const fs = require("node:fs");
  const os = require("node:os");

  const ROOT_DIR = path.join(
    os.homedir(),
    "Library",
    "Application Support",
    "codex-plusplus",
  );
  const CONFIG_PATH = path.join(ROOT_DIR, "config.json");
  const TWEAKS_DIR = path.join(ROOT_DIR, "tweaks");
  const DATA_DIR = path.join(ROOT_DIR, "tweak-data", SELF_ID);
  const STATE_PATH = path.join(DATA_DIR, "state.json");
  const RELOAD_SENTINEL = path.join(TWEAKS_DIR, ".codexpp-safe-mode-reload");

  api.log.info("[mode-switcher] main provider active");
  removeStaleIpcHandlers(api);

  api.ipc.handle("get-mode", () => readState().mode);

  api.ipc.handle("set-mode", (mode) => {
    const next = mode === "regular" ? "regular" : "plusplus";
    const state = readState();
    if (state.mode === next) return { mode: next, changed: false };

    const cfg = readConfig();
    cfg.tweaks = cfg.tweaks ?? {};
    const otherIds = listTweakIdsExcludingSelf();

    if (next === "regular") {
      const snapshot = {};
      for (const id of otherIds) {
        const enabled = cfg.tweaks[id]?.enabled !== false; // default true
        snapshot[id] = enabled;
        cfg.tweaks[id] = Object.assign({}, cfg.tweaks[id], { enabled: false });
      }
      state.snapshot = snapshot;
    } else {
      const snapshot = state.snapshot || {};
      for (const id of otherIds) {
        const wasEnabled = id in snapshot ? snapshot[id] : true;
        cfg.tweaks[id] = Object.assign({}, cfg.tweaks[id], {
          enabled: wasEnabled,
        });
      }
      state.snapshot = {};
    }

    state.mode = next;
    writeConfig(cfg);
    writeState(state);
    touchReloadSentinel();
    api.log.info(
      `[mode-switcher] mode set to ${next} (others affected: ${otherIds.length})`,
    );
    return { mode: next, changed: true };
  });

  function listTweakIdsExcludingSelf() {
    let entries;
    try {
      entries = fs.readdirSync(TWEAKS_DIR, { withFileTypes: true });
    } catch {
      return [];
    }
    const ids = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(".")) continue;
      if (entry.name.endsWith(".bak")) continue;
      try {
        const manifest = JSON.parse(
          fs.readFileSync(
            path.join(TWEAKS_DIR, entry.name, "manifest.json"),
            "utf8",
          ),
        );
        if (typeof manifest.id === "string" && manifest.id !== SELF_ID) {
          ids.push(manifest.id);
        }
      } catch {
        /* skip unreadable manifests */
      }
    }
    return ids;
  }

  function readConfig() {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    } catch {
      return {};
    }
  }

  function writeConfig(cfg) {
    const tmp = CONFIG_PATH + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, CONFIG_PATH);
  }

  function readState() {
    try {
      const raw = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
      return {
        mode: raw.mode === "regular" ? "regular" : "plusplus",
        snapshot:
          raw.snapshot && typeof raw.snapshot === "object" ? raw.snapshot : {},
      };
    } catch {
      return { mode: "plusplus", snapshot: {} };
    }
  }

  function writeState(state) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      STATE_PATH,
      JSON.stringify(state, null, 2) + "\n",
      "utf8",
    );
  }

  function touchReloadSentinel() {
    try {
      fs.mkdirSync(TWEAKS_DIR, { recursive: true });
      fs.writeFileSync(RELOAD_SENTINEL, String(Date.now()), "utf8");
    } catch {
      /* best-effort */
    }
  }

  function removeStaleIpcHandlers(api) {
    try {
      const { ipcMain } = require("electron");
      ipcMain.removeHandler(`codexpp:${SELF_ID}:get-mode`);
      ipcMain.removeHandler(`codexpp:${SELF_ID}:set-mode`);
    } catch (error) {
      api.log.warn("[mode-switcher] failed to clear stale IPC handlers", String(error));
    }
  }
}

// ─────────────────────────────────────────────────────── renderer half ──

function startRenderer(api) {
  api.log.info("[mode-switcher] renderer provider active");

  let injecting = false;

  // Eager refresh so first paint matches state.
  api.ipc
    .invoke("get-mode")
    .then(() => {
      void tryInject();
    })
    .catch(() => {});

  const observer = new MutationObserver(() => {
    void tryInject();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  async function tryInject() {
    if (injecting) return;
    if (document.querySelector("[data-codexpp-mode-switcher]")) return;

    const anchorSection = findUpdatesSection();
    if (!anchorSection) return;

    // If the runtime's source-level Mode section is already rendered (it is,
    // until a self-update wipes those source mods), don't add a duplicate.
    const prev = anchorSection.previousElementSibling;
    if (prev && /^Mode$/m.test((prev.textContent || "").trim())) return;

    injecting = true;
    try {
      const currentMode =
        (await api.ipc.invoke("get-mode")) === "regular"
          ? "regular"
          : "plusplus";
      const section = buildModeSection(currentMode, async (next) => {
        await api.ipc.invoke("set-mode", next);
        location.reload();
      });
      section.dataset.codexppModeSwitcher = "true";
      anchorSection.parentElement?.insertBefore(section, anchorSection);
    } catch (e) {
      api.log.warn("[mode-switcher] inject failed", String(e));
    } finally {
      injecting = false;
    }
  }

  return () => {
    observer.disconnect();
    document.querySelector("[data-codexpp-mode-switcher]")?.remove();
  };
}

function findUpdatesSection() {
  const sections = document.querySelectorAll("section");
  for (const sec of sections) {
    const hits = sec.querySelectorAll("div, h1, h2, h3, span");
    for (const node of hits) {
      const t = (node.textContent || "").trim();
      if (t === "Codex++ Updates") return sec;
    }
  }
  return null;
}

function buildModeSection(currentMode, onChange) {
  const section = document.createElement("section");
  section.className = "flex flex-col gap-2";

  const headWrap = document.createElement("div");
  headWrap.className =
    "flex h-toolbar items-center justify-between gap-2 px-0 py-0";
  const head = document.createElement("div");
  head.className = "flex min-w-0 flex-1 flex-col gap-1";
  const heading = document.createElement("div");
  heading.className = "text-base font-medium text-token-text-primary";
  heading.textContent = "Mode";
  head.appendChild(heading);
  headWrap.appendChild(head);
  section.appendChild(headWrap);

  const card = document.createElement("div");
  card.className =
    "border-token-border flex flex-col divide-y-[0.5px] divide-token-border rounded-lg border";
  card.style.backgroundColor =
    "var(--color-background-panel, var(--color-token-bg-fog))";

  const row = document.createElement("div");
  row.className = "flex items-center justify-between gap-4 p-3";

  const left = document.createElement("div");
  left.className = "flex min-w-0 flex-col gap-1";
  const rowTitle = document.createElement("div");
  rowTitle.className = "min-w-0 text-sm text-token-text-primary";
  rowTitle.textContent = "Experience";
  const rowDesc = document.createElement("div");
  rowDesc.className = "text-token-text-secondary min-w-0 text-sm";
  rowDesc.textContent =
    "Switch between stock Codex and your Codex++ tweaks. Reloads the window.";
  left.appendChild(rowTitle);
  left.appendChild(rowDesc);
  row.appendChild(left);
  row.appendChild(buildSegmentedPill(currentMode, onChange));
  card.appendChild(row);
  section.appendChild(card);

  return section;
}

function buildSegmentedPill(initial, onChange) {
  const group = document.createElement("div");
  group.setAttribute("role", "radiogroup");
  group.className =
    "inline-flex shrink-0 items-center rounded-full bg-token-foreground/10 p-0.5 text-sm";

  const options = [
    { value: "regular", label: "Codex" },
    { value: "plusplus", label: "Codex++" },
  ];
  const buttons = [];
  let current = initial;
  let busy = false;

  const apply = (value) => {
    current = value;
    for (const b of buttons) {
      const on = b.dataset.value === value;
      b.setAttribute("aria-checked", String(on));
      b.dataset.state = on ? "checked" : "unchecked";
      b.className =
        "rounded-full px-3 py-1 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-token-focus-border " +
        (on
          ? "bg-token-charts-blue text-white shadow-sm"
          : "text-token-text-secondary hover:text-token-text-primary");
    }
  };

  for (const opt of options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("role", "radio");
    btn.dataset.value = opt.value;
    btn.textContent = opt.label;
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (busy) return;
      const next = btn.dataset.value;
      if (next === current) return;
      busy = true;
      apply(next);
      for (const b of buttons) b.disabled = true;
      try {
        await onChange(next);
      } finally {
        busy = false;
        for (const b of buttons) b.disabled = false;
      }
    });
    buttons.push(btn);
    group.appendChild(btn);
  }

  apply(initial);
  return group;
}
