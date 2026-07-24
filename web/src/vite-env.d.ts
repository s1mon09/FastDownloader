/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** 环境变量类型声明 */
interface ImportMetaEnv {
  /** 后端 API 基础地址，默认 http://localhost:8787 */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
