import { AppError, ValidationError } from './errors.js';
import {
  applyCors,
  normalizeHeaders,
  parsePayload,
  parseQuery,
  requestIp,
  sendJson,
  setCommonHeaders
} from './http.js';
import { compilePath, matchCompiledPath } from './path.js';
import { safeTokenEqual } from './auth.js';
import { truncate } from './utils.js';

const INTERNAL_API_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const MAX_INTERNAL_CALL_DEPTH = 8;

export class RuntimeHandler {
  constructor({ config, store, datasourceService, queryService, scriptService, endpointService, logs }) {
    this.config = config;
    this.store = store;
    this.datasourceService = datasourceService;
    this.queryService = queryService;
    this.scriptService = scriptService;
    this.endpointService = endpointService;
    this.logs = logs;
    this.routeCache = new Map();
  }

  async handle(req, res, pathname, url) {
    applyCors(req, res, this.config);
    setCommonHeaders(res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (!this.authorized(req)) {
      sendJson(res, 401, { code: 401, message: '缺少或无效的 x-api-token', data: null });
      return;
    }

    const relativePath = pathname.slice(this.config.openapiPath.length) || '/';
    const endpoint = this.findEndpoint(req.method, relativePath, this.store.getRuntimeEndpoints());
    const startedAt = Date.now();
    if (!endpoint) {
      sendJson(res, 404, { code: 404, message: '接口不存在', data: null });
      return;
    }

    let status = 200;
    let errorText = '';
    try {
      const sources = {
        query: parseQuery(url.searchParams),
        body: await parsePayload(req, { limit: this.config.maxBodyBytes, allowForm: true }),
        path: endpoint.matchParams,
        headers: normalizeHeaders(req.headers)
      };
      const datasource = await this.datasourceService.resolveById(endpoint.record.datasourceId);
      const payload =
        endpoint.record.engine === 'script'
          ? (
              await this.scriptService.execute({
                endpoint: endpoint.record,
                datasource,
                sources,
                callChain: [endpoint.record.id]
              })
            ).value
          : await this.queryService.execute({
              endpoint: endpoint.record,
              datasource,
              sources
            });
      const responsePayload =
        endpoint.record.responseMode === 'raw'
          ? payload
          : { code: 0, message: 'ok', data: payload };
      sendJson(res, 200, responsePayload);
      this.endpointService.recordCall(endpoint.record.id).catch(() => {});
    } catch (error) {
      status = error instanceof AppError ? error.status : 500;
      const errorCode = error instanceof AppError ? error.code : 'INTERNAL_ERROR';
      const message =
        error instanceof ValidationError
          ? error.message
          : error instanceof AppError
            ? error.message
            : '服务器内部错误';
      errorText = message;
      const responsePayload =
        endpoint.record.responseMode === 'raw'
          ? { error: message, code: status, errorCode }
          : { code: status, message, data: null, errorCode };
      sendJson(res, status, responsePayload);
    } finally {
      this.logs.add({
        endpointId: endpoint.record.id,
        name: endpoint.record.name,
        method: endpoint.record.method,
        path: endpoint.record.path,
        status,
        durationMs: Date.now() - startedAt,
        sourceIp: requestIp(req),
        error: truncate(errorText, 300)
      });
    }
  }

  async invokeInternal({ method, path, params, callChain = [], deadline } = {}) {
    const normalizedMethod = String(method || '').trim().toUpperCase();
    if (!INTERNAL_API_METHODS.has(normalizedMethod)) {
      throw new ValidationError('内部接口调用方法不受支持');
    }
    const requestParams = params === undefined || params === null ? {} : params;
    if (typeof requestParams !== 'object' || Array.isArray(requestParams)) {
      throw new ValidationError('内部接口调用参数必须是对象');
    }
    const { pathname, query } = normalizeInternalPath(path);
    let targetPath = pathname;
    let target = this.findEndpoint(
      normalizedMethod,
      pathname,
      this.store.getRuntimeEndpoints()
    );
    if (!target) {
      const relativePath = stripOpenApiBase(pathname, this.config.openapiPath);
      if (relativePath !== pathname) {
        targetPath = relativePath;
        target = this.findEndpoint(
          normalizedMethod,
          relativePath,
          this.store.getRuntimeEndpoints()
        );
      }
    }
    if (!target) {
      throw new AppError(
        `接口不存在或未启用：${normalizedMethod} ${pathname}`,
        404,
        'INTERNAL_API_NOT_FOUND'
      );
    }
    if (callChain.includes(target.record.id)) {
      throw new AppError(
        `脚本接口调用出现循环：${normalizedMethod} ${targetPath}`,
        409,
        'SCRIPT_API_CALL_CYCLE'
      );
    }
    if (callChain.length >= MAX_INTERNAL_CALL_DEPTH) {
      throw new AppError(
        `脚本接口调用层级不能超过 ${MAX_INTERNAL_CALL_DEPTH} 层`,
        409,
        'SCRIPT_API_CALL_DEPTH'
      );
    }

    const sources = buildInternalSources(
      target.record,
      normalizedMethod,
      { ...query, ...requestParams },
      target.matchParams
    );
    const datasource = await this.datasourceService.resolveById(target.record.datasourceId);
    const nextChain = [...callChain, target.record.id];
    let payload;
    if (target.record.engine === 'script') {
      payload = (
        await this.scriptService.execute({
          endpoint: target.record,
          datasource,
          sources,
          callChain: nextChain,
          deadline
        })
      ).value;
    } else {
      payload = await this.queryService.execute({
        endpoint: target.record,
        datasource,
        sources
      });
    }
    this.endpointService.recordCall(target.record.id).catch(() => {});
    return payload;
  }

  authorized(req) {
    if (!this.config.openapiToken) return true;
    const header = req.headers['x-api-token'];
    const authorization = req.headers.authorization || '';
    const bearer = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
    return safeTokenEqual(String(header || bearer || ''), this.config.openapiToken);
  }

  findEndpoint(method, pathname, endpoints) {
    const normalizedMethod = method === 'HEAD' ? 'GET' : method;
    const candidates = endpoints.filter(
      (endpoint) => endpoint.enabled && endpoint.method === normalizedMethod
    );
    for (const endpoint of candidates) {
      const compiled = this.getRoute(endpoint);
      const params = matchCompiledPath(compiled, pathname);
      if (params) return { record: endpoint, matchParams: params };
    }
    return null;
  }

  getRoute(endpoint) {
    const signature = `${endpoint.updatedAt}:${endpoint.path}`;
    const cached = this.routeCache.get(endpoint.id);
    if (cached?.signature === signature) return cached.compiled;
    const compiled = compilePath(endpoint.path);
    this.routeCache.set(endpoint.id, { signature, compiled });
    return compiled;
  }
}

function normalizeInternalPath(rawPath) {
  let value = String(rawPath ?? '').trim();
  if (!value) throw new ValidationError('内部接口调用路径不能为空');
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value)) {
    throw new ValidationError('内部接口调用只支持平台内相对路径');
  }
  if (!value.startsWith('/')) value = `/${value}`;
  let parsed;
  try {
    parsed = new URL(value, 'http://node-magic.internal');
  } catch {
    throw new ValidationError('内部接口调用路径无效');
  }
  const pathname = normalizePathname(parsed.pathname);
  const query = {};
  for (const [name, item] of parsed.searchParams.entries()) query[name] = item;
  return { pathname, query };
}

function stripOpenApiBase(pathname, openapiPath) {
  const base = normalizePathname(openapiPath);
  if (base === '/' || pathname === base) return pathname === base ? '/' : pathname;
  if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length) || '/';
  return pathname;
}

function buildInternalSources(endpoint, method, params, pathParams = {}) {
  const sources = {
    query: {},
    body: {},
    path: { ...pathParams },
    headers: {}
  };
  const locations = new Map(
    (endpoint.params || []).map((param) => [param.name, param.in])
  );
  for (const [name, value] of Object.entries(params)) {
    const location = locations.get(name);
    if (location === 'path') {
      if (!Object.hasOwn(sources.path, name)) sources.path[name] = value;
      continue;
    }
    if (location === 'header') {
      if (value !== undefined && value !== null) {
        sources.headers[name.toLowerCase()] = String(value);
      }
      continue;
    }
    if (location === 'body') {
      sources.body[name] = value;
      continue;
    }
    if (location === 'query' || method === 'GET' || method === 'DELETE') {
      sources.query[name] = value;
      continue;
    }
    sources.body[name] = value;
  }
  return sources;
}

function normalizePathname(pathname) {
  const value = String(pathname || '/');
  if (value.length > 1) return value.replace(/\/+$/, '') || '/';
  return value;
}
