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
      try {
        // @ts-expect-error Prism grammar side-effect file has no bundled type declaration
        await import('prismjs/components/prism-python');
      } catch {
        // Fallback gracefully if Python grammar fails to load
      }
      try {
        // @ts-expect-error Prism grammar side-effect file has no bundled type declaration
        await import('prismjs/components/prism-markdown');
      } catch {
        // ignore
      }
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
