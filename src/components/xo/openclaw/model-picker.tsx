"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useModels, useSessionModel } from "@/hooks/openclaw/use-models"

export function ModelPicker({ sessionKey }: { sessionKey: string | null }) {
  const { models, loaded } = useModels()
  const { model, setModel } = useSessionModel(sessionKey)

  if (!loaded || models.length === 0) return null

  return (
    <Select
      value={model ?? ""}
      onValueChange={(v) => setModel(v === "" ? null : v).catch(() => { /* surfaced via next refresh */ })}
    >
      <SelectTrigger className="h-7 min-w-[8rem] text-xs">
        <SelectValue placeholder="Model" />
      </SelectTrigger>
      <SelectContent>
        {models.map((m) => (
          <SelectItem key={m.value} value={m.value} className="text-xs">
            <span className="font-medium">{m.label}</span>
            {m.provider && <span className="ml-2 text-muted-foreground">· {m.provider}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
