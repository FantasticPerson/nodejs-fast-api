import vm from 'node:vm';
import { AppError, ValidationError } from '../errors.js';
import { compileTemplate, containsRawExpression, TemplateError } from '../sql/template.js';
import { isSelectSql } from '../sql/statement.js';
import { validateTableName } from '../sql/identifiers.js';
import { truncate } from '../utils.js';
import { extractLibraryMethods } from '../../shared/script-methods.js';

const DEFAULT_AI_BASE_URL = 'https://api.openai.com/v1';
const MAX_INSTRUCTION_LENGTH = 4000;
const MAX_CURRENT_CODE_LENGTH = 65536;
const MAX_REFERENCE_TABLES = 8;
const MAX_COLUMNS_PER_TABLE = 120;
const MAX_TOTAL_COLUMNS = 400;
const MAX_PROVIDER_RESPONSE_BYTES = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 60000;

export class AiService {
  constructor({ config, datasourceService, scriptLibraryService, pluginRegistry, fetchImpl = globalThis.fetch }) {
    this.config = config || {};
    this.datasourceService = datasourceService;
    this.scriptLibraryService = scriptLibraryService;
    this.pluginRegistry = pluginRegistry;
    this.fetchImpl = fetchImpl;
  }

  status() {
    return {
      configured: this.configured(),
      model: String(this.config.aiModel || '').trim()
    };
  }

  configured() {
    return Boolean(String(this.config.aiApiKey || '').trim() && String(this.config.aiModel || '').trim());
  }

  async generate(input = {}) {
    const mode = String(input.mode || '').trim().toLowerCase();
    if (!['sql', 'script'].includes(mode)) {
      throw new ValidationError('AI 生成模式必须是 sql 或 script');
    }
    if (!this.configured()) {
      throw new AppError('AI 服务未配置，请设置 AI_API_KEY 和 AI_MODEL 后重启服务', 503, 'AI_NOT_CONFIGURED');
    }

    const instruction = String(input.instruction ?? '').trim();
    if (!instruction) throw new ValidationError('请输入 AI 生成需求');
    if (instruction.length > MAX_INSTRUCTION_LENGTH) {
      throw new ValidationError(`AI 生成需求不能超过 ${MAX_INSTRUCTION_LENGTH} 个字符`);
    }
    const currentCode = String(input.currentCode ?? '');
    if (currentCode.length > MAX_CURRENT_CODE_LENGTH) {
      throw new ValidationError(`当前代码不能超过 ${MAX_CURRENT_CODE_LENGTH} 个字符`);
    }
    const datasourceId = String(input.datasourceId || '').trim();
    if (!datasourceId) throw new ValidationError('请先选择数据源');

    const datasource = await this.datasourceService.resolveById(datasourceId);
    const tableNames = normalizeTableNames(input.tableNames, input.tableName);
    if (tableNames.length > MAX_REFERENCE_TABLES) {
      throw new ValidationError(`参考数据表不能超过 ${MAX_REFERENCE_TABLES} 张`);
    }
    const normalizedTableNames = tableNames.map((tableName) => validateTableName(tableName));
    const [version, tables] = await Promise.all([
      this.loadDatasourceVersion(datasourceId),
      Promise.all(
        normalizedTableNames.map((tableName) =>
          this.datasourceService.getTableInfo(datasourceId, tableName)
        )
      )
    ]);
    const safeDatasource = {
      id: datasource.id,
      name: datasource.name,
      type: datasource.type,
      database: datasource.database || '',
      schema: datasource.schema || '',
      version,
      readOnly: Boolean(datasource.readOnly)
    };
    const libraries = (this.scriptLibraryService?.list?.() || [])
      .filter((library) => library?.enabled)
      .map((library) => ({
        name: library.name,
        description: library.description || '',
        methods: extractLibraryMethods(library.code).map((method) => ({
          name: method.name,
          signature: method.signature,
          description: method.description || '',
          call: method.call !== false,
          async: Boolean(method.async)
        }))
      }));
    const pluginMetadata = this.pluginRegistry?.ensureLoaded
      ? await this.pluginRegistry.ensureLoaded()
      : { plugins: [] };
    const plugins = (pluginMetadata.plugins || []).map((plugin) => ({
      name: plugin.name,
      actions: plugin.actions || []
    }));

    const messages = buildAiMessages({
      mode,
      instruction,
      currentCode,
      endpoint: sanitizeEndpoint(input.endpoint),
      datasource: safeDatasource,
      tables,
      libraries,
      plugins
    });
    const content = await this.requestCompletion(messages);
    const code = normalizeGeneratedCode(content);
    if (!code) throw new AppError('AI 服务未返回可用代码', 502, 'AI_RESPONSE_INVALID');
    validateGeneratedCode({ mode, code, datasource: safeDatasource });
    return {
      code,
      mode,
      model: String(this.config.aiModel || '').trim(),
      datasourceVersion: version || null,
      tableName: tables[0]?.name || null,
      tableNames: tables.map((table) => table.name)
    };
  }

  async loadDatasourceVersion(datasourceId) {
    if (typeof this.datasourceService.getVersion !== 'function') return '';
    try {
      return String((await this.datasourceService.getVersion(datasourceId)) || '').trim();
    } catch {
      return '';
    }
  }

  async requestCompletion(messages) {
    const target = resolveChatCompletionsUrl(this.config.aiBaseUrl || DEFAULT_AI_BASE_URL);
    const timeoutMs = normalizeTimeout(this.config.aiTimeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchImpl(target, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${String(this.config.aiApiKey || '').trim()}`
        },
        body: JSON.stringify({
          model: String(this.config.aiModel || '').trim(),
          messages,
          stream: false
        }),
        signal: controller.signal
      });
      const text = await response.text();
      if (Buffer.byteLength(text) > MAX_PROVIDER_RESPONSE_BYTES) {
        throw new AppError('AI 服务响应超过大小限制', 502, 'AI_RESPONSE_TOO_LARGE');
      }
      let payload = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        throw new AppError('AI 服务返回了非 JSON 响应', 502, 'AI_RESPONSE_INVALID');
      }
      if (!response.ok) {
        const detail = payload?.error?.message || text || `HTTP ${response.status}`;
        throw new AppError(
          `AI 服务返回错误（HTTP ${response.status}）：${truncate(detail, 300)}`,
          502,
          'AI_REQUEST_FAILED'
        );
      }
      const content = extractMessageContent(payload);
      if (!content.trim()) throw new AppError('AI 服务未返回代码内容', 502, 'AI_RESPONSE_INVALID');
      return content;
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error?.name === 'AbortError') {
        throw new AppError(`AI 请求超时（${timeoutMs}ms）`, 504, 'AI_TIMEOUT');
      }
      throw new AppError(`AI 请求失败：${truncate(error?.message || error, 300)}`, 502, 'AI_REQUEST_FAILED');
    } finally {
      clearTimeout(timer);
    }
  }
}

export function buildAiMessages({
  mode,
  instruction,
  currentCode = '',
  endpoint = {},
  datasource = {},
  tables = [],
  libraries = [],
  plugins = []
}) {
  const isSql = mode === 'sql';
  const system = [
    '你是 Node Magic API Studio 的代码生成助手。',
    '只返回最终代码，不要解释，不要输出 Markdown 代码块围栏。',
    '绝对不要在生成代码中写入数据库密码、API Key、令牌或其他敏感凭据。',
    'SQL 只能使用 #{参数名} 绑定参数，禁止使用 ${参数名} 原样拼接。',
    'JavaScript 脚本在独立 Worker 中运行，不能使用 require、process、fs、child_process。'
  ].join('\n');
  const sections = [];
  if (isSql) {
    sections.push('任务：生成可在当前接口直接执行的 SQL 模板。');
    sections.push(`数据库类型：${describeDialect(datasource)}`);
  } else {
    sections.push('任务：生成可在当前接口直接执行的 JavaScript 异步函数体，使用 return 返回可 JSON 序列化数据。');
  }
  sections.push(`数据源：${formatDatasource(datasource)}`);
  sections.push(`接口信息：\n${formatEndpoint(endpoint)}`);
  if (tables.length) {
    sections.push(`参考表结构（共 ${tables.length} 张，可用于关联查询）：\n${formatTables(tables)}`);
  } else {
    sections.push('参考表结构：未选择。若需求依赖具体字段，请按接口参数和通用命名生成，并保留清晰注释。');
  }

  if (isSql) {
    sections.push([
      'SQL 约束：',
      '- 使用 #{name} 绑定参数，不要使用 ${name}。',
      '- 可以使用 <if>、<choose>、<foreach>、<set>、<where> 动态标签。',
      '- 选择多张参考表时，请按业务关系使用 JOIN，明确表别名并避免笛卡尔积。',
      `- ${dialectConstraint(datasource)}`,
      '- 接口已开启自动分页时不要手写 LIMIT、OFFSET 或 ROWNUM 分页。',
      '- 数据源为只读时只能生成 SELECT 查询。'
    ].join('\n'));
  } else {
    sections.push([
      '脚本可用上下文：',
      '- ctx.params：按参数声明解析后的参数；ctx.request：query/body/path/headers；ctx.endpoint：当前接口信息。',
      '- db.query(sql, params)、db.queryOne(sql, params)、db.execute(sql, params)、db.transaction(async (tx) => {})。',
      '- api.request(method, path, params) 及 api.get/post/put/patch/delete：直接调用平台内已启用接口。',
      '- http.fetch(url, options)、http.request(method, url, options) 及 http.get/post/put/patch/delete：调用第三方 HTTP。',
      '- ctx.logger.info/warn/error/debug。',
      `- 可用共享脚本：${formatLibraries(libraries)}`,
      `- 可用服务端插件：${formatPlugins(plugins)}`,
      '- 调用 ctx.libs 时必须使用上方列出的共享脚本方法签名，不要臆造不存在的方法。',
      '- 选择多张参考表时，SQL 中请使用明确的 JOIN 和表别名。',
      '- 只使用上述受控上下文，不要访问 process、require、fs 等 Node.js 能力。',
      '- 数据库查询必须使用 #{name} 绑定参数；接口未开启外部 HTTP 时不要调用第三方接口。'
    ].join('\n'));
  }

  if (currentCode.trim()) {
    sections.push(`当前代码（如需修改请参考，不需要时忽略）：\n<current_code>\n${currentCode.trim()}\n</current_code>`);
  }
  sections.push(`用户需求：\n${instruction}`);
  sections.push(isSql ? '请直接输出一段 SQL，不要输出解释。' : '请直接输出脚本函数体，不要输出解释或外层函数声明。');
  return [
    { role: 'system', content: system },
    { role: 'user', content: sections.join('\n\n') }
  ];
}

export function normalizeGeneratedCode(content) {
  let text = String(content ?? '').trim();
  const fenced = /```[A-Za-z0-9_-]*\s*\n?([\s\S]*?)```/.exec(text);
  if (fenced) text = fenced[1].trim();
  text = text.replace(/^(?:sql|javascript|js|typescript|ts)\s*\n/i, '').trim();
  return text;
}

export function validateGeneratedCode({ mode, code, datasource = {} }) {
  if (mode === 'sql') {
    if (containsRawExpression(code)) {
      throw new AppError('AI 生成的 SQL 包含 ${} 原样拼接，已拒绝，请重试或手动修改', 422, 'AI_CODE_INVALID');
    }
    try {
      compileTemplate(code);
    } catch (error) {
      const message = error instanceof TemplateError ? error.message : 'SQL 模板无效';
      throw new AppError(`AI 生成的 SQL 模板无效：${message}`, 422, 'AI_CODE_INVALID');
    }
    if (datasource.readOnly && !isSelectSql(code)) {
      throw new AppError('当前数据源为只读，AI 生成的 SQL 包含写操作，已拒绝', 422, 'AI_SQL_READ_ONLY');
    }
    return;
  }
  try {
    new vm.Script(`(async () => {\n${code}\n})()`, { filename: 'ai-generated-script.js' });
  } catch (error) {
    throw new AppError(
      `AI 生成的脚本语法无效：${truncate(error?.message || error, 200)}`,
      422,
      'AI_CODE_INVALID'
    );
  }
}

function resolveChatCompletionsUrl(value) {
  const base = String(value || DEFAULT_AI_BASE_URL).trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(base);
  } catch {
    throw new AppError('AI_BASE_URL 配置无效', 503, 'AI_NOT_CONFIGURED');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError('AI_BASE_URL 只支持 http 或 https', 503, 'AI_NOT_CONFIGURED');
  }
  return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
}

function normalizeTimeout(value) {
  const number = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(number) || number < 1) return DEFAULT_TIMEOUT_MS;
  return Math.min(number, 300000);
}

function extractMessageContent(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => (typeof item === 'string' ? item : item?.text || ''))
      .join('');
  }
  return '';
}

function sanitizeEndpoint(input = {}) {
  const params = Array.isArray(input.params) ? input.params : [];
  return {
    name: oneLine(input.name, 120),
    method: oneLine(input.method, 10).toUpperCase() || 'GET',
    path: oneLine(input.path, 200),
    description: oneLine(input.description, 500),
    params: params.slice(0, 30).map((param) => ({
      name: oneLine(param?.name, 60),
      in: oneLine(param?.in, 20),
      type: oneLine(param?.type, 20),
      required: Boolean(param?.required),
      description: oneLine(param?.description, 200)
    })),
    pagination: { enabled: Boolean(input.pagination?.enabled) },
    allowRawSql: Boolean(input.allowRawSql),
    allowHttp: Boolean(input.allowHttp),
    readOnly: Boolean(input.readOnly)
  };
}

function formatDatasource(datasource = {}) {
  const parts = [
    datasource.name ? `名称 ${datasource.name}` : '',
    datasource.type ? `类型 ${datasource.type}` : '',
    `版本 ${datasource.version || '未获取'}`,
    datasource.database ? `数据库 ${datasource.database}` : '',
    datasource.schema ? `Schema ${datasource.schema}` : '',
    datasource.readOnly ? '只读' : '可写'
  ].filter(Boolean);
  return parts.join('，') || '未知';
}

function formatEndpoint(endpoint = {}) {
  const lines = [
    `名称：${endpoint.name || '未命名'}`,
    `方法与路径：${endpoint.method || 'GET'} ${endpoint.path || ''}`.trim(),
    `描述：${endpoint.description || '无'}`,
    `参数：${formatParams(endpoint.params)}`,
    `自动分页：${endpoint.pagination?.enabled ? '已开启' : '未开启'}`,
    `允许原样 SQL：${endpoint.allowRawSql ? '是' : '否'}`,
    `允许外部 HTTP：${endpoint.allowHttp ? '是' : '否'}`
  ];
  return lines.join('\n');
}

function formatParams(params = []) {
  if (!params.length) return '无显式参数声明';
  return params
    .map((param) => {
      const flags = [param.in || 'query', param.type || 'string', param.required ? '必填' : '可选'];
      const description = param.description ? `：${param.description}` : '';
      return `${param.name}（${flags.join('，')}）${description}`;
    })
    .join('；');
}

function normalizeTableNames(tableNames, legacyTableName) {
  if (tableNames !== undefined && tableNames !== null && !Array.isArray(tableNames)) {
    throw new ValidationError('tableNames 必须是数组');
  }
  const input = Array.isArray(tableNames)
    ? tableNames
    : legacyTableName
      ? [legacyTableName]
      : [];
  const output = [];
  for (const item of input) {
    const name = String(item ?? '').trim();
    if (!name) continue;
    if (!output.some((existing) => existing.toLowerCase() === name.toLowerCase())) output.push(name);
  }
  return output;
}

function formatTables(tables) {
  let remainingColumns = MAX_TOTAL_COLUMNS;
  return tables
    .map((table) => {
      const columns = table.columns || [];
      const limit = Math.max(0, Math.min(columns.length, MAX_COLUMNS_PER_TABLE, remainingColumns));
      remainingColumns -= limit;
      return formatTable(table, columns.slice(0, limit), columns.length - limit);
    })
    .join('\n\n');
}

function formatTable(table, columns, omittedColumns) {
  const lines = [`表名：${table.name}${table.schema ? `，Schema：${table.schema}` : ''}`];
  for (const column of columns) {
    const flags = [
      column.dataType || 'UNKNOWN',
      column.nullable ? 'NULL' : 'NOT NULL',
      column.primaryKey ? 'PRIMARY KEY' : '',
      column.autoIncrement ? 'AUTO_INCREMENT' : ''
    ].filter(Boolean);
    lines.push(`- ${column.name} ${flags.join(' ')}`);
  }
  if (omittedColumns > 0) lines.push(`- 其余 ${omittedColumns} 列已省略`);
  return lines.join('\n');
}

function formatLibraries(libraries) {
  if (!libraries.length) return '无';
  let remainingMethods = 300;
  const lines = libraries.slice(0, 50).map((library) => {
    const description = library.description ? `（${oneLine(library.description, 200)}）` : '';
    const methods = library.methods || [];
    const take = Math.max(0, Math.min(methods.length, 40, remainingMethods));
    remainingMethods -= take;
    const details = methods.slice(0, take).map((method) => {
      const signature = oneLine(method.signature || method.name, 160);
      const note = method.description ? `：${oneLine(method.description, 160)}` : '';
      return `${signature}${note}`;
    });
    if (details.length && methods.length > take) {
      details.push(`其余 ${methods.length - take} 个方法已省略`);
    }
    let summary = '';
    if (details.length) summary = `：${details.join('；')}`;
    else if (methods.length) summary = '：其余方法已省略';
    else summary = '（未静态识别到方法，不要臆造方法名）';
    return `ctx.libs.${library.name}${description}${summary}`;
  });
  return `\n${lines.map((line) => `  - ${line}`).join('\n')}`;
}

function formatPlugins(plugins) {
  if (!plugins.length) return '无';
  return plugins
    .slice(0, 30)
    .map((plugin) => `ctx.plugins.${plugin.name}（${(plugin.actions || []).join('/')}）`)
    .join('、');
}

function describeDialect(datasource = {}) {
  const type = String(datasource.type || '').toLowerCase();
  const version = String(datasource.version || '').trim();
  if (type === 'oracle') {
    return version
      ? `Oracle（数据库版本 ${version}）`
      : 'Oracle（数据库版本未获取，按 11g 兼容处理）';
  }
  if (type === 'mysql') {
    return version ? `MySQL（数据库版本 ${version}）` : 'MySQL（数据库版本未获取）';
  }
  return type || '未知';
}

function dialectConstraint(datasource = {}) {
  const type = String(datasource.type || '').toLowerCase();
  const version = String(datasource.version || '').trim();
  const major = Number.parseInt(version, 10) || 0;
  if (type === 'oracle') {
    if (!major || major < 12) return 'Oracle 需兼容 11g，避免 12c 及以上专属语法。';
    return `目标为 Oracle ${version}，使用该版本支持的语法，避免依赖更高版本特性。`;
  }
  if (type === 'mysql') {
    return version
      ? `目标为 MySQL ${version}，使用该版本支持的语法，不要使用其他数据库专属函数。`
      : '目标为 MySQL，使用 MySQL 语法，不要使用其他数据库专属函数。';
  }
  return '使用目标数据库支持的语法。';
}

function oneLine(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
