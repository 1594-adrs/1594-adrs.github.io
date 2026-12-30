import { describe, it, expect, afterEach } from 'vitest';
import {
  parse,
  clearAstCache,
  ParseError,
  MAX_EXPR_LENGTH,
  lowercaseExponentWarning,
} from './parser';
import { evaluate } from './evaluator';

afterEach(() => {
  clearAstCache();
});

describe('parser', () => {
  it('should parse a number', () => {
    const ast = parse('42');
    expect(ast.type).toBe('NumberLiteral');
    expect(evaluate(ast, {})).toBe(42);
  });

  it('should parse a decimal number', () => {
    const ast = parse('3.14');
    expect(evaluate(ast, {})).toBeCloseTo(3.14);
  });

  it('should parse a negative number', () => {
    const ast = parse('-5');
    expect(evaluate(ast, {})).toBe(-5);
  });

  it('should parse variable x', () => {
    const ast = parse('x');
    expect(ast.type).toBe('Variable');
    expect(evaluate(ast, { x: 7 })).toBe(7);
  });

  it('should parse constant e', () => {
    const ast = parse('e');
    expect(evaluate(ast, {})).toBeCloseTo(Math.E);
  });

  it('should parse constant pi', () => {
    const ast = parse('pi');
    expect(evaluate(ast, {})).toBeCloseTo(Math.PI);
  });

  it('should parse addition', () => {
    const ast = parse('2 + 3');
    expect(evaluate(ast, {})).toBe(5);
  });

  it('should parse subtraction', () => {
    const ast = parse('10 - 4');
    expect(evaluate(ast, {})).toBe(6);
  });

  it('should parse multiplication', () => {
    const ast = parse('3 * 7');
    expect(evaluate(ast, {})).toBe(21);
  });

  it('should parse division', () => {
    const ast = parse('15 / 3');
    expect(evaluate(ast, {})).toBe(5);
  });

  it('should parse power', () => {
    const ast = parse('2 ^ 3');
    expect(evaluate(ast, {})).toBe(8);
  });

  it('should respect operator precedence', () => {
    const ast = parse('2 + 3 * 4');
    expect(evaluate(ast, {})).toBe(14);
  });

  it('should parse parenthesized expression', () => {
    const ast = parse('(2 + 3) * 4');
    expect(evaluate(ast, {})).toBe(20);
  });

  it('should parse sin function', () => {
    const ast = parse('sin(0)');
    expect(evaluate(ast, {})).toBeCloseTo(0);
  });

  it('should parse cos function', () => {
    const ast = parse('cos(0)');
    expect(evaluate(ast, {})).toBeCloseTo(1);
  });

  it('should parse sqrt function', () => {
    const ast = parse('sqrt(9)');
    expect(evaluate(ast, {})).toBeCloseTo(3);
  });

  it('should parse ln function', () => {
    const ast = parse('ln(1)');
    expect(evaluate(ast, {})).toBeCloseTo(0);
  });

  it('should parse nested function: sin(x^2)', () => {
    const ast = parse('sin(x ^ 2)');
    expect(evaluate(ast, { x: 0 })).toBeCloseTo(0);
  });

  it('should parse expression: e^(-x)', () => {
    const ast = parse('e ^ (-x)');
    expect(evaluate(ast, { x: 0 })).toBeCloseTo(1);
  });

  it('should parse complex expression: sin(x) * e^(-x/5)', () => {
    const ast = parse('sin(x) * e ^ (-x / 5)');
    expect(evaluate(ast, { x: 0 })).toBeCloseTo(0);
  });

  it('should throw on unclosed parenthesis', () => {
    expect(() => parse('sin(')).toThrow();
  });

  it('should parse x ++ 1 as x + (+1)', () => {
    const ast = parse('x ++ 1');
    expect(evaluate(ast, { x: 5 })).toBe(6);
  });

  it('should parse x * 2 as multiplication', () => {
    const ast = parse('x * 2');
    expect(evaluate(ast, { x: 5 })).toBe(10);
  });

  it('should parse expression with spaces', () => {
    const ast = parse('  2  +  3  ');
    expect(evaluate(ast, {})).toBe(5);
  });

  it('should cache AST for the same expression', () => {
    const first = parse('sin(x)');
    const second = parse('sin(x)');
    expect(first).toBe(second);
  });

  it('should return different ASTs for different expressions', () => {
    const a = parse('sin(x)');
    const b = parse('cos(x)');
    expect(a).not.toBe(b);
  });

  describe('new functions', () => {
    it('should parse sec(x)', () => {
      const ast = parse('sec(x)');
      expect(ast.type).toBe('FunctionCall');
    });

    it('should parse asin(x)', () => {
      const ast = parse('asin(x)');
      expect(ast.type).toBe('FunctionCall');
    });

    it('should parse sinh(x)', () => {
      const ast = parse('sinh(x)');
      expect(ast.type).toBe('FunctionCall');
    });

    it('should parse floor(x)', () => {
      const ast = parse('floor(x)');
      expect(ast.type).toBe('FunctionCall');
    });

    it('should parse min(x, 1)', () => {
      const ast = parse('min(x, 1)');
      expect(ast.type).toBe('FunctionCallMultiArg');
    });

    it('should parse max(x, 0)', () => {
      const ast = parse('max(x, 0)');
      expect(ast.type).toBe('FunctionCallMultiArg');
    });

    it('should parse mod(x, 2)', () => {
      const ast = parse('mod(x, 2)');
      expect(ast.type).toBe('FunctionCallMultiArg');
    });
  });

  describe('error cases', () => {
    it('empty expression should throw', () => {
      expect(() => parse('')).toThrow();
    });

    it('whitespace-only expression should throw', () => {
      expect(() => parse('   ')).toThrow();
    });

    it('invalid character @ should throw', () => {
      expect(() => parse('3 @ 2')).toThrow();
    });

    it('invalid character $ should throw', () => {
      expect(() => parse('$')).toThrow();
    });

    it('trailing tokens should throw', () => {
      expect(() => parse('1 2')).toThrow();
    });

    it('trailing operator should throw', () => {
      expect(() => parse('1 +')).toThrow();
    });
  });

  describe('unknown functions treated as variables', () => {
    it('foo(x) should parse as foo * x with implicit multiplication', () => {
      const ast = parse('foo(x)');
      expect(evaluate(ast, { foo: 3, x: 4 })).toBe(12);
    });

    it('unknown identifier alone is parsed as variable', () => {
      const ast = parse('bar');
      expect(ast.type).toBe('Variable');
    });
  });

  describe('valid expressions', () => {
    it('number literal', () => {
      const ast = parse('42');
      expect(ast.type).toBe('NumberLiteral');
      expect(evaluate(ast, {})).toBe(42);
    });

    it('variable', () => {
      const ast = parse('x');
      expect(ast.type).toBe('Variable');
      expect(evaluate(ast, { x: 7 })).toBe(7);
    });

    it('binary addition', () => {
      const ast = parse('1+2');
      expect(ast.type).toBe('BinaryOp');
      expect(evaluate(ast, {})).toBe(3);
    });

    it('binary multiplication', () => {
      const ast = parse('3*4');
      expect(ast.type).toBe('BinaryOp');
      expect(evaluate(ast, {})).toBe(12);
    });

    it('function call', () => {
      const ast = parse('sin(x)');
      expect(ast.type).toBe('FunctionCall');
      expect(evaluate(ast, { x: 0 })).toBeCloseTo(0);
    });
  });

  describe('nested functions', () => {
    it('sin(cos(x))', () => {
      const ast = parse('sin(cos(x))');
      expect(ast.type).toBe('FunctionCall');
      expect(evaluate(ast, { x: 0 })).toBeCloseTo(Math.sin(1), 10);
    });

    it('sqrt(abs(-5))', () => {
      const ast = parse('sqrt(abs(-5))');
      expect(evaluate(ast, {})).toBeCloseTo(Math.sqrt(5), 10);
    });

    it('ln(exp(1))', () => {
      const ast = parse('ln(exp(1))');
      expect(evaluate(ast, {})).toBeCloseTo(1, 10);
    });
  });

  describe('multi-arg functions', () => {
    it('min(1,2) should return 1', () => {
      const ast = parse('min(1,2)');
      expect(ast.type).toBe('FunctionCallMultiArg');
      expect(evaluate(ast, {})).toBe(1);
    });

    it('max(3,4) should return 4', () => {
      const ast = parse('max(3,4)');
      expect(ast.type).toBe('FunctionCallMultiArg');
      expect(evaluate(ast, {})).toBe(4);
    });

    it('min(5,2,8) should return 2', () => {
      const ast = parse('min(5,2,8)');
      expect(ast.type).toBe('FunctionCallMultiArg');
      expect(evaluate(ast, {})).toBe(2);
    });

    it('max(1,9,3) should return 9', () => {
      const ast = parse('max(1,9,3)');
      expect(ast.type).toBe('FunctionCallMultiArg');
      expect(evaluate(ast, {})).toBe(9);
    });
  });

  describe('implicit multiplication', () => {
    it('2x should parse as 2*x', () => {
      const ast = parse('2x');
      expect(evaluate(ast, { x: 5 })).toBe(10);
    });

    it('x(x+1) should parse as x*(x+1)', () => {
      const ast = parse('x(x+1)');
      expect(evaluate(ast, { x: 3 })).toBe(12);
    });

    it('(2)(3) should parse as (2)*(3)', () => {
      const ast = parse('(2)(3)');
      expect(evaluate(ast, {})).toBe(6);
    });

    it('2sin(x) should parse as 2*sin(x)', () => {
      const ast = parse('2sin(x)');
      expect(evaluate(ast, { x: 0 })).toBeCloseTo(0);
      expect(evaluate(ast, { x: Math.PI / 2 })).toBeCloseTo(2);
    });

    it('x pi should parse as x*pi', () => {
      const ast = parse('x pi');
      expect(evaluate(ast, { x: 2 })).toBeCloseTo(2 * Math.PI);
    });

    it('2^x should NOT insert implicit multiply', () => {
      const ast = parse('2^x');
      expect(evaluate(ast, { x: 3 })).toBe(8);
    });
  });

  describe('implicit multiplication of concatenated single-letter variables', () => {
    it('xy should parse as x*y', () => {
      const ast = parse('xy');
      expect(evaluate(ast, { x: 3, y: 4 })).toBe(12);
    });

    it('2xy should parse as 2*x*y', () => {
      const ast = parse('2xy');
      expect(evaluate(ast, { x: 3, y: 4 })).toBe(24);
    });

    it('xt should parse as x*t (both single-letter variables)', () => {
      const ast = parse('xt');
      expect(evaluate(ast, { x: 5, t: 2 })).toBe(10);
    });

    it('yx should parse as y*x', () => {
      const ast = parse('yx');
      expect(evaluate(ast, { x: 3, y: 4 })).toBe(12);
    });

    it('xy(3) should parse as x*y*(3)', () => {
      const ast = parse('xy(3)');
      expect(evaluate(ast, { x: 2, y: 5 })).toBe(30);
    });

    it('sinx should stay intact as a single unknown variable (not split)', () => {
      const ast = parse('sinx');
      expect(ast.type).toBe('Variable');
      expect(evaluate(ast, { sinx: 7 })).toBe(7);
    });

    it('pi should stay intact as the constant (not split into p*i)', () => {
      const ast = parse('pi');
      expect(evaluate(ast, {})).toBeCloseTo(Math.PI, 10);
    });

    it('theta should stay intact as a single unknown variable (not split)', () => {
      const ast = parse('theta');
      expect(ast.type).toBe('Variable');
      expect(evaluate(ast, { theta: 9 })).toBe(9);
    });

    it('e should stay intact as the constant', () => {
      const ast = parse('e');
      expect(evaluate(ast, {})).toBeCloseTo(Math.E, 10);
    });

    it('function names stay intact: sin(x) is still a FunctionCall', () => {
      const ast = parse('sin(x)');
      expect(ast.type).toBe('FunctionCall');
    });
  });

  describe('chained powers (right-associative)', () => {
    it('2^3^2 should be 2^(3^2) = 512', () => {
      const ast = parse('2^3^2');
      expect(evaluate(ast, {})).toBe(512);
    });

    it('3^2^3 should be 3^(2^3) = 6561', () => {
      const ast = parse('3^2^3');
      expect(evaluate(ast, {})).toBe(6561);
    });
  });

  describe('comparison operators', () => {
    it('3 > 2 should be 1', () => {
      const ast = parse('3 > 2');
      expect(evaluate(ast, {})).toBe(1);
    });

    it('1 > 2 should be 0', () => {
      const ast = parse('1 > 2');
      expect(evaluate(ast, {})).toBe(0);
    });

    it('x <= 5 with x=3 should be 1', () => {
      const ast = parse('x <= 5');
      expect(evaluate(ast, { x: 3 })).toBe(1);
    });

    it('x == 5 with x=5 should be 1', () => {
      const ast = parse('x == 5');
      expect(evaluate(ast, { x: 5 })).toBe(1);
    });

    it('x != 5 with x=3 should be 1', () => {
      const ast = parse('x != 5');
      expect(evaluate(ast, { x: 3 })).toBe(1);
    });
  });

  describe('unary minus precedence over exponentiation', () => {
    it('should parse -x^2 as -(x^2), not (-x)^2', () => {
      const ast = parse('-x^2');
      expect(ast.type).toBe('UnaryOp');
      if (ast.type === 'UnaryOp') {
        expect(ast.operator).toBe('-');
        expect(ast.operand.type).toBe('BinaryOp');
      }
    });

    it('should evaluate -x^2 to -9 at x=3', () => {
      const ast = parse('-x^2');
      expect(evaluate(ast, { x: 3 })).toBeCloseTo(-9, 5);
    });

    it('should evaluate -2^3 to -8', () => {
      const ast = parse('-2^3');
      expect(evaluate(ast, {})).toBeCloseTo(-8, 5);
    });

    it('should evaluate -2^2 to -4', () => {
      const ast = parse('-2^2');
      expect(evaluate(ast, {})).toBeCloseTo(-4, 5);
    });

    it('should evaluate -x^2+y^2-4 correctly', () => {
      const ast = parse('-x^2+y^2-4');
      expect(evaluate(ast, { x: 0, y: 3 })).toBeCloseTo(5, 5);
      expect(evaluate(ast, { x: 3, y: 0 })).toBeCloseTo(-13, 5);
    });

    it('should parse (-x)^2 with parentheses forcing unary first', () => {
      const ast = parse('(-x)^2');
      expect(evaluate(ast, { x: 3 })).toBeCloseTo(9, 5);
    });

    it('should parse --x as double negation', () => {
      const ast = parse('--x');
      expect(evaluate(ast, { x: 5 })).toBeCloseTo(5, 5);
    });
  });

  describe('PoweredFunctionCall (sin^2(x) notation)', () => {
    it('should parse sin^2(x) as PoweredFunctionCall', () => {
      const ast = parse('sin^2(x)');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('sin');
        expect(ast.arg.type).toBe('Variable');
        expect(ast.power.type).toBe('NumberLiteral');
        expect((ast.power as any).value).toBe(2);
      }
    });

    it('should parse cos^2(x) as PoweredFunctionCall', () => {
      const ast = parse('cos^2(x)');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('cos');
        expect((ast.power as any).value).toBe(2);
      }
    });

    it('should parse tan^3(x) as PoweredFunctionCall with power 3', () => {
      const ast = parse('tan^3(x)');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('tan');
        expect((ast.power as any).value).toBe(3);
      }
    });

    it('should evaluate sin^2(x) correctly', () => {
      const ast = parse('sin^2(x)');
      expect(evaluate(ast, { x: 0 })).toBeCloseTo(0, 10);
      expect(evaluate(ast, { x: Math.PI / 2 })).toBeCloseTo(1, 10);
      expect(evaluate(ast, { x: Math.PI })).toBeCloseTo(0, 10);
    });

    it('should evaluate cos^2(x) correctly', () => {
      const ast = parse('cos^2(x)');
      expect(evaluate(ast, { x: 0 })).toBeCloseTo(1, 10);
      expect(evaluate(ast, { x: Math.PI / 2 })).toBeCloseTo(0, 10);
      expect(evaluate(ast, { x: Math.PI })).toBeCloseTo(1, 10);
    });

    it('should evaluate sin^2(x) + cos^2(x) = 1', () => {
      const ast = parse('sin^2(x) + cos^2(x)');
      for (const x of [0, 0.5, 1, 2, 3, Math.PI / 4, Math.PI / 2]) {
        expect(evaluate(ast, { x })).toBeCloseTo(1, 10);
      }
    });

    it('should still support sin(x)^2 notation (power after parens)', () => {
      const ast = parse('sin(x)^2');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('sin');
        expect((ast.power as any).value).toBe(2);
      }
      expect(evaluate(ast, { x: Math.PI / 2 })).toBeCloseTo(1, 10);
    });

    it('should parse sin^2(2x) with complex argument', () => {
      const ast = parse('sin^2(2x)');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('sin');
        expect(ast.arg.type).toBe('BinaryOp');
      }
      expect(evaluate(ast, { x: Math.PI / 4 })).toBeCloseTo(1, 10);
    });

    it('should parse a parenthesized fractional power cos^(1/3)(pi) as PoweredFunctionCall, not cos^(1/3) * (pi)', () => {
      const ast = parse('cos^(1/3)(pi)');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('cos');
        expect(ast.arg.type).toBe('Variable');
        expect(ast.power.type).toBe('BinaryOp');
      }
    });

    it('should evaluate cos^(1/3)(pi) = -1 (real cube root, like the ^ operator)', () => {
      const ast = parse('cos^(1/3)(pi)');
      expect(evaluate(ast, {})).toBeCloseTo(-1, 9);
    });

    it('should parse a parenthesized integer power sin^(2)(pi/2) as PoweredFunctionCall', () => {
      const ast = parse('sin^(2)(pi/2)');
      expect(ast.type).toBe('PoweredFunctionCall');
      if (ast.type === 'PoweredFunctionCall') {
        expect(ast.name).toBe('sin');
        expect(ast.power.type).toBe('NumberLiteral');
      }
    });

    it('should evaluate sin^(2)(pi/2) = 1', () => {
      const ast = parse('sin^(2)(pi/2)');
      expect(evaluate(ast, {})).toBeCloseTo(1, 10);
    });

    it('sin^2(x) (bare, unparenthesized power) should still parse and evaluate the same as before', () => {
      const ast = parse('sin^2(x)');
      expect(ast.type).toBe('PoweredFunctionCall');
      expect(evaluate(ast, { x: Math.PI / 2 })).toBeCloseTo(1, 10);
    });
  });

  describe('multiplication is unaffected by the power-group fix', () => {
    it('(x+1)(x-1) should still parse as (x+1)*(x-1)', () => {
      const ast = parse('(x+1)(x-1)');
      expect(evaluate(ast, { x: 3 })).toBe(8);
    });

    it('2(x) should still parse as 2*x', () => {
      const ast = parse('2(x)');
      expect(evaluate(ast, { x: 5 })).toBe(10);
    });

    it('x(x+1) should still parse as x*(x+1)', () => {
      const ast = parse('x(x+1)');
      expect(evaluate(ast, { x: 3 })).toBe(12);
    });

    it('a power of a non-function before ( multiplies: x^2(x+1), 2^3(4), e^2(x+1)', () => {
      expect(evaluate(parse('x^2(x+1)'), { x: 2 })).toBe(12);
      expect(evaluate(parse('2^3(4)'), {})).toBe(32);
      expect(evaluate(parse('e^2(x+1)'), { x: 2 })).toBeCloseTo(22.17, 2);
    });

    it('a powered known function keeps its argument: ln^2(x)', () => {
      const ast = parse('ln^2(x)');
      expect(ast.type).toBe('PoweredFunctionCall');
      expect(evaluate(ast, { x: Math.E })).toBeCloseTo(1, 10);
    });
  });

  describe('complexity limit', () => {
    it('should throw on expression exceeding 500 nodes', () => {
      // The 500-character cap fits ~250 '1+' terms (501 chars), so reach >500 nodes with
      // implicit multiplication: 'xy...' is one variable node per char plus one product node each.
      const expr = 'xy'.repeat(150);
      expect(expr.length).toBeLessThanOrEqual(500);
      expect(() => parse(expr)).toThrow('Expression too complex');
    });
  });

  describe('uppercase-E scientific notation', () => {
    it('should parse 1E-3 as 0.001', () => {
      const ast = parse('1E-3');
      expect(ast.type).toBe('NumberLiteral');
      expect(evaluate(ast, {})).toBeCloseTo(0.001, 12);
    });

    it('should parse 2.5E4 as 25000', () => {
      const ast = parse('2.5E4');
      expect(evaluate(ast, {})).toBe(25000);
    });

    it('should parse 1E+2 as 100', () => {
      const ast = parse('1E+2');
      expect(evaluate(ast, {})).toBe(100);
    });

    it('should parse .5E1 as 5', () => {
      const ast = parse('.5E1');
      expect(evaluate(ast, {})).toBe(5);
    });

    it('should keep lowercase e as Euler constant: 2e-3 = 2*e - 3', () => {
      const ast = parse('2e-3');
      expect(evaluate(ast, {})).toBeCloseTo(2 * Math.E - 3, 10);
    });

    it('should leave a bare trailing E as an unknown variable (no exponent digits follow)', () => {
      expect(() => evaluate(parse('5E'), {})).toThrow(/Unknown variable/);
    });

    it('should leave E followed by a non-digit as an unknown variable', () => {
      expect(() => evaluate(parse('5E+x'), {})).toThrow();
    });
  });
});

describe('parser hardening (H12, H23)', () => {
  it('rejects expressions longer than MAX_EXPR_LENGTH with a ParseError', () => {
    expect(MAX_EXPR_LENGTH).toBe(500);
    const long = 'x+'.repeat(300) + 'x';
    expect(() => parse(long)).toThrow(ParseError);
    expect(() => parse('x'.repeat(MAX_EXPR_LENGTH + 1))).toThrow(/too long/);
    expect(() => parse('1+'.repeat(100) + '1')).not.toThrow();
  });

  it('turns 80k repetitions of "sin^(" into an immediate ParseError, not a multi-second scan', () => {
    const start = performance.now();
    expect(() => parse('sin^('.repeat(80000))).toThrow(ParseError);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('gives a ParseError (never a RangeError) for deep nesting', () => {
    const depth = 240; // within the 500 char limit, beyond the nesting limit
    expect(() => parse('('.repeat(depth) + '1' + ')'.repeat(depth))).toThrow(ParseError);
    expect(() => parse('-'.repeat(400) + 'x')).toThrow(ParseError);
    expect(() => parse('('.repeat(5000) + '1' + ')'.repeat(5000))).toThrow(ParseError);
    expect(() => parse('('.repeat(30) + 'x' + ')'.repeat(30))).not.toThrow();
  });

  it('keeps powered-function groups working after the O(n) rewrite', () => {
    expect(evaluate(parse('sin^(2)(1)'), {})).toBeCloseTo(Math.sin(1) ** 2, 12);
    expect(evaluate(parse('sin^(1/(1+1))(1)'), {})).toBeCloseTo(Math.sqrt(Math.sin(1)), 12);
    expect(evaluate(parse('(2)(3)'), {})).toBe(6);
    expect(evaluate(parse('sin^(2)(1)(2)'), {})).toBeCloseTo(2 * Math.sin(1) ** 2, 12);
  });

  it('rejects malformed numbers: 1.2.3, a lone dot, 1..2', () => {
    expect(() => parse('1.2.3')).toThrow(ParseError);
    expect(() => parse('.')).toThrow(ParseError);
    expect(() => parse('..')).toThrow(ParseError);
    expect(() => parse('1..2')).toThrow(ParseError);
    expect(() => parse('2x.')).toThrow(ParseError);
  });

  it('still accepts .5, 5. and 2.5E3', () => {
    expect(evaluate(parse('.5'), {})).toBe(0.5);
    expect(evaluate(parse('5.'), {})).toBe(5);
    expect(evaluate(parse('2.5E3'), {})).toBe(2500);
  });

  it('warns about lowercase-e exponents without changing how they evaluate', () => {
    const w = lowercaseExponentWarning('1e-9');
    expect(w).not.toBeNull();
    expect(w!.text).toBe('1e-9');
    expect(w!.suggestion).toBe('1E-9');
    expect(lowercaseExponentWarning('2.5e3*x')?.suggestion).toBe('2.5E3');
    // evaluation is intentionally untouched: 1e-9 is 1*e - 9
    expect(evaluate(parse('1e-9'), {})).toBeCloseTo(Math.E - 9, 12);
    expect(lowercaseExponentWarning('1E-9')).toBeNull();
    expect(lowercaseExponentWarning('2e')).toBeNull();
    expect(lowercaseExponentWarning('x2e3')).toBeNull();
    expect(lowercaseExponentWarning('e^x')).toBeNull();
    expect(lowercaseExponentWarning('3e^2')).toBeNull();
  });
});

describe('if() and chained comparisons', () => {
  const ev = (s: string, x: number) => evaluate(parse(s), { x });

  it('if takes 2 or 3 arguments', () => {
    expect(parse('if(x<0, -1, 1)')).toMatchObject({ type: 'FunctionCallMultiArg', name: 'if' });
    expect(parse('if(x<0, -1)')).toMatchObject({ name: 'if', args: [{}, {}] });
    expect(() => parse('if(x<0)')).toThrow(ParseError);
    expect(() => parse('if(x<0, 1, 2, 3)')).toThrow(ParseError);
  });

  it('a < b < c is (a < b) and (b < c); an explicit (a < b) < c is not', () => {
    expect(ev('1 < x < 3', 2)).toBe(1);
    expect(ev('1 < x < 3', 4)).toBe(0);
    expect(ev('1 < x < 3', 0)).toBe(0);
    expect(ev('(1 < x) < 3', 4)).toBe(1);
    expect(ev('0 <= x < 1 <= 2', 0)).toBe(1);
    expect(ev('0 <= x < 1 <= 2', 1)).toBe(0);
    const chain = parse('0 < x <= 1');
    expect(chain).toMatchObject({ type: 'FunctionCallMultiArg', name: 'if' });
  });
});

describe('implicit multiplication into functions and constants', () => {
  it.each<[string, number, number]>([
    ['xsin(x)', 2, 2 * Math.sin(2)],
    ['2xcos(x)', 2, 4 * Math.cos(2)],
    ['xln(x)', 2, 2 * Math.log(2)],
    ['xe^x', 2, 2 * Math.exp(2)],
    ['xe^(-x)', 2, 2 * Math.exp(-2)],
    ['ex', 2, 2 * Math.E],
    ['xpi', 2, 2 * Math.PI],
    ['xexp(x)', 1, Math.E],
    ['xsin^2(x)', 2, 2 * Math.sin(2) ** 2],
    ['tsinh(t)', 1, Math.sinh(1)],
  ])('%s at x = %d', (src, x, want) => {
    expect(evaluate(parse(src), { x, t: x })).toBeCloseTo(want, 12);
  });

  it('keeps runs that are not a clean split intact', () => {
    for (const src of ['sinx', 'theta', 'sect', 'foo']) {
      expect(parse(src)).toEqual({ type: 'Variable', name: src });
    }
    expect(parse('exp(x)')).toMatchObject({ type: 'FunctionCall', name: 'exp' });
  });
});

describe('f^-1 and pasted Unicode operators', () => {
  it('sin^-1(x) is asin(x), as in the LaTeX bridge', () => {
    expect(parse('sin^-1(0.5)')).toEqual(parse('asin(0.5)'));
    expect(parse('cosh^(-1)(2)')).toEqual(parse('acosh(2)'));
    expect(evaluate(parse('tan^-1(1)'), {})).toBeCloseTo(Math.PI / 4, 15);
  });

  it.each(['sec', 'csc', 'cot', 'sech', 'csch', 'coth'])(
    '%s^-1(x) is rejected instead of read as a reciprocal',
    (name) => {
      expect(() => parse(`${name}^-1(2)`)).toThrow(/not supported/);
    },
  );

  it('sin(x)^-1 stays the reciprocal', () => {
    expect(evaluate(parse('sin(x)^-1'), { x: 1 })).toBeCloseTo(1 / Math.sin(1), 15);
  });

  it.each<[string, string]>([
    ['x² − 1', 'x^2 - 1'],
    ['2 × x', '2 * x'],
    ['2·x', '2*x'],
    ['x ÷ 4', 'x / 4'],
    ['x³', 'x^3'],
    ['√(x)', 'sqrt(x)'],
  ])('%s parses like %s', (unicode, ascii) => {
    expect(evaluate(parse(unicode), { x: 3 })).toBe(evaluate(parse(ascii), { x: 3 }));
  });
});
