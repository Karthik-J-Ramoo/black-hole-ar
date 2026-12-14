import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// getUserMedia needs a secure context, so the dev server always runs over HTTPS
// (self-signed), which also makes `vite --host` usable from a phone on the LAN.
export default defineConfig({
  plugins: [basicSsl()],
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
