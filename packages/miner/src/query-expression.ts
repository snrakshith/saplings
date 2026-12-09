import { reject } from './validation.js';

type Node =
  | { kind: 'number'; value: number }
  | { kind: 'series'; index: number }
  | { kind: 'operator'; operator: string; left: Node; right: Node };
/** A bounded arithmetic grammar over already privacy-checked aggregates; no eval, SQL or raw properties. */
export function compileExpression(input: unknown, count: number) {
  if (typeof input !== 'string' || !input.trim() || input.length > 120)
    return reject('Invalid aggregate expression.');
  const source = input.replace(/\s/g, '');
  const tokens = source.match(/\d+(?:\.\d+)?|[A-E]|[()+*/-]/g) ?? [];
  if (tokens.join('') !== source || tokens.length > 40)
    return reject('Invalid aggregate expression.');
  let position = 0;
  let references = 0;
  const precedence = (token: string | undefined) =>
    token === '+' || token === '-' ? 1 : token === '*' || token === '/' ? 2 : 0;
  function parse(minimum: number, depth: number): Node {
    if (depth > 10) return reject('Aggregate expression nesting limit exceeded.');
    const token = tokens[position++];
    let left: Node;
    if (token === '(') {
      left = parse(1, depth + 1);
      if (tokens[position++] !== ')') return reject('Unbalanced aggregate expression.');
    } else if (token && /^[A-E]$/.test(token)) {
      const index = token.charCodeAt(0) - 65;
      if (index >= count) return reject('Expression references a missing series.');
      references++;
      left = { kind: 'series', index };
    } else if (token && /^\d+(?:\.\d+)?$/.test(token) && Number(token) <= 1000000)
      left = { kind: 'number', value: Number(token) };
    else return reject('Invalid aggregate expression operand.');
    while (precedence(tokens[position]) >= minimum) {
      const operator = tokens[position++];
      left = {
        kind: 'operator',
        operator,
        left,
        right: parse(precedence(operator) + 1, depth + 1),
      };
    }
    return left;
  }
  const root = parse(1, 0);
  if (position !== tokens.length || !references)
    return reject('Aggregate expression must reference a series.');
  function calculate(node: Node, values: number[]): number | null {
    if (node.kind === 'number') return node.value;
    if (node.kind === 'series') return values[node.index];
    const a = calculate(node.left, values),
      b = calculate(node.right, values);
    if (a === null || b === null || (node.operator === '/' && b === 0)) return null;
    const result =
      node.operator === '+'
        ? a + b
        : node.operator === '-'
          ? a - b
          : node.operator === '*'
            ? a * b
            : a / b;
    return Number.isFinite(result) ? result : null;
  }
  return (values: number[]) => calculate(root, values);
}
