import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  workers: 1, // one GPU: parallel pages would skew timing and starve each other
  use: {
    baseURL: 'http://127.0.0.1:5190',
    channel: 'msedge',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'npx vite --port 5190 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:5190', reuseExistingServer: true },
})
