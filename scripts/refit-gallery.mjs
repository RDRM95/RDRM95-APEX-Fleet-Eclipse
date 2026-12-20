// Front-end QA. Capture the same ship, angle, lens and lighting with and without the finish kit.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
const out = 'e2e-screenshots/gallery';
await mkdir(out, { recursive: true });
const width = Number(process.env.WIDTH) || 1720,
  height = (width * 0.33) | 0;
const { outputFiles } = await build({
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import {ShipyardScene} from './src/ui/shipyardScene';
 import {getShipClass} from './src/data/ships';
 const card=document.createElement('canvas');
 card.width=innerWidth; card.height=innerHeight;
 card.style.width=innerWidth+'px';card.style.height=innerHeight+'px';
 const ctx=card.getContext('2d');
 document.body.style.margin='0';
 document.body.style.background='radial-gradient(ellipse at 42% 47%,#1a314a 0,#0c1c2d 49%,#030912)';
 document.body.append(card);
 const screen=document.createElement('canvas');
 screen.style.cssText='position:fixed;left:0;top:0;width:100%;height:50%;opacity:0';
 document.body.append(screen);
 const yard=new ShipyardScene(screen,screen.getContext('webgl2',{antialias:true,alpha:true}));
 window.compare=(id,yaw,tilt,light)=>{
   const c=getShipClass(id);
   yard.select(c);
   yard.setLight(light);
   ctx.clearRect(0,0,innerWidth,innerHeight);
   for(const row of [0,1]){
     yard.setOriginal(row===0);
     yard.draw(yaw,tilt,.96);
     const y=innerHeight*.5*row;
     ctx.drawImage(screen,0,y);
     ctx.fillStyle='#bce4ff26';ctx.fillRect(0,y,innerWidth,1);
     const fs=Math.round(innerWidth*.0115);
     ctx.fillStyle=row?'#ffbf6b':'#acd1ec';
     ctx.font='bold '+fs+'px monospace';
     ctx.fillText(row?'02  /  REMASTER':'01  /  BASE HULL',fs*1.45,y+fs*2.2);
     ctx.textAlign='right';ctx.fillText(c.name.toUpperCase(),innerWidth-fs*1.4,y+fs*2.2);ctx.textAlign='left';
   }
 }
 `,
  },
});
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  const page = await browser.newPage({ viewport: { width, height: 2 * height } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 350));
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addScriptTag({ content: outputFiles[0].text });
  const classes =
    process.argv.length > 2
      ? process.argv.slice(2)
      : [
          'alliance_dreadnought',
          'alliance_omaha',
          'alliance_cruiser',
          'turian_cruiser',
          'asari_cruiser',
          'reaper_capital',
          'alliance_frigate_thanix',
          'alliance_carrier',
          'cerberus_omaha',
        ];
  for (const id of classes) {
    const reaper = id.startsWith('reaper_') || id === 'harbinger';
    const opts = [id, reaper ? 0.82 : 2.26, reaper ? 0.4 : 0.33, 'dock'];
    await page.evaluate((opts) => window.compare(...opts), opts);
    if (errors.length) throw Error(errors.join('\n'));
    await page.screenshot({ path: out + '/' + id + '.jpg', quality: 97 });
    console.log(id);
  }
} finally {
  await browser.close();
}
