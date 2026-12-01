// Entry point: register the Android home-screen widget handler, then start Expo Router.
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/widget/taskHandler';
import 'expo-router/entry';

registerWidgetTaskHandler(widgetTaskHandler);
