/**
 * WebAuthn 与服务端之间的 base64url 编解码。
 *
 * @simplewebauthn/server 的 JSON 选项/响应一律用 base64url 字符串传输；
 * 前端调 navigator.credentials 前需要转回 ArrayBuffer，拿到结果后再转回字符串。
 * base64url 字符集 = base64 去掉 '+/'、'=' 填充换成 '-_'。
 */

/** base64url 字符串 → Uint8Array（非法字符静忽略，空串得到空数组） */
export function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(String(s ?? '').replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Uint8Array / ArrayBuffer → base64url 字符串 */
export function bytesToB64url(input: Uint8Array | ArrayBuffer): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* ---------- 服务端 JSON 选项 → navigator.credentials 参数 ---------- */

/** 服务端下发的 PublicKeyCredentialRequestOptionsJSON（仅列出本站用到的字段） */
export interface RequestOptionsJSON {
  challenge: string;
  timeout?: number;
  rpId?: string;
  allowCredentials?: { id: string; transports?: string[] }[];
  userVerification?: UserVerificationRequirement;
}

/** 服务端下发的 PublicKeyCredentialCreationOptionsJSON（仅列出本站用到的字段） */
export interface CreationOptionsJSON {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { type: string; alg: number }[];
  timeout?: number;
  excludeCredentials?: { id: string; transports?: string[] }[];
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  attestation?: AttestationConveyancePreference;
}

export function toRequestOptions(json: RequestOptionsJSON): PublicKeyCredentialRequestOptions {
  return {
    challenge: b64urlToBytes(json.challenge),
    timeout: json.timeout,
    rpId: json.rpId,
    allowCredentials: json.allowCredentials?.map((c) => ({
      id: b64urlToBytes(c.id),
      type: 'public-key' as PublicKeyCredentialType,
      transports: c.transports as AuthenticatorTransport[] | undefined,
    })),
    userVerification: json.userVerification,
  };
}

export function toCreationOptions(json: CreationOptionsJSON): PublicKeyCredentialCreationOptions {
  return {
    challenge: b64urlToBytes(json.challenge),
    rp: { name: json.rp.name, id: json.rp.id },
    user: {
      id: b64urlToBytes(json.user.id),
      name: json.user.name,
      displayName: json.user.displayName,
    },
    pubKeyCredParams: json.pubKeyCredParams.map((p) => ({
      type: p.type as PublicKeyCredentialType,
      alg: p.alg as COSEAlgorithmIdentifier,
    })),
    timeout: json.timeout,
    excludeCredentials: json.excludeCredentials?.map((c) => ({
      id: b64urlToBytes(c.id),
      type: 'public-key' as PublicKeyCredentialType,
      transports: c.transports as AuthenticatorTransport[] | undefined,
    })),
    authenticatorSelection: json.authenticatorSelection,
    attestation: json.attestation,
  };
}

/* ---------- navigator.credentials 结果 → 服务端 JSON ---------- */

export interface AuthenticatorResponseJSON {
  clientDataJSON: string;
  authenticatorData?: string;
  signature?: string;
  userHandle?: string;
  attestationObject?: string;
}

export interface CredentialJSON {
  id: string;
  rawId: string;
  type: string;
  response: AuthenticatorResponseJSON;
  transports?: string[];
  authenticatorAttachment?: string;
}

/** PublicKeyCredential → 可 JSON 序列化结构（POST 给 /passkey(s) 接口） */
export function credentialToJSON(cred: PublicKeyCredential): CredentialJSON {
  const response = cred.response as AuthenticatorAssertionResponse & AuthenticatorAttestationResponse;
  const json: CredentialJSON = {
    id: cred.id,
    rawId: bytesToB64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bytesToB64url(response.clientDataJSON),
    },
  };
  if (typeof response.authenticatorData !== 'undefined') {
    json.response.authenticatorData = bytesToB64url(response.authenticatorData);
  }
  if (typeof response.signature !== 'undefined') {
    json.response.signature = bytesToB64url(response.signature);
  }
  if (typeof response.userHandle !== 'undefined' && response.userHandle !== null) {
    json.response.userHandle = bytesToB64url(response.userHandle);
  }
  if (typeof response.attestationObject !== 'undefined') {
    json.response.attestationObject = bytesToB64url(response.attestationObject);
  }
  // 注册响应才有：getTransports() 提示后续登录该走什么通道（usb/internal/hybrid…）
  const withTransports = response as { getTransports?: () => string[] };
  if (typeof withTransports.getTransports === 'function') {
    json.transports = withTransports.getTransports.call(response) || [];
  }
  if (cred.authenticatorAttachment) json.authenticatorAttachment = cred.authenticatorAttachment;
  return json;
}

/** navigator.credentials.get({ mediation: 'conditional' }) 参数类型（TS DOM lib 未带 mediation 字段的兜底） */
export interface ConditionalMediationCredentialRequest {
  mediation: 'conditional';
  publicKey?: PublicKeyCredentialRequestOptions;
  signal?: AbortSignal;
}

/** isConditionalMediationAvailable 的类型安全访问（部分浏览器/TS lib 缺该方法） */
export function conditionalMediationAvailable(): Promise<boolean> {
  const pkc = window.PublicKeyCredential as unknown as {
    isConditionalMediationAvailable?: () => Promise<boolean>;
  };
  if (typeof pkc?.isConditionalMediationAvailable !== 'function') return Promise.resolve(false);
  try {
    return pkc.isConditionalMediationAvailable();
  } catch {
    return Promise.resolve(false);
  }
}
