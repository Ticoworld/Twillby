/** Plain-language versions of the server's activation errors. */
const EXPLAIN: Record<string, string> = {
  'Customer allowance unavailable or exhausted': 'Your sponsored allowance is used up, expired or was withdrawn.',
  'Customer allowance unavailable': 'No active sponsored allowance was found for you here.',
  'Activation offers unavailable': 'Some of the selected services are no longer available.',
  'Activation campaign unavailable': 'This campaign is not open. It needs to be published with an activation goal.',
  'Activation invitation unavailable': 'That invitation could not be found.',
  'Activation blocker unavailable': 'That problem could not be found.',
  'Activation agreement link unavailable': 'That help request cannot be linked to this problem.',
  'Activation outcome authority required': 'Only the sponsor can confirm this.',
  'Invalid activation input': 'Some details are missing or too long.',
  'Revoke the redeemed customer allowance': 'This invitation is already used. Withdraw the allowance instead.',
  'Treasury capacity exceeded': 'The sponsor treasury cannot cover this right now.',
  'Programme allocation exceeded': 'This is more than the campaign budget has left.',
  'Customer already has a campaign allowance': 'You already have an allowance in this campaign.',
  'Allowance adjustment key reused': 'That change was already made with different terms. Reopen the form and try again.',
  'Customer allowance cannot be adjusted': 'This allowance cannot be changed now. Top-ups need an active allowance. Renewals need it to be expired with nothing in progress.',
  'Sponsor credential unavailable': 'That integration key is not valid.',
  'Testnet grant programme limit exceeded': 'Shared testnet funding supports one campaign. To run another, connect your own funded account.',
  'Invitation invalid or used': 'This invitation is not valid any more. Ask your sponsor for a new one.',
};
export const explain = (message: string) => EXPLAIN[message] ?? message;

