import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/unit/**/*.test.js', 'tests/parity/**/*.test.js'], testTimeout: 60000 } });
