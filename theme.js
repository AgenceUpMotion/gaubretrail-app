import { eventName } from './lib/event-name.mjs';
export const DEFAULT_BRANDING = Object.freeze({primaryColor:'#181818',secondaryColor:'#ffcc00'});
const DEFAULT_LOGO='./assets/logo-gaubretrail.svg';
const validColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const validLogo=value=>{
  if(typeof value!=='string')return false;
  const match=/^data:image\/(?:png|jpeg|webp);base64,([a-z0-9+/]+={0,2})$/i.exec(value);
  return !!match&&match[1].length%4===0&&match[1].length*3/4-(match[1].match(/=+$/)?.[0].length||0)<=300000;
};

export function brandLogoUrl(settings){
  const logo=settings?.branding?.logo;
  return validLogo(logo)?logo:eventName(settings)==='Gaubre’Trail'?DEFAULT_LOGO:'./assets/trail.svg';
}

export function applyBranding(settings){
  const configured=settings?.branding||{};
  // Upgrade the former stock palette while preserving deliberate custom colors.
  const branding=configured.primaryColor?.toLowerCase()==='#333399'&&configured.secondaryColor?.toLowerCase()==='#d900ae'?DEFAULT_BRANDING:configured;
  const primary=validColor(branding.primaryColor)?branding.primaryColor:DEFAULT_BRANDING.primaryColor;
  const secondary=validColor(branding.secondaryColor)?branding.secondaryColor:DEFAULT_BRANDING.secondaryColor;
  const root=document.documentElement.style;
  root.setProperty('--gt-indigo',primary);
  root.setProperty('--gt-indigo-dark',`color-mix(in srgb, ${primary} 70%, #000000)`);
  root.setProperty('--gt-magenta',secondary);
  root.setProperty('--gt-gradient',`linear-gradient(110deg, ${primary} 0%, color-mix(in srgb, ${primary} 84%, ${secondary}) 100%)`);
  root.setProperty('--gt-gradient-soft',`linear-gradient(135deg, color-mix(in srgb, ${primary} 9%, white), color-mix(in srgb, ${secondary} 9%, white))`);
  root.setProperty('--gt-soft',`color-mix(in srgb, ${primary} 9%, white)`);
  root.setProperty('--gt-line',`color-mix(in srgb, ${primary} 12%, #e6e3d9)`);
  const rgb=secondary.slice(1).match(/../g).map(part=>parseInt(part,16)/255).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
  const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  root.setProperty('--gt-on-accent',luminance>.179?'#181818':'#ffffff');
  root.setProperty('--gt-accent-ink',`color-mix(in srgb, ${secondary} 40%, #181818)`);
  const name=eventName(settings);
  document.title=name+' · Kelpost';
  const mapBrand=document.getElementById('mapBrand');
  if(mapBrand)mapBrand.textContent=name;
  const logo=brandLogoUrl(settings);
  for(const image of document.querySelectorAll('[data-brand-logo]')){image.src=logo;image.alt=name;}
}

export function applySeasonTheme(season='summer'){
  const winter=season==='winter';
  document.body.classList.remove('edition-winter');
  document.body.classList.add('edition-summer');
  document.documentElement.dataset.season=winter?'winter':'summer';
  document.documentElement.style.colorScheme='light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#181818');
}
