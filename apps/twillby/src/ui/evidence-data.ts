/** Public product evidence. Every entry is transcribed from a dated qualification record in the project repository; none is generated, measured or estimated by this page.
 *  Nothing here names a customer, a credential or a private campaign. Where a record kept only the end of a payment hash, only the end is shown. */

export type EvidenceClass = 'public' | 'isolated' | 'operator' | 'sample' | 'human';

export const CLASSES: Record<EvidenceClass, {label: string; short: string; means: string}> = {
  public: {label: 'Public transaction', short: 'Public', means: 'Ran on the public Twillby deployment against the Pudge test network, driven by the operators’ browsers. Test funds only.'},
  isolated: {label: 'Isolated qualification', short: 'Isolated', means: 'Ran on a separate ledger with its own Fiber signers, not on the public site. It exercises the same product code.'},
  operator: {label: 'Operator-assisted native', short: 'Native experiment', means: 'A direct Fiber experiment set up by hand by the operators. It is not production commerce and did not go through the product.'},
  sample: {label: 'Sample data', short: 'Sample', means: 'Made-up data in the guided tour. Nothing in it happened.'},
  human: {label: 'Human validation', short: 'Human', means: 'Independent people using the product without operator control.'},
};

export type Source = {doc: string; section: string};

export type Payment = {
  cls: EvidenceClass; date: string; where: string; service: string; amount?: string; fee?: string; ms?: number; msNote?: string;
  hash?: string; hashEnd?: string; result: string; src: Source;
};

export const EXPLORER = 'https://pudge.explorer.nervos.org/transaction/';

export const AS_OF = 'December 17, 2026';
const DEC17: Source = {doc: 'docs/TESTING_GUIDE.md', section: 'Observed on 17 December 2026'};

const CS: Source = {doc: 'docs/operations/RELEASE_HISTORY_THROUGH_WO010B.md', section: 'Public SUSD admission'};
const WO010C: Source = {doc: 'docs/operations/CURRENT_STATE_THROUGH_WO013A.md', section: 'WO-010C release qualification'};
const HISTORY = 'docs/operations/RELEASE_HISTORY_THROUGH_WO010B.md';
const ISO: Source = {doc: HISTORY, section: 'TW-WO-010A commercial checkpoint'};
const ROUTED_PUBLIC: Source = {doc: 'docs/operations/CURRENT_STATE_THROUGH_WO013A.md', section: 'Dedicated routed channel preflight'};

export const PAYMENTS: Payment[] = [
  {cls:'public',date:'2026-12-12',where:'Public Twillby, dedicated two-hop Pudge route',service:'Routed inventory reliability guide',amount:'1,000,000 SUSD base units',fee:'1,000 SUSD base units',hash:'0xda41db5a932e5ba375f52ebe499f843c764df04e35bb5542dcb66d8616916652',result:'Sender Success, provider invoice Paid. Automated Chromium completed checkout after operator setup.',src:ROUTED_PUBLIC},
  {cls:'public',date:'2026-12-12',where:'Relay Practice Store',service:'Verified-activity benefit redemption',amount:'0.01 SUSD',fee:'0',hash:'0x518a00803d76f09ef4d94e5bd109c1e253a7ed12e2a3395b6127a86b81d86581',result:'Sender Success, provider invoice Paid',src:{doc: 'docs/operations/CURRENT_STATE_THROUGH_WO013A.md', section: 'WO-013A commercial independence'}},
  {cls:'isolated',date:'2026-12-12',where:'Twillby checkout with a pinned two-hop SUSD route',service:'Routed practice resource',amount:'0.01 SUSD principal',fee:'1,000 SUSD base units',hash:'0xcfcc6680a073872102635444d3d24d304693260fae3ff55ff5de53cdcc8784d6',result:'Sender Success, provider invoice Paid. Channel balances confirmed the relay fee.',src:{doc: 'docs/operations/CURRENT_STATE_THROUGH_WO013A.md', section: 'WO-013A commercial independence'}},
  {cls: 'public', date: '2026-12-11', where: 'Public Relay trial, build f0a216d', service: 'Inventory Webhook Recovery Guide', amount: '100,000 shannons', fee: '0',
    hash: '0xf06244bdcad69dfa0bc4e106fe0803d7959a62ac823f715dd1b6a223df92ffee', result: 'Sender Success, recipient invoice Paid', src: WO010C},
  {cls: 'public', date: '2026-12-11', where: 'Public merchant practice programme, build f0a216d', service: 'Practice checklist', amount: '0.01 SUSD', fee: '0',
    hash: '0x1f3fe815ce2a2a78caad6bb2997d05539e97570b99082508650af0501bd1f1c2', result: 'Sender Success, recipient invoice Paid', src: WO010C},
  {cls: 'isolated', date: '2026-12-11', where: 'Paired LiveKit, build e525151', service: 'First metered unit after reconnect', amount: '0.01 SUSD', fee: '0',
    hash: '0x9c0f87470df7986ffbc1810e5415f3f973943e3cdb735574fc961bbda641c9b4', result: 'Sender Success, recipient invoice Paid', src: WO010C},
  {cls: 'isolated', date: '2026-12-11', where: 'Paired LiveKit, build e525151', service: 'Metered unit after reloading a paid session', amount: '0.01 SUSD', fee: '0',
    hash: '0xe404cac2aa267489aa17965d8101abd928e797bd7be6af7696c9f83183059045', result: 'Sender Success, recipient invoice Paid', src: WO010C},
  {cls: 'public', date: '2026-12-11', where: 'Public site, build 8bf30cd, SUSD practice programme', service: 'Resource (guide)', fee: '0', ms: 164, msNote: 'native sender session',
    hash: '0xaef6b4cdeac1176850c8171d36b8847a702fd2ec6024e31bdfe9f797f3a9f57e', result: 'Sender Success, provider invoice Paid', src: CS},
  {cls: 'public', date: '2026-12-11', where: 'Public site, build 8bf30cd, SUSD practice programme', service: 'Accepted review', fee: '0', ms: 5021, msNote: 'native sender session, includes the hold until acceptance',
    hash: '0xfb20f5ee69d70905dfd1d1b2dd3e92dd4008896133d0f0e06c23097acf3a93f4', result: 'Sender Success, provider invoice Paid', src: CS},
  {cls: 'public', date: '2026-12-11', where: 'Public site, build 8bf30cd, SUSD practice programme', service: 'Metered live session', fee: '0', ms: 252, msNote: 'native sender session for one metered payment',
    hash: '0x20cbf024eab908d6f09f95d7d5b6338aed4e0b2db3b31b3b532009052907fc9a', result: 'Sender Success, provider invoice Paid', src: CS},
  {cls: 'public', date: '2026-12-11', where: 'Public site, independent expert on a second sponsor’s route', service: 'Resource (guide)', amount: '100,000 shannons', fee: '0',
    hash: '0x1c473f4c54362cda510b513f3b0a7b8b2050d18a2cef620c1df35fe30ab5de74', result: 'Success at the second sponsor, Paid on the expert’s own invoice', src: {doc: HISTORY, section: 'WO-010A and WO-010B integration'}},
  {cls: 'public', date: '2026-12-11', where: 'Public site, merchant-confirmed benefit', service: 'Redeemed benefit', amount: '100,000 shannons', fee: '0', hashEnd: '161e50f3',
    result: 'Sender Success, expert Paid. The visits that unlocked it were fixture visits.', src: {doc: HISTORY, section: 'WO-010A and WO-010B integration'}},
  {cls: 'public', date: '2026-12-11', where: 'Public Relay trial', service: 'Recovery guide', amount: '100,000 shannons', fee: '0', hashEnd: 'b04e87e6',
    result: 'Sender Success, recipient Paid. Relay then recorded successful inventory verification.', src: {doc: HISTORY, section: 'Code-free public trial'}},
  {cls: 'public', date: '2026-12-10', where: 'Public site, build b6aa334, Relay and Inspector', service: 'Metered live session', amount: '100,000 shannons', fee: '0', hashEnd: 'a7da4320',
    result: 'Sender Success, provider Paid', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Actual Pudge and LiveKit'}},
  {cls: 'public', date: '2026-12-10', where: 'Public site, build b6aa334, Relay and Inspector', service: 'Requester-accepted review', amount: '200,000 shannons', fee: '0', hashEnd: '512c90c3',
    result: 'Sender Success, provider Paid', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Actual Pudge and LiveKit'}},
  {cls: 'public', date: '2026-12-10', where: 'Public site, build b6aa334, Relay and Inspector', service: 'Webhook Delivery Inspector purchase', amount: '150,000 shannons', fee: '0', hashEnd: '80ff09d1',
    result: 'Sender Success, provider Paid. The Inspector redeemed its purchase-bound receipt independently.', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Actual Pudge and LiveKit'}},
  {cls: 'public', date: '2026-12-10', where: 'Public site, build b6aa334, Relay judge pass', service: 'Recovery guide', amount: '100,000 shannons', fee: '0', hashEnd: '00fc9c05',
    result: 'Sender Success, provider Paid', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Judge pass'}},
  {cls: 'public', date: 'Date not recorded', where: 'Public site, build 51e8a38, Workshop Planner', service: 'Planner resource', amount: '150,000 shannons', fee: '0',
    hash: '0xc740198ea7a4a90836cf5da330eef0b0b472e94ece786da7ed1a36357db01af5', result: 'Sender Success, provider Paid', src: {doc: 'docs/operations/PUBLIC-ACTIVATION-QUALIFICATION.md', section: 'Sponsored activation public Pudge qualification'}},
  {cls: 'public', date: 'Date not recorded', where: 'Public site, build 51e8a38, Workshop Planner', service: 'One metered live-session unit', amount: '100,000 shannons', fee: '0',
    hash: '0xba9e455e86d5b7531dcfa273f0842d53076e4cdd471a6a889233c409a0dc1dbf', result: 'Sender Success, provider Paid', src: {doc: 'docs/operations/PUBLIC-ACTIVATION-QUALIFICATION.md', section: 'Sponsored activation public Pudge qualification'}},
  {cls: 'isolated', date: '2026-12-11', where: 'Isolated ledger, fresh Pudge signer pair', service: 'Resource (guide)', amount: '0.01 SUSD', fee: '0', ms: 148, msNote: 'native sender session',
    hash: '0x808099c7e64e6e03c946df1769e3b05a9f736ecca6c6a3dff3c6c259b4fcc992', result: 'Sender Success, independent invoice Paid', src: ISO},
  {cls: 'isolated', date: '2026-12-11', where: 'Isolated ledger, fresh Pudge signer pair', service: 'Accepted review', amount: '0.01 SUSD', fee: '0', ms: 5719, msNote: 'native sender session, includes the hold',
    hash: '0x8484824e3481e12a96e5ac21da56ca8afbea00a0c4332a48d5a59c623ef10444', result: 'Sender Success, independent invoice Paid', src: ISO},
];

export type Reconciliation = {cls: EvidenceClass; date: string; title: string; lines: string[]; caveat?: string; src: Source};

export const RECONCILIATIONS: Reconciliation[] = [
  {cls:'public',date:'2026-12-12',title:'Public routed SUSD settlement',src:ROUTED_PUBLIC,lines:['The sponsor spent 1,001,000 SUSD base units. The provider received 1,000,000 and the relay earned 1,000.', 'The programme had zero reserved units. The customer receipt and provider earnings matched the canonical ledger.']},
  {cls:'isolated',date:'2026-12-12',title:'Fee-bearing Twillby checkout',src:{doc: 'docs/operations/CURRENT_STATE_THROUGH_WO013A.md', section: 'WO-013A commercial independence'},lines:['Sponsor expenditure was 1,001,000 SUSD base units. Provider principal was 1,000,000 and the forwarding node earned 1,000.', 'The allowance released its remaining reservation. After the replay report, sponsor status recorded a cost of 1,001,000 base units per verified outcome.']},
  {cls: 'isolated', date: '2026-12-11', title: 'Paired LiveKit reconnect', src: WO010C,
    lines: ['The customer reloaded before the first charge and again after settlement. Both rejoins used fresh consent on the same agreement.', 'Two distinct charges totalled 0.02 SUSD with zero fee. The expired reconnect window left zero reserved.']},
  {cls: 'public', date: '2026-12-11', title: 'Public release f0a216d', src: WO010C,
    lines: ['The Relay guide settled 100,000 shannons. The practice checklist settled 0.01 SUSD.', 'Each agreement matched its allowance debit and provider receipt, with zero reserved and zero routing fee.']},
  {cls: 'public', date: '2026-12-11', title: 'Public SUSD practice programme', src: CS,
    lines: ['1 SUSD allocated, with 12 awards capped at 0.03 SUSD each.', 'The canonical ledger recorded 3,000,000 base units (0.03 SUSD) spent with zero reserved after three journeys.', 'Each sender reported Success and each independent provider invoice reported Paid, at zero routing fee.']},
  {cls: 'public', date: '2026-12-11', title: 'Independent expert, public CKB', src: {doc: HISTORY, section: 'WO-010A and WO-010B integration'},
    lines: ['Agreement settled 100,000 shannons with zero fee and zero reservation.', 'Provider earnings reconciled to the same principal as the sponsor’s debit.']},
  {cls: 'public', date: '2026-12-10', title: 'Relay and Inspector qualification case', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Actual Pudge and LiveKit'},
    lines: ['450,000 shannons settled and zero reserved for the case.', 'After these runs the ledger held zero open commerce agreements and 40 dispatch claims: 38 settled and 2 failed.'],
    caveat: 'Two dispatch claims failed. They are part of the record, not removed from it.'},
  {cls: 'isolated', date: '2026-12-11', title: 'Fresh signer pair, isolated ledger', src: ISO,
    lines: ['Sponsor expenditure, provider principal and the cost of the product-verified outcome each reconciled to 0.02 SUSD.', 'The original allowance had 0.01 SUSD remaining with zero reserved.', 'The same sponsor integration then opened a second scoped case with its own allowance.']},
];

export type Outcome = {cls: EvidenceClass; date: string; product: string; claim: string; lines: string[]; src: Source};

export const OUTCOMES: Outcome[] = [
  {cls:'public',date:'2026-12-17',product:'Relay inventory verifier',claim:'Relay verified the repair before the expert was paid',src:DEC17,
    lines:['The expert received 0.002 CKB once after Relay verified the fix on the main site. This operator-led observation has no published payment hash.']},
  {cls:'public',date:'2026-12-17',product:'Twillby live sessions',claim:'Metered payments stopped at the cap',src:DEC17,
    lines:['Four half-minute payments completed in about three seconds each. The call stopped at the cap with no funds left held.', 'A separate one-minute call used 0.0002 CKB and returned the unused fee allowance to the campaign.']},
  {cls:'public',date:'2026-12-17',product:'Twillby live sessions',claim:'A customer rejoined after closing the tab',src:DEC17,
    lines:['The customer reopened the tab after about 20 seconds and rejoined within the 90-second window. No time was charged during the gap. Two half-minute payments completed after the customer returned.']},
  {cls:'public',date:'2026-12-12',product:'Relay inventory verifier',claim:'Product verification and routed payment appear together on the recovered receipt',src:ROUTED_PUBLIC,lines:['The qualification harness ran the inventory replay and reported the result through the sponsor API.', 'The receipt remained visible in a fresh browser context and after reload, with one settled payment and one independently recorded product observation.']},
  {cls: 'public', date: '2026-12-12', product: 'Relay (public trial)', claim: 'The Relay receipt matched verified inventory and settled sponsor spend', src: {doc: 'docs/operations/CURRENT_STATE_THROUGH_WO013A.md', section: 'WO-012A independent trial'},
    lines: ['The returned customer reproduced the failure and then passed all six inventory replay checks.', 'The receipt reported one paid service, 100,000 shannons in sponsor expenditure and 100,000 shannons per verified outcome. The canonical ledger recorded zero reserved.']},
  {cls: 'public', date: '2026-12-10', product: 'Relay (inventory sync sandbox)', claim: 'Relay’s own replay verified the inventory result', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Actual Pudge and LiveKit'},
    lines: ['Recorded at 13:02:48 WAT, with 450,000 shannons settled across the case.', 'Both human resolution fields were unset: the customer and the sponsor did not report a resolution.']},
  {cls: 'public', date: '2026-12-10', product: 'Relay (inventory sync sandbox)', claim: 'A judge pass opened one guide, then Relay verified the result', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Judge pass'},
    lines: ['Verification recorded at 13:03:49 WAT. The guide settled for 100,000 shannons.', 'The customer entered without a separate Twillby account, through Relay’s scoped link.']},
  {cls: 'public', date: '2026-12-11', product: 'Relay (public trial)', claim: 'Relay recorded successful inventory verification', src: {doc: HISTORY, section: 'Code-free public trial'},
    lines: ['The harness had closed the browser after the click; the same authorization was resumed and settled for 100,000 shannons with zero fee.']},
  {cls: 'public', date: 'Date not recorded', product: 'Workshop Planner', claim: 'Sponsor and customer each recorded an outcome observation for the test case', src: {doc: 'docs/operations/PUBLIC-ACTIVATION-QUALIFICATION.md', section: 'Sponsored activation public Pudge qualification'},
    lines: ['The API reported 250,000 shannons of linked expenditure, one confirmed resolution and one achieved milestone.', 'These observations describe the qualification case.']},
  {cls: 'isolated', date: '2026-12-11', product: 'Originating product report through a sponsor integration', claim: 'Cost of the verified outcome equalled sponsor expenditure', src: ISO,
    lines: ['0.02 SUSD of cost for the product-verified outcome, equal to the sponsor’s expenditure and the provider’s principal.']},
];

export const TIMINGS_NOTE = 'Native timings are Fiber sender-session durations for one payment. A review’s duration includes the time it was held before acceptance, so it is not a measure of settlement speed. In an earlier Relay run, the product’s own verification was recorded 22 seconds after the request.';

export const MULTIHOP = {
  date: '2026-12-11',
  funding: {hash: '0x2bc969037f7fa0c559044ee57da89d143a58ce72fdae47d46334ffe20bd1bf59', note: 'Funded fresh sender, relay and receiver keys with 2,000 plain testnet CKB and 20 SUSD from the direct qualification merchant’s verified on-chain change cells.'},
  success: {hash: '0xbb97ba709c6b71198c87f521439b3124fe4e3485ec90ccb1888ae7771c1c43ea', ms: 394, sender: '1,001,000', receiver: '1,000,000', relay: '1,000'},
  firstAttempt: 'A first attempt failed: the explicit route’s upstream expiry did not cover the downstream channel’s observed forwarding delta. Its claim was preserved and confirmed terminal before a new invoice was issued.',
  expiry: {hash: '0x212d2431dd2f6b01fdd3b73a47ed561e90bcce07231e064b3e908947bdb9fb2b', note: 'A separate natural-expiry test payment shows committed TLCs after the invoice window elapsed. The native expiry time decodes to December 18, 01:44:21 UTC. It was still Inflight and Received when last recorded.'},
  followThrough: 'A dedicated Pudge route now settles resource purchases on the public Twillby deployment with a 1,000 SUSD base-unit fee cap. See the public settlement and reconciliation records above.',
  src: {doc: HISTORY, section: 'WO-010A and WO-010B integration'},
};

export const HUMAN = {
  recorded: 'No independent human validation is recorded.',
  lines: [
    'The December 9 and 10 runs used operator-controlled browsers with synthetic microphones.',
    'The merchant-confirmed benefit used fixture visits.',
    'Independent customer, expert and founder testing is listed as pending in the project’s own records.',
  ],
  src: {doc: 'docs/operations/RELAY-EXTERNAL-TESTERS.md', section: 'Independent tester handoff'},
};

export const OPEN_ITEMS: {title: string; body: string; src: Source}[] = [
  {title: 'An earlier transfer is still in flight', body: 'The original treasury-receiving transfer, hash 0x1919d13a1bae0fcc87a636f3398be94dc74a08070c85fdf545518142ccaf19ca, still reported Inflight at the sender on December 11. Its claims are retained and only its status is being read. The source receipt and sender probe establish the suffix as 19ca. Earlier handoff notes contained a transcription error.', src: {doc: 'docs/operations/PUBLIC-SPONSORED-QUALIFICATION.md', section: 'Original transfer and ledger'}},
];

export const LIMITS = [
  'Fiber payments are off-chain. Their hashes are recorded by the operators; a visitor cannot query them from a public service today. Only channel funding and closing transactions are on-chain and checkable on the Pudge explorer.',
  'The downloadable snapshot contains the dated qualification observations and their source references. Figures describe the recorded runs.',
];
