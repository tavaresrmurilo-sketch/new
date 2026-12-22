import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

/**
 * Autenticador WebAuthn em software, só para testes: gera chaves (ES256, RS256 ou Ed25519) e assina
 * como um aparelho de verdade. Com `Tamper`, também responde errado de propósito (outro site, outro desafio, sem
 * biometria, assinatura de outra chave...), para provar que o servidor recusa.
 */
export type Tamper = Partial<{
  challenge: string;
  origin: string;
  rpId: string;
  type: string;
  userVerified: boolean;
  userPresent: boolean;
  signWith: KeyObject;
  counter: number;
  userHandle: string;
  crossOrigin: boolean;
}>;

type Credential = { id: string; privateKey: KeyObject; counter: number; userHandle: string };

const b64 = (data: Buffer | Uint8Array | string) => Buffer.from(data).toString("base64url");
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest();

export type KeyKind = "ES256" | "RS256" | "Ed25519";

function newKey(kind: KeyKind): { privateKey: KeyObject; cose: Buffer } {
  const bytes = (value: string | undefined) => Buffer.from(value!, "base64url");
  if (kind === "RS256") {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = publicKey.export({ format: "jwk" });
    return { privateKey, cose: cbor(new Map<number, unknown>([[1, 3], [3, -257], [-1, bytes(jwk.n)], [-2, bytes(jwk.e)]])) };
  }
  if (kind === "Ed25519") {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    return { privateKey, cose: cbor(new Map<number, unknown>([[1, 1], [3, -8], [-1, 6], [-2, bytes(publicKey.export({ format: "jwk" }).x)]])) };
  }
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  return { privateKey, cose: cbor(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, bytes(jwk.x)], [-3, bytes(jwk.y)]])) };
}

/* CBOR mínimo (RFC 8949): inteiros, textos, bytes e mapas. */
function head(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
}
function cbor(value: number | string | Buffer | Map<number | string, unknown>): Buffer {
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string") return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v as Buffer)])]);
}

export class SoftAuthenticator {
  credentials: Credential[] = [];
  /** synced: passkey sincronizada (contador sempre 0), como no iCloud, Google e Samsung. */
  constructor(
    readonly origin: string,
    readonly options: { aaguid?: string; synced?: boolean; key?: KeyKind } = {},
  ) {}

  private authData(rpId: string, counter: number, tamper: Tamper, attested?: Buffer): Buffer {
    const flags = (tamper.userPresent === false ? 0 : 0x01) | (tamper.userVerified === false ? 0 : 0x04) | (this.options.synced ? 0x18 : 0) | (attested ? 0x40 : 0);
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    return Buffer.concat([sha256(tamper.rpId ?? rpId), Buffer.from([flags]), count, attested ?? Buffer.alloc(0)]);
  }

  private clientData(type: string, challenge: string, tamper: Tamper): Buffer {
    return Buffer.from(JSON.stringify({ type: tamper.type ?? type, challenge: tamper.challenge ?? challenge, origin: tamper.origin ?? this.origin, crossOrigin: tamper.crossOrigin ?? false }));
  }

  create(options: PublicKeyCredentialCreationOptionsJSON, tamper: Tamper = {}): RegistrationResponseJSON {
    const { privateKey, cose } = newKey(this.options.key ?? "ES256");
    const credentialId = randomBytes(32);
    const length = Buffer.alloc(2);
    length.writeUInt16BE(credentialId.length);
    const aaguid = Buffer.from((this.options.aaguid ?? "00000000-0000-0000-0000-000000000000").replaceAll("-", ""), "hex");
    const authData = this.authData(options.rp.id!, 0, tamper, Buffer.concat([aaguid, length, credentialId, cose]));
    this.credentials.push({ id: b64(credentialId), privateKey, counter: 0, userHandle: options.user.id });
    return {
      id: b64(credentialId),
      rawId: b64(credentialId),
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64(this.clientData("webauthn.create", options.challenge, tamper)),
        attestationObject: b64(cbor(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]))),
        transports: ["internal", "hybrid"],
      },
    };
  }

  get(options: PublicKeyCredentialRequestOptionsJSON, tamper: Tamper = {}, credential = this.credentials.at(-1)!): AuthenticationResponseJSON {
    const counter = tamper.counter ?? (this.options.synced ? 0 : ++credential.counter);
    const authData = this.authData(options.rpId!, counter, tamper);
    const clientData = this.clientData("webauthn.get", options.challenge, tamper);
    const key = tamper.signWith ?? credential.privateKey;
    const signature = sign(key.asymmetricKeyType === "ed25519" ? null : "sha256", Buffer.concat([authData, sha256(clientData)]), key);
    return {
      id: credential.id,
      rawId: credential.id,
      type: "public-key",
      clientExtensionResults: {},
      response: { clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(signature), userHandle: tamper.userHandle ?? credential.userHandle },
    };
  }
}

export const anotherKey = () => generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
