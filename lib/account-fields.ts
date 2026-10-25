// Mirrors server/emailaddr and server/user/credentials.go; the server has
// the final say, this only catches typos before a round trip.

export const EMAIL_MAX_LENGTH = 254;
export const NAME_MAX_LENGTH = 100;

const EMAIL_SHAPE = /^[^\s@"()<>[\]\\,;]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}\p{N}]{2,}$/u;

export function isPlausibleEmail(email: string): boolean {
  const value = email.trim();
  return value.length <= EMAIL_MAX_LENGTH && EMAIL_SHAPE.test(value);
}
