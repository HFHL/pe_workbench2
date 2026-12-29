import { currentRelease, memoText } from './core'
import type { Project } from './types'
import { docFile, slidesFile } from './files'
import { workbook } from './workbook'

export async function downloadProject(p: Project, format: string) {
  const isModel = format === 'xlsx'
  const blob = isModel
    ? new Blob([new Uint8Array(workbook(p))], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
    : format === 'pptx'
      ? await slidesFile(p)
      : format === 'docx'
        ? await docFile(p)
        : new Blob([memoText(p)], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = (
    p.name +
    '-' +
    (isModel ? '情景测算' : p.draft.kind + (currentRelease(p) ? '-V' + p.releases.length : '-草稿')) +
    '.' +
    format
  ).replace(/[/\\:*?"<>|]/g, '-')
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
