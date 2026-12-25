import { describe, it, expect } from 'vitest';
import { parse } from '../engine/parser';
import { friendlyExpressionError } from './expression-error';

function errorFor(text: string): string {
  try {
    parse(text);
  } catch (err) {
    return friendlyExpressionError((err as Error).message, text);
  }
  throw new Error(`'${text}' parsed`);
}

describe('friendlyExpressionError', () => {
  it.each([
    ['2*', 'The expression is incomplete.'],
    ['x^', 'The expression is incomplete.'],
    ['sqrt(x', 'Missing a closing parenthesis ")".'],
    ['log(x,2)', 'log takes one argument: use log(x), ln(x) or logb(x, b).'],
    ['sin()', 'Empty parentheses: put something inside them.'],
    ['(1/())', 'The expression is incomplete.'],
    ['(()/2)', 'The expression is incomplete.'],
  ])('%s', (text, expected) => {
    expect(errorFor(text)).toBe(expected);
  });

  it('never shows token names or positions', () => {
    for (const text of ['2*', 'sqrt(x', 'log(x,2)', 'sin()', 'x)', '(x', '1..2', 'x $ 2', '*x']) {
      const msg = errorFor(text);
      expect(msg).not.toMatch(/rparen|lparen|eof|comma \(|position \d/);
    }
  });

  it('keeps the unknown-name messages', () => {
    expect(friendlyExpressionError("Unknown variable: 'sni'", 'sni(x)')).toBe(
      "Unknown function or variable 'sni'",
    );
    expect(friendlyExpressionError("Unknown variable: 'q'", 'q+1')).toBe("Unknown variable 'q'");
  });
});
