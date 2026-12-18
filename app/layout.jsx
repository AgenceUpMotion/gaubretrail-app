import { volunteerIcon } from '../lib/volunteer-icon.mjs';
import '@fontsource-variable/inter';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './next.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../styles.css';
import '../organization.css';
import '../volunteer-table.css';
import '../owner-status.css';
import '../dashboard.css';
import '../brand.css';
import './modern.css';
import './mobile.css';
import './features.css';
import './race.css';
import './trail.css';
import './portal.css';
import './identity.css';
import './sidebar.css';
import './organizer.css';
import './reference.css';
import './controls.css';
import './timeline.css';
import './overview.css';
import './volunteer-directory.css';
import './applications.css';
import './planning.css';
import './briefing.css';
import './land.css';
import './aid-stations.css';
import './terrain.css';
import './join.css';
import './organizer-mobile.css';

export const metadata = {
  icons: {
    icon: '/assets/kelpost-favicon.svg',
    apple: { url: volunteerIcon(180), sizes: '180x180', type: 'image/png' },
  },
  title: 'Kelpost · Gestion des bénévoles',
  description: 'Organisez vos événements, vos équipes de bénévoles et leurs missions avec Kelpost.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fcfe47',
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      <body className="portal-view" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
