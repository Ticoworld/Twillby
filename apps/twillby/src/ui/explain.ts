/** Plain-language versions of the server's activation errors. */
const EXPLAIN: Record<string, string> = {
  'Customer allowance unavailable or exhausted': 'Your sponsored help was used up, expired or was withdrawn.',
  'Customer allowance unavailable': 'There is no sponsored funding available for you here.',
  'Activation offers unavailable': 'Some of the selected services are no longer available.',
  'Activation campaign unavailable': 'This campaign is not open. Open the campaign and set its goal first.',
  'Activation invitation unavailable': 'That invitation could not be found.',
  'Activation blocker unavailable': 'That problem could not be found.',
  'Activation agreement link unavailable': 'That help request cannot be linked to this problem.',
  'Activation outcome authority required': 'Only the sponsor can confirm this.',
  'Invalid activation input': 'Some details are missing or too long.',
  'Revoke the redeemed customer allowance': 'This invitation is already used. Stop the customer’s funding instead.',
  'Treasury capacity exceeded': 'The sponsor cannot cover this right now.',
  'Programme allocation exceeded': 'This is more than the campaign budget has left.',
  'Customer already has a campaign allowance': 'You already have sponsored funding in this campaign.',
  'Allowance adjustment key reused': 'That change was already made with different terms. Reopen the form and try again.',
  'Customer allowance cannot be adjusted': 'Change funding while it is active, or renew expired funding after any pending help finishes.',
  'Sponsor credential unavailable': 'That product key is not valid.',
  'Testnet grant programme limit exceeded': 'Shared testnet funding supports one campaign. To run another, connect your own funded account.',
  'Product review or milestone already exists for this case': 'This case has already used its review. Choose another kind of help.',
  'Invitation invalid or used': 'This invitation is not valid any more. Ask your sponsor for a new one.',
};
export function explain(message: string, fallback = 'We couldn’t complete that. Try again.') {
  return Object.hasOwn(EXPLAIN, message) ? EXPLAIN[message] : fallback;
}

