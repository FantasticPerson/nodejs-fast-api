import { extractLibraryMethods } from '../../../shared/script-methods.js';

export { extractLibraryMethods };

const TRANSACTION_SNIPPET = 'db.transaction(async (tx) => {\n  \n})';
const TRANSACTION_CARET = TRANSACTION_SNIPPET.indexOf('\n') + 3;
const QUERY_ONE_SNIPPET = "db.queryOne('SELECT ...', {  })";
const QUERY_ONE_CARET = QUERY_ONE_SNIPPET.indexOf('{  }') + 2;
const FETCH_SNIPPET = "http.fetch('https://api.example.com/path');";
const HTTP_POST_SNIPPET = "const response = await http.post('https://api.example.com/path', { body: {  } });";
const API_GET_SNIPPET = "const data = await api.get('/users/1');";

function completion(label, detail, description, kind = 'property', extra = {}) {
  return {
    label,
    insertText: label,
    detail,
    description,
    kind,
    call: false,
    ...extra
  };
}

const ROOT_OPTIONS = [
  completion('ctx', 'context', '当前脚本的完整受控上下文', 'object'),
  completion('params', 'object', 'ctx.params 的快捷别名，当前请求参数', 'object'),
  completion('db', 'database', '执行查询、写入和事务', 'object'),
  completion('http', 'http', '第三方 HTTP；需接口开关和白名单命中', 'object'),
  completion('api', 'internal api', '直接调用平台内已启用的接口', 'object'),
  completion('plugins', 'plugins', '调用 PLUGINS_DIR 中加载的服务端插件', 'object'),
  completion('libs', 'shared scripts', '已启用的共享脚本对象', 'object'),
  completion('logger', 'logger', '写入脚本日志，最多保留 100 条', 'object'),
  completion('console', 'logger', 'logger 的快捷别名', 'object')
];

const JS_KEYWORD_OPTIONS = [
  completion('return', 'keyword', '返回可 JSON 序列化的数据', 'keyword'),
  completion('await', 'keyword', '等待异步调用完成', 'keyword'),
  completion('const', 'keyword', '声明常量', 'keyword'),
  completion('let', 'keyword', '声明变量', 'keyword'),
  completion('async', 'keyword', '声明异步函数', 'keyword'),
  completion('if', 'keyword', '条件分支', 'keyword'),
  completion('else', 'keyword', '条件分支', 'keyword'),
  completion('try', 'keyword', '异常捕获结构', 'keyword'),
  completion('catch', 'keyword', '捕获脚本异常', 'keyword'),
  completion('throw', 'keyword', '抛出脚本错误', 'keyword')
];

const CTX_OPTIONS = [
  completion('params', 'object', '按接口参数声明解析、校验和类型转换后的参数', 'object'),
  completion('request', 'object', '已移除敏感请求头的 query、body、path、headers', 'object'),
  completion('endpoint', 'object', '当前脚本接口的 id、name 和 allowHttp', 'object'),
  completion('db', 'database', '执行查询、写入和事务', 'object'),
  completion('http', 'http', '第三方 HTTP；需接口开关和白名单命中', 'object'),
  completion('api', 'internal api', '直接调用平台内已启用的接口', 'object'),
  completion('plugins', 'plugins', '调用已加载的服务端插件', 'object'),
  completion('libs', 'shared scripts', '已启用的共享脚本对象', 'object'),
  completion('logger', 'logger', '写入脚本日志', 'object'),
  completion('console', 'logger', 'logger 的快捷别名', 'object')
];

const REQUEST_OPTIONS = [
  completion('query', 'object', 'URL 查询参数', 'object'),
  completion('body', 'object', '请求体', 'object'),
  completion('path', 'object', '路径参数', 'object'),
  completion('headers', 'object', '已移除鉴权、Cookie 等敏感头', 'object')
];

const ENDPOINT_OPTIONS = [
  completion('id', 'string', '接口 id', 'property'),
  completion('name', 'string', '接口名称', 'property'),
  completion('allowHttp', 'boolean', '接口是否开启外部 HTTP', 'property')
];

const DB_OPTIONS = [
  completion('query', '(sql, params = {})', '执行查询并返回 rows', 'method', { call: true }),
  completion('queryOne', '(sql, params = {})', '执行查询并返回第一行，或返回 null', 'method', { call: true }),
  completion('execute', '(sql, params = {})', '执行写入并返回 affectedRows、insertId', 'method', { call: true }),
  completion('transaction', '(async (tx) => {})', '开启事务；异常时自动回滚', 'method', {
    call: true,
    insertText: TRANSACTION_SNIPPET,
    cursorOffset: TRANSACTION_CARET
  })
];

const TX_OPTIONS = [
  completion('query', '(sql, params = {})', '事务内查询，返回 rows', 'method', { call: true }),
  completion('queryOne', '(sql, params = {})', '事务内查询并返回第一行', 'method', { call: true }),
  completion('execute', '(sql, params = {})', '事务内写入，返回 affectedRows、insertId', 'method', { call: true })
];

const HTTP_OPTIONS = [
  completion('fetch', '(url, options = {})', '请求第三方 HTTP；需接口开关和白名单命中', 'method', { call: true }),
  completion('request', '(method, url, options = {})', '按方法请求第三方 HTTP', 'method', { call: true }),
  completion('get', '(url, options = {})', '发送第三方 GET 请求', 'method', { call: true }),
  completion('post', '(url, options = {})', '发送第三方 POST 请求', 'method', { call: true }),
  completion('put', '(url, options = {})', '发送第三方 PUT 请求', 'method', { call: true }),
  completion('patch', '(url, options = {})', '发送第三方 PATCH 请求', 'method', { call: true }),
  completion('delete', '(url, options = {})', '发送第三方 DELETE 请求', 'method', { call: true })
];

const API_OPTIONS = [
  completion('request', '(method, path, params = {})', '按方法直接调用平台内已启用接口', 'method', { call: true }),
  completion('get', '(path, params = {})', '调用 GET 接口并返回原始数据', 'method', { call: true }),
  completion('post', '(path, params = {})', '调用 POST 接口并返回原始数据', 'method', { call: true }),
  completion('put', '(path, params = {})', '调用 PUT 接口并返回原始数据', 'method', { call: true }),
  completion('patch', '(path, params = {})', '调用 PATCH 接口并返回原始数据', 'method', { call: true }),
  completion('delete', '(path, params = {})', '调用 DELETE 接口并返回原始数据', 'method', { call: true })
];

const LOGGER_OPTIONS = [
  completion('debug', '(...args)', '写入 debug 日志', 'method', { call: true }),
  completion('info', '(...args)', '写入 info 日志', 'method', { call: true }),
  completion('warn', '(...args)', '写入 warn 日志', 'method', { call: true }),
  completion('error', '(...args)', '写入 error 日志', 'method', { call: true })
];

export const SCRIPT_API_QUICK_REFERENCE = [
  { label: 'ctx.params.', snippet: 'ctx.params.', description: '参数补全' },
  { label: 'db.', snippet: 'db.', description: '数据库方法' },
  { label: 'db.queryOne', snippet: QUERY_ONE_SNIPPET, caretOffset: QUERY_ONE_CARET, description: '查询单行' },
  { label: 'db.transaction', snippet: TRANSACTION_SNIPPET, caretOffset: TRANSACTION_CARET, description: '事务' },
  { label: 'api.get', snippet: API_GET_SNIPPET, description: '平台接口' },
  { label: 'http.fetch', snippet: FETCH_SNIPPET, description: '外部请求' },
  { label: 'http.post', snippet: HTTP_POST_SNIPPET, description: '第三方接口' },
  { label: 'ctx.plugins.', snippet: 'ctx.plugins.', description: '插件方法' },
  { label: 'ctx.libs.', snippet: 'ctx.libs.', description: '共享脚本' },
  { label: 'ctx.logger.', snippet: 'ctx.logger.', description: '脚本日志' }
];

export function getScriptCompletions({
  source = '',
  caret = 0,
  params = [],
  libraries = [],
  plugins = [],
  manual = false
} = {}) {
  const context = detectCompletionContext(source, caret);
  if (!context) return null;
  const candidates = candidatesForChain(context.chain, { params, libraries, plugins });
  const token = context.token;
  const options = candidates
    .filter((item) => item.label.toLowerCase().startsWith(token.toLowerCase()))
    .slice(0, 12);
  if (!manual && !context.chain.length && token.length < 2) return null;
  if (!options.length) return null;
  if (!manual && options.length === 1 && options[0].label === token) return null;
  return { ...context, options };
}

export function detectCompletionContext(source, caret) {
  const text = String(source ?? '');
  const position = Math.max(0, Math.min(Number(caret) || 0, text.length));
  if (isInsideStringOrComment(text, position)) return null;
  let from = position;
  while (from > 0 && /[A-Za-z0-9_$]/.test(text[from - 1])) from -= 1;
  const token = text.slice(from, position);
  const chain = parseChainBefore(text, from);
  return { chain, token, from, to: position };
}

function candidatesForChain(chain, { params, libraries, plugins }) {
  if (!chain.length) return [...ROOT_OPTIONS, ...JS_KEYWORD_OPTIONS];
  if (chain[0] === 'ctx') {
    if (chain.length === 1) return CTX_OPTIONS;
    if (chain[1] === 'params') return chain.length === 2 ? paramOptions(params) : [];
    if (chain[1] === 'request') return chain.length === 2 ? REQUEST_OPTIONS : [];
    if (chain[1] === 'endpoint') return chain.length === 2 ? ENDPOINT_OPTIONS : [];
    if (chain[1] === 'db') return chain.length === 2 ? DB_OPTIONS : [];
    if (chain[1] === 'http') return chain.length === 2 ? HTTP_OPTIONS : [];
    if (chain[1] === 'api') return chain.length === 2 ? API_OPTIONS : [];
    if (chain[1] === 'logger' || chain[1] === 'console') {
      return chain.length === 2 ? LOGGER_OPTIONS : [];
    }
    if (chain[1] === 'libs') return libraryCandidates(chain.slice(2), libraries);
    if (chain[1] === 'plugins') return pluginCandidates(chain.slice(2), plugins);
    return [];
  }
  if (chain[0] === 'params') return chain.length === 1 ? paramOptions(params) : [];
  if (chain[0] === 'db') return chain.length === 1 ? DB_OPTIONS : [];
  if (chain[0] === 'http') return chain.length === 1 ? HTTP_OPTIONS : [];
  if (chain[0] === 'api') return chain.length === 1 ? API_OPTIONS : [];
  if (chain[0] === 'tx') return chain.length === 1 ? TX_OPTIONS : [];
  if (chain[0] === 'logger' || chain[0] === 'console') {
    return chain.length === 1 ? LOGGER_OPTIONS : [];
  }
  if (chain[0] === 'libs') return libraryCandidates(chain.slice(1), libraries);
  if (chain[0] === 'plugins') return pluginCandidates(chain.slice(1), plugins);
  return [];
}

function paramOptions(params) {
  return (params || [])
    .filter((param) => param?.name)
    .map((param) => {
      const required = param.required ? ' · 必填' : '';
      return completion(
        String(param.name),
        `${param.in || 'query'} · ${param.type || 'string'}${required}`,
        param.description || '当前接口声明的请求参数',
        'parameter'
      );
    });
}

function libraryCandidates(chain, libraries) {
  const enabled = (libraries || []).filter((library) => library?.enabled !== false && library?.name);
  if (!chain.length) {
    return enabled.map((library) =>
      completion(library.name, 'shared script', library.description || '已启用的共享脚本', 'library')
    );
  }
  if (chain.length !== 1) return [];
  const library = enabled.find((item) => item.name === chain[0]);
  if (!library) return [];
  return extractLibraryMethods(library.code).map((method) =>
    completion(
      method.name,
      method.signature,
      method.description || `共享脚本 ${library.name} 的方法`,
      'method',
      { call: method.call !== false }
    )
  );
}

function pluginCandidates(chain, plugins) {
  const available = (plugins || []).filter((plugin) => plugin?.name);
  if (!chain.length) {
    return available.map((plugin) =>
      completion(
        plugin.name,
        `${plugin.actions?.length || 0} actions`,
        '已加载的服务端插件',
        'plugin'
      )
    );
  }
  if (chain.length !== 1) return [];
  const plugin = available.find((item) => item.name === chain[0]);
  if (!plugin) return [];
  return (plugin.actions || []).map((action) =>
    completion(action, '(...args)', `调用插件 ${plugin.name}.${action}`, 'method', { call: true })
  );
}

function parseChainBefore(source, from) {
  const chain = [];
  let cursor = from;
  while (cursor > 0) {
    let index = cursor - 1;
    while (index >= 0 && /\s/.test(source[index])) index -= 1;
    if (source[index] !== '.') break;
    if (source[index - 1] === '?') index -= 1;
    index -= 1;
    while (index >= 0 && /\s/.test(source[index])) index -= 1;
    if (index < 0 || !/[A-Za-z0-9_$]/.test(source[index])) break;
    let start = index;
    while (start >= 0 && /[A-Za-z0-9_$]/.test(source[start])) start -= 1;
    const segment = source.slice(start + 1, index + 1);
    if (!segment || !/[A-Za-z_$]/.test(segment[0])) break;
    chain.unshift(segment);
    cursor = start + 1;
  }
  return chain;
}

function isInsideStringOrComment(source, caret) {
  let quote = '';
  let lineComment = false;
  let blockComment = false;
  for (let index = 0; index < caret; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '/' && next === '/') {
      lineComment = true;
      index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      blockComment = true;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
  }
  return Boolean(quote || lineComment || blockComment);
}
