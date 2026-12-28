import { defineConfig } from 'vite'
// A relatív útvonalak miatt bármilyen címről kiszolgálható, később a Tauri is ezt a mappát kapja.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 } })
