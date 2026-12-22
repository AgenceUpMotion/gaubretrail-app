import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {chromium} from 'file:///C:/Users/Romain/Desktop/hboard/h-board/node_modules/playwright-core/index.mjs';
const css=readFileSync('app/layout.jsx','utf8').split('export const')[0].replace(/^import \{.*$/m,'').replaceAll("import './","import './app/").replaceAll("import '../","import './");
const {outputFiles}=await build({stdin:{loader:'jsx',resolveDir:process.cwd(),contents:css+`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {RaceControl} from './features/race/Views';
const editionId='test', date='2026-03-07';
const posts=['Carrefour de la forêt','Ravitaillement du lac','Départ et arrivée'].map((name,i)=>({name,number:String(10+i),id:'p'+i,editionId,required:1}));
const volunteers=['Camille Dubois','Jérémie Leblanc','Hélène Martin','Alice Lopez','Simon Garnier'].map((name,i)=>({id:String(i),name,active:true}));
const assignments=volunteers.map((v,i)=>({id:v.id,volunteerId:v.id,postId:i<3?'p0':'p1',editionId,date,start:'08:00',end:'11:00'}));
const evt={title:'Chute dans la descente',id:'1',postId:'p0',kind:'incident',createdBy:'Alice Martin',description:'Un coureur a besoin d’aide près du pont.',severity:'urgent',bib:'148',responsible:'Camille',status:'open',createdAt:'2026-03-07T08:15:00Z',volunteerReportKind:'incident'};
const initial={editions:[{id:editionId,date}],volunteers,posts,assignments,courses:[],raceOperations:{test:{posts:{p0:{status:'open'}},attendance:{0:{status:'present'},1:{status:'confirmed'},2:{status:'absent'}},incidents:[evt,{id:'2',kind:'balisage',severity:'warning',status:'handling',title:'Rubalise manquante',createdAt:evt.createdAt},{...evt,id:'3',volunteerReportKind:'message'}]}}};
const repo={remote:true,user:{role:'organizer'},request:async()=>({positions:volunteers.slice(0,3).map((v,i)=>({volunteerId:v.id,name:v.name,lat:48+i,lng:1,accuracy:11,mode:i<2?'live':'once',capturedAt:Date.now()-i*50000,expires:Date.now()+60000}))})};
function App(){const [state,set]=React.useState(initial);return <RaceControl repo={repo} state={state} editionId={editionId} onSave={async next=>set(next)} onReload={async()=>{}}/>;}
createRoot(document.querySelector('#orgContent')).render(<App/>);
`},write:false,bundle:true,outdir:'.pcqa',loader:{'.woff2':'dataurl','.woff':'dataurl','.svg':'dataurl','.png':'dataurl','.jpg':'dataurl'},external:['/assets/*','/fonts/*'],jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
const page=await browser.newPage();
page.on('pageerror',err=>console.log(err.message));
page.setDefaultTimeout(4500);
await page.route('**/*',r=>r.request().url().endsWith('worker.mjs')?r.fulfill({path:'public/maplibre-gl-worker.mjs',contentType:'application/javascript'}):r.request().url()==='http://localhost/'?r.fulfill({body:'<!doctype html><html lang="fr"><body><section id="organization" data-view="raceControl" style="position:static;width:100%;height:auto;margin:0;padding:14px;overflow:visible"><div id="orgContent"></div></section></body></html>',contentType:'text/html'}):r.abort());
await page.goto('http://localhost/');
for(const file of outputFiles)if(file.path.endsWith('.css'))await page.addStyleTag({content:file.text});
await page.addScriptTag({content:outputFiles.find(f=>f.path.endsWith('.js')).text});
await page.waitForSelector('.race-desk'); await page.evaluate(()=>document.fonts.ready);
for(const width of [1050,390,320,720]){
await page.setViewportSize({width,height:1650});
await page.evaluate(w=>document.documentElement.dataset.theme=w===720?'dark':'light',width);
for(const [i,name] of ['Supervision','Présences','Main courante','Positions GPS','Messages'].entries()){
await page.locator('.pc-section-tabs button').filter({hasText:name}).click();
await page.waitForTimeout(i===3?450:80);
const overflow=await page.locator('.race-desk').evaluate(el=>[el,...el.querySelectorAll('*')].filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+3 && !n.closest('.mission-map-canvas')).map(n=>n.tagName+'.'+n.className+' '+n.clientWidth+'/'+n.scrollWidth));
if(overflow.length)console.log(width,name,overflow);
if([1050,390,720].includes(width))await page.locator(i===0?'.race-desk':'.pc-nav-panel:not([hidden])').screenshot({path:'.next/pc-'+width+'-'+i+'.png'});
}
}
await page.getByText('Signaler un événement').click();
await page.locator('dialog').screenshot({path:'.next/pc-modal.png'});
await page.locator('[name=title]').fill('Essai');
await page.getByText('Enregistrer l’événement').click();
await page.getByText('Essai',{exact:true}).waitFor();
console.log('saved');
}finally{await browser.close()}

