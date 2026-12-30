import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // relative asset paths, so the build works at any URL (e.g. GitHub Pages' /HeroCombatApplet/)
  base: './',
  plugins: [react()],
  // the duel, and the game
  build: { rolldownOptions: { input: ['index.html', 'patrol.html'] } },
})
