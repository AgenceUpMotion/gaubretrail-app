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

export const metadata = {
  icons: { icon: '/assets/kelpost.svg' },
  title: 'Kelpost · Gestion des bénévoles',
  description: 'Organisez vos événements, vos équipes de bénévoles et leurs missions avec Kelpost.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#181818',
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
