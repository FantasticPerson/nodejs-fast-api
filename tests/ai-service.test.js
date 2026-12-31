import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AiService,
  buildAiMessages,
  normalizeGeneratedCode,
  validateGeneratedCode
} from '../backend/services/ai-service.js';

function createDatasource(overrides = {}) {
  return {
    id: 'ds_ai',
    name: '订单库',
    type: 'oracle',
    database: '',
    schema: 'REPORT',
    version: '12.2.0.1.0',
    username: 'report',
    password: 'TOP_SECRET_PASSWORD',
    readOnly: false,
    ...overrides
  };
}

function createService({ config = {}, datasource = createDatasource(), fetchImpl } = {}) {
  const calls = [];
  const defaultFetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '```sql\nSELECT id FROM orders WHERE id = #{id}\n```' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  const service = new AiService({
    config: {
      aiBaseUrl: 'https://ai.example.com/v1',
      aiApiKey: 'secret-key',
      aiModel: 'coder-model',
      aiTimeoutMs: 2000,
      ...config
    },
    datasourceService: {
      async resolveById(id) {
        assert.equal(id, datasource.id);
        return datasource;
      },
      async getVersion(id) {
        assert.equal(id, datasource.id);
        return datasource.version || '';
      },
      async getTableInfo(id, table) {
        assert.equal(id, datasource.id);
        if (String(table).toUpperCase() === 'CUSTOMERS') {
          return {
            name: 'CUSTOMERS',
            schema: datasource.schema,
            columns: [
              { name: 'ID', dataType: 'NUMBER', nullable: false, primaryKey: true, autoIncrement: false },
              { name: 'NAME', dataType: 'VARCHAR2', nullable: false, primaryKey: false, autoIncrement: false }
            ]
          };
        }
        return {
          name: String(table).toUpperCase(),
          schema: datasource.schema,
          columns: [
            { name: 'ID', dataType: 'NUMBER', nullable: false, primaryKey: true, autoIncrement: false },
            { name: 'STATUS', dataType: 'VARCHAR2', nullable: true, primaryKey: false, autoIncrement: false }
          ]
        };
      }
    },
    scriptLibraryService: {
      list: () => [
        {
          name: 'helper',
          description: '公共函数',
          enabled: true,
          code: `
return {
  // 格式化用户输入
  normalize(value) {
    return String(value || '').trim().toLowerCase();
  },
  /** 按 id 查询用户 */
  async findUser(id) {
    return await ctx.db.queryOne('SELECT id FROM users WHERE id = #{id}', { id });
  }
};`
        },
        {
          name: 'dynamic',
          description: '动态库',
          enabled: true,
          code: 'const methods = buildMethods();\nreturn methods;'
        },
        {
          name: 'hidden',
          description: '停用库',
          enabled: false,
          code: 'return { secretFn() { return 1; } };'
        }
      ]
    },
    pluginRegistry: {
      async ensureLoaded() {
        return { plugins: [{ name: 'pricing', actions: ['calculate'] }] };
      }
    },
    fetchImpl: fetchImpl || defaultFetch
  });
  return { service, calls };
}

function endpointInfo(overrides = {}) {
  return {
    name: '查询订单',
    method: 'GET',
    path: '/orders/:id',
    description: '按 id 查询订单',
    params: [{ name: 'id', in: 'path', type: 'number', required: true, description: '订单 id' }],
    pagination: { enabled: false },
    allowRawSql: false,
    allowHttp: false,
    ...overrides
  };
}

test('AI service builds SQL context without exposing datasource passwords', async () => {
  const { service, calls } = createService();
  const result = await service.generate({
    mode: 'sql',
    instruction: '按 id 查询订单',
    currentCode: 'SELECT 1 FROM dual',
    datasourceId: 'ds_ai',
    tableNames: ['orders', 'customers', 'ORDERS'],
    endpoint: endpointInfo()
  });

  assert.equal(result.code, 'SELECT id FROM orders WHERE id = #{id}');
  assert.equal(result.model, 'coder-model');
  assert.equal(result.datasourceVersion, '12.2.0.1.0');
  assert.equal(result.tableName, 'ORDERS');
  assert.deepEqual(result.tableNames, ['ORDERS', 'CUSTOMERS']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://ai.example.com/v1/chat/completions');
  assert.equal(calls[0].init.headers.authorization, 'Bearer secret-key');
  assert.equal(calls[0].body.model, 'coder-model');
  assert.equal(calls[0].body.messages[0].role, 'system');
  const prompt = calls[0].body.messages[1].content;
  assert.match(prompt, /数据库类型：Oracle（数据库版本 12\.2\.0\.1\.0）/);
  assert.match(prompt, /版本 12\.2\.0\.1\.0/);
  assert.match(prompt, /目标为 Oracle 12\.2\.0\.1\.0/);
  assert.match(prompt, /ID NUMBER NOT NULL PRIMARY KEY/);
  assert.match(prompt, /表名：ORDERS/);
  assert.match(prompt, /表名：CUSTOMERS/);
  assert.match(prompt, /NAME VARCHAR2 NOT NULL/);
  assert.match(prompt, /使用 JOIN，明确表别名/);
  assert.match(prompt, /订单 id/);
  assert.match(prompt, /#\{name\}/);
  assert.match(prompt, /<current_code>/);
  assert.doesNotMatch(prompt, /TOP_SECRET_PASSWORD/);
});

test('AI prompts adapt SQL constraints to Oracle 11g and MySQL versions', () => {
  const oracle11g = buildAiMessages({
    mode: 'sql',
    instruction: '查询订单',
    endpoint: endpointInfo(),
    datasource: { type: 'oracle', schema: 'REPORT', version: '11.2.0.4.0' }
  })[1].content;
  assert.match(oracle11g, /数据库类型：Oracle（数据库版本 11\.2\.0\.4\.0）/);
  assert.match(oracle11g, /Oracle 需兼容 11g，避免 12c 及以上专属语法/);

  const mysql = buildAiMessages({
    mode: 'sql',
    instruction: '查询订单',
    endpoint: endpointInfo(),
    datasource: { type: 'mysql', database: 'demo', version: '8.0.36' }
  })[1].content;
  assert.match(mysql, /数据库类型：MySQL（数据库版本 8\.0\.36）/);
  assert.match(mysql, /目标为 MySQL 8\.0\.36/);
});

test('AI generation continues when database version lookup fails', async () => {
  const { service, calls } = createService({
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'SELECT 1 AS ok FROM DUAL' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });
  service.datasourceService.getVersion = async () => { throw new Error('version unavailable'); };
  const result = await service.generate({
    mode: 'sql',
    instruction: '返回 1',
    datasourceId: 'ds_ai',
    endpoint: endpointInfo()
  });
  assert.equal(result.datasourceVersion, null);
  assert.match(calls[0].body.messages[1].content, /版本 未获取/);
  assert.match(calls[0].body.messages[1].content, /按 11g 兼容处理/);
});

test('AI service generates script with available shared libraries and plugins', async () => {
  const { service, calls } = createService({
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({
          choices: [{
            message: {
              content: '```javascript\nconst row = await db.queryOne("SELECT id FROM orders WHERE id = #{id}", { id: ctx.params.id });\nreturn row;\n```'
            }
          }]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  });

  const result = await service.generate({
    mode: 'script',
    instruction: '查询订单并返回',
    currentCode: 'return null;',
    datasourceId: 'ds_ai',
    tableName: 'orders',
    endpoint: endpointInfo()
  });

  assert.match(result.code, /db\.queryOne/);
  const prompt = calls[0].body.messages[1].content;
  assert.match(prompt, /ctx\.libs\.helper（公共函数）：normalize\(value\)：格式化用户输入；async findUser\(id\)：按 id 查询用户/);
  assert.match(prompt, /ctx\.libs\.dynamic（动态库）（未静态识别到方法，不要臆造方法名）/);
  assert.doesNotMatch(prompt, /ctx\.libs\.hidden/);
  assert.doesNotMatch(prompt, /String\(value \|\| ''\)\.trim\(\)/);
  assert.match(prompt, /调用 ctx\.libs 时必须使用上方列出的共享脚本方法签名/);
  assert.match(prompt, /ctx\.plugins\.pricing（calculate）/);
  assert.match(prompt, /api\.request/);
  assert.match(prompt, /http\.fetch/);
  assert.match(prompt, /JavaScript 异步函数体/);
});

test('AI service rejects missing configuration and invalid generated code', async () => {
  const unconfigured = createService({ config: { aiApiKey: '' } });
  await assert.rejects(
    unconfigured.service.generate({
      mode: 'sql',
      instruction: '查询',
      datasourceId: 'ds_ai',
      endpoint: endpointInfo()
    }),
    (error) => error.status === 503 && error.code === 'AI_NOT_CONFIGURED'
  );

  assert.throws(
    () => validateGeneratedCode({ mode: 'sql', code: 'SELECT * FROM orders WHERE id = ${id}' }),
    (error) => error.code === 'AI_CODE_INVALID'
  );
  assert.throws(
    () => validateGeneratedCode({ mode: 'sql', code: '<if test="id != null">SELECT 1' }),
    (error) => error.code === 'AI_CODE_INVALID'
  );
  assert.throws(
    () => validateGeneratedCode({
      mode: 'sql',
      code: 'DELETE FROM orders',
      datasource: { readOnly: true }
    }),
    (error) => error.code === 'AI_SQL_READ_ONLY'
  );
  assert.throws(
    () => validateGeneratedCode({ mode: 'script', code: 'if (' }),
    (error) => error.code === 'AI_CODE_INVALID'
  );

  const configured = createService();
  await assert.rejects(
    configured.service.generate({
      mode: 'sql',
      instruction: '查询',
      datasourceId: 'ds_ai',
      tableNames: Array.from({ length: 9 }, (_, index) => `table_${index}`),
      endpoint: endpointInfo()
    }),
    (error) => error.status === 422 && /不能超过 8 张/.test(error.message)
  );
  await assert.rejects(
    configured.service.generate({
      mode: 'sql',
      instruction: '查询',
      datasourceId: 'ds_ai',
      tableNames: 'orders',
      endpoint: endpointInfo()
    }),
    (error) => error.status === 422 && /tableNames 必须是数组/.test(error.message)
  );
});

test('AI service normalizes fenced output and reports provider failures safely', async () => {
  assert.equal(normalizeGeneratedCode('```javascript\nreturn { ok: true };\n```'), 'return { ok: true };');
  assert.equal(normalizeGeneratedCode('return 1;'), 'return 1;');

  const failing = createService({
    fetchImpl: async () => new Response(
      JSON.stringify({ error: { message: 'invalid token' } }),
      { status: 401, headers: { 'content-type': 'application/json' } }
    )
  });
  await assert.rejects(
    failing.service.generate({
      mode: 'script',
      instruction: '返回 ok',
      datasourceId: 'ds_ai',
      endpoint: endpointInfo()
    }),
    (error) =>
      error.status === 502 &&
      error.code === 'AI_REQUEST_FAILED' &&
      /invalid token/.test(error.message) &&
      !/secret-key/.test(error.message)
  );

  const invalidJson = createService({
    fetchImpl: async () => new Response('not-json', { status: 200 })
  });
  await assert.rejects(
    invalidJson.service.generate({
      mode: 'script',
      instruction: '返回 ok',
      datasourceId: 'ds_ai',
      endpoint: endpointInfo()
    }),
    (error) => error.status === 502 && error.code === 'AI_RESPONSE_INVALID'
  );

  const empty = createService({
    fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), { status: 200 })
  });
  await assert.rejects(
    empty.service.generate({
      mode: 'script',
      instruction: '返回 ok',
      datasourceId: 'ds_ai',
      endpoint: endpointInfo()
    }),
    (error) => error.status === 502 && error.code === 'AI_RESPONSE_INVALID'
  );
});

test('AI service aborts provider requests after the configured timeout', async () => {
  const { service } = createService({
    config: { aiTimeoutMs: 20 },
    fetchImpl: async (url, init) => await new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    })
  });
  await assert.rejects(
    service.generate({
      mode: 'script',
      instruction: '返回 ok',
      datasourceId: 'ds_ai',
      endpoint: endpointInfo()
    }),
    (error) => error.status === 504 && error.code === 'AI_TIMEOUT'
  );
});
