import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

/**
 * Password hashing with Argon2id (§5, §19).
 *
 * Argon2id is the OWASP-recommended default. Parameters follow OWASP guidance
 * (>=19 MiB memory, >=2 iterations). The salt is generated and embedded by the
 * library, so each hash is unique; plaintext passwords are never stored.
 */
const ARGON_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON_OPTIONS);
}

/** Verifies a password against a stored hash. Never throws — returns false on any error. */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

// A real hash of a random value, computed once and cached. Used to equalize
// response timing when a login is attempted for a non-existent user (mitigates
// user-enumeration via timing): the same argon2 work is performed either way.
// The random input guarantees it never matches a real password.
let dummyHashCache: Promise<string> | null = null;

export function getDummyHash(): Promise<string> {
  dummyHashCache ??= hashPassword(randomBytes(32).toString('hex'));
  return dummyHashCache;
}
