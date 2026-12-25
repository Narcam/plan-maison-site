/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_READONLY_MODE?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_DRIVE_FOLDER_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
