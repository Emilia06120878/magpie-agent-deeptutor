import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { catalogPath } from '../lib/constants.mjs';
import { syncEmbedding } from '../lib/embedding-bridge.mjs';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'deeptutor-embedding-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const file = catalogPath(home);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const prior = { id: 'mine', models: [{ id: 'prior', model: 'prior' }] };
  const services = {
    llm: { profiles: [{ id: 'llm-profile-magpie', base_url: 'http://127.0.0.1:3425', api_key: 'fake-key' }] },
    embedding: { profiles: [prior], active_profile_id: prior.id, active_model_id: 'prior' },
  };
  const set = (data) => fs.writeFileSync(file, JSON.stringify(data));
  const get = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  set({ services });
  return { env: { DEEPTUTOR_HOME: home }, get, set, services };
}

test('embedding routes are pinned to the full gateway ID and removal restores the prior selection', (t) => {
  const { env, get, services } = fixture(t);
  const opts = { embeddingModel: 'ollama/bge-m3:latest' };
  assert.equal(syncEmbedding(opts, env).changed, true);
  assert.equal(syncEmbedding(opts, env).changed, false);
  const now = get().services;
  assert.deepEqual(now.llm, services.llm);
  assert.deepEqual(now.embedding.profiles[0], services.embedding.profiles[0]);
  const profile = now.embedding.profiles[1];
  assert.equal(now.embedding.active_model_id, opts.embeddingModel);
  assert.equal(profile.base_url, 'http://127.0.0.1:3425/v1/embeddings');
  assert.equal(profile.api_key, 'fake-key');
  assert.equal(profile.models[0].send_dimensions, false);
  assert.equal(syncEmbedding({ embeddingModel: 'sf/BAAI/bge-m3' }, env).changed, true);
  assert.equal(syncEmbedding({}, env).changed, true);
  assert.deepEqual(get().services, services);
});

test('retains a DeepTutor-side selection on reload and never copies a key to another gateway', (t) => {
  const { env, get, set, services } = fixture(t);
  const opts = { embeddingModel: 'ollama/bge-m3' };
  syncEmbedding(opts, env);
  const data = get();
  Object.assign(data.services.embedding, { active_profile_id: 'mine', active_model_id: 'prior' });
  set(data);
  syncEmbedding(opts, { ...env, MAGPIE_ADDR: '127.0.0.1:7777' });
  assert.equal(get().services.embedding.profiles[1].api_key, '');
  assert.equal(get().services.embedding.active_profile_id, 'mine');
  syncEmbedding({}, env);
  assert.deepEqual(get().services, services);
  assert.throws(() => syncEmbedding({ embeddingModel: 'bge-m3' }, env), /qualified/);
});
