// Variant picker for the product page.
(async function () {
  const slug = location.pathname.split('/').pop();
  const product = await (await fetch(`/api/products/${slug}`)).json();
  const state = { color: product.colors[0], size: null, cartId: null };

  const colorsEl = document.getElementById('colors');
  const sizesEl = document.getElementById('sizes');
  const messageEl = document.getElementById('message');
  document.getElementById('price').textContent = `$${product.price}`;

  for (const color of product.colors) {
    const b = document.createElement('button');
    b.textContent = color;
    b.dataset.color = color;
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => {
      state.color = color;
      render();
    });
    colorsEl.appendChild(b);
  }

  for (const size of product.sizes) {
    const b = document.createElement('button');
    b.textContent = size;
    b.dataset.size = size;
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => {
      state.size = size;
      render();
    });
    sizesEl.appendChild(b);
  }

  function render() {
    document.getElementById('hero').className = 'swatch ' + state.color.toLowerCase();
    for (const b of colorsEl.children) b.setAttribute('aria-checked', String(b.dataset.color === state.color));
    const stock = product.stock[state.color] || {};
    for (const b of sizesEl.children) {
      const inStock = (stock[b.dataset.size] || 0) > 0;
      if (!inStock) b.disabled = true;
      b.title = inStock ? '' : 'Sold out in ' + state.color;
      if (!inStock && state.size === b.dataset.size) state.size = null;
      b.setAttribute('aria-checked', String(b.dataset.size === state.size));
    }
  }

  document.getElementById('add-to-cart').addEventListener('click', async () => {
    messageEl.textContent = '';
    if (!state.size) {
      messageEl.textContent = 'Choose a size first.';
      return;
    }
    if (!state.cartId) state.cartId = (await (await fetch('/api/carts', { method: 'POST' })).json()).id;
    const res = await fetch(`/api/carts/${state.cartId}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug, color: state.color, size: state.size, qty: 1 }),
    });
    const body = await res.json();
    if (!res.ok) {
      messageEl.textContent = body.message || 'Could not add to cart.';
      return;
    }
    document.getElementById('cart-lines').innerHTML = body.lines
      .map((l) => `<li>${l.color} / ${l.size} × ${l.qty}</li>`)
      .join('');
  });

  render();
})();
