export type FilePayload = {
    filePath: string | null;
    fileName: string;
    text: string;
};

export interface MindBridge {
    loadInitial(): Promise<FilePayload>;
    openFile(): Promise<FilePayload | null>;
    saveFile(filePath: string | null, text: string): Promise<{filePath: string; fileName: string} | null>;
    saveFileAs(text: string): Promise<{filePath: string; fileName: string} | null>;
    openExternal(url: string): Promise<void>;
    onExternalChange(listener: (payload: FilePayload) => void): () => void;
}
