import { useState } from 'react'
import { fromFiles, type Directory, type Issuers } from './folder'
import { beginWatch, checkFolder, snapshot, stopWatch } from './monitor'

type Picker = (opts: { mode: 'read' }) => Promise<Directory>
export function Folder({ companies: issuers }: { companies: Issuers }) {
  const { reading, checking, summary, folder } = snapshot()
  const picker = (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker
  const [error, setError] = useState('')
  const disabled = !!reading || checking || !issuers.length
  async function select() {
    if (!picker) return
    setError('')
    try {
      const directory = await picker.call(window, { mode: 'read' })
      await beginWatch(directory, issuers)
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setError('未获得读取权限，可改用单次导入。')
    }
  }
  return (
    <div className="rp-folder">
      <div className="rp-actions">
        {folder ? (
          <>
            <b>监测中 · {folder}</b>
            <button disabled={!!reading || checking} onClick={() => void checkFolder()}>
              立即检查
            </button>
            <button onClick={stopWatch}>停止监测</button>
          </>
        ) : (
          <>
            {picker ? (
              <button disabled={disabled} onClick={select}>
                监测本地文件夹
              </button>
            ) : (
              <small>当前浏览器不支持连续读取，可单次导入。</small>
            )}
            <label className="rp-file">
              单次导入文件夹
              <input
                type="file"
                multiple
                disabled={disabled}
                ref={(node) => {
                  node?.setAttribute('webkitdirectory', '')
                }}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? [])
                  setError('')
                  if (files.length) void beginWatch(fromFiles(files), issuers, true)
                  e.target.value = ''
                }}
              />
            </label>
          </>
        )}
      </div>
      <small>
        按「{issuers[0]?.name ?? '公司名'}
        _2026Q3_公告.txt」命名，可换为公司代码及财报、访谈、研报、底稿或协作导出。仅检查授权时所选公司的顶层文件，匹配的原件会保存在当前浏览器的资料库。
        {!issuers.length && '请先选择公司。'}
      </small>
      {picker && (
        <small>
          授权后每 30
          秒只读检查一次，切换看板仍会检查。仅本标签页打开时有效，刷新即停止。文件删除不影响已接入的资料。
        </small>
      )}
      <p role="status" className={error || summary.includes('失败') ? 'rp-negative' : ''}>
        {error || summary}
      </p>
    </div>
  )
}
