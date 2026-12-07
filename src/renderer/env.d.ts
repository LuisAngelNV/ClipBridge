/// <reference types="vite/client" />
import type { ClipBridgeAPI } from '../shared/types';

declare global {
  interface Window {
    clipBridge: ClipBridgeAPI;
  }
}
