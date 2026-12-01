import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { extOf } from '@/engine/bytes';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import type { FileRef } from '@/lib/types';
import { pickFiles, pickImages, takePhoto } from '@/platform/files';
import { acceptsFile, type Source, type ToolDef } from '@/tools/catalog';
import { radius, useTheme } from '@/theme';
import { FileRow, MiniButton, toast } from './kit';
import { PressableScale, T, type IconName } from './ui';

const SRC: Record<Source, { icon: IconName; label: 'run.fromFiles' | 'run.fromGallery' | 'run.fromCamera' }> = {
  files: { icon: 'folder-open-outline', label: 'run.fromFiles' },
  gallery: { icon: 'images-outline', label: 'run.fromGallery' },
  camera: { icon: 'camera-outline', label: 'run.fromCamera' },
};

/** Keeps only files the tool accepts, telling the user what was skipped. */
export function acceptFiles(tool: Pick<ToolDef, 'accepts'>, files: FileRef[], t: ReturnType<typeof useT>): FileRef[] {
  const ok = files.filter((f) => acceptsFile(tool as ToolDef, f.name));
  const skipped = files.length - ok.length;
  if (skipped > 0 && tool.accepts !== '*') toast(t('run.skipped', { n: skipped, types: tool.accepts.slice(0, 6).map((e) => e.toUpperCase()).join(', ') }));
  return ok;
}

export function InputList({ tool, files, onChange, labels }: { tool: Pick<ToolDef, 'accepts' | 'max' | 'sources' | 'ordered'>; files: FileRef[]; onChange: (f: FileRef[]) => void; labels?: string[] }) {
  const c = useTheme();
  const t = useT();
  const multiple = tool.max !== 1;
  const full = tool.max != null && files.length >= tool.max;
  const sources = tool.sources ?? ['files'];

  const add = async (src: Source) => {
    try {
      let picked: FileRef[] = [];
      if (src === 'files') picked = await pickFiles(tool.accepts, multiple);
      else if (src === 'gallery') picked = await pickImages(multiple);
      else {
        const p = await takePhoto();
        picked = p ? [p] : [];
      }
      if (!picked.length) return;
      haptic.light();
      const ok = acceptFiles(tool, picked, t);
      const next = multiple ? [...files, ...ok] : ok.slice(0, 1);
      onChange(tool.max ? next.slice(0, tool.max) : next);
    } catch (e) {
      toast(String((e as Error)?.message).includes('camera') ? t('err.cameraDenied') : t('err.generic'));
    }
  };

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= files.length) return;
    const next = [...files];
    [next[i], next[j]] = [next[j], next[i]];
    haptic.tap();
    onChange(next);
  };

  return (
    <View>
      {files.length === 0 ? (
        <View style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.border, borderRadius: radius.lg, paddingVertical: 22, alignItems: 'center', gap: 6 }}>
          <Ionicons name={sources[0] === 'camera' ? 'camera-outline' : 'cloud-upload-outline'} size={30} color={c.textFaint} />
          <T muted>{sources[0] === 'camera' ? t('run.emptyCamera') : t('run.empty')}</T>
        </View>
      ) : (
        files.map((f, i) => (
          <FileRow
            key={`${f.uri}-${i}`}
            file={f}
            sub={labels?.[i] ? `${labels[i]} · ${extOf(f.name).toUpperCase()}` : undefined}
            actions={
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {tool.ordered && files.length > 1 && (
                  <>
                    <MiniButton icon="arrow-up" label="up" onPress={() => move(i, -1)} disabled={i === 0} />
                    <MiniButton icon="arrow-down" label="down" onPress={() => move(i, 1)} disabled={i === files.length - 1} />
                  </>
                )}
                <MiniButton icon="close" label={t('common.remove')} onPress={() => onChange(files.filter((_, k) => k !== i))} color={c.danger} />
              </View>
            }
          />
        ))
      )}
      {!full && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          {sources.map((s) => (
            <PressableScale
              key={s}
              onPress={() => add(s)}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: radius.md, backgroundColor: c.primarySoft }}
            >
              <Ionicons name={SRC[s].icon} size={18} color={c.primary} />
              <T v="label" style={{ color: c.primary }}>
                {files.length && s === 'camera' ? '+ ' : ''}
                {t(SRC[s].label)}
              </T>
            </PressableScale>
          ))}
        </View>
      )}
    </View>
  );
}
