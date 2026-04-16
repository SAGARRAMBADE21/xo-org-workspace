"use client"

import { useState } from "react"
import { ChevronsUpDownIcon, PlusIcon, Trash2Icon, CheckIcon, GlobeIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useProfiles } from "@/hooks/openclaw/use-profiles"
import type { GatewayProfile } from "@/types/openclaw"

type Draft = Omit<GatewayProfile, "id" | "createdAt">

const DEFAULT_DRAFT: Draft = {
  name: "",
  url: "",
  token: "",
  mode: "ws",
  role: "operator",
  scopes: ["operator.read", "operator.write"],
  clientMode: "ui",
  timeoutSec: 30,
}

export function ProfileSwitcher() {
  const { profiles, activeProfile, createProfile, deleteProfile, activateProfile } = useProfiles()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async () => {
    if (!draft.name.trim() || !draft.url.trim()) {
      setError("Name and URL are required")
      return
    }
    setSaving(true)
    setError(null)
    try {
      await createProfile({
        ...draft,
        scopes: typeof draft.scopes === "string"
          ? (draft.scopes as unknown as string).split(/[,\s]+/).filter(Boolean)
          : draft.scopes,
      })
      setDialogOpen(false)
      setDraft(DEFAULT_DRAFT)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="inline-flex h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-xs text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <GlobeIcon className="size-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">
              {activeProfile ? activeProfile.name : "Env default"}
            </span>
          </div>
          <ChevronsUpDownIcon className="size-3 text-muted-foreground shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56" align="start">
          <DropdownMenuLabel>OpenClaw profiles</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => activateProfile(null)}>
            {!activeProfile && <CheckIcon className="size-3.5" />}
            <span className="flex-1">Env default</span>
          </DropdownMenuItem>
          {profiles.map((p) => (
            <DropdownMenuItem key={p.id} onClick={() => activateProfile(p.id)}>
              {activeProfile?.id === p.id && <CheckIcon className="size-3.5" />}
              <span className="flex-1 truncate">{p.name}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  deleteProfile(p.id).catch(() => { /* ignore */ })
                }}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2Icon className="size-3" />
              </button>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setDialogOpen(true)}>
            <PlusIcon className="size-3.5" />
            <span>New profile</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New gateway profile</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1">
              <Label htmlFor="profile-name">Name</Label>
              <Input id="profile-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Staging gateway" />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="profile-url">URL</Label>
              <Input id="profile-url" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} placeholder="https://openclaw.example.com" />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="profile-token">Token</Label>
              <Input id="profile-token" type="password" value={draft.token ?? ""} onChange={(e) => setDraft({ ...draft, token: e.target.value })} />
            </div>
            <div className="grid gap-1">
              <Label>Mode</Label>
              <Select value={draft.mode} onValueChange={(v) => setDraft({ ...draft, mode: v as Draft["mode"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ws">WebSocket v3</SelectItem>
                  <SelectItem value="direct">Direct HTTP</SelectItem>
                  <SelectItem value="gateway_proxy">Gateway proxy</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="profile-scopes">Scopes (comma or space separated)</Label>
              <Input
                id="profile-scopes"
                value={Array.isArray(draft.scopes) ? draft.scopes.join(" ") : String(draft.scopes)}
                onChange={(e) => setDraft({ ...draft, scopes: e.target.value.split(/[,\s]+/).filter(Boolean) })}
              />
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
