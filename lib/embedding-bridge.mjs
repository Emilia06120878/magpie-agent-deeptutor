import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { catalogPath, deeptutorHome, isRecord } from './constants.mjs';

export const EMBEDDING_PROFILE_ID = 'embedding-profile-magpie';
export const EMBEDDING_OWNER = 'magpie_embedding_bridge';
const PROFILE_ID = EMBEDDING_PROFILE_ID;
const OWNER = EMBEDDING_OWNER;
const QUALIFIED_MODEL_RE = /^[\w.-]+\/[\w.:@+~/-]+$/;

export function isValidEmbeddingModelId(value) {
  return typeof value === 'string' && QUALIFIED_MODEL_RE.test(value.trim());
}

export function inspectEmbeddingProfile(catalog) {
  const embedding = isRecord(catalog?.services?.embedding) ? catalog.services.embedding : null;
  const profiles = Array.isArray(embedding?.profiles) ? embedding.profiles : [];
  const profile = profiles.find((p) => isRecord(p) && p.id === PROFILE_ID) || null;
  const managed = Boolean(profile && isRecord(profile[OWNER]));
  const active = Boolean(embedding && embedding.active_profile_id === PROFILE_ID);
  const configuredModel = managed ? (profile.models?.[0]?.model || null) : null;
  return {
    present: Boolean(profile),
    managed,
    active,
    model: configuredModel,
    activeProfileId: embedding?.active_profile_id ?? null,
    activeModelId: embedding?.active_model_id ?? null,
    baseUrl: profile?.base_url ?? null,
  };
}

function sameOrigin(urlA, urlB) {
  if (!urlA || !urlB) return false;
  try {
    return new URL(urlA).origin === new URL(urlB).origin;
  } catch {
    return false;
  }
}

function gateway(catalog, env) {
  const chat = catalog.services.llm?.profiles?.find(({ id }) => id === 'llm-profile-magpie');
  const address = env.MAGPIE_ADDR;
  const base = address
    ? new URL(address.includes('://') ? address : `http://${address}`)
    : new URL(chat?.base_url || 'http://127.0.0.1:3425');
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    throw new Error('Unsupported Magpie gateway address');
  }
  const sameGateway = sameOrigin(chat?.base_url, base.href);
  const root = base.pathname.replace(/\/+$/, '').replace(/\/v1$/, '');
  base.pathname = `${root}/v1/embeddings`;
  base.search = '';
  base.hash = '';
  return { base_url: base.href, api_key: sameGateway ? (chat.api_key ?? '') : '' };
}

function selectedModel(options) {
  const raw = options?.embeddingModel;
  if (raw == null || (typeof raw === 'string' && !raw.trim())) return '';
  if (!isValidEmbeddingModelId(raw)) {
    throw new Error('embeddingModel must be a qualified Magpie model ID (provider/model)');
  }
  return raw.trim();
}

function updateEmbedding(catalog, model, env) {
  if (!model && catalog?.services?.embedding == null) return false;
  if (!isRecord(catalog?.services)) throw new Error('Invalid DeepTutor model catalog');
  const current = catalog.services.embedding;
  const service = current ?? { profiles: [], active_profile_id: null, active_model_id: null };
  if (!isRecord(service) || !Array.isArray(service.profiles)) {
    throw new Error('Invalid DeepTutor embedding settings');
  }
  const existing = service.profiles.find(({ id }) => id === PROFILE_ID);
  if (existing && !isRecord(existing[OWNER])) {
    if (!model) return false;
    throw new Error('A user profile already uses the Magpie embedding profile ID');
  }
  const active = service.active_profile_id === PROFILE_ID;
  if (!model) {
    if (!existing) return false;
    service.profiles = service.profiles.filter(({ id }) => id !== PROFILE_ID);
    if (active) {
      const { profileId, modelId } = existing[OWNER];
      const prior = service.profiles.find(({ id }) => id === profileId);
      service.active_profile_id = prior?.id ?? null;
      service.active_model_id = prior?.models?.some(({ id }) => id === modelId) ? modelId : null;
    }
    return true;
  }

  const previous = active && existing ? existing[OWNER] : {
    profileId: service.active_profile_id ?? null,
    modelId: service.active_model_id ?? null,
  };
  const sameModel = existing?.models?.[0]?.model === model;
  const endpoint = gateway(catalog, env);
  if (sameModel && existing.base_url === endpoint.base_url
    && JSON.stringify(existing.api_key) === JSON.stringify(endpoint.api_key)) return false;

  const profile = {
    id: PROFILE_ID,
    name: 'Magpie',
    binding: 'custom',
    ...endpoint,
    api_version: '',
    extra_headers: {},
    models: [{
      id: model,
      name: model.slice(model.lastIndexOf('/') + 1).replace(/:latest$/i, ''),
      model,
      dimension: 0,
      send_dimensions: false,
    }],
    [OWNER]: sameModel ? existing[OWNER] : previous,
  };
  if (existing) {
    service.profiles = service.profiles.map((item) => item === existing ? profile : item);
  } else {
    service.profiles.push(profile);
  }
  if (!sameModel || active) {
    service.active_profile_id = PROFILE_ID;
    service.active_model_id = model;
  }
  catalog.services.embedding = service;
  return true;
}

// Compare the file again immediately before replacement so an intervening
// DeepTutor save is read and merged on the next attempt.
export function syncEmbedding(options, env = process.env) {
  const model = selectedModel(options);
  const home = deeptutorHome(env);
  if (!home || !fs.existsSync(catalogPath(home))) {
    if (model) throw new Error('Open DeepTutor once or set DEEPTUTOR_HOME');
    return { changed: false };
  }
  const file = fs.realpathSync(catalogPath(home));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const original = fs.readFileSync(file, 'utf8');
    let catalog;
    try {
      catalog = JSON.parse(original);
    } catch {
      throw new Error('DeepTutor model catalog is not valid JSON');
    }
    if (!updateEmbedding(catalog, model, env)) return { changed: false };

    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(catalog, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      if (fs.readFileSync(file, 'utf8') !== original) continue;
      fs.renameSync(temp, file);
      return { changed: true, model: model || null };
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  throw new Error('DeepTutor model settings changed during sync; retry the Magpie options command');
}
