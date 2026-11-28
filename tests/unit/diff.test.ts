import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUnifiedDiff, splitRows } from '../../src/shared/diff.ts';

const DIFF = `diff --git a/public/picker.js b/public/picker.js
index 1..2 100644
--- a/public/picker.js
+++ b/public/picker.js
@@ -40,3 +40,3 @@ function render() {
     const inStock = x;
-      if (!inStock) b.disabled = true;
+      b.disabled = !inStock;
     b.title = '';
diff --git a/docs/größe ✓.md b/docs/größe ✓.md
new file mode 100644
--- /dev/null
+++ b/docs/größe ✓.md
@@ -0,0 +1 @@
+# Größe
`;

test('parses files, hunks and line numbers including Unicode paths', () => {
  const files = parseUnifiedDiff(DIFF);
  assert.equal(files.length, 2);
  assert.equal(files[1]!.path, 'docs/größe ✓.md');
  assert.equal(files[1]!.isNew, true);
  const h = files[0]!.hunks[0]!;
  assert.deepEqual(h.lines.map((l) => [l.kind, l.oldNo, l.newNo]), [['context', 40, 40], ['del', 41, null], ['add', null, 41], ['context', 42, 42]]);
  const rows = splitRows(h);
  assert.equal(rows.length, 3);
  assert.equal(rows[1]!.left!.kind, 'del');
  assert.equal(rows[1]!.right!.kind, 'add');
});
