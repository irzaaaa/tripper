export const documents = 'tripper.documents';

export function parameters() {
  const values = [];
  return {
    values,
    add(value) {
      values.push(value);
      return '$' + values.length;
    },
    json(value) {
      return this.add(JSON.stringify(value)) + '::jsonb';
    },
  };
}

function any(items) {
  return items.length ? '(' + items.join(' OR ') + ')' : 'FALSE';
}

function every(items) {
  return items.length ? '(' + items.join(' AND ') + ')' : 'TRUE';
}

function pathParts(path) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(path)) {
    throw new Error('Unsupported document field.');
  }
  return path.split('.');
}

export function jsonField(path) {
  return 'payload #> \'{' + pathParts(path).join(',') + '}\'';
}

function textField(path) {
  return 'payload #>> \'{' + pathParts(path).join(',') + '}\'';
}

function expression(value, params) {
  if (typeof value === 'string' && value.startsWith('$')) return 'NULLIF(' + jsonField(value.slice(1)) + ", 'null'::jsonb)";
  if (value?.$ifNull) return 'COALESCE(' + value.$ifNull.map(item => expression(item, params)).join(', ') + ')';
  return params.json(value);
}

function regex(field, search, params) {
  const pattern = params.add(search.source);
  const operator = search.ignoreCase ? '~*' : '~';
  if (field === 'activities.name') {
    return "EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(payload -> 'activities', '[]')) AS activity " +
      "WHERE activity ->> 'name' " + operator + ' ' + pattern + ')';
  }
  const source = jsonField(field);
  return any([
    "(jsonb_typeof(" + source + ") = 'string' AND (" + textField(field) + ') ' + operator + ' ' + pattern + ')',
    "EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(" + source + ") = 'array' THEN " +
      source + " ELSE '[]'::jsonb END) AS item WHERE item " + operator + ' ' + pattern + ')',
  ]);
}

const comparison = { $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' };

function equal(field, value, params) {
  if (field === '_id' && value != null) return 'id = ' + params.add(String(value));
  if (value == null) return '(' + textField(field) + ') IS NULL';
  const source = jsonField(field);
  const target = params.json(value);
  return field === 'categories'
    ? any(['(' + source + ') = ' + target, '(' + source + ') @> jsonb_build_array(' + target + ')'])
    : '(' + source + ') = ' + target;
}

function condition(field, value, params) {
  if (value instanceof RegExp) return regex(field, value, params);
  if (!value || typeof value !== 'object' || !Object.keys(value).some(key => key.startsWith('$'))) {
    return equal(field, value, params);
  }
  return every(Object.entries(value).map(([operator, argument]) => {
    if (operator === '$in' || operator === '$nin') {
      const list = any(argument.map(entry => equal(field, entry, params)));
      return operator === '$in' ? list : 'NOT COALESCE(' + list + ', FALSE)';
    }
    if (operator === '$ne') return 'NOT COALESCE(' + equal(field, argument, params) + ', FALSE)';
    if (operator === '$exists') return '(' + jsonField(field) + ') IS ' + (argument ? 'NOT ' : '') + 'NULL';
    if (comparison[operator]) {
      if (field === '_id') return 'id ' + comparison[operator] + ' ' + params.add(String(argument));
      return '(' + jsonField(field) + ') ' + comparison[operator] + ' ' + params.json(argument);
    }
    throw new Error('Unsupported filter operator: ' + operator);
  }));
}

export function predicate(filter, params) {
  return every(Object.entries(filter || {}).map(([field, value]) => {
    if (field === '$or' || field === '$and') {
      const clauses = value.map(item => predicate(item, params));
      return field === '$or' ? any(clauses) : every(clauses);
    }
    if (field === '$expr') {
      const [operator, operands] = Object.entries(value)[0];
      if (!comparison[operator] || operands.length !== 2) throw new Error('Unsupported document expression.');
      return '(' + expression(operands[0], params) + ') ' + comparison[operator] + ' (' + expression(operands[1], params) + ')';
    }
    return condition(field, value, params);
  }));
}

export function scope(collection, filter, params) {
  if (!/^[a-z]+$/.test(collection)) throw new Error('Unknown collection.');
  return "collection = '" + collection + "' AND " + predicate(filter, params);
}

export function sortBy(sort = {}) {
  const fields = Object.entries(sort);
  if (!Object.hasOwn(sort, '_id')) fields.push(['_id', 1]);
  return fields.map(([name, order]) => (name === '_id' ? 'id' : '(' + jsonField(name) + ')') +
    (order < 0 ? ' DESC NULLS LAST' : ' ASC NULLS FIRST')).join(', ');
}
