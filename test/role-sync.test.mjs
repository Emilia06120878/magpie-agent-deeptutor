import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyRolesToDeepTutor,
  buildUiSnapshot,
  findPluginEntry,
  inspectMagpieCatalog,
  readEffectiveRoles,
  syncAuxiliaryRoles,
} from '../lib/role-sync.mjs';
import { AUX_ROLES, PROFILE_ID } from '../lib/roles.mjs';

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deeptutor-roles-'));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  const settings = path.join(workspace, 'data', 'user', 'settings');
  fs.mkdirSync(settings, { recursive: true });
  fs.mkdirSync(path.join(home, '.config', 'magpie'), { recursive: true });

  const catalogFile = path.join(settings, 'model_catalog.json');
  fs.writeFileSync(catalogFile, JSON.stringify({
    version: 1,
    services: {
      llm: {
        active_profile_id: PROFILE_ID,
        active_model_id: 'group/acme-chat',
        profiles: [{
          id: PROFILE_ID,
          name: 'Magpie',
          binding: 'custom',
          base_url: 'http://127.0.0.1:3425',
          api_key: 'magpie-deeptutor-plus',
          api_format: 'openai_chat',
          wire_api: 'chat_completions',
          models: [
            { id: 'group/acme-chat', name: 'Acme Chat', model: 'group/acme-chat', context_window: 128000 },
            { id: 'group/acme-fast', name: 'Acme Fast', model: 'group/acme-fast', context_window: 64000 },
            { id: 'group/acme-vision', name: 'Acme Vision', model: 'group/acme-vision', capabilities: { vision: true } },
            { id: 'group/acme-reason', name: 'Acme Reason', model: 'group/acme-reason', capabilities: { reasoning: true } },
          ],
        }],
      },
      task: { active_profile_id: null, active_model_id: null, profiles: [] },
    },
  }, null, 2));

  const documentParsingFile = path.join(settings, 'document_parsing.json');
  fs.writeFileSync(documentParsingFile, JSON.stringify({
    version: 2,
    engine: 'text_only',
    image_caption: false,
    image_description_model: null,
  }, null, 2));

  const queryRewriteFile = path.join(settings, 'query_rewrite.json');
  fs.writeFileSync(queryRewriteFile, JSON.stringify({
    version: 1,
    enabled: true,
    strategy: 'standalone',
    model: '',
  }, null, 2));

  const lightragFile = path.join(settings, 'lightrag.json');
  fs.writeFileSync(lightragFile, JSON.stringify({
    version: 2,
    top_k: 60,
    llm_profile_id: '',
    llm_model_id: '',
  }, null, 2));

  const mcpFile = path.join(settings, 'mcp.json');
  fs.writeFileSync(mcpFile, JSON.stringify({ servers: {} }, null, 2));

  const pluginsFile = path.join(home, '.config', 'magpie', 'plugins.json');
  fs.writeFileSync(pluginsFile, JSON.stringify({
    plugins: [{ spec: 'github:Emilia06120878/magpie-agent-deeptutor' }],
  }, null, 2));

  const stateFile = path.join(home, '.config', 'magpie', '.magpie-deeptutor-state.json');
  const snapshotFile = path.join(root, 'catalog-data.js');
  const env = { HOME: home, USERPROFILE: home, DEEPTUTOR_HOME: workspace };
  const files = { home: workspace, catalogFile, documentParsingFile, queryRewriteFile, lightragFile, mcpFile };

  return { root, env, files, pluginsFile, stateFile, snapshotFile };
}

test('AUX_ROLES covers all 15 DeepTutor auxiliary & embedding model slots with bilingual labels', () => {
  assert.equal(AUX_ROLES.length, 15);
  const keys = new Set(AUX_ROLES.map((r) => r.key));
  assert.equal(keys.size, 15);
  for (const role of AUX_ROLES) {
    assert.ok(role.label && role.labels?.zh, `missing bilingual label for ${role.key}`);
    assert.ok(role.hint && role.hints?.zh, `missing bilingual hint for ${role.key}`);
  }
});

test('applyRolesToDeepTutor writes all 15 roles cleanly across 4 DeepTutor files and clears them safely', (t) => {
  const ws = makeWorkspace();
  t.after(() => fs.rmSync(ws.root, { recursive: true, force: true }));

  const desired = {
    task_default: 'group/acme-fast',
    session_title: 'group/acme-fast',
    chat_starters: 'group/acme-fast',
    chat_ask_hint: 'group/acme-chat',
    mastery_goal_name: 'group/acme-fast',
    mastery_ask_hint: 'group/acme-fast',
    reading_ask_hint: 'group/acme-fast',
    reading_vocabulary: 'group/acme-fast',
    reading_translation: 'group/acme-fast',
    reading_guidance: 'group/acme-reason',
    reading_quiz: 'group/acme-reason',
    image_description: 'group/acme-vision',
    query_rewrite: 'group/acme-fast',
    lightrag_llm: 'group/acme-reason',
    embedding_model: 'ollama/bge-m3:latest',
  };

  const applied = applyRolesToDeepTutor(desired, ws.files, { writeCatalogMirror: true, env: ws.env });
  assert.equal(applied.ok, true);
  assert.equal(applied.changedFiles.length, 4);

  const catalog = JSON.parse(fs.readFileSync(ws.files.catalogFile, 'utf8'));
  assert.equal(catalog.services.task.mode, 'reference');
  assert.deepEqual(catalog.services.task.selection, { profile_id: PROFILE_ID, model_id: 'group/acme-fast' });
  assert.deepEqual(catalog.services.task.overrides.reading_quiz, {
    mode: 'reference',
    selection: { profile_id: PROFILE_ID, model_id: 'group/acme-reason' },
  });
  assert.equal(catalog.magpie_deeptutor.roles.session_title, 'group/acme-fast');
  assert.equal(catalog.services.embedding.active_profile_id, 'embedding-profile-magpie');
  assert.equal(catalog.services.embedding.active_model_id, 'ollama/bge-m3:latest');

  const docParsing = JSON.parse(fs.readFileSync(ws.files.documentParsingFile, 'utf8'));
  assert.deepEqual(docParsing.image_description_model, { profile_id: PROFILE_ID, model_id: 'group/acme-vision' });

  const qr = JSON.parse(fs.readFileSync(ws.files.queryRewriteFile, 'utf8'));
  assert.equal(qr.model, 'group/acme-fast');
  assert.equal(qr.enabled, true, 'unrelated query_rewrite fields must be preserved');

  const lr = JSON.parse(fs.readFileSync(ws.files.lightragFile, 'utf8'));
  assert.equal(lr.llm_profile_id, PROFILE_ID);
  assert.equal(lr.llm_model_id, 'group/acme-reason');
  assert.equal(lr.top_k, 60, 'unrelated lightrag fields must be preserved');

  assert.deepEqual(readEffectiveRoles(ws.files), desired);

  // Clearing selected roles restores inherit/empty cleanly.
  const cleared = applyRolesToDeepTutor({
    task_default: '',
    reading_quiz: '',
    image_description: '',
    query_rewrite: '',
    lightrag_llm: '',
    embedding_model: '',
  }, ws.files, { env: ws.env });
  assert.equal(cleared.ok, true);

  const afterCatalog = JSON.parse(fs.readFileSync(ws.files.catalogFile, 'utf8'));
  assert.equal(afterCatalog.services.task.mode, 'inherit');
  assert.equal(afterCatalog.services.task.selection, undefined);
  assert.equal(afterCatalog.services.task.overrides.reading_quiz, undefined);
  assert.ok(afterCatalog.services.task.overrides.session_title, 'untouched overrides remain');
  assert.equal(afterCatalog.services.embedding.active_profile_id, null);
  assert.equal(afterCatalog.services.embedding.profiles.length, 0);

  assert.equal(JSON.parse(fs.readFileSync(ws.files.documentParsingFile, 'utf8')).image_description_model, null);
  assert.equal(JSON.parse(fs.readFileSync(ws.files.queryRewriteFile, 'utf8')).model, '');
  assert.equal(JSON.parse(fs.readFileSync(ws.files.lightragFile, 'utf8')).llm_model_id, '');
});

test('syncAuxiliaryRoles reconciles Magpie panel options and expanded agent.settings edits', (t) => {
  const ws = makeWorkspace();
  t.after(() => fs.rmSync(ws.root, { recursive: true, force: true }));

  // 1. Panel saves options into plugins.json -> sync writes to DeepTutor + mirrors to model_catalog.json
  fs.writeFileSync(ws.pluginsFile, JSON.stringify({
    plugins: [{
      spec: 'github:Emilia06120878/magpie-agent-deeptutor',
      options: {
        updatedAt: 1000,
        roles: { session_title: 'group/acme-fast', image_description: 'group/acme-vision' },
      },
    }],
  }, null, 2));

  const first = syncAuxiliaryRoles({
    env: ws.env,
    pluginsFile: ws.pluginsFile,
    stateFile: ws.stateFile,
    snapshotFile: ws.snapshotFile,
  });
  assert.equal(first.ok, true);
  assert.equal(first.source, 'panel');
  assert.equal(readEffectiveRoles(ws.files).session_title, 'group/acme-fast');
  assert.equal(readEffectiveRoles(ws.files).image_description, 'group/acme-vision');

  // Verify ui snapshot script was generated safely.
  const snapJs = fs.readFileSync(ws.snapshotFile, 'utf8');
  assert.match(snapJs, /window\.__DEEPTUTOR_SNAPSHOT__ = /);
  assert.match(snapJs, /"group\/acme-vision"/);

  // 2. Expanded agent.settings edits magpie_deeptutor.roles.chat_starters directly in model_catalog.json
  const catalog = JSON.parse(fs.readFileSync(ws.files.catalogFile, 'utf8'));
  catalog.magpie_deeptutor.roles.chat_starters = 'group/acme-chat';
  fs.writeFileSync(ws.files.catalogFile, JSON.stringify(catalog, null, 2));

  const second = syncAuxiliaryRoles({
    env: ws.env,
    pluginsFile: ws.pluginsFile,
    stateFile: ws.stateFile,
    snapshotFile: ws.snapshotFile,
  });
  assert.equal(second.ok, true);
  assert.equal(second.source, 'agent-settings');
  assert.equal(readEffectiveRoles(ws.files).chat_starters, 'group/acme-chat');

  // 3. Standalone `magpie plugin options ... '{"embeddingModel":"..."}'` updates embedding live
  fs.writeFileSync(ws.pluginsFile, JSON.stringify({
    plugins: [{
      spec: 'github:Emilia06120878/magpie-agent-deeptutor',
      options: {
        updatedAt: 1000,
        embeddingModel: 'ollama/bge-m3:latest',
        roles: { session_title: 'group/acme-fast', image_description: 'group/acme-vision' },
      },
    }],
  }, null, 2));

  const third = syncAuxiliaryRoles({
    env: ws.env,
    pluginsFile: ws.pluginsFile,
    stateFile: ws.stateFile,
    snapshotFile: ws.snapshotFile,
  });
  assert.equal(third.ok, true);
  assert.equal(third.source, 'plugin-options');
  assert.equal(readEffectiveRoles(ws.files).embedding_model, 'ollama/bge-m3:latest');
});

test('inspectMagpieCatalog detects built-in single-model deeptutor conflict and broken task overrides', () => {
  const status = inspectMagpieCatalog({
    services: {
      llm: {
        active_profile_id: PROFILE_ID,
        active_model_id: 'llm-model-magpie',
        profiles: [{
          id: PROFILE_ID,
          name: 'magpie',
          models: [{ id: 'llm-model-magpie', name: 'group/acme-chat', model: 'group/acme-chat' }],
        }],
      },
      task: {
        mode: 'reference',
        selection: { profile_id: PROFILE_ID, model_id: 'group/acme-fast' },
        overrides: {
          session_title: { mode: 'reference', selection: { profile_id: PROFILE_ID, model_id: 'group/acme-fast' } },
        },
      },
    },
  });
  assert.equal(status.builtinConflict, true);
  assert.equal(status.connected, false);
  assert.equal(status.brokenTaskOverrides.length, 2);
});

test('buildUiSnapshot exposes models, capabilities and effective roles', (t) => {
  const ws = makeWorkspace();
  t.after(() => fs.rmSync(ws.root, { recursive: true, force: true }));
  const snap = buildUiSnapshot(ws.files);
  assert.equal(snap.connected, true);
  assert.equal(snap.builtinConflict, false);
  assert.equal(snap.modelCount, 4);
  assert.equal(snap.models.find((m) => m.id === 'group/acme-vision').vision, true);
  assert.equal(snap.models.find((m) => m.id === 'group/acme-reason').reasoning, true);
});

test('findPluginEntry prefers an enabled plugin entry over a disabled duplicate', () => {
  const chosen = findPluginEntry({
    plugins: [
      { spec: 'github:Emilia06120878/magpie-agent-deeptutor', off: true, options: { updatedAt: 1 } },
      { spec: 'C:\\dev\\magpie-agent-deeptutor', options: { updatedAt: 2 } },
    ],
  });
  assert.equal(chosen.options.updatedAt, 2);
});

test('syncAuxiliaryRoles auto-heals obsolete llm-model-magpie placeholder task overrides once DeepTutor+ connects', (t) => {
  const ws = makeWorkspace();
  t.after(() => fs.rmSync(ws.root, { recursive: true, force: true }));

  const catalog = JSON.parse(fs.readFileSync(ws.files.catalogFile, 'utf8'));
  catalog.magpie_deeptutor = {
    roles: {
      task_default: 'llm-model-magpie',
      session_title: 'llm-model-magpie',
      chat_starters: 'group/acme-fast',
    },
  };
  catalog.services.task = {
    mode: 'reference',
    selection: { profile_id: PROFILE_ID, model_id: 'llm-model-magpie' },
    overrides: {
      session_title: { mode: 'reference', selection: { profile_id: PROFILE_ID, model_id: 'llm-model-magpie' } },
      chat_starters: { mode: 'reference', selection: { profile_id: PROFILE_ID, model_id: 'group/acme-fast' } },
    },
  };
  fs.writeFileSync(ws.files.catalogFile, JSON.stringify(catalog, null, 2));

  const res = syncAuxiliaryRoles({
    env: ws.env,
    pluginsFile: ws.pluginsFile,
    stateFile: ws.stateFile,
    snapshotFile: ws.snapshotFile,
  });
  assert.equal(res.ok, true);
  const effective = readEffectiveRoles(ws.files);
  assert.equal(effective.task_default, '');
  assert.equal(effective.session_title, '');
  assert.equal(effective.chat_starters, 'group/acme-fast');
  assert.equal(res.snapshot.brokenTaskOverrides.length, 0);

  // Also test pure auto-heal when only services.task holds llm-model-magpie.
  const catalog2 = JSON.parse(fs.readFileSync(ws.files.catalogFile, 'utf8'));
  catalog2.services.task.overrides.session_title = {
    mode: 'reference',
    selection: { profile_id: PROFILE_ID, model_id: 'llm-model-magpie' },
  };
  fs.writeFileSync(ws.files.catalogFile, JSON.stringify(catalog2, null, 2));
  const res2 = syncAuxiliaryRoles({
    env: ws.env,
    pluginsFile: ws.pluginsFile,
    stateFile: ws.stateFile,
    snapshotFile: ws.snapshotFile,
  });
  assert.equal(res2.ok, true);
  assert.equal(res2.source, 'auto-heal');
  assert.equal(readEffectiveRoles(ws.files).session_title, '');
  assert.equal(res2.snapshot.brokenTaskOverrides.length, 0);
});

test('UI panel and page HTML version-stamp assets and avoid stale static catalog-data.js', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const panelHtml = fs.readFileSync(new URL('../ui/panel.html', import.meta.url), 'utf8');
  const indexHtml = fs.readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8');
  const appJs = fs.readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8');

  for (const [name, html] of [['ui/panel.html', panelHtml], ['ui/index.html', indexHtml]]) {
    assert.ok(html.includes(`app.js?v=${pkg.version}`), `${name} must version-stamp app.js`);
    assert.ok(html.includes(`style.css?v=${pkg.version}`), `${name} must version-stamp style.css`);
    assert.doesNotMatch(html, /src="catalog-data\.js"/, `${name} must not load un-busted catalog-data.js`);
  }
  assert.match(appJs, /magpie\.onVisibility/, 'ui/app.js must subscribe to magpie.onVisibility');
  assert.match(appJs, /renderRefreshButton/, 'ui/app.js must reset refresh button state');
});
