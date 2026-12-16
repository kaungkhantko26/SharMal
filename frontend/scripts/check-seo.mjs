import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile('dist/' + p, 'utf8');
for (const [file,title,text] of [['index.html','Yangon rooms','Find a home'],['explore/index.html','Explore Yangon','Explore housing'],['help/index.html','Help with renting','How do I find a home']]) {
  const html = await read(file);
  assert.ok(html.includes(title), `${file}: unique metadata`);
  assert.ok(html.includes(text), `${file}: real server rendered screen`);
  assert.match(html, /rel="canonical"/);
  assert.match(html, /application\/ld\+json/);
}
const sitemap = await read('sitemap.xml');
assert.ok(!/\/roommates|\/admin|\/signin/.test(sitemap));
assert.match(await read('spa.html'), /noindex,follow/);
assert.ok(!(await read('spa.html')).includes('id="seo-schema"'));
assert.match(await read('robots.txt'), /Sitemap: https:\/\/shar-mal.vercel.app\/sitemap.xml/);
assert.match(await read('llms.txt'), /private/);
console.log('SEO checks passed: rendered content, metadata, sitemap and private shell');
