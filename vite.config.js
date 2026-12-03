import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],

  /*
   * Vitest transforms test files with esbuild before the React plugin sees
   * them, which leaves `.test.jsx` on the classic runtime and `React`
   * undefined. Vite 8 itself builds with oxc and warns if esbuild options are
   * set, so this is scoped to the test run alone.
   */
  ...(mode === 'test' ? { esbuild: { jsx: 'automatic', jsxImportSource: 'react' } } : {}),
  // `npm run dev` serves the client; the API lives on the Node server.
  server: {
    proxy: { '/api': { target: process.env.API_URL ?? 'http://localhost:3000', changeOrigin: false } },
  },
  resolve: {
    alias: { '@': new URL('./src', import.meta.url).pathname },
  },
  test: {
    /*
     * jsdom for everything. The logic suite does not need a DOM, but splitting
     * environments by glob is deprecated in Vitest 3 and the workarounds cost
     * more than the second it saves. `src/test/setup.js` supplies a
     * localStorage when jsdom's own is unusable.
     */
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}', 'server/**/*.test.js'],
    restoreMocks: true,
  },
}))
