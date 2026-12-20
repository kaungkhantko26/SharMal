// Read-only release preflight. Never print credentials, env values or API bodies.
import { appendFile } from 'node:fs/promises';
const expected = [
  { name: 'backend', id: 'prj_pImFJzRQhzvIYRtd5W6obtcjtjms', token: process.env.VERCEL_BACKEND_TOKEN || process.env.VERCEL_TOKEN },
  { name: 'frontend', id: 'prj_OmYpjl8WgHpy9VWH27uNFOteV0uQ', token: process.env.VERCEL_TOKEN },
];
async function get(path, token) {
  const res = await fetch(`https://api.vercel.com${path}`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, data: await res.json() };
}
const values = [];
for (const { name, id, token } of expected) {
  if (!token) throw new Error(`The ${name} deployment token is missing.`);
  // A separate backend token can resolve a project owned by another team.
  let result = await get(`/v9/projects/${id}`, token);
  if (!result.ok && result.status === 404 && process.env.VERCEL_ORG_ID) {
    result = await get(`/v9/projects/${id}?teamId=${process.env.VERCEL_ORG_ID}`, token);
  }
  if (!result.ok && result.status === 404) {
    const teams = await get('/v2/teams', token);
    if (teams.ok) {
      for (const team of teams.data.teams) {
        result = await get(`/v9/projects/${id}?teamId=${team.id}`, token);
        if (result.ok) break;
      }
    }
  }
  if (!result.ok) throw new Error(`Cannot access the ${name} project ${id}: HTTP ${result.status}. Check the token's project/team access.`);
  const project = result.data;
  if (project.id !== id || !project.accountId) throw new Error(`Unexpected ${name} project response. Deployment stopped.`);
  console.log(`Verified ${name}: ${project.name} (${project.id}), account ${project.accountId}`);
  values.push(`${name.toUpperCase()}_ORG_ID=${project.accountId}`, `DEPLOY_${name.toUpperCase()}=true`);
}
if (process.env.GITHUB_ENV) await appendFile(process.env.GITHUB_ENV, values.join('\n') + '\n');
