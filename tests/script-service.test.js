import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../backend/errors.js';
import { ScriptService } from '../backend/script/script-service.js';

function createLibraryService(code = '') {
  return {
    enabledLibraries() {
      return code
        ? [{ name: 'helper', code }]
        : [];
    }
  };
}

function createPluginRegistry(invoke = null) {
  return {
    metadata() {
      return {
        plugins: invoke ? [{ name: 'demo', actions: ['run'] }] : [],
        errors: []
      };
    },
    async ensureLoaded() {
      return this.metadata();
    },
    async call(name, action, args, context) {
      return invoke(name, action, args, context);
    }
  };
}

function endpoint(scriptCode, timeoutMs = 5000) {
  return {
    id: 'api_script',
    name: '脚本接口',
    engine: 'script',
    scriptCode,
    timeoutMs,
    params: [
      { name: 'id', in: 'query', type: 'number', required: true, defaultValue: null }
    ]
  };
}

function sources(id = '7') {
  return { query: { id }, body: {}, path: {}, headers: {} };
}

test('script worker exposes params, shared libraries, database queries and transactions', async () => {
  const calls = [];
  const commits = [];
  const driverManager = {
    async execute(datasource, sql, values) {
      calls.push({ type: 'query', sql, values });
      return { rows: [{ id: values[0], name: 'Ada' }], affectedRows: 0, insertId: null };
    },
    async openTransaction() {
      return {
        async execute(sql, values) {
          calls.push({ type: 'transaction', sql, values });
          return { rows: [], affectedRows: 1, insertId: null };
        },
        async commit() {
          commits.push('commit');
        },
        async rollback() {},
        async close() {}
      };
    }
  };
  const service = new ScriptService({
    driverManager,
    scriptLibraryService: createLibraryService(
      'return { label(value) { return `user:${value}`; } };'
    ),
    pluginRegistry: createPluginRegistry(async (name, action, args) => {
      assert.equal(name, 'demo');
      assert.equal(action, 'run');
      return { input: args[0], label: 'plugin' };
    }),
    scriptTimeoutMs: 5000
  });

  const outcome = await service.execute({
    endpoint: endpoint(`
const row = await db.queryOne('SELECT id, name FROM users WHERE id = #{id}', { id: ctx.params.id });
await db.transaction(async (tx) => {
  await tx.execute('UPDATE users SET name = #{name} WHERE id = #{id}', { name: ctx.libs.helper.label('Ada'), id: ctx.params.id });
});
const plugin = await plugins.demo.run({ id: ctx.params.id });
return { row, plugin };
`),
    datasource: { id: 'ds', type: 'mysql', name: 'test', readOnly: false },
    sources: sources()
  });

  assert.deepEqual(outcome.value.row, { id: 7, name: 'Ada' });
  assert.deepEqual(outcome.value.plugin, { input: { id: 7 }, label: 'plugin' });
  assert.equal(calls[0].type, 'query');
  assert.match(calls[0].sql, /SELECT id, name FROM users/);
  assert.deepEqual(calls[0].values, [7]);
  assert.equal(calls[1].type, 'transaction');
  assert.deepEqual(calls[1].values, ['user:Ada', 7]);
  assert.deepEqual(commits, ['commit']);
});

test('script timeout terminates the worker and returns SCRIPT_TIMEOUT', async () => {
  const service = new ScriptService({
    driverManager: {},
    scriptLibraryService: createLibraryService(),
    pluginRegistry: createPluginRegistry(),
    scriptTimeoutMs: 1000
  });
  await assert.rejects(
    service.execute({
      endpoint: endpoint('while (true) {}', 200),
      datasource: { id: 'ds', type: 'mysql', name: 'test', readOnly: true },
      sources: sources()
    }),
    (error) => error.code === 'SCRIPT_TIMEOUT' && error.status === 504
  );
});

test('script worker exposes the internal api client with method shorthands', async () => {
  const requests = [];
  const service = new ScriptService({
    driverManager: {},
    scriptLibraryService: createLibraryService(),
    pluginRegistry: createPluginRegistry()
  });
  service.setApiInvoker(async (request) => {
    requests.push(request);
    return { method: request.method, path: request.path, params: request.params };
  });

  const outcome = await service.execute({
    endpoint: endpoint(`
const results = [
  await api.get('/a', { id: 1 }),
  await api.post('/b', { id: 2 }),
  await api.put('/c', { id: 3 }),
  await api.patch('/d', { id: 4 }),
  await api.delete('/e', { id: 5 }),
  await ctx.api.request('GET', '/f', { id: 6 })
];
return results;
`),
    datasource: { id: 'ds', type: 'mysql', name: 'test', readOnly: false },
    sources: sources(),
    callChain: ['api_caller']
  });

  assert.deepEqual(
    requests.map((request) => [request.method, request.path, request.params.id]),
    [
      ['GET', '/a', 1],
      ['POST', '/b', 2],
      ['PUT', '/c', 3],
      ['PATCH', '/d', 4],
      ['DELETE', '/e', 5],
      ['GET', '/f', 6]
    ]
  );
  assert.ok(requests.every((request) => request.callChain[0] === 'api_caller'));
  assert.ok(requests.every((request) => typeof request.deadline === 'number'));
  assert.equal(outcome.value.length, 6);
});

test('script worker preserves internal API error status and code', async () => {
  const service = new ScriptService({
    driverManager: {},
    scriptLibraryService: createLibraryService(),
    pluginRegistry: createPluginRegistry()
  });
  service.setApiInvoker(async () => {
    throw new AppError('只读数据源禁止写入', 403, 'DATASOURCE_READ_ONLY');
  });

  await assert.rejects(
    service.execute({
      endpoint: endpoint("return await api.post('/users', { name: 'Ada' });"),
      datasource: { id: 'ds', type: 'mysql', name: 'test', readOnly: true },
      sources: sources()
    }),
    (error) =>
      error.code === 'DATASOURCE_READ_ONLY' &&
      error.status === 403 &&
      /只读数据源禁止写入/.test(error.message)
  );
});

test('HTTP access requires an endpoint switch and an allowlist match', async () => {
  const service = new ScriptService({
    driverManager: {},
    scriptLibraryService: createLibraryService(),
    pluginRegistry: createPluginRegistry(),
    scriptHttpAllowlist: ['api.example.com'],
    scriptHttpMaxResponseBytes: 1024
  });
  await assert.rejects(
    service.handleHttp({
      endpoint: { allowHttp: false },
      url: 'https://api.example.com/v1',
      options: {},
      deadline: Date.now() + 1000
    }),
    (error) => error.code === 'SCRIPT_HTTP_DISABLED'
  );
  await assert.rejects(
    service.handleHttp({
      endpoint: { allowHttp: true },
      url: 'https://other.example.com/v1',
      options: {},
      deadline: Date.now() + 1000
    }),
    (error) => error.code === 'SCRIPT_HTTP_HOST_DENIED'
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  try {
    const result = await service.handleHttp({
      endpoint: { allowHttp: true },
      url: 'https://api.example.com/v1',
      options: {},
      deadline: Date.now() + 1000
    });
    assert.equal(result.status, 200);
    assert.deepEqual(result.data, { ok: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('script worker calls third-party HTTP APIs with query, headers and body helpers', async () => {
  const service = new ScriptService({
    driverManager: {},
    scriptLibraryService: createLibraryService(),
    pluginRegistry: createPluginRegistry(),
    scriptHttpAllowlist: ['api.example.com'],
    scriptHttpMaxResponseBytes: 4096
  });
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    requests.push({ url, method: init.method, headers: init.headers, body: init.body });
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'set-cookie': 'session=secret'
      }
    });
  };

  try {
    const outcome = await service.execute({
      endpoint: {
        ...endpoint(`
const getResponse = await http.get('https://api.example.com/items?existing=1', {
  query: { id: 7, tag: ['a', 'b'], skip: null },
  headers: { 'x-token': 'third-party-token' }
});
const postResponse = await http.post('https://api.example.com/items', {
  body: { name: 'Ada' }
});
const patchResponse = await ctx.http.request('PATCH', 'https://api.example.com/items/7', {
  body: { active: true }
});
return { getResponse, postResponse, patchResponse };
`),
        allowHttp: true
      },
      datasource: { id: 'ds', type: 'mysql', name: 'test', readOnly: false },
      sources: sources()
    });

    assert.equal(requests.length, 3);
    assert.equal(
      requests[0].url,
      'https://api.example.com/items?existing=1&id=7&tag=a&tag=b'
    );
    assert.equal(requests[0].method, 'GET');
    assert.equal(requests[0].headers['x-token'], 'third-party-token');
    assert.equal(requests[1].method, 'POST');
    assert.equal(requests[1].headers['content-type'], 'application/json');
    assert.equal(requests[1].body, '{"name":"Ada"}');
    assert.equal(requests[2].method, 'PATCH');
    assert.equal(requests[2].body, '{"active":true}');
    assert.deepEqual(outcome.value.getResponse.data, { received: true });
    assert.equal(outcome.value.getResponse.headers['set-cookie'], undefined);
    assert.deepEqual(outcome.value.postResponse.data, { received: true });
    assert.deepEqual(outcome.value.patchResponse.data, { received: true });

    await assert.rejects(
      service.handleHttp({
        endpoint: { allowHttp: true },
        url: 'https://api.example.com/items',
        options: { query: [] },
        deadline: Date.now() + 1000
      }),
      (error) => error.code === 'VALIDATION_ERROR' && /query 必须是对象/.test(error.message)
    );
    await assert.rejects(
      service.handleHttp({
        endpoint: { allowHttp: true },
        url: 'https://api.example.com/items',
        options: { method: 'GET', body: { invalid: true } },
        deadline: Date.now() + 1000
      }),
      (error) => error.code === 'VALIDATION_ERROR' && /GET 请求不能包含 body/.test(error.message)
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
