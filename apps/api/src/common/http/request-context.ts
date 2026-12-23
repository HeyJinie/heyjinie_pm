import type { Request } from 'express';
import { getRequestId } from './request-id';

/** Who made a request and from where. Passed to audit and session records. */
export interface RequestMeta {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export function requestMeta(req: Request & { id?: unknown }): RequestMeta {
  const userAgent = req.headers['user-agent'];
  return {
    requestId: getRequestId(req),
    // Honours TRUST_PROXY_HOPS via Express "trust proxy".
    ipAddress: req.ip ? req.ip.slice(0, 64) : null,
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : null,
  };
}
