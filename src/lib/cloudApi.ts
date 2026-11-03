import { invoke } from "@tauri-apps/api/core";
import { load } from "@tauri-apps/plugin-store";

const STORE = "tailcn-settings.json";

export interface CloudCreds {
  token: string;
  tailnet: string;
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
  return load(STORE, { defaults: {}, autoSave: true });
}

export async function getCloudCreds(): Promise<CloudCreds> {
  const s = await settings();
  return {
    token: (await s.get<string>("apiToken")) ?? "",
    tailnet: (await s.get<string>("apiTailnet")) ?? "-",
  };
}

export async function setCloudCreds(creds: CloudCreds): Promise<void> {
  const s = await settings();
  await s.set("apiToken", creds.token.trim());
  await s.set("apiTailnet", (creds.tailnet.trim() || "-"));
}

export async function clearCloudCreds(): Promise<void> {
  const s = await settings();
  await s.delete("apiToken");
  await s.set("apiTailnet", "-");
}

function args(creds: CloudCreds) {
  return { token: creds.token, tailnet: creds.tailnet || "-" };
}

export const cloudApi = {
  test: (creds: CloudCreds) =>
    invoke<string>("api_test", args(creds)),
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
  getDns: (creds: CloudCreds) => invoke<DnsView>("api_get_dns", args(creds)),
  setDnsNameservers: (creds: CloudCreds, nameservers: string[]) =>
    invoke<DnsView>("api_set_dns_nameservers", { ...args(creds), nameservers }),
  setMagicDns: (creds: CloudCreds, magicDns: boolean) =>
    invoke<DnsView>("api_set_magic_dns", { ...args(creds), magicDns }),
  setDnsSearchPaths: (creds: CloudCreds, searchPaths: string[]) =>
    invoke<DnsView>("api_set_dns_search_paths", { ...args(creds), searchPaths }),
  getAcl: (creds: CloudCreds) =>
    invoke<[string, string | null]>("api_get_acl", args(creds)),
  setAcl: (creds: CloudCreds, acl: string, etag?: string | null) =>
    invoke<[string, string | null]>("api_set_acl", {
      ...args(creds),
      acl,
      etag: etag ?? null,
    }),
  listUsers: (creds: CloudCreds) =>
    invoke<ApiUser[]>("api_list_users", args(creds)),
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
