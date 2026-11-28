import { Inventory, findProduct } from './inventory.ts';

export interface CartLine {
  slug: string;
  color: string;
  size: string;
  qty: number;
}

export class DomainError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class CartService {
  private carts = new Map<string, CartLine[]>();
  private next = 1;
  inventory: Inventory;

  constructor(inventory: Inventory) {
    this.inventory = inventory;
  }

  open(): string {
    const id = `cart-${this.next++}`;
    this.carts.set(id, []);
    return id;
  }

  lines(id: string): CartLine[] {
    const c = this.carts.get(id);
    if (!c) throw new DomainError('CART_NOT_FOUND', `No cart ${id}`);
    return c;
  }

  add(id: string, line: CartLine): CartLine[] {
    const cart = this.lines(id);
    const product = findProduct(line.slug);
    if (!product || !product.colors.includes(line.color) || !product.sizes.includes(line.size)) {
      throw new DomainError('UNKNOWN_VARIANT', `Unknown variant ${line.slug} ${line.color} / ${line.size}`);
    }
    const inCart = cart.find((l) => l.slug === line.slug && l.color === line.color && l.size === line.size)?.qty ?? 0;
    if (this.inventory.available(line.slug, line.color, line.size) < inCart + line.qty) {
      throw new DomainError('VARIANT_UNAVAILABLE', `${line.color} / ${line.size} is sold out`);
    }
    const existing = cart.find((l) => l.slug === line.slug && l.color === line.color && l.size === line.size);
    if (existing) existing.qty += line.qty;
    else cart.push({ ...line });
    return cart;
  }
}
