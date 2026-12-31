import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { SqliteStore } from '../backend/store.js';
import { SecretBox } from '../backend/security/secret-box.js';
import { DriverManager } from '../backend/driver-manager.js';
import { createApplication } from '../backend/app.js';
import { queryTimeoutError } from '../backend/timeout.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function createHarness(adminToken = '', configOverrides = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-magic-app-'));
  const store = await new SqliteStore(path.join(dir, 'state.sqlite')).init();
  const secretBox = await SecretBox.create({ keyFile: path.join(dir, 'secret.bin') });
  const config = {
    rootDir,
    publicDir: path.join(rootDir, 'public'),
    managementPath: '/magic/api',
    openapiPath: '/openapi',
    adminToken,
    openapiToken: '',
    corsOrigin: '*',
    queryTimeoutMs: 30000,
    maxBodyBytes: 2 * 1024 * 1024,
    version: '1.0.0',
    ...configOverrides
  };
  const app = createApplication({ config, store, secretBox, driverManager: new DriverManager() });
  return { dir, store, secretBox, config, app };
}

function createRequest({ method = 'GET', url = '/', body, remoteAddress = '127.0.0.1', headers = {} } = {}) {
  const stream = body === undefined ? Readable.from([]) : Readable.from([Buffer.from(body)]);
  stream.method = method;
  stream.url = url;
  stream.headers = {
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    ...headers
  };
  stream.socket = { remoteAddress };
  return stream;
}

async function invoke(handler, options) {
  const req = createRequest(options);
  const res = {
    statusCode: 200,
    headersSent: false,
    headers: {},
    body: '',
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = String(value);
    },
    end(chunk = '') {
      this.body = String(chunk);
      this.headersSent = true;
    }
  };
  await handler(req, res);
  return res;
}

test('health endpoint is public and reports driver availability', async () => {
  const harness = await createHarness();
  const res = await invoke(harness.app.handler, { url: '/magic/api/health' });
  assert.equal(res.statusCode, 200);
  const payload = JSON.parse(res.body);
  assert.equal(payload.ok, true);
  assert.equal(payload.service, 'node-magic-api');
  assert.equal(typeof payload.drivers.mysql, 'boolean');
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('management API is limited to loopback when ADMIN_TOKEN is empty', async () => {
  const harness = await createHarness();
  const res = await invoke(harness.app.handler, {
    url: '/magic/api/bootstrap',
    remoteAddress: '192.168.1.20'
  });
  assert.equal(res.statusCode, 401);
  const payload = JSON.parse(res.body);
  assert.equal(payload.error.code, 'ADMIN_AUTH_REQUIRED');
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('ADMIN_TOKEN protects the management API', async () => {
  const harness = await createHarness('test-token');
  const unauthorized = await invoke(harness.app.handler, { url: '/magic/api/bootstrap' });
  assert.equal(unauthorized.statusCode, 401);
  const authorized = await invoke(harness.app.handler, {
    url: '/magic/api/bootstrap',
    headers: { 'x-admin-token': 'test-token' }
  });
  assert.equal(authorized.statusCode, 200);
  const payload = JSON.parse(authorized.body);
  assert.equal(payload.ok, true);
  assert.equal(payload.data.config.adminTokenRequired, true);
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('AI generate endpoint uses configured provider and never exposes the API key', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      choices: [{ message: { content: '```javascript\nreturn { ok: true };\n```' } }]
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
  const harness = await createHarness('', {
    aiBaseUrl: 'https://ai.example.com/v1',
    aiApiKey: 'super-secret-ai-key',
    aiModel: 'coder-model',
    aiTimeoutMs: 2000
  });
  try {
    const now = new Date().toISOString();
    await harness.store.insertDatasource({
      id: 'ds_ai_app',
      name: 'ai-db',
      type: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      username: 'user',
      passwordEnc: harness.secretBox.encrypt('db-secret'),
      database: 'demo',
      serviceName: '',
      connectString: '',
      schema: '',
      createdAt: now,
      updatedAt: now
    });
    harness.app.services.datasourceService.getVersion = async () => '8.0.36';
    const bootstrap = await invoke(harness.app.handler, { url: '/magic/api/bootstrap' });
    assert.equal(bootstrap.statusCode, 200);
    assert.equal(bootstrap.body.includes('super-secret-ai-key'), false);
    const bootstrapData = JSON.parse(bootstrap.body).data;
    assert.deepEqual(bootstrapData.config.ai, { configured: true, model: 'coder-model' });

    const res = await invoke(harness.app.handler, {
      method: 'POST',
      url: '/magic/api/ai/generate',
      body: JSON.stringify({
        mode: 'script',
        instruction: '返回 ok',
        datasourceId: 'ds_ai_app',
        currentCode: '',
        endpoint: { name: 'AI 测试', method: 'GET', path: '/ai' }
      })
    });
    assert.equal(res.statusCode, 200);
    const payload = JSON.parse(res.body);
    assert.equal(payload.ok, true);
    assert.equal(payload.data.code, 'return { ok: true };');
    assert.equal(payload.data.model, 'coder-model');
    assert.equal(payload.data.datasourceVersion, '8.0.36');
  } finally {
    globalThis.fetch = originalFetch;
    await harness.store.close();
    await fs.rm(harness.dir, { recursive: true, force: true });
  }
});

test('console render validates templates without touching a real database', async () => {
  const harness = await createHarness();
  const now = new Date().toISOString();
  await harness.store.insertDatasource({
    id: 'ds_test',
    name: 'test',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    username: 'user',
    passwordEnc: harness.secretBox.encrypt('secret'),
    database: 'demo',
    serviceName: '',
    connectString: '',
    schema: '',
    createdAt: now,
    updatedAt: now
  });
  const body = JSON.stringify({
    datasourceId: 'ds_test',
    sql: 'SELECT id FROM users WHERE id = #{id}',
    params: [{ name: 'id', in: 'query', type: 'number' }],
    values: { id: 1 }
  });
  const res = await invoke(harness.app.handler, {
    method: 'POST',
    url: '/magic/api/console/render',
    body
  });
  assert.equal(res.statusCode, 200);
  const payload = JSON.parse(res.body);
  assert.equal(payload.ok, true);
  assert.match(payload.data.sql, /WHERE id = \?/);
  assert.deepEqual(payload.data.values, [1]);
  assert.equal(payload.data.dialect, 'mysql');
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('script endpoints execute through the OpenAPI runtime and console', async () => {
  const harness = await createHarness();
  const now = new Date().toISOString();
  await harness.store.insertDatasource({
    id: 'ds_script',
    name: 'script-db',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    username: 'user',
    passwordEnc: harness.secretBox.encrypt('secret'),
    database: 'demo',
    serviceName: '',
    connectString: '',
    schema: '',
    createdAt: now,
    updatedAt: now
  });
  harness.store.insertEndpoints([
    {
      id: 'api_script',
      name: 'Script endpoint',
      method: 'GET',
      path: '/script',
      datasourceId: 'ds_script',
      sql: '',
      engine: 'script',
      scriptCode: 'return { id: ctx.params.id, source: "runtime" };',
      description: '',
      group: '',
      enabled: true,
      allowRawSql: false,
      allowHttp: false,
      timeoutMs: 5000,
      params: [{ name: 'id', in: 'query', type: 'number', required: true }],
      pagination: { enabled: false, maxPageSize: 100 },
      responseMode: 'wrap',
      createdAt: now,
      updatedAt: now
    }
  ]);

  const runtime = await invoke(harness.app.handler, { url: '/openapi/script?id=9' });
  assert.equal(runtime.statusCode, 200);
  assert.deepEqual(JSON.parse(runtime.body), {
    code: 0,
    message: 'ok',
    data: { id: 9, source: 'runtime' }
  });

  const consoleRun = await invoke(harness.app.handler, {
    method: 'POST',
    url: '/magic/api/console/run',
    body: JSON.stringify({
      datasourceId: 'ds_script',
      engine: 'script',
      scriptCode: 'return { id: ctx.params.id };',
      params: [{ name: 'id', in: 'query', type: 'number' }],
      values: { id: 11 },
      timeoutMs: 5000
    })
  });
  assert.equal(consoleRun.statusCode, 200);
  assert.deepEqual(JSON.parse(consoleRun.body).data, {
    result: { id: 11 },
    logs: []
  });
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('script endpoints can call internal SQL and script APIs directly', async () => {
  const harness = await createHarness();
  const now = new Date().toISOString();
  await harness.store.insertDatasource({
    id: 'ds_internal',
    name: 'internal-db',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    username: 'user',
    passwordEnc: harness.secretBox.encrypt('secret'),
    database: 'demo',
    serviceName: '',
    connectString: '',
    schema: '',
    createdAt: now,
    updatedAt: now
  });
  await harness.store.insertEndpoints([
    {
      id: 'api_user',
      name: '用户详情',
      method: 'GET',
      path: '/users/:id',
      datasourceId: 'ds_internal',
      sql: 'SELECT id, name FROM users WHERE id = #{id} AND enabled = #{enabled}',
      engine: 'sql',
      scriptCode: '',
      description: '',
      group: '',
      enabled: true,
      allowRawSql: false,
      allowHttp: false,
      timeoutMs: 0,
      params: [
        { name: 'id', in: 'path', type: 'number', required: true, defaultValue: null, description: '' },
        { name: 'enabled', in: 'query', type: 'boolean', required: true, defaultValue: null, description: '' }
      ],
      pagination: { enabled: false, maxPageSize: 100 },
      responseMode: 'wrap',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'api_echo',
      name: '回显',
      method: 'GET',
      path: '/echo/:id',
      datasourceId: 'ds_internal',
      sql: '',
      engine: 'script',
      scriptCode: 'return { id: ctx.params.id, extra: ctx.params.extra, tenant: ctx.params.tenant };',
      description: '',
      group: '',
      enabled: true,
      allowRawSql: false,
      allowHttp: false,
      timeoutMs: 5000,
      params: [
        { name: 'id', in: 'path', type: 'number', required: true, defaultValue: null, description: '' },
        { name: 'extra', in: 'query', type: 'string', required: false, defaultValue: null, description: '' },
        { name: 'tenant', in: 'header', type: 'string', required: false, defaultValue: null, description: '' }
      ],
      pagination: { enabled: false, maxPageSize: 100 },
      responseMode: 'raw',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'api_combine',
      name: '组合接口',
      method: 'GET',
      path: '/combine',
      datasourceId: 'ds_internal',
      sql: '',
      engine: 'script',
      scriptCode: `
const user = await api.get('/users/42', { enabled: false });
const echo = await ctx.api.get('/openapi/echo/5', { extra: 'x', tenant: 'tenant-a' });
return { user, echo };
`,
      description: '',
      group: '',
      enabled: true,
      allowRawSql: false,
      allowHttp: false,
      timeoutMs: 5000,
      params: [],
      pagination: { enabled: false, maxPageSize: 100 },
      responseMode: 'wrap',
      createdAt: now,
      updatedAt: now
    }
  ]);

  const calls = [];
  harness.app.services.driverManager.execute = async (datasource, sql, values) => {
    calls.push({ datasourceId: datasource.id, sql, values });
    return { rows: [{ id: values[0], name: 'Ada' }], affectedRows: 0, insertId: null };
  };

  const res = await invoke(harness.app.handler, { url: '/openapi/combine' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), {
    code: 0,
    message: 'ok',
    data: {
      user: [{ id: 42, name: 'Ada' }],
      echo: { id: 5, extra: 'x', tenant: 'tenant-a' }
    }
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].datasourceId, 'ds_internal');
  assert.match(calls[0].sql, /SELECT id, name FROM users/);
  assert.deepEqual(calls[0].values, [42, false]);

  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('internal API calls reject cycles and disabled targets with stable error codes', async () => {
  const harness = await createHarness();
  const now = new Date().toISOString();
  await harness.store.insertDatasource({
    id: 'ds_cycle',
    name: 'cycle-db',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    username: 'user',
    passwordEnc: harness.secretBox.encrypt('secret'),
    database: 'demo',
    serviceName: '',
    connectString: '',
    schema: '',
    createdAt: now,
    updatedAt: now
  });
  const scriptEndpoint = (id, path, scriptCode, enabled = true) => ({
    id,
    name: id,
    method: 'GET',
    path,
    datasourceId: 'ds_cycle',
    sql: '',
    engine: 'script',
    scriptCode,
    description: '',
    group: '',
    enabled,
    allowRawSql: false,
    allowHttp: false,
    timeoutMs: 5000,
    params: [],
    pagination: { enabled: false, maxPageSize: 100 },
    responseMode: 'wrap',
    createdAt: now,
    updatedAt: now
  });
  await harness.store.insertEndpoints([
    scriptEndpoint('api_self', '/self', "return await api.get('/self');"),
    scriptEndpoint('api_a', '/a', "return await api.get('/b');"),
    scriptEndpoint('api_b', '/b', "return await api.get('/a');"),
    scriptEndpoint('api_disabled', '/disabled', 'return { ok: true };', false),
    scriptEndpoint('api_call_disabled', '/call-disabled', "return await api.get('/disabled');")
  ]);

  const selfCall = await invoke(harness.app.handler, { url: '/openapi/self' });
  assert.equal(selfCall.statusCode, 409);
  assert.equal(JSON.parse(selfCall.body).errorCode, 'SCRIPT_API_CALL_CYCLE');

  const indirectCycle = await invoke(harness.app.handler, { url: '/openapi/a' });
  assert.equal(indirectCycle.statusCode, 409);
  assert.equal(JSON.parse(indirectCycle.body).errorCode, 'SCRIPT_API_CALL_CYCLE');

  const disabled = await invoke(harness.app.handler, { url: '/openapi/call-disabled' });
  assert.equal(disabled.statusCode, 404);
  assert.equal(JSON.parse(disabled.body).errorCode, 'INTERNAL_API_NOT_FOUND');

  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('static UI and OpenAPI document are served', async () => {
  const harness = await createHarness();
  const page = await invoke(harness.app.handler, { url: '/' });
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /Node Magic API Studio/);
  assert.match(page.body, /<div id="app">/);
  assert.equal(page.headers['cache-control'], 'no-store');
  const magic = await invoke(harness.app.handler, { url: '/magic' });
  assert.equal(magic.statusCode, 200);
  assert.match(magic.body, /<div id="app">/);
  const manual = await invoke(harness.app.handler, { url: '/manual' });
  assert.equal(manual.statusCode, 200);
  assert.match(manual.body, /<div id="app">/);
  assert.equal(manual.headers['cache-control'], 'no-store');
  const favicon = await invoke(harness.app.handler, { url: '/assets/favicon.svg' });
  assert.equal(favicon.statusCode, 200);
  const spec = await invoke(harness.app.handler, { url: '/magic/api/openapi.json' });
  assert.equal(spec.statusCode, 200);
  const document = JSON.parse(spec.body);
  assert.equal(document.openapi, '3.0.3');
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('generated APIs expose DB_QUERY_TIMEOUT with HTTP 504', async () => {
  const harness = await createHarness();
  const now = new Date().toISOString();
  await harness.store.insertDatasource({
    id: 'ds_timeout',
    name: 'timeout',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    username: 'user',
    passwordEnc: harness.secretBox.encrypt('secret'),
    database: 'demo',
    serviceName: '',
    connectString: '',
    schema: '',
    createdAt: now,
    updatedAt: now
  });
  await harness.store.insertEndpoints([
    {
      id: 'api_timeout',
      name: '超时接口',
      method: 'GET',
      path: '/slow',
      datasourceId: 'ds_timeout',
      sql: 'SELECT 1',
      description: '',
      group: '',
      enabled: true,
      allowRawSql: false,
      timeoutMs: 50,
      params: [],
      pagination: { enabled: false, maxPageSize: 100 },
      responseMode: 'wrap',
      createdAt: now,
      updatedAt: now,
      callCount: 0,
      lastCalledAt: null
    }
  ]);
  harness.app.services.driverManager.execute = async () => {
    throw queryTimeoutError(50);
  };

  const res = await invoke(harness.app.handler, { url: '/openapi/slow' });
  assert.equal(res.statusCode, 504);
  const payload = JSON.parse(res.body);
  assert.equal(payload.errorCode, 'DB_QUERY_TIMEOUT');
  assert.equal(payload.message, '数据库查询超时（50 ms）');
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});

test('read-only datasource rejects generated write APIs with HTTP 403', async () => {
  const harness = await createHarness();
  const now = new Date().toISOString();
  await harness.store.insertDatasource({
    id: 'ds_readonly',
    name: '只读库',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    username: 'reader',
    passwordEnc: harness.secretBox.encrypt('secret'),
    database: 'demo',
    serviceName: '',
    connectString: '',
    schema: '',
    readOnly: true,
    createdAt: now,
    updatedAt: now
  });
  await harness.store.insertEndpoints([
    {
      id: 'api_readonly_write',
      name: '禁止写入',
      method: 'POST',
      path: '/users',
      datasourceId: 'ds_readonly',
      sql: 'DELETE FROM users WHERE id = #{id}',
      description: '',
      group: '',
      enabled: true,
      allowRawSql: false,
      timeoutMs: 0,
      params: [{ name: 'id', in: 'body', type: 'number', required: true, defaultValue: null, description: '' }],
      pagination: { enabled: false, maxPageSize: 100 },
      responseMode: 'wrap',
      createdAt: now,
      updatedAt: now,
      callCount: 0,
      lastCalledAt: null
    }
  ]);

  const res = await invoke(harness.app.handler, {
    method: 'POST',
    url: '/openapi/users',
    body: JSON.stringify({ id: 1 })
  });
  assert.equal(res.statusCode, 403);
  const payload = JSON.parse(res.body);
  assert.equal(payload.errorCode, 'DATASOURCE_READ_ONLY');
  assert.match(payload.message, /只读模式/);
  await harness.store.close();
  await fs.rm(harness.dir, { recursive: true, force: true });
});
