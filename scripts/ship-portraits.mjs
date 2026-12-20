// Render a contact sheet from every catalogue model in one offscreen Shipyard.
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
const { outputFiles } = await build({
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import {ShipyardScene} from './src/ui/shipyardScene';
    import {SHIP_CLASS_LIST} from './src/data/ships';
    const w=252,h=112,cols=8,rows=Math.ceil(SHIP_CLASS_LIST.length/cols);
    const sheet=document.createElement('canvas');
    sheet.width=w*cols; sheet.height=h*rows;
    const ctx=sheet.getContext('2d',{willReadFrequently:true});
    const screen=document.createElement('canvas');
    screen.style.width=w+'px'; screen.style.height=h+'px';
    document.body.append(screen);
    const yard=new ShipyardScene(screen,screen.getContext('webgl2',{antialias:true,alpha:true}),false);
    yard.setLight('dock');
    window.ids=SHIP_CLASS_LIST.map(s=>s.id);
    window.takePortrait=i=>{
      const s=SHIP_CLASS_LIST[i];
      const x=i%cols*w,y=Math.floor(i/cols)*h;
      yard.select(s);
      if(!(yard.draw(1.96,.295,1.03)>0)) throw Error('Invalid scale for '+s.id);
      ctx.drawImage(screen,x,y);
      const image=ctx.getImageData(x,y,w,h).data;
      let count=0;
      for(let j=3;j<image.length;j+=4)if(image[j]>100)count++;
      if(count<w*h*.006) throw Error('Blank render for '+s.id);
    };
    window.exportAtlas=()=>{
      yard.dispose();
      return {data:sheet.toDataURL('image/webp',.94),cols,rows};
    };
  `,
  },
});
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500));
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  if (errors.length) throw Error(errors.join('\n'));
  const ids = await page.evaluate(() => window.ids);
  for (let i = 0; i < ids.length; i++) {
    await page.evaluate((i) => window.takePortrait(i), i);
    if (errors.length) throw Error(errors.join('\n'));
    if ((i + 1) % 8 === 0) console.log('Rendered', i + 1, 'of', ids.length);
  }
  const { data, cols, rows } = await page.evaluate(() => window.exportAtlas());
  if (!data.startsWith('data:image/webp;')) throw Error('Image export failed');
  await writeFile('src/art/hulls.webp', Buffer.from(data.split(',')[1], 'base64'));
  await writeFile('src/art/hulls.json', JSON.stringify({ cols, rows, ids }, null, 2) + '\n');
} finally {
  await browser.close();
}
