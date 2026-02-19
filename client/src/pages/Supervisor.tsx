import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useLogout, type AuthUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { Tv, Plus, Trash2, LogOut, Loader2, Hotel, Users, X, Shield, Key, Power, ImagePlus, Pencil } from "lucide-react";

type ManagedUser = {
  id: number;
  username: string;
  role: string;
  hotelName: string;
  logoUrl: string | null;
  isActive: boolean;
  parentUserId: number | null;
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
  const logoInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const logout = useLogout();

  const handleLogoFile = (file: File, callback: (dataUrl: string) => void) => {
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

  const managerExists = managedUsers?.some((u) => u.role === "manager") || false;

  const createUser = useMutation({
    mutationFn: async (data: { username: string; password: string; hotelName: string; role: string; logoUrl?: string | null }) => {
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

  const changePassword = useMutation({
    mutationFn: async ({ id, password }: { id: number; password: string }) => {
      await apiRequest("PATCH", `/api/users/${id}/password`, { password });
    },
    onSuccess: () => {
      setChangePasswordId(null);
      setNewPasswordValue("");
      toast({ title: "Success", description: "Password updated." });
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

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername || !newPassword || !newHotelName) return;
    createUser.mutate({ username: newUsername, password: newPassword, hotelName: newHotelName, role: createRole, logoUrl: newLogoPreview });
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
    setShowCreateForm(true);
  };

  const managers = managedUsers?.filter((u) => u.role === "manager") || [];
  const hotelUsers = managedUsers?.filter((u) => u.role === "hotel") || [];
  const parentHotelUsers = hotelUsers.filter((u) => !u.parentUserId);
  const getSubAccounts = (parentId: number) => hotelUsers.filter((u) => u.parentUserId === parentId);

  const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-6 py-4 md:px-12 md:py-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-2 bg-gradient-to-br from-primary to-purple-600 rounded-xl shadow-lg shadow-primary/20">
            <Tv className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-white tracking-tight">
              StreamDeck<span className="text-primary">.TV</span>
            </h1>
            <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">Supervisor Dashboard</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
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
                          handleLogoFile={handleLogoFile}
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
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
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
                          <input
                            ref={logoInputRef}
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleLogoFile(file, setNewLogoPreview);
                            }}
                            className="hidden"
                            data-testid="input-logo-file"
                          />
                          <button type="button" onClick={() => logoInputRef.current?.click()} className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-gray-300 hover:text-white border border-white/10 transition-colors" data-testid="button-upload-logo">
                            Choose Image
                          </button>
                          <p className="text-xs text-gray-500 mt-1">PNG, JPG up to 5MB</p>
                        </div>
                      </div>
                    </div>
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
                  <h2 className="text-xl font-bold text-white">Change Password</h2>
                  <button onClick={() => setChangePasswordId(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-password">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleChangePassword} className="p-6 space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">New Password</label>
                    <input type="password" value={newPasswordValue} onChange={(e) => setNewPasswordValue(e.target.value)} className={inputClass} placeholder="Enter new password..." required autoFocus data-testid="input-change-password" />
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setChangePasswordId(null)} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
                    <button type="submit" disabled={changePassword.isPending} className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2" data-testid="button-submit-password">
                      {changePassword.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Update Password"}
                    </button>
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

function UserCard({ user, icon, iconBg, onDelete, onChangePassword, onEdit, onToggleActive, onAddSubAccount, onUpdateLogo, handleLogoFile, showToggle, subAccounts, onToggleSubActive, onDeleteSub, onChangeSubPassword }: {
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
