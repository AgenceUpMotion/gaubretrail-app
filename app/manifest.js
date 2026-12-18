import { volunteerIcon } from '../lib/volunteer-icon.mjs';

export default function manifest() {
  return {
    id: '/kelpost-benevole',
    name: 'Kelpost Bénévole',
    short_name: 'Kelpost',
    description: 'Mes missions terrain et mes contacts',
    start_url: '/?benevole=1',
    scope: '/',
    display: 'standalone',
    background_color: '#fffdf9',
    theme_color: '#FCFE47',
    lang: 'fr',
    icons: [
      { src: volunteerIcon(192), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: volunteerIcon(512), sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: volunteerIcon(512, 'maskable'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
