import { isDeepStrictEqual } from 'node:util';
import { postgresPool, transaction, useSupabase } from './postgres.js';
import { documents, jsonField, parameters, scope, sortBy } from './sql.js';

const models = new Map();
const serialized = doc => doc.toObject({ flattenMaps: true, depopulate: true });
const get = (row, key) => key.split('.').reduce((value, part) => value?.[part], row);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function selection(model, requested) {
  const tokens = (requested || '').split(/\s+/).filter(Boolean);
  const fields = tokens.filter(key => !/^[-+]/.test(key));
  const included = new Set(tokens.filter(key => key.startsWith('+')).map(key => key.slice(1)));
  const excluded = new Set(tokens.filter(key => key.startsWith('-')).map(key => key.slice(1)));
  model.schema.eachPath((name, type) => {
    if (type.options.select === false && !included.has(name) && !fields.includes(name)) excluded.add(name);
  });
  return { fields, included, excluded };
}

function project(row, model, requested) {
  const { fields, included, excluded } = selection(model, requested);
  const keys = fields.length ? [...new Set(['_id', ...fields, ...included])] : Object.keys(row);
  return Object.fromEntries(keys.filter(key => !excluded.has(key) && Object.hasOwn(row, key)).map(key => [key, row[key]]));
}

function dateFields(row, schema) {
  schema.eachPath((name, type) => {
    const value = row[name];
    if (type.instance === 'Date' && typeof value === 'string') row[name] = new Date(value);
    if (type.schema && Array.isArray(value)) value.forEach(item => dateFields(item, type.schema));
    else if (type.schema && value && typeof value === 'object') dateFields(value, type.schema);
  });
  return row;
}

async function insert(client, model, row, ignoreExisting = false) {
  const action = ignoreExisting ? ' ON CONFLICT (collection, id) DO NOTHING' : '';
  await client.query('INSERT INTO ' + documents + ' (collection, id, payload) VALUES ($1, $2, $3::jsonb)' + action,
    [model.collection.name, String(row._id), JSON.stringify(row)]);
}

function applyUpdate(row, patch, isNew) {
  const fields = Object.keys(patch);
  if (!fields.some(key => key.startsWith('$'))) return { ...row, ...patch };
  const next = { ...row };
  for (const [operator, operations] of Object.entries(patch)) {
    for (const [key, value] of Object.entries(operations)) {
      if (key.includes('.') || key === '_id') throw new Error('Unsupported update path.');
      if (operator === '$set' || (operator === '$setOnInsert' && isNew)) next[key] = value;
      else if (operator === '$unset') delete next[key];
      else if (operator === '$inc') next[key] = (next[key] ?? 0) + value;
      else if (operator === '$max') next[key] = next[key] === undefined ? value : Math.max(next[key], value);
      else if (operator === '$push') next[key] = [...(next[key] || []), value];
      else if (operator === '$addToSet' && !(next[key] || []).some(item => same(item, value))) next[key] = [...(next[key] || []), value];
      else if (operator === '$pull') next[key] = (next[key] || []).filter(item => !same(item, value));
      else if (!['$addToSet', '$setOnInsert'].includes(operator)) throw new Error('Unsupported document update: ' + operator);
    }
  }
  return next;
}

async function writeOne(client, query) {
  const { model, filter, verb, update, options } = query;
  const name = model.collection.name;
  if (options.upsert) {
    // Serialize the absent-row check with competing upserts in this collection.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['tripper:' + name]);
  }
  const params = parameters();
  const where = scope(name, filter, params);
  const { rows } = await client.query('SELECT payload FROM ' + documents + ' WHERE ' + where +
    ' ORDER BY ' + sortBy(query.order) + ' LIMIT 1 FOR UPDATE', params.values);
  const current = rows[0]?.payload;
  if (verb === 'delete' || verb === 'findAndDelete') {
    if (current) await client.query('DELETE FROM ' + documents + ' WHERE collection = $1 AND id = $2', [name, current._id]);
    return verb === 'delete' ? { deletedCount: Number(Boolean(current)) } : current;
  }
  if (!current && !options.upsert) {
    return verb === 'update' ? { matchedCount: 0, modifiedCount: 0 } : null;
  }
  const queryFields = current ? {} : Object.fromEntries(Object.entries(filter).filter(([key, value]) =>
    !key.startsWith('$') && !key.includes('.') && !Object.keys(value || {}).some(item => item.startsWith('$'))));
  const next = applyUpdate(current || queryFields, update, !current);
  if (model.schema.options.timestamps && options.timestamps !== false) {
    next.createdAt ??= new Date();
    next.updatedAt = new Date();
  }
  const candidate = new model(next);
  if (!current || options.runValidators) await candidate.validate();
  const row = serialized(candidate);
  const changed = !current || !isDeepStrictEqual(current, JSON.parse(JSON.stringify(row)));
  if (current && changed) {
    await client.query('UPDATE ' + documents + ' SET payload = $3::jsonb WHERE collection = $1 AND id = $2',
      [name, current._id, JSON.stringify(row)]);
  } else if (!current) {
    await insert(client, model, row);
  }
  if (verb === 'update') return { matchedCount: Number(Boolean(current)), modifiedCount: Number(Boolean(current) && changed), upsertedId: current ? null : row._id };
  return options.new ? row : current;
}

async function populateReferences(rows, model, populates) {
  for (const { paths, fields } of populates) {
    const referencedNames = paths.split(/\s+/);
    const byModel = Map.groupBy(referencedNames, path => model.schema.path(path)?.options.ref);
    for (const [refName, refPaths] of byModel) {
      const ref = models.get(refName);
      if (!ref) throw new Error('Unknown document reference.');
      const ids = [...new Set(rows.flatMap(row => refPaths.map(path => row[path]).filter(Boolean)))];
      const values = await new PostgresQuery(ref, 'find', { _id: { $in: ids } }).select(fields).lean();
      const references = new Map(values.map(row => [row._id, row]));
      for (const row of rows) {
        for (const path of refPaths) if (Object.hasOwn(row, path)) row[path] = references.get(row[path]) || null;
      }
    }
  }
}

class PostgresQuery {
  order = undefined;
  take = undefined;
  offset = undefined;
  isLean = false;
  projection = undefined;
  populates = [];

  constructor(model, verb, filter, update, options = {}) {
    Object.assign(this, { model, verb, filter, update, options });
  }

  lean() { this.isLean = true; return this; }
  select(fields) { this.projection = fields; return this; }
  sort(order) { this.order = order; return this; }
  limit(take) { this.take = take; return this; }
  skip(offset) { this.offset = offset; return this; }
  populate(paths, fields) { this.populates.push({ paths, fields }); return this; }

  async format(raw) {
    const many = Array.isArray(raw);
    const entries = many ? raw : raw ? [raw] : [];
    const rows = entries.map(row => dateFields(project(row, this.model, this.projection), this.model.schema));
    if (this.populates.length) await populateReferences(rows, this.model, this.populates);
    if (this.isLean) return many ? rows : rows[0] || null;
    const selectionOptions = selection(this.model, this.projection);
    const projection = selectionOptions.fields.length
      ? Object.fromEntries(selectionOptions.fields.map(field => [field, 1]))
      : Object.fromEntries([...selectionOptions.excluded].map(field => [field, 0]));
    const hydrated = rows.map(row => this.model.hydrate(row, projection));
    return many ? hydrated : hydrated[0] || null;
  }

  async exec() {
    if (['update', 'findAndUpdate', 'delete', 'findAndDelete'].includes(this.verb)) {
      const result = await transaction(client => writeOne(client, this));
      return this.verb.startsWith('find') ? this.format(result) : result;
    }
    const params = parameters();
    const where = scope(this.model.collection.name, this.filter, params);
    const single = ['findOne', 'exists'].includes(this.verb);
    const size = single ? 1 : this.take;
    const limit = size === undefined ? '' : ' LIMIT ' + params.add(size);
    const offset = this.offset === undefined ? '' : ' OFFSET ' + params.add(this.offset);
    const select = this.verb === 'count' ? 'count(*)::int AS total' : 'payload';
    const order = this.verb === 'count' ? '' : ' ORDER BY ' + sortBy(this.order);
    const { rows } = await postgresPool().query('SELECT ' + select + ' FROM ' + documents + ' WHERE ' + where +
      order + limit + offset, params.values);
    if (this.verb === 'count') return rows[0].total;
    if (this.verb === 'exists') return rows[0]?.payload ? { _id: rows[0].payload._id } : null;
    return this.format(single ? rows[0]?.payload : rows.map(row => row.payload));
  }

  then(resolve, reject) { return this.exec().then(resolve, reject); }
  catch(reject) { return this.exec().catch(reject); }

  async *cursor() {
    const params = parameters();
    const where = scope(this.model.collection.name, this.filter, params);
    // Iterate by primary key, which also keeps pagination stable when rows are deleted.
    let after = '';
    const statement = 'SELECT payload, id FROM ' + documents + ' WHERE ' + where + ' AND id > ' +
      '$' + (params.values.length + 1) + ' ORDER BY id LIMIT 200';
    while (true) {
      const { rows } = await postgresPool().query(statement, [...params.values, after]);
      yield* await this.format(rows.map(row => row.payload));
      if (rows.length < 200) return;
      after = rows.at(-1).id;
    }
  }
}

async function distinct(model, path, filter) {
  const params = parameters();
  const field = jsonField(path);
  const where = scope(model.collection.name, filter, params);
  const { rows } = await postgresPool().query('SELECT DISTINCT (' + field + ') AS value FROM ' + documents +
    ' WHERE ' + where + ' AND (' + field + ') IS NOT NULL', params.values);
  return rows.map(row => row.value);
}

async function aggregate(model, stages) {
  const [match, group] = stages;
  if (stages.length !== 2 || !match.$match || !group.$group?.average?.$avg || group.$group?.count?.$sum !== 1) {
    throw new Error('Unsupported document aggregation.');
  }
  const params = parameters();
  const key = '(' + jsonField(group.$group._id.slice(1)) + ')';
  const amount = '(' + jsonField(group.$group.average.$avg.slice(1)) + ')::numeric';
  const where = scope(model.collection.name, match.$match, params);
  const { rows } = await postgresPool().query('SELECT ' + key + ' AS _id, avg(' + amount + ')::float AS average, ' +
    'count(*)::int AS count FROM ' + documents + ' WHERE ' + where + ' GROUP BY ' + key, params.values);
  return rows;
}

function postgresMethods(model) {
  const query = (verb, filter, update, options) => new PostgresQuery(model, verb, filter, update, options);
  return {
    find: filter => query('find', filter),
    findOne: filter => query('findOne', filter),
    findById: id => query('findOne', { _id: id }),
    exists: filter => query('exists', filter),
    countDocuments: filter => query('count', filter),
    updateOne: (filter, update, options) => query('update', filter, update, options),
    findOneAndUpdate: (filter, update, options) => query('findAndUpdate', filter, update, options),
    findByIdAndUpdate: (id, update, options) => query('findAndUpdate', { _id: id }, update, options),
    deleteOne: filter => query('delete', filter),
    findOneAndDelete: filter => query('findAndDelete', filter),
    findByIdAndDelete: id => query('findAndDelete', { _id: id }),
    aggregate: stages => aggregate(model, stages),
    distinct: (path, filter) => distinct(model, path, filter),
    async create(row) {
      const candidate = new model(row);
      if (model.schema.options.timestamps) {
        candidate.createdAt ??= new Date();
        candidate.updatedAt ??= new Date();
      }
      await candidate.validate();
      await transaction(async client => {
        if (model.modelName === 'Session') {
          await client.query("DELETE FROM " + documents + " WHERE collection = 'sessions' AND (payload #> '{expiresAt}') <= $1::jsonb",
            [JSON.stringify(new Date())]);
        }
        await insert(client, model, serialized(candidate));
      });
      return candidate;
    },
    async bulkWrite(operations) {
      return transaction(async client => {
        for (const operation of operations) {
          const { filter, update, upsert } = operation.updateOne;
          await writeOne(client, query('update', filter, update, { upsert }));
        }
      });
    },
    async init() {},
  };
}

export function repository(model) {
  models.set(model.modelName, model);
  const methods = postgresMethods(model);
  return new Proxy(model, {
    get(target, property, receiver) {
      if (useSupabase() && Object.hasOwn(methods, property)) return methods[property];
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' && typeof property === 'string' && Object.hasOwn(methods, property)
        ? value.bind(target) : value;
    },
  });
}

export function documentModels() { return [...models.values()]; }

export async function importDocument(client, model, row) {
  await insert(client, model, row, true);
}
