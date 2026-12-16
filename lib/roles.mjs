// Shared, pure-ECMAScript definitions for DeepTutor's auxiliary & task models.
//
// Imported by both deeptutor.agent.mjs (which runs inside Magpie's moejs
// sandbox with zero Node APIs) and the Bun/Node host modules (index.mjs,
// lib/role-sync.mjs, tools/doctor.mjs). Keep this file dependency-free.

export const AGENT_ID = 'deeptutor-plus';
export const AGENT_NAME = 'DeepTutor+';
export const AGENT_ALIASES = ['dt-plus', 'deeptutor-all'];
export const PROFILE_ID = 'llm-profile-magpie';
export const PROFILE_NAME = 'Magpie';
export const ROLES_CATALOG_ROOT = 'magpie_deeptutor.roles';

// Built-in Magpie agent ids that plugins must never collide with.
export const BUILTIN_DEEPTUTOR_IDS = ['deeptutor', 'open-deeptutor', 'deep-tutor'];

// Valid DeepTutor reasoning effort names (deeptutor/core/reasoning_efforts.py).
export const VALID_REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'adaptive',
];

// Every auxiliary / fast model configurable in DeepTutor >= 1.7.7.
// Order matches DeepTutor's Settings surface: core chat tasks first, followed
// by mastery, reading, document parsing, and RAG engines.
export const AUX_ROLES = [
  {
    key: 'task_default',
    group: 'chat',
    target: 'task_default',
    label: 'Default task model',
    labels: { zh: '全局默认快速任务模型' },
    hint: 'Fallback for all background tasks below; leave empty to follow the main chat model.',
    hints: { zh: '下方未单独指定的小功能均默认使用此模型；留空则跟随主对话模型。' },
    advanced: false,
  },
  {
    key: 'session_title',
    group: 'chat',
    target: 'task_override',
    taskKind: 'session_title',
    label: 'Session title model',
    labels: { zh: '会话标题模型' },
    hint: 'Auto-names a new conversation after its first exchange.',
    hints: { zh: '首轮对话后自动生成会话标题；留空则跟随全局任务模型。' },
    advanced: false,
  },
  {
    key: 'chat_starters',
    group: 'chat',
    target: 'task_override',
    taskKind: 'chat_starters',
    label: 'Session suggestions model',
    labels: { zh: '会话建议模型' },
    hint: 'Generates starter prompts and suggested follow-up questions.',
    hints: { zh: '生成开场推荐问题与会话建议；留空则跟随全局任务模型。' },
    advanced: false,
  },
  {
    key: 'chat_ask_hint',
    group: 'chat',
    target: 'task_override',
    taskKind: 'chat_ask_hint',
    label: 'Chat follow-up hint model',
    labels: { zh: '对话追问提示模型' },
    hint: 'Powers quick margin/follow-up hints inside chat.',
    hints: { zh: '对话中的快捷追问与提示；留空则跟随全局任务模型。' },
    advanced: false,
  },
  {
    key: 'mastery_goal_name',
    group: 'mastery',
    target: 'task_override',
    taskKind: 'mastery_goal_name',
    label: 'Mastery goal naming model',
    labels: { zh: '学习目标命名模型' },
    hint: 'Generates concise titles for learning mastery goals.',
    hints: { zh: '为学习掌握目标生成简短名称；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'mastery_ask_hint',
    group: 'mastery',
    target: 'task_override',
    taskKind: 'mastery_ask_hint',
    label: 'Mastery hint model',
    labels: { zh: '学习掌握提示模型' },
    hint: 'Answers quick inline questions in the mastery view.',
    hints: { zh: '学习掌握页面的快捷提示问答；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'reading_ask_hint',
    group: 'reading',
    target: 'task_override',
    taskKind: 'reading_ask_hint',
    label: 'Reading ask-hint model',
    labels: { zh: '阅读划词追问模型' },
    hint: 'Quick margin Q&A when selecting passages while reading.',
    hints: { zh: '阅读划词后的快捷追问与旁注解答；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'reading_vocabulary',
    group: 'reading',
    target: 'task_override',
    taskKind: 'reading_vocabulary',
    label: 'Reading vocabulary model',
    labels: { zh: '阅读词汇解释模型' },
    hint: 'Explains selected terms and vocabulary in reading mode.',
    hints: { zh: '阅读模式下解释生词与术语；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'reading_translation',
    group: 'reading',
    target: 'task_override',
    taskKind: 'reading_translation',
    label: 'Reading translation model',
    labels: { zh: '阅读划词翻译模型' },
    hint: 'Translates highlighted passages in reading mode.',
    hints: { zh: '阅读模式下的划词翻译；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'reading_guidance',
    group: 'reading',
    target: 'task_override',
    taskKind: 'reading_guidance',
    label: 'Reading guidance model',
    labels: { zh: '阅读导读指导模型' },
    hint: 'Generates guided reading notes and study prompts.',
    hints: { zh: '生成阅读导读与精读指导；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'reading_quiz',
    group: 'reading',
    target: 'task_override',
    taskKind: 'reading_quiz',
    label: 'Reading quiz model',
    labels: { zh: '阅读测验生成模型' },
    hint: 'Generates reading comprehension quizzes.',
    hints: { zh: '生成阅读理解测验题；留空则跟随全局任务模型。' },
    advanced: true,
  },
  {
    key: 'image_description',
    group: 'parsing',
    target: 'document_parsing',
    requiresVision: true,
    label: 'Document image caption model',
    labels: { zh: '文档图片描述视觉模型' },
    hint: 'Vision model used to caption figures during document parsing (document_parsing.json).',
    hints: { zh: '文档解析时为插图生成描述的视觉模型（写入 document_parsing.json）。' },
    advanced: true,
  },
  {
    key: 'query_rewrite',
    group: 'rag',
    target: 'query_rewrite',
    label: 'RAG query rewrite model',
    labels: { zh: '检索查询改写模型' },
    hint: 'Rewrites retrieval queries for knowledge bases (query_rewrite.json).',
    hints: { zh: '知识库检索前改写查询语句的模型（写入 query_rewrite.json）。' },
    advanced: true,
  },
  {
    key: 'lightrag_llm',
    group: 'rag',
    target: 'lightrag',
    label: 'LightRAG default LLM',
    labels: { zh: 'LightRAG 知识图谱模型' },
    hint: 'Dedicated LLM used by LightRAG indexing & queries (lightrag.json).',
    hints: { zh: 'LightRAG 索引与查询专用的默认 LLM（写入 lightrag.json）。' },
    advanced: true,
  },
  {
    key: 'embedding_model',
    group: 'rag',
    target: 'embedding',
    inputMode: 'combobox',
    label: 'Knowledge base embedding model',
    labels: { zh: '知识库嵌入模型 (Embedding)' },
    hint: 'Full Magpie route ID (provider/model) for /v1/embeddings. Leave empty to restore the prior embedding selection; changing models may require reindexing.',
    hints: { zh: '填写完整 Magpie 路由 ID（provider/model），写入 /v1/embeddings；留空还原原有嵌入配置，更换模型后已有知识库索引可能需要重建。' },
    advanced: true,
  },
];

export const TASK_OVERRIDE_ROLES = AUX_ROLES.filter((r) => r.target === 'task_override');

export function buildAgentSettings() {
  return AUX_ROLES.map((role) => ({
    key: role.key,
    label: role.label,
    labels: role.labels,
    hint: role.hint,
    hints: role.hints,
    type: 'text',
    default: '',
    path: `${ROLES_CATALOG_ROOT}.${role.key}`,
    advanced: Boolean(role.advanced),
  }));
}
