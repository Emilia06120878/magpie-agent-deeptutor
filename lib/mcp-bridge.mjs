// Translate Magpie's Claude-shaped MCP bridge into DeepTutor 1.7.x's
// `{"servers": {"name": MCPServerConfig}}` registry, and diagnose broken
// entries (such as dead ephemeral `--runtime` PID files or SSRF-blocked
// loopback HTTP servers).
//
// Only names carrying MCP_SERVER_PREFIX are owned by this plugin. DeepTutor's
// own servers and hand-written fields on synced entries are preserved, and
// stale owned entries are removed when the Library selection changes.

import fs from 'node:fs';
import {
  isRecord,
  MCP_SERVER_PREFIX,
  readJSON,
  readJSONFile,
  writeJSONIfChanged,
} from './constants.mjs';

const SERVER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const HTTP_URL = /^https?:\/\//i;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function isOwned(name) {
  return typeof name === 'string' && name.startsWith(MCP_SERVER_PREFIX);
}

function isLoopbackUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function looksLikeExplicitPath(cmd) {
  return typeof cmd === 'string' && (cmd.includes('/') || cmd.includes('\\') || /^[a-zA-Z]:/.test(cmd));
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists but belongs to another user/privilege level.
    return error?.code === 'EPERM';
  }
}

function strMap(value) {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'string'));
}

function strList(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
}

function ownedFieldsOnly(entry) {
  const out = {};
  for (const key of ['command', 'args', 'env', 'cwd', 'url', 'headers']) {
    if (entry[key] !== undefined) out[key] = entry[key];
  }
  return out;
}

function translationError(name, reason) {
  return { name, reason };
}

/**
 * @param {unknown} bridge Magpie's `{"mcpServers": {...}}` document.
 * @param {Record<string, unknown>} existing DeepTutor's current `servers` map.
 */
export function translateBridge(bridge, existing = {}) {
  const entries = isRecord(bridge) && isRecord(bridge.mcpServers) ? bridge.mcpServers : {};
  const current = isRecord(existing) ? existing : {};
  const servers = {};
  const errors = [];

  for (const [name, value] of Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))) {
    const targetName = MCP_SERVER_PREFIX + name;
    if (!SERVER_NAME.test(targetName)) {
      errors.push(translationError(name, 'name is not supported by DeepTutor'));
      continue;
    }
    if (!isRecord(value)) {
      errors.push(translationError(name, 'not an object'));
      continue;
    }

    const prior = isRecord(current[targetName]) ? current[targetName] : {};
    const common = {
      ...prior,
      enabled: value.disabled === true ? false : true,
    };
    const type = typeof value.type === 'string' ? value.type : '';
    const url = typeof value.url === 'string' ? value.url.trim() : '';
    const command = typeof value.command === 'string' ? value.command.trim() : '';

    if (type !== 'http' && type !== 'sse' && type !== 'stdio') {
      errors.push(translationError(name, `unsupported transport ${type || '(none)'}`));
      continue;
    }

    if (type === 'stdio' || (!url && command)) {
      if (!command) {
        errors.push(translationError(name, 'missing command'));
        continue;
      }
      servers[targetName] = {
        ...common,
        ...ownedFieldsOnly(value),
        type: 'stdio',
        command,
        args: strList(value.args),
        env: strMap(value.env),
        url: '',
        headers: {},
      };
    } else {
      if (!HTTP_URL.test(url)) {
        errors.push(translationError(name, 'missing or invalid URL'));
        continue;
      }
      const transport = type === 'sse' ? 'sse' : 'streamableHttp';
      // DeepTutor 1.7.x's SSRF guard blocks loopback HTTP MCP endpoints unless
      // allow_private_network is enabled. Preserve any explicit user preference.
      const allowPrivate = typeof prior.allow_private_network === 'boolean'
        ? prior.allow_private_network
        : isLoopbackUrl(url);
      servers[targetName] = {
        ...common,
        ...ownedFieldsOnly(value),
        type: transport,
        url,
        headers: strMap(value.headers),
        command: '',
        args: [],
        env: {},
        ...(allowPrivate ? { allow_private_network: true } : {}),
      };
    }
  }

  return { servers, errors };
}

/**
 * Inspect DeepTutor's live `mcp.json` for common connection failure causes
 * without modifying the file.
 */
export function diagnoseMcpRegistry(mcpFile, { checkPid = isPidAlive } = {}) {
  if (!mcpFile || !fs.existsSync(mcpFile)) {
    return { ok: true, exists: false, total: 0, enabled: 0, issues: [] };
  }
  const read = readJSONFile(mcpFile);
  if ('error' in read || !isRecord(read.value)) {
    return {
      ok: false,
      exists: true,
      total: 0,
      enabled: 0,
      issues: [{
        server: '(mcp.json)',
        severity: 'error',
        code: 'unreadable-registry',
        message: read.error || 'mcp.json is not a JSON object',
      }],
    };
  }
  const servers = isRecord(read.value.servers) ? read.value.servers : {};
  const issues = [];
  let enabledCount = 0;

  for (const [name, cfg] of Object.entries(servers)) {
    if (!isRecord(cfg) || cfg.enabled === false) continue;
    enabledCount += 1;

    const type = typeof cfg.type === 'string' && cfg.type
      ? cfg.type
      : (cfg.command ? 'stdio' : cfg.url ? 'streamableHttp' : '');
    const command = typeof cfg.command === 'string' ? cfg.command.trim() : '';
    const args = Array.isArray(cfg.args) ? cfg.args : [];
    const url = typeof cfg.url === 'string' ? cfg.url.trim() : '';

    if (type === 'stdio') {
      if (looksLikeExplicitPath(command) && !fs.existsSync(command)) {
        issues.push({
          server: name,
          owned: isOwned(name),
          severity: 'error',
          code: 'missing-command',
          message: `executable not found: ${command}`,
        });
      }
      // Check ephemeral desktop app runtime descriptors such as `--runtime <file>`
      // (used by Toonflow and similar desktop MCP bridges).
      const runtimeIdx = args.indexOf('--runtime');
      if (runtimeIdx >= 0 && typeof args[runtimeIdx + 1] === 'string') {
        const runtimeFile = args[runtimeIdx + 1];
        if (!fs.existsSync(runtimeFile)) {
          issues.push({
            server: name,
            owned: isOwned(name),
            severity: 'error',
            code: 'missing-runtime-file',
            message: `runtime descriptor not found: ${runtimeFile}`,
          });
        } else {
          const runtime = readJSON(runtimeFile, null);
          if (isRecord(runtime) && Number.isInteger(runtime.pid) && !checkPid(runtime.pid)) {
            issues.push({
              server: name,
              owned: isOwned(name),
              severity: 'error',
              code: 'dead-runtime-pid',
              message: `host app is not running (PID ${runtime.pid} in ${runtimeFile} is not alive); disable this server or launch the host app`,
            });
          }
        }
      }
    } else if ((type === 'streamableHttp' || type === 'sse') && url) {
      if (isLoopbackUrl(url) && cfg.allow_private_network !== true) {
        issues.push({
          server: name,
          owned: isOwned(name),
          severity: 'warning',
          code: 'private-network-blocked',
          message: `loopback URL ${url} has allow_private_network=false and may be blocked by DeepTutor's SSRF guard`,
        });
      }
    }
  }

  return {
    ok: issues.filter((i) => i.severity === 'error').length === 0,
    exists: true,
    total: Object.keys(servers).length,
    enabled: enabledCount,
    issues,
  };
}

export function syncMcpBridge({ bridgeFile, mcpFile, stateFile, env = process.env } = {}) {
  if (!mcpFile) {
    const reason = String(env.DEEPTUTOR_HOME || '').trim()
      ? 'DEEPTUTOR_HOME does not point to an existing workspace directory'
      : 'DeepTutor home not found: set DEEPTUTOR_HOME or run Open DeepTutor once';
    return { ok: false, reason };
  }
  const bridgeFileRead = readJSONFile(bridgeFile);
  if (bridgeFileRead.exists && 'error' in bridgeFileRead) {
    return { ok: false, reason: 'MCP bridge file cannot be parsed', errors: [{ name: bridgeFile, reason: bridgeFileRead.error }] };
  }
  const mcpFileRead = readJSONFile(mcpFile);
  if (mcpFileRead.exists && 'error' in mcpFileRead) {
    return { ok: false, reason: 'mcp.json cannot be parsed', errors: [{ name: mcpFile, reason: mcpFileRead.error }] };
  }
  const bridge = bridgeFileRead.exists ? bridgeFileRead.value : { mcpServers: {} };
  const mcp = mcpFileRead.exists ? mcpFileRead.value : {};
  if (!isRecord(mcp)) return { ok: false, reason: 'mcp.json is not an object' };
  if ('servers' in mcp && !isRecord(mcp.servers)) return { ok: false, reason: 'mcp.json servers is not an object' };
  const previous = isRecord(mcp.servers) ? mcp.servers : {};
  const userServers = Object.fromEntries(Object.entries(previous).filter(([name]) => !isOwned(name)));
  const { servers, errors } = translateBridge(bridge, previous);
  // A bad Library entry is skipped, but valid entries are still translated.
  // Errors are surfaced in state rather than freezing the whole registry on
  // one malformed server. Entries missing because they were unassigned are
  // removed; an entry still selected but currently invalid keeps its previous
  // configuration until the Library fixes or removes it.
  const failedNames = new Set(errors.map((error) => MCP_SERVER_PREFIX + error.name));
  const stale = Object.fromEntries(Object.entries(previous).filter(([name]) => isOwned(name) && failedNames.has(name)));
  const next = { ...mcp, servers: { ...userServers, ...servers, ...stale } };
  const changed = writeJSONIfChanged(mcpFile, next);
  const state = {
    plugin: 'magpie-agent-deeptutor',
    bridgeMtimeMs: fs.existsSync(bridgeFile) ? fs.statSync(bridgeFile).mtimeMs : 0,
    serverNames: Object.keys(servers),
    errors,
    updatedAt: new Date().toISOString(),
  };
  // Errors can clear without mcp.json changing (an invalid entry that was
  // never written is simply unassigned), so keep the state's error list in
  // step with the current result as well as the registry.
  if (stateFile) {
    const previousState = readJSON(stateFile, {}) || {};
    const resultChanged = previousState?.bridgeMtimeMs !== state.bridgeMtimeMs
      || JSON.stringify(previousState?.serverNames || []) !== JSON.stringify(state.serverNames)
      || JSON.stringify(previousState?.errors || []) !== JSON.stringify(state.errors);
    if (changed || resultChanged || !fs.existsSync(stateFile)) {
      writeJSONIfChanged(stateFile, { ...previousState, ...state });
    }
  }
  return {
    ok: errors.length === 0,
    ...(errors.length ? { reason: 'invalid MCP bridge entries' } : {}),
    changed,
    count: Object.keys(servers).length,
    errors,
  };
}

export function removeOwnedServers(mcpFile) {
  const mcp = readJSON(mcpFile, {});
  if (!isRecord(mcp) || !isRecord(mcp.servers)) return false;
  const servers = Object.fromEntries(Object.entries(mcp.servers).filter(([name]) => !isOwned(name)));
  if (Object.keys(servers).length === Object.keys(mcp.servers).length) return false;
  return writeJSONIfChanged(mcpFile, { ...mcp, servers });
}

export function ensureBridgeFile(bridgeFile) {
  if (fs.existsSync(bridgeFile)) return false;
  return writeJSONIfChanged(bridgeFile, { mcpServers: {} });
}

export const _internal = { isOwned, isLoopbackUrl, isPidAlive, strMap, strList };
