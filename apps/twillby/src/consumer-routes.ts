const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const consumerPath = new RegExp(
  '^/app(?:/(?:explore|communities|wallet|organizer|provider)|/join/[0-9a-f]{64}|/communities/' +
  uuid + '(?:/programmes/' + uuid + '(?:/(?:services|opportunities|activity)/' + uuid + ')?)?)?/?$',
);

export function programmePath(community: string, programme: string) {
  return '/app/communities/' + community + '/programmes/' + programme;
}
