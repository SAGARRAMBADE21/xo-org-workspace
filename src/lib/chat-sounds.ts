"use client"

let ctx: AudioContext | null = null
let enabled = true
let unlocked = false

function ensureCtx(): AudioContext | null {
  if (typeof window === "undefined") return null
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  return ctx
}

function unlock() {
  const ac = ensureCtx()
  if (!ac) return
  if (ac.state === "suspended") ac.resume().catch(() => {})
  // Play a silent buffer to unlock on iOS/Safari
  try {
    const buf = ac.createBuffer(1, 1, 22050)
    const src = ac.createBufferSource()
    src.buffer = buf
    src.connect(ac.destination)
    src.start(0)
  } catch { /* ignore */ }
  unlocked = true
}

if (typeof window !== "undefined") {
  const handler = () => {
    unlock()
    if (unlocked) {
      window.removeEventListener("pointerdown", handler)
      window.removeEventListener("keydown", handler)
      window.removeEventListener("touchstart", handler)
    }
  }
  window.addEventListener("pointerdown", handler, { capture: true })
  window.addEventListener("keydown", handler, { capture: true })
  window.addEventListener("touchstart", handler, { capture: true })
}

function getCtx(): AudioContext | null {
  const ac = ensureCtx()
  if (!ac) return null
  if (ac.state === "suspended") ac.resume().catch(() => {})
  return ac
}

function tone({
  freq,
  duration = 0.12,
  type = "sine",
  volume = 0.15,
  sweepTo,
}: {
  freq: number
  duration?: number
  type?: OscillatorType
  volume?: number
  sweepTo?: number
}) {
  if (!enabled) return
  const ac = getCtx()
  if (!ac) return
  try {
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.type = type
    const t0 = ac.currentTime
    osc.frequency.setValueAtTime(freq, t0)
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(sweepTo, 1), t0 + duration)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), t0 + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
    osc.connect(gain).connect(ac.destination)
    osc.start(t0)
    osc.stop(t0 + duration + 0.02)
  } catch { /* ignore */ }
}

export const chatSounds = {
  setEnabled(v: boolean) {
    enabled = v
    if (typeof window !== "undefined") localStorage.setItem("xo-sound-enabled", v ? "1" : "0")
  },
  isEnabled() {
    if (typeof window !== "undefined") {
      const v = localStorage.getItem("xo-sound-enabled")
      if (v !== null) enabled = v === "1"
    }
    return enabled
  },
  send() {
    tone({ freq: 520, sweepTo: 880, duration: 0.12, type: "triangle", volume: 0.18 })
  },
  receive() {
    tone({ freq: 660, duration: 0.09, type: "sine", volume: 0.16 })
    setTimeout(() => tone({ freq: 880, duration: 0.12, type: "sine", volume: 0.16 }), 80)
  },
  typing() {
    tone({ freq: 1200, duration: 0.03, type: "square", volume: 0.05 })
  },
  error() {
    tone({ freq: 220, sweepTo: 140, duration: 0.24, type: "sawtooth", volume: 0.15 })
  },
  taskComplete() {
    tone({ freq: 740, duration: 0.08, type: "sine", volume: 0.16 })
    setTimeout(() => tone({ freq: 988, duration: 0.12, type: "sine", volume: 0.16 }), 90)
  },
}
