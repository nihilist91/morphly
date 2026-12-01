// Runs a recipe: each step's outputs become the next step's inputs.
import { ToolError } from '@/engine/bytes';
import type { FileRef, Step } from '@/lib/types';
import { deleteJobOf } from '@/platform/files';
import { acceptsFile, TOOL_BY_ID } from './catalog';
import { runTool, type RunResult } from './runners';

export async function runSteps(
  steps: Step[],
  inputs: FileRef[],
  o: { passwords?: Record<number, string>; inputPassword?: string; onStep: (i: number, p: number, label?: string) => void },
): Promise<RunResult> {
  let files = inputs;
  let last: RunResult | null = null;
  const before = inputs.reduce((s, f) => s + f.size, 0);
  const intermediates: FileRef[][] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const tool = TOOL_BY_ID[step.toolId];
    if (!tool) throw new ToolError('unknownTool', step.toolId);
    const usable = files.filter((f) => acceptsFile(tool, f.name));
    if (usable.length < Math.max(1, tool.min)) throw Object.assign(new ToolError('chainMismatch'), { step: i + 1 });
    const opts = { ...step.opts };
    if (o.passwords?.[i]) opts.password = o.passwords[i];
    last = await runTool(step.toolId, { inputs: tool.max ? usable.slice(0, tool.max) : usable, opts, password: i === 0 ? o.inputPassword : undefined, progress: (p, label) => o.onStep(i, p, label) });
    if (i < steps.length - 1) intermediates.push(last.outputs);
    files = last.outputs;
  }
  // Intermediate files aren't needed anymore: only the final result is kept.
  intermediates.forEach(deleteJobOf);
  const after = last!.outputs.reduce((s, f) => s + f.size, 0);
  return { ...last!, before, after: last!.outputs.length ? after : undefined };
}

/** Index of the first step that can't take the previous step's output kind, or -1. */
export function firstIncompatible(steps: Step[]): number {
  const REP: Record<string, string> = { pdf: 'x.pdf', image: 'x.jpg', sheet: 'x.xlsx', text: 'x.txt', archive: 'x.zip', doc: 'x.docx' };
  for (let i = 1; i < steps.length; i++) {
    const prev = TOOL_BY_ID[steps[i - 1].toolId];
    const cur = TOOL_BY_ID[steps[i].toolId];
    if (!prev || !cur) return i;
    if (prev.out === 'same') continue;
    const sample = REP[prev.out];
    if (!sample || !acceptsFile(cur, sample)) return i;
  }
  return -1;
}
