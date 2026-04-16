"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useCron } from "@/hooks/openclaw/use-cron"

export function CronCreateDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const { create } = useCron()
  const [name, setName] = useState("")
  const [schedule, setSchedule] = useState("*/30 * * * *")
  const [target, setTarget] = useState("")
  const [paramsJson, setParamsJson] = useState("{}")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async () => {
    if (!name.trim() || !schedule.trim() || !target.trim()) {
      setError("name, schedule, target are required")
      return
    }
    let params: Record<string, unknown> | undefined
    try {
      params = paramsJson.trim() ? JSON.parse(paramsJson) : undefined
    } catch {
      setError("Invalid params JSON")
      return
    }
    setBusy(true)
    setError(null)
    try {
      await create({ name: name.trim(), schedule: schedule.trim(), target: target.trim(), params })
      onOpenChange(false)
      setName("")
      setTarget("")
      setParamsJson("{}")
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New scheduled job</DialogTitle>
          <DialogDescription>Recurring gateway call via cron schedule.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1">
            <Label htmlFor="cron-name">Name</Label>
            <Input id="cron-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Daily digest" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cron-schedule">Schedule</Label>
            <Input id="cron-schedule" value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="*/30 * * * *" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cron-target">Target</Label>
            <Input id="cron-target" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="agent:aria:default" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cron-params">Params JSON</Label>
            <Textarea
              id="cron-params"
              className="min-h-20 font-mono text-xs"
              value={paramsJson}
              onChange={(e) => setParamsJson(e.target.value)}
            />
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={busy}>{busy ? "Creating..." : "Create"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
