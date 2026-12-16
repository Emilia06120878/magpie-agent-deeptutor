<div align="center">

# DeepTutor+ · Magpie Agent Plugin

**Sync Every Magpie Model at Once · Configure All 15 Task, Auxiliary & Embedding Models in Magpie · Library MCP Bridge**

[![DeepTutor](https://img.shields.io/badge/DeepTutor-%E2%89%A5%201.7.0-4f46e5?style=flat-square)](https://github.com/HKUDS/DeepTutor)
[![Magpie](https://img.shields.io/badge/Magpie-Agent%20Plugin-111827?style=flat-square)](https://usemagpie.ai)
[![Platforms](https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-0ea5e9?style=flat-square)](#cross-platform-workspace-discovery)
[![License](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)](LICENSE)

[简体中文](README.md) · **English** · [Changelog](CHANGELOG.md) · [Config Architecture](docs/deeptutor-config.md) · [MCP Bridge](docs/deeptutor-mcp.md)

</div>

---

## Why DeepTutor+?

Recent releases of Magpie ship a built-in `deeptutor` agent that writes only **one** selected model (`llm-model-magpie`) into DeepTutor. That prevents switching between your other Magpie models inside DeepTutor and leaves per-task model overrides dangling.

**`DeepTutor+` (agent ID: `deeptutor-plus`)** registers cleanly alongside Magpie's built-in agents without ID collision and delivers the complete DeepTutor experience:

| Capability | Magpie built-in `deeptutor` | **DeepTutor+ (`deeptutor-plus`)** |
| :--- | :---: | :---: |
| Write every Magpie model & routing group so you can switch inside DeepTutor | Single model only | **Full catalog** (picked model = default) |
| Map `context_window`, explicit `capabilities.vision` (`true`/`false`), and `capabilities.reasoning` | No | **Automatic** |
| Configure all 14 task/auxiliary models + optional Embedding route in Magpie | No | **Expandable row + Agents dropdown panel** |
| Library MCP sync with loopback SSRF allowlist & health checks | Basic | **Full translation + diagnostics** |
| Clean restore on disconnect (`search`, `setup.json` untouched; Embedding opt-in & restorable) | Yes | **Yes** |

---

## Highlights

- **Entire Magpie Catalog in One Click**: Every model and routing group Magpie exposes is written into DeepTutor's live `model_catalog.json` under the `Magpie` profile, with your picked model set as active default.
- **Capability-Aware Entries**: Carries positive integer `context_window`, explicit `capabilities.vision` (both `true` and `false`, overriding name-based guesses while leaving unspecified models to DeepTutor's auto-detection), `capabilities.reasoning`, and supported reasoning effort levels.
- **All 15 Auxiliary, Task & Embedding Models Managed Inside Magpie**:
  - **Expandable Agent Row (`agent.settings`)**: Expand **DeepTutor+** on Magpie's Agents page (or use `magpie deeptutor-plus <key> <model>`) to configure core chat tasks right inline, with Mastery, Reading, Parsing, RAG, and optional **Embedding routing** tucked under Advanced.
  - **Native-Themed Dropdown Panel & Sidebar Page**: Embedded directly at the bottom of Magpie's Agents page and in the Plugins sidebar with real model dropdowns, an embedding combobox, vision/reasoning badges, one-click batch-fill for all 11 task models, and one-click reset.
  - **Optional Magpie Embedding Routing**: Route DeepTutor's Embedding service through Magpie's `/v1/embeddings` endpoint via the UI panel, expanded settings, or `magpie plugin options` — reusing the chat gateway key only on the same origin and restoring the prior selection when cleared.
- **Library MCP Bridge + Diagnostics**: Translates Magpie Library HTTP, SSE, and stdio MCP servers into DeepTutor's `mcp.json` under the `magpie-deeptutor-` prefix, auto-enables `allow_private_network: true` for loopback HTTP/SSE servers, and preserves all user-owned servers.
- **Zero-Env Desktop Auto-Discovery**: Automatically finds Open DeepTutor on Windows, macOS, and Linux via `~/.config/magpie/deeptutor-home`, while honoring an explicit `DEEPTUTOR_HOME` for CLI or custom workspaces.

---

## Quick Start

### 1. Prerequisites

- **Magpie** installed and serving its local gateway (`http://127.0.0.1:3425`).
- **DeepTutor ≥ 1.7.0** (Open DeepTutor desktop launched at least once, or an initialized CLI workspace).

### 2. Install

**Option A — Add directly in Magpie (recommended)**

Open Magpie → **Plugins** → add:

```text
github:Emilia06120878/magpie-agent-deeptutor
```

Or via CLI:

```bash
magpie plugin add github:Emilia06120878/magpie-agent-deeptutor
```

**Option B — One-line installer**

```powershell
# Windows (PowerShell)
powershell -c "irm https://raw.githubusercontent.com/Emilia06120878/magpie-agent-deeptutor/main/install.ps1 | iex"
```

```bash
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/Emilia06120878/magpie-agent-deeptutor/main/install.sh | sh
```

### 3. Connect DeepTutor+

> **Important**: If Magpie's built-in `DeepTutor` agent was previously connected, disconnect it first (`magpie deeptutor disconnect`) so its single-model profile does not overwrite the full catalog.

1. Disconnect built-in `DeepTutor` on the Agents page (or run `magpie deeptutor disconnect`).
2. Under **DeepTutor+**, pick your default main chat model — every Magpie model is synced at once.
3. Configure any of the 15 task, auxiliary & embedding models using either the **DeepTutor+ Task Models** dropdown panel on the Agents page, the **DeepTutor+** sidebar page, or the expanded **DeepTutor+** row.
4. Assign Library MCP servers to **DeepTutor+** if desired.
5. Start a new chat in DeepTutor (restart Open DeepTutor after changing MCP servers).

---

## All 15 Task, Auxiliary & Embedding Models

| Group | Key | Purpose | DeepTutor Target | Row Visibility |
| :--- | :--- | :--- | :--- | :---: |
| **Chat** | `task_default` | Global default fast task model | `model_catalog.json` → `services.task` | Always visible |
| **Chat** | `session_title` | Automatic session title generation | `model_catalog.json` → `overrides.session_title` | Always visible |
| **Chat** | `chat_starters` | Session suggestions & starter prompts | `model_catalog.json` → `overrides.chat_starters` | Always visible |
| **Chat** | `chat_ask_hint` | Inline follow-up hints in chat | `model_catalog.json` → `overrides.chat_ask_hint` | Always visible |
| **Mastery** | `mastery_goal_name` | Learning mastery goal naming | `model_catalog.json` → `overrides.mastery_goal_name` | Advanced |
| **Mastery** | `mastery_ask_hint` | Inline hints in mastery view | `model_catalog.json` → `overrides.mastery_ask_hint` | Advanced |
| **Reading** | `reading_ask_hint` | Highlighted passage Q&A hints | `model_catalog.json` → `overrides.reading_ask_hint` | Advanced |
| **Reading** | `reading_vocabulary` | Term & vocabulary explanations | `model_catalog.json` → `overrides.reading_vocabulary` | Advanced |
| **Reading** | `reading_translation` | Highlighted passage translation | `model_catalog.json` → `overrides.reading_translation` | Advanced |
| **Reading** | `reading_guidance` | Guided reading notes | `model_catalog.json` → `overrides.reading_guidance` | Advanced |
| **Reading** | `reading_quiz` | Reading comprehension quizzes | `model_catalog.json` → `overrides.reading_quiz` | Advanced |
| **Parsing** | `image_description` | Vision model for figure captioning | `document_parsing.json` → `image_description_model` | Advanced |
| **RAG** | `query_rewrite` | Retrieval query rewriting | `query_rewrite.json` → `model` | Advanced |
| **RAG** | `lightrag_llm` | Dedicated LightRAG default LLM | `lightrag.json` → `llm_profile_id / llm_model_id` | Advanced |
| **RAG** | `embedding_model` | Knowledge base embedding route (qualified `provider/model`) | `model_catalog.json` → `services.embedding` (`/v1/embeddings`) | Advanced |

> Leaving any role empty cleanly removes its Magpie override (clearing `embedding_model` removes `embedding-profile-magpie` and restores the previous embedding selection) without touching non-Magpie user profiles.
>
> **Optional plugin-options CLI for embeddings**:
> ```bash
> magpie plugin options github:Emilia06120878/magpie-agent-deeptutor '{"embeddingModel":"ollama/bge-m3:latest"}'
> ```
> Verify the connection in DeepTutor's Embedding settings before indexing; changing embedding models may require rebuilding existing knowledge-base indexes.

---

## Architecture

```text
Magpie Agents Page (DeepTutor+)
  ├── Default Model ──▶ deeptutor.agent.mjs (moejs)
  │                       └── Writes full catalog to model_catalog.json → services.llm.profiles[0]
  │                           (context_window, capabilities.vision, reasoning efforts)
  │
  ├── Expanded Row / Agents Panel / Sidebar Page
  │                       └── Updates magpie_deeptutor.roles or plugins.json options
  │                             └── index.mjs (Bun host directory watcher)
  │                                   ├── Syncs services.task + 10 task overrides + optional services.embedding
  │                                   ├── Syncs document_parsing.json, query_rewrite.json, lightrag.json
  │                                   └── Refreshes ui/catalog-data.js (zero-network CSP-safe snapshot)
  │
  └── Library → MCP
                          └── ~/.config/magpie/deeptutor-mcp-bridge.json (Claude format)
                                └── index.mjs translates into mcp.json (keeps user servers + loopback SSRF allow)
```

---

## Cross-Platform Workspace Discovery

1. Explicit `DEEPTUTOR_HOME` environment variable (CLI or custom layouts).
2. Standard Open DeepTutor desktop workspace (once `model_catalog.json` exists):
   - **Windows**: `%LOCALAPPDATA%\Open DeepTutor\workspace`
   - **macOS**: `~/Library/Application Support/Open DeepTutor/workspace`
   - **Linux**: `${XDG_CONFIG_HOME:-~/.config}/Open DeepTutor/workspace`

---

## Command Reference

| Action | Command |
| :--- | :--- |
| Run full health & preflight check | `node tools/doctor.mjs` (or `--json`) |
| Disconnect Magpie built-in single-model `deeptutor` | `magpie deeptutor disconnect` |
| Connect **DeepTutor+** with a default model | `magpie deeptutor-plus group/acme-chat` |
| Set a task/auxiliary model from CLI | `magpie deeptutor-plus session_title group/acme-fast` |
| Inspect **DeepTutor+** state | `magpie deeptutor-plus` |
| Disconnect **DeepTutor+** and restore previous config | `magpie deeptutor-plus disconnect` |
| Run the test suite | `npm test` |

---

## Troubleshooting

<details>
<summary><b>DeepTutor only shows 1 model instead of all Magpie models</b></summary>

Run `node tools/doctor.mjs`. If it reports `Magpie's built-in single-model "deeptutor" agent is currently active`, disconnect the built-in agent (`magpie deeptutor disconnect`) and connect **DeepTutor+** (`deeptutor-plus`) instead.

</details>

<details>
<summary><b><code>MCP server '...' failed to connect: McpError: Connection closed</code> (e.g. <code>toonflow</code>)</b></summary>

Desktop apps that register an ephemeral stdio bridge (`--runtime .../mcpRuntimeXXXX.json`) check whether their host process PID is alive on startup. When that app is closed, the stdio bridge exits immediately and DeepTutor logs `Connection closed`. Run `node tools/doctor.mjs` to pinpoint stale `--runtime` entries, then disable/remove them in DeepTutor's MCP settings or start the host app.

</details>

<details>
<summary><b>Localhost HTTP MCP server fails under SSRF protection</b></summary>

DeepTutor 1.7.x blocks loopback HTTP MCP endpoints unless `allow_private_network: true` is set. DeepTutor+ automatically enables `allow_private_network: true` for loopback HTTP/SSE entries synced from Magpie's Library. Restart DeepTutor to reload `mcp.json`.

</details>

<details>
<summary><b><code>httpx.InvalidURL: Invalid port: ':1]'</code> during chat</b></summary>

Remove bracketed `[::1]` from your `NO_PROXY` environment variable and keep bare `::1`:

```text
NO_PROXY=192.0.2.10,198.51.100.1,.local,localhost,127.0.0.1,::1
```

</details>

---

## License

Released under the [MIT License](LICENSE).
