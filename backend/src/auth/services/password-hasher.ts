import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
const version = "scrypt-v1";
const saltBytes = 16;
const keyBytes = 32;
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyBytes, options, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltBytes);
  const key = await deriveKey(password, salt);

  return [version, salt.toString("hex"), key.toString("hex")].join(":");
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, salt, key, ...extra] = storedHash.split(":");
  if (algorithm !== version || extra.length > 0 ||
    !/^[0-9a-f]{32}$/.test(salt ?? "") || !/^[0-9a-f]{64}$/.test(key ?? "")) {
    return false;
  }

  const expected = Buffer.from(key, "hex");
  const actual = await deriveKey(password, Buffer.from(salt, "hex"));
  return timingSafeEqual(actual, expected);
}
