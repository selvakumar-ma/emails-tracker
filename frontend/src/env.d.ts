/// <reference types="vite/client" />
import type { AssistantApi } from '../../shared/api';

declare global {
  interface ImportMetaEnv {
    /** The demo backend's address. Set only for the web build. */
    readonly VITE_API_URL?: string;
  }

  interface Window {
    assistant: AssistantApi;
  }
}
