const TOKEN_NAMES: Record<string, string> = {
  lparen: '"("',
  rparen: '")"',
  comma: 'a comma',
  number: 'a number',
  variable: 'a name',
  operator: 'an operator',
};

/** Plain-English text for a parser/evaluator error on `exprText` (no token names or positions). */
export function friendlyExpressionError(message: string, exprText: string): string {
  const unknown = /^Unknown variable: '([^']+)'$/.exec(message)?.[1];
  if (unknown) {
    const followedByParen = new RegExp(`${unknown}\\s*\\(`).test(exprText);
    return followedByParen
      ? `Unknown function or variable '${unknown}'`
      : `Unknown variable '${unknown}'`;
  }
  const unknownFn = /^Unknown function: '([^']+)'$/.exec(message)?.[1];
  if (unknownFn) return `Unknown function '${unknownFn}'`;

  const expected = /^Expected (\w+) but got (\w+)/.exec(message);
  if (expected) {
    const [, want, got] = expected;
    if (want === 'rparen' && got === 'eof') return 'Missing a closing parenthesis ")".';
    if (want === 'rparen' && got === 'comma') {
      return /\blog\s*\(/.test(exprText)
        ? 'log takes one argument: use log(x), ln(x) or logb(x, b).'
        : 'Too many arguments: this function takes one.';
    }
    if (got === 'eof') return 'The expression is incomplete.';
    return `Expected ${TOKEN_NAMES[want] ?? want} but found ${TOKEN_NAMES[got] ?? got}.`;
  }

  const unexpected = /^Unexpected (?:token|character): '(.*)'/.exec(message);
  if (unexpected) {
    const value = unexpected[1];
    if (value === '') return 'The expression is incomplete.';
    if (value === ')') {
      // `()` with no function name before it is an empty slot, e.g. MathLive's `1/` → `(1/())`.
      if (/(?:^|[^\w\s])\s*\(\s*\)/.test(exprText)) return 'The expression is incomplete.';
      return /\(\s*\)/.test(exprText)
        ? 'Empty parentheses: put something inside them.'
        : 'Unexpected ")": something is missing before it, or it has no matching "(".';
    }
    return `"${value}" is not expected here.`;
  }

  const badNumber = /^Invalid number: '(.*)'$/.exec(message)?.[1];
  if (badNumber !== undefined) return `'${badNumber}' is not a valid number.`;
  return message;
}
