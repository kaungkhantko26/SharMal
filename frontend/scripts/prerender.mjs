import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { render, metadata, pages, origin } from '../.seo/entry-seo.js';
const template = await readFile('dist/index.html', 'utf8');
await writeFile('dist/spa.html', template.replace('</head>', '<meta name="robots" content="noindex,follow"/></head>'));
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = process.env.SEO_API_URL || 'https://shar-mal-api.vercel.app';
async function get(path) {
  const response = await fetch(api + path, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`SEO data fetch failed: ${path} (${response.status})`);
  const body = await response.json();
  if (!body.success || !Array.isArray(body.data)) throw new Error(`Invalid SEO data: ${path}`);
  return body.data;
}
// Fail the build rather than publish sample inventory or silently lose listing pages.
async function getListings() {
  const rows = [];
  for (let page = 1; page <= 10000; page++) {
    const response = await fetch(`${api}/api/listings?page=${page}&limit=50`, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`SEO listing fetch failed (${response.status})`);
    const body = await response.json();
    if (!body.success || !Array.isArray(body.data) || !body.pagination) throw new Error('Invalid paginated SEO data');
    rows.push(...body.data);
    if (!body.pagination.hasMore) return rows;
  }
  throw new Error('SEO inventory exceeds supported page range');
}
const [all, townships] = await Promise.all([getListings(), get('/api/townships')]);
const listings = all.filter(l => !l.isSample && !l.deletedAt);
const paths = [...Object.keys(pages), ...townships.map(t => '/townships/' + encodeURIComponent(t.name)), ...listings.map(l => `/app/listing/id${String(l.id).padStart(3,'0')}`)];
for (const path of paths) {
  const m = metadata(path);
  const listing = listings.find(l => path === `/app/listing/id${String(l.id).padStart(3,'0')}`);
  if (listing) { m.title = `${listing.title} in ${listing.township.name} | Shar Mal`; m.description = `${listing.propertyType.toLowerCase()} for rent in ${listing.township.name}, Yangon. Monthly rent: ${listing.monthlyRent.toLocaleString('en-US')} MMK. Confirm availability with the agent before visiting.`; }
  const schema = { '@context':'https://schema.org', '@type': 'WebPage', name:m.title, description:m.description, url:m.url, inLanguage:'en', isPartOf:{'@type':'WebSite', name:'Shar Mal', url:origin}, about:{'@type':'Place',name:'Yangon, Myanmar'} };
  let html = template.replace(/<title>.*?<\/title>/, `<title>${escape(m.title)}</title>`)
    .replace(/<meta (?:name="(?:description|twitter:title|twitter:description)"|property="og:(?:title|description|url)")[^>]*>/g, '')
    .replace('</head>', `<meta name="description" content="${escape(m.description)}"/><meta name="robots" content="index,follow,max-image-preview:large"/><link rel="canonical" href="${escape(m.url)}"/><meta property="og:title" content="${escape(m.title)}"/><meta property="og:description" content="${escape(m.description)}"/><meta property="og:url" content="${escape(m.url)}"/><meta name="twitter:title" content="${escape(m.title)}"/><meta name="twitter:description" content="${escape(m.description)}"/><script id="seo-schema" type="application/ld+json">${JSON.stringify(schema).replace(/</g,'\\u003c')}</script></head>`)
    .replace('<div id="root"></div>', `<div id="root">${render(path,listings,townships)}</div>`);
  const dir = path === '/' ? 'dist' : 'dist' + path;
  await mkdir(dir,{recursive:true}); await writeFile(dir + '/index.html',html);
}
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(p => `<url><loc>${escape(origin+p)}</loc></url>`).join('')}</urlset>`);
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /profile\nDisallow: /roommates\nDisallow: /signin\nDisallow: /signup\nDisallow: /reset-password\nDisallow: /forgot-password\nSitemap: ${origin}/sitemap.xml\n`);
await writeFile('dist/llms.txt', `# Shar Mal\n\n> Rental housing discovery in Yangon, Myanmar.\n\nBrowse by township, property type and monthly rent in MMK. Confirm availability and visit before paying. Listing availability is website data, not an inspection guarantee. Roommate profiles require sign-in and are private. Paid plans are planned, not currently sold.\n\n## Public resources\n${Object.entries(pages).map(([p,[title]])=>`- [${title}](${origin+p})`).join('\n')}\n\n## Inventory\n- [Sitemap](${origin}/sitemap.xml): public township and rental pages. Inventory is refreshed when the site is built; check the live page and agent for updates.\n`);
await rm('.seo',{recursive:true,force:true});
console.log(`Prerendered ${paths.length} public pages and generated sitemap.xml, robots.txt and llms.txt`);
