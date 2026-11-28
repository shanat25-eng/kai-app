import { useEffect, useRef, useState } from 'react'
import { Eraser, CheckCheck } from 'lucide-react'

/**
 * Canvas-based signature pad — works with mouse (desktop) and touch (mobile).
 * Calls onSignatureChange(dataUrl) when user saves, onSignatureChange(null) when cleared.
 */
export default function SignaturePad({ onSignatureChange, height = 130 }) {
  const canvasRef = useRef(null)
  const [hasMark, setHasMark] = useState(false)
  const [saved, setSaved] = useState(false)

  // Initialise canvas and wire all drawing events in one effect
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr

    const ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    let drawing = false
    let last = null

    function pos(e) {
      const r = canvas.getBoundingClientRect()
      if (e.touches) return { x: e.touches[0].clientX - r.left, y: e.touches[0].clientY - r.top }
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    function onStart(e) {
      e.preventDefault()
      drawing = true
      last = pos(e)
    }

    function onMove(e) {
      e.preventDefault()
      if (!drawing) return
      const p = pos(e)
      ctx.beginPath()
      ctx.moveTo(last.x, last.y)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
      last = p
      setHasMark(true)
      setSaved(false)
    }

    function onStop() { drawing = false }

    const opts = { passive: false }
    canvas.addEventListener('mousedown', onStart)
    canvas.addEventListener('mousemove', onMove)
    canvas.addEventListener('mouseup', onStop)
    canvas.addEventListener('mouseleave', onStop)
    canvas.addEventListener('touchstart', onStart, opts)
    canvas.addEventListener('touchmove', onMove, opts)
    canvas.addEventListener('touchend', onStop, opts)

    return () => {
      canvas.removeEventListener('mousedown', onStart)
      canvas.removeEventListener('mousemove', onMove)
      canvas.removeEventListener('mouseup', onStop)
      canvas.removeEventListener('mouseleave', onStop)
      canvas.removeEventListener('touchstart', onStart)
      canvas.removeEventListener('touchmove', onMove)
      canvas.removeEventListener('touchend', onStop)
    }
  }, []) // runs once on mount

  function clear() {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, rect.width, rect.height)
    setHasMark(false)
    setSaved(false)
    onSignatureChange(null)
  }

  function save() {
    const dataUrl = canvasRef.current.toDataURL('image/png')
    setSaved(true)
    onSignatureChange(dataUrl)
  }

  return (
    <div className="space-y-2" dir="rtl">
      <canvas
        ref={canvasRef}
        className="w-full cursor-crosshair rounded-lg border-2 border-dashed border-slate-300 bg-white"
        style={{ height, touchAction: 'none', display: 'block' }}
      />
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={clear}
          disabled={!hasMark}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Eraser className="h-3.5 w-3.5" />
          נקה חתימה
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!hasMark}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            saved
              ? 'bg-green-50 text-green-700 border border-green-200'
              : 'bg-brand-600 text-white hover:bg-brand-700'
          }`}
        >
          {saved && <CheckCheck className="h-3.5 w-3.5" />}
          {saved ? 'חתימה נשמרה' : 'שמור חתימה'}
        </button>
      </div>
    </div>
  )
}
