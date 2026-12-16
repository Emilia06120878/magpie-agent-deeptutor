// Magpie plugin-host entry for the DeepTutor+ agent.
//
// The moejs agent descriptor cannot touch the filesystem. This Bun/Node host:
//   1. Points `~/.config/magpie/deeptutor-home` at the real DeepTutor workspace
//      so Magpie can detect and write `model_catalog.json` without env vars.
//   2. Syncs Magpie Library MCP picks from the Claude-shaped bridge into
//      DeepTutor's `mcp.json` (preserving user servers and enabling loopback
//      private-network access when needed).
//   3. Synchronizes all 14 DeepTutor auxiliary / task model roles between
//      Magpie's expanded Agent settings, Magpie's Agents Panel/Page options,
//      and DeepTutor's live settings files (`model_catalog.json`,
//      `document_parsing.json`, `query_rewrite.json`, `lightrag.json`).
//   4. Keeps `ui/catalog-data.js` fresh so the sandboxed Magpie Panel/Page can
//      render real model dropdowns with zero network requests.

import fs from 'node:fs';
import {
  DOCUMENT_PARSING_FILE,
  LIGHTRAG_FILE,
  MCP_BRIDGE_FILE,
  MCP_CONFIG_FILE,
  PLUGINS_JSON_FILE,
  QUERY_REWRITE_FILE,
  configRoot,
  deeptutorHome,
  linkHome,
  mcpBridgePath,
  mcpConfigPath,
  pluginsJsonPath,
  readJSON,
  settingsDir,
  statePath,
  uiSnapshotPath,
  writeJSONIfChanged,
} from './lib/constants.mjs';
import {
  diagnoseMcpRegistry,
  ensureBridgeFile,
  syncMcpBridge,
} from './lib/mcp-bridge.mjs';
import { syncAuxiliaryRoles } from './lib/role-sync.mjs';

const MAGPIE_WATCH_FILES = new Set([MCP_BRIDGE_FILE, PLUGINS_JSON_FILE]);
const DEEPTUTOR_WATCH_FILES = new Set([
  'model_catalog.json',
  MCP_CONFIG_FILE,
  DOCUMENT_PARSING_FILE,
  QUERY_REWRITE_FILE,
  LIGHTRAG_FILE,
]);

let watchers = [];
let syncing = false;

function syncBridge(env = process.env) {
  return syncMcpBridge({
    bridgeFile: mcpBridgePath(env),
    mcpFile: mcpConfigPath(env),
    stateFile: statePath(env),
  });
}

function syncRolesAndSnapshot(env = process.env, { snapshotFile = uiSnapshotPath() } = {}) {
  const mcpFile = mcpConfigPath(env);
  const mcpDiagnostics = mcpFile ? diagnoseMcpRegistry(mcpFile) : null;
  return syncAuxiliaryRoles({
    env,
    pluginsFile: pluginsJsonPath(env),
    stateFile: statePath(env),
    snapshotFile,
    mcpDiagnostics,
  });
}

function runGuarded(fn) {
  if (syncing) return null;
  syncing = true;
  try {
    return fn();
  } finally {
    syncing = false;
  }
}

function watchDirectory(dir, allowedFiles, onChange, label) {
  if (!dir || !fs.existsSync(dir)) return null;
  try {
    let pending;
    const watcher = fs.watch(dir, (_eventType, filename) => {
      // filename can be null on some platforms; treat null as a wildcard refresh.
      if (filename && !allowedFiles.has(String(filename))) return;
      clearTimeout(pending);
      pending = setTimeout(() => {
        try {
          onChange(filename ? String(filename) : '*');
        } catch (error) {
          console.error(`[magpie-agent-deeptutor] ${label}:`, error.message);
        }
      }, 120);
      pending.unref?.();
    });
    watcher.on('error', (error) => console.error(`[magpie-agent-deeptutor] ${label} watch:`, error.message));
    watcher.unref?.();
    return watcher;
  } catch (error) {
    console.error(`[magpie-agent-deeptutor] ${label} watch:`, error.message);
    return null;
  }
}

function startWatchers(env, snapshotFile) {
  if (watchers.length > 0) return;

  // Watch parent directories rather than individual files so atomic
  // write-temp-and-rename updates from Magpie or DeepTutor never drop events.
  const magpieWatcher = watchDirectory(
    configRoot(env),
    MAGPIE_WATCH_FILES,
    (file) => runGuarded(() => {
      if (file === '*' || file === MCP_BRIDGE_FILE) syncBridge(env);
      if (file === '*' || file === PLUGINS_JSON_FILE || file === MCP_BRIDGE_FILE) {
        syncRolesAndSnapshot(env, { snapshotFile });
      }
    }),
    'magpie config',
  );
  if (magpieWatcher) watchers.push(magpieWatcher);

  const dtSettingsDir = settingsDir(env);
  const dtWatcher = watchDirectory(
    dtSettingsDir,
    DEEPTUTOR_WATCH_FILES,
    () => runGuarded(() => {
      syncRolesAndSnapshot(env, { snapshotFile });
    }),
    'deeptutor settings',
  );
  if (dtWatcher) watchers.push(dtWatcher);
}

export function stopWatchers() {
  for (const watcher of watchers) {
    try {
      watcher.close();
    } catch {
      // Ignore close errors.
    }
  }
  watchers = [];
}

function installation(env, { snapshotFile = uiSnapshotPath(), watch = true } = {}) {
  // Before anything else: the Agents page detects and writes DeepTutor+ through this link.
  const home = linkHome(env);
  if (!home.ok) console.error('[magpie-agent-deeptutor] home link:', home.reason);
  const bridgeFile = mcpBridgePath(env);
  const mcpFile = mcpConfigPath(env);
  const bridge = { created: ensureBridgeFile(bridgeFile), path: bridgeFile };
  const mcp = runGuarded(() => syncBridge(env)) || { ok: false, reason: 'busy' };
  const roles = runGuarded(() => syncRolesAndSnapshot(env, { snapshotFile })) || { ok: false, reason: 'busy' };
  if (watch) startWatchers(env, snapshotFile);
  return {
    deeptutorHome: deeptutorHome(env) || null,
    home,
    mcpFile: mcpFile || null,
    bridge,
    mcp,
    roles: {
      ok: roles.ok,
      source: roles.source,
      changedFiles: roles.changedFiles || [],
      modelCount: roles.snapshot?.modelCount ?? 0,
      builtinConflict: roles.snapshot?.builtinConflict ?? false,
    },
  };
}

async function runPlugin(_input, _options, env = process.env, extra = {}) {
  const result = installation(env, extra);
  const file = statePath(env);
  writeJSONIfChanged(file, {
    ...(readJSON(file, {}) || {}),
    lastLoad: result,
    lastLoadAt: new Date().toISOString(),
  });
  return {};
}

export default {
  id: 'deeptutor-agent',
  server: runPlugin,
};
