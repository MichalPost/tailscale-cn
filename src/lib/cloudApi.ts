import { invoke } from "@tauri-apps/api/core";
import { load } from "@tauri-apps/plugin-store";
import { isTauriRuntime } from "@/lib/tailscale";

const STORE = "tailcn-settings.json";

export type AuthMode = "token" | "oauth";

export interface CloudCreds {
  mode: AuthMode;
  token: string;
  clientId: string;
  clientSecret: string;
  tailnet: string;
  scopes: string;
  tags: string;
}

export interface ApiDevice {
  id: string;
  nodeId: string;
  hostname: string;
  name: string;
  user: string;
  os: string;
  addresses: string[];
  authorized: boolean;
  connectedToControl: boolean;
  lastSeen?: string | null;
  clientVersion: string;
  updateAvailable: boolean;
  tags: string[];
  isExternal: boolean;
  keyExpiryDisabled: boolean;
  expires?: string | null;
  advertisedRoutes: string[];
  enabledRoutes: string[];
  blocksIncomingConnections: boolean;
}

export interface ApiUser {
  id: string;
  loginName: string;
  displayName: string;
  profilePicUrl: string;
  role: string;
  status: string;
  created: string;
  lastSeen?: string | null;
}

export interface ApiKeyInfo {
  id: string;
  key?: string | null;
  keyType: string;
  description: string;
  created: string;
  expires?: string | null;
  revoked?: string | null;
  invalid?: boolean | null;
  scopes: string[];
  tags: string[];
}

export interface DnsView {
  nameservers: string[];
  magicDns: boolean;
  searchPaths: string[];
}

export interface TailnetSettingsView {
  devicesApprovalOn?: boolean | null;
  devicesAutoUpdatesOn?: boolean | null;
  devicesKeyDurationDays?: number | null;
  usersApprovalOn?: boolean | null;
  networkFlowLoggingOn?: boolean | null;
  httpsEnabled?: boolean | null;
  postureIdentityCollectionOn?: boolean | null;
  aclsExternallyManagedOn?: boolean | null;
  aclsExternalLink?: string | null;
  routeSelection?: string | null;
}

export interface CreateAuthKeyRequest {
  description: string;
  reusable: boolean;
  ephemeral: boolean;
  preauthorized: boolean;
  tags: string[];
  expirySeconds?: number | null;
}

async function settings() {
  if (!isTauriRuntime()) return null;
  return load(STORE, { defaults: {}, autoSave: true });
}

export function emptyCreds(): CloudCreds {
  return {
    mode: "token",
    token: "",
    clientId: "",
    clientSecret: "",
    tailnet: "-",
    scopes: "",
    tags: "",
  };
}

export function credsReady(c: CloudCreds): boolean {
  if (c.mode === "oauth") {
    return !!c.clientId.trim() && !!c.clientSecret.trim();
  }
  return !!c.token.trim();
}

export async function getCloudCreds(): Promise<CloudCreds> {
  try {
    const s = await settings();
    if (!s) return emptyCreds();
    const mode = ((await s.get<string>("apiAuthMode")) as AuthMode) || "token";
    return {
      mode: mode === "oauth" ? "oauth" : "token",
      token: (await s.get<string>("apiToken")) ?? "",
      clientId: (await s.get<string>("oauthClientId")) ?? "",
      clientSecret: (await s.get<string>("oauthClientSecret")) ?? "",
      tailnet: (await s.get<string>("apiTailnet")) ?? "-",
      scopes: (await s.get<string>("oauthScopes")) ?? "",
      tags: (await s.get<string>("oauthTags")) ?? "",
    };
  } catch {
    return emptyCreds();
  }
}

export async function setCloudCreds(creds: CloudCreds): Promise<void> {
  const s = await settings();
  if (!s) return;
  await s.set("apiAuthMode", creds.mode);
  await s.set("apiToken", creds.token.trim());
  await s.set("oauthClientId", creds.clientId.trim());
  await s.set("oauthClientSecret", creds.clientSecret.trim());
  await s.set("apiTailnet", creds.tailnet.trim() || "-");
  await s.set("oauthScopes", creds.scopes.trim());
  await s.set("oauthTags", creds.tags.trim());
}

export async function clearCloudCreds(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("api_clear_cache").catch(() => {});
  }
  const s = await settings();
  if (!s) return;
  await s.delete("apiToken");
  await s.delete("oauthClientId");
  await s.delete("oauthClientSecret");
  await s.delete("oauthScopes");
  await s.delete("oauthTags");
  await s.set("apiAuthMode", "token");
  await s.set("apiTailnet", "-");
}

function args(creds: CloudCreds) {
  return {
    auth: {
      mode: creds.mode,
      token: creds.token,
      clientId: creds.clientId,
      clientSecret: creds.clientSecret,
      tailnet: creds.tailnet.trim() || "-",
      scopes: creds.scopes,
      tags: creds.tags,
    },
  };
}

export interface RawCall {
  method: string;
  path: string;
  body?: string | null;
  contentType?: string | null;
  accept?: string | null;
  ifMatch?: string | null;
}

export interface RawCallResult {
  status: number;
  body: string;
  etag?: string | null;
}

export interface ApiCatalogItem {
  group: string;
  method: string;
  path: string;
}

function encodeTailnetSegment(tailnet: string): string {
  const t = tailnet.trim();
  if (!t || t === "-") return "-";
  return encodeURIComponent(t);
}

function pathWithTailnet(creds: CloudCreds, path: string): string {
  return path.replaceAll("{tailnet}", encodeTailnetSegment(creds.tailnet));
}

export const cloudApi = {
  test: (creds: CloudCreds) => invoke<string>("api_test", args(creds)),
  catalog: () => invoke<ApiCatalogItem[]>("api_catalog"),
  call: (creds: CloudCreds, call: RawCall) =>
    invoke<RawCallResult>("api_raw_call", {
      ...args(creds),
      call: {
        method: call.method,
        path: pathWithTailnet(creds, call.path),
        body: call.body ?? null,
        contentType: call.contentType ?? null,
        accept: call.accept ?? null,
        ifMatch: call.ifMatch ?? null,
      },
    }),
  listDevices: (creds: CloudCreds) =>
    invoke<ApiDevice[]>("api_list_devices", args(creds)),
  deleteDevice: (creds: CloudCreds, deviceId: string) =>
    invoke<void>("api_delete_device", { ...args(creds), deviceId }),
  authorizeDevice: (creds: CloudCreds, deviceId: string, authorized: boolean) =>
    invoke<void>("api_authorize_device", { ...args(creds), deviceId, authorized }),
  setDeviceName: (creds: CloudCreds, deviceId: string, name: string) =>
    invoke<void>("api_set_device_name", { ...args(creds), deviceId, name }),
  setDeviceTags: (creds: CloudCreds, deviceId: string, tags: string[]) =>
    invoke<void>("api_set_device_tags", { ...args(creds), deviceId, tags }),
  expireDevice: (creds: CloudCreds, deviceId: string) =>
    invoke<void>("api_expire_device", { ...args(creds), deviceId }),
  setDeviceKeyExpiry: (
    creds: CloudCreds,
    deviceId: string,
    keyExpiryDisabled: boolean,
  ) =>
    invoke<void>("api_set_device_key_expiry", {
      ...args(creds),
      deviceId,
      keyExpiryDisabled,
    }),
  setDeviceRoutes: (creds: CloudCreds, deviceId: string, routes: string[]) =>
    invoke<unknown>("api_set_device_routes", { ...args(creds), deviceId, routes }),
  setDeviceIp: (creds: CloudCreds, deviceId: string, ipv4: string) =>
    invoke<void>("api_set_device_ip", { ...args(creds), deviceId, ipv4 }),
  getDns: (creds: CloudCreds) => invoke<DnsView>("api_get_dns", args(creds)),
  setDnsNameservers: (creds: CloudCreds, nameservers: string[]) =>
    invoke<DnsView>("api_set_dns_nameservers", { ...args(creds), nameservers }),
  setMagicDns: (creds: CloudCreds, magicDns: boolean) =>
    invoke<DnsView>("api_set_magic_dns", { ...args(creds), magicDns }),
  setDnsSearchPaths: (creds: CloudCreds, searchPaths: string[]) =>
    invoke<DnsView>("api_set_dns_search_paths", { ...args(creds), searchPaths }),
  getSplitDns: async (creds: CloudCreds) => {
    const r = await cloudApi.call(creds, {
      method: "GET",
      path: "/tailnet/{tailnet}/dns/split-dns",
    });
    return r.body;
  },
  putSplitDns: async (creds: CloudCreds, splitDns: Record<string, string[]>) => {
    const r = await cloudApi.call(creds, {
      method: "PUT",
      path: "/tailnet/{tailnet}/dns/split-dns",
      body: JSON.stringify(splitDns),
    });
    return r.body;
  },
  getAcl: (creds: CloudCreds) =>
    invoke<[string, string | null]>("api_get_acl", args(creds)),
  setAcl: (creds: CloudCreds, acl: string, etag?: string | null) =>
    invoke<[string, string | null]>("api_set_acl", {
      ...args(creds),
      acl,
      etag: etag ?? null,
    }),
  validateAcl: (creds: CloudCreds, acl: string) =>
    invoke<string>("api_validate_acl", { ...args(creds), acl }),
  previewAcl: (creds: CloudCreds, previewType: string, previewFor: string) =>
    invoke<string>("api_preview_acl", {
      ...args(creds),
      previewType,
      previewFor,
    }),
  listUsers: (creds: CloudCreds) =>
    invoke<ApiUser[]>("api_list_users", args(creds)),
  setUserRole: (creds: CloudCreds, userId: string, role: string) =>
    invoke<void>("api_set_user_role", { ...args(creds), userId, role }),
  userAction: (
    creds: CloudCreds,
    userId: string,
    action: "approve" | "suspend" | "restore" | "delete",
  ) => invoke<void>("api_user_action", { ...args(creds), userId, action }),
  listKeys: (creds: CloudCreds) =>
    invoke<ApiKeyInfo[]>("api_list_keys", args(creds)),
  createAuthKey: (creds: CloudCreds, req: CreateAuthKeyRequest) =>
    invoke<ApiKeyInfo>("api_create_auth_key", { ...args(creds), req }),
  deleteKey: (creds: CloudCreds, keyId: string) =>
    invoke<void>("api_delete_key", { ...args(creds), keyId }),
  getSettings: (creds: CloudCreds) =>
    invoke<TailnetSettingsView>("api_get_settings", args(creds)),
  patchSettings: (creds: CloudCreds, patch: Record<string, unknown>) =>
    invoke<TailnetSettingsView>("api_patch_settings", { ...args(creds), patch }),
};
