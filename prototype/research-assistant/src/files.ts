import { officeText } from './officeText.ts'
import { memoSections, refs } from './core.ts'
import type { Project } from './types.ts'
export async function docFile(p: Project) {
  const { Document, Paragraph, TextRun, Packer } = await import('docx')
  const body = (text: string, size = 23, bold = false, color = '302E2A') =>
    new Paragraph({
      spacing: { before: bold ? 200 : 0, after: 150, line: 365 },
      children: [new TextRun({ text: officeText(text), size, bold, color, font: 'Microsoft YaHei' })],
    })
  const doc = new Document({
    creator: 'Workbench',
    title: officeText(p.draft.title),
    sections: [
      {
        children: [
          body(p.name + '  /  ' + p.draft.kind, 22, true, '925021'),
          body(p.draft.title, 37, true),
          ...memoSections(p.draft).flatMap((row) => [
            body(row.title, 26, true, '925021'),
            ...officeText(row.text)
              .split('\n')
              .map((s) => body(s)),
          ]),
          ...(p.draft.sources.length
            ? [body('资料来源', 24, true), ...refs(p).map((s) => body(s, 19, false, '605D59'))]
            : []),
          body('原型演示 · 使用前请核对资料和假设', 18, false, '77736D'),
        ],
      },
    ],
  })
  return Packer.toBlob(doc)
}
export async function slidesFile(p: Project) {
  const { default: Pptx } = await import('pptxgenjs')
  const ppt = new Pptx()
  ppt.layout = 'LAYOUT_WIDE'
  ppt.author = 'Workbench'
  ppt.title = officeText(p.draft.title)
  const sections = memoSections(p.draft)
  if (p.draft.sources.length) sections.push({ title: '资料来源', text: refs(p).join('\n') })
  const pages = sections.flatMap(({ title, text }) => {
    const lines = officeText(text)
      .split('\n')
      .flatMap((line) => line.match(/.{1,28}/gu) || [''])
    const out = []
    for (let i = 0; i < lines.length; i += 5)
      out.push({ title: title + (i > 0 ? '（续）' : ''), text: lines.slice(i, i + 5).join('\n') })
    return out
  })
  for (const [i, page] of [{ title: officeText(p.draft.title), text: '' }, ...pages].entries()) {
    const slide = ppt.addSlide()
    slide.background = { color: '111110' }
    const fontFace = 'Microsoft YaHei'
    slide.addText(officeText(p.name) + '    /    ' + p.draft.kind, {
      x: 0.85,
      y: 0.55,
      w: 11.6,
      h: 0.48,
      fontFace,
      fontSize: 16,
      color: 'FFB574',
      margin: 0,
    })
    slide.addText(page.title, {
      x: 0.85,
      y: i ? 1.3 : 1.9,
      w: 11.6,
      h: i ? 1 : 2.9,
      fontFace,
      bold: true,
      fontSize: i ? 32 : 39,
      color: 'FBF9F4',
      margin: 0,
      fit: 'shrink',
    })
    if (page.text)
      slide.addText(page.text, {
        x: 0.85,
        y: 2.65,
        w: 11.6,
        h: 3.62,
        fontFace,
        fontSize: 24,
        paraSpaceAfter: 10,
        color: 'E1DDD7',
        margin: 0,
        valign: 'top',
        fit: 'shrink',
      })
    slide.addText('原型演示 · 使用前请核对资料和假设', {
      x: 0.85,
      y: 6.72,
      w: 9.8,
      h: 0.32,
      fontFace,
      fontSize: 12,
      color: 'ADAAA5',
      margin: 0,
    })
    slide.addText(String(i + 1).padStart(2, '0'), {
      x: 11.2,
      y: 6.72,
      w: 1.3,
      h: 0.32,
      align: 'right',
      fontSize: 13,
      fontFace: 'Arial',
      color: 'FFB574',
      margin: 0,
    })
  }
  return (await ppt.write({ outputType: 'blob' })) as Blob
}
