import { eventName } from './lib/event-name.mjs';
export const DEFAULT_BRANDING = Object.freeze({primaryColor:'#151515',secondaryColor:'#fcfe47'});
export function contrastText(color){
  const rgb=color.slice(1).match(/../g).map(part=>parseInt(part,16)/255).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#151515':'#ffffff';
}
const themeKey='kelpost-color-scheme';
const validColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const validLogo=value=>{
  if(typeof value!=='string')return false;
  const match=/^data:image\/(?:png|jpeg|webp);base64,([a-z0-9+/]+={0,2})$/i.exec(value);
  return !!match&&match[1].length%4===0&&match[1].length*3/4-(match[1].match(/=+$/)?.[0].length||0)<=300000;
};

export function brandLogoUrl(settings,dark=globalThis.document?.documentElement.dataset.theme==='dark'){
  const logo=settings?.branding?.logo;
  return validLogo(logo)?logo:`/assets/kelpost-logo${dark?'-sombre':''}.svg`;
}

export function eventBranding(settings){
  const configured=settings?.branding||{};
  const pair=[configured.primaryColor,configured.secondaryColor].map(color=>String(color||'').toLowerCase()).join('/');
  return ['#333399/#d900ae','#181818/#ffcc00'].includes(pair)?{...configured,...DEFAULT_BRANDING}:configured;
}

export function syncThemeControls(){
  const dark=document.documentElement.dataset.theme==='dark';
  for(const button of document.querySelectorAll('[data-theme-toggle]'))button.setAttribute('aria-pressed',String(dark));
  for(const logo of document.querySelectorAll('[data-brand-logo]:not([data-custom-brand])'))logo.src=brandLogoUrl(undefined,dark);
}

export function mountColorScheme(root){
  const system=window.matchMedia('(prefers-color-scheme: dark)');
  let preference;
  try { preference=localStorage.getItem(themeKey); }catch{}
  function update(){
    const dark=preference==='dark'||(preference!=='light'&&system.matches);
    document.documentElement.dataset.theme=dark?'dark':'light';
    syncThemeControls();
  }
  function toggle(event){
    if(!event.target.closest('[data-theme-toggle]'))return;
    preference=document.documentElement.dataset.theme==='dark'?'light':'dark';
    try { localStorage.setItem(themeKey,preference); }catch{}
    update();
  }
  root.addEventListener('click',toggle);
  system.addEventListener('change',update);
  update();
  return ()=>{root.removeEventListener('click',toggle);system.removeEventListener('change',update);};
}

export function applyBranding(settings){
  const branding=eventBranding(settings);
  const primary=validColor(branding.primaryColor)?branding.primaryColor:DEFAULT_BRANDING.primaryColor;
  const secondary=validColor(branding.secondaryColor)?branding.secondaryColor:DEFAULT_BRANDING.secondaryColor;
  const root=document.documentElement.style;
  root.setProperty('--gt-yellow',DEFAULT_BRANDING.secondaryColor);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',secondary);
  root.setProperty('--gt-indigo',primary);
  root.setProperty('--gt-on-primary',contrastText(primary));
  root.setProperty('--gt-magenta',secondary);
  root.setProperty('--gt-on-accent',contrastText(secondary));
  const name=eventName(settings);
  document.title=name+' · Kelpost';
  const mapBrand=document.getElementById('mapBrand');
  if(mapBrand)mapBrand.textContent=name;
  const logo=brandLogoUrl(settings);
  for(const image of document.querySelectorAll('[data-brand-logo]')){
    const custom=validLogo(branding.logo);
    image.toggleAttribute('data-custom-brand',custom);
    image.src=logo;
    image.alt=custom?name:'Kelpost';
  }
}

export function applySeasonTheme(season='summer'){
  const winter=season==='winter';
  document.body.classList.remove('edition-winter');
  document.body.classList.add('edition-summer');
  document.documentElement.dataset.season=winter?'winter':'summer';
}
