/// <reference types="vite/client" />
declare module "*.css";
interface ImportMetaEnv { readonly VITE_TWILLBY_FIXTURES?: string; readonly VITE_TWILLBY_RELAY_DEMO_URL?: string }
declare module "*.webp" { const url: string; export default url; }
