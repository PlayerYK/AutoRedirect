// VitePress serializes this function for MiniSearch in the browser. Keep it self-contained.
export function tokenize(text, field) {
  const query = text.trim()
  if (!field && query === '####') return ['分隔符', 'separator']
  const words = text.match(/[\u3400-\u9fff]+|[a-zA-Z0-9]+/g) || []
  const terms = []
  for (const word of words) {
    terms.push(word)
    // Bigrams also match Chinese words in continuous prose. Keep whole words
    // so heading matches outrank incidental fragments in the body.
    if (word.length > 2 && /[\u3400-\u9fff]/.test(word)) {
      for (let i = 1; i < word.length; i++) terms.push(word.slice(i - 1, i + 1))
    }
  }
  return terms
}

// Keep the example source as ordinary Markdown for GitHub and local search.
export function renderSnippets(md) {
  const fence = md.renderer.rules.fence
  md.renderer.rules.fence = (tokens, index, ...args) => {
    const token = tokens[index]
    if (token.info.trim() !== 'text') return fence(tokens, index, ...args)
    const source = token.content.replace(/\n$/, '')
    const lines = source.split('\n')
    const inputs = lines.every(line => /^[\w+.-]+:\/\//.test(line) && !line.includes('####'))
    const escape = md.utils.escapeHtml
    const content = lines
      .map(line => {
        const pos = line.indexOf('####')
        if (line.startsWith('#')) return '<span class="comment">' + escape(line) + '</span>'
        if (pos < 0) return escape(line)
        return (
          '<span class="source">' +
          escape(line.slice(0, pos)) +
          '</span>####<span class="target">' +
          escape(line.slice(pos + 4)) +
          '</span>'
        )
      })
      .join('\n')
    const kind = inputs ? 'inputs' : source.includes('####') ? 'rule' : 'text'
    return '<DocSnippet kind="' + kind + '"><pre v-pre><code>' + content + '</code></pre></DocSnippet>\n'
  }
}
