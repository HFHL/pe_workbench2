import type { Inputs } from '../api.ts'

export function address(row: number, column: number) {
  let col = ''
  for (let i = column; i > 0; i = Math.floor((i - 1) / 26))
    col = String.fromCharCode(65 + ((i - 1) % 26)) + col
  return col + row
}

export function point(addr: string) {
  const m = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(addr)
  if (!m) throw new Error('无效单元格')
  const column = Array.from(m[1]).reduce((acc, c) => acc * 26 + c.charCodeAt(0) - 64, 0)
  const row = Number(m[2])
  if (column > 16384 || row > 1048576) throw new Error('超出 Excel 范围')
  return { row, column }
}

export function rectangle(start: string, end = start, limit = 10000) {
  const a = point(start),
    b = point(end)
  if ((Math.abs(a.column - b.column) + 1) * (Math.abs(a.row - b.row) + 1) > limit)
    throw new Error('引用或选区过大')
  const result: string[] = []
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++)
    for (let c = Math.min(a.column, b.column); c <= Math.max(a.column, b.column); c++)
      result.push(address(r, c))
  return result
}

function finite(value: number) {
  if (!Number.isFinite(value)) throw new Error('无效计算结果')
  return value
}

function power(x: number, y: number) {
  if (!x && !y) throw new Error('指数无效')
  return x ** y
}

function apply(name: string, args: number[]) {
  const [x, y] = args
  const sum = () => args.reduce((s, n) => finite(s + n), 0)
  switch (name) {
    case 'SUM':
      return sum()
    case 'AVERAGE':
      return sum() / args.length
    case 'MIN':
      return Math.min(...args)
    case 'MAX':
      return Math.max(...args)
    case 'ABS':
      if (args.length === 1) return Math.abs(x)
      break
    case 'POWER':
      if (args.length === 2) return power(x, y)
      break
    case 'NPV':
      if (args.length > 1) return args.slice(1).reduce((s, n, i) => s + n / (1 + x) ** (i + 1), 0)
      break
    case 'ROUND':
      if (args.length === 2 && Number.isInteger(y) && Math.abs(y) <= 15) {
        const scaled = Number(Math.abs(x) + 'e' + y)
        return (Math.sign(x) * Math.round(Number.isFinite(scaled) ? scaled : Math.abs(x) * 10 ** y)) / 10 ** y
      }
      break
    default:
      throw new Error('暂不支持 ' + name)
  }
  throw new Error(name + ' 参数无效')
}

type Read = (ref: string) => number
type Expression = (read: Read) => number
const operators: Record<string, (a: number, b: number) => number> = {
  '+': (x, y) => x + y,
  '-': (x, y) => x - y,
  '*': (x, y) => x * y,
  '/': (x, y) => {
    if (!y) throw new Error('除以零')
    return x / y
  },
  '^': power,
}

// Parse only numeric Excel expressions. Each reference becomes a lookup in the current input snapshot.
function parse(expression: string, sheet: string, names: Map<string, string>, refs: Set<string>): Expression {
  let text = expression.trim().replace(/^=/, '').trim()
  function take(re: RegExp) {
    const m = re.exec(text)
    if (m) text = text.slice(m[0].length).trimStart()
    return m
  }
  function expect(re: RegExp) {
    if (!take(re)) throw new Error('不支持的公式语法')
  }
  function refRange() {
    const m = take(
      /^(?:(?:'((?:[^']|'')+)'|([\p{L}\d_.]+))!)?(\$?[a-z]{1,3}\$?\d+)(?:\s*:\s*(\$?[a-z]{1,3}\$?\d+))?(?![\w.])/iu,
    )
    if (!m) return
    const name = m[1]?.replace(/''/g, "'") ?? m[2] ?? sheet
    const prefix = (names.get(name.toUpperCase()) ?? name) + '!'
    const normalize = (s: string) => s.replaceAll('$', '').toUpperCase()
    return rectangle(normalize(m[3]), normalize(m[4] ?? m[3])).map((addr) => {
      const ref = prefix + addr
      refs.add(ref)
      return (read: Read) => read(ref)
    })
  }
  function atom(): Expression {
    if (take(/^-/)) {
      const term = atom()
      return (read) => -term(read)
    }
    if (take(/^\+/)) return atom()
    if (take(/^\(/)) {
      const inner = expr()
      expect(/^\)/)
      return inner
    }
    const fn = take(/^([a-z_][\w.]*)\s*\(/i)
    if (fn) {
      if (!/^(SUM|AVERAGE|MIN|MAX|ABS|POWER|NPV|ROUND)$/i.test(fn[1])) throw new Error('暂不支持 ' + fn[1])
      const args: Expression[] = []
      do {
        const before = text
        const range = refRange()
        if (range && /^[,)]/.test(text)) {
          const aggregate =
            /^(SUM|AVERAGE|MIN|MAX)$/i.test(fn[1]) || (/^NPV$/i.test(fn[1]) && args.length > 0)
          if (range.length > 1 && !aggregate) throw new Error('不支持数组参数')
          args.push(...range)
        } else {
          text = before
          args.push(expr())
        }
        if (args.length > 10000) throw new Error('引用过大')
      } while (take(/^,/))
      expect(/^\)/)
      return (read) =>
        finite(
          apply(
            fn[1].toUpperCase(),
            args.map((arg) => arg(read)),
          ),
        )
    }
    const range = refRange()
    if (range?.length === 1) return range[0]
    if (range) throw new Error('不支持数组公式')
    const n = take(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i)
    if (!n) throw new Error('暂不支持此公式')
    const value = finite(Number(n[0]))
    return () => value
  }
  function expr(level = 0): Expression {
    if (level === 3) {
      const term = atom()
      return take(/^%/) ? (read) => term(read) / 100 : term
    }
    let term = expr(level + 1)
    const op = [/^[+-]/, /^[*/]/, /^\^/][level]
    for (let match = take(op); match; match = take(op)) {
      const lhs = term,
        rhs = expr(level + 1),
        fn = operators[match[0]]
      term = (read) => finite(fn(lhs(read), rhs(read)))
    }
    return term
  }
  const result = expr()
  if (text) throw new Error('暂不支持此公式')
  return result
}

export type RawCell = { value?: number | string; formula?: string; invalid?: string }
export function evaluateBook(cells: Map<string, RawCell>) {
  const reads = new Map<string, string[]>(),
    feeds = new Map<string, string[]>()
  const formulas = new Map<string, Expression>(),
    unsupported = new Map<string, string>()
  const sheetOf = (ref: string) => ref.slice(0, ref.lastIndexOf('!'))
  const names = new Map<string, string>()
  for (const ref of cells.keys()) names.set(sheetOf(ref).toUpperCase(), sheetOf(ref))
  let links = 0
  for (const [ref, cell] of cells) {
    if (cell.formula === undefined) continue
    const refs = new Set<string>()
    try {
      if (cell.invalid) throw new Error(cell.invalid)
      formulas.set(ref, parse(cell.formula, sheetOf(ref), names, refs))
    } catch (e) {
      unsupported.set(ref, (e as Error).message)
    }
    links += refs.size
    if (links > 800000) throw new Error('工作簿引用过多，请拆分后重试')
    reads.set(ref, [...refs])
    for (const input of refs) {
      if (!feeds.has(input)) feeds.set(input, [])
      feeds.get(input)!.push(ref)
    }
  }
  function run(inputs: Inputs) {
    const values = new Map<string, number>(),
      errors = new Map(unsupported),
      pending = new Set<string>()
    function read(ref: string): number {
      if (values.has(ref)) return values.get(ref)!
      if (errors.has(ref)) throw new Error(ref + ' 无法重算')
      if (pending.has(ref)) throw new Error(ref + ' 循环引用')
      if (pending.size > 512) throw new Error('引用层数过多')
      const cell = cells.get(ref)
      if (!cell) throw new Error('找不到 ' + ref)
      pending.add(ref)
      try {
        const formula = formulas.get(ref)
        if (!formula && typeof cell.value !== 'number') throw new Error(ref + ' 非数值')
        const value = finite(formula ? formula(read) : (inputs[ref] ?? Number(cell.value)))
        values.set(ref, value)
        return value
      } catch (e) {
        if (cell.formula !== undefined) errors.set(ref, (e as Error).message)
        throw e
      } finally {
        pending.delete(ref)
      }
    }
    for (const ref of formulas.keys()) {
      try {
        read(ref)
      } catch {
        /* Keep the failing chain separate from independent outputs. */
      }
    }
    return { values, errors }
  }
  return { reads, feeds, run }
}
