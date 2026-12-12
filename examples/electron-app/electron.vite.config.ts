import path from 'node:path';
import {defineConfig} from 'electron-vite';
import solid from 'vite-plugin-solid';

const distDir = path.resolve(__dirname, 'dist');

export default defineConfig(({command}) => ({
    main: {
        build: {
            outDir: distDir,
            emptyOutDir: command === 'build',
            lib: {entry: 'src/main/index.ts', formats: ['cjs']},
            rollupOptions: {output: {entryFileNames: 'main.js'}},
        },
    },
    preload: {
        build: {
            outDir: distDir,
            emptyOutDir: false,
            lib: {entry: 'src/preload/index.ts', formats: ['cjs']},
            rollupOptions: {output: {entryFileNames: 'preload.js'}},
        },
    },
    renderer: {
        plugins: [solid()],
        css: {
            modules: {
                generateScopedName: '[local]--[hash:base64:5]',
            },
        },
        build: {
            outDir: path.resolve(distDir, 'renderer'),
            emptyOutDir: true,
            rollupOptions: {
                input: path.resolve(__dirname, 'src/renderer/index.html'),
            },
        },
    },
}));
