// "Share → Morphly" from any app: files (or text) arrive here and open the smart "what do you want to do?" screen.
import { router } from 'expo-router';
import { useIncomingShare } from 'expo-sharing';
import { useEffect, useRef } from 'react';
import { extOf, mimeOf, safeName } from '@/engine/bytes';
import { extractUrl } from '@/engine/links';
import { newScratchDir, stash, writeFile } from '@/platform/files';
import type { FileRef } from '@/lib/types';
import { useApp } from '@/store/useApp';

export function ShareReceiver() {
  const { resolvedSharedPayloads, clearSharedPayloads, isResolving } = useIncomingShare();
  const busy = useRef(false);

  useEffect(() => {
    if (isResolving || busy.current || !resolvedSharedPayloads.length) return;
    busy.current = true;
    (async () => {
      const files: FileRef[] = [];
      let linkUrl: string | null = null;
      for (const [i, p] of resolvedSharedPayloads.entries()) {
        try {
          if (p.contentUri) {
            let name = p.originalName || `shared_${i + 1}`;
            if (!extOf(name) && p.contentMimeType) {
              const sub = p.contentMimeType.split('/')[1]?.replace('jpeg', 'jpg').replace('plain', 'txt');
              if (sub && /^[a-z0-9]{2,5}$/.test(sub)) name = `${name}.${sub}`;
            }
            files.push(await stash({ uri: p.contentUri, name: safeName(name), size: p.contentSize ?? 0, mime: p.contentMimeType ?? mimeOf(name) }));
          } else if (p.value) {
            // A share link (Drive "Copy link", a browser, a chat): open the link downloader instead.
            const url = extractUrl(p.value);
            if (url && p.value.trim().length < url.length + 80) {
              linkUrl = url;
              continue;
            }
            // Plain text.
            files.push(await writeFile(newScratchDir(), `shared_${new Date().toISOString().slice(0, 10)}.txt`, p.value));
          }
        } catch {
          // skip the one we couldn't copy
        }
      }
      clearSharedPayloads();
      busy.current = false;
      if (!files.length && linkUrl) {
        const url = linkUrl;
        setTimeout(() => {
          try {
            router.push({ pathname: '/link', params: { url } });
          } catch {
            setTimeout(() => router.push({ pathname: '/link', params: { url } }), 600);
          }
        }, 150);
      } else if (files.length) {
        useApp.getState().setInbox(files);
        // On a cold start the navigator may still be mounting: retry briefly.
        const go = (tries: number) => {
          try {
            router.push({ pathname: '/open', params: { from: 'share' } });
          } catch {
            if (tries > 0) setTimeout(() => go(tries - 1), 300);
          }
        };
        setTimeout(() => go(5), 150);
      }
    })();
  }, [resolvedSharedPayloads, isResolving, clearSharedPayloads]);

  return null;
}
