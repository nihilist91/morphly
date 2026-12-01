// Android opens morphly://expo-sharing when files are shared to the app. ShareReceiver (in the root layout)
// takes it from here; this route only bounces to the home screen underneath.
import { Redirect } from 'expo-router';

export default function SharingEntry() {
  return <Redirect href="/" />;
}
