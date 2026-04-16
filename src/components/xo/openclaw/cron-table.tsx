"use client"

import { useState } from "react"
import { Trash2Icon, PlayIcon, PauseIcon } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useCron } from "@/hooks/openclaw/use-cron"
import { cn } from "@/lib/utils"

function formatTime(ms?: number): string {
  if (!ms) return "—"
  const d = new Date(ms)
  return d.toLocaleString()
}

export function CronTable() {
  const { jobs, update, remove } = useCron(10_000)
  const [renaming, setRenaming] = useState<Record<string, string>>({})

  if (jobs.length === 0) {
    return (
      <div className="rounded-md border p-6 text-center text-sm text-muted-foreground">
        No scheduled jobs. Create one to get started.
      </div>
    )
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Schedule</TableHead>
            <TableHead>Target</TableHead>
            <TableHead>State</TableHead>
            <TableHead>Next run</TableHead>
            <TableHead className="w-24" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {jobs.map((j) => {
            const paused = j.state === "paused" || j.state === "disabled"
            return (
              <TableRow key={j.id}>
                <TableCell>
                  {renaming[j.id] !== undefined ? (
                    <Input
                      value={renaming[j.id]}
                      autoFocus
                      onChange={(e) => setRenaming({ ...renaming, [j.id]: e.target.value })}
                      onBlur={async () => {
                        const name = renaming[j.id]
                        const copy = { ...renaming }
                        delete copy[j.id]
                        setRenaming(copy)
                        if (name.trim() && name !== j.name) {
                          await update({ id: j.id, name: name.trim() }).catch(() => { /* ignore */ })
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur()
                        if (e.key === "Escape") {
                          const copy = { ...renaming }
                          delete copy[j.id]
                          setRenaming(copy)
                        }
                      }}
                      className="h-7"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRenaming({ ...renaming, [j.id]: j.name })}
                      className="text-left hover:underline"
                    >
                      {j.name}
                    </button>
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs">{j.schedule}</TableCell>
                <TableCell className="font-mono text-xs">{j.target}</TableCell>
                <TableCell>
                  <span className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-medium",
                    paused
                      ? "bg-muted text-muted-foreground"
                      : "bg-primary/15 text-primary"
                  )}>
                    {j.state ?? "active"}
                  </span>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatTime(j.nextRunMs)}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={paused ? "Enable" : "Pause"}
                      onClick={() => update({ id: j.id, state: paused ? "active" : "paused" }).catch(() => { /* ignore */ })}
                    >
                      {paused ? <PlayIcon className="size-3.5" /> : <PauseIcon className="size-3.5" />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      aria-label="Delete"
                      onClick={() => remove(j.id).catch(() => { /* ignore */ })}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
