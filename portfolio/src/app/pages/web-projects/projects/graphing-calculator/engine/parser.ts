export type ExpressionNode =
  | NumberLiteral
  | Variable
  | BinaryOp
  | UnaryOp
  | FunctionCall
  | FunctionCallMultiArg
  | PoweredFunctionCall;

export interface NumberLiteral {
  type: 'NumberLiteral';
  value: number;
}

export interface Variable {
  type: 'Variable';
  name: string;
}

export interface BinaryOp {
  type: 'BinaryOp';
  operator: string;
  left: ExpressionNode;
  right: ExpressionNode;
}

export interface UnaryOp {
  type: 'UnaryOp';
  operator: string;
  operand: ExpressionNode;
}

export interface FunctionCall {
  type: 'FunctionCall';
  name: string;
  arg: ExpressionNode;
}

export interface FunctionCallMultiArg {
  type: 'FunctionCallMultiArg';
  name: string;
  args: ExpressionNode[];
}

export interface PoweredFunctionCall {
  type: 'PoweredFunctionCall';
  name: string;
  arg: ExpressionNode;
  power: ExpressionNode;
}

/** Raised for every syntax / complexity problem in an expression (never a RangeError). */
export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

type TokenType = 'number' | 'variable' | 'operator' | 'lparen' | 'rparen' | 'comma' | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

const KNOWN_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'cbrt',
  'asinh',
  'acosh',
  'atanh',
  'sech',
  'csch',
  'coth',
  'log',
  'ln',
  'sqrt',
  'abs',
  'exp',
  'floor',
  'ceil',
  'round',
  'sign',
  'factorial',
  'logb',
  'root',
  'atan2',
  'gamma',
]);

const MULTI_ARG_FUNCTIONS = new Set([
  'min',
  'max',
  'mod',
  'logb',
  'root',
  'atan2',
  'npr',
  'ncr',
  'if',
]);

const MULTI_ARG_REQUIRED_ARGS = new Map([
  ['mod', 2],
  ['logb', 2],
  ['root', 2],
  ['atan2', 2],
  ['npr', 2],
  ['ncr', 2],
]);

const COMPARISON_OPS = new Set(['<', '>', '<=', '>=', '==', '!=']);

const MAX_AST_NODES = 500;
/** Longest accepted expression text. Bounds lexing/parsing work and recursion depth up front. */
export const MAX_EXPR_LENGTH = 500;
/** Deepest nesting of parentheses / function calls / unary signs the parser will recurse into. */
const MAX_NESTING_DEPTH = 100;

/**
 * Names a letter run may be split into for implicit multiplication (`xy`, `xsin(x)`, `xe^x`,
 * `2xcos(x)`), longest first so `exp`/`sinh` win over `e`/`sin`. Deliberately small: no free
 * letters, so `theta` or an unknown `foo` stays one identifier.
 */
const SPLIT_NAMES = [
  ...new Set([...KNOWN_FUNCTIONS, ...MULTI_ARG_FUNCTIONS, 'pi', 'e', 'x', 'y', 't']),
].sort((p, q) => q.length - p.length);

/** `f^-1(x)` reads as the inverse function, as in textbooks and the LaTeX bridge. */
const INVERSE_OF_POWER_MINUS_ONE: Record<string, string> = {
  sin: 'asin',
  cos: 'acos',
  tan: 'atan',
  sinh: 'asinh',
  cosh: 'acosh',
  tanh: 'atanh',
};

/** Pasted Unicode operators, rewritten before lexing. */
const UNICODE_OPERATORS: Record<string, string> = {
  '−': '-',
  '×': '*',
  '·': '*',
  '⋅': '*',
  '÷': '/',
  '²': '^2',
  '³': '^3',
  '√': 'sqrt',
};

/**
 * `id` as a sequence of SPLIT_NAMES (`xsin` -> x, sin), or null when it is not one. A function may
 * only come last and only when a call follows (`callFollows`: the next character is `(` or `^`),
 * so `sinx` and `sect` stay single identifiers.
 */
export function splitIdentifier(id: string, callFollows: boolean): string[] | null {
  const dead = new Set<number>();
  const from = (i: number): string[] | null => {
    if (i === id.length) return [];
    if (dead.has(i)) return null;
    for (const name of SPLIT_NAMES) {
      if (!id.startsWith(name, i)) continue;
      const end = i + name.length;
      if (isKnownFunction(name) && !(callFollows && end === id.length)) continue;
      const rest = from(end);
      if (rest) return [name, ...rest];
    }
    dead.add(i);
    return null;
  };
  return from(0);
}

class Lexer {
  private pos = 0;
  private tokens: Token[] = [];
  private input = '';

  tokenize(input: string): Token[] {
    input = input.replace(/[−×·⋅÷²³√]/g, (c) => UNICODE_OPERATORS[c]);
    this.pos = 0;
    this.tokens = [];
    this.input = input;
    while (this.pos < input.length) {
      this.skipWhitespace();
      if (this.pos >= input.length) break;

      const ch = input[this.pos];

      if ((ch >= '0' && ch <= '9') || ch === '.') {
        this.tokens.push(this.readNumber(input));
      } else if (ch === 'π') {
        this.tokens.push({ type: 'variable', value: 'π' });
        this.pos++;
      } else if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
        this.tokens.push(...this.readIdentifier(input));
      } else if (ch === '(') {
        this.tokens.push({ type: 'lparen', value: '(' });
        this.pos++;
      } else if (ch === ')') {
        this.tokens.push({ type: 'rparen', value: ')' });
        this.pos++;
      } else if (ch === ',') {
        this.tokens.push({ type: 'comma', value: ',' });
        this.pos++;
      } else if (ch === '<') {
        if (this.pos + 1 < input.length && input[this.pos + 1] === '=') {
          this.tokens.push({ type: 'operator', value: '<=' });
          this.pos += 2;
        } else {
          this.tokens.push({ type: 'operator', value: '<' });
          this.pos++;
        }
      } else if (ch === '>') {
        if (this.pos + 1 < input.length && input[this.pos + 1] === '=') {
          this.tokens.push({ type: 'operator', value: '>=' });
          this.pos += 2;
        } else {
          this.tokens.push({ type: 'operator', value: '>' });
          this.pos++;
        }
      } else if (ch === '=') {
        if (this.pos + 1 < input.length && input[this.pos + 1] === '=') {
          this.tokens.push({ type: 'operator', value: '==' });
          this.pos += 2;
        } else {
          this.tokens.push({ type: 'operator', value: '=' });
          this.pos++;
        }
      } else if (ch === '!' && this.pos + 1 < input.length && input[this.pos + 1] === '=') {
        this.tokens.push({ type: 'operator', value: '!=' });
        this.pos += 2;
      } else if ('+-*/^'.includes(ch)) {
        this.tokens.push({ type: 'operator', value: ch });
        this.pos++;
      } else {
        throw new ParseError(`Unexpected character: '${ch}' at position ${this.pos}`);
      }
    }
    this.insertImplicitMultiplication();
    this.tokens.push({ type: 'eof', value: '' });
    return this.tokens;
  }

  private insertImplicitMultiplication(): void {
    // `func ^ (...)` is the powered-function exponent group (`sin^(1/3)(x)`,
    // `cos^(2)(x)`): the rparen closing it is immediately followed by the
    // function's own argument lparen, which must NOT be read as
    // multiplication (unlike e.g. `(2)(3)` or `x(x+1)`).
    const powerGroupCloses = this.findPowerGroupCloses();

    const result: Token[] = [];
    for (let i = 0; i < this.tokens.length; i++) {
      const tok = this.tokens[i];
      result.push(tok);
      if (i + 1 >= this.tokens.length) continue;
      const next = this.tokens[i + 1];

      const tokIsValue =
        tok.type === 'number' ||
        tok.type === 'rparen' ||
        (tok.type === 'variable' && !isKnownFunction(tok.value));
      const nextIsValue = next.type === 'variable' || next.type === 'lparen';

      if (tokIsValue && nextIsValue) {
        if (tok.type === 'variable' && isKnownFunction(tok.value)) continue;
        if (tok.type === 'rparen' && powerGroupCloses.has(i)) continue;
        // `sin^2(x)`, `sin^-1(x)`: the lparen is the powered function's argument; `x^2(x+1)`
        // multiplies.
        if (tok.type === 'number' && next.type === 'lparen' && this.isFunctionPower(i)) continue;
        result.push({ type: 'operator', value: '*' });
      }
    }
    this.tokens = result;
  }

  /** Whether number token `i` is the exponent of `<knownFunction> ^ [+-]`. */
  private isFunctionPower(i: number): boolean {
    let j = i - 1;
    const sign = this.tokens[j];
    if (sign?.type === 'operator' && (sign.value === '-' || sign.value === '+')) j--;
    const caret = this.tokens[j];
    const fn = this.tokens[j - 1];
    return (
      caret?.type === 'operator' &&
      caret.value === '^' &&
      fn?.type === 'variable' &&
      isKnownFunction(fn.value)
    );
  }

  /**
   * Indices of rparen tokens that close a `<knownFunction> ^ ( ... )`
   * exponent group — e.g. the `)` in `sin^(1/3)` — tracked by paren depth so
   * nested parens inside the exponent (`sin^(1/(2+3))`) are handled too.
   */
  private findPowerGroupCloses(): Set<number> {
    // Single pass with a stack of "is this paren a power group's opener" flags: O(n) instead of
    // rescanning the rest of the token list for every `func ^ (`.
    const marked = new Set<number>();
    const stack: boolean[] = [];
    for (let i = 0; i < this.tokens.length; i++) {
      const tok = this.tokens[i];
      if (tok.type === 'lparen') {
        const caret = this.tokens[i - 1];
        const fn = this.tokens[i - 2];
        stack.push(
          caret?.type === 'operator' &&
            caret.value === '^' &&
            fn?.type === 'variable' &&
            isKnownFunction(fn.value),
        );
      } else if (tok.type === 'rparen') {
        if (stack.pop()) marked.add(i);
      }
    }
    return marked;
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length) {
      const ch = this.input[this.pos];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        this.pos++;
      } else {
        break;
      }
    }
  }

  private readNumber(input: string): Token {
    let num = '';
    while (
      this.pos < input.length &&
      ((input[this.pos] >= '0' && input[this.pos] <= '9') || input[this.pos] === '.')
    ) {
      num += input[this.pos];
      this.pos++;
    }

    // At most one decimal point and at least one digit: `1.2.3` and a lone `.` are syntax errors
    // (they used to parse silently as 1.2 / NaN).
    if (!/^(\d+\.?\d*|\.\d+)$/.test(num)) {
      throw new ParseError(`Invalid number: '${num}'`);
    }

    // Uppercase-E scientific notation only (e.g. 1E-3, 2.5E4, 1E+2). Lowercase
    // 'e' is left alone since it means Euler's constant elsewhere in the grammar.
    if (input[this.pos] === 'E') {
      let peek = this.pos + 1;
      let sign = '';
      if (input[peek] === '+' || input[peek] === '-') {
        sign = input[peek];
        peek++;
      }
      if (input[peek] >= '0' && input[peek] <= '9') {
        let exponent = 'E' + sign;
        this.pos = peek;
        while (this.pos < input.length && input[this.pos] >= '0' && input[this.pos] <= '9') {
          exponent += input[this.pos];
          this.pos++;
        }
        num += exponent;
      }
    }

    return { type: 'number', value: num };
  }

  private readIdentifier(input: string): Token[] {
    let id = '';
    while (
      this.pos < input.length &&
      ((input[this.pos] >= 'a' && input[this.pos] <= 'z') ||
        (input[this.pos] >= 'A' && input[this.pos] <= 'Z') ||
        (input[this.pos] >= '0' && input[this.pos] <= '9') ||
        input[this.pos] === '_')
    ) {
      id += input[this.pos];
      this.pos++;
    }
    const lower = id.toLowerCase();
    if (KNOWN_FUNCTIONS.has(lower)) {
      return [{ type: 'variable', value: lower }];
    }
    // Implicit multiplication (below) joins the pieces back with `*`.
    const parts = splitIdentifier(id, /^\s*[(^]/.test(input.slice(this.pos))) ?? [id];
    return parts.map((value) => ({ type: 'variable' as const, value }));
  }
}

function isKnownFunction(name: string): boolean {
  return KNOWN_FUNCTIONS.has(name) || MULTI_ARG_FUNCTIONS.has(name);
}

class Parser {
  private tokens: Token[] = [];
  private pos = 0;
  private nodeCount = 0;
  private depth = 0;

  parse(input: string): ExpressionNode {
    if (input.length > MAX_EXPR_LENGTH) {
      throw new ParseError(`Expression too long (max ${MAX_EXPR_LENGTH} characters)`);
    }
    this.depth = 0;
    const lexer = new Lexer();
    this.tokens = lexer.tokenize(input);
    this.pos = 0;
    this.nodeCount = 0;
    const expr = this.parseExpression();
    if (this.current().type !== 'eof') {
      throw new ParseError(`Unexpected token: '${this.current().value}'`);
    }
    return expr;
  }

  private countNode(): void {
    this.nodeCount++;
    if (this.nodeCount > MAX_AST_NODES) {
      throw new ParseError('Expression too complex');
    }
  }

  private current(): Token {
    return this.tokens[this.pos] ?? { type: 'eof', value: '' };
  }

  private advance(): Token {
    const tok = this.current();
    this.pos++;
    return tok;
  }

  private expect(type: TokenType): Token {
    const tok = this.current();
    if (tok.type !== type) {
      throw new ParseError(`Expected ${type} but got ${tok.type} ('${tok.value}')`);
    }
    return this.advance();
  }

  private parseExpression(): ExpressionNode {
    return this.nested(() => this.parseComparison());
  }

  /** Runs `fn` one nesting level deeper, failing with a ParseError (not a RangeError) when too deep. */
  private nested<T>(fn: () => T): T {
    if (++this.depth > MAX_NESTING_DEPTH) {
      throw new ParseError('Expression nested too deeply');
    }
    try {
      return fn();
    } finally {
      this.depth--;
    }
  }

  /**
   * A chain `a < b < c` means (a < b) and (b < c), Python-style. It is desugared
   * to `if(a<b, b<c, 0)` (the middle node is shared, so it is not re-counted), so
   * every AST consumer only needs to know `if`. An explicit `(a<b)<c` is untouched.
   */
  private parseComparison(): ExpressionNode {
    let operand = this.parseAddSub();
    const links: ExpressionNode[] = [];
    while (this.current().type === 'operator' && COMPARISON_OPS.has(this.current().value)) {
      const op = this.advance().value;
      const right = this.parseAddSub();
      this.countNode();
      links.push({ type: 'BinaryOp', operator: op, left: operand, right });
      operand = right;
    }
    if (links.length === 0) return operand;
    let chain = links[links.length - 1];
    for (let i = links.length - 2; i >= 0; i--) {
      this.countNode();
      chain = {
        type: 'FunctionCallMultiArg',
        name: 'if',
        args: [links[i], chain, { type: 'NumberLiteral', value: 0 }],
      };
    }
    return chain;
  }

  private parseAddSub(): ExpressionNode {
    let left = this.parseMulDiv();
    while (
      this.current().type === 'operator' &&
      (this.current().value === '+' || this.current().value === '-')
    ) {
      const op = this.advance().value;
      const right = this.parseMulDiv();
      this.countNode();
      left = { type: 'BinaryOp', operator: op, left, right };
    }
    return left;
  }

  private parseMulDiv(): ExpressionNode {
    let left = this.parseUnary();
    while (
      this.current().type === 'operator' &&
      (this.current().value === '*' || this.current().value === '/')
    ) {
      const op = this.advance().value;
      const right = this.parseUnary();
      this.countNode();
      left = { type: 'BinaryOp', operator: op, left, right };
    }
    return left;
  }

  private parsePower(): ExpressionNode {
    let base = this.parsePrimary();
    if (this.current().type === 'operator' && this.current().value === '^') {
      this.advance();
      const exp = this.parseUnary();
      this.countNode();
      base = { type: 'BinaryOp', operator: '^', left: base, right: exp };
    }
    return base;
  }

  private parseUnary(): ExpressionNode {
    return this.nested(() => this.parseUnaryInner());
  }

  private parseUnaryInner(): ExpressionNode {
    if (
      this.current().type === 'operator' &&
      (this.current().value === '+' || this.current().value === '-')
    ) {
      const op = this.advance().value;
      const operand = this.parseUnary();
      if (operand.type === 'NumberLiteral' && op === '-') {
        return { type: 'NumberLiteral', value: -operand.value };
      }
      this.countNode();
      return { type: 'UnaryOp', operator: op, operand };
    }
    return this.parsePower();
  }

  private parsePrimary(): ExpressionNode {
    const tok = this.current();

    if (tok.type === 'number') {
      this.advance();
      this.countNode();
      return { type: 'NumberLiteral', value: parseFloat(tok.value) };
    }

    if (tok.type === 'variable') {
      const name = tok.value;
      this.advance();

      if (name === 'e' || name === 'pi' || name === 'π') {
        this.countNode();
        return { type: 'Variable', name };
      }

      if (MULTI_ARG_FUNCTIONS.has(name)) {
        this.expect('lparen');
        const args: ExpressionNode[] = [this.parseExpression()];
        while (this.current().type === 'comma') {
          this.advance();
          args.push(this.parseExpression());
        }
        this.expect('rparen');
        if (name === 'if' && args.length !== 2 && args.length !== 3) {
          throw new ParseError(`if() expects 2 or 3 arguments, got ${args.length}`);
        }
        const expected = MULTI_ARG_REQUIRED_ARGS.get(name);
        if (expected !== undefined && args.length !== expected) {
          throw new ParseError(`${name}() expects ${expected} arguments, got ${args.length}`);
        }
        this.countNode();
        return { type: 'FunctionCallMultiArg', name, args };
      }

      if (KNOWN_FUNCTIONS.has(name)) {
        if (this.current().type === 'operator' && this.current().value === '^') {
          this.advance();
          const power = this.parseUnary();
          this.expect('lparen');
          const arg = this.parseExpression();
          this.expect('rparen');
          this.countNode();
          const inverse = INVERSE_OF_POWER_MINUS_ONE[name];
          if (inverse && power.type === 'NumberLiteral' && power.value === -1) {
            return { type: 'FunctionCall', name: inverse, arg };
          }
          return { type: 'PoweredFunctionCall', name, arg, power };
        }

        this.expect('lparen');
        const arg = this.parseExpression();
        this.expect('rparen');
        this.countNode();
        let node: ExpressionNode = { type: 'FunctionCall', name, arg };

        if (this.current().type === 'operator' && this.current().value === '^') {
          this.advance();
          const power = this.parseUnary();
          this.countNode();
          node = { type: 'PoweredFunctionCall', name, arg, power };
        }

        return node;
      }

      this.countNode();
      return { type: 'Variable', name };
    }

    if (tok.type === 'lparen') {
      this.advance();
      const expr = this.parseExpression();
      this.expect('rparen');
      return expr;
    }

    throw new ParseError(`Unexpected token: '${tok.value}' at position ${this.pos}`);
  }
}

const parser = new Parser();
const astCache = new Map<string, ExpressionNode>();

export function parse(expression: string): ExpressionNode {
  const cached = astCache.get(expression);
  if (cached) {
    astCache.delete(expression);
    astCache.set(expression, cached);
    return cached;
  }
  if (astCache.size > 100) {
    const firstKey = astCache.keys().next().value;
    if (firstKey !== undefined) astCache.delete(firstKey);
  }
  const ast = parser.parse(expression);
  astCache.set(expression, ast);
  return ast;
}

export function clearAstCache(): void {
  astCache.clear();
}

interface LowercaseExponentWarning {
  /** The offending text as typed, e.g. `1e-9`. */
  text: string;
  /** The same number with an uppercase E, e.g. `1E-9`. */
  suggestion: string;
  message: string;
}

/**
 * Detects scientific-notation-looking input with a lowercase `e` (`1e-9`, `2.5e3`). By design only
 * uppercase `E` is a decimal exponent, because lowercase `e` is Euler's constant: `1e-9` is
 * evaluated as `1*e - 9` (about -6.28), silently. Evaluation is deliberately unchanged; callers
 * (UI) can use this to warn the user. Returns the first match, or null.
 */
export function lowercaseExponentWarning(expression: string): LowercaseExponentWarning | null {
  const match = /(?<![A-Za-z_\d.])(\d+\.?\d*|\.\d+)e([+-]?\d+)/.exec(expression);
  if (!match) return null;
  const text = match[0];
  const suggestion = `${match[1]}E${match[2]}`;
  return {
    text,
    suggestion,
    message: `'${text}' is not scientific notation: lowercase e is Euler's number. Use uppercase E (${suggestion}).`,
  };
}
