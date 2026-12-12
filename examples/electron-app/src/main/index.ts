import {app, BrowserWindow, dialog, ipcMain, shell} from 'electron';
import {existsSync, type FSWatcher, readFileSync, watch, writeFileSync} from 'node:fs';
import path from 'node:path';
import type {FilePayload} from '../preload/bridge';

let mainWindow: BrowserWindow | null = null;
let activeWatcher: FSWatcher | null = null;
let watchedPath: string | null = null;
let ignoreWatchUntil = 0;

function resolveDefaultSamplePath(): string | null {
    const cliMindArg = process.argv.slice(1).find(arg => arg.endsWith('.mind') && existsSync(arg));
    if (cliMindArg) return path.resolve(cliMindArg);

    const candidates = [
        path.resolve(__dirname, '../ai-edit-review.mind'),
        path.resolve(__dirname, '../../ai-edit-review.mind'),
        path.resolve(process.cwd(), '../ai-edit-review.mind'),
    ];
    for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
    }
    return null;
}

function startWatchingFile(filePath: string | null) {
    if (activeWatcher) {
        activeWatcher.close();
        activeWatcher = null;
    }
    watchedPath = filePath;
    if (!filePath || !existsSync(filePath)) return;

    let debounceTimer: NodeJS.Timeout | null = null;
    activeWatcher = watch(filePath, () => {
        if (Date.now() < ignoreWatchUntil) return;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            if (!watchedPath || !existsSync(watchedPath) || !mainWindow || mainWindow.isDestroyed()) return;
            try {
                const text = readFileSync(watchedPath, 'utf8');
                const payload: FilePayload = {
                    filePath: watchedPath,
                    fileName: path.basename(watchedPath),
                    text,
                };
                mainWindow.webContents.send('mind:externalChange', payload);
            } catch {
                // Ignore transient partial write errors
            }
        }, 120);
    });
}

function registerIpcHandlers() {
    ipcMain.handle('mind:loadInitial', (): FilePayload => {
        const samplePath = resolveDefaultSamplePath();
        if (samplePath) {
            const text = readFileSync(samplePath, 'utf8');
            startWatchingFile(samplePath);
            return {
                filePath: samplePath,
                fileName: path.basename(samplePath),
                text,
            };
        }
        return {
            filePath: null,
            fileName: 'untitled.mind',
            text: '// .mind format v2 — https://zipmind.io\n1. "Central Topic"#{"id":"root0001"}#\n${"formatVersion":2,"id":"00000000-0000-4000-8000-000000000001"}$\n',
        };
    });

    ipcMain.handle('mind:openFile', async (): Promise<FilePayload | null> => {
        if (!mainWindow) return null;
        const result = await dialog.showOpenDialog(mainWindow, {
            title: 'Open .mind Document',
            filters: [{name: 'Mind Map (.mind)', extensions: ['mind']}],
            properties: ['openFile'],
        });
        if (result.canceled || result.filePaths.length === 0) return null;
        const chosen = result.filePaths[0];
        const text = readFileSync(chosen, 'utf8');
        startWatchingFile(chosen);
        return {
            filePath: chosen,
            fileName: path.basename(chosen),
            text,
        };
    });

    ipcMain.handle('mind:saveFile', async (_event, currentPath: string | null, text: string) => {
        let targetPath = currentPath;
        if (!targetPath) {
            if (!mainWindow) return null;
            const picked = await dialog.showSaveDialog(mainWindow, {
                title: 'Save .mind Document',
                defaultPath: 'untitled.mind',
                filters: [{name: 'Mind Map (.mind)', extensions: ['mind']}],
            });
            if (picked.canceled || !picked.filePath) return null;
            targetPath = picked.filePath;
        }
        ignoreWatchUntil = Date.now() + 400;
        writeFileSync(targetPath, text, 'utf8');
        startWatchingFile(targetPath);
        return {
            filePath: targetPath,
            fileName: path.basename(targetPath),
        };
    });

    ipcMain.handle('mind:saveFileAs', async (_event, text: string) => {
        if (!mainWindow) return null;
        const picked = await dialog.showSaveDialog(mainWindow, {
            title: 'Save .mind Document As',
            defaultPath: watchedPath ?? 'mindmap.mind',
            filters: [{name: 'Mind Map (.mind)', extensions: ['mind']}],
        });
        if (picked.canceled || !picked.filePath) return null;
        ignoreWatchUntil = Date.now() + 400;
        writeFileSync(picked.filePath, text, 'utf8');
        startWatchingFile(picked.filePath);
        return {
            filePath: picked.filePath,
            fileName: path.basename(picked.filePath),
        };
    });

    ipcMain.handle('mind:openExternal', async (_event, url: string) => {
        if (url.startsWith('https://') || url.startsWith('http://')) {
            await shell.openExternal(url);
        }
    });
}

function createWindow() {
    const snapOut = process.env.MIND_HEADLESS_SNAP;
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 820,
        minWidth: 960,
        minHeight: 620,
        show: !snapOut,
        title: '.mind Reference Studio',
        backgroundColor: '#fcfcfc',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    const devServerUrl = process.env.ELECTRON_RENDERER_URL;
    if (devServerUrl) {
        void mainWindow.loadURL(devServerUrl);
    } else {
        void mainWindow.loadFile(path.join(__dirname, 'renderer/index.html'));
    }

    if (snapOut) {
        mainWindow.webContents.on('did-finish-load', () => {
            setTimeout(async () => {
                if (!mainWindow || mainWindow.isDestroyed()) return;
                const image = await mainWindow.webContents.capturePage();
                writeFileSync(snapOut, image.toPNG());
                app.quit();
            }, 450);
        });
    }
}

app.whenReady().then(() => {
    registerIpcHandlers();
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (activeWatcher) activeWatcher.close();
    if (process.platform !== 'darwin' || process.env.MIND_HEADLESS_SNAP) app.quit();
});
