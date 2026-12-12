import {contextBridge, ipcRenderer} from 'electron';
import type {FilePayload, MindBridge} from './bridge';

const bridge: MindBridge = {
    loadInitial: () => ipcRenderer.invoke('mind:loadInitial'),
    openFile: () => ipcRenderer.invoke('mind:openFile'),
    saveFile: (filePath: string | null, text: string) => ipcRenderer.invoke('mind:saveFile', filePath, text),
    saveFileAs: (text: string) => ipcRenderer.invoke('mind:saveFileAs', text),
    openExternal: (url: string) => ipcRenderer.invoke('mind:openExternal', url),
    onExternalChange: (listener: (payload: FilePayload) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, payload: FilePayload) => listener(payload);
        ipcRenderer.on('mind:externalChange', handler);
        return () => ipcRenderer.removeListener('mind:externalChange', handler);
    },
};

contextBridge.exposeInMainWorld('mindBridge', bridge);
