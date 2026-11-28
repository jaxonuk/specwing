// Stands in for Electron's utilityProcess parentPort so the coordinator host can be tested under Node.
(process as any).parentPort = {
  on: (_ev: 'message', cb: (e: { data: unknown }) => void) => process.on('message', (data) => cb({ data })),
  postMessage: (m: unknown) => process.send?.(m),
};
await import('../../src/worker/host.ts');
