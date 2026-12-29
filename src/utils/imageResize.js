// Shrinks a picked image (logo / stamp) in the browser so it stays small: at most `maxSide` px, PNG when it is
// small enough (keeps a transparent background), otherwise JPEG. Returns a data URL.
export function shrinkImageFile(file, { maxSide = 480, maxChars = 200_000 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        const w = Math.max(1, Math.round(img.width * scale)); const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, w, h)
        let out = canvas.toDataURL('image/png')
        if (out.length > maxChars) {
          ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h)
          for (const q of [0.85, 0.7, 0.55]) { out = canvas.toDataURL('image/jpeg', q); if (out.length <= maxChars) break }
        }
        resolve(out)
      } catch (err) { reject(err) } finally { URL.revokeObjectURL(url) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image-unreadable')) }
    img.src = url
  })
}
