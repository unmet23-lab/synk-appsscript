'use strict';

// Exact mail hosts only. Shared mail relays, free mail domains and arbitrary
// subdomains cannot establish the merchant's identity.
const sources = [
  ['Stripe', ['stripe.com', 'mail.stripe.com', 'email.stripe.com'], /^stripe\b/i],
  ['AWS', ['amazonaws.com', 'aws.amazon.com', 'billing.aws.amazon.com', 'amazon.com'], /^(?:aws\b|amazon web services\b)/i],
  ['Google Play', ['google.com', 'googleplay.com', 'play.google.com'], /^google play\b/i],
  ['Apple', ['apple.com', 'email.apple.com', 'itunes.com', 'email.applemusic.com'], /^(?:apple\b|icloud\b|아이클라우드)/i],
  ['OpenAI', ['openai.com', 'mail.openai.com', 'email.openai.com', 'tm.openai.com'], /^(?:openai\b|chatgpt\b|챗지피티)/i],
  ['Anthropic', ['anthropic.com', 'mail.anthropic.com', 'claude.ai'], /^(?:anthropic\b|claude\b|클로드)/i],
  ['Notion', ['notion.so', 'mail.notion.so', 'notion.com', 'mail.notion.com', 'makenotion.com'], /^(?:notion\b|노션)/i],
  ['Figma', ['figma.com', 'email.figma.com', 'mail.figma.com'], /^(?:figma\b|피그마)/i],
  ['GitHub', ['github.com', 'email.github.com'], /^(?:github\b|깃허브)/i],
  ['Namecheap', ['namecheap.com', 'mail.namecheap.com'], /^namecheap\b/i],
  ['GoDaddy', ['godaddy.com', 'email.godaddy.com', 'e.godaddy.com'], /^go\s?daddy\b/i],
  ['Cloudflare', ['cloudflare.com', 'notify.cloudflare.com'], /^cloudflare\b/i],
  ['가비아', ['gabia.com', 'gabia.co.kr'], /^(?:가비아|gabia\b)/i],
  ['KG이니시스', ['inicis.com', 'mail.inicis.com'], /^(?:KG\s?이니시스|이니시스|inicis\b)/i],
  ['토스페이먼츠', ['tosspayments.com', 'mail.tosspayments.com'], /^(?:토스페이먼츠|toss\s?payments\b)/i],
  ['NHN KCP', ['kcp.co.kr', 'mail.kcp.co.kr'], /^(?:NHN\s?KCP\b|KCP\b|한국사이버결제)/i],
  ['SK텔레콤', ['sktelecom.com', 'tworld.co.kr', 'bill.tworld.co.kr'], /^(?:SK\s?텔레콤|SK\s?telecom\b|SKT\b)/i],
  ['KT', ['kt.com', 'mail.kt.com', 'bill.kt.com'], /^(?:KT\b|케이티)/i],
  ['LG유플러스', ['lguplus.co.kr', 'lguplus.com', 'uplus.co.kr'], /^(?:LG\s?유플러스|LG\s?U\+|LG\s?Uplus\b)/i]
];

const services = new Set(sources.map(([name]) => name));
const hosts = new Map(sources.flatMap(([name, domains]) => domains.map(domain => [domain, name])));
const processors = new Set(['Stripe', 'KG이니시스', '토스페이먼츠', 'NHN KCP']);
// One account at these stores can hold several unrelated subscriptions and one-off purchases.
const marketplaces = new Set(['Google Play', 'Apple']);

// A trusted host also sends collaboration, security and product notices. Only a
// billing mailbox may establish the purpose of a message from its body alone.
const billingMailbox = /(?:^|[+._-])(?:billing|bills?|receipts?|invoices?|invoicing|payments?|orders?|purchases?|subscriptions?|renewals?)(?:[+._-]|$)/i;
// Exact store addresses that send only order, subscription and refund mail.
const billingAddresses = new Map([
  ['googleplay-noreply@google.com', 'Google Play'],
  ['no_reply@email.apple.com', 'Apple'],
]);

function isBillingSender(address, service) {
  if (billingAddresses.has(address)) return billingAddresses.get(address) === service;
  return billingMailbox.test(address.slice(0, address.indexOf('@')));
}

function identifyService(domain, address, subject, body) {
  const sender = hosts.get(domain);
  if (!sender) return null;
  const context = subject + '\n' + body;
  // Consumer Amazon receipts and other Google products share these mail hosts.
  if (domain === 'amazon.com' && !/\baws\b|amazon web services/i.test(address + ' ' + context)) return null;
  if (domain === 'google.com' && !/\bgoogle\s*play\b|구글\s*플레이/i.test(address + ' ' + context)) return null;

  if (!processors.has(sender) && !marketplaces.has(sender)) return sender;
  const named = context.match(/(?:receipt from|invoice from|merchant(?: name)?[ \t]*[:：]|sold by(?:[ \t]*[:：])?|가맹점(?:명)?[ \t]*[:：]|상점(?:명)?[ \t]*[:：]|판매자[ \t]*[:：])[ \t]*(?:\r?\n[ \t]*)?([^\s|][^\r\n|]{0,89})/i);
  if (named) {
    const match = sources.find(([, , alias]) => alias.test(named[1].trim()));
    if (match) return match[0];
    // A processor's customers can be unrelated. Never combine all their
    // subscriptions as if they were accounts with the same service.
    if (processors.has(sender)) return null;
  }
  return sender;
}

const isKnownService = value => services.has(value);
const isTrustedSender = domain => hosts.has(domain);

module.exports = {
  identifyService, isKnownService, isTrustedSender, isBillingSender,
  isProcessor: name => processors.has(name), isMarketplace: name => marketplaces.has(name),
};
