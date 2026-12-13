/// <reference types="vitest" />
/// <reference types="vite/client" />

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: [
      'src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
      'supabase/functions/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
    ],
    globals: true,
    css: true,
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
      // Edge functions import npm packages with Deno's `npm:` specifier;
      // under vitest they resolve to the same packages in node_modules.
      'npm:pdf-lib@1.17.1': 'pdf-lib',
      'npm:resend@4.8.0': 'resend',
      'https://esm.sh/@supabase/supabase-js@2.80.0': '@supabase/supabase-js',
      'npm:date-fns@3.6.0': 'date-fns',
    },
  },
});