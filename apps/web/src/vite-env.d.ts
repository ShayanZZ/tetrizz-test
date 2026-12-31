declare const __APP_VERSION__: string;
declare const __NETWORK_CONFIG__: unknown;
/** True in the multi-file site (mqtt, supabase-js and tetris-fumen are bundled), false in the single file. */
declare const __BUNDLED_LIBS__: boolean;

declare module "*?worker&inline" {
  const BotWorker: new (options?: { name?: string }) => Worker;
  export default BotWorker;
}

/** The part of Vite's `import.meta.glob` this app uses (the language files). */
interface ImportMeta {
  glob<T = unknown>(
    pattern: string,
    options?: { eager?: false; import?: string },
  ): Record<string, () => Promise<T>>;
  glob<T = unknown>(pattern: string, options: { eager: true; import?: string }): Record<string, T>;
}

declare module "*.json";
