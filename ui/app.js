// Sandboxed Magpie Panel / Page controller for DeepTutor+.
//
// Runs under Magpie's `connect-src 'none'` CSP: reads live model & role state
// from `window.__DEEPTUTOR_SNAPSHOT__` (maintained by index.mjs) and saves user
// changes via `magpie.options.set(...)`, which index.mjs watches and writes
// into DeepTutor's live settings files.

(async function initDeepTutorUi() {
  const root = document.getElementById('app');
  if (!root) return;

  const isPage = root.dataset.mode === 'page';
  let lang = 'en';

  const I18N = {
    en: {
      title: 'DeepTutor+ Task & Auxiliary Models',
      subtitle: 'Pick dedicated Magpie models for titles, suggestions, reading tools, image captioning and RAG.',
      connected: (n) => `${n} models synced`,
      notConnected: 'Not connected to DeepTutor+',
      defaultModel: (id) => `Default: ${id}`,
      builtinTitle: 'Built-in single-model DeepTutor is currently active',
      builtinBody:
        'Magpie’s built-in "deeptutor" agent only writes 1 model (llm-model-magpie). Disconnect built-in DeepTutor and pick your default model under "DeepTutor+" to unlock all Magpie models.',
      noModelsTitle: 'Waiting for DeepTutor+ model sync',
      noModelsBody:
        'Pick a default model under "DeepTutor+" on the Agents page first. All Magpie models will then appear in every dropdown below.',
      batchLabel: 'Quick-fill all 11 task models:',
      batchPick: 'Choose a fast model…',
      batchApply: 'Apply to tasks',
      resetAll: 'Reset all',
      save: 'Save to DeepTutor',
      saving: 'Saving…',
      saved: 'Saved — synced to DeepTutor settings.',
      saveError: (e) => `Save failed: ${e}`,
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      brokenTitle: (n) => `${n} task model override(s) point to a missing model`,
      brokenBody: 'Leftover overrides (such as built-in "llm-model-magpie") will not match DeepTutor+ models.',
      brokenFix: 'Clear broken overrides',
      followChat: 'Follow main chat model (default)',
      followTask: 'Follow global task model (default)',
      unset: 'Unset (DeepTutor default)',
      visionOnly: 'Vision',
      embeddingBadge: 'Embedding',
      embeddingPlaceholder: 'provider/model (empty restores prior)',
      embeddingInvalid: 'Embedding model must be a full provider/model route ID.',
      advancedCount: (n) => `${n} items`,
      groups: {
        chat: 'Core Chat Tasks',
        mastery: 'Mastery Tasks',
        reading: 'Reading Assistant Tasks',
        parsing: 'Document Parsing',
        rag: 'Knowledge Base & RAG',
      },
      mcpWarnTitle: 'MCP registry diagnostics',
      footerHint: 'Changes sync to DeepTutor immediately; new chats and task calls pick them up automatically.',
      customSuffix: ' (not in current catalog)',
    },
    zh: {
      title: 'DeepTutor+ 小功能与快速模型配置',
      subtitle: '为会话标题、会话建议、阅读辅助、图片描述与知识库检索分别指定 Magpie 模型。',
      connected: (n) => `已同步 ${n} 个模型`,
      notConnected: '尚未连接 DeepTutor+',
      defaultModel: (id) => `默认模型：${id}`,
      builtinTitle: '检测到 Magpie 内置单模型 DeepTutor 正在生效',
      builtinBody:
        'Magpie 内置的 deeptutor 仅会写入单个模型（llm-model-magpie）。请先断开内置 DeepTutor，再在「DeepTutor+」行选择默认模型，即可一次性写入全部 Magpie 模型。',
      noModelsTitle: '等待同步 Magpie 模型列表',
      noModelsBody:
        '请先在 Agents 页的「DeepTutor+」行选择一个默认模型，Magpie 会将全部模型写入 DeepTutor 并自动填充下方下拉菜单。',
      batchLabel: '一键批量设置全部 11 项任务模型：',
      batchPick: '选择一个快速模型…',
      batchApply: '应用到任务',
      resetAll: '全部重置',
      save: '保存到 DeepTutor',
      saving: '保存中…',
      saved: '已保存并同步到 DeepTutor 配置。',
      saveError: (e) => `保存失败：${e}`,
      refresh: '刷新状态',
      refreshing: '刷新中…',
      brokenTitle: (n) => `检测到 ${n} 项任务模型指向不存在的模型`,
      brokenBody: '这些悬空引用（例如切换前遗留的内置占位 ID llm-model-magpie）在 DeepTutor+ 下无法匹配。',
      brokenFix: '一键清理失效引用',
      followChat: '跟随主对话模型（默认）',
      followTask: '跟随全局任务模型（默认）',
      unset: '不指定（使用 DeepTutor 默认）',
      visionOnly: '视觉',
      embeddingBadge: '嵌入',
      embeddingPlaceholder: '填写 provider/model（留空还原原配置）',
      embeddingInvalid: '嵌入模型需填写完整的 provider/model 路由 ID。',
      advancedCount: (n) => `${n} 项`,
      groups: {
        chat: '核心对话任务（常驻）',
        mastery: '学习掌握任务',
        reading: '阅读辅助任务',
        parsing: '文档解析',
        rag: '知识库与 RAG',
      },
      mcpWarnTitle: 'MCP 注册表健康提示',
      footerHint: '保存后由插件宿主自动写入 DeepTutor 对应配置文件，新任务调用即时生效。',
      customSuffix: '（不在当前模型列表中）',
    },
  };

  function dict() {
    return lang && lang.toLowerCase().startsWith('zh') ? I18N.zh : I18N.en;
  }

  function isZh() {
    return Boolean(lang && lang.toLowerCase().startsWith('zh'));
  }

  const FALLBACK_ROLES = [
    { key: 'task_default', group: 'chat', target: 'task_default', label: 'Default task model', labels: { zh: '全局默认快速任务模型' }, hint: 'Fallback for all background tasks.', hints: { zh: '未单独覆盖的小功能默认使用此模型。' }, advanced: false },
    { key: 'session_title', group: 'chat', target: 'task_override', label: 'Session title model', labels: { zh: '会话标题模型' }, hint: 'Auto-names new conversations.', hints: { zh: '自动生成会话标题。' }, advanced: false },
    { key: 'chat_starters', group: 'chat', target: 'task_override', label: 'Session suggestions model', labels: { zh: '会话建议模型' }, hint: 'Generates conversation starters.', hints: { zh: '生成开场推荐与会话建议。' }, advanced: false },
    { key: 'chat_ask_hint', group: 'chat', target: 'task_override', label: 'Chat follow-up hint model', labels: { zh: '对话追问提示模型' }, hint: 'Quick follow-up hints in chat.', hints: { zh: '对话追问快捷提示。' }, advanced: false },
    { key: 'mastery_goal_name', group: 'mastery', target: 'task_override', label: 'Mastery goal naming model', labels: { zh: '学习目标命名模型' }, hint: 'Names learning mastery goals.', hints: { zh: '学习目标自动命名。' }, advanced: true },
    { key: 'mastery_ask_hint', group: 'mastery', target: 'task_override', label: 'Mastery hint model', labels: { zh: '学习掌握提示模型' }, hint: 'Quick hints in mastery view.', hints: { zh: '掌握页快捷提示问答。' }, advanced: true },
    { key: 'reading_ask_hint', group: 'reading', target: 'task_override', label: 'Reading ask-hint model', labels: { zh: '阅读划词追问模型' }, hint: 'Inline passage Q&A while reading.', hints: { zh: '阅读划词追问。' }, advanced: true },
    { key: 'reading_vocabulary', group: 'reading', target: 'task_override', label: 'Reading vocabulary model', labels: { zh: '阅读词汇解释模型' }, hint: 'Explains terms in reading mode.', hints: { zh: '阅读生词术语解释。' }, advanced: true },
    { key: 'reading_translation', group: 'reading', target: 'task_override', label: 'Reading translation model', labels: { zh: '阅读划词翻译模型' }, hint: 'Translates highlighted passages.', hints: { zh: '阅读划词翻译。' }, advanced: true },
    { key: 'reading_guidance', group: 'reading', target: 'task_override', label: 'Reading guidance model', labels: { zh: '阅读导读指导模型' }, hint: 'Generates guided reading notes.', hints: { zh: '生成阅读导读指导。' }, advanced: true },
    { key: 'reading_quiz', group: 'reading', target: 'task_override', label: 'Reading quiz model', labels: { zh: '阅读测验生成模型' }, hint: 'Generates reading comprehension quizzes.', hints: { zh: '生成阅读理解测验。' }, advanced: true },
    { key: 'image_description', group: 'parsing', target: 'document_parsing', requiresVision: true, label: 'Document image caption model', labels: { zh: '文档图片描述视觉模型' }, hint: 'Vision model for figure captions.', hints: { zh: '文档插图描述视觉模型。' }, advanced: true },
    { key: 'query_rewrite', group: 'rag', target: 'query_rewrite', label: 'RAG query rewrite model', labels: { zh: '检索查询改写模型' }, hint: 'Rewrites retrieval queries.', hints: { zh: '知识库检索查询改写。' }, advanced: true },
    { key: 'lightrag_llm', group: 'rag', target: 'lightrag', label: 'LightRAG default LLM', labels: { zh: 'LightRAG 知识图谱模型' }, hint: 'Dedicated LightRAG LLM.', hints: { zh: 'LightRAG 默认 LLM。' }, advanced: true },
    { key: 'embedding_model', group: 'rag', target: 'embedding', inputMode: 'combobox', label: 'Knowledge base embedding model', labels: { zh: '知识库嵌入模型 (Embedding)' }, hint: 'Full provider/model route for /v1/embeddings.', hints: { zh: '填写 provider/model 写入 /v1/embeddings，留空还原原配置。' }, advanced: true },
  ];

  let snapshot = window.__DEEPTUTOR_SNAPSHOT__ || null;
  let roleSpecs = Array.isArray(snapshot?.roleSpecs) && snapshot.roleSpecs.length
    ? snapshot.roleSpecs
    : FALLBACK_ROLES;
  let models = usableModelsFrom(snapshot);
  let panelVisible = true;
  let scriptTick = 0;

  function usableModelsFrom(snap) {
    if (!snap || snap.builtinConflict) return [];
    const list = Array.isArray(snap.models) ? snap.models : [];
    return list.filter((m) => m && m.id && m.id !== 'llm-model-magpie');
  }

  function snapshotFingerprint(snap) {
    if (!snap) return 'null';
    return JSON.stringify({
      connected: Boolean(snap.connected),
      builtinConflict: Boolean(snap.builtinConflict),
      activeModelId: snap.activeModelId || null,
      modelCount: snap.modelCount || 0,
      models: Array.isArray(snap.models) ? snap.models.map((m) => [m.id, m.vision, m.reasoning]) : [],
      roles: snap.roles || {},
      brokenTaskOverrides: snap.brokenTaskOverrides || [],
      embedding: snap.embedding || null,
      mcp: snap.mcp || null,
    });
  }

  function loadSnapshotScript() {
    return new Promise((resolve) => {
      const prev = document.querySelector('script[data-dt-snapshot="1"]');
      const script = document.createElement('script');
      script.dataset.dtSnapshot = '1';
      script.src = `catalog-data.js?t=${Date.now()}-${++scriptTick}`;
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (ok && prev && prev.parentNode) prev.parentNode.removeChild(prev);
        if (!ok && script.parentNode) script.parentNode.removeChild(script);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 3000);
      script.onload = () => finish(true);
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    });
  }

  let savedOptions = {};
  if (typeof window.magpie !== 'undefined') {
    try {
      await window.magpie.ready;
      if (window.magpie.theme?.lang) lang = window.magpie.theme.lang;
      if (typeof window.magpie.onTheme === 'function') {
        window.magpie.onTheme((theme) => {
          if (theme?.lang && theme.lang !== lang) {
            lang = theme.lang;
            render();
          }
        });
      }
      if (typeof window.magpie.onAction === 'function') {
        window.magpie.onAction(() => {
          refreshSnapshot({ forceRender: true, reloadOptions: true, overwriteDraft: !dirty });
          root.scrollIntoView?.({ behavior: 'smooth' });
        });
      }
      if (typeof window.magpie.onVisibility === 'function') {
        window.magpie.onVisibility((visible) => {
          panelVisible = Boolean(visible);
          if (panelVisible && !saving) {
            refreshSnapshot({ reloadOptions: true, overwriteDraft: !dirty });
          }
        });
      }
      if (window.magpie.options?.get) {
        savedOptions = (await window.magpie.options.get()) || {};
      }
    } catch {
      // Fallback gracefully outside Magpie host (e.g. standalone browser preview).
    }
  }

  // Always load a cache-busted catalog-data.js before initial render so neither
  // the Agents panel nor the Sidebar page ever paints a stale cached snapshot.
  await loadSnapshotScript();
  snapshot = window.__DEEPTUTOR_SNAPSHOT__ || snapshot;
  roleSpecs = Array.isArray(snapshot?.roleSpecs) && snapshot.roleSpecs.length
    ? snapshot.roleSpecs
    : FALLBACK_ROLES;
  models = usableModelsFrom(snapshot);

  // Merge current DeepTutor effective roles with any saved plugin options.
  const draftRoles = {};
  let dirty = false;
  let lastFingerprint = snapshotFingerprint(snapshot);
  let refreshing = false;

  function hydrateDraftRoles(snap, opts) {
    const snapRoles = snap?.roles || {};
    const optRoles = (opts && typeof opts.roles === 'object' && opts.roles) || {};
    const optEmbedding = typeof opts?.embeddingModel === 'string' ? opts.embeddingModel.trim() : '';
    const dropPlaceholder = Boolean(snap?.connected && !snap?.builtinConflict);
    const sanitize = (v) => {
      if (typeof v !== 'string') return '';
      const trimmed = v.trim();
      return dropPlaceholder && trimmed === 'llm-model-magpie' ? '' : trimmed;
    };
    for (const spec of roleSpecs) {
      if (spec.key === 'embedding_model') {
        draftRoles[spec.key] = sanitize(snapRoles[spec.key])
          || sanitize(optEmbedding)
          || sanitize(optRoles[spec.key]);
        continue;
      }
      draftRoles[spec.key] = typeof snapRoles[spec.key] === 'string'
        ? sanitize(snapRoles[spec.key])
        : sanitize(optRoles[spec.key]);
    }
  }

  hydrateDraftRoles(snapshot, savedOptions);

  let channel = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      channel = new BroadcastChannel('magpie-deeptutor-ui');
      channel.addEventListener('message', () => {
        refreshSnapshot({ reloadOptions: true, overwriteDraft: !dirty });
      });
    }
  } catch {
    channel = null;
  }

  function renderRefreshButton() {
    const btn = root.querySelector('[data-action="refresh"]');
    if (!btn) return;
    btn.disabled = refreshing;
    btn.textContent = refreshing ? dict().refreshing : dict().refresh;
  }

  async function refreshSnapshot({ forceRender = false, reloadOptions = false, overwriteDraft = false } = {}) {
    if (refreshing) return;
    refreshing = true;
    renderRefreshButton();
    let shouldRender = forceRender;
    try {
      await loadSnapshotScript();
      if (reloadOptions && window.magpie?.options?.get) {
        try {
          const latest = await window.magpie.options.get();
          if (latest && typeof latest === 'object') {
            const prevOptFp = JSON.stringify(savedOptions || {});
            const nextOptFp = JSON.stringify(latest);
            savedOptions = latest;
            if (prevOptFp !== nextOptFp) shouldRender = true;
          }
        } catch {
          // Keep existing savedOptions if host bridge is temporarily busy.
        }
      }
      const nextSnap = window.__DEEPTUTOR_SNAPSHOT__ || null;
      const nextFp = snapshotFingerprint(nextSnap);
      if (nextFp !== lastFingerprint) {
        lastFingerprint = nextFp;
        snapshot = nextSnap;
        roleSpecs = Array.isArray(snapshot?.roleSpecs) && snapshot.roleSpecs.length
          ? snapshot.roleSpecs
          : FALLBACK_ROLES;
        models = usableModelsFrom(snapshot);
        shouldRender = true;
      }
      if (shouldRender && (!dirty || overwriteDraft)) {
        hydrateDraftRoles(snapshot, savedOptions);
        if (overwriteDraft) dirty = false;
      }
    } finally {
      refreshing = false;
    }
    if (shouldRender) {
      render();
    } else {
      renderRefreshButton();
    }
  }

  // In the compact Agents panel, collapse advanced groups by default; in the
  // full Sidebar Page, expand all groups.
  const expandedGroups = {
    chat: true,
    mastery: isPage,
    reading: isPage,
    parsing: isPage,
    rag: isPage,
  };

  let statusText = '';
  let statusKind = '';
  let saving = false;
  let lastSaveMs = 0;

  function formatContext(ctx) {
    if (!ctx || ctx <= 0) return '';
    if (ctx >= 1000000) return `${(ctx / 1000000).toFixed(ctx % 1000000 === 0 ? 0 : 1)}M`;
    if (ctx >= 1000) return `${Math.round(ctx / 1000)}K`;
    return String(ctx);
  }

  function optionLabel(m) {
    const parts = [m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id];
    const tags = [];
    const ctx = formatContext(m.context_window);
    if (ctx) tags.push(ctx);
    if (m.vision) tags.push(isZh() ? '视觉' : 'vision');
    if (m.reasoning) tags.push(isZh() ? '推理' : 'reasoning');
    if (tags.length) parts.push(`[${tags.join(' · ')}]`);
    return parts.join(' ');
  }

  function emptyPlaceholderFor(spec) {
    const t = dict();
    if (spec.target === 'task_default') return t.followChat;
    if (spec.target === 'task_override') return t.followTask;
    return t.unset;
  }

  function buildSelect(spec) {
    const select = document.createElement('select');
    select.className = 'dt-select';
    select.dataset.roleKey = spec.key;

    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = emptyPlaceholderFor(spec);
    select.appendChild(noneOpt);

    // Put vision models first when the role benefits from vision.
    const sorted = spec.requiresVision
      ? [...models].sort((a, b) => Number(b.vision) - Number(a.vision))
      : models;

    const current = draftRoles[spec.key] || '';
    const knownIds = new Set();
    for (const m of sorted) {
      knownIds.add(m.id);
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = optionLabel(m);
      select.appendChild(opt);
    }

    if (current && !knownIds.has(current)) {
      const customOpt = document.createElement('option');
      customOpt.value = current;
      customOpt.textContent = `${current}${dict().customSuffix}`;
      select.appendChild(customOpt);
    }

    select.value = current;
    select.addEventListener('change', () => {
      draftRoles[spec.key] = select.value;
      dirty = true;
      statusText = '';
      statusKind = '';
      updateStatusEl();
    });
    return select;
  }

  function buildCombobox(spec) {
    const wrap = document.createElement('div');
    wrap.className = 'dt-combobox';

    const listId = `dt-datalist-${spec.key}`;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dt-input';
    input.dataset.roleKey = spec.key;
    input.setAttribute('list', listId);
    input.placeholder = dict().embeddingPlaceholder;
    input.value = draftRoles[spec.key] || '';

    const datalist = document.createElement('datalist');
    datalist.id = listId;
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.label = optionLabel(m);
      datalist.appendChild(opt);
    }

    input.addEventListener('input', () => {
      draftRoles[spec.key] = input.value.trim();
      dirty = true;
      statusText = '';
      statusKind = '';
      updateStatusEl();
    });

    wrap.append(input, datalist);
    return wrap;
  }

  function buildControl(spec) {
    return spec.inputMode === 'combobox' ? buildCombobox(spec) : buildSelect(spec);
  }

  function updateStatusEl() {
    const el = root.querySelector('.dt-status-msg');
    if (!el) return;
    el.textContent = statusText;
    el.className = `dt-status-msg${statusKind ? ` is-${statusKind}` : ''}`;
  }

  async function saveDraft() {
    if (saving) return;
    const t = dict();
    const embValue = (draftRoles.embedding_model || '').trim();
    if (embValue && !/^[\w.-]+\/[\w.:@+~/-]+$/.test(embValue)) {
      statusText = t.embeddingInvalid;
      statusKind = 'error';
      updateStatusEl();
      return;
    }
    // Respect Magpie's 1-call/second limit on magpie.options.set().
    const waitMs = Math.max(0, 1050 - (Date.now() - lastSaveMs));
    saving = true;
    statusText = t.saving;
    statusKind = '';
    renderSaveButton();
    updateStatusEl();

    try {
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
      const nextOptions = {
        ...(savedOptions && typeof savedOptions === 'object' ? savedOptions : {}),
        roles: { ...draftRoles, embedding_model: embValue },
        embeddingModel: embValue,
        updatedAt: Date.now(),
      };
      if (window.magpie?.options?.set) {
        savedOptions = (await window.magpie.options.set(nextOptions)) || nextOptions;
      }
      dirty = false;
      lastSaveMs = Date.now();
      statusText = t.saved;
      statusKind = 'ok';
      try {
        channel?.postMessage({ type: 'saved', at: lastSaveMs });
      } catch {
        // Ignore broadcast failures.
      }
      setTimeout(() => {
        refreshSnapshot({ reloadOptions: true, overwriteDraft: !dirty });
      }, 450);
    } catch (error) {
      statusText = t.saveError(error?.message || String(error));
      statusKind = 'error';
    } finally {
      saving = false;
      renderSaveButton();
      updateStatusEl();
    }
  }

  function renderSaveButton() {
    const btn = root.querySelector('[data-action="save"]');
    if (!btn) return;
    btn.disabled = saving || Boolean(snapshot?.builtinConflict);
    btn.textContent = saving ? dict().saving : dict().save;
  }

  function render() {
    const t = dict();
    root.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = `dt-wrap${isPage ? ' dt-page' : ''}`;

    // Header
    const header = document.createElement('div');
    header.className = 'dt-header';

    const titleBlock = document.createElement('div');
    titleBlock.className = 'dt-title-block';
    const h = document.createElement('h2');
    h.className = 'dt-title';
    h.textContent = t.title;
    const sub = document.createElement('p');
    sub.className = 'dt-subtitle';
    sub.textContent = t.subtitle;
    titleBlock.append(h, sub);

    const pills = document.createElement('div');
    pills.className = 'dt-pills';

    const connPill = document.createElement('span');
    connPill.className = `dt-pill ${snapshot?.connected ? 'is-ok' : snapshot?.builtinConflict ? 'is-warn' : ''}`;
    connPill.textContent = snapshot?.connected ? t.connected(snapshot.modelCount) : t.notConnected;
    pills.appendChild(connPill);

    if (snapshot?.activeModelId && snapshot.activeModelId !== 'llm-model-magpie') {
      const defPill = document.createElement('span');
      defPill.className = 'dt-pill';
      defPill.textContent = t.defaultModel(snapshot.activeModelId);
      pills.appendChild(defPill);
    }

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'dt-btn dt-btn-compact';
    refreshBtn.dataset.action = 'refresh';
    refreshBtn.textContent = refreshing ? t.refreshing : t.refresh;
    refreshBtn.disabled = refreshing;
    refreshBtn.addEventListener('click', () => {
      refreshSnapshot({ forceRender: true, reloadOptions: true, overwriteDraft: !dirty });
    });
    pills.appendChild(refreshBtn);

    header.append(titleBlock, pills);
    wrap.appendChild(header);

    // Built-in conflict warning
    if (snapshot?.builtinConflict) {
      const banner = document.createElement('div');
      banner.className = 'dt-banner is-warn';
      const strong = document.createElement('strong');
      strong.textContent = t.builtinTitle;
      const body = document.createElement('span');
      body.textContent = t.builtinBody;
      banner.append(strong, body);
      wrap.appendChild(banner);
    } else if (models.length === 0) {
      const banner = document.createElement('div');
      banner.className = 'dt-banner';
      const strong = document.createElement('strong');
      strong.textContent = t.noModelsTitle;
      const body = document.createElement('span');
      body.textContent = t.noModelsBody;
      banner.append(strong, body);
      wrap.appendChild(banner);
    }

    // Broken task overrides warning (e.g. stale `llm-model-magpie` references)
    const broken = Array.isArray(snapshot?.brokenTaskOverrides) ? snapshot.brokenTaskOverrides : [];
    if (snapshot?.connected && !snapshot?.builtinConflict && broken.length > 0) {
      const banner = document.createElement('div');
      banner.className = 'dt-banner is-warn dt-banner-row';
      const textWrap = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = t.brokenTitle(broken.length);
      const body = document.createElement('span');
      body.textContent = t.brokenBody;
      textWrap.append(strong, body);
      const fixBtn = document.createElement('button');
      fixBtn.type = 'button';
      fixBtn.className = 'dt-btn';
      fixBtn.textContent = t.brokenFix;
      fixBtn.addEventListener('click', () => {
        const brokenRoles = new Set(broken.map((b) => b.role));
        for (const roleKey of brokenRoles) {
          if (roleKey in draftRoles) draftRoles[roleKey] = '';
        }
        render();
        saveDraft();
      });
      banner.append(textWrap, fixBtn);
      wrap.appendChild(banner);
    }

    // MCP issues banner if any
    const mcpIssues = Array.isArray(snapshot?.mcp?.issues) ? snapshot.mcp.issues : [];
    if (mcpIssues.length > 0) {
      const banner = document.createElement('div');
      banner.className = 'dt-banner is-error';
      const strong = document.createElement('strong');
      strong.textContent = t.mcpWarnTitle;
      const list = document.createElement('ul');
      list.className = 'dt-mcp-list';
      for (const issue of mcpIssues) {
        const li = document.createElement('li');
        li.textContent = `${issue.server}: ${issue.message}`;
        list.appendChild(li);
      }
      banner.append(strong, list);
      wrap.appendChild(banner);
    }

    // Quick batch toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'dt-toolbar';

    const batchLabel = document.createElement('span');
    batchLabel.className = 'dt-toolbar-label';
    batchLabel.textContent = t.batchLabel;

    const batchSelect = document.createElement('select');
    batchSelect.className = 'dt-select';
    const batchPlaceholder = document.createElement('option');
    batchPlaceholder.value = '';
    batchPlaceholder.textContent = t.batchPick;
    batchSelect.appendChild(batchPlaceholder);
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = optionLabel(m);
      batchSelect.appendChild(opt);
    }

    const batchBtn = document.createElement('button');
    batchBtn.type = 'button';
    batchBtn.className = 'dt-btn';
    batchBtn.textContent = t.batchApply;
    batchBtn.disabled = Boolean(snapshot?.builtinConflict) || models.length === 0;
    batchBtn.addEventListener('click', () => {
      if (!batchSelect.value) return;
      for (const spec of roleSpecs) {
        if (spec.target === 'task_default' || spec.target === 'task_override') {
          draftRoles[spec.key] = batchSelect.value;
        }
      }
      dirty = true;
      render();
    });

    const spacer = document.createElement('div');
    spacer.className = 'dt-spacer';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'dt-btn';
    resetBtn.textContent = t.resetAll;
    resetBtn.addEventListener('click', () => {
      for (const spec of roleSpecs) draftRoles[spec.key] = '';
      dirty = true;
      render();
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'dt-btn is-primary';
    saveBtn.dataset.action = 'save';
    saveBtn.disabled = saving || Boolean(snapshot?.builtinConflict);
    saveBtn.textContent = saving ? t.saving : t.save;
    saveBtn.addEventListener('click', saveDraft);

    toolbar.append(batchLabel, batchSelect, batchBtn, spacer, resetBtn, saveBtn);
    wrap.appendChild(toolbar);

    // Role groups
    const groupOrder = ['chat', 'mastery', 'reading', 'parsing', 'rag'];
    for (const groupId of groupOrder) {
      const items = roleSpecs.filter((s) => s.group === groupId);
      if (items.length === 0) continue;

      const card = document.createElement('section');
      card.className = 'dt-group';

      const isCollapsible = groupId !== 'chat';
      const isOpen = expandedGroups[groupId] !== false;

      if (isCollapsible) {
        const headBtn = document.createElement('button');
        headBtn.type = 'button';
        headBtn.className = 'dt-group-head-toggle';
        const left = document.createElement('span');
        left.textContent = `${isOpen ? '▾' : '▸'} ${t.groups[groupId] || groupId}`;
        const right = document.createElement('span');
        right.className = 'dt-badge';
        const configured = items.filter((s) => draftRoles[s.key]).length;
        right.textContent = configured > 0 ? `${configured}/${items.length}` : t.advancedCount(items.length);
        headBtn.append(left, right);
        headBtn.addEventListener('click', () => {
          expandedGroups[groupId] = !expandedGroups[groupId];
          render();
        });
        card.appendChild(headBtn);
      } else {
        const head = document.createElement('div');
        head.className = 'dt-group-head';
        head.textContent = t.groups[groupId] || groupId;
        card.appendChild(head);
      }

      const body = document.createElement('div');
      body.className = `dt-group-body${isOpen ? '' : ' is-hidden'}`;

      for (const spec of items) {
        const row = document.createElement('div');
        row.className = 'dt-row';

        const meta = document.createElement('div');
        meta.className = 'dt-row-meta';

        const labelRow = document.createElement('div');
        labelRow.className = 'dt-row-label';
        labelRow.textContent = isZh() && spec.labels?.zh ? spec.labels.zh : spec.label;
        if (spec.requiresVision) {
          const badge = document.createElement('span');
          badge.className = 'dt-badge';
          badge.textContent = t.visionOnly;
          labelRow.appendChild(badge);
        } else if (spec.target === 'embedding') {
          const badge = document.createElement('span');
          badge.className = 'dt-badge';
          badge.textContent = t.embeddingBadge;
          labelRow.appendChild(badge);
        }

        const hint = document.createElement('div');
        hint.className = 'dt-row-hint';
        hint.textContent = isZh() && spec.hints?.zh ? spec.hints.zh : spec.hint;

        meta.append(labelRow, hint);

        const control = document.createElement('div');
        control.className = 'dt-row-control';
        control.appendChild(buildControl(spec));

        row.append(meta, control);
        body.appendChild(row);
      }

      card.appendChild(body);
      wrap.appendChild(card);
    }

    // Footer
    const footer = document.createElement('div');
    footer.className = 'dt-footer';
    const hintEl = document.createElement('span');
    hintEl.textContent = t.footerHint;
    const statusEl = document.createElement('span');
    statusEl.className = `dt-status-msg${statusKind ? ` is-${statusKind}` : ''}`;
    statusEl.textContent = statusText;
    footer.append(hintEl, statusEl);
    wrap.appendChild(footer);

    root.appendChild(wrap);
  }

  render();

  // Keep Agents panel and Sidebar page live-synchronized even when Magpie
  // keeps an iframe mounted across tab switches or model changes.
  window.addEventListener('focus', () => {
    refreshSnapshot({ reloadOptions: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshSnapshot({ reloadOptions: true });
    }
  });
  setInterval(() => {
    if (panelVisible && document.visibilityState !== 'hidden' && !saving) {
      refreshSnapshot({ reloadOptions: true });
    }
  }, 2500);
})();
