import type { ReactNode } from 'react'

/**
 * A deliberately small TSX highlighter for the documentation samples. It recognises
 * comments, strings, keywords, JSX tag names and props — enough to make the samples
 * scannable without shipping a full grammar.
 */
const pattern = new RegExp([
  String.raw`(?<comment>\/\/[^\n]*)`,
  String.raw`(?<string>'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\`(?:[^\`\\]|\\.)*\`)`,
  String.raw`(?<tag>(?<=<\/?)[A-Za-z][\w.]*)`,
  String.raw`(?<attr>\b[a-zA-Z][\w-]*(?==[{"']))`,
  String.raw`(?<keyword>\b(?:import|from|export|function|return|const|let|type|interface|new|true|false|null|undefined)\b)`,
  String.raw`(?<number>\b\d[\d_.]*\b)`,
].join('|'), 'g')

const classes: Record<string, string> = {
  comment: 'code-comment', string: 'code-string', tag: 'code-tag', attr: 'code-attr', keyword: 'code-keyword', number: 'code-string',
}

export function highlight(code: string, shell = false): ReactNode[] {
  if (shell) {
    const [command, ...rest] = code.split(' ')
    return [<span key="c" className="code-keyword">{command}</span>, ` ${rest.join(' ')}`]
  }
  const nodes: ReactNode[] = []
  let last = 0
  for (const match of code.matchAll(pattern)) {
    const kind = Object.entries(match.groups ?? {}).find(([, value]) => value !== undefined)?.[0]
    if (!kind) continue
    if (match.index > last) nodes.push(code.slice(last, match.index))
    nodes.push(<span key={match.index} className={classes[kind]}>{match[0]}</span>)
    last = match.index + match[0].length
  }
  if (last < code.length) nodes.push(code.slice(last))
  return nodes
}
