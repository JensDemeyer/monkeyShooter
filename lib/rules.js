'use strict';

/**
 * Een regel-schema beschrijft wat de admin per game kan aanpassen. Dezelfde definitie stuurt
 * de admin-UI (wordt naar de clients gestuurd) en de validatie op de server.
 *
 *  { key, group, label, icon, hint, type: 'range', min, max, step, unit, zero?, default }
 *  { key, ..., type: 'select', options: [{ v, label }], default }
 *  { key, ..., type: 'toggle', default }
 *  { key, ..., type: 'multi', options: [{ v, label, icon }] }   (standaard: alles aan)
 */

function defaults(schema) {
  const rules = {};
  for (const r of schema) rules[r.key] = r.type === 'multi' ? r.options.map((o) => o.v) : r.default;
  return rules;
}

function clean(rule, value, current) {
  switch (rule.type) {
    case 'range': {
      const n = Number(value);
      if (!Number.isFinite(n)) return current;
      const step = rule.step || 1;
      const snapped = Math.round((n - rule.min) / step) * step + rule.min;
      return Math.min(rule.max, Math.max(rule.min, Math.round(snapped * 1000) / 1000));
    }
    case 'select':
      return rule.options.some((o) => o.v === value) ? value : current;
    case 'toggle':
      return typeof value === 'boolean' ? value : current;
    case 'multi': {
      if (!Array.isArray(value)) return current;
      const ok = new Set(rule.options.map((o) => o.v));
      return rule.options.map((o) => o.v).filter((v) => value.includes(v) && ok.has(v));
    }
    default:
      return current;
  }
}

// Past een (onbetrouwbare) patch van de client toe en geeft terug welke regels echt veranderd zijn.
function applyRules(schema, rules, patch) {
  const changed = [];
  if (!patch || typeof patch !== 'object') return changed;
  for (const rule of schema) {
    if (!Object.prototype.hasOwnProperty.call(patch, rule.key)) continue;
    const before = rules[rule.key];
    const after = clean(rule, patch[rule.key], before);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      rules[rule.key] = after;
      changed.push(rule.key);
    }
  }
  return changed;
}

module.exports = { defaults, applyRules };
