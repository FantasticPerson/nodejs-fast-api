import test from 'node:test';
import assert from 'node:assert/strict';
import { getDatabaseVersion, getTableInfo, listTables } from '../backend/metadata.js';

test('database version lookup supports MySQL and Oracle', async () => {
  const calls = [];
  const driverManager = {
    async execute(datasource, sql, values, options) {
      calls.push({ datasource, sql, values, options });
      return {
        rows: [{
          VERSION: datasource.type === 'mysql' ? '8.0.36' : '19.3.0.0.0'
        }]
      };
    }
  };

  const mysql = await getDatabaseVersion(driverManager, { type: 'mysql' });
  const oracle = await getDatabaseVersion(driverManager, { type: 'oracle' });

  assert.equal(mysql, '8.0.36');
  assert.equal(oracle, '19.3.0.0.0');
  assert.match(calls[0].sql, /SELECT VERSION\(\) AS version/);
  assert.match(calls[1].sql, /FROM product_component_version/);
  assert.deepEqual(calls[0].values, []);
  assert.equal(calls[0].options.timeoutMs, 10000);
});

test('Oracle listTables reads the current schema when no schema is configured', async () => {
  const calls = [];
  const driverManager = {
    async execute(datasource, sql, values) {
      calls.push({ datasource, sql, values });
      return {
        rows: [
          { NAME: 'USERS', TYPE: 'TABLE', TABLE_COMMENT: '用户表' },
          { NAME: 'ACTIVE_USERS', TYPE: 'VIEW', TABLE_COMMENT: null }
        ]
      };
    }
  };

  const tables = await listTables(
    driverManager,
    { type: 'oracle', username: 'app_user' }
  );

  assert.deepEqual(tables, [
    { name: 'USERS', type: 'TABLE', comment: '用户表' },
    { name: 'ACTIVE_USERS', type: 'VIEW', comment: '' }
  ]);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /FROM user_tables/);
  assert.match(calls[0].sql, /LEFT JOIN user_tab_comments/);
  assert.match(calls[0].sql, /FROM user_views/);
  assert.match(calls[0].sql, /AS table_comment/);
  assert.doesNotMatch(calls[0].sql, /AS comment\b/i);
  assert.doesNotMatch(calls[0].sql, /COALESCE\(comments/i);
  assert.doesNotMatch(calls[0].sql, /all_objects/);
  assert.deepEqual(calls[0].values, []);
});

test('Oracle listTables uses an explicit schema owner', async () => {
  const calls = [];
  const driverManager = {
    async execute(datasource, sql, values) {
      calls.push({ datasource, sql, values });
      return { rows: [{ NAME: 'ORDERS', TYPE: 'TABLE', TABLE_COMMENT: '订单表' }] };
    }
  };

  const tables = await listTables(
    driverManager,
    { type: 'oracle', schema: 'report', username: 'app_user' }
  );

  assert.deepEqual(tables, [{ name: 'ORDERS', type: 'TABLE', comment: '订单表' }]);
  assert.match(calls[0].sql, /FROM all_tables/);
  assert.match(calls[0].sql, /LEFT JOIN all_tab_comments/);
  assert.match(calls[0].sql, /FROM all_views/);
  assert.match(calls[0].sql, /AS table_comment/);
  assert.doesNotMatch(calls[0].sql, /AS comment\b/i);
  assert.doesNotMatch(calls[0].sql, /COALESCE\(comments/i);
  assert.deepEqual(calls[0].values, ['REPORT']);
});

test('Oracle metadata reads the current schema when no schema is configured', async () => {
  const calls = [];
  const driverManager = {
    async execute(datasource, sql, values) {
      calls.push({ datasource, sql, values });
      if (sql.includes("SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA')")) {
        return { rows: [{ SCHEMA: 'app_schema' }] };
      }
      if (sql.includes('product_component_version')) {
        return { rows: [{ VERSION: '12.2.0.1.0' }] };
      }
      if (sql.includes('user_tab_columns')) {
        return {
          rows: [
            {
              NAME: 'EMP_ID',
              DATA_TYPE: 'NUMBER',
              NULLABLE: 'N',
              DEFAULT_VALUE: null,
              POSITION: 1,
              MAX_LENGTH: 22,
              NUMERIC_PRECISION: 10,
              NUMERIC_SCALE: 0,
              IDENTITY_COLUMN: 'YES'
            }
          ]
        };
      }
      return { rows: [{ NAME: 'EMP_ID' }] };
    }
  };

  const table = await getTableInfo(
    driverManager,
    { type: 'oracle', username: 'app_user' },
    'employees'
  );

  assert.equal(table.name, 'EMPLOYEES');
  assert.equal(table.schema, 'app_schema');
  assert.equal(table.columns[0].autoIncrement, true);
  assert.deepEqual(table.primaryKeys, ['EMP_ID']);
  assert.match(calls[2].sql, /FROM user_tab_columns/);
  assert.match(calls[3].sql, /FROM user_constraints/);
  assert.deepEqual(calls[2].values, ['EMPLOYEES']);
  assert.deepEqual(calls[3].values, ['EMPLOYEES']);
});

test('Oracle metadata reads uppercase result keys and primary keys', async () => {
  const calls = [];
  const driverManager = {
    async execute(datasource, sql, values) {
      calls.push({ sql, values });
      if (sql.includes('product_component_version')) {
        return { rows: [{ VERSION: '12.2.0.1.0' }] };
      }
      if (sql.includes('all_tab_columns')) {
        return {
          rows: [
            {
              NAME: 'ID',
              DATA_TYPE: 'NUMBER',
              NULLABLE: 'N',
              DEFAULT_VALUE: null,
              POSITION: 1,
              MAX_LENGTH: 22,
              NUMERIC_PRECISION: 10,
              NUMERIC_SCALE: 0,
              IDENTITY_COLUMN: 'YES'
            },
            {
              NAME: 'DISPLAY_NAME',
              DATA_TYPE: 'VARCHAR2',
              NULLABLE: 'Y',
              DEFAULT_VALUE: null,
              POSITION: 2,
              MAX_LENGTH: 200,
              NUMERIC_PRECISION: null,
              NUMERIC_SCALE: null,
              IDENTITY_COLUMN: 'NO'
            }
          ]
        };
      }
      return { rows: [{ NAME: 'ID' }] };
    }
  };

  const table = await getTableInfo(
    driverManager,
    { type: 'oracle', schema: 'report', username: 'report' },
    'users'
  );

  assert.equal(table.name, 'USERS');
  assert.equal(table.schema, 'REPORT');
  assert.deepEqual(table.primaryKeys, ['ID']);
  assert.equal(table.columns[0].name, 'ID');
  assert.equal(table.columns[0].primaryKey, true);
  assert.equal(table.columns[0].autoIncrement, true);
  assert.equal(table.columns[1].name, 'DISPLAY_NAME');
  assert.equal(table.columns[1].nullable, true);
  assert.deepEqual(calls[1].values, ['REPORT', 'USERS']);
});

test('Oracle 11g metadata avoids the 12c-only identity column', async () => {
  const calls = [];
  const driverManager = {
    async execute(datasource, sql, values) {
      calls.push({ sql, values });
      if (sql.includes('product_component_version')) {
        return { rows: [{ VERSION: '11.2.0.4.0' }] };
      }
      if (sql.includes('all_tab_columns')) {
        return {
          rows: [
            {
              NAME: 'EMP_ID',
              DATA_TYPE: 'NUMBER',
              NULLABLE: 'N',
              DEFAULT_VALUE: null,
              POSITION: 1,
              MAX_LENGTH: 22,
              NUMERIC_PRECISION: 10,
              NUMERIC_SCALE: 0
            }
          ]
        };
      }
      return { rows: [{ NAME: 'EMP_ID' }] };
    }
  };

  const table = await getTableInfo(
    driverManager,
    { type: 'oracle', schema: 'hr', username: 'hr' },
    'employees'
  );

  assert.equal(table.name, 'EMPLOYEES');
  assert.equal(table.columns[0].autoIncrement, false);
  assert.equal(calls.length, 3);
  assert.equal(calls.some((call) => call.sql.includes('identity_column')), false);
  assert.match(calls[0].sql, /product_component_version/);
});
