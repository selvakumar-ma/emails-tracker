/// <reference types="vite/client" />
import type { AssistantApi } from '../shared/api';

declare global {
  interface Window {
    assistant: AssistantApi;
  }
}
