declare global {
  interface Window {
    api: {
      setAppZoom?: (factor: number) => void;
      minimizeWindow: () => void;
      maximizeWindow: () => void;
      closeWindow: () => void;
      listFolders: () => Promise<any[]>;
      createFolder: (folder: any) => Promise<any>;
      saveFolder: (folder: any) => Promise<any>;
      deleteFolder: (id: string) => Promise<any>;
      listNotes: () => Promise<any[]>;
      getNote: (id: string) => Promise<any>;
      createNote: (note: any) => Promise<any>;
      saveNote: (note: any) => Promise<any>;
      deleteNote: (id: string) => Promise<any>;
      notabilityImport: (buffer: ArrayBuffer) => Promise<{ notes: any[]; folders: any[] }>;
      notabilityExport: (notes: any[]) => Promise<Uint8Array>;
      notabilitySaveExport: (payload: { buffer: Uint8Array; filename: string }) => Promise<{ ok: boolean; canceled?: boolean; path?: string }>;
    };
  }
};
export {};
