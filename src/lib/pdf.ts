export async function extractPdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise
  const pages: string[] = []
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    const lines: string[] = []
    let line = ''
    let lastY: number | null = null
    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue
      const y = 'transform' in item && Array.isArray(item.transform) ? Number(item.transform[5]) : null
      const newLine = lastY !== null && y !== null && Math.abs(y - lastY) > 3
      if (newLine && line.trim()) {
        lines.push(line.trim())
        line = ''
      }
      line = line ? `${line} ${item.str}` : item.str
      if ('hasEOL' in item && item.hasEOL) {
        if (line.trim()) lines.push(line.trim())
        line = ''
        lastY = null
        continue
      }
      lastY = y
    }
    if (line.trim()) lines.push(line.trim())
    const text = lines.join('\n').trim()
    if (text) pages.push(text)
  }
  return pages.join('\n\n')
}
