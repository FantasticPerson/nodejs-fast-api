import test from 'node:test';
import assert from 'node:assert/strict';

test('workspace helpers build editors, groups and curl examples without a browser runtime', async () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  globalThis.location = { origin: 'http://localhost:3000' };

  const store = await import('../frontend/src/store.js');
  const ui = await import('../frontend/src/lib/ui.js');

  store.state.datasources = [{
    id: 'ds_1',
    name: '主库',
    type: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    database: 'demo',
    serviceName: '',
    schema: '',
    username: 'root',
    hasPassword: true,
    readOnly: true,
    endpointCount: 1,
    updatedAt: new Date().toISOString()
  }];
  const endpoint = {
    id: 'api_1',
    name: '用户列表',
    method: 'GET',
    path: '/users/:id',
    datasourceId: 'ds_1',
    sql: 'SELECT * FROM users',
    description: '列表',
    group: '用户',
    enabled: true,
    allowRawSql: false,
    params: [
      { name: 'id', in: 'path', type: 'string', required: true, defaultValue: '', description: '' },
      { name: 'page', in: 'query', type: 'number', required: false, defaultValue: null, description: '' }
    ],
    pagination: { enabled: true, maxPageSize: 100 },
    responseMode: 'wrap',
    callCount: 3,
    lastCalledAt: new Date().toISOString()
  };

  const blank = store.createBlankEditor();
  assert.equal(blank.engine, 'sql');
  assert.equal(blank.datasourceId, 'ds_1');
  assert.equal(blank.params[0].name, 'id');

  const cloned = store.cloneEditor(endpoint);
  assert.equal(cloned.engine, 'sql');
  assert.equal(cloned.params.length, 2);
  assert.ok(JSON.parse(cloned.testValues).id);

  const groups = store.collectEndpointGroups([endpoint, { ...endpoint, id: 'api_2', group: '' }]);
  assert.deepEqual(groups.map((group) => group.name), ['', '用户']);
  assert.equal(groups[0].count, 1);

  assert.equal(store.endpointSearchText(endpoint, store.state.datasources).includes('用户列表'), true);
  assert.equal(ui.datasourceName('ds_1', store.state.datasources), '主库');
  assert.equal(ui.slugify('user_table'), 'user-table');

  const curl = ui.buildCurl(endpoint, '/openapi');
  assert.match(curl, /^curl -X GET 'http:\/\/localhost:3000\/openapi\/users\/1/);
  assert.match(curl, /page=1/);
  assert.match(curl, /pageSize=20/);
  assert.match(ui.methodClass('POST'), /method-post/);
});
