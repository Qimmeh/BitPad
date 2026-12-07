declare global {
  interface Window {
    api: {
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
      notabilityImport: () => void;
      notabilityExport: () => void;
    };
  };
}