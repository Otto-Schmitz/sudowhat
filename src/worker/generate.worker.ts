/// <reference lib="webworker" />
import { generatePuzzle } from '../core/generator';
import type { GenerateOptions, Puzzle } from '../core/types';

interface Request {
  id: number;
  options: GenerateOptions;
}

interface Response {
  id: number;
  puzzle?: Puzzle;
  error?: string;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<Request>) => {
  const { id, options } = event.data;
  try {
    const puzzle = generatePuzzle(options);
    const response: Response = { id, puzzle };
    scope.postMessage(response);
  } catch (error) {
    const response: Response = {
      id,
      error: error instanceof Error ? error.message : 'erro',
    };
    scope.postMessage(response);
  }
};
