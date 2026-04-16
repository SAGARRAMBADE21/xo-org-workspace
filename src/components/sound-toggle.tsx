"use client"

import { useEffect, useState } from "react"
import { Volume2Icon, VolumeXIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { chatSounds } from "@/lib/chat-sounds"

export function SoundToggle() {
  const [enabled, setEnabled] = useState(true)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setEnabled(chatSounds.isEnabled())
    setMounted(true)
  }, [])

  const toggle = () => {
    const next = !enabled
    setEnabled(next)
    chatSounds.setEnabled(next)
    if (next) chatSounds.receive()
  }

  if (!mounted) return null

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={enabled ? "Mute sounds" : "Unmute sounds"}
      onClick={toggle}
      className="size-8"
    >
      {enabled ? <Volume2Icon className="size-4" /> : <VolumeXIcon className="size-4" />}
    </Button>
  )
}
