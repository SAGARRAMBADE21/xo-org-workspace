"use client"

import { useState } from "react"
import { CalendarClockIcon, PlusIcon, RefreshCwIcon } from "lucide-react"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import { CronTable } from "@/components/xo/openclaw/cron-table"
import { CronCreateDialog } from "@/components/xo/openclaw/cron-create-dialog"
import { useCron } from "@/hooks/openclaw/use-cron"

export default function CronPage() {
  const { refresh } = useCron()
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <>
      <SiteHeader title="Scheduled jobs" />
      <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClockIcon className="size-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Gateway cron jobs</h2>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refresh()} className="gap-1">
              <RefreshCwIcon className="size-3.5" />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setDialogOpen(true)} className="gap-1">
              <PlusIcon className="size-3.5" />
              New job
            </Button>
          </div>
        </div>

        <CronTable />

        <CronCreateDialog open={dialogOpen} onOpenChange={setDialogOpen} />
      </div>
    </>
  )
}
