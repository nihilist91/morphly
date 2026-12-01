import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { MorphlyWidget, type WidgetLabels } from './MorphlyWidget';

export const WIDGET_NAME = 'Morphly';

/** Labels in the app's language (the widget runs headless, before/without the app UI). */
function labels(): WidgetLabels {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const core = require('../i18n/core') as typeof import('../i18n/core');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const db = require('../db/database') as typeof import('../db/database');
    db.migrate();
    core.setLang(db.loadSettings().lang);
  } catch {
    core.setLang('en');
  }
  return { scan: core.t('widget.scan'), open: core.t('widget.open'), link: core.t('widget.link'), qr: core.t('widget.qr') };
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<MorphlyWidget l={labels()} />);
      break;
    default:
      break;
  }
}
