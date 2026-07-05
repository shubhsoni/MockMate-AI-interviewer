import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

// vad-web loads its worklet/onnx/wasm assets from a CDN by default.
// We copy them into /vad/ so the app has no CDN dependency (see whisperStt.ts).
export default defineConfig({
  server: { port: 3000 },
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: [
        { src: 'node_modules/@ricky0123/vad-web/dist/vad.worklet.bundle.min.js', dest: 'vad' },
        { src: 'node_modules/@ricky0123/vad-web/dist/*.onnx', dest: 'vad' },
        { src: 'node_modules/onnxruntime-web/dist/*.wasm', dest: 'vad' },
        { src: 'node_modules/onnxruntime-web/dist/*.mjs', dest: 'vad' },
      ],
    }),
  ],
});
