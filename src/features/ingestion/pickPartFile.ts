import { readFileAsText, readFileAsUint8Array } from '../../utils/readBlob'

export interface PickedPartFile {
  file: File
  filename: string
}

export function pickPartFilesWeb(): Promise<PickedPartFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.svg,.dxf,image/svg+xml,application/dxf'
    input.multiple = true
    input.style.display = 'none'
    document.body.appendChild(input)

    let settled = false
    const finish = (result: PickedPartFile[]) => {
      if (settled) return
      settled = true
      window.removeEventListener('focus', onWindowFocus)
      input.remove()
      resolve(result)
    }

    input.addEventListener('change', () => {
      const files = input.files
      if (!files?.length) {
        finish([])
        return
      }
      finish(
        Array.from(files).map((file) => ({
          file,
          filename: file.name,
        })),
      )
    })

    input.addEventListener('cancel', () => finish([]))

    const onWindowFocus = () => {
      window.setTimeout(() => {
        if (!settled && !input.files?.length) finish([])
      }, 300)
    }
    window.addEventListener('focus', onWindowFocus)

    input.click()
  })
}

export async function readPartFile(file: File): Promise<{ text: string; bytes: Uint8Array }> {
  const [text, bytes] = await Promise.all([readFileAsText(file), readFileAsUint8Array(file)])
  return { text, bytes }
}

/** @deprecated Use pickPartFilesWeb */
export function pickSvgFilesWeb(): Promise<PickedPartFile[]> {
  return pickPartFilesWeb()
}

/** @deprecated Use readPartFile */
export async function readSvgFile(file: File): Promise<{ text: string; bytes: Uint8Array }> {
  return readPartFile(file)
}
