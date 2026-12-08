import Prism from 'prismjs';

let languagesPromise: Promise<void> | null = null;

export function getPrismInstance() {
  if (typeof globalThis !== 'undefined') {
    (globalThis as any).Prism = Prism;
  }
  if (typeof window !== 'undefined') {
    (window as any).Prism = Prism;
  }
  return Prism;
}

export async function ensurePrismLanguages(): Promise<void> {
  getPrismInstance();
  if (!languagesPromise) {
    languagesPromise = (async () => {
      // Load clike/c first since cpp and java extend them in Prism
      const safeLoad = async (loader: () => Promise<unknown>) => {
        try {
          getPrismInstance();
          await loader();
        } catch {
          // Graceful fallback if grammar fails to load
        }
      };

      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-c'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-cpp'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-java'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-python'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-markdown'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-sql'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-bash'));
      // @ts-expect-error Prism component files have no bundled .d.ts declarations
      await safeLoad(() => import('prismjs/components/prism-json'));
    })();
  }
  await languagesPromise;
}

export function escapeHtmlForCode(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
