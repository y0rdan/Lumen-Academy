import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { apiDevPlugin } from './vite.api'

export default defineConfig({
  plugins: [tailwindcss(), react(), apiDevPlugin()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
