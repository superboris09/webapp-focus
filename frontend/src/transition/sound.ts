/** A short soft tone. One audio context is reused so notes do not pile up. */

let shared: AudioContext | null = null

export function playSoftChime(): void {
  const Ctx = window.AudioContext
  if (!Ctx) return
  try {
    shared ??= new Ctx()
    const ctx = shared
    const now = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.03, now + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(494, now)
    osc.frequency.exponentialRampToValueAtTime(370, now + 0.4)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.46)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
    }
    void ctx.resume()
  } catch {
    /* autoplay can block the tone; the note is still on screen */
  }
}
