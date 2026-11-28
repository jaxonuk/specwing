# Northwind storefront (Specwing sample)

A tiny TypeScript storefront used by the Specwing offline demo. It has a product page with a
color and size picker, a cart API, and deterministic inventory fixtures:

| Variant     | Stock |
|-------------|-------|
| Black / S   | 4     |
| Black / M   | 0     |
| Black / L   | 2     |
| White / S   | 5     |
| White / M   | 3     |
| White / L   | 0     |

Run it with Node 22.18 or newer (no dependencies):

```
node src/server.ts        # http://127.0.0.1:4310
node --test "tests/*.test.ts"
```

`specwing.json` declares the repository-approved checks Specwing runs against each candidate revision.
