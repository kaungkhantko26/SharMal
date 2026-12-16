import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app';
import prisma from '../src/config/prisma';

test('agent and rental phones require a valid session and never appear in public collections', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const originals = {
    session: prisma.session.findUnique, agent: prisma.user.findFirst,
    agents: prisma.user.findMany, listing: prisma.listing.findFirst,
    listings: prisma.listing.findMany,
  };
  const phone = '09000000420';
  let expired = false;
  let approved = true;
  let consent = true;
  let viewerId = 1;
  const headers = { Authorization: `Bearer ${'a'.repeat(64)}` };
  try {
    prisma.session.findUnique = (async () => ({
      expiresAt: new Date(Date.now() + (expired ? -60000 : 60000)),
      user: { id: viewerId, name: 'Viewer', email: 'viewer@example.com', role: 'USER' },
    })) as unknown as typeof originals.session;
    prisma.user.findFirst = (async () => ({ id: 42, name: 'Agent', agentPhone: phone, agentApproved: approved })) as unknown as typeof originals.agent;
    prisma.user.findMany = (async (args: any) => {
      assert.equal(args.select.agentPhone, false, 'public directory must not query contact fields');
      return [{ id: 42, name: 'Agent', agentApproved: true }];
    }) as unknown as typeof originals.agents;
    const listing = () => ({ id: 42, contactConsent: consent, contactPhone: phone });
    prisma.listing.findFirst = (async () => listing()) as unknown as typeof originals.listing;
    prisma.listing.findMany = (async () => [listing(), { ...listing(), id: 43 }]) as unknown as typeof originals.listings;

    for (const path of ['/api/agents', '/api/listings']) {
      for (const options of [{}, { headers }]) {
        const response = await fetch(base + path, options);
        const body = await response.text();
        assert.equal(response.status, 200);
        assert.ok(!body.includes(phone), `${path} must not disclose phone numbers`);
      }
    }
    for (const path of ['/api/agents/42', '/api/listings/42']) {
      const redacted = path.includes('agents') ? '' : null;
      const key = path.includes('agents') ? 'agentPhone' : 'contactPhone';
      for (const options of [{}, { headers: { Authorization: 'Bearer malformed' } }]) {
        const response = await fetch(base + path, options);
        assert.equal(response.status, 200);
        assert.equal((await response.json()).data[key], redacted);
        assert.match(response.headers.get('cache-control')!, /private.*no-store/);
      }
      const signedIn = await fetch(base + path, { headers });
      assert.equal((await signedIn.json()).data[key], phone);
      assert.match(signedIn.headers.get('cache-control')!, /private.*no-store/);
      expired = true;
      const signedOut = await fetch(base + path, { headers });
      assert.equal((await signedOut.json()).data[key], redacted, 'expired session must not disclose contacts');
      expired = false;
    }
    consent = false;
    assert.equal((await (await fetch(base + '/api/listings/42', { headers })).json()).data.contactPhone, null);
    approved = false;
    assert.equal((await fetch(base + '/api/agents/42')).status, 404);
    assert.equal((await fetch(base + '/api/agents/42', { headers })).status, 404);
    viewerId = 42;
    assert.equal((await (await fetch(base + '/api/agents/42', { headers })).json()).data.agentPhone, phone);
  } finally {
    prisma.session.findUnique = originals.session;
    prisma.user.findFirst = originals.agent;
    prisma.user.findMany = originals.agents;
    prisma.listing.findFirst = originals.listing;
    prisma.listing.findMany = originals.listings;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
