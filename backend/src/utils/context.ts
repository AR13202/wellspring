import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContext {
  requestId: string;
  tenantId?: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContext>();
