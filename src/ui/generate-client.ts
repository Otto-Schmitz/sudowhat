import { generatePuzzle } from '../core/generator';
import type { GenerateOptions, Puzzle } from '../core/types';

interface Response {
  id: number;
  puzzle?: Puzzle;
  error?: string;
}

let worker: Worker | null = null;
let seq = 0;

function fallback(options: GenerateOptions): Puzzle {
  return generatePuzzle(options);
}

export function generateAsync(options: GenerateOptions): Promise<Puzzle> {
  return new Promise((resolve) => {
    let current: Worker;
    try {
      if (!worker) {
        worker = new Worker(new URL('../worker/generate.worker.ts', import.meta.url), { type: 'module' });
      }
      current = worker;
    } catch {
      resolve(fallback(options));
      return;
    }

    const id = ++seq;
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(fallback(options));
    }, 8000);

    const onMessage = (event: MessageEvent<Response>) => {
      if (event.data.id !== id) return;
      cleanup();
      if (event.data.puzzle) resolve(event.data.puzzle);
      else resolve(fallback(options));
    };

    const onError = () => {
      cleanup();
      current.terminate();
      if (worker === current) worker = null;
      resolve(fallback(options));
    };

    function cleanup() {
      window.clearTimeout(timer);
      current.removeEventListener('message', onMessage);
      current.removeEventListener('error', onError);
    }

    current.addEventListener('message', onMessage);
    current.addEventListener('error', onError);
    current.postMessage({ id, options });
  });
}
