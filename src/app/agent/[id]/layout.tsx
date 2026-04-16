import { AppSidebar } from "@/components/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { OpenClawEventProvider } from "@/components/xo/openclaw/openclaw-event-provider"
import { GatewayAutoConnect } from "@/components/xo/openclaw/gateway-auto-connect"
import { findAgent } from "@/lib/find-agent"
import { notFound } from "next/navigation"

export default async function AgentLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const agent = findAgent(id)
  if (!agent) notFound()

  return (
    <SidebarProvider
      className="h-screen overflow-hidden"
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" />
      <SidebarInset className="overflow-y-auto">
        <OpenClawEventProvider />
        <GatewayAutoConnect />
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
