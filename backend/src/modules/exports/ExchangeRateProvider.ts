import { ExternalServiceError } from '../../core/errors/AppError.js';

export interface ExchangeRateProvider {
  /** UAH per 1 USD on the given date (YYYY-MM-DD). */
  usdToUah(date: string): Promise<number>;
}

/** Official National Bank of Ukraine rate, cached per date. */
export class NbuExchangeRateProvider implements ExchangeRateProvider {
  private readonly cache = new Map<string, number>();

  constructor(private readonly timeoutMs = 5000) {}

  async usdToUah(date: string): Promise<number> {
    const cached = this.cache.get(date);
    if (cached !== undefined) return cached;

    const url = new URL('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange');
    url.searchParams.set('valcode', 'USD');
    url.searchParams.set('date', date.replaceAll('-', ''));
    url.searchParams.set('json', '');

    let rate: unknown;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(this.timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as Array<{ rate?: unknown }>;
      rate = body[0]?.rate;
    } catch (err) {
      throw new ExternalServiceError('rate.unavailable', undefined, { reason: (err as Error).message });
    }
    if (typeof rate !== 'number' || !(rate > 0)) {
      throw new ExternalServiceError('rate.noRate');
    }
    this.cache.set(date, rate);
    return rate;
  }
}
