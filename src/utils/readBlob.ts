/**
 * Read blob as ArrayBuffer with FileReader fallback (mobile Safari / older WebViews).
 */
export async function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer()
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'))
    reader.readAsArrayBuffer(blob)
  })
}

export async function readFileAsText(file: File): Promise<string> {
  const buffer = await readBlobAsArrayBuffer(file)
  return new TextDecoder('utf-8').decode(buffer)
}

export async function readFileAsUint8Array(file: File): Promise<Uint8Array> {
  const buffer = await readBlobAsArrayBuffer(file)
  return new Uint8Array(buffer)
}
