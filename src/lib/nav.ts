import { router } from 'expo-router';
import type { FileRef } from '@/lib/types';
import { useApp } from '@/store/useApp';
import { TOOL_BY_ID } from '@/tools/catalog';

/** Opens a tool (generic runner or its custom screen), optionally pre-loaded with files. */
export function openTool(id: string, files?: FileRef[], o: { keepChain?: boolean } = {}) {
  const tool = TOOL_BY_ID[id];
  if (!tool) return;
  if (!o.keepChain) useApp.getState().resetChain();
  if (files?.length) useApp.getState().setInbox(files);
  if (tool.screen) router.push(tool.screen as never);
  else router.push({ pathname: '/tool/[id]', params: { id } });
}
