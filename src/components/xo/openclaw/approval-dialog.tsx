"use client"

import { CheckIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { ApprovalRequest } from "@/types/openclaw"
import { cn } from "@/lib/utils"

const RISK_STYLES: Record<string, string> = {
  low: "text-muted-foreground",
  medium: "text-amber-400",
  high: "text-red-400",
}

export function ApprovalDialog({
  open,
  onOpenChange,
  requests,
  onApprove,
  onReject,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  requests: ApprovalRequest[]
  onApprove: (id: string) => void
  onReject: (id: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Pending approvals</DialogTitle>
          <DialogDescription>
            {requests.length} action{requests.length === 1 ? "" : "s"} awaiting your decision.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh]">
          <div className="space-y-3 pr-2">
            {requests.map((r) => (
              <div key={r.id} className="rounded-md border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{r.action}</div>
                    {r.description && (
                      <div className="text-xs text-muted-foreground">{r.description}</div>
                    )}
                    <div className={cn("mt-1 text-[10px] font-medium uppercase", RISK_STYLES[r.riskLevel ?? "medium"])}>
                      Risk: {r.riskLevel ?? "medium"}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button size="sm" variant="ghost" onClick={() => onReject(r.id)} className="h-7 gap-1">
                      <XIcon className="size-3" />
                      Reject
                    </Button>
                    <Button size="sm" onClick={() => onApprove(r.id)} className="h-7 gap-1">
                      <CheckIcon className="size-3" />
                      Approve
                    </Button>
                  </div>
                </div>
                {r.details && Object.keys(r.details).length > 0 && (
                  <pre className="mt-2 max-h-40 overflow-auto rounded bg-muted/40 p-2 text-[10px] font-mono text-muted-foreground">
                    {JSON.stringify(r.details, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
