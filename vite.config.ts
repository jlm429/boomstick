import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/boomstick/',
  plugins: [react()],
  optimizeDeps: { include: ['three/addons/loaders/GLTFLoader.js', 'three-mesh-bvh'] },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
});
