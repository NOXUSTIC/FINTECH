/** Network calls: the fine-tuned model proxy (/api/chat) and the optional price lookup (/api/price). */
import { auth } from './auth';

export const MODEL_LABEL = 'ProAct finance-llm';
export const OFFLINE_LABEL = 'Built-in summary (model offline)';

export async function askModel(
  question: string,
  context: unknown
): Promise<{ text: string; provider: string; unverified: string[] | null } | null> {
  try {
    const token = await auth.accessToken();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 65000); // the server gives up at 55 s; CPU hosts can be slow
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ messages: [{ role: 'user', content: question }], computed: context }),
      signal: ctrl.signal,
    }).catch(() => null);
    clearTimeout(timer);
    if (!res || !res.ok) return null;
    const data = await res.json();
    if (typeof data?.text === 'string' && data.text.trim())
      return {
        text: data.text.trim(),
        provider: data.provider || MODEL_LABEL,
        unverified: Array.isArray(data.unverified) ? data.unverified.map(String) : null,
      };
  } catch {
    /* model unreachable: caller falls back to the deterministic summary */
  }
  return null;
}

export interface PriceOffer {
  name: string;
  price: number;
  store: string;
  stores: number;
  converted: boolean;
  lowest_before?: number;
  n_before: number;
}

/** Live price lookup. Only available when served by serve_local.py (pricing.py); returns null otherwise. */
export async function lookupPrice(query: string, currency: string): Promise<PriceOffer | null> {
  if (!query) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`/api/price?q=${encodeURIComponent(query)}&cur=${encodeURIComponent(currency)}`, { signal: ctrl.signal }).catch(() => null);
    clearTimeout(timer);
    if (!res || !res.ok || !(res.headers.get('content-type') || '').includes('json')) return null;
    const data = await res.json();
    if (data?.best && typeof data.best.price_user === 'number') {
      return {
        name: data.product || query,
        price: data.best.price_user,
        store: data.best.store || 'online store',
        stores: data.offers?.length || 1,
        converted: !!data.best.converted,
        lowest_before: data.history?.lowest_before,
        n_before: data.history?.n_before || 0,
      };
    }
  } catch {
    /* no price service */
  }
  return null;
}
