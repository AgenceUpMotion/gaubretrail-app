import { registerRootComponent } from 'expo';
import App from './App.jsx';

// Native devices register the background task via device.js. The web preview
// resolves device.web.js instead, with no permission or credential handlers.
registerRootComponent(App);
