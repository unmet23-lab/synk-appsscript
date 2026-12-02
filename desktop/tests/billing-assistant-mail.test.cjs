'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseBillingMail } = require('../src/billing-assistant-parser.cjs');
const { buildBillingLedger } = require('../src/billing-assistant-ledger.cjs');

// Hand-labelled synthetic correspondence. No real mailbox, customer or provider templates are required.
// Amounts below are in minor units (cents for USD/EUR, whole units for KRW/JPY).
const receivedAt = '2026-12-02T09:10:00Z';
const corpus = [];

function example(name, from, subject, body, expected) {
  const parts = typeof body === 'string' ? { text: body } : body;
  corpus.push({ name, mail: { id: name, receivedAt, authenticated: true, from, subject, ...parts }, expected });
}

example('stripe-vendor-receipt', 'Stripe Receipts <receipts@stripe.com>', 'Your receipt from Notion',
  'Merchant: Notion\nYour monthly subscription payment was successful.\nSubtotal: USD 10.00\nTax: USD 1.00\nAmount paid: USD 11.00\nVisa ending in 4242\nInvoice number: INV-1202',
  { kind: 'receipt', service: 'Notion', cycle: 'monthly', currency: 'USD', amountMinor: 1100, cardLast4: '4242', invoiceId: 'INV-1202' });

example('aws-paid-invoice', 'AWS Billing <no-reply-aws@amazon.com>', 'Your AWS payment receipt',
  'Amazon Web Services\nYour payment was successful.\nInvoice ID: AWS-3607\nAmount paid: USD 147.36\nPayment method: Visa ending in 0018',
  { kind: 'receipt', service: 'AWS', amountMinor: 14736, currency: 'USD', invoiceId: 'AWS-3607', cardLast4: '0018' });

example('play-pass-purchase', 'googleplay-noreply@google.com', 'Your Google Play order receipt',
  'Thanks for subscribing to Google Play Pass.\nMonthly subscription\nTotal: ¥600\nOrder number: GPA.1234-5678-9012-34567',
  { kind: 'receipt', service: 'Google Play', currency: 'JPY', amountMinor: 600, cycle: 'monthly', invoiceId: 'GPA.1234-5678-9012-34567' });

example('apple-euro-invoice', 'Apple <no_reply@email.apple.com>', 'Your receipt from Apple',
  'iCloud+\nMonthly subscription\nTotal: €2.99\nInvoice number: APP-8437\nMastercard ending in 7901',
  { kind: 'receipt', service: 'Apple', currency: 'EUR', amountMinor: 299, cycle: 'monthly', invoiceId: 'APP-8437', cardLast4: '7901' });

example('openai-multirow', 'OpenAI <billing@openai.com>', 'Payment receipt for ChatGPT Plus',
  { html: '<html><style>.price {color: #999}</style><table><tr><td>Monthly subscription</td></tr><tr><td>Subtotal</td><td>$20.00</td></tr><tr><td>Tax</td><td>$2.10</td></tr><tr><th>Amount paid</th><td>$22.10</td></tr></table><p>Invoice number: INV-5803</p></html>' },
  { kind: 'receipt', service: 'OpenAI', currency: 'USD', amountMinor: 2210, cycle: 'monthly', invoiceId: 'INV-5803' });

example('anthropic-quarterly', 'billing@anthropic.com', 'Your payment receipt',
  'Claude Team\nYou have paid $240.00 for your quarterly subscription.\nInvoice number: ANT-3619',
  { kind: 'receipt', service: 'Anthropic', currency: 'USD', amountMinor: 24000, cycle: 'quarterly', invoiceId: 'ANT-3619' });

example('notion-yearly', 'team@makenotion.com', 'Your Notion receipt',
  'Annual plan for your workspace.\nAmount paid: EUR 96.00\nInvoice ID: NOT-903',
  { kind: 'receipt', service: 'Notion', cycle: 'yearly', currency: 'EUR', amountMinor: 9600, invoiceId: 'NOT-903' });

example('figma-charged', 'billing@figma.com', 'Your Figma receipt',
  'Professional Team\nTotal paid: $45.00\nVisa ending in 1409\nBilling cycle: monthly\nNext billing date: 2027-01-02',
  { kind: 'receipt', service: 'Figma', cycle: 'monthly', currency: 'USD', amountMinor: 4500, cardLast4: '1409', nextBillingDate: '2027-01-02' });

example('github-seats', 'GitHub <support@github.com>', '[GitHub] Payment receipt',
  'GitHub Team\n3 seats at $4.00 each.\nTotal paid: $12.00\nBilled monthly.\nReceipt number: GH-330',
  { kind: 'receipt', service: 'GitHub', amountMinor: 1200, currency: 'USD', cycle: 'monthly', invoiceId: 'GH-330' });

example('namecheap-single-purchase', 'orders@namecheap.com', 'Namecheap order receipt',
  'Domain registration\nOne-time payment: USD 14.98\nOrder number: NC-4442',
  { kind: 'receipt', service: 'Namecheap', cycle: 'once', amountMinor: 1498, currency: 'USD', invoiceId: 'NC-4442' });

example('gabia-receipt', '가비아 <billing@gabia.com>', '도메인 결제 완료 안내',
  '도메인 연장 이용료를 결제하셨습니다.\n결제금액: 16,500원\n결제 주기: 연간\n주문번호: GA-6301',
  { kind: 'receipt', service: '가비아', cycle: 'yearly', currency: 'KRW', amountMinor: 16500, invoiceId: 'GA-6301' });

example('inicis-merchant', 'KG이니시스 <receipt@inicis.com>', '카드 결제 완료 안내',
  '상점명: 가비아\n결제금액: 33,000원\n결제수단: 신용카드 끝자리 8802\n주문번호: KG-4723\n1회성 결제',
  { kind: 'receipt', service: '가비아', currency: 'KRW', amountMinor: 33000, cardLast4: '8802', invoiceId: 'KG-4723', cycle: 'once' });

example('skt-mobile-bill', 'SK텔레콤 <bill@sktelecom.com>', '통신 요금 결제 완료',
  '월간 요금이 정상 결제되었습니다.\n납부금액: 49,500원\n신용카드 끝자리 0572',
  { kind: 'receipt', service: 'SK텔레콤', cycle: 'monthly', currency: 'KRW', amountMinor: 49500, cardLast4: '0572' });

example('annual-renewal', 'billing@godaddy.com', 'Your domain subscription will renew',
  'Your annual subscription will renew on December 9, 2026.\nRenewal amount: USD 129.99\nVisa ending in 6612.',
  { kind: 'renewal', service: 'GoDaddy', cycle: 'yearly', currency: 'USD', amountMinor: 12999, nextBillingDate: '2026-12-09', cardLast4: '6612' });

example('github-pending-renewal', 'billing@github.com', 'Upcoming subscription renewal',
  'GitHub Pro\nNext billing date: 2026-12-03\nYou will be charged $4.00 monthly.',
  { kind: 'renewal', service: 'GitHub', cycle: 'monthly', currency: 'USD', amountMinor: 400, nextBillingDate: '2026-12-03' });

example('play-renewal-kr', 'googleplay-noreply@google.com', 'Google Play 정기 결제 갱신 안내',
  'Google Play Pass 월간 구독입니다.\n다음 결제일: 2026년 12월 5일\n예정 금액: 6,500원',
  { kind: 'renewal', service: 'Google Play', cycle: 'monthly', currency: 'KRW', amountMinor: 6500, nextBillingDate: '2026-12-05' });

example('figma-quarter-renewal', 'billing@figma.com', 'Your subscription renews soon',
  'Your quarterly subscription renews on Dec 8, 2026.\nAmount due: €89.50',
  { kind: 'renewal', service: 'Figma', cycle: 'quarterly', currency: 'EUR', amountMinor: 8950, nextBillingDate: '2026-12-08' });

example('cloudflare-renewal', 'Cloudflare <billing@cloudflare.com>', 'Upcoming renewal for your domain',
  'Service: Cloudflare Registrar\nAnnual renewal amount: $25.00\nNext renewal date: 2026-12-10',
  { kind: 'renewal', service: 'Cloudflare', cycle: 'yearly', amountMinor: 2500, currency: 'USD', nextBillingDate: '2026-12-10' });

example('apple-trial-paid-switch', 'no_reply@email.apple.com', 'Your free trial ends soon',
  'Your free trial ends on December 9, 2026. You will be charged ¥980 monthly unless you cancel.',
  { kind: 'trial_end', service: 'Apple', cycle: 'monthly', currency: 'JPY', amountMinor: 980, nextBillingDate: '2026-12-09' });

example('notion-trial-no-price', 'billing@notion.so', 'Your free trial is ending',
  'Thanks for trying the Plus plan.\nTrial end date: 2026-12-05. Your workspace will return to the free plan.',
  { kind: 'trial_end', service: 'Notion', amountMinor: null, currency: null, nextBillingDate: '2026-12-05' });

example('anthropic-trial-eur', 'billing@anthropic.com', 'Reminder: your trial ends tomorrow',
  'Trial ends: 2026-12-03\nAfter your trial, your monthly subscription will renew at EUR 20.00.',
  { kind: 'trial_end', service: 'Anthropic', cycle: 'monthly', currency: 'EUR', amountMinor: 2000, nextBillingDate: '2026-12-03' });

example('kt-trial-end', 'KT <bill@kt.com>', '무료 체험 종료 안내',
  '체험 종료일: 2026.12.09\n이후 월간 요금 9,900원이 청구됩니다.',
  { kind: 'trial_end', service: 'KT', currency: 'KRW', amountMinor: 9900, cycle: 'monthly', nextBillingDate: '2026-12-09' });

example('openai-price-change', 'billing@openai.com', 'Your subscription price is increasing',
  'Your monthly subscription price will increase from USD 20.00 to USD 22.00.\nNext billing date: 2027-01-02',
  { kind: 'price_increase', service: 'OpenAI', currency: 'USD', amountMinor: 2200, cycle: 'monthly', nextBillingDate: '2027-01-02' });

example('figma-notice-new-first', 'billing@figma.com', 'Price increase for your Figma subscription',
  'New price: €18.00\nPrevious price: €16.00\nBilling cycle: monthly\nNext renewal date: 2027-01-02',
  { kind: 'price_increase', service: 'Figma', currency: 'EUR', amountMinor: 1800, cycle: 'monthly', nextBillingDate: '2027-01-02' });

example('kt-price-increase', 'notice@kt.com', '이용 중인 요금제 가격 인상 안내',
  '기존 요금: 33,000원\n변경 후 요금: 36,000원\n결제 주기: 월간\n다음 결제일: 2027-01-02',
  { kind: 'price_increase', service: 'KT', currency: 'KRW', amountMinor: 36000, cycle: 'monthly', nextBillingDate: '2027-01-02' });

example('github-declined', 'support@github.com', '[GitHub] Payment failed',
  'Your card ending in 0107 was declined.\nAmount due: $4.00\nInvoice: GH-1048',
  { kind: 'payment_failed', service: 'GitHub', currency: 'USD', amountMinor: 400, cardLast4: '0107', invoiceId: 'GH-1048' });

example('apple-failed-retry', 'no_reply@email.apple.com', 'There was a problem with your payment',
  'Your monthly subscription payment failed.\nAmount due: ¥1,480\nPlease check your payment details.',
  { kind: 'payment_failed', service: 'Apple', currency: 'JPY', amountMinor: 1480, cycle: 'monthly' });

example('kt-failed', 'billing@kt.com', '자동 결제 실패 안내',
  '신용카드 승인 거절로 결제를 완료하지 못했습니다.\n청구금액: 29,700원',
  { kind: 'payment_failed', service: 'KT', currency: 'KRW', amountMinor: 29700 });

example('anthropic-full-refund', 'billing@anthropic.com', 'Your payment has been refunded',
  'Refund issued: $20.00\nInvoice ID: ANT-0103\nThe full refund was sent to your original payment method.',
  { kind: 'refund', service: 'Anthropic', currency: 'USD', amountMinor: 2000, partialRefund: false, invoiceId: 'ANT-0103' });

example('stripe-partial', 'receipts@stripe.com', 'Your refund from Figma',
  'Merchant: Figma\nA partial refund has been issued.\nOriginal payment: $40.00\nAmount refunded: $8.00\nInvoice ID: INV-0490',
  { kind: 'refund', service: 'Figma', currency: 'USD', amountMinor: 800, partialRefund: true, invoiceId: 'INV-0490' });

example('toss-partial', 'receipt@tosspayments.com', '카드 결제 부분 환불 완료',
  '가맹점명: 가비아\n원 결제금액: 22,000원\n환불금액: 5,500원\n주문번호: TOSS-129',
  { kind: 'refund', service: '가비아', currency: 'KRW', amountMinor: 5500, partialRefund: true, invoiceId: 'TOSS-129' });

example('play-refund', 'googleplay-noreply@google.com', 'Google Play refund confirmation',
  'Your refund of ¥600 for Google Play Pass was issued.\nOrder number: GPA.0000-5555-8811-22334',
  { kind: 'refund', service: 'Google Play', currency: 'JPY', amountMinor: 600, partialRefund: false, invoiceId: 'GPA.0000-5555-8811-22334' });

example('notion-canceled', 'billing@notion.so', 'Subscription cancellation confirmed',
  'Your subscription has been canceled. You can access your workspace through December 31, 2026. No further payments will be taken.',
  { kind: 'cancellation', service: 'Notion', nextBillingDate: null, currency: null, amountMinor: null });

example('openai-cancelled', 'billing@openai.com', 'Your subscription has been cancelled',
  'Your ChatGPT Plus subscription will not renew. We hope to see you again.',
  { kind: 'cancellation', service: 'OpenAI', nextBillingDate: null });

example('lg-cancelled', 'bill@lguplus.co.kr', '정기 결제 해지 완료',
  '신청하신 구독 해지가 완료되었습니다. 다음 달부터 청구되지 않습니다.',
  { kind: 'cancellation', service: 'LG유플러스', nextBillingDate: null });

example('namecheap-unequivocal-amount', 'orders@namecheap.com', 'Your Namecheap receipt',
  'Your one-time purchase was completed.\nTotal paid: EUR 1.234,56\nInvoice: NC-198',
  { kind: 'receipt', service: 'Namecheap', cycle: 'once', currency: 'EUR', amountMinor: 123456, invoiceId: 'NC-198' });

// The first message contains EUC-KR bytes for a Korean receipt. The ASCII envelope
// carries RFC 2047 and MIME transfer encodings, not UTF-8 stand-ins for those bytes.
function wire(name, lines, expected, authentication = true) {
  const raw = Buffer.from(lines.join('\r\n'), 'ascii');
  corpus.push({ name, mail: { raw, authenticated: authentication }, expected });
}

wire('kt-euc-kr-base64', [
  'From: KT <billing@kt.com>',
  'Date: Wed, 02 Dec 2026 18:10:00 +0900',
  'Message-ID: <simulated-407@kt.com>',
  'Subject: =?EUC-KR?B?wPzA2iC/tbz2wfU=?=', // 전자 영수증
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=EUC-KR',
  'Content-Transfer-Encoding: base64',
  '',
  'S1Qgv+Sx3cDMILDhwaa1x776vcC0z7TZLg0KsOHBprHdvtc6IDEyLDMwML/4DQq/+bCj',
  'ILG4tbYNCrDhwaa89rTcOiC9xb/rxKu15SCzocDauK4gNDgyMQ0KwM66uMDMvbogufjI',
  'ozogSU5WLTQwNw==',
], { kind: 'receipt', service: 'KT', currency: 'KRW', amountMinor: 12300,
  cycle: 'monthly', cardLast4: '4821', invoiceId: 'INV-407' });

wire('nested-related-qp-html', [
  'From: Figma Billing <billing@figma.com>',
  'Date: Wed, 02 Dec 2026 09:10:00 +0000',
  'Message-ID: <simulated-qp-801@figma.com>',
  'Subject: =?UTF-8?Q?Your_Figma?=',
  ' =?UTF-8?Q?_receipt?=',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed;',
  ' boundary="outer-801"',
  '', 'This is a MIME message.', '--outer-801',
  'Content-Type: multipart/related; boundary="related-801"', '', '--related-801',
  'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '',
  '<html><body><p>Your annual plan payment was successful.</p>',
  '<table><tr><th>Subtotal</th><td>=E2=82=AC99.00</td></tr>',
  '<tr><th>Amount paid</th><td>=E2=82=AC1=',
  '08.90</td></tr></table><p>Invoice number: FIG-801</p>',
  '<a href=3D"https://billing.example.invalid/?next=3D20">View invoice</a></body></html>',
  '--related-801', 'Content-Type: image/png', 'Content-Transfer-Encoding: base64',
  'Content-ID: <brand>', '', 'VGVzdA==', '--related-801--',
  '--outer-801', 'Content-Type: text/plain; name="notes.txt"',
  'Content-Disposition: attachment; filename="notes.txt"', '', 'Price increase; new price: EUR 999.00',
  '--outer-801--',
], { kind: 'receipt', service: 'Figma', currency: 'EUR', amountMinor: 10890, cycle: 'yearly', invoiceId: 'FIG-801' });

wire('mixed-attachment-only', [
  'From: billing@openai.com', 'Date: Wed, 02 Dec 2026 09:10:00 +0000',
  'Message-ID: <simulated-mixed@openai.com>', 'Subject: New help center article',
  'Content-Type: multipart/mixed; boundary=sample-att', '', '--sample-att',
  'Content-Type: text/plain', '', 'We recently updated our billing help center.',
  '--sample-att', 'Content-Type: message/rfc822', 'Content-Disposition: attachment', '',
  'From: billing@openai.com', 'Subject: Your payment receipt', '', 'Amount paid: USD 20.00',
  '--sample-att--',
], null);

wire('bulk-newsletter-list', [
  'From: learn@github.com', 'Date: Wed, 02 Dec 2026 09:10:00 +0000',
  'Message-ID: <simulated-news@github.com>', 'List-Id: GitHub Newsletter <digest.github.com>',
  'Precedence: bulk', 'Subject: Reading your payment receipt',
  'Content-Type: text/plain; charset=UTF-8', '',
  'Monthly developer newsletter. Example receipt: Amount paid: $4.00. Invoice number: GH-100.',
], null);

wire('raw-header-forged-auth', [
  'From: OpenAI <billing@openai.com>', 'Date: Wed, 02 Dec 2026 09:10:00 +0000',
  'Message-ID: <simulated-forged@openai.com>', 'Subject: Payment failed',
  'Authentication-Results: mail.attacker.invalid; dmarc=pass header.from=openai.com',
  '', 'Invoice: INV-7020', 'Amount due: USD 20.00', 'Please confirm your payment.',
], null, false);

example('fake-display-name', 'OpenAI Billing <billing@sample-pay.invalid>', 'Your payment receipt from OpenAI',
  'Monthly subscription. Amount paid: $20.00. Invoice no. INV-321.', null);

example('fake-suffix', 'Figma <billing@figma.com.sample.invalid>', 'Your Figma receipt',
  'Your subscription payment succeeded. Total paid: $50.00.', null);

example('lookalike-punycode', 'GitHub <billing@xn--gthub-bsa.invalid>', '[GitHub] Payment failed',
  'Your card was declined. Amount due: $4.00. Invoice: GH-137.', null);

example('invalid-sender-list', 'billing@notion.so, Billing <pay@sample.invalid>', 'Your Notion receipt',
  'Your monthly payment succeeded. Amount charged: EUR 60.00.', null);

example('wrong-auth', 'billing@openai.com', 'Your subscription has been canceled',
  { text: 'Your subscription has been canceled. No further payments will be taken.', authenticated: false }, null);

example('unverified-source', 'billing@github.com', '[GitHub] Payment failed',
  { text: 'Your payment failed. Amount due: $4.00.', authenticated: undefined }, null);

example('offer-trial', 'marketing@notion.so', 'Start your free trial today',
  'Try Notion Plus free for a month. Plans start at $12 monthly after your free trial ends.', null);

example('renewal-sale', 'offers@godaddy.com', 'Save 20% on domain renewals',
  'Renew today and save. Standard annual renewal: $45.00. Offer ends December 9, 2026.', null);

example('marketing-price', 'news@figma.com', 'Introducing professional plans',
  'Our new annual plans are here. From EUR 16.00 per month. Try them today.', null);

example('github-newsletter', 'news@github.com', 'GitHub newsletter: payments for developers',
  'This month we show how to respond when a payment failed and build a better invoice. Tickets $20.00.', null);

example('apple-login', 'appleid@id.apple.com', 'Your Apple Account was used to sign in',
  'Someone signed in on a new device. If this was you, no action is needed.', null);

example('aws-budget', 'no-reply-aws@amazon.com', 'AWS Budgets: monthly cost threshold exceeded',
  'Your December spending reached USD 80.00. Budget: USD 100.00. This is an estimate.', null);

example('github-order-review', 'support@github.com', 'Your estimated monthly bill',
  'Your current estimated amount is $42.00. Final charges may vary.', null);

example('refund-request-pending', 'no_reply@email.apple.com', 'We received your refund request',
  'Your request to refund $9.99 is under review. You will hear from us after a decision.', null);

example('refund-refused', 'billing@anthropic.com', 'Your refund request was denied',
  'We reviewed your request for a refund of USD 20.00 and could not approve it.', null);

example('cancel-intent', 'billing@notion.so', 'Confirm your cancellation request',
  'To cancel your subscription, confirm below. Your subscription remains active until then.', null);

example('renewal-disable-help', 'support@namecheap.com', 'How to turn off auto-renewal',
  'In this guide, learn how to cancel auto-renewal for your domain.', null);

example('receipt-quoted-reply', 'support@figma.com', 'Re: Design workshop scheduling',
  'The new workshop is on Thursday.\n\nOn Wednesday, Billing wrote:\n> Your subscription has been canceled.\n> Total paid: $45.00', null);

example('kr-promo', 'offers@kt.com', '(광고) 지금 가입하고 결제 혜택 받으세요',
  '체험 종료 후 월 9,900원! 카드 결제 시 혜택을 드립니다.', null);

example('kr-unapproved', 'receipt@inicis.com', '주문서가 생성되었습니다',
  '가맹점명: 가비아\n입금 예정 금액: 22,000원\n아직 결제가 완료되지 않았습니다.', null);

example('test-mode-receipt', 'receipts@stripe.com', '[TEST] Your receipt from Notion',
  'This is a test payment in sandbox mode.\nMerchant: Notion\nAmount paid: $100.00', null);

example('receipt-with-canadian-dollars', 'billing@figma.com', 'Your Figma receipt',
  'Invoice: FIG-234\nAmount paid: CAD $49.95',
  { kind: 'receipt', service: 'Figma', invoiceId: 'FIG-234', amountMinor: null, currency: null });

example('receipt-with-chinese-yuan', 'billing@figma.com', 'Your Figma receipt',
  'Invoice: FIG-123\nAmount paid: CNY ¥130',
  { kind: 'receipt', service: 'Figma', invoiceId: 'FIG-123', amountMinor: null, currency: null });

example('french-grouped-euros', 'billing@figma.com', 'Your Figma receipt',
  'Invoice: FIG-724\nAmount paid: EUR 1\u202f234,56',
  { kind: 'receipt', service: 'Figma', invoiceId: 'FIG-724', amountMinor: 123456, currency: 'EUR' });

example('euro-whole-group-suffix', 'billing@figma.com', 'Your Figma receipt',
  'Annual subscription\nAmount paid: 1 234 EUR\nInvoice: FIG-725',
  { kind: 'receipt', service: 'Figma', cycle: 'yearly', amountMinor: 123400, currency: 'EUR' });

example('euro-whole-group-prefix', 'billing@figma.com', 'Your Figma receipt',
  'Annual subscription\nAmount paid: EUR 1 234\nInvoice: FIG-726',
  { kind: 'receipt', service: 'Figma', cycle: 'yearly', amountMinor: 123400, currency: 'EUR' });

example('euro-symbol-after-price', 'billing@figma.com', 'Your Figma receipt',
  'Monthly subscription\nAmount paid: 24,99 €\nInvoice: FIG-727',
  { kind: 'receipt', service: 'Figma', cycle: 'monthly', amountMinor: 2499, currency: 'EUR' });

example('euro-amount-and-users', 'billing@figma.com', 'Your Figma receipt',
  'Amount paid: €20 300 users\nInvoice: FIG-728',
  { kind: 'receipt', service: 'Figma', amountMinor: 2000, currency: 'EUR' });

example('two-denominated-totals', 'billing@figma.com', 'Your Figma receipt',
  'Amount paid: 1 234 €\nAmount paid: USD 1,300.00\nInvoice: FIG-729',
  { kind: 'receipt', service: 'Figma', amountMinor: null, currency: null });

example('renewal-paid-in-past', 'billing@figma.com', 'Your subscription has been renewed',
  'Your monthly subscription has been renewed.\nTotal: USD 24.99\nInvoice ID: FIG-730',
  { kind: 'receipt', service: 'Figma', cycle: 'monthly', amountMinor: 2499, currency: 'USD', invoiceId: 'FIG-730' });

example('renewal-to-be-billed', 'billing@figma.com', 'Your subscription will be renewed',
  'Renewal amount: EUR 19,99\nMonthly plan\nNext billing date: 2026-12-09',
  { kind: 'renewal', service: 'Figma', cycle: 'monthly', amountMinor: 1999, currency: 'EUR', nextBillingDate: '2026-12-09' });

example('renewal-example-promotion', 'billing@figma.com', 'Newsletter: Your subscription has been renewed',
  'Annual subscription\nAmount paid: EUR 1 234\nSample invoice: FIG-731',
  null);

example('renewal-did-not-happen', 'billing@figma.com', 'Your subscription has not been renewed',
  'Your subscription has not been renewed. Monthly plan: EUR 19,99',
  null);

example('refund-less-than-original', 'billing@figma.com', 'Your refund from Figma',
  'Original payment: $20.00\nRefunded amount: $2.00\nInvoice: FIG-662',
  { kind: 'refund', service: 'Figma', invoiceId: 'FIG-662', amountMinor: 200, currency: 'USD', partialRefund: true });

example('next-cycle-date-unspecified', 'billing@github.com', 'Your subscription will renew',
  'Your annual subscription will renew next week.\nRenewal amount: USD 48.00',
  { kind: 'renewal', service: 'GitHub', cycle: 'yearly', currency: 'USD', amountMinor: 4800, nextBillingDate: null });

example('trial-end-date-unspecified', 'billing@notion.so', 'Your free trial is ending soon',
  'After your trial ends, your workspace will move to the free plan. No payment is due.',
  { kind: 'trial_end', service: 'Notion', amountMinor: null, currency: null, nextBillingDate: null });


for (const [name, line, currency, amountMinor] of [
  ['euro-after-quantity', 'Pro plan Qty 1 €12.99', 'EUR', 1299],
  ['invoice-before-euro', 'Receipt #2043-1187\n€12.99', 'EUR', 1299],
  ['euro-after-year', 'Paid December 3, 2026 €12.99', 'EUR', 1299],
  ['dutch-quantity-before-price', 'Aantal 1 € 12,99', 'EUR', 1299],
  ['euro-after-invoice-date', 'Spotify Premium 01-12-2026 € 12,99', 'EUR', 1299],
  ['currency-code-after-count', 'Qty 1 EUR 12.99', 'EUR', 1299],
  ['quantity-unit-price-and-total', 'Aantal 1 € 12,99 € 12,99', 'EUR', 1299],
  ['date-unit-price-and-total', 'Spotify Premium 01-12-2026 € 12,99 € 12,99', 'EUR', 1299],
  ['quantity-unit-code-and-total', 'Qty 1 EUR 12.99 EUR 12.99', 'EUR', 1299],
  ['unlabelled-quantity-and-prices', 'Premium 1 € 12,99 € 12,99', 'EUR', 1299],
  ['quantity-and-discounted-total', 'Qty 2 EUR 12.99 EUR 23.00\nTotal: EUR 23.00', 'EUR', 2300],
  ['ambiguous-unit-and-total', 'Qty 2 € 12,99 € 25,98\nInvoice: FIG-731', null, null],
  ['labelled-unit-and-total', 'Qty 2 € 12,99 € 25,98\nTotal: 25,98 €', 'EUR', 2598],
  ['trailing-currency-and-capacity', '9,99 € 9,99 € 100 GB', 'EUR', 999],
  ['trailing-code-and-seat-count', '12.99 EUR 12.99 EUR 1 seat', 'EUR', 1299],
  ['whole-prices-and-seat-count', '12 € 12 € 1 seat', 'EUR', 1200],
  ['three-suffix-prices', '9,99 € 1,90 € 11,89 €\nTotal: 11,89 €', 'EUR', 1189],
  ['amount-before-quantity', 'Total: 9,99 € 100 GB', 'EUR', 999],
  ['suffix-price-before-storage', 'Espace disque 9,99 € 100 GB', 'EUR', 999],
  ['storage-after-price', 'Storage plan €9 100 GB', 'EUR', 900],
  ['minutes-after-price', 'Mobile plan $15 500 minutes', 'USD', 1500],
  ['yen-before-capacity', 'Storage plan ¥980 200GB', 'JPY', 980],
  ['grouped-yearly-price', 'Amount paid: EUR 1 234 per year', 'EUR', 123400]
]) {
  example(name, 'billing@figma.com', 'Your payment receipt', line,
    {kind:'receipt', service:'Figma', currency, amountMinor});
}

test('a flattened line of suffix prices keeps the same total through the final seat count', () => {
  const row = '12,99 € '.repeat(4000) + '2 seats';
  const result = parseBillingMail(letter('long-price-row', 'billing@figma.com', 'Your payment receipt', row));
  assert.equal(result.currency, 'EUR');
  assert.equal(result.amountMinor, 1299);
});

for (const { name, mail, expected } of corpus) {
  test(`mail / ${expected?.kind ?? 'excluded'} / ${name}`, () => {
    const actual = parseBillingMail(mail);
    if (expected === null) {
      assert.equal(actual, null, 'Excluded mail must produce no billing event');
      return;
    }
    assert.ok(actual, 'Billing event was missed');
    for (const [field, value] of Object.entries(expected)) {
      assert.deepEqual(actual[field], value, field);
    }
    assert.equal(actual.occurredOn, '2026-12-02');
    assert.deepEqual(parseBillingMail(mail), actual, 'Repeated parsing must be deterministic');
  });
}

// Regression cases from the independent review. Each mail goes through the parser and
// then the ledger, so a misread field shows up as the wrong subscription state.
function letter(id, from, subject, text, day = '2026-12-02', extra = {}) {
  return { id, receivedAt: day + 'T09:00:00Z', authenticated: true, accountId: 'mailbox-1', from, subject, text, ...extra };
}
function ledgerOf(mails, asOf) {
  return buildBillingLedger(mails.map(parseBillingMail).filter(Boolean), { asOf });
}
const ofType = (snapshot, type) => snapshot.alerts.filter(a => a.type === type);
const notionReceipt = letter('notion-paid', 'Notion <billing@notion.so>', 'Your Notion receipt',
  'Plus plan, billed monthly.\nAmount paid: $10.00\nInvoice number: NOT-1001', '2026-12-01');
const play = (id, item, amount, order, day = '2026-12-02') => letter(id, 'Google Play <googleplay-noreply@google.com>',
  'Your Google Play order receipt', `Thanks for subscribing.\nItem: ${item}\nMonthly subscription\nTotal: ${amount}\nOrder number: ${order}`, day);

test('review P1-1 / 알림 발신의 언급 메일 본문에 해지 완료가 있어도 결제로 보지 않는다', () => {
  const mention = letter('mention', 'Notion <notify@mail.notion.so>', 'Kim님이 회원님을 언급했습니다',
    '체크리스트: 넷플릭스 구독 해지 완료', '2026-12-03');
  assert.equal(parseBillingMail(mention), null);
  const out = ledgerOf([notionReceipt, mention], '2026-12-05');
  assert.equal(out.subscriptions[0].status, 'active');
  assert.equal(out.totals[0].monthlyMinor, 1000);
});

test('review P1-1 / 알림 발신의 비결제 제목 메일은 본문 금액으로 구독을 만들지 않는다', () => {
  const fake = letter('fake', 'Notion <notify@mail.notion.so>', '주간 업데이트', '영수증 정리 결제금액: 99,000원 월간');
  assert.equal(parseBillingMail(fake), null);
  assert.deepEqual(ledgerOf([fake], '2026-12-05').subscriptions, []);
});

test('review P1-1 / 협업 발신, 협업 제목, 따옴표 안 페이지 제목은 결제 근거가 아니다', () => {
  for (const mail of [
    letter('quoted-kr', 'Notion <notify@mail.notion.so>', "Kim님이 '구독 해지 완료' 페이지를 공유했습니다", '열어 보기'),
    letter('quoted-en', 'Notion <notify@mail.notion.so>', 'Updated: "Your subscription has been cancelled" checklist', 'Open the page.'),
    letter('comment', 'Figma <comments-noreply@figma.com>', 'Kim commented on Receipt redesign', 'Total paid: $45.00'),
    letter('invite', 'Notion <invite@notion.so>', 'Your receipt workspace invitation', 'Amount paid: $10.00'),
    letter('calendar', 'Notion <calendar@notion.so>', 'Payment receipt review', 'Amount paid: $10.00'),
    letter('mention-billing', 'Notion <billing@notion.so>', 'Kim mentioned you in Billing notes', 'Your subscription has been canceled.'),
    letter('support-body', 'Notion <support@notion.so>', 'About your Notion plan', 'Your subscription has been canceled.'),
  ]) assert.equal(parseBillingMail(mail), null, mail.id);
});

test('review P1-1 / 결제 전용 발신은 제목에 근거가 없어도 본문으로 종류를 정한다', () => {
  const ended = letter('billing-body', 'Notion <billing@notion.so>', 'About your Notion plan',
    'Your subscription has been canceled.', '2026-12-03');
  assert.equal(parseBillingMail(ended).kind, 'cancellation');
  assert.equal(ledgerOf([notionReceipt, ended], '2026-12-05').subscriptions[0].status, 'ended');
});

test('review P1-2 / 같은 계정의 Google Play 구독 둘은 따로 남고 인상 경보 없이 합계를 더한다', () => {
  const pass = play('pass', 'Play Pass', '6,500원', 'GPA.1111-2222-3333-44444');
  const yt = play('yt', 'YouTube Premium (YouTube)', '14,900원', 'GPA.5555-6666-7777-88888', '2026-12-05');
  const out = ledgerOf([pass, yt], '2026-12-10');
  assert.equal(out.subscriptions.length, 2);
  assert.deepEqual(out.subscriptions.map(s => s.status), ['active', 'active']);
  assert.deepEqual(out.alerts.filter(a => a.type === 'price_increase' || a.type === 'duplicate_accounts'), []);
  assert.equal(out.totals[0].monthlyMinor, 21400);
  assert.deepEqual(out.totals[0].byService, [{ service: 'Google Play', monthlyMinor: 21400, yearlyMinor: 256800 }]);

  const canceled = letter('yt-cancel', 'Google Play <googleplay-noreply@google.com>',
    'Your Google Play subscription has been canceled', 'Your subscription to YouTube Premium has been canceled.', '2026-12-07');
  const afterCancel = ledgerOf([pass, yt, canceled], '2026-12-10');
  assert.deepEqual(afterCancel.subscriptions.map(s => [s.amountMinor, s.status]).sort(), [[14900, 'ended'], [6500, 'active']]);
  assert.equal(afterCancel.totals[0].monthlyMinor, 6500);

  const refunded = letter('pass-refund', 'Google Play <googleplay-noreply@google.com>', 'Google Play refund confirmation',
    'Your refund of ₩6,500 was issued.\nOrder number: GPA.1111-2222-3333-44444', '2026-12-07');
  const afterRefund = ledgerOf([pass, yt, refunded], '2026-12-10');
  assert.deepEqual(afterRefund.subscriptions.map(s => [s.amountMinor, s.status]).sort(), [[14900, 'active'], [6500, 'ended']]);
  assert.equal(afterRefund.totals[0].monthlyMinor, 14900);
});

test('review P1-2 / 주기 없는 일회성 구매는 기존 구독의 주기를 물려받지 않는다', () => {
  const pass = play('pass', 'Play Pass', '6,500원', 'GPA.1111-2222-3333-44444');
  const app = letter('app', 'Google Play <googleplay-noreply@google.com>', 'Your Google Play order receipt',
    'Item: Puzzle Game\nTotal: 1,200원\nOrder number: GPA.9999-8888-7777-66666', '2026-12-04');
  const unlabelled = letter('app-2', 'Google Play <googleplay-noreply@google.com>', 'Your Google Play order receipt',
    'Total: 3,300원\nOrder number: GPA.1212-3434-5656-78787', '2026-12-05');
  const store = ledgerOf([pass, app, unlabelled], '2026-12-10');
  assert.deepEqual(store.subscriptions.map(s => [s.amountMinor, s.cycle, s.status]), [[6500, 'monthly', 'active']]);
  assert.deepEqual(ofType(store, 'price_increase'), []);
  assert.equal(store.totals[0].monthlyMinor, 6500);

  const domain = letter('domain', '가비아 <billing@gabia.com>', '도메인 결제 완료 안내',
    '도메인 연장 이용료를 결제하셨습니다.\n결제금액: 16,500원\n결제 주기: 연간\n주문번호: GA-6301');
  const extra = letter('extra', '가비아 <billing@gabia.com>', '도메인 결제 완료 안내',
    '신규 도메인 등록 이용료를 결제하셨습니다.\n결제금액: 22,000원\n주문번호: GA-7702', '2026-12-04');
  const gabia = ledgerOf([domain, extra], '2026-12-10');
  assert.deepEqual(gabia.subscriptions.map(s => [s.amountMinor, s.cycle, s.status]), [[16500, 'yearly', 'active']]);
  assert.deepEqual(ofType(gabia, 'price_increase'), []);
  assert.equal(gabia.totals[0].yearlyMinor, 16500);
});

test('review P1-3 / 일할 환불은 「부분」이라는 말이 없어도 구독을 끝내지 않는다', () => {
  const paid = letter('figma-paid', 'billing@figma.com', 'Your Figma receipt',
    'Organization plan, billed monthly.\nAmount paid: $100.00\nInvoice number: FIG-100', '2026-12-01');
  const prorated = letter('figma-prorated', 'billing@figma.com', 'Your refund from Figma',
    "You changed your plan. We've refunded $30.00 for the unused time.", '2026-12-05');
  assert.equal(parseBillingMail(prorated).partialRefund, false);
  const out = ledgerOf([paid, prorated], '2026-12-10');
  assert.equal(out.subscriptions[0].status, 'active');
  assert.equal(out.totals[0].monthlyMinor, 10000);
});

test('review P1-4 / 인보이스 링크와 Order notes에서 인보이스 번호를 꾸며내지 않는다', () => {
  const linked = (id, day, amount) => letter(id, 'billing@figma.com', 'Your Figma receipt',
    `Professional plan, billed monthly.\nAmount paid: ${amount}\nView invoice: https://example.com/invoices/view`, day);
  assert.equal(parseBillingMail(linked('jan', '2026-12-02', '$20.00')).invoiceId, null);
  assert.equal(parseBillingMail(letter('notes', 'orders@namecheap.com', 'Namecheap order receipt',
    'Order notes: gift wrap\nTotal paid: $9.00')).invoiceId, null);
  for (const [text, expected] of [['Invoice No. 12345', '12345'], ['Order no: A-77', 'A-77'], ['Receipt #R2026', 'R2026']]) {
    assert.equal(parseBillingMail(letter('id', 'billing@figma.com', 'Your Figma receipt', text + '\nAmount paid: $20.00')).invoiceId, expected);
  }
  const out = ledgerOf([linked('jan', '2026-12-02', '$20.00'), linked('feb', '2027-01-02', '$25.00')], '2027-01-05');
  assert.equal(out.subscriptions[0].lastEventOn, '2027-01-02');
  assert.equal(out.subscriptions[0].amountMinor, 2500);
  assert.equal(ofType(out, 'price_increase').length, 1);
});

test('review P1-5 / 0원 무료 체험 영수증은 체험으로 두고 종료 경보와 첫 유료 결제를 바르게 잇는다', () => {
  const free = play('yt-free', 'YouTube Premium (YouTube)', '₩0', 'GPA.5555-6666-7777-88888');
  assert.equal(parseBillingMail(free).amountMinor, 0);
  const ending = letter('yt-trial-end', 'Google Play <googleplay-noreply@google.com>', 'Your free trial ends soon',
    'Your free trial ends on 2026-12-30. Then ₩14,900 monthly.', '2026-12-03');
  for (const [asOf, days] of [['2026-12-23', 7], ['2026-12-24', null], ['2026-12-27', 3], ['2026-12-29', 1]]) {
    const out = ledgerOf([free, ending], asOf);
    assert.equal(out.subscriptions[0].status, 'trial');
    assert.deepEqual(out.totals, []);
    assert.deepEqual(ofType(out, 'trial_ending').map(a => a.daysUntil), days === null ? [] : [days]);
  }
  const paid = play('yt-paid', 'YouTube Premium (YouTube)', '14,900원', 'GPA.5555-6666-7777-88888..0', '2026-12-30');
  const converted = ledgerOf([free, ending, paid], '2026-12-31');
  assert.equal(converted.subscriptions[0].status, 'active');
  assert.equal(converted.totals[0].monthlyMinor, 14900);
  assert.deepEqual(ofType(converted, 'price_increase'), []);
});

test('review P1-6 / 「12월 결제」는 월간이 아니고 「1년 연장」은 연간이다', () => {
  const gabia = letter('gabia-dec', '가비아 <billing@gabia.com>', '도메인 결제 완료 안내',
    '12월 결제 내역\n도메인 1년 연장\n결제금액: 16,500원');
  const event = parseBillingMail(gabia);
  assert.equal(event.cycle, 'yearly');
  assert.equal(event.amountMinor, 16500);
  const out = ledgerOf([gabia], '2026-12-10');
  assert.equal(out.totals[0].yearlyMinor, 16500);
  for (const [text, cycle] of [
    ['12개월 이용권\n결제금액: 99,000원', 'yearly'], ['결제금액: 120,000원\n할부: 12개월', null],
    ['결제금액: 120,000원\n12개월 무이자', null], ['2021년 가입 회원\n결제금액: 9,900원', null],
  ]) assert.equal(parseBillingMail(letter('kr-cycle', 'KT <bill@kt.com>', '전자 영수증', text)).cycle, cycle, text);
});

test('「회원」이나 윗줄 「16,500원」의 원은 「원 결제금액」 라벨이 아니다', () => {
  for (const [text, amount] of [
    ['가입 회원\n결제금액: 9,900원', 9900], ['상품금액: 16,500원\n결제금액: 15,000원', 15000],
    ['원 결제금액: 22,000원\n결제금액: 20,000원', 20000],
  ]) assert.equal(parseBillingMail(letter('kr-label', 'KT <bill@kt.com>', '전자 영수증', text)).amountMinor, amount, text);
});

test('review P1-6 / 「할부: 일시불」은 정기 결제를 일회성으로 바꾸지 않는다', () => {
  const monthly = letter('kt-monthly', 'KT <bill@kt.com>', '통신 요금 결제 완료',
    '월간 요금이 정상 결제되었습니다.\n납부금액: 49,500원\n할부: 일시불');
  assert.equal(parseBillingMail(monthly).cycle, 'monthly');
  const next = letter('kt-next', 'KT <bill@kt.com>', '전자 영수증', '결제금액: 49,500원\n할부: 일시불', '2027-01-02');
  assert.equal(parseBillingMail(next).cycle, null);
  const out = ledgerOf([monthly, next], '2027-01-05');
  assert.equal(out.subscriptions[0].status, 'active');
  assert.equal(out.subscriptions[0].lastEventOn, '2027-01-02');
  assert.equal(out.subscriptions[0].nextBillingDate, '2027-02-02');
  assert.equal(out.totals[0].monthlyMinor, 49500);
});

test('review P2-8 / 금액 후보가 수십만 개인 본문도 1초 안에 끝난다', () => {
  for (const filler of ['123 '.repeat(200000), '*'.repeat(200000) + '1234', '1 234 '.repeat(100000)]) {
    const started = process.hrtime.bigint();
    const event = parseBillingMail(letter('large', 'billing@figma.com', 'Your Figma receipt', 'Amount paid: $1.00\n' + filler));
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(elapsedMs < 1000, `took ${elapsedMs}ms`);
    assert.equal(event.amountMinor, 100);
  }
});

test('review P2-10 / 계정 라벨 없는 해지와 갱신은 같은 메일함의 유일한 라벨 계정에 붙는다', () => {
  const team = (id, label, day) => letter(id, 'GitHub <billing@github.com>', '[GitHub] Payment receipt',
    `GitHub Team\nAccount ID: ${label}\nBilled monthly.\nTotal paid: $40.00\nReceipt number: GH-${id}`, day);
  const cancel = letter('cancel', 'GitHub <billing@github.com>', 'Your subscription has been cancelled',
    'Your GitHub Team plan will not renew.', '2026-12-05');
  const ended = ledgerOf([team('1', 'team-42', '2026-12-01'), cancel], '2026-12-10');
  assert.deepEqual(ended.subscriptions.map(s => s.status), ['ended']);
  assert.deepEqual(ofType(ended, 'duplicate_accounts'), []);
  assert.deepEqual(ended.totals, []);

  const renew = letter('renew', 'GitHub <billing@github.com>', 'Upcoming subscription renewal',
    'GitHub Team\nNext billing date: 2026-12-28\nYou will be charged $40.00 monthly.', '2026-12-05');
  const reminded = ledgerOf([team('1', 'team-42', '2026-12-01'), renew], '2026-12-10');
  assert.equal(reminded.subscriptions.length, 1);
  assert.equal(reminded.subscriptions[0].nextBillingDate, '2026-12-28');
  assert.deepEqual(ofType(reminded, 'duplicate_accounts'), []);

  // Two labelled accounts: the unlabelled cancellation could mean either, so neither ends.
  const both = ledgerOf([team('1', 'team-42', '2026-12-01'), team('2', 'team-43', '2026-12-01'), cancel], '2026-12-10');
  assert.deepEqual(both.subscriptions.filter(s => s.accountKey !== parseBillingMail(cancel).accountKey).map(s => s.status),
    ['active', 'active']);
  // Another mailbox is a different scope and keeps its own state.
  const elsewhere = ledgerOf([team('1', 'team-42', '2026-12-01'), { ...cancel, accountId: 'mailbox-2' }], '2026-12-10');
  assert.ok(elsewhere.subscriptions.some(s => s.status === 'active'));
});

const playMail = (id, subject, text, day) => letter(id, 'Google Play <googleplay-noreply@google.com>', subject, text, day);

test('review2 P1-① / 상품 줄 없는 Google Play 단건 구매는 체험을 월 구독으로 바꾸지 않는다', () => {
  const free = playMail('free', 'Your Google Play order receipt',
    'Thanks for subscribing.\nMonthly subscription\nTotal: ₩0\nOrder number: GPA.1000-2000-3000-40000', '2026-02-01');
  const ending = playMail('ending', 'Your free trial ends soon', 'Your free trial ends on 2026-02-15. Then ₩14,900 monthly.', '2026-02-02');
  const single = playMail('single', 'Your Google Play order receipt', 'Total: 3,300원\nOrder number: GPA.1212-3434-5656-78787', '2026-02-05');
  assert.deepEqual([free, ending, single].map(m => parseBillingMail(m).itemKey), [null, null, null]);
  const out = ledgerOf([free, ending, single], '2026-02-08');
  assert.deepEqual(out.subscriptions.map(s => [s.status, s.nextBillingDate]), [['trial', '2026-02-15']]);
  assert.deepEqual(ofType(out, 'trial_ending').map(a => a.daysUntil), [7]);
  assert.deepEqual(out.totals, []);

  // Two unlabelled monthly receipts at different prices stay two plans.
  const monthly = (id, amount, order, day) => playMail(id, 'Your Google Play order receipt',
    `Monthly subscription\nTotal: ${amount}\nOrder number: ${order}`, day);
  const both = ledgerOf([monthly('u1', '3,300원', 'GPA.1111-0000-0000-00001', '2026-02-03'),
    monthly('u2', '9,900원', 'GPA.1111-0000-0000-00002', '2026-02-04')], '2026-02-10');
  assert.deepEqual(both.subscriptions.map(s => [s.amountMinor, s.status]), [[3300, 'active'], [9900, 'active']]);
  assert.equal(both.totals[0].monthlyMinor, 13200);
  assert.deepEqual(ofType(both, 'price_increase'), []);
});

test('review2 P1-② / 처음 보는 상품의 해지 · 환불 · 결제 실패 · 인상 메일은 YouTube Premium을 바꾸지 않는다', () => {
  const yt = play('yt', 'YouTube Premium (YouTube)', '14,900원', 'GPA.5555-6666-7777-88888', '2026-02-01');
  const ytItem = parseBillingMail(yt).itemKey;
  for (const other of [
    playMail('duo-cancel', 'Your Google Play subscription has been canceled', 'Your subscription to Duolingo Super has been canceled.', '2026-02-05'),
    playMail('duo-refund', 'Google Play refund confirmation', 'Your refund of ₩20,000 for Duolingo Super was issued.', '2026-02-05'),
    playMail('duo-failed', 'Your Google Play payment was declined',
      'We could not process your payment.\nItem: Duolingo Super\nAmount due: ₩20,000', '2026-02-05'),
    playMail('duo-price', 'Your subscription price is increasing',
      'The price of your subscription to Duolingo Super will increase to ₩16,900.', '2026-02-05'),
  ]) {
    const parsed = parseBillingMail(other);
    assert.ok(parsed.itemKey && parsed.itemKey !== ytItem, other.id);
    const out = ledgerOf([yt, other], '2026-02-10');
    const row = out.subscriptions.find(s => s.itemKey === ytItem);
    assert.deepEqual([row.status, row.amountMinor, row.nextAmountMinor], ['active', 14900, 14900], other.id);
    assert.equal(out.totals[0].monthlyMinor, 14900, other.id);
    assert.ok(ofType(out, 'price_increase').every(a => a.priorAmountMinor === null && a.itemKey !== ytItem), other.id);
  }
});

test('review2 P2-① / 여러 낱말 제목을 공유하거나 수정한 알림은 결제 근거가 아니다', () => {
  for (const [from, subject] of [
    ['Notion <notify@mail.notion.so>', 'Kim shared Subscription cancelled checklist with you'],
    ['Notion <notify@mail.notion.so>', 'Kim shared Refund completed notes 2026 with you'],
    ['Notion <notify@mail.notion.so>', 'Kim edited Subscription cancelled checklist'],
    ['Notion <notify@mail.notion.so>', 'Kim님이 구독 해지 완료 페이지를 수정했습니다'],
  ]) assert.equal(parseBillingMail(letter('collab', from, subject, 'Your subscription has been canceled.')), null, subject);
  // An ordinary cancellation from the same sender is still read.
  assert.equal(parseBillingMail(letter('real', 'Notion <billing@notion.so>', 'Your subscription has been cancelled', 'Done.')).kind, 'cancellation');
});

test('review2 P2-③ / 「할부개월: 12개월」은 할부라서 연간이 아니다', () => {
  for (const text of ['결제금액: 120,000원\n할부개월: 12개월', '결제금액: 120,000원\n할부 개월수 : 12개월']) {
    const mail = letter('kt-installment', 'KT <bill@kt.com>', '전자 영수증', text);
    assert.equal(parseBillingMail(mail).cycle, null, text);
    assert.deepEqual(ledgerOf([mail], '2026-12-10').totals, [], text);
  }
  assert.equal(parseBillingMail(letter('kt-year', 'KT <bill@kt.com>', '전자 영수증', '결제금액: 120,000원\n이용 기간: 12개월')).cycle, 'yearly');
});

test('review2 P3-① / 공백이나 개행이 64K 이어진 본문도 1초 안에 끝난다', () => {
  const run = 64 * 1024;
  // The first two are as reported. The rest end inside the scanned window or follow a label.
  for (const filler of [' '.repeat(run) + '1', '\n'.repeat(run) + '1', ' '.repeat(run - 64) + '12개월',
    '\n'.repeat(run - 64) + '1', 'Visa ending in' + ' '.repeat(run - 64) + 'x',
    'Invoice number' + '\n'.repeat(run - 64) + 'x', 'Currency: CAD' + ' '.repeat(run - 64) + 'x']) {
    const started = process.hrtime.bigint();
    const event = parseBillingMail(letter('blank', 'billing@figma.com', 'Your Figma receipt', 'Amount paid: $1.00\n' + filler));
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(elapsedMs < 1000, `took ${elapsedMs}ms`);
    assert.equal(event.amountMinor, 100);
  }
});

test('review3 P2-1 / 마켓 메일의 「상품」 · 「앱」 뒤에 공백이 65,000개 이어져도 1초 안에 끝난다', () => {
  const senders = ['Apple <no_reply@email.apple.com>', 'Google Play <googleplay-noreply@google.com>'];
  for (const from of senders) {
    for (const label of ['상품', '앱']) {
      const started = process.hrtime.bigint();
      const event = parseBillingMail(letter('item-blank', from, 'Your receipt', 'Total: $1.00\n' + label + ' '.repeat(65000) + 'x'));
      const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
      assert.ok(elapsedMs < 1000, `${from} ${label} took ${elapsedMs}ms`);
      assert.equal(event.amountMinor, 100);
    }
  }
  // The labels with and without a spaced suffix still name the same product line.
  const keyOf = line => parseBillingMail(letter('item-label', senders[1], 'Your Google Play order receipt', 'Total: $1.00\n' + line)).itemKey;
  assert.ok(keyOf('상품: YouTube Premium'));
  for (const line of ['상품명: YouTube Premium', '상품 이름 : YouTube Premium']) assert.equal(keyOf(line), keyOf('상품: YouTube Premium'), line);
  for (const line of ['앱 이름: Duolingo', '앱이름: Duolingo']) assert.equal(keyOf(line), keyOf('앱: Duolingo'), line);
});


