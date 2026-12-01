import { FlexWidget, TextWidget } from 'react-native-android-widget';

const BG = '#15151D';
const TILE = '#232330';
const TEXT = '#F2F2F7';

export interface WidgetLabels {
  scan: string;
  open: string;
  link: string;
  qr: string;
}

function Tile({ icon, label, uri }: { icon: string; label: string; uri: string }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{ flex: 1, height: 'match_parent', marginHorizontal: 3, backgroundColor: TILE, borderRadius: 18, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
    >
      <TextWidget text={icon} style={{ fontSize: 22 }} />
      <TextWidget text={label} style={{ fontSize: 12, color: TEXT, marginTop: 2 }} maxLines={1} truncate="END" />
    </FlexWidget>
  );
}

/** Home-screen shortcuts (Android). Each tile deep-links into Morphly. */
export function MorphlyWidget({ l }: { l: WidgetLabels }) {
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: BG, borderRadius: 24, padding: 8, flexDirection: 'row', alignItems: 'center' }}>
      <Tile icon="📄" label={l.scan} uri="morphly:///scan-doc?auto=1" />
      <Tile icon="📂" label={l.open} uri="morphly:///open" />
      <Tile icon="🔗" label={l.link} uri="morphly:///link" />
      <Tile icon="🔳" label={l.qr} uri="morphly:///scan" />
    </FlexWidget>
  );
}
