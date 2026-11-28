// Deterministic inventory fixtures for the Specwing sample storefront.

export interface Variant {
  sku: string;
  color: string;
  size: string;
}

export interface Product {
  slug: string;
  name: string;
  price: number;
  colors: string[];
  sizes: string[];
}

export const PRODUCTS: Product[] = [
  { slug: 'classic-tee', name: 'Classic Tee', price: 24, colors: ['Black', 'White'], sizes: ['S', 'M', 'L'] },
];

const SEED: Record<string, number> = {
  'classic-tee/Black/S': 4,
  'classic-tee/Black/M': 0,
  'classic-tee/Black/L': 2,
  'classic-tee/White/S': 5,
  'classic-tee/White/M': 3,
  'classic-tee/White/L': 0,
};

export class Inventory {
  private stock = new Map<string, number>();

  constructor(seed: Record<string, number> = SEED) {
    for (const [k, v] of Object.entries(seed)) this.stock.set(k, v);
  }

  key(slug: string, color: string, size: string): string {
    return `${slug}/${color}/${size}`;
  }

  available(slug: string, color: string, size: string): number {
    return this.stock.get(this.key(slug, color, size)) ?? 0;
  }

  /** Record a sale that happened elsewhere (another shopper, a POS). */
  sell(slug: string, color: string, size: string, qty = 1): void {
    const k = this.key(slug, color, size);
    this.stock.set(k, Math.max(0, (this.stock.get(k) ?? 0) - qty));
  }

  stockFor(slug: string): Record<string, Record<string, number>> {
    const p = PRODUCTS.find((x) => x.slug === slug);
    if (!p) return {};
    const out: Record<string, Record<string, number>> = {};
    for (const c of p.colors) {
      out[c] = {};
      for (const s of p.sizes) out[c][s] = this.available(slug, c, s);
    }
    return out;
  }
}

export function findProduct(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}
