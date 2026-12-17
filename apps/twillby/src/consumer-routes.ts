const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const invitation = '(?:[A-Za-z0-9_-]{43}|[0-9a-f]{64})';
export const invitationCode = new RegExp('^' + invitation + '$');
export const consumerPath = new RegExp(
  '^/app(?:/(?:explore|communities|wallet|organizer|provider|sponsored|benefits|operator|reset)|/benefit/' + uuid + '|/join/' + invitation + '|/communities/' +
  uuid + '(?:/programmes/' + uuid + '(?:/(?:services|opportunities|activity)/' + uuid + ')?)?)?/?$',
);

export function programmePath(community: string, programme: string) {
  return '/app/communities/' + community + '/programmes/' + programme;
}
