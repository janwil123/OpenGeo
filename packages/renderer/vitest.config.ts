import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // Test against the kernel source, not a possibly stale dist build.
      kernel: fileURLToPath(new URL('../kernel/src/index.ts', import.meta.url)),
    },
  },
});