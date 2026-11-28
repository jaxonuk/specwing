# Show a low-stock badge

**Repository:** Northwind storefront (sample)

When a selected variant has 1–3 units left, show "Only N left" under the size buttons. Hide the message for variants with more stock and for sold-out variants. The message must update when the shopper changes color or size.

Suggested acceptance:

- Selecting White / M (3 in stock) shows "Only 3 left".
- Selecting White / S (5 in stock) shows no low-stock message.
- Switching from White / M to Black / L (2 in stock) updates the message to "Only 2 left".

This ticket is intentionally not covered by the demo fixture. Use a worker with a live Codex, Claude Code or Antigravity connection.
