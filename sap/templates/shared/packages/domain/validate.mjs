export function validate(fields, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected object');
  if (Object.keys(value).length !== fields.length) throw Error('Unexpected fields');
  return Object.fromEntries(
    fields.map(({ key, type }) => {
      if (!Object.hasOwn(value, key)) throw Error('Missing field: ' + key);
      const input = value[key];
      if (type === 'integer') {
        if (!Number.isSafeInteger(input) || input < 0 || input > 10000000)
          throw Error('Invalid integer: ' + key);
        return [key, input];
      }
      if (typeof input !== 'string' || !input.trim() || input.length > 2000)
        throw Error('Invalid text: ' + key);
      return [key, input.trim()];
    }),
  );
}
