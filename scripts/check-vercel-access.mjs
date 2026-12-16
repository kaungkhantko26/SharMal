// Read-only release preflight. Never print credentials, env values or API bodies.
import { appendFile } from "node:fs/promises";
const token = process.env.VERCEL_TOKEN;
if (!token) throw new Error('VERCEL_TOKEN is required for deployment.');
const headers = { Authorization: `Bearer ${token}` };
async function get(path) {
  const res = await fetch(`https://api.vercel.com${path}`, { headers, signal: AbortSignal.timeout(15000) });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, data: await res.json() };
}
const teamId = process.env.VERCEL_ORG_ID;
const expected = [
  ['backend', 'prj_pImFJzRQhzvIYRtd5W6obtcjtjms'],
  ['frontend', 'prj_OmYpjl8WgHpy9VWH27uNFOteV0uQ'],
];
let failed = false;
const allowed = {};
for (const [name, id] of expected) {
  const result = await get(`/v9/projects/${id}?teamId=${teamId}`);
  allowed[name] = result.ok;
  if (!result.ok) { console.error(`Cannot access ${name} project ${id} in ${teamId}: HTTP ${result.status}`); failed = true; }
  else console.log(`Verified ${name}: ${result.data.name} (${result.data.id}), account ${result.data.accountId}`);
}
if (failed) {
  const teams = await get('/v2/teams');
  const scopes = [null, ...(teams.ok ? teams.data.teams.map(t => t.id) : [])];
  if (teams.ok) console.log('Accessible teams:', JSON.stringify(teams.data.teams.map(({id,slug,name}) => ({id,slug,name}))));
  for (const scope of scopes) {
    const projects = await get(`/v10/projects?search=shar&limit=100${scope ? `&teamId=${scope}` : ''}`);
    if (projects.ok) console.log('Matching projects:', JSON.stringify(projects.data.projects.map(p => ({ id: p.id, name: p.name, accountId: p.accountId, productionDomains: (p.targets?.production?.alias || []) }))));
  }
  console.warn('::warning::Some deployment targets are inaccessible. Only verified targets will be deployed.');
}

if (!allowed.frontend) throw new Error('The production frontend target is inaccessible. Deployment stopped.');
if (process.env.GITHUB_ENV) {
  await appendFile(process.env.GITHUB_ENV, `DEPLOY_BACKEND=${allowed.backend}\nDEPLOY_FRONTEND=${allowed.frontend}\n`);
}
