// Accept only ordinary JSON documents and explicitly supported update fields.
function ruleUpdate(body, fields) {
  if (!body || Object.getPrototypeOf(body) !== Object.prototype) return null;
  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => !fields.includes(key))) return null;
  return Object.fromEntries(keys.map((key) => [key, body[key]]));
}

module.exports = { ruleUpdate };
