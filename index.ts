import { registerRootComponent } from 'expo';

import { Alert, Platform } from 'react-native';
import App from './App';

// react-native-web ships Alert.alert as a no-op, so give the web beta a basic version.
if (Platform.OS === 'web') {
  (Alert as any).alert = (title: string, message?: string, buttons?: any[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = (buttons || []).filter((b) => b.style !== 'cancel');
    if (actions.length && buttons && buttons.length > 1) {
      if (window.confirm(text)) actions[0].onPress?.();
      else buttons.find((b) => b.style === 'cancel')?.onPress?.();
    } else {
      window.alert(text);
      buttons?.[0]?.onPress?.();
    }
  };
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
