import { useState, useRef } from "react";
import { RoomAccessEntry } from "@/components/RoomAccessPanel";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { isWhatsAppLink } from "@shared/service-links";
import { ServiceLinkInput, normalizeConfiguredServiceUrl, type ServiceLinkKind } from "@/components/ServiceLinkInput";
import { useLogout, type AuthUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Trash2, LogOut, Loader2, Hotel, Users, X, Shield, Key, Power, ImagePlus, Pencil, Globe, Image as ImageIcon, Eye, Headphones, LayoutGrid, Server, RefreshCw, Wifi, WifiOff } from "lucide-react";

type ManagedUser = {
  id: number;
  username: string;
  role: string;
  hotelName: string;
  logoUrl: string | null;
  isActive: boolean;
  parentUserId: number | null;
  createdAt: string;
  landingPageEnabled: boolean;
  landingImage1: string | null;
  landingImage2: string | null;
  landingImage3: string | null;
  webrtcButtonImage: string | null;
  webrtcUrl: string | null;
  pmsEnabled: boolean;
  pmsHost: string | null;
  pmsPort: number | null;
  pmsType: string | null;
  operaGatewayUrl: string | null;
  operaClientId: string | null;
  operaClientSecret: string | null;
  operaEnterpriseId: string | null;
  operaHotelId: string | null;
  operaAppKey: string | null;
  operaWebhookToken: string | null;
};

type PmsGuest = {
  id: number;
  userId: number;
  roomNumber: string;
  guestLastName: string;
  guestFirstName: string | null;
  reservationId: string | null;
  checkInDate: string;
  isActive: boolean;
};

type AllowedIp = {
  id: number;
  ip: string;
  label: string | null;
  createdAt: string;
};

export default function Supervisor({ user }: { user: AuthUser }) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createRole, setCreateRole] = useState<"manager" | "hotel">("hotel");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newHotelName, setNewHotelName] = useState("");
  const [changePasswordId, setChangePasswordId] = useState<number | null>(null);
  const [newPasswordValue, setNewPasswordValue] = useState("");
  const [showSubAccountForm, setShowSubAccountForm] = useState<ManagedUser | null>(null);
  const [subAccountPassword, setSubAccountPassword] = useState("");
  const [newLogoPreview, setNewLogoPreview] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editUsername, setEditUsername] = useState("");
  const [editHotelName, setEditHotelName] = useState("");
  const [showIpSection, setShowIpSection] = useState(false);
  const [newIp, setNewIp] = useState("");
  const [newIpLabel, setNewIpLabel] = useState("");
  const [landingPageUser, setLandingPageUser] = useState<ManagedUser | null>(null);
  const [lpEnabled, setLpEnabled] = useState(false);
  const [lpImage1, setLpImage1] = useState<string | null>(null);
  const [lpImage2, setLpImage2] = useState<string | null>(null);
  const [lpImage3, setLpImage3] = useState<string | null>(null);
  const [newLpEnabled, setNewLpEnabled] = useState(false);
  const [newLpImage1, setNewLpImage1] = useState<string | null>(null);
  const [newLpImage2, setNewLpImage2] = useState<string | null>(null);
  const [newLpImage3, setNewLpImage3] = useState<string | null>(null);
  const [webrtcUser, setWebrtcUser] = useState<ManagedUser | null>(null);
  const [webrtcImage, setWebrtcImage] = useState<string | null>(null);
  const [webrtcUrl, setWebrtcUrl] = useState("");
  const [webrtcLinkKind, setWebrtcLinkKind] = useState<ServiceLinkKind>("external");
  const [newBtnLinkKind, setNewBtnLinkKind] = useState<ServiceLinkKind>("external");
  const [editBtnLinkKind, setEditBtnLinkKind] = useState<ServiceLinkKind>("external");
  const [serviceBtnUser, setServiceBtnUser] = useState<ManagedUser | null>(null);
  const [newBtnLabel, setNewBtnLabel] = useState("");
  const [newBtnImage, setNewBtnImage] = useState<string | null>(null);
  const [newBtnUrl, setNewBtnUrl] = useState("");
  const [editingBtn, setEditingBtn] = useState<{ id: number; label: string; buttonImage: string | null; buttonUrl: string | null } | null>(null);
  const [pmsUser, setPmsUser] = useState<ManagedUser | null>(null);
  const [pmsEnabled, setPmsEnabled] = useState(false);
  const [pmsType, setPmsType] = useState<string>("fias");
  const [pmsHost, setPmsHost] = useState("");
  const [pmsPort, setPmsPort] = useState("");
  const [operaGatewayUrl, setOperaGatewayUrl] = useState("");
  const [operaClientId, setOperaClientId] = useState("");
  const [operaClientSecret, setOperaClientSecret] = useState("");
  const [operaEnterpriseId, setOperaEnterpriseId] = useState("");
  const [operaHotelId, setOperaHotelId] = useState("");
  const [operaAppKey, setOperaAppKey] = useState("");
  const newBtnImageRef = useRef<HTMLInputElement>(null);
  const editBtnImageRef = useRef<HTMLInputElement>(null);
  const webrtcImageRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const lpImageRef1 = useRef<HTMLInputElement>(null);
  const lpImageRef2 = useRef<HTMLInputElement>(null);
  const lpImageRef3 = useRef<HTMLInputElement>(null);
  const newLpImageRef1 = useRef<HTMLInputElement>(null);
  const newLpImageRef2 = useRef<HTMLInputElement>(null);
  const newLpImageRef3 = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const logout = useLogout();

  const handleImageFile = (file: File, callback: (dataUrl: string) => void) => {
    if (!file.type.startsWith("image/")) {
      toast({ title: "Error", description: "Please select an image file.", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Error", description: "Image must be under 5MB.", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => callback(reader.result as string);
    reader.readAsDataURL(file);
  };

  const { data: managedUsers, isLoading } = useQuery<ManagedUser[]>({
    queryKey: ["/api/users"],
    queryFn: async () => {
      const res = await fetch("/api/users", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch users");
      return await res.json();
    },
  });

  const { data: allowedIps } = useQuery<AllowedIp[]>({
    queryKey: ["/api/allowed-ips"],
    queryFn: async () => {
      const res = await fetch("/api/allowed-ips", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch IPs");
      return await res.json();
    },
  });

  const managerExists = managedUsers?.some((u) => u.role === "manager") || false;

  const createUser = useMutation({
    mutationFn: async (data: { username: string; password: string; hotelName: string; role: string; logoUrl?: string | null; landingPageEnabled?: boolean; landingImage1?: string | null; landingImage2?: string | null; landingImage3?: string | null }) => {
      const res = await apiRequest("POST", "/api/users", data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setShowCreateForm(false);
      setNewUsername("");
      setNewPassword("");
      setNewHotelName("");
      setNewLogoPreview(null);
      setNewLpEnabled(false);
      setNewLpImage1(null);
      setNewLpImage2(null);
      setNewLpImage3(null);
      toast({ title: "Success", description: "Account created." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const updateLogo = useMutation({
    mutationFn: async ({ id, logoUrl }: { id: number; logoUrl: string | null }) => {
      await apiRequest("PATCH", `/api/users/${id}/logo`, { logoUrl });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Success", description: "Logo updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteUser = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/users/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Deleted", description: "Account and all its data have been removed." });
    },
  });

  const signOutAccount = useMutation({
    mutationFn: async (id: number) => (await apiRequest("POST", `/api/users/${id}/sign-out`)).json(),
    onSuccess: async (result: { signedOut: boolean }) => {
      setChangePasswordId(null);
      setNewPasswordValue("");
      toast({ title: "Account signed out", description: "Existing sessions ended. The password is unchanged; the account can sign in again." });
      if (result.signedOut) {
        await queryClient.cancelQueries();
        queryClient.removeQueries({ predicate: query => query.queryKey[0] !== "/api/auth/me" });
        queryClient.setQueryData(["/api/auth/me"], null);
      }
    },
    onError: (err: Error) => toast({ title: "Sign-out failed", description: err.message, variant: "destructive" }),
  });

  const changePassword = useMutation({
    mutationFn: async ({ id, password }: { id: number; password: string }) => {
      const response = await apiRequest("PATCH", `/api/users/${id}/password`, { password });
      return await response.json();
    },
    onSuccess: async (result: { signedOut: boolean }) => {
      setChangePasswordId(null);
      setNewPasswordValue("");
      toast({ title: "Success", description: "Password updated. Existing sessions signed out." });
      if (result.signedOut) {
        await queryClient.cancelQueries();
        queryClient.removeQueries({ predicate: query => query.queryKey[0] !== "/api/auth/me" });
        queryClient.setQueryData(["/api/auth/me"], null);
      }
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleActive = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/users/${id}/toggle-active`);
      return await res.json();
    },
    onSuccess: (data: { id: number; isActive: boolean }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: data.isActive ? "Activated" : "Deactivated", description: `Account has been ${data.isActive ? "activated" : "deactivated"}.` });
    },
  });

  const updateUser = useMutation({
    mutationFn: async ({ id, username, hotelName }: { id: number; username: string; hotelName: string }) => {
      const res = await apiRequest("PATCH", `/api/users/${id}`, { username, hotelName });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setEditingUser(null);
      toast({ title: "Success", description: "Account updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const createSubAccount = useMutation({
    mutationFn: async ({ parentId, password }: { parentId: number; password: string }) => {
      const res = await apiRequest("POST", `/api/users/${parentId}/sub-account`, { password });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Sub-account created", description: "New guest login created with shared video library." });
      setShowSubAccountForm(null);
      setSubAccountPassword("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err?.message || "Failed to create sub-account.", variant: "destructive" });
    },
  });

  const addIp = useMutation({
    mutationFn: async ({ ip, label }: { ip: string; label: string }) => {
      const res = await apiRequest("POST", "/api/allowed-ips", { ip, label });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/allowed-ips"] });
      setNewIp("");
      setNewIpLabel("");
      toast({ title: "Success", description: "IP added to whitelist." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteIp = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/allowed-ips/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/allowed-ips"] });
      toast({ title: "Removed", description: "IP removed from whitelist." });
    },
  });

  const updateLandingPage = useMutation({
    mutationFn: async ({ id, landingPageEnabled, landingImage1, landingImage2, landingImage3 }: { id: number; landingPageEnabled: boolean; landingImage1: string | null; landingImage2: string | null; landingImage3: string | null }) => {
      const res = await apiRequest("PATCH", `/api/users/${id}/landing-page`, { landingPageEnabled, landingImage1, landingImage2, landingImage3 });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setLandingPageUser(null);
      toast({ title: "Success", description: "Landing page updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const updateWebrtc = useMutation({
    mutationFn: async ({ id, webrtcButtonImage, webrtcUrl }: { id: number; webrtcButtonImage: string | null; webrtcUrl: string | null }) => {
      const normalizedUrl = normalizeConfiguredServiceUrl(webrtcUrl, webrtcLinkKind);
      const res = await apiRequest("PATCH", `/api/users/${id}/webrtc`, { webrtcButtonImage, webrtcUrl: normalizedUrl });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setWebrtcUser(null);
      toast({ title: "Success", description: "Customer service button updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const openWebrtcSettings = (u: ManagedUser) => {
    setWebrtcUser(u);
    setWebrtcImage(u.webrtcButtonImage);
    setWebrtcUrl(u.webrtcUrl || "");
    setWebrtcLinkKind(isWhatsAppLink(u.webrtcUrl || "") ? "whatsapp" : "external");
  };

  const serviceBtnsQuery = useQuery<{ id: number; label: string; buttonImage: string | null; buttonUrl: string | null; sortOrder: number }[]>({
    queryKey: ["/api/service-buttons", serviceBtnUser?.id],
    queryFn: async () => {
      if (!serviceBtnUser) return [];
      const res = await fetch(`/api/service-buttons/${serviceBtnUser.id}`);
      return res.json();
    },
    enabled: !!serviceBtnUser,
  });

  const createServiceBtn = useMutation({
    mutationFn: async (data: { userId: number; label: string; buttonImage: string | null; buttonUrl: string; sortOrder: number }) => {
      const buttonUrl = normalizeConfiguredServiceUrl(data.buttonUrl, newBtnLinkKind);
      const res = await apiRequest("POST", `/api/service-buttons/${data.userId}`, { ...data, buttonUrl });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/service-buttons", serviceBtnUser?.id] });
      setNewBtnLabel(""); setNewBtnImage(null); setNewBtnUrl("");
      setNewBtnLinkKind("external");
      toast({ title: "Success", description: "Service button added." });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const updateServiceBtn = useMutation({
    mutationFn: async (data: { id: number; label: string; buttonImage: string | null; buttonUrl: string | null }) => {
      const buttonUrl = normalizeConfiguredServiceUrl(data.buttonUrl, editBtnLinkKind);
      const res = await apiRequest("PATCH", `/api/service-buttons/${data.id}`, { ...data, buttonUrl });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/service-buttons", serviceBtnUser?.id] });
      setEditingBtn(null);
      toast({ title: "Success", description: "Service button updated." });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteServiceBtn = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/service-buttons/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/service-buttons", serviceBtnUser?.id] });
      toast({ title: "Success", description: "Service button deleted." });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const openServiceButtons = (u: ManagedUser) => {
    setServiceBtnUser(u);
    setNewBtnLinkKind("external");
    setNewBtnLabel(""); setNewBtnImage(null); setNewBtnUrl("");
    setEditingBtn(null);
  };

  const pmsGuestsQuery = useQuery<PmsGuest[]>({
    queryKey: ["/api/pms-guests", pmsUser?.id],
    queryFn: async () => {
      if (!pmsUser) return [];
      const res = await fetch(`/api/pms-guests/${pmsUser.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch PMS guests");
      return res.json();
    },
    enabled: !!pmsUser,
  });

  const pmsStatusQuery = useQuery<{ status: string; pmsType?: string; lastError?: string; lastPollTime?: string | null; lastWebhookTime?: string | null; nextPollTime?: string | null }>({
    queryKey: ["/api/pms/status", pmsUser?.id],
    queryFn: async () => {
      if (!pmsUser) return { status: "not_configured" };
      const res = await fetch(`/api/pms/status/${pmsUser.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch PMS status");
      return res.json();
    },
    enabled: !!pmsUser,
    refetchInterval: pmsUser ? 5000 : false,
  });

  const updatePms = useMutation({
    mutationFn: async (payload: {
      id: number; pmsEnabled: boolean; pmsType: string;
      pmsHost: string; pmsPort: string;
      operaGatewayUrl: string; operaClientId: string; operaClientSecret: string;
      operaEnterpriseId: string; operaHotelId: string; operaAppKey: string;
    }) => {
      const res = await apiRequest("PATCH", `/api/users/${payload.id}/pms`, {
        pmsEnabled: payload.pmsEnabled,
        pmsType: payload.pmsType,
        pmsHost: payload.pmsHost,
        pmsPort: payload.pmsPort ? parseInt(payload.pmsPort) : null,
        operaGatewayUrl: payload.operaGatewayUrl,
        operaClientId: payload.operaClientId,
        operaClientSecret: payload.operaClientSecret,
        operaEnterpriseId: payload.operaEnterpriseId,
        operaHotelId: payload.operaHotelId,
        operaAppKey: payload.operaAppKey,
      });
      return await res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pms/status", pmsUser?.id] });
      if (pmsUser && data.operaWebhookToken) {
        setPmsUser({ ...pmsUser, operaWebhookToken: data.operaWebhookToken, pmsEnabled: data.pmsEnabled, pmsType: data.pmsType });
      }
      toast({ title: "Success", description: "PMS settings updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const reconnectPms = useMutation({
    mutationFn: async (userId: number) => {
      const res = await apiRequest("POST", `/api/pms/reconnect/${userId}`);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pms/status", pmsUser?.id] });
      toast({ title: "Reconnecting", description: "PMS connection is being re-established..." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const openPmsSettings = (u: ManagedUser) => {
    setPmsUser(u);
    setPmsEnabled(u.pmsEnabled);
    setPmsType(u.pmsType || "fias");
    setPmsHost(u.pmsHost || "");
    setPmsPort(u.pmsPort ? String(u.pmsPort) : "");
    setOperaGatewayUrl(u.operaGatewayUrl || "");
    setOperaClientId(u.operaClientId || "");
    setOperaClientSecret("");
    setOperaEnterpriseId(u.operaEnterpriseId || "");
    setOperaHotelId(u.operaHotelId || "");
    setOperaAppKey(u.operaAppKey || "");
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername || !newPassword || !newHotelName) return;
    createUser.mutate({
      username: newUsername, password: newPassword, hotelName: newHotelName, role: createRole, logoUrl: newLogoPreview,
      landingPageEnabled: newLpEnabled, landingImage1: newLpImage1, landingImage2: newLpImage2, landingImage3: newLpImage3,
    });
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!changePasswordId || !newPasswordValue) return;
    changePassword.mutate({ id: changePasswordId, password: newPasswordValue });
  };

  const openCreateForm = (role: "manager" | "hotel") => {
    setCreateRole(role);
    setNewUsername("");
    setNewPassword("");
    setNewHotelName("");
    setNewLogoPreview(null);
    setNewLpEnabled(false);
    setNewLpImage1(null);
    setNewLpImage2(null);
    setNewLpImage3(null);
    setShowCreateForm(true);
  };

  const openLandingPage = (u: ManagedUser) => {
    setLandingPageUser(u);
    setLpEnabled(u.landingPageEnabled);
    setLpImage1(u.landingImage1);
    setLpImage2(u.landingImage2);
    setLpImage3(u.landingImage3);
  };

  const managers = managedUsers?.filter((u) => u.role === "manager") || [];
  const hotelUsers = managedUsers?.filter((u) => u.role === "hotel") || [];
  const parentHotelUsers = hotelUsers.filter((u) => !u.parentUserId);
  const getSubAccounts = (parentId: number) => hotelUsers.filter((u) => u.parentUserId === parentId);

  const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all";

  return (
    <div className="min-h-screen text-foreground">
      <header className="ra-staff-header sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-6 py-4 md:px-12 md:py-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img src="/app-logo.png" alt="StreamDeck Mobile" className="w-12 h-12 rounded-xl shadow-lg shadow-primary/20" />
          <div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-white tracking-tight">
              StreamDeck <span className="text-primary">Mobile</span>
            </h1>
            <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">Supervisor Dashboard</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <RoomAccessEntry />
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowIpSection(!showIpSection)}
            className={`flex items-center gap-2 px-5 py-3 rounded-full font-semibold backdrop-blur-sm border transition-colors ${showIpSection ? "bg-primary/20 text-primary border-primary/30" : "bg-white/5 text-gray-400 border-white/5 hover:bg-white/10 hover:text-white"}`}
            data-testid="button-toggle-ip"
          >
            <Globe className="w-5 h-5" />
            <span className="hidden sm:inline">IP Security</span>
          </motion.button>
          {!managerExists && (
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => openCreateForm("manager")}
              className="flex items-center gap-2 px-5 py-3 bg-amber-600/20 hover:bg-amber-600/30 text-amber-400 rounded-full font-semibold backdrop-blur-sm border border-amber-500/20 transition-colors"
              data-testid="button-create-manager"
            >
              <Shield className="w-5 h-5" />
              <span className="hidden sm:inline">Create Manager</span>
            </motion.button>
          )}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => openCreateForm("hotel")}
            className="flex items-center gap-2 px-5 py-3 bg-white/10 hover:bg-white/20 text-white rounded-full font-semibold backdrop-blur-sm border border-white/5 transition-colors"
            data-testid="button-create-hotel"
          >
            <Plus className="w-5 h-5" />
            <span className="hidden sm:inline">Create User Account</span>
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => { setChangePasswordId(user.id); setNewPasswordValue(""); }}
            className="flex items-center gap-2 px-4 py-3 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-full transition-colors border border-white/5"
            aria-label="Change my password"
            data-testid={`button-change-password-${user.id}`}
          >
            <Key className="w-5 h-5" />
            <span className="hidden sm:inline">My password</span>
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => logout.mutate()}
            className="flex items-center gap-2 px-4 py-3 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-full transition-colors border border-white/5"
            data-testid="button-logout"
          >
            <LogOut className="w-5 h-5" />
            <span className="hidden sm:inline">Logout</span>
          </motion.button>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8 md:px-12">
        <AnimatePresence>
          {showIpSection && (
            <motion.section
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-10 overflow-hidden"
            >
              <div className="bg-card border border-white/10 rounded-2xl p-6">
                <div className="flex items-center gap-3 mb-4">
                  <Globe className="w-6 h-6 text-primary" />
                  <h2 className="text-xl font-bold text-white" data-testid="text-ip-security">IP Security Whitelist</h2>
                </div>
                <p className="text-sm text-gray-400 mb-4">
                  When IPs are listed here, only these networks can access StreamDeck. Leave empty to allow all IPs. Supervisor is always exempt.
                </p>

                <div className="flex flex-col sm:flex-row gap-3 mb-4">
                  <input
                    type="text"
                    value={newIp}
                    onChange={(e) => setNewIp(e.target.value)}
                    className={`${inputClass} sm:max-w-[200px]`}
                    placeholder="e.g. 203.0.113.5"
                    data-testid="input-new-ip"
                  />
                  <input
                    type="text"
                    value={newIpLabel}
                    onChange={(e) => setNewIpLabel(e.target.value)}
                    className={`${inputClass} sm:max-w-[250px]`}
                    placeholder="Label (e.g. Hotel Lobby WiFi)"
                    data-testid="input-ip-label"
                  />
                  <button
                    onClick={() => { if (newIp.trim()) addIp.mutate({ ip: newIp.trim(), label: newIpLabel.trim() }); }}
                    disabled={!newIp.trim() || addIp.isPending}
                    className="px-6 py-3 rounded-xl font-semibold bg-primary text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shrink-0"
                    data-testid="button-add-ip"
                  >
                    {addIp.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : "Add IP"}
                  </button>
                </div>

                {(!allowedIps || allowedIps.length === 0) ? (
                  <p className="text-sm text-gray-500 italic">No IPs whitelisted — all networks can access StreamDeck.</p>
                ) : (
                  <div className="space-y-2">
                    {allowedIps.map((ip) => (
                      <div key={ip.id} className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white/5 border border-white/5" data-testid={`ip-entry-${ip.id}`}>
                        <div className="min-w-0">
                          <span className="text-sm font-mono text-white" data-testid={`text-ip-${ip.id}`}>{ip.ip}</span>
                          {ip.label && <span className="text-sm text-gray-400 ml-3">{ip.label}</span>}
                        </div>
                        <motion.button
                          whileHover={{ scale: 1.1 }}
                          whileTap={{ scale: 0.9 }}
                          onClick={() => deleteIp.mutate(ip.id)}
                          className="p-2 rounded-lg text-gray-500 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                          data-testid={`button-delete-ip-${ip.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </motion.button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {isLoading ? (
          <div className="h-[40vh] flex flex-col items-center justify-center text-gray-400">
            <Loader2 className="w-12 h-12 animate-spin mb-4 text-primary" />
            <p className="text-lg">Loading accounts...</p>
          </div>
        ) : (
          <>
            {managers.length > 0 && (
              <section className="mb-10">
                <div className="flex items-center gap-3 mb-6">
                  <Shield className="w-6 h-6 text-amber-400" />
                  <h2 className="text-xl md:text-2xl font-bold text-white" data-testid="text-manager-section">Manager Account</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {managers.map((u) => (
                    <UserCard
                      key={u.id}
                      user={u}
                      icon={<Shield className="w-5 h-5 text-amber-400" />}
                      iconBg="bg-amber-500/20"
                      onDelete={() => deleteUser.mutate(u.id)}
                      onChangePassword={() => { setChangePasswordId(u.id); setNewPasswordValue(""); }}
                      onEdit={() => { setEditingUser(u); setEditUsername(u.username); setEditHotelName(u.hotelName || ""); }}
                      showToggle={false}
                    />
                  ))}
                </div>
              </section>
            )}

            <section>
              <div className="flex items-center gap-3 mb-6">
                <Users className="w-6 h-6 text-primary" />
                <h2 className="text-xl md:text-2xl font-bold text-white" data-testid="text-hotel-accounts">
                  Hotel Guest Accounts ({parentHotelUsers.length})
                </h2>
              </div>
              {parentHotelUsers.length === 0 ? (
                <div className="h-[30vh] flex flex-col items-center justify-center text-gray-500">
                  <div className="w-20 h-20 rounded-full bg-secondary flex items-center justify-center mb-4">
                    <Hotel className="w-8 h-8 opacity-50" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">No user accounts yet</h3>
                  <p className="max-w-md text-center">Create a user account for each hotel/guest room.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {parentHotelUsers.map((u) => {
                    const subs = getSubAccounts(u.id);
                    return (
                      <div key={u.id}>
                        <UserCard
                          user={u}
                          icon={<Hotel className="w-5 h-5 text-primary" />}
                          iconBg="bg-primary/20"
                          onDelete={() => deleteUser.mutate(u.id)}
                          onChangePassword={() => { setChangePasswordId(u.id); setNewPasswordValue(""); }}
                          onEdit={() => { setEditingUser(u); setEditUsername(u.username); setEditHotelName(u.hotelName || ""); }}
                          onToggleActive={() => toggleActive.mutate(u.id)}
                          onAddSubAccount={() => { setShowSubAccountForm(u); setSubAccountPassword(""); }}
                          onUpdateLogo={(logoUrl) => updateLogo.mutate({ id: u.id, logoUrl })}
                          handleLogoFile={handleImageFile}
                          onOpenLandingPage={() => openLandingPage(u)}
                          onOpenWebrtc={() => openWebrtcSettings(u)}
                          onOpenServiceButtons={() => openServiceButtons(u)}
                          onOpenPms={() => openPmsSettings(u)}
                          showToggle={true}
                          subAccounts={subs}
                          onToggleSubActive={(id) => toggleActive.mutate(id)}
                          onDeleteSub={(id) => deleteUser.mutate(id)}
                          onChangeSubPassword={(id) => { setChangePasswordId(id); setNewPasswordValue(""); }}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <AnimatePresence>
        {showCreateForm && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setShowCreateForm(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white">
                    {createRole === "manager" ? "Create Manager Account" : "Create User Account"}
                  </h2>
                  <button onClick={() => setShowCreateForm(false)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-create">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleCreate} className="p-6 space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">{createRole === "manager" ? "Name" : "Hotel / Room Name"}</label>
                    <input type="text" value={newHotelName} onChange={(e) => setNewHotelName(e.target.value)} className={inputClass} placeholder={createRole === "manager" ? "e.g. John Manager" : "e.g. Grand Palace Hotel"} required autoFocus data-testid="input-hotel-name" />
                  </div>
                  {createRole === "hotel" && (
                    <>
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-400">Hotel Logo (optional)</label>
                        <div className="flex items-center gap-4">
                          {newLogoPreview ? (
                            <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-white/10 shrink-0">
                              <img src={newLogoPreview} alt="Logo preview" className="w-full h-full object-contain bg-black" />
                              <button type="button" onClick={() => { setNewLogoPreview(null); if (logoInputRef.current) logoInputRef.current.value = ""; }} className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white/70 hover:text-white" data-testid="button-remove-logo-preview">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="w-20 h-20 rounded-xl border border-dashed border-white/20 flex items-center justify-center text-gray-500 shrink-0">
                              <ImagePlus className="w-6 h-6" />
                            </div>
                          )}
                          <div className="flex-1">
                            <input ref={logoInputRef} type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleImageFile(file, setNewLogoPreview); }} className="hidden" data-testid="input-logo-file" />
                            <button type="button" onClick={() => logoInputRef.current?.click()} className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-gray-300 hover:text-white border border-white/10 transition-colors" data-testid="button-upload-logo">Choose Image</button>
                            <p className="text-xs text-gray-500 mt-1">PNG, JPG up to 5MB</p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="flex items-center gap-3 cursor-pointer">
                          <input type="checkbox" checked={newLpEnabled} onChange={(e) => setNewLpEnabled(e.target.checked)} className="w-4 h-4 rounded border-white/20 bg-secondary/50 text-primary focus:ring-primary" data-testid="checkbox-landing-page-new" />
                          <span className="text-sm font-medium text-gray-400">Enable Landing Page (ad slideshow after login)</span>
                        </label>
                        {newLpEnabled && (
                          <div className="grid grid-cols-3 gap-3 mt-2">
                            {[{ ref: newLpImageRef1, img: newLpImage1, set: setNewLpImage1, label: "Ad 1", tid: "1" },
                              { ref: newLpImageRef2, img: newLpImage2, set: setNewLpImage2, label: "Ad 2", tid: "2" },
                              { ref: newLpImageRef3, img: newLpImage3, set: setNewLpImage3, label: "Ad 3", tid: "3" }].map(({ ref, img, set, label, tid }) => (
                              <div key={tid} className="relative">
                                <input ref={ref} type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageFile(f, set); }} className="hidden" />
                                {img ? (
                                  <div className="relative aspect-video rounded-lg overflow-hidden border border-white/10">
                                    <img src={img} alt={label} className="w-full h-full object-cover" />
                                    <button type="button" onClick={() => set(null)} className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white/70 hover:text-white">
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button type="button" onClick={() => ref.current?.click()} className="w-full aspect-video rounded-lg border border-dashed border-white/20 flex flex-col items-center justify-center text-gray-500 hover:text-gray-400 hover:border-white/30 transition-colors" data-testid={`button-landing-image-new-${tid}`}>
                                    <ImageIcon className="w-5 h-5 mb-1" />
                                    <span className="text-xs">{label}</span>
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Login Username</label>
                    <input type="text" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} className={inputClass} placeholder="e.g. manager1" required data-testid="input-new-username" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Login Password</label>
                    <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} placeholder="Set a password" required data-testid="input-new-password" />
                  </div>
                  <div className="flex justify-end gap-3 pt-4">
                    <button type="button" onClick={() => setShowCreateForm(false)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors" data-testid="button-cancel-create">Cancel</button>
                    <button type="submit" disabled={createUser.isPending} className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2" data-testid="button-submit-create">
                      {createUser.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Creating...</> : "Create Account"}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}

        {changePasswordId !== null && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setChangePasswordId(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-sm bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white">Password and sessions</h2>
                  <button onClick={() => setChangePasswordId(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-password">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleChangePassword} className="p-6 space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">New Password</label>
                    <input type="password" value={newPasswordValue} onChange={(e) => setNewPasswordValue(e.target.value)} className={inputClass} placeholder="Enter new password..." required autoFocus data-testid="input-change-password" />
                    <p className="text-sm text-white/60">This signs out all sessions for this account. Resetting your own password also signs you out.</p>
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setChangePasswordId(null)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
                    <button type="submit" disabled={changePassword.isPending || signOutAccount.isPending} className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2" data-testid="button-submit-password">
                      {changePassword.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Update Password"}
                    </button>
                  </div>
                  <div className="border-t border-white/10 pt-4 space-y-2">
                    <p className="text-sm text-white/60">End all sessions for this account without changing its password. Other accounts are unaffected. The account can sign in again immediately.</p>
                    <button type="button" className="px-4 py-3 rounded-xl border border-amber-400/40 text-amber-200 disabled:opacity-50"
                      disabled={signOutAccount.isPending || changePassword.isPending}
                      data-testid="button-sign-out-account"
                      onClick={() => {
                        if (changePasswordId !== null && window.confirm("Sign out all devices for this account? The password will stay unchanged. If this is your account, you will also be signed out.")) signOutAccount.mutate(changePasswordId);
                      }}>{signOutAccount.isPending ? "Signing out…" : "Sign out all devices"}</button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}
        {editingUser && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setEditingUser(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-edit-title">Edit Account</h2>
                  <button onClick={() => setEditingUser(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-edit">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={(e) => { e.preventDefault(); if (editingUser && editHotelName) updateUser.mutate({ id: editingUser.id, username: editUsername, hotelName: editHotelName }); }} className="p-6 space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">{editingUser.role === "manager" ? "Name" : "Hotel / Room Name"}</label>
                    <input type="text" value={editHotelName} onChange={(e) => setEditHotelName(e.target.value)} className={inputClass} placeholder="Hotel name" required autoFocus data-testid="input-edit-hotel-name" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Login Username</label>
                    <input type="text" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} className={inputClass} placeholder="Username" required data-testid="input-edit-username" />
                  </div>
                  <div className="flex justify-end gap-3 pt-4">
                    <button type="button" onClick={() => setEditingUser(null)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
                    <button type="submit" disabled={updateUser.isPending} className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2" data-testid="button-submit-edit">
                      {updateUser.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Save Changes"}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}

        {landingPageUser && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setLandingPageUser(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-lg bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-landing-title">Landing Page - {landingPageUser.hotelName}</h2>
                  <button onClick={() => setLandingPageUser(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-landing">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="p-6 space-y-4">
                  <p className="text-sm text-gray-400">Upload up to 3 advertisement images. After login, guests will see a fullscreen slideshow (5 seconds per image) before entering the video library.</p>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={lpEnabled} onChange={(e) => setLpEnabled(e.target.checked)} className="w-4 h-4 rounded border-white/20 bg-secondary/50 text-primary focus:ring-primary" data-testid="checkbox-landing-page" />
                    <span className="text-sm font-medium text-white">Enable Landing Page</span>
                  </label>
                  {lpEnabled && (
                    <div className="grid grid-cols-3 gap-3">
                      {[{ ref: lpImageRef1, img: lpImage1, set: setLpImage1, label: "Ad Image 1", tid: "1" },
                        { ref: lpImageRef2, img: lpImage2, set: setLpImage2, label: "Ad Image 2", tid: "2" },
                        { ref: lpImageRef3, img: lpImage3, set: setLpImage3, label: "Ad Image 3", tid: "3" }].map(({ ref, img, set, label, tid }) => (
                        <div key={tid} className="relative">
                          <input ref={ref} type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageFile(f, set); }} className="hidden" />
                          {img ? (
                            <div className="relative aspect-video rounded-lg overflow-hidden border border-white/10">
                              <img src={img} alt={label} className="w-full h-full object-cover" />
                              <button onClick={() => set(null)} className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white/70 hover:text-white">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => ref.current?.click()} className="w-full aspect-video rounded-lg border border-dashed border-white/20 flex flex-col items-center justify-center text-gray-500 hover:text-gray-400 hover:border-white/30 transition-colors" data-testid={`button-landing-image-${tid}`}>
                              <ImageIcon className="w-5 h-5 mb-1" />
                              <span className="text-xs">{label}</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-end gap-3 pt-4">
                    <button onClick={() => setLandingPageUser(null)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
                    <button
                      onClick={() => updateLandingPage.mutate({ id: landingPageUser.id, landingPageEnabled: lpEnabled, landingImage1: lpImage1, landingImage2: lpImage2, landingImage3: lpImage3 })}
                      disabled={updateLandingPage.isPending}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-save-landing"
                    >
                      {updateLandingPage.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Save Landing Page"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {webrtcUser && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setWebrtcUser(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-lg bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-webrtc-title">Customer Service Button - {webrtcUser.hotelName}</h2>
                  <button onClick={() => setWebrtcUser(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-webrtc">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="p-6 space-y-4">
                  <p className="text-sm text-gray-400">Upload a button image and choose WhatsApp or an external service link. Guests see this button alongside the hotel services on their home screen.</p>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Button Image</label>
                    <input ref={webrtcImageRef} type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageFile(f, setWebrtcImage); }} className="hidden" />
                    {webrtcImage ? (
                      <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-white/10">
                        <img src={webrtcImage} alt="Button" className="w-full h-full object-cover" />
                        <button onClick={() => setWebrtcImage(null)} className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white/70 hover:text-white" data-testid="button-remove-webrtc-image">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => webrtcImageRef.current?.click()} className="w-24 h-24 rounded-xl border border-dashed border-white/20 flex flex-col items-center justify-center text-gray-500 hover:text-gray-400 hover:border-white/30 transition-colors" data-testid="button-upload-webrtc-image">
                        <ImageIcon className="w-6 h-6 mb-1" />
                        <span className="text-xs">Upload</span>
                      </button>
                    )}
                  </div>
                  <ServiceLinkInput value={webrtcUrl} onChange={setWebrtcUrl}
                    kind={webrtcLinkKind} onKindChange={setWebrtcLinkKind}
                    inputClass={inputClass} testId="input-webrtc-url" />
                  <div className="flex justify-end gap-3 pt-4">
                    <button onClick={() => setWebrtcUser(null)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
                    <button
                      onClick={() => updateWebrtc.mutate({ id: webrtcUser.id, webrtcButtonImage: webrtcImage, webrtcUrl: webrtcUrl || null })}
                      disabled={updateWebrtc.isPending}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-save-webrtc"
                    >
                      {updateWebrtc.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Save Settings"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {serviceBtnUser && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setServiceBtnUser(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-2xl bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-service-buttons-title">Service Buttons - {serviceBtnUser.hotelName}</h2>
                  <button onClick={() => setServiceBtnUser(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-service-btns">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="p-6 space-y-6">
                  <p className="text-sm text-gray-400">Add service buttons (F&B, House Keeping, Room Service, etc.) that appear on the guest's language selection page. Upload an image and enter a URL for each button.</p>

                  {serviceBtnsQuery.data && serviceBtnsQuery.data.length > 0 && (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-gray-300">Existing Buttons</p>
                      {serviceBtnsQuery.data.map((btn) => (
                        <div key={btn.id} className="flex items-center gap-4 p-3 rounded-xl bg-white/5 border border-white/10" data-testid={`service-btn-${btn.id}`}>
                          {editingBtn?.id === btn.id ? (
                            <div className="flex-1 space-y-3">
                              <input type="text" value={editingBtn.label} onChange={(e) => setEditingBtn({ ...editingBtn, label: e.target.value })} className={inputClass} placeholder="Button label" data-testid="input-edit-btn-label" />
                              <input ref={editBtnImageRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageFile(f, (url) => setEditingBtn({ ...editingBtn, buttonImage: url })); }} />
                              <div className="flex items-center gap-3">
                                {editingBtn.buttonImage ? (
                                  <div className="relative w-16 h-16 rounded-lg overflow-hidden border border-white/10 shrink-0">
                                    <img src={editingBtn.buttonImage} alt="" className="w-full h-full object-cover" />
                                    <button onClick={() => setEditingBtn({ ...editingBtn, buttonImage: null })} className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white/70 hover:text-white"><X className="w-3 h-3" /></button>
                                  </div>
                                ) : (
                                  <button onClick={() => editBtnImageRef.current?.click()} className="w-16 h-16 rounded-lg border border-dashed border-white/20 flex flex-col items-center justify-center text-gray-500 hover:text-gray-400 shrink-0">
                                    <ImageIcon className="w-4 h-4" /><span className="text-[10px]">Image</span>
                                  </button>
                                )}
                                <ServiceLinkInput value={editingBtn.buttonUrl || ""} onChange={(value) => setEditingBtn({ ...editingBtn, buttonUrl: value })}
                                  kind={editBtnLinkKind} onKindChange={setEditBtnLinkKind}
                                  inputClass={inputClass} testId="input-edit-btn-url" />
                              </div>
                              <div className="flex justify-end gap-2">
                                <button onClick={() => setEditingBtn(null)} className="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white hover:bg-white/5">Cancel</button>
                                <button onClick={() => updateServiceBtn.mutate({ id: editingBtn.id, label: editingBtn.label, buttonImage: editingBtn.buttonImage, buttonUrl: editingBtn.buttonUrl })} disabled={!editingBtn.label || updateServiceBtn.isPending} className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-white hover:bg-primary/90 disabled:opacity-50" data-testid="button-save-edit-btn">
                                  {updateServiceBtn.isPending ? "Saving..." : "Save"}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {btn.buttonImage ? (
                                <div className="w-14 h-14 rounded-lg overflow-hidden border border-white/10 shrink-0">
                                  <img src={btn.buttonImage} alt={btn.label} className="w-full h-full object-cover" />
                                </div>
                              ) : (
                                <div className="w-14 h-14 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                                  <LayoutGrid className="w-6 h-6 text-gray-500" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-white truncate">{btn.label}</p>
                                {btn.buttonUrl && <p className="text-xs text-gray-500 truncate">{btn.buttonUrl}</p>}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button onClick={() => { setEditingBtn({ id: btn.id, label: btn.label, buttonImage: btn.buttonImage, buttonUrl: btn.buttonUrl }); setEditBtnLinkKind(isWhatsAppLink(btn.buttonUrl || "") ? "whatsapp" : "external"); }} className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10" data-testid={`button-edit-svc-${btn.id}`}>
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button onClick={() => deleteServiceBtn.mutate(btn.id)} className="p-2 rounded-lg text-gray-500 hover:text-destructive hover:bg-destructive/10" data-testid={`button-delete-svc-${btn.id}`}>
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="border-t border-white/10 pt-4 space-y-3">
                    <p className="text-sm font-medium text-gray-300">Add New Button</p>
                    <input type="text" value={newBtnLabel} onChange={(e) => setNewBtnLabel(e.target.value)} className={inputClass} placeholder="Button label (e.g. F&B, House Keeping)" data-testid="input-new-btn-label" />
                    <input ref={newBtnImageRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageFile(f, setNewBtnImage); }} />
                    <div className="flex items-center gap-3">
                      {newBtnImage ? (
                        <div className="relative w-16 h-16 rounded-lg overflow-hidden border border-white/10 shrink-0">
                          <img src={newBtnImage} alt="" className="w-full h-full object-cover" />
                          <button onClick={() => setNewBtnImage(null)} className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white/70 hover:text-white"><X className="w-3 h-3" /></button>
                        </div>
                      ) : (
                        <button onClick={() => newBtnImageRef.current?.click()} className="w-16 h-16 rounded-lg border border-dashed border-white/20 flex flex-col items-center justify-center text-gray-500 hover:text-gray-400 shrink-0" data-testid="button-upload-new-btn-image">
                          <ImageIcon className="w-4 h-4" /><span className="text-[10px]">Image</span>
                        </button>
                      )}
                      <ServiceLinkInput value={newBtnUrl} onChange={setNewBtnUrl}
                        kind={newBtnLinkKind} onKindChange={setNewBtnLinkKind}
                        inputClass={inputClass} testId="input-new-btn-url" />
                    </div>
                    <div className="flex justify-end">
                      <button
                        onClick={() => { if (newBtnLabel.trim()) createServiceBtn.mutate({ userId: serviceBtnUser.id, label: newBtnLabel.trim(), buttonImage: newBtnImage, buttonUrl: newBtnUrl, sortOrder: (serviceBtnsQuery.data?.length || 0) }); }}
                        disabled={!newBtnLabel.trim() || createServiceBtn.isPending}
                        className="px-6 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                        data-testid="button-add-service-btn"
                      >
                        {createServiceBtn.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Adding...</> : <><Plus className="w-5 h-5" /> Add Button</>}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pmsUser && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setPmsUser(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-lg bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-pms-title">PMS Integration - {pmsUser.hotelName}</h2>
                  <button onClick={() => setPmsUser(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-pms">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="p-6 space-y-4">
                  <p className="text-sm text-gray-400">Connect to Oracle Opera PMS. Guests can log in with Room Number + Last Name after check-in.</p>

                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={pmsEnabled} onChange={(e) => setPmsEnabled(e.target.checked)} className="w-4 h-4 rounded border-white/20 bg-secondary/50 text-primary focus:ring-primary" data-testid="checkbox-pms-enabled" />
                    <span className="text-sm font-medium text-white">Enable PMS Integration</span>
                  </label>

                  {pmsEnabled && (
                    <>
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-400">PMS Type</label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPmsType("fias")}
                            className={`flex-1 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors ${pmsType === "fias" ? "bg-primary/20 text-primary border-primary/30" : "bg-white/5 text-gray-400 border-white/10 hover:bg-white/10"}`}
                            data-testid="button-pms-type-fias"
                          >
                            FIAS (TCP)
                          </button>
                          <button
                            type="button"
                            onClick={() => setPmsType("opera_cloud")}
                            className={`flex-1 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors ${pmsType === "opera_cloud" ? "bg-primary/20 text-primary border-primary/30" : "bg-white/5 text-gray-400 border-white/10 hover:bg-white/10"}`}
                            data-testid="button-pms-type-opera-cloud"
                          >
                            Opera Cloud (REST)
                          </button>
                        </div>
                      </div>

                      {pmsType === "fias" && (
                        <>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Opera IFC Server Host (IP)</label>
                            <input type="text" value={pmsHost} onChange={(e) => setPmsHost(e.target.value)} className={inputClass} placeholder="e.g. 192.168.1.100" data-testid="input-pms-host" />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Opera IFC Server Port</label>
                            <input type="number" value={pmsPort} onChange={(e) => setPmsPort(e.target.value)} className={inputClass} placeholder="e.g. 5010" data-testid="input-pms-port" />
                          </div>
                        </>
                      )}

                      {pmsType === "opera_cloud" && (
                        <>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Gateway URL</label>
                            <input type="text" value={operaGatewayUrl} onChange={(e) => setOperaGatewayUrl(e.target.value)} className={inputClass} placeholder="https://api.oracle-hospitality.com" data-testid="input-opera-gateway-url" />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Client ID</label>
                            <input type="text" value={operaClientId} onChange={(e) => setOperaClientId(e.target.value)} className={inputClass} placeholder="Your OAuth Client ID" data-testid="input-opera-client-id" />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Client Secret</label>
                            <input type="password" value={operaClientSecret} onChange={(e) => setOperaClientSecret(e.target.value)} className={inputClass} placeholder={pmsUser.operaClientSecret ? "Leave blank to keep current secret" : "Your OAuth Client Secret"} data-testid="input-opera-client-secret" />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Enterprise ID</label>
                            <input type="text" value={operaEnterpriseId} onChange={(e) => setOperaEnterpriseId(e.target.value)} className={inputClass} placeholder="Enterprise ID (optional)" data-testid="input-opera-enterprise-id" />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Hotel ID</label>
                            <input type="text" value={operaHotelId} onChange={(e) => setOperaHotelId(e.target.value)} className={inputClass} placeholder="OHIP Hotel ID" data-testid="input-opera-hotel-id" />
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-medium text-gray-400">Application Key</label>
                            <input type="text" value={operaAppKey} onChange={(e) => setOperaAppKey(e.target.value)} className={inputClass} placeholder="x-app-key header value" data-testid="input-opera-app-key" />
                          </div>
                          {pmsUser.operaWebhookToken && (
                            <div className="space-y-2">
                              <label className="text-sm font-medium text-gray-400">Webhook URL (register in Opera Cloud portal)</label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  readOnly
                                  value={`${window.location.origin}/api/webhooks/opera/${pmsUser.operaWebhookToken}`}
                                  className={`${inputClass} text-xs cursor-pointer`}
                                  onClick={(e) => {
                                    (e.target as HTMLInputElement).select();
                                    navigator.clipboard.writeText(`${window.location.origin}/api/webhooks/opera/${pmsUser.operaWebhookToken}`);
                                    toast({ title: "Copied", description: "Webhook URL copied to clipboard." });
                                  }}
                                  data-testid="input-opera-webhook-url"
                                />
                              </div>
                              <p className="text-xs text-gray-500">Click to copy. Register this URL in your Opera Cloud webhook configuration.</p>
                            </div>
                          )}
                        </>
                      )}

                      {pmsStatusQuery.data && (
                        <div className="space-y-2 p-3 rounded-xl bg-white/5 border border-white/10">
                          <div className="flex items-center gap-3">
                            {pmsStatusQuery.data.status === "connected" || pmsStatusQuery.data.status === "polling" ? (
                              <Wifi className="w-5 h-5 text-green-400" />
                            ) : pmsStatusQuery.data.status === "error" ? (
                              <WifiOff className="w-5 h-5 text-red-400" />
                            ) : (
                              <WifiOff className="w-5 h-5 text-gray-500" />
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-white capitalize" data-testid="text-pms-status">
                                {pmsStatusQuery.data.status === "not_configured" ? "Not Connected" : pmsStatusQuery.data.status}
                              </p>
                              {pmsStatusQuery.data.lastError && (
                                <p className="text-xs text-red-400 truncate">{pmsStatusQuery.data.lastError}</p>
                              )}
                            </div>
                            <button
                              onClick={() => reconnectPms.mutate(pmsUser.id)}
                              disabled={reconnectPms.isPending}
                              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                              title={pmsType === "opera_cloud" ? "Force Poll" : "Reconnect"}
                              data-testid="button-pms-reconnect"
                            >
                              <RefreshCw className={`w-4 h-4 ${reconnectPms.isPending ? "animate-spin" : ""}`} />
                            </button>
                          </div>
                          {pmsStatusQuery.data.pmsType === "opera_cloud" && (
                            <div className="text-xs text-gray-500 space-y-0.5 mt-1">
                              {pmsStatusQuery.data.lastPollTime && (
                                <p>Last poll: {new Date(pmsStatusQuery.data.lastPollTime).toLocaleString()}</p>
                              )}
                              {pmsStatusQuery.data.lastWebhookTime && (
                                <p>Last webhook: {new Date(pmsStatusQuery.data.lastWebhookTime).toLocaleString()}</p>
                              )}
                              {pmsStatusQuery.data.nextPollTime && (
                                <p>Next poll in {Math.max(0, Math.round((new Date(pmsStatusQuery.data.nextPollTime).getTime() - Date.now()) / 1000))}s</p>
                              )}
                              {!pmsStatusQuery.data.lastPollTime && !pmsStatusQuery.data.lastWebhookTime && !pmsStatusQuery.data.nextPollTime && (
                                <p>Polling every 5 minutes. Waiting for first poll...</p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {pmsGuestsQuery.data && pmsGuestsQuery.data.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-sm font-medium text-gray-300">Checked-In Guests ({pmsGuestsQuery.data.length})</p>
                          <div className="max-h-48 overflow-y-auto space-y-1">
                            {pmsGuestsQuery.data.map((guest) => (
                              <div key={guest.id} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white/5 border border-white/5" data-testid={`pms-guest-${guest.id}`}>
                                <div className="min-w-0">
                                  <span className="text-sm font-medium text-white">Room {guest.roomNumber}</span>
                                  <span className="text-sm text-gray-400 ml-2">
                                    {guest.guestLastName}{guest.guestFirstName ? `, ${guest.guestFirstName}` : ""}
                                  </span>
                                </div>
                                <span className="text-xs text-gray-500 shrink-0">
                                  {new Date(guest.checkInDate).toLocaleDateString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {pmsGuestsQuery.data && pmsGuestsQuery.data.length === 0 && (
                        <p className="text-sm text-gray-500 italic">No checked-in guests via PMS.</p>
                      )}
                    </>
                  )}

                  <div className="flex justify-end gap-3 pt-4">
                    <button onClick={() => setPmsUser(null)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
                    <button
                      onClick={() => updatePms.mutate({
                        id: pmsUser.id, pmsEnabled, pmsType, pmsHost, pmsPort,
                        operaGatewayUrl, operaClientId, operaClientSecret,
                        operaEnterpriseId, operaHotelId, operaAppKey,
                      })}
                      disabled={updatePms.isPending}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-save-pms"
                    >
                      {updatePms.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Save PMS Settings"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSubAccountForm && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => { setShowSubAccountForm(null); setSubAccountPassword(""); }} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-sub-account-title">Add Guest Login</h2>
                  <button onClick={() => { setShowSubAccountForm(null); setSubAccountPassword(""); }} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-sub">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="p-6 space-y-4">
                  <div className="bg-white/5 rounded-xl p-4">
                    <p className="text-sm text-gray-400">Hotel Account</p>
                    <p className="text-lg font-semibold text-white">{showSubAccountForm.hotelName}</p>
                    <p className="text-sm text-gray-400 mt-1">Login: {showSubAccountForm.username}</p>
                  </div>
                  <p className="text-sm text-gray-400">This creates a new guest login that shares the same video library. The guest will use the same username (<span className="text-white font-medium">{showSubAccountForm.username}</span>) but a different password.</p>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Key className="w-4 h-4" /> Guest Password</label>
                    <input
                      type="text"
                      value={subAccountPassword}
                      onChange={(e) => setSubAccountPassword(e.target.value)}
                      className={inputClass}
                      placeholder="Enter a unique password for this guest"
                      autoFocus
                      data-testid="input-sub-password"
                    />
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => { setShowSubAccountForm(null); setSubAccountPassword(""); }} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors" data-testid="button-cancel-sub">Cancel</button>
                    <button
                      onClick={() => { if (subAccountPassword.trim()) createSubAccount.mutate({ parentId: showSubAccountForm.id, password: subAccountPassword.trim() }); }}
                      disabled={!subAccountPassword.trim() || createSubAccount.isPending}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-submit-sub"
                    >
                      {createSubAccount.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Creating...</> : "Create Login"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <footer className="fixed bottom-2 left-6 z-20">
        <p className="text-xs text-gray-500" data-testid="text-copyright">
          Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
        </p>
      </footer>
    </div>
  );
}

function UserCard({ user, icon, iconBg, onDelete, onChangePassword, onEdit, onToggleActive, onAddSubAccount, onUpdateLogo, handleLogoFile, onOpenLandingPage, onOpenWebrtc, onOpenServiceButtons, onOpenPms, showToggle, subAccounts, onToggleSubActive, onDeleteSub, onChangeSubPassword }: {
  user: ManagedUser;
  icon: React.ReactNode;
  iconBg: string;
  onDelete: () => void;
  onChangePassword: () => void;
  onEdit?: () => void;
  onToggleActive?: () => void;
  onAddSubAccount?: () => void;
  onUpdateLogo?: (logoUrl: string | null) => void;
  handleLogoFile?: (file: File, callback: (dataUrl: string) => void) => void;
  onOpenLandingPage?: () => void;
  onOpenWebrtc?: () => void;
  onOpenServiceButtons?: () => void;
  onOpenPms?: () => void;
  showToggle: boolean;
  subAccounts?: ManagedUser[];
  onToggleSubActive?: (id: number) => void;
  onDeleteSub?: (id: number) => void;
  onChangeSubPassword?: (id: number) => void;
}) {
  const logoFileRef = useRef<HTMLInputElement>(null);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`bg-card border rounded-2xl p-6 ${user.isActive ? "border-white/10" : "border-red-500/30 opacity-60"}`}
      data-testid={`card-user-${user.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {user.logoUrl ? (
            <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-white/10">
              <img src={user.logoUrl} alt="Logo" className="w-full h-full object-contain bg-black" />
            </div>
          ) : (
            <div className={`p-2 ${iconBg} rounded-lg shrink-0`}>{icon}</div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-semibold text-white truncate" data-testid={`text-user-name-${user.id}`}>{user.hotelName}</h3>
              {!user.isActive && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 shrink-0" data-testid={`badge-inactive-${user.id}`}>Inactive</span>
              )}
              {user.landingPageEnabled && user.role === "hotel" && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-primary/20 text-primary shrink-0">Landing</span>
              )}
              {user.pmsEnabled && user.role === "hotel" && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 shrink-0">PMS</span>
              )}
            </div>
            <p className="text-sm text-gray-400 truncate">@{user.username}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {showToggle && onToggleActive && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onToggleActive}
              className={`p-2 rounded-lg transition-colors ${user.isActive ? "text-green-500 hover:text-red-400 hover:bg-red-500/10" : "text-gray-500 hover:text-green-400 hover:bg-green-500/10"}`}
              title={user.isActive ? "Deactivate" : "Activate"}
              data-testid={`button-toggle-active-${user.id}`}
            >
              <Power className="w-4 h-4" />
            </motion.button>
          )}
          {onAddSubAccount && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onAddSubAccount}
              className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
              title="Add guest login"
              data-testid={`button-add-sub-${user.id}`}
            >
              <Users className="w-4 h-4" />
            </motion.button>
          )}
          {onOpenLandingPage && user.role === "hotel" && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onOpenLandingPage}
              className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
              title="Landing page"
              data-testid={`button-landing-page-${user.id}`}
            >
              <Eye className="w-4 h-4" />
            </motion.button>
          )}
          {onOpenWebrtc && user.role === "hotel" && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onOpenWebrtc}
              className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
              title="Customer service button"
              data-testid={`button-webrtc-${user.id}`}
            >
              <Headphones className="w-4 h-4" />
            </motion.button>
          )}
          {onOpenServiceButtons && user.role === "hotel" && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onOpenServiceButtons}
              className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
              title="Service buttons"
              data-testid={`button-service-btns-${user.id}`}
            >
              <LayoutGrid className="w-4 h-4" />
            </motion.button>
          )}
          {onOpenPms && user.role === "hotel" && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onOpenPms}
              className={`p-2 rounded-lg transition-colors ${user.pmsEnabled ? "text-green-500 hover:text-primary hover:bg-primary/10" : "text-gray-500 hover:text-primary hover:bg-primary/10"}`}
              title="PMS Integration"
              data-testid={`button-pms-${user.id}`}
            >
              <Server className="w-4 h-4" />
            </motion.button>
          )}
          {onUpdateLogo && handleLogoFile && (
            <>
              <input ref={logoFileRef} type="file" accept="image/*" className="hidden" data-testid={`input-logo-${user.id}`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleLogoFile(file, (dataUrl) => onUpdateLogo(dataUrl));
                  if (logoFileRef.current) logoFileRef.current.value = "";
                }}
              />
              <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={() => logoFileRef.current?.click()}
                className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
                title="Upload logo"
                data-testid={`button-upload-logo-${user.id}`}
              >
                <ImagePlus className="w-4 h-4" />
              </motion.button>
            </>
          )}
          {onEdit && (
            <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onEdit}
              className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
              title="Edit account"
              data-testid={`button-edit-user-${user.id}`}
            >
              <Pencil className="w-4 h-4" />
            </motion.button>
          )}
          <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onChangePassword}
            className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
            data-testid={`button-change-password-${user.id}`}
          >
            <Key className="w-4 h-4" />
          </motion.button>
          <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={onDelete}
            className="p-2 rounded-lg text-gray-500 hover:text-destructive hover:bg-destructive/10 transition-colors"
            data-testid={`button-delete-user-${user.id}`}
          >
            <Trash2 className="w-4 h-4" />
          </motion.button>
        </div>
      </div>
      <p className="text-xs text-gray-500 mt-3">Created: {new Date(user.createdAt).toLocaleDateString()}</p>

      {subAccounts && subAccounts.length > 0 && (
        <div className="mt-4 pt-3 border-t border-white/5 space-y-2">
          <p className="text-xs text-gray-500 uppercase tracking-wider font-medium">Guest Logins ({subAccounts.length + 1})</p>
          {subAccounts.map((sub) => (
            <div key={sub.id} className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/5 ${!sub.isActive ? "opacity-50" : ""}`} data-testid={`sub-account-${sub.id}`}>
              <div className="flex items-center gap-2 min-w-0">
                <Key className="w-3 h-3 text-gray-500 shrink-0" />
                <span className="text-sm text-gray-300 truncate">Guest #{sub.id}</span>
                {!sub.isActive && (
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 shrink-0">Inactive</span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onToggleSubActive && (
                  <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={() => onToggleSubActive(sub.id)}
                    className={`p-1.5 rounded-lg transition-colors ${sub.isActive ? "text-green-500 hover:text-red-400 hover:bg-red-500/10" : "text-gray-500 hover:text-green-400 hover:bg-green-500/10"}`}
                    title={sub.isActive ? "Deactivate" : "Activate"}
                    data-testid={`button-toggle-active-${sub.id}`}
                  >
                    <Power className="w-3 h-3" />
                  </motion.button>
                )}
                {onChangeSubPassword && (
                  <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={() => onChangeSubPassword(sub.id)}
                    className="p-1.5 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
                    data-testid={`button-change-password-${sub.id}`}
                  >
                    <Key className="w-3 h-3" />
                  </motion.button>
                )}
                {onDeleteSub && (
                  <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={() => onDeleteSub(sub.id)}
                    className="p-1.5 rounded-lg text-gray-500 hover:text-destructive hover:bg-destructive/10 transition-colors"
                    data-testid={`button-delete-user-${sub.id}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </motion.button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
