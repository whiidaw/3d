const TOKEN_PATTERN = /\s*(>=|<=|==|!=|&&|\|\||[()+*/<>.-]|\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*)/gy;

function tokenize(expression) {
  const tokens = [];
  let position = 0;
  while (position < expression.length) {
    TOKEN_PATTERN.lastIndex = position;
    const match = TOKEN_PATTERN.exec(expression);
    if (!match) throw new Error(`Unsupported rule syntax near: ${expression.slice(position, position + 16)}`);
    tokens.push(match[1]);
    position = TOKEN_PATTERN.lastIndex;
  }
  return tokens;
}

function compileRule(expression) {
  const tokens = tokenize(expression);
  let cursor = 0;
  const peek = () => tokens[cursor];
  const take = () => tokens[cursor++];
  const expect = (token) => {
    if (take() !== token) throw new Error(`Expected ${token} in rule expression.`);
  };
  const primary = () => {
    if (peek() === '(') {
      take();
      const value = logicalOr();
      expect(')');
      return value;
    }
    const token = take();
    if (token === undefined) throw new Error('Unexpected end of rule expression.');
    if (/^\d/.test(token)) return { type: 'number', value: Number(token) };
    if (token === 'true' || token === 'false') return { type: 'literal', value: token === 'true' };
    if (!/^[A-Za-z_]/.test(token)) throw new Error(`Unexpected token ${token} in rule expression.`);
    let path = token;
    while (peek() === '.') {
      take();
      const part = take();
      if (!part || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(part)) throw new Error('Invalid property path in rule expression.');
      path += `.${part}`;
    }
    if (!['params', 'material', 'printer'].includes(path.split('.')[0])) throw new Error(`Unknown rule root ${path.split('.')[0]}.`);
    return { type: 'path', path: path.split('.') };
  };
  const unary = () => peek() === '-' ? (take(), { type: 'negate', value: unary() }) : primary();
  const multiply = () => {
    let node = unary();
    while (peek() === '*' || peek() === '/') node = { type: take(), left: node, right: unary() };
    return node;
  };
  const add = () => {
    let node = multiply();
    while (peek() === '+' || peek() === '-') node = { type: take(), left: node, right: multiply() };
    return node;
  };
  const compare = () => {
    let node = add();
    while (['>=', '<=', '==', '!=', '>', '<'].includes(peek())) node = { type: take(), left: node, right: add() };
    return node;
  };
  const logicalAnd = () => {
    let node = compare();
    while (peek() === '&&' || peek() === 'and') {
      take();
      node = { type: 'and', left: node, right: compare() };
    }
    return node;
  };
  const logicalOr = () => {
    let node = logicalAnd();
    while (peek() === '||' || peek() === 'or') {
      take();
      node = { type: 'or', left: node, right: logicalAnd() };
    }
    return node;
  };
  const ast = logicalOr();
  if (cursor !== tokens.length) throw new Error(`Unexpected token ${peek()} in rule expression.`);

  const evaluateNode = (node, context) => {
    if (node.type === 'number' || node.type === 'literal') return node.value;
    if (node.type === 'path') return node.path.reduce((value, key) => value?.[key], context);
    if (node.type === 'negate') return -evaluateNode(node.value, context);
    const left = evaluateNode(node.left, context);
    if (node.type === 'and') return Boolean(left) && Boolean(evaluateNode(node.right, context));
    if (node.type === 'or') return Boolean(left) || Boolean(evaluateNode(node.right, context));
    const right = evaluateNode(node.right, context);
    if (node.type === '+') return left + right;
    if (node.type === '-') return left - right;
    if (node.type === '*') return left * right;
    if (node.type === '/') return left / right;
    if (node.type === '>=') return left >= right;
    if (node.type === '<=') return left <= right;
    if (node.type === '>') return left > right;
    if (node.type === '<') return left < right;
    if (node.type === '==') return left === right;
    if (node.type === '!=') return left !== right;
    throw new Error(`Unsupported rule operator ${node.type}.`);
  };
  return (context) => Boolean(evaluateNode(ast, context));
}

module.exports = { compileRule };
