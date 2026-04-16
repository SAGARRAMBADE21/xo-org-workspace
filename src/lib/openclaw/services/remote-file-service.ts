"use client"

import type { OpenClawGatewayClient } from '../protocol/gateway-client';
import type { FileEntry, FileStat } from '@/types/openclaw';

export class RemoteFileService {
  constructor(private gateway: OpenClawGatewayClient) {}

  async list(path: string): Promise<FileEntry[]> {
    const result = await this.gateway.request('workspace.list', { path });
    return result as FileEntry[];
  }

  async read(path: string): Promise<string> {
    const result = await this.gateway.request('workspace.read', { path });
    return (result as { content: string }).content ?? (result as unknown as string);
  }

  async write(path: string, content: string): Promise<void> {
    await this.gateway.request('workspace.write', { path, content });
  }

  async delete(path: string): Promise<void> {
    await this.gateway.request('workspace.delete', { path });
  }

  async stat(path: string): Promise<FileStat> {
    const result = await this.gateway.request('workspace.stat', { path });
    return result as FileStat;
  }

  async rename(oldPath: string, newPath: string): Promise<void> {
    await this.gateway.request('workspace.rename', { oldPath, newPath });
  }
}
