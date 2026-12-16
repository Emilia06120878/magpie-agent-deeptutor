// Synchronizes DeepTutor's 14 auxiliary / task model roles between:
//   1. Magpie's expanded Agent settings (`model_catalog.json` -> `magpie_deeptutor.roles.*`)
//   2. Magpie's Agents Panel & Sidebar Page (`plugins.json` -> plugin `options.roles`)
//   3. DeepTutor's live settings files:
//        - `model_catalog.json`   -> `services.task` (global + 10 per-task overrides)
//        - `document_parsing.json` -> `image_description_model`
//        - `query_rewrite.json`    -> `model`
//        - `lightrag.json`         -> `llm_profile_id` + `llm_model_id`
//
// Also maintains `ui/catalog-data.js` so the sandboxed Magpie Panel/Page can
// render live dropdown pickers for every synced Magpie model with zero network
// calls (respecting Magpie's `connect-src 'none'` CSP).

import fs from 'node:fs';
import {
  MAGPIE_PROFILE_ID,
  PLUGIN_PACKAGE,
  catalogPath,
  deeptutorHome,
  documentParsingPath,
  isRecord,
  lightragPath,
  mcpConfigPath,
  pluginsJsonPath,
  queryRewritePath,
  readJSON,
  readJSONFile,
  statePath,
  uiSnapshotPath,
  usableHome,
  writeFileAtomic,
  writeJSONIfChanged,
} from './constants.mjs';
import {
  EMBEDDING_PROFILE_ID,
  inspectEmbeddingProfile,
  syncEmbedding,
} from './embedding-bridge.mjs';
import { AUX_ROLES, TASK_OVERRIDE_ROLES } from './roles.mjs';

const ROLE_KEYS = AUX_ROLES.map((r) => r.key);
const ROLE_BY_KEY = Object.fromEntries(AUX_ROLES.map((r) => [r.key, r]));

function cleanModelId(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

export function normalizeRolesMap(raw) {
  const out = {};
  if (!isRecord(raw)) return out;
  for (const key of ROLE_KEYS) {
    if (key in raw) {
      out[key] = cleanModelId(raw[key]);
    }
  }
  return out;
}

export function emptyRolesMap() {
  return Object.fromEntries(ROLE_KEYS.map((key) => [key, '']));
}

export function resolveRoleFiles(env = process.env, platform = process.platform) {
  const home = deeptutorHome(env, platform);
  if (!usableHome(home, env)) return null;
  return {
    home,
    catalogFile: catalogPath(home),
    documentParsingFile: documentParsingPath(env, platform),
    queryRewriteFile: queryRewritePath(env, platform),
    lightragFile: lightragPath(env, platform),
    mcpFile: mcpConfigPath(env, platform),
  };
}

export function findPluginEntry(pluginsDoc) {
  if (!isRecord(pluginsDoc) || !Array.isArray(pluginsDoc.plugins)) return null;
  const matches = pluginsDoc.plugins.filter((entry) => {
    if (!isRecord(entry) || typeof entry.spec !== 'string') return false;
    const spec = entry.spec.toLowerCase();
    return spec === PLUGIN_PACKAGE
      || spec.endsWith(`/${PLUGIN_PACKAGE}`)
      || spec.endsWith(`\\${PLUGIN_PACKAGE}`)
      || spec.includes(`/${PLUGIN_PACKAGE}@`)
      || spec.startsWith(`${PLUGIN_PACKAGE}@`);
  });
  return matches.find((entry) => !entry.off) || matches[0] || null;
}

export function readPluginOptions(pluginsFile) {
  if (!pluginsFile) {
    return { roles: null, updatedAt: 0, hasEmbeddingOption: false, embeddingModel: '' };
  }
  const doc = readJSON(pluginsFile, null);
  const entry = findPluginEntry(doc);
  if (!entry || !isRecord(entry.options)) {
    return { roles: null, updatedAt: 0, hasEmbeddingOption: false, embeddingModel: '' };
  }
  const updatedAt = Number(entry.options.updatedAt) || 0;
  const roles = isRecord(entry.options.roles) ? normalizeRolesMap(entry.options.roles) : null;
  const hasEmbeddingOption = Object.prototype.hasOwnProperty.call(entry.options, 'embeddingModel');
  const embeddingModel = hasEmbeddingOption ? cleanModelId(entry.options.embeddingModel) : '';
  return { roles, updatedAt, hasEmbeddingOption, embeddingModel };
}

export function readCatalogRoles(catalog) {
  if (!isRecord(catalog) || !isRecord(catalog.magpie_deeptutor)) return null;
  if (!isRecord(catalog.magpie_deeptutor.roles)) return null;
  return normalizeRolesMap(catalog.magpie_deeptutor.roles);
}

/**
 * Inspect what DeepTutor itself currently has configured for all 14 auxiliary
 * model slots across its four settings files.
 */
export function readEffectiveRoles(files) {
  const roles = emptyRolesMap();
  if (!files) return roles;

  const catalog = readJSON(files.catalogFile, null);
  const task = isRecord(catalog?.services?.task) ? catalog.services.task : null;
  if (task) {
    if (task.mode === 'reference' && isRecord(task.selection)) {
      roles.task_default = cleanModelId(task.selection.model_id);
    }
    const overrides = isRecord(task.overrides) ? task.overrides : {};
    for (const role of TASK_OVERRIDE_ROLES) {
      const ov = overrides[role.taskKind];
      if (isRecord(ov) && ov.mode === 'reference' && isRecord(ov.selection)) {
        roles[role.key] = cleanModelId(ov.selection.model_id);
      }
    }
  }

  const docParsing = readJSON(files.documentParsingFile, null);
  if (isRecord(docParsing?.image_description_model)) {
    roles.image_description = cleanModelId(docParsing.image_description_model.model_id);
  }

  const queryRewrite = readJSON(files.queryRewriteFile, null);
  if (isRecord(queryRewrite)) {
    roles.query_rewrite = cleanModelId(queryRewrite.model);
  }

  const lightrag = readJSON(files.lightragFile, null);
  if (isRecord(lightrag)) {
    roles.lightrag_llm = cleanModelId(lightrag.llm_model_id);
  }

  const embedding = inspectEmbeddingProfile(catalog);
  if (embedding.managed && embedding.active && embedding.model) {
    roles.embedding_model = cleanModelId(embedding.model);
  }

  return roles;
}

/**
 * Apply a partial or complete map of auxiliary role assignments to DeepTutor's
 * settings files. Preserves all unrelated keys and non-Magpie user profiles.
 */
export function applyRolesToDeepTutor(roles, files, { writeCatalogMirror = false, env = process.env } = {}) {
  const normalized = normalizeRolesMap(roles);
  const changedFiles = [];
  const errors = [];

  if (!files) {
    return { ok: false, reason: 'DeepTutor workspace not found', changedFiles, errors };
  }

  // 1. model_catalog.json -> services.task (+ optional magpie_deeptutor.roles mirror)
  const hasTaskRole = Object.keys(normalized).some((key) => {
    const def = ROLE_BY_KEY[key];
    return def && (def.target === 'task_default' || def.target === 'task_override');
  });
  const hasCatalogRole = hasTaskRole || (writeCatalogMirror && Object.keys(normalized).length > 0);

  if (hasCatalogRole) {
    const read = readJSONFile(files.catalogFile);
    if (read.exists && 'error' in read) {
      errors.push({ file: files.catalogFile, reason: read.error });
    } else if (read.exists && isRecord(read.value)) {
      const next = structuredClone(read.value);
      if (hasTaskRole) {
        if (!isRecord(next.services)) next.services = {};
        if (!isRecord(next.services.task)) {
          next.services.task = { active_profile_id: null, active_model_id: null, profiles: [] };
        }
        const task = next.services.task;

        if ('task_default' in normalized) {
          const val = normalized.task_default;
          if (val) {
            task.mode = 'reference';
            task.selection = { profile_id: MAGPIE_PROFILE_ID, model_id: val };
          } else if (
            task.mode === 'reference'
            && isRecord(task.selection)
            && task.selection.profile_id === MAGPIE_PROFILE_ID
          ) {
            task.mode = 'inherit';
            delete task.selection;
          }
        }

        for (const role of TASK_OVERRIDE_ROLES) {
          if (!(role.key in normalized)) continue;
          const val = normalized[role.key];
          if (val) {
            if (!isRecord(task.overrides)) task.overrides = {};
            task.overrides[role.taskKind] = {
              mode: 'reference',
              selection: { profile_id: MAGPIE_PROFILE_ID, model_id: val },
            };
          } else if (
            isRecord(task.overrides)
            && isRecord(task.overrides[role.taskKind])
            && task.overrides[role.taskKind].mode === 'reference'
            && isRecord(task.overrides[role.taskKind].selection)
            && task.overrides[role.taskKind].selection.profile_id === MAGPIE_PROFILE_ID
          ) {
            delete task.overrides[role.taskKind];
            if (Object.keys(task.overrides).length === 0) {
              delete task.overrides;
            }
          }
        }
      }

      if (writeCatalogMirror) {
        if (!isRecord(next.magpie_deeptutor)) next.magpie_deeptutor = {};
        const prevMirror = isRecord(next.magpie_deeptutor.roles) ? next.magpie_deeptutor.roles : {};
        next.magpie_deeptutor.roles = { ...prevMirror, ...normalized };
      }

      if (writeJSONIfChanged(files.catalogFile, next)) {
        changedFiles.push(files.catalogFile);
      }
    }
  }

  // 2. document_parsing.json -> image_description_model
  if ('image_description' in normalized) {
    const val = normalized.image_description;
    const read = readJSONFile(files.documentParsingFile);
    if (read.exists && 'error' in read) {
      errors.push({ file: files.documentParsingFile, reason: read.error });
    } else if (read.exists || val) {
      const next = read.exists && isRecord(read.value)
        ? structuredClone(read.value)
        : { version: 2, engine: 'text_only', image_caption: false, image_description_model: null };
      if (val) {
        next.image_description_model = { profile_id: MAGPIE_PROFILE_ID, model_id: val };
      } else if (
        isRecord(next.image_description_model)
        && next.image_description_model.profile_id === MAGPIE_PROFILE_ID
      ) {
        next.image_description_model = null;
      }
      if (writeJSONIfChanged(files.documentParsingFile, next)) {
        changedFiles.push(files.documentParsingFile);
      }
    }
  }

  // 3. query_rewrite.json -> model
  if ('query_rewrite' in normalized) {
    const val = normalized.query_rewrite;
    const read = readJSONFile(files.queryRewriteFile);
    if (read.exists && 'error' in read) {
      errors.push({ file: files.queryRewriteFile, reason: read.error });
    } else if (read.exists || val) {
      const next = read.exists && isRecord(read.value)
        ? structuredClone(read.value)
        : { version: 1, enabled: false, strategy: 'standalone', model: '', timeout_seconds: 5.0, min_query_chars: 12 };
      next.model = val;
      if (writeJSONIfChanged(files.queryRewriteFile, next)) {
        changedFiles.push(files.queryRewriteFile);
      }
    }
  }

  // 4. lightrag.json -> llm_profile_id + llm_model_id
  if ('lightrag_llm' in normalized) {
    const val = normalized.lightrag_llm;
    const read = readJSONFile(files.lightragFile);
    if (read.exists && 'error' in read) {
      errors.push({ file: files.lightragFile, reason: read.error });
    } else if (read.exists || val) {
      const next = read.exists && isRecord(read.value)
        ? structuredClone(read.value)
        : { version: 2, llm_profile_id: '', llm_model_id: '' };
      if (val) {
        next.llm_profile_id = MAGPIE_PROFILE_ID;
        next.llm_model_id = val;
      } else if (next.llm_profile_id === MAGPIE_PROFILE_ID) {
        next.llm_profile_id = '';
        next.llm_model_id = '';
      }
      if (writeJSONIfChanged(files.lightragFile, next)) {
        changedFiles.push(files.lightragFile);
      }
    }
  }

  // 5. model_catalog.json -> services.embedding (via lib/embedding-bridge.mjs)
  if ('embedding_model' in normalized) {
    try {
      const emb = syncEmbedding(
        { embeddingModel: normalized.embedding_model },
        { ...env, DEEPTUTOR_HOME: files.home },
      );
      if (emb.changed && !changedFiles.includes(files.catalogFile)) {
        changedFiles.push(files.catalogFile);
      }
    } catch (error) {
      errors.push({ file: files.catalogFile, role: 'embedding_model', reason: error.message });
    }
  }

  return { ok: errors.length === 0, changedFiles, errors };
}

/**
 * Inspect the Magpie LLM profile inside model_catalog.json and extract every
 * synced model plus connection & built-in collision diagnostics.
 */
export function inspectMagpieCatalog(catalog) {
  const llm = isRecord(catalog?.services?.llm) ? catalog.services.llm : null;
  const profiles = Array.isArray(llm?.profiles) ? llm.profiles : [];
  const profile = profiles.find((p) => isRecord(p) && p.id === MAGPIE_PROFILE_ID) || null;
  const rawModels = Array.isArray(profile?.models) ? profile.models : [];

  const models = rawModels
    .filter((m) => isRecord(m) && typeof m.id === 'string' && m.id.trim())
    .map((m) => ({
      id: m.id,
      name: (typeof m.name === 'string' && m.name.trim()) || m.id,
      model: (typeof m.model === 'string' && m.model.trim()) || m.id,
      context_window: typeof m.context_window === 'number' && m.context_window > 0 ? m.context_window : 0,
      vision: m.capabilities?.vision === true,
      reasoning: m.capabilities?.reasoning === true,
    }));

  const builtinConflict = Boolean(
    profile
    && models.length === 1
    && models[0].id === 'llm-model-magpie',
  );

  const connected = Boolean(
    profile
    && llm?.active_profile_id === MAGPIE_PROFILE_ID
    && !builtinConflict,
  );

  const brokenTaskOverrides = [];
  const validIds = new Set(models.map((m) => m.id));
  const task = isRecord(catalog?.services?.task) ? catalog.services.task : null;
  if (task && profile) {
    if (
      task.mode === 'reference'
      && isRecord(task.selection)
      && task.selection.profile_id === MAGPIE_PROFILE_ID
      && task.selection.model_id
      && !validIds.has(task.selection.model_id)
    ) {
      brokenTaskOverrides.push({ role: 'task_default', modelId: task.selection.model_id });
    }
    const overrides = isRecord(task.overrides) ? task.overrides : {};
    for (const [kind, ov] of Object.entries(overrides)) {
      if (
        isRecord(ov)
        && ov.mode === 'reference'
        && isRecord(ov.selection)
        && ov.selection.profile_id === MAGPIE_PROFILE_ID
        && ov.selection.model_id
        && !validIds.has(ov.selection.model_id)
      ) {
        brokenTaskOverrides.push({ role: kind, modelId: ov.selection.model_id });
      }
    }
  }

  return {
    connected,
    builtinConflict,
    activeProfileId: llm?.active_profile_id || null,
    activeModelId: llm?.active_model_id || null,
    modelCount: models.length,
    models,
    brokenTaskOverrides,
  };
}

/**
 * Reconcile roles from plugins.json (UI panel/page) and model_catalog.json
 * (expanded agent.settings), apply changes to DeepTutor, and refresh the
 * sandboxed UI snapshot file.
 */
export function syncAuxiliaryRoles({
  env = process.env,
  platform = process.platform,
  pluginsFile = pluginsJsonPath(env),
  stateFile = statePath(env),
  snapshotFile = uiSnapshotPath(),
  mcpDiagnostics = null,
} = {}) {
  const files = resolveRoleFiles(env, platform);
  if (!files) {
    return { ok: false, reason: 'DeepTutor workspace not found', source: 'none', changedFiles: [] };
  }

  const state = readJSON(stateFile, {}) || {};
  const lastOptionsUpdatedAt = Number(state.roleSync?.lastOptionsUpdatedAt) || 0;
  const lastAppliedRoles = normalizeRolesMap(state.roleSync?.lastAppliedRoles || {});
  const lastEmbeddingOption = typeof state.roleSync?.lastEmbeddingOption === 'string'
    ? state.roleSync.lastEmbeddingOption
    : null;

  const {
    roles: panelRoles,
    updatedAt: optionsUpdatedAt,
    hasEmbeddingOption,
    embeddingModel,
  } = readPluginOptions(pluginsFile);
  const catalog = readJSON(files.catalogFile, null);
  const catalogRoles = readCatalogRoles(catalog);

  let source = 'none';
  let result = { ok: true, changedFiles: [], errors: [] };
  let nextOptionsUpdatedAt = lastOptionsUpdatedAt;
  let nextAppliedRoles = { ...lastAppliedRoles };
  let nextEmbeddingOption = lastEmbeddingOption;

  if (panelRoles && optionsUpdatedAt > lastOptionsUpdatedAt) {
    // Panel / Page dropdown save is newer than the last applied snapshot.
    const toApply = { ...panelRoles };
    if (hasEmbeddingOption && !('embedding_model' in toApply)) {
      toApply.embedding_model = embeddingModel;
    }
    source = 'panel';
    result = applyRolesToDeepTutor(toApply, files, { writeCatalogMirror: true, env });
    if (result.ok) {
      nextOptionsUpdatedAt = optionsUpdatedAt;
      nextAppliedRoles = { ...nextAppliedRoles, ...toApply };
      if (hasEmbeddingOption) nextEmbeddingOption = embeddingModel;
    }
  } else if (hasEmbeddingOption && embeddingModel !== lastEmbeddingOption) {
    // Standalone `magpie plugin options <plugin> '{"embeddingModel":"..."}'` update.
    source = 'plugin-options';
    result = applyRolesToDeepTutor({ embedding_model: embeddingModel }, files, { writeCatalogMirror: true, env });
    if (result.ok) {
      nextAppliedRoles = { ...nextAppliedRoles, embedding_model: embeddingModel };
      nextEmbeddingOption = embeddingModel;
    }
  } else if (catalogRoles) {
    // Check if any expanded agent.settings field in model_catalog.json changed.
    const changed = {};
    for (const [key, val] of Object.entries(catalogRoles)) {
      if (lastAppliedRoles[key] !== val) {
        changed[key] = val;
      }
    }
    if (Object.keys(changed).length > 0) {
      source = 'agent-settings';
      result = applyRolesToDeepTutor(changed, files, { writeCatalogMirror: false, env });
      if (result.ok) {
        nextAppliedRoles = { ...nextAppliedRoles, ...changed };
      }
    }
  }

  // Auto-heal obsolete built-in placeholder (`llm-model-magpie`) references once
  // DeepTutor+ is connected with real models (e.g. saved while built-in deeptutor
  // was still active).
  const currentCatalog = readJSON(files.catalogFile, null);
  const currentStatus = inspectMagpieCatalog(currentCatalog);
  if (currentStatus.connected && !currentStatus.builtinConflict) {
    const stalePlaceholderKeys = {};
    const effective = readEffectiveRoles(files);
    for (const [key, val] of Object.entries(effective)) {
      if (val === 'llm-model-magpie') {
        stalePlaceholderKeys[key] = '';
      }
    }
    const mirrorRoles = readCatalogRoles(currentCatalog) || {};
    for (const [key, val] of Object.entries(mirrorRoles)) {
      if (val === 'llm-model-magpie') {
        stalePlaceholderKeys[key] = '';
      }
    }
    if (Object.keys(stalePlaceholderKeys).length > 0) {
      const healed = applyRolesToDeepTutor(stalePlaceholderKeys, files, { writeCatalogMirror: true, env });
      if (healed.ok) {
        result = {
          ok: result.ok,
          changedFiles: Array.from(new Set([...(result.changedFiles || []), ...healed.changedFiles])),
          errors: [...(result.errors || []), ...(healed.errors || [])],
        };
        nextAppliedRoles = { ...nextAppliedRoles, ...stalePlaceholderKeys };
        if (source === 'none') source = 'auto-heal';
      }
    }
  }

  if (stateFile && (source !== 'none' || !state.roleSync)) {
    const freshState = readJSON(stateFile, {}) || {};
    writeJSONIfChanged(stateFile, {
      ...freshState,
      roleSync: {
        lastOptionsUpdatedAt: nextOptionsUpdatedAt,
        lastAppliedRoles: nextAppliedRoles,
        lastEmbeddingOption: nextEmbeddingOption,
        lastSource: source,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  const snapshot = buildUiSnapshot(files, { mcpDiagnostics });
  if (snapshotFile) {
    writeUiSnapshot(snapshotFile, snapshot);
  }

  return {
    ok: result.ok,
    source,
    changedFiles: result.changedFiles,
    errors: result.errors || [],
    snapshot,
  };
}

export function buildUiSnapshot(files, { mcpDiagnostics = null } = {}) {
  const catalog = files ? readJSON(files.catalogFile, null) : null;
  const catalogStatus = inspectMagpieCatalog(catalog);
  const effectiveRoles = readEffectiveRoles(files);
  const embedding = inspectEmbeddingProfile(catalog);

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    deeptutorHome: files?.home || null,
    connected: catalogStatus.connected,
    builtinConflict: catalogStatus.builtinConflict,
    activeModelId: catalogStatus.activeModelId,
    modelCount: catalogStatus.modelCount,
    models: catalogStatus.models,
    brokenTaskOverrides: catalogStatus.brokenTaskOverrides,
    embedding,
    roles: effectiveRoles,
    roleSpecs: AUX_ROLES,
    mcp: mcpDiagnostics || null,
  };
}

export function writeUiSnapshot(snapshotFile, snapshot) {
  try {
    // Escape </script> so the generated JS file is always safe in an HTML script tag.
    const json = JSON.stringify(snapshot, null, 2).replace(/<\/script/gi, '<\\/script');
    const content = `// Auto-generated by magpie-agent-deeptutor plugin host. Do not edit by hand.\nwindow.__DEEPTUTOR_SNAPSHOT__ = ${json};\n`;
    if (fs.existsSync(snapshotFile)) {
      const existing = fs.readFileSync(snapshotFile, 'utf8');
      // Compare ignoring updatedAt so idle refreshes do not churn disk.
      const stripTs = (s) => s.replace(/"updatedAt":\s*"[^"]*"/, '"updatedAt": ""');
      if (stripTs(existing) === stripTs(content)) return false;
    }
    writeFileAtomic(snapshotFile, content);
    return true;
  } catch {
    // Plugin directory may be read-only in some environments; never fail host load.
    return false;
  }
}
