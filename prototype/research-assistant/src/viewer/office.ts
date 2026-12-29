import { unzipSync } from 'fflate'

// Check the uncompressed size before asking an Office parser to expand it.
export function checkArchive(data: ArrayBuffer) {
  let size = 0
  unzipSync(new Uint8Array(data), {
    filter: (entry) => {
      size += entry.originalSize
      if (size > 150 * 1024 * 1024) throw new Error('文件解压后过大')
      return false
    },
  })
}
