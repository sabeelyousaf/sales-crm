/** Minimal RFC 4180 CSV reader/writer (quoted fields, escaped quotes, CRLF/LF, BOM). */
export function parseCsv(input) {
  const textIn = input.replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < textIn.length; i++) {
    const c = textIn[i]
    if (quoted) {
      if (c === '"' && textIn[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && textIn[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

const escape = (v) => {
  const s = v == null ? '' : String(v)
  // Prefix cells that spreadsheet apps would run as formulas
  // (a leading + or - is left alone when it starts a phone number or amount)
  const safe = /^[=@\t\r]/.test(s) || /^[+-](?![\d\s(])/.test(s) ? `'${s}` : s
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows) {
  return rows.map((r) => r.map(escape).join(',')).join('\r\n')
}

export function downloadFile(filename, content, type = 'text/csv;charset=utf-8') {
  // BOM so Excel opens UTF-8 (names with accents) correctly
  const blob = new Blob(['\uFEFF', content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
