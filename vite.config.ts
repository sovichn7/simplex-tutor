import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the built `dist` folder works from any web address,
  // including a subfolder on a university server (e.g. https://example.edu/~prof/simplex/).
  base: './',
})
