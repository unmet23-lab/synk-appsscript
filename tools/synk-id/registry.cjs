'use strict';
// One catalogue for the existing SYNK ID. A catalogue entry is not proof that
// its OAuth registration, transport or product data API is deployed.
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const SERVICES = freeze([
  { id: 'platform', name: 'SYNK 플랫폼', product: 'platform', connection: 'implemented' },
  { id: 'world', name: 'SYNK WORLD', product: 'world', connection: 'implemented' },
  { id: 'messenger', name: 'SYNK 메신저', product: 'messenger', connection: 'implemented' },
  { id: 'teacher', name: 'SYNK WORLD 교사', product: 'world', connection: 'native-implemented' },
  { id: 'fortune', name: 'SYNK 무료 운세', product: 'platform', connection: 'implemented' },
  { id: 'care', name: 'SYNK 플레저', product: 'platform', connection: 'implemented' },
  { id: 'tools', name: 'SYNK 맞춤 도구', product: 'platform', connection: 'legacy' },
  { id: 'path', name: 'SYNK PATH', product: 'platform', connection: 'implemented' },
  { id: 'path-travel', name: 'SYNK PATH 여행', product: 'platform', connection: 'implemented' },
  { id: 'path-app', name: 'SYNK PATH 유학·취업', product: 'platform', connection: 'implemented' },
]);
const native = [['platform',43821], ['world',43822], ['messenger',43823], ['teacher',43824], ['fortune',43825], ['care',43826], ['path',43829]].map(([service, port]) => ({
  id: `${service}-native`, service, product: SERVICES.find(item => item.id === service).product, runtime: 'native', connection: SERVICES.find(item => item.id === service).connection === 'pending-adapter' ? 'pending-adapter' : 'implemented', configKey: service,
  redirectUris: [`http://127.0.0.1:${port}/synk/oauth/${service}/callback`],
}));
const browserRedirects = {
  platform: 'http://127.0.0.1:4280/synk-account/client.html?product=platform',
  world: 'http://127.0.0.1:4280/synk-account/client.html?product=world',
  messenger: 'http://127.0.0.1:4191/api/synk-id/callback',
  teacher: 'http://127.0.0.1:4295/', fortune: 'http://127.0.0.1:4299/', care: 'http://127.0.0.1:4296/',
  path: 'http://127.0.0.1:4292/',
  'path-travel': 'http://127.0.0.1:4303/',
  'path-app': 'http://127.0.0.1:4326/',
};
const browser = Object.entries(browserRedirects).map(([service, callback]) => ({
  id: `${service}-browser`, service, product: SERVICES.find(item => item.id === service).product, runtime: 'browser',
  connection: ['native-implemented', 'pending-adapter'].includes(SERVICES.find(item => item.id === service).connection) ? 'pending-adapter' : 'implemented', configKey: service, redirectUris: [callback],
}));
const CLIENTS = freeze([
  { id: 'world-legacy', service: 'world', product: 'world', runtime: 'legacy', connection: 'legacy', redirectUris: ['synktalk://oauth/callback'], knownIds: { production: '52e3e2ac-e26f-46c4-948a-e4ef84982141', rehearsal: 'f1a08dbc-2677-46bf-9146-db65688bf445' } },
  { id: 'tools-legacy', service: 'tools', product: 'platform', runtime: 'legacy', connection: 'legacy', redirectUris: ['https://synk.im/brief/computer/', 'https://synk.im/brief/meeting/'], knownIds: { production: '291a98a7-4fa8-44fe-b5de-8acb790bea21' } },
  ...native, ...browser,
]);
const LEGACY_CLIENT_IDS = freeze(Object.fromEntries(['production', 'rehearsal'].map(environment => [environment,
  Object.fromEntries(CLIENTS.filter(client => client.knownIds?.[environment]).map(client => [client.service, client.knownIds[environment]])),
])));
// Historical public identities retained in a completed provisioning journal.
// These are preservation-only: never register them, select them with --only,
// or regenerate their runtime configs. The full remote mapping digest must
// still match before a provisioner can accept any of these exact bindings.
const PRESERVED_CLIENT_BINDINGS = freeze([
  { id: 'rehearsal-native', product: 'platform', knownIds: { production: '17e1fbfb-8899-4186-8cf7-a40b1732b84e' } },
  { id: 'family-album-native', product: 'platform', knownIds: { production: '4f1c015d-0523-4b61-9b10-6c3faa09217a' } },
  { id: 'rehearsal-browser', product: 'platform', knownIds: { production: 'd578f783-64a0-4a97-b780-04246d669f43' } },
  { id: 'family-album-browser', product: 'platform', knownIds: { production: '0f9f91d5-4032-4ff3-bb8d-2af1c646633a' } },
  // Registered in rehearsal only; the experiment was folded on 2026-12-24.
  { id: 'dating-browser', product: 'platform', knownIds: { rehearsal: '42cd91ff-6b8d-4202-93fe-5748ca4fa663' } },
]);
// Public-site registrations do not enter the local config generators.
// The dedicated provisioner preserves the existing loopback/native bindings.
const PUBLIC_CARE_CLIENT = freeze({ id: 'care-public-browser', service: 'care', product: 'platform', runtime: 'browser', environment: 'production', redirectUris: ['https://synk.im/care/'] });
const WORKSPACE_TEACHER_CLIENT = freeze({ id: 'teacher-workspace-public-browser', service: 'teacher', product: 'world', runtime: 'browser', environment: 'production', redirectUris: ['https://workspace.synk.im/api/teaching/callback'] });
const COMPANY_CLOUD = freeze({
  origin: 'https://workspace.synk.im', environment: 'production',
  staff: { registration: 'messenger-browser', product: 'messenger', redirectUri: 'https://workspace.synk.im/api/synk-id/callback' },
  customer: { id: 'company-customer-public-browser', service: 'company-customer', product: 'platform', runtime: 'browser', redirectUris: ['https://workspace.synk.im/api/customer/synk-id/callback'] },
});
module.exports = { SERVICES, CLIENTS, PRESERVED_CLIENT_BINDINGS, PUBLIC_CARE_CLIENT, WORKSPACE_TEACHER_CLIENT, COMPANY_CLOUD, LEGACY_CLIENT_IDS, TOOL_REDIRECTS: CLIENTS.find(client => client.id === 'tools-legacy').redirectUris };
