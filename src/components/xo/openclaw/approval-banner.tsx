"use client"

import { useState } from "react"
import { ShieldAlertIcon, CheckIcon, XIcon } from "lucide-react"
import { useApprovals } from "@/hooks/openclaw/use-approvals"
import { Button } from "@/components/ui/button"
import { ApprovalDialog } from "./approval-dialog"
import { cn } from "@/lib/utils"

const RISK_STYLES: Record<string, string> = {
  low: "border-border bg-muted/30 text-foreground",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-100",
  high: "border-red-500/50 bg-red-500/10 text-red-100",
}

export function ApprovalBanner() {
  const { pending, approve, reject } = useApprovals()
  const [dialogOpen, setDialogOpen] = useState(false)

  if (pending.length === 0) return null

  const request = pending[0]
  const style = RISK_STYLES[request.riskLevel ?? "medium"] ?? RISK_STYLES.medium

  return (
    <>
      <div className={cn("flex items-center gap-3 rounded-md border px-3 py-2", style)}>
        <ShieldAlertIcon className="size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{request.action}</div>
          {request.description && (
            <div className="text-xs text-current/80 truncate">{request.description}</div>
          )}
        </div>
        {pending.length > 1 && (
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="rounded-full bg-background/40 px-2 py-0.5 text-[10px] font-medium"
          >
            +{pending.length - 1} more
          </button>
        )}
        <Button size="sm" variant="ghost" onClick={() => reject(request.id)} className="h-7 gap-1">
          <XIcon className="size-3.5" />
          Reject
        </Button>
        <Button size="sm" onClick={() => approve(request.id)} className="h-7 gap-1">
          <CheckIcon className="size-3.5" />
          Approve
        </Button>
      </div>
      <ApprovalDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        requests={pending}
        onApprove={approve}
        onReject={reject}
      />
    </>
  )
}
