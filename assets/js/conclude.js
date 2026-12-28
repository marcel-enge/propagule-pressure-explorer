/*
 * What follows from what is known: a small engine for checking conclusions.
 *
 * data/conclusions.json describes small models built from published numbers:
 * constants, parameters (what a paper leaves open, with the range of values
 * that its numbers allow), quantities (formulas) and statements. A combination
 * of parameter values is called a world. The verdict of a statement is derived:
 *
 *   follows       true in every world that the known facts allow, and
 *                 everything it presupposes is given
 *   contradicted  false in every such world
 *   open          true in some worlds and false in others, or it presupposes
 *                 something that the sources do not give  ("not determined")
 *
 * All arithmetic is exact: numbers are fractions of BigInt values. The same
 * engine exists in Python (scripts/conclusion_rules.py); a browser test
 * compares the two through data/conclusions_derived.json.
 *
 * Formulas use numbers, names, + - * /, parentheses and min, max, floor, abs.
 * A claim is one or more comparisons (< <= > >= == !=) joined by 'and' / 'or'.
 * This file has no dependencies and can be reused on its own.
 */

// ---------------------------------------------------------------------------
// Exact fractions
// ---------------------------------------------------------------------------

const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };

export function fraction(numerator, denominator = 1n) {
  let n = BigInt(numerator);
  let d = BigInt(denominator);
  if (d === 0n) throw new Error('division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** '3/8', '-1', '0.25' or a number -> fraction */
export function parseFraction(text) {
  const value = String(text).trim();
  if (value.includes('/')) {
    const [n, d] = value.split('/');
    return fraction(BigInt(n.trim()), BigInt(d.trim()));
  }
  if (value.includes('.')) {
    const [whole, decimals] = value.split('.');
    return fraction(BigInt(whole + decimals), 10n ** BigInt(decimals.length));
  }
  return fraction(BigInt(value));
}

const add = (a, b) => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
const subtract = (a, b) => fraction(a.n * b.d - b.n * a.d, a.d * b.d);
const multiply = (a, b) => fraction(a.n * b.n, a.d * b.d);
const divide = (a, b) => fraction(a.n * b.d, a.d * b.n);
const compare = (a, b) => { const left = a.n * b.d; const right = b.n * a.d; return left < right ? -1 : left > right ? 1 : 0; };
const floor = (a) => fraction(a.n >= 0n || a.n % a.d === 0n ? a.n / a.d : a.n / a.d - 1n);
const least = (...values) => values.reduce((x, y) => (compare(x, y) <= 0 ? x : y));
const greatest = (...values) => values.reduce((x, y) => (compare(x, y) >= 0 ? x : y));

export const fractionText = (a) => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
export const fractionNumber = (a) => Number(a.n) / Number(a.d);
export const sameFraction = (a, b) => compare(a, b) === 0;

const FUNCTIONS = { min: least, max: greatest, floor, abs: (a) => fraction(a.n < 0n ? -a.n : a.n, a.d) };
const COMPARE = {
  '<': (a, b) => compare(a, b) < 0, '<=': (a, b) => compare(a, b) <= 0, '>': (a, b) => compare(a, b) > 0,
  '>=': (a, b) => compare(a, b) >= 0, '==': (a, b) => compare(a, b) === 0, '!=': (a, b) => compare(a, b) !== 0,
};

// ---------------------------------------------------------------------------
// Formulas
// ---------------------------------------------------------------------------

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|[-+*/(),<>]))/y;

function tokens(text) {
  const found = [];
  const source = text.trimEnd();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match) throw new Error(`cannot read '${source.slice(at)}' in '${text}'`);
    found.push(match[1] ?? match[2] ?? match[3]);
  }
  return found;
}

/** Evaluate a formula or a claim. Returns a fraction, or true/false for a claim. */
export function evaluate(text, names = {}) {
  const items = tokens(text);
  let index = 0;
  const peek = () => items[index];
  const take = (expected) => {
    if (index >= items.length || (expected !== undefined && items[index] !== expected)) throw new Error(`unexpected end or token in '${text}'`);
    return items[index++];
  };
  const truth = (value) => (typeof value === 'boolean' ? value : value.n !== 0n);

  function unary() {
    if (peek() === '-') { take(); return subtract(fraction(0n), unary()); }
    const item = take();
    if (item === '(') { const value = conjunction(); take(')'); return value; }
    if (/^\d/.test(item)) return parseFraction(item);
    if (Object.hasOwn(FUNCTIONS, item)) {
      take('(');
      const args = [sum()];
      while (peek() === ',') { take(); args.push(sum()); }
      take(')');
      return FUNCTIONS[item](...args);
    }
    if (!Object.hasOwn(names, item)) throw new Error(`unknown name '${item}' in '${text}'`);
    return names[item];
  }
  function product() {
    let value = unary();
    while (peek() === '*' || peek() === '/') value = take() === '*' ? multiply(value, unary()) : divide(value, unary());
    return value;
  }
  function sum() {
    let value = product();
    while (peek() === '+' || peek() === '-') value = take() === '+' ? add(value, product()) : subtract(value, product());
    return value;
  }
  function comparison() {
    const left = sum();
    return Object.hasOwn(COMPARE, peek() ?? '') ? COMPARE[take()](left, sum()) : left;
  }
  function conjunction() {
    let value = comparison();
    while (peek() === 'and') { take(); const other = comparison(); value = truth(value) && truth(other); }
    return value;
  }
  let value = conjunction();
  while (peek() === 'or') { take(); const other = conjunction(); value = truth(value) || truth(other); }
  if (index < items.length) throw new Error(`unexpected '${peek()}' in '${text}'`);
  return value;
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

/** Every value a parameter can take, as fractions. */
export function parameterValues(parameter) {
  const low = parseFraction(parameter.min);
  const high = parseFraction(parameter.max);
  const step = parseFraction(parameter.step ?? 1);
  const values = [];
  for (let value = low; compare(value, high) <= 0; value = add(value, step)) values.push(value);
  return values;
}

/** Constants, the given parameter values and every quantity, in the order of the file. */
export function namesIn(model, values) {
  const names = {};
  for (const [name, text] of Object.entries(model.constants ?? {})) names[name] = evaluate(String(text), {});
  Object.assign(names, values);
  for (const quantity of model.quantities) names[quantity.id] = evaluate(quantity.expr, names);
  return names;
}

/** Every combination of parameter values that the constraints and the active assumptions allow. */
export function worlds(model, active = []) {
  const constraints = [...(model.constraints ?? [])];
  for (const assumption of model.assumptions ?? []) if (active.includes(assumption.id)) constraints.push(...(assumption.constraint ?? []));
  let combinations = [{}];
  for (const parameter of model.parameters) {
    combinations = combinations.flatMap((partial) => parameterValues(parameter).map((value) => ({ ...partial, [parameter.id]: value })));
  }
  return combinations.map((values) => namesIn(model, values)).filter((names) => constraints.every((text) => evaluate(text, names) === true));
}

/** The verdict of one statement and the reason for it. */
export function verdict(model, statement, active = []) {
  const granted = new Set((model.assumptions ?? []).filter((assumption) => active.includes(assumption.id)).flatMap((assumption) => assumption.grants ?? []));
  const premises = Object.fromEntries((model.premises ?? []).map((premise) => [premise.id, premise]));
  const missing = (statement.premises ?? []).map((id) => premises[id]).filter((premise) => premise.status !== 'given' && !granted.has(premise.id));
  if (missing.length) return { verdict: 'open', reason: `It presupposes something that the sources do not give: ${missing[0].text}`, missing };
  if (statement.claim === null || statement.claim === undefined) return { verdict: 'follows', reason: 'Everything it presupposes is given.', missing: [] };
  const allowed = worlds(model, active);
  if (!allowed.length) return { verdict: 'open', reason: 'No world fits the chosen assumptions together with the published numbers.', missing: [] };
  const truths = allowed.map((names) => evaluate(statement.claim, names) === true);
  const yes = truths.filter(Boolean).length;
  const many = allowed.length > 1;
  if (yes === truths.length) return { verdict: 'follows', reason: many ? `True in each of the ${allowed.length} possibilities that the known numbers allow.` : 'True for the known numbers.', missing: [] };
  if (yes === 0) return { verdict: 'contradicted', reason: many ? `False in each of the ${allowed.length} possibilities that the known numbers allow.` : 'False for the known numbers.', missing: [] };
  return { verdict: 'open', reason: `True in ${yes} and false in ${truths.length - yes} of the ${truths.length} possibilities that the known numbers allow.`, missing: [] };
}

/** Whether a claim is true for one particular setting of the parameters (used to show what the sliders currently say). */
export function holdsAt(model, statement, values) {
  if (statement.claim === null || statement.claim === undefined) return null;
  return evaluate(statement.claim, namesIn(model, values)) === true;
}

export function assumptionSets(model) {
  const ids = (model.assumptions ?? []).map((assumption) => assumption.id);
  const sets = [[]];
  for (let size = 1; size <= ids.length; size += 1) {
    const pick = (start, chosen) => {
      if (chosen.length === size) { sets.push(chosen); return; }
      for (let i = start; i < ids.length; i += 1) pick(i + 1, [...chosen, ids[i]]);
    };
    pick(0, []);
  }
  return sets;
}

/** Everything the engine derives, in the form of data/conclusions_derived.json. */
export function derive(data) {
  const models = {};
  for (const model of data.models) {
    const entry = { worlds: {}, verdicts: {}, ranges: {} };
    for (const active of assumptionSets(model)) {
      const key = active.join('+') || 'none';
      const allowed = worlds(model, active);
      entry.worlds[key] = allowed.length;
      entry.verdicts[key] = Object.fromEntries(model.statements.map((statement) => [statement.id, verdict(model, statement, active).verdict]));
      entry.ranges[key] = allowed.length
        ? Object.fromEntries(model.quantities.map((quantity) => [quantity.id,
          [fractionText(least(...allowed.map((names) => names[quantity.id]))), fractionText(greatest(...allowed.map((names) => names[quantity.id])))]]))
        : {};
    }
    models[model.id] = entry;
  }
  return models;
}
