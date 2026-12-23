/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [vue(), dts({ bundleTypes: true, entryRoot: 'src', include: ['src'], tsconfigPath: './tsconfig.json' })],
  build: {
    license: { fileName: 'THIRD_PARTY_NOTICES.md' },
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'vue-mail-designer',
    },
    commonjsOptions: { esmExternals: ['vue', 'pinia'] },
    rolldownOptions: {
      external: ['vue', 'pinia', 'zod', /^@tiptap\//, 'vue-advanced-cropper'],
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    passWithNoTests: true,
  },
})
