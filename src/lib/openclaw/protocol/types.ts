export interface ReqFrame {
  type: 'req';
  id: string;
  method: string;
  params: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface ResFrame {
  type: 'res';
  id: string;
  ok?: boolean;
  payload?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface EventFrame {
  type: 'event';
  event: string;
  payload: Record<string, unknown>;
  seq?: string;
  stateVersion?: string;
}

export type Frame = ReqFrame | ResFrame | EventFrame;

export interface ConnectionConfig {
  url: string;
  token: string | null;
  clientId: string;
  clientMode: string;
  role: string;
  scopes: string[];
}
