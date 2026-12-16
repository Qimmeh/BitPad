import type { ReactNode } from 'react';

function readableMath(value: string) {
  return value
    .replace(/\\begin\{?([pbv]?matrix)\}?([\s\S]*?)\\end\{?\1\}?/g, (_all, _kind: string, body: string) => {
      const rows = body.split(/\\\\|\n/).map((row: string) => row.replace(/&/g, ', ').replace(/\\hline/g, '').trim()).filter(Boolean);
      return rows.length > 1 ? ` [${rows.join('; ')}] ` : ` [${(rows[0] || body).replace(/&/g, ', ').trim()}] `;
    })
    .replace(/\\beginmatrix([\s\S]*?)\\endmatrix/g, (_all, body: string) => ` [${body.replace(/&/g, ', ').replace(/\\\\/g, '; ').trim()}] `)
    .replace(/\\\(|\\\)|\\\[|\\\]/g, '')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1 ÷ $2)')
    .replace(/\\binom\{([^{}]+)\}\{([^{}]+)\}/g, 'C($1, $2)')
    .replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/\\div/g, '÷')
    .replace(/\\%/g, '%').replace(/\\text\{([^{}]+)\}/g, '$1')
    .replace(/\\beginmatrix/g, 'Matrix: ').replace(/\\endmatrix/g, '')
    .replace(/\\begin\{[pbv]?matrix\}/g, 'Matrix: ').replace(/\\end\{[pbv]?matrix\}/g, '')
    .replace(/\\\\/g, '; ').replace(/&/g, ', ')
    .replace(/\$\$?|\\\[|\\\]/g, '').replace(/[{}]/g, '').replace(/\\/g, '')
    .replace(/\s+/g, ' ').trim();
}

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\$[^$]+\$)/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) parts.push(text.slice(cursor, index));
    const token = match[0];
    if (token.startsWith('**')) parts.push(<strong key={index}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('*')) parts.push(<em key={index}>{token.slice(1, -1)}</em>);
    else if (token.startsWith('`')) parts.push(<code key={index}>{token.slice(1, -1)}</code>);
    else parts.push(<span key={index} className="ai-math">{readableMath(token.slice(1, -1))}</span>);
    cursor = index + token.length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function Chart({ source }: { source: string }) {
  try {
    const parsed = JSON.parse(source) as { title?: string; labels: string[]; values: number[] };
    if (!Array.isArray(parsed.labels) || !Array.isArray(parsed.values) || parsed.labels.length !== parsed.values.length || !parsed.values.length || parsed.values.some((v) => !Number.isFinite(v))) throw new Error('invalid chart');
    const max = Math.max(...parsed.values, 1);
    const width = 460; const height = 190; const gap = 12;
    const barWidth = Math.max(8, (width - gap * (parsed.values.length + 1)) / parsed.values.length);
    return <figure className="ai-chart"><figcaption>{parsed.title || 'Chart'}</figcaption><svg viewBox={`0 0 ${width} ${height + 30}`} role="img" aria-label={parsed.title || 'AI generated bar chart'}>{parsed.values.map((value, i) => { const h = Math.max(2, value / max * height); const x = gap + i * (barWidth + gap); return <g key={i}><rect x={x} y={height - h} width={barWidth} height={h} rx="4" /><text x={x + barWidth / 2} y={height - h - 5} textAnchor="middle">{value}</text><text x={x + barWidth / 2} y={height + 16} textAnchor="middle">{parsed.labels[i]}</text></g>; })}</svg></figure>;
  } catch { return <pre className="ai-code">{source}</pre>; }
}

export default function AiMessage({ content, role }: { content: string; role: 'user' | 'assistant' }) {
  if (role === 'user') return <>{content}</>;
  const blocks = content.replace(/\\\[([\s\S]*?)\\\]/g, '$$$$ $1 $$$$').split('\n');
  const output: ReactNode[] = [];
  for (let i = 0; i < blocks.length;) {
    const line = blocks[i].trim();
    if (!line) { i++; continue; }
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim().toLowerCase(); const code: string[] = []; i++;
      while (i < blocks.length && !blocks[i].trim().startsWith('```')) code.push(blocks[i++]);
      i++;
      output.push(lang === 'chart' ? <Chart key={i} source={code.join('\n')} /> : <pre className="ai-code" key={i}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) { output.push(<h3 key={i}>{inline(heading[2])}</h3>); i++; continue; }
    if (/^[-*+]\s+/.test(line)) {
      const items: ReactNode[] = []; while (i < blocks.length && /^\s*[-*+]\s+/.test(blocks[i])) items.push(<li key={i}>{inline(blocks[i++].replace(/^\s*[-*+]\s+/, ''))}</li>);
      output.push(<ul key={`ul-${i}`}>{items}</ul>); continue;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      const items: ReactNode[] = []; while (i < blocks.length && /^\s*\d+[.)]\s+/.test(blocks[i])) items.push(<li key={i}>{inline(blocks[i++].replace(/^\s*\d+[.)]\s+/, ''))}</li>);
      output.push(<ol key={`ol-${i}`}>{items}</ol>); continue;
    }
    const paragraph = [line]; i++;
    while (i < blocks.length && blocks[i].trim() && !/^(#{1,3})\s|^```|^[-*+]\s|^\d+[.)]\s/.test(blocks[i].trim())) paragraph.push(blocks[i++].trim());
    output.push(<p key={i}>{inline(readableMath(paragraph.join(' ')))}</p>);
  }
  return <div className="ai-markdown">{output}</div>;
}
