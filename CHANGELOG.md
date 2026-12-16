# Changelog

## 0.5.3 — 2026-12-16

**Fix Agents bottom panel stale cache, wire `magpie.onVisibility`, and fix stuck Refresh button**

- Wired Magpie's native `window.magpie.onVisibility((visible) => ...)` lifecycle hook in `ui/app.js` so switching between the Agents page and Sidebar page immediately refreshes both `catalog-data.js` and `magpie.options.get()` (standard `document.visibilitychange` does not fire for CSS-hidden SPA iframes).
- Removed static un-busted `<script src="catalog-data.js">` from `ui/panel.html` and `ui/index.html`, version-stamped `app.js?v=0.5.3` and `style.css?v=0.5.3` to defeat WebView cache across plugin updates, and loaded a cache-busted `catalog-data.js?t=...` before the first render.
- Fixed the `Refresh` button getting stuck on `Refreshing…` / `刷新中…` (reset `refreshing = false` before `render()` and added a 3s script-load timeout guard).
- Synced `magpie.options.get()` during visible polling so changes saved in the Sidebar page reflect in the Agents bottom panel automatically even inside opaque-origin (`sandbox="allow-scripts"`) iframes.

## 0.5.2 — 2026-12-16

**Live synchronization between Agents panel & Sidebar page + auto-heal stale built-in overrides**

- Added zero-network live snapshot reloading (`catalog-data.js?t=...`) in `ui/app.js` on init, window focus, visibility changes, a 2.5s visible poll, `BroadcastChannel` cross-iframe updates, and a manual **Refresh** button — fixing stale "Not connected / Built-in conflict" UI state when Magpie keeps the Agents bottom panel iframe mounted across agent switches.
- Prevented saving Magpie's obsolete built-in placeholder (`llm-model-magpie`) into task overrides when `builtinConflict` is active, and added a one-click broken-override cleanup banner.
- Added automatic self-healing in `lib/role-sync.mjs` to clear leftover `llm-model-magpie` task overrides once `DeepTutor+` connects with the full model catalog.
- Fixed `findPluginEntry()` to prefer an active plugin entry over a disabled (`off: true`) duplicate in `plugins.json`.

## 0.5.1 — 2026-12-16

**Magpie Embedding routing & explicit vision capability sync**

- Merged and adapted [PR #2](https://github.com/Emilia06120878/magpie-agent-deeptutor/pull/2) from **@sdloghub**, preserving the contributor's original commits.
- Added optional Magpie Embedding routing (`lib/embedding-bridge.mjs`):
  - Configure a qualified Magpie embedding route (`provider/model`) via `magpie plugin options <plugin> '{"embeddingModel":"ollama/bge-m3:latest"}'`, via **DeepTutor+**'s expanded `agent.settings` (`magpie deeptutor-plus embedding_model <provider/model>`), or directly in the Magpie Agents panel / sidebar page.
  - Writes a plugin-owned `embedding-profile-magpie` pointing at `<gateway>/v1/embeddings` (reusing the chat gateway key only when the origin matches, setting `send_dimensions: false`), preserves manual DeepTutor-side selections on reload, and restores the prior embedding selection when cleared.
  - Added Embedding status reporting to `tools/doctor.mjs` and the UI snapshot.
- Synced explicit `images: false` flags from Magpie as `capabilities.vision: false` (in addition to `vision: true`, `reasoning`, and `codex_supported_reasoning_levels`), overriding DeepTutor's name-based vision detection when Magpie declares a model does not accept images. Models without a boolean flag still defer to DeepTutor's automatic detection.
- Fixed platform-specific test fixtures in `test/detection.test.mjs` (`/bin/sh`, `desktopWorkspace()`, and POSIX symlink types) so `npm test` runs cleanly on Windows, macOS, and Linux.

## 0.5.0 — 2026-12-16

**Fix single-model collision with Magpie's built-in `deeptutor` agent**

- Renamed the plugin agent ID from `deeptutor` to `deeptutor-plus` (display name `DeepTutor+`, aliases `dt-plus`, `deeptutor-all`) so Magpie no longer refuses the plugin after adding its own built-in single-model `deeptutor` agent.
- Full Magpie model catalog sync works again on Windows, macOS, and Linux, setting the model selected in Magpie as DeepTutor's active default while exposing every other Magpie model in DeepTutor's model picker.
- Mapped Magpie model capability flags (`images` → `capabilities.vision`, `efforts` → `capabilities.reasoning` and `codex_supported_reasoning_levels`) onto synced DeepTutor model entries.

**All 14 DeepTutor task & auxiliary models configurable from Magpie**

- Added `agent.settings` (bilingual labels/hints, core vs. advanced grouping) on the expandable **DeepTutor+** row for all 14 DeepTutor auxiliary model slots:
  - Global task default (`task_default`) + all 10 per-task overrides (`session_title`, `chat_starters`, `chat_ask_hint`, `mastery_goal_name`, `mastery_ask_hint`, `reading_ask_hint`, `reading_vocabulary`, `reading_translation`, `reading_guidance`, `reading_quiz`).
  - Document image caption vision model (`image_description` → `document_parsing.json`), RAG query rewrite model (`query_rewrite` → `query_rewrite.json`), and LightRAG default LLM (`lightrag_llm` → `lightrag.json`).
- Added a native-themed Magpie Agents page panel (`ui/panel.html`), sidebar page (`ui/index.html`), and agent row menu action with real model dropdown pickers, vision/reasoning badges, and one-click batch fill/reset.
- Added two-way role sync in `lib/role-sync.mjs` and atomic directory watchers in `index.mjs` so atomic rename writes never drop file-watch events.

**MCP bridge, Linux desktop discovery & diagnostics**

- Automatically sets `allow_private_network: true` for loopback HTTP/SSE MCP servers translated from Magpie's Library so DeepTutor 1.7.x's SSRF guard does not block local Magpie MCP tools.
- Added `diagnoseMcpRegistry()` and upgraded `tools/doctor.mjs` to catch built-in single-model `deeptutor` conflicts (`llm-model-magpie`), broken task override references, dead ephemeral `--runtime` PID MCP entries (such as closed desktop app bridges), and missing stdio binaries.
- Added Linux Open DeepTutor desktop workspace discovery (`$XDG_CONFIG_HOME` / `~/.config/Open DeepTutor/workspace`).
- Rewrote `README.md` and `README.en.md` from scratch.

## 0.4.1 — 2026-11-28

**Discover card icon**

- Added `magpie.icon` to `package.json`. Magpie's Plugins → Discover list reads the icon from there, not from the agent module, so the plugin was listed with the placeholder tile although the Agents page showed the right mark.
- The value is the same embedded 128×128 PNG of DeepTutor's app icon that `agent.icon` already carries; a test keeps the two identical.
- Takes effect in Discover once the next `tagged.json` rebuild reads this `package.json` from the default branch.

**Documentation privacy**

- Replaced the real model and routing-group names in the README and docs examples, and in the test data, with invented ones. No behaviour change.
- Replaced the private LAN and proxy-range addresses in the `NO_PROXY` troubleshooting example with documentation addresses (RFC 5737).
- Added a test that fails when a private or proxy address is written into the docs or the test data again. It lists no model names, since such a list would publish the names it keeps out.

## 0.4.0 — 2026-11-25

**Home-link desktop integration**

- Merged and adapted [PR #1](https://github.com/Emilia06120878/magpie-agent-deeptutor/pull/1) from **@zonsunny**, preserving the contributor's original commits.
- The plugin host now points the fixed `~/.config/magpie/deeptutor-home` link at an explicit `DEEPTUTOR_HOME` or the standard Open DeepTutor desktop workspace. The agent descriptor always uses that link, so direct installation needs no automatic user-environment persistence.
- Magpie still performs its own model-catalog merge, backup and disconnect restore, now through the link. MCP discovery uses the same selected workspace.
- Retained the generic installers, managed-desktop doctor checks and expanded tests from 0.3.x. Added stale-link cleanup, real-directory protection and checks that missing or invalid workspaces are not created.
- The previous environment-persisting implementation remains available on the `archive/desktop-env-0.3.1` branch. Model routing and MCP formats are unchanged.

## 0.3.1 — 2026-11-24

**Automatic desktop configuration for direct plugin installs**

- Direct `magpie plugin add` installation now configures a standard Open
  DeepTutor desktop workspace from the normal plugin
  host, so running an external installer first is no longer required.
- Discovery still requires an existing desktop `model_catalog.json` and uses only
  standard Windows / macOS user data locations. No model catalog is created or
  modified by workspace discovery.
- Windows persists `DEEPTUTOR_HOME` for the current user; macOS uses `launchctl`
  and the plugin's per-user LaunchAgent. Existing non-empty values are preserved,
  and `MAGPIE_DEEPTUTOR_NO_PERSIST=1` provides a current-host-only opt-out.
- Persistence errors are diagnostic and do not prevent the plugin host or MCP
  bridge from loading. Both READMEs document direct installs, restart behavior,
  explicit overrides and troubleshooting.
- Added isolated tests for Windows and macOS discovery, persistence commands,
  special-character paths, existing configuration, missing catalogs, opt-out and
  failure fallback. Model routing and MCP sync formats are unchanged.

## 0.3.0 — 2026-11-24

**Open DeepTutor desktop discovery**

- Added generic desktop workspace discovery for Windows (`%LOCALAPPDATA%`) and
  macOS (the current user's `Library/Application Support`). No application
  install directory, user name or drive letter is hard-coded.
- `install.ps1` and `install.sh` now select an existing workspace, configure
  `DEEPTUTOR_HOME` for Magpie, and install the plugin. Desktop workspaces are
  preferred when both desktop and legacy CLI editions are present; explicit
  overrides remain available. Check-only modes allow a side-effect-free dry run.
- Windows persists the variable for the current user. macOS applies it through
  `launchctl` and a per-user LaunchAgent so restarted GUI processes can inherit it.
- `tools/doctor.mjs` recognizes the managed desktop runtime and no longer demands
  an unrelated legacy CLI binary or version for that workspace. `--home` remains
  the highest-priority override.
- Expanded unit/integration tests cover desktop preference, explicit overrides,
  read-only discovery, installer check-only behavior and machine-specific path
  regression checks. Both READMEs document detection, restart and troubleshooting.
- The model catalog and Library MCP sync formats are unchanged from 0.2.0.

## 0.2.0 — 2026-11-08

**Library MCP support**

- DeepTutor is now offered as a selectable agent in Magpie's Library → MCP through
  `agent.library.mcp` with `mcpFormat: "claude"`.
- `index.mjs` watches Magpie's Claude-shaped bridge file and translates selected
  HTTP, SSE and stdio servers into DeepTutor 1.7.0's `servers` registry at
  `$DEEPTUTOR_HOME/data/user/settings/mcp.json`.
- Synced servers carry the `magpie-deeptutor-` prefix. User-added servers and
  DeepTutor-owned fields on synced entries are preserved; stale owned entries
  are removed when a Library assignment is withdrawn. Unreadable bridge or
  registry JSON is never overwritten, and unsupported transports are reported.
- `tools/doctor.mjs` reports the bridge, the MCP registry and the synced/user-owned
  counts. New tests cover the descriptor, translation, ownership, empty selections,
  missing `DEEPTUTOR_HOME`, and the plugin host.
- The model route written by `connect()` is unchanged.

**Known limitation**

- DeepTutor does not watch `mcp.json`. Restart `deeptutor serve` (or save once in
  its MCP settings) to refresh live connections after a Library change.

## 0.1.0 — 2026-11-01

First public release.

**What it does**

- `kind: agent` plugin for Magpie: agent id `deeptutor`, display name `DeepTutor`, DeepTutor's own app icon.
- Writes DeepTutor's live LLM route into `$DEEPTUTOR_HOME/data/user/settings/model_catalog.json`:
  `services.llm.profiles`, `services.llm.active_profile_id`, `services.llm.active_model_id`.
  `setup.json` is left alone — it is only the input file of `deeptutor config apply`.
- Every model Magpie offers the agent is written into the single `llm-profile-magpie` profile, so
  DeepTutor's own model picker lists the whole Magpie catalog (60 models on a fully signed-in
  Magpie) and the user switches between them inside DeepTutor.
- `active_model_id` always points at an entry that exists: the picked model is appended when an
  incomplete model list omitted it.
- `context_window` is carried onto each model entry from Magpie's `context`, but only when it is a
  positive whole number — Magpie reports `0` for "unknown", which would otherwise tell DeepTutor
  the model has no context at all.
- Model ids are de-duplicated (first occurrence wins, input order preserved) and entries with
  missing, empty or whitespace-only ids are dropped instead of written.
- `models` that is missing, `null`, empty or not an array falls back to the picked model, so the
  plugin still works with an older Magpie. The `models` input is never mutated.
- Declares `model: "services.llm.active_model_id"`, so Magpie's model picker and the written config
  cannot drift apart.
- Detected through `bin: "deeptutor"` and `dir: "$DEEPTUTOR_HOME"`; never creates files just to be
  detected.
- `tools/doctor.mjs`: three-route discovery (environment / candidate paths / `--home`), version gate
  (>= 1.7.0), catalog validation, and the exact `DEEPTUTOR_HOME` to export.
- `test/run-tests.mjs`: 30 assertions, including a simulation of Magpie's key-path merge,
  DeepTutor's own profile → model resolution, and the disconnect restore path.

**Deliberate non-goals**

- Does not touch `setup.json`.
- Does not start or stop `deeptutor serve`.
- Does not touch the `embedding` / `search` sections.
- Not published to npm, not added to Magpie's official registry.
