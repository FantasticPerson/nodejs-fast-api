import assert from 'node:assert/strict';
import test from 'node:test';
import { RuntimeHandler } from '../backend/runtime.js';

function createRuntime({ endpoint, execute }) {
  return new RuntimeHandler({
    config: { openapiPath: '/openapi' },
    store: { getRuntimeEndpoints: () => [endpoint] },
    datasourceService: {
      async resolveById(id) {
        return { id, type: 'mysql', name: 'test', readOnly: false };
      }
    },
    queryService: { execute: async () => ({}) },
    scriptService: {
      async execute(options) {
        return { value: execute ? await execute(options) : null };
      }
    },
    endpointService: { async recordCall() {} },
    logs: { add() {} }
  });
}

test('internal API calls merge URL params and route values by declared location', async () => {
  let received = null;
  const endpoint = {
    id: 'api_item',
    name: '条目',
    method: 'POST',
    path: '/items/:id',
    datasourceId: 'ds',
    enabled: true,
    engine: 'script',
    scriptCode: 'return null;',
    updatedAt: '2026-12-31T00:00:00.000Z',
    params: [
      { name: 'id', in: 'path', type: 'number', required: true },
      { name: 'queryField', in: 'query', type: 'string', required: false },
      { name: 'bodyField', in: 'body', type: 'string', required: false },
      { name: 'headerField', in: 'header', type: 'string', required: false },
      { name: 'fromUrl', in: 'query', type: 'string', required: false }
    ]
  };
  const runtime = createRuntime({
    endpoint,
    execute: async (options) => {
      received = options.sources;
      return { ok: true };
    }
  });

  const result = await runtime.invokeInternal({
    method: 'post',
    path: '/openapi/items/42?fromUrl=url-value&fromUrl=ignored',
    params: {
      queryField: 'query-value',
      bodyField: 'body-value',
      headerField: 'header-value',
      fromUrl: 'override-value',
      extraBody: { nested: true }
    },
    callChain: ['api_caller']
  });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(received, {
    query: { fromUrl: 'override-value', queryField: 'query-value' },
    body: { bodyField: 'body-value', extraBody: { nested: true } },
    path: { id: '42' },
    headers: { headerfield: 'header-value' }
  });
});

test('internal API calls enforce validation and the maximum call depth', async () => {
  const endpoint = {
    id: 'api_target',
    name: '目标',
    method: 'GET',
    path: '/target',
    datasourceId: 'ds',
    enabled: true,
    engine: 'script',
    scriptCode: 'return 1;',
    updatedAt: '2026-12-31T00:00:00.000Z',
    params: []
  };
  const runtime = createRuntime({ endpoint });

  await assert.rejects(
    runtime.invokeInternal({ method: 'TRACE', path: '/target' }),
    (error) => error.status === 422 && error.code === 'VALIDATION_ERROR'
  );
  await assert.rejects(
    runtime.invokeInternal({ method: 'GET', path: '/target', params: [] }),
    (error) => error.status === 422 && error.code === 'VALIDATION_ERROR'
  );
  await assert.rejects(
    runtime.invokeInternal({
      method: 'GET',
      path: '/target',
      callChain: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    }),
    (error) => error.status === 409 && error.code === 'SCRIPT_API_CALL_DEPTH'
  );
  const allowed = await runtime.invokeInternal({
    method: 'GET',
    path: '/target',
    callChain: ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  });
  assert.equal(allowed, null);
});
