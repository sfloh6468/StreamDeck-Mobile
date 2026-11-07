import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import type { AuthUser, GuestContactContext } from "@/hooks/use-auth";
import { buildWhatsAppUrl, validateGuestContact, whatsappPhone, type GuestContact } from "@shared/service-links";

function contactError(error: unknown, fallback: string) {
  return error instanceof Error && error.message.startsWith("401:")
    ? "Your guest session or stay is no longer valid. Please close this window and sign in again."
    : fallback;
}

export function WhatsAppServiceDialog({ service, onClose }: {
  service: { label: string; url: string };
  onClose: () => void;
}) {
  const context = useQuery<GuestContactContext>({
    queryKey: ["/api/auth/guest-contact"],
    queryFn: async () => (await apiRequest("GET", "/api/auth/guest-contact")).json(),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border-white/10 bg-card text-foreground" data-testid="dialog-whatsapp-service">
        <DialogHeader>
          <DialogTitle className="pr-6 text-xl text-white">Contact {service.label}</DialogTitle>
          <DialogDescription className="text-gray-400">
            Review the details you will share with {service.label} on WhatsApp.
          </DialogDescription>
        </DialogHeader>
        {context.isFetching ? (
          <div role="status" className="space-y-3 py-3" data-testid="whatsapp-contact-loading">
            <p className="text-sm text-gray-400">Checking your guest details…</p>
            <div className="h-12 rounded-xl bg-white/5" /><div className="h-12 rounded-xl bg-white/5" />
          </div>
        ) : context.isError || !context.data ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive" data-testid="whatsapp-contact-error">
              {contactError(context.error, "Unable to check your guest details. No information has been shared. Please retry.")}
            </p>
            <button onClick={() => context.refetch()} className="rounded-xl bg-primary px-4 py-3 text-white" data-testid="button-retry-guest-contact">Retry</button>
          </div>
        ) : (
          <ContactConfirmation key={context.dataUpdatedAt} context={context.data} service={service} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ContactConfirmation({ context, service }: {
  context: GuestContactContext;
  service: { label: string; url: string };
}) {
  const queryClient = useQueryClient();
  const [contact, setContact] = useState<GuestContact>(context.guestContact || { guestName: "", roomNumber: "" });
  const [readyContact, setReadyContact] = useState<GuestContact | null>(null);
  const [error, setError] = useState("");
  const readOnly = context.guestContactSource === "pms" || context.guestContactSource === "stay";
  const save = useMutation({
    mutationFn: async (value: GuestContact) => {
      if (readOnly) {
        const response = await apiRequest("GET", "/api/auth/guest-contact");
        const current = await response.json() as GuestContactContext;
        const verified = validateGuestContact(current.guestContact);
        if (current.guestContactSource !== context.guestContactSource ||
            verified.guestName !== value.guestName || verified.roomNumber !== value.roomNumber) {
          throw new Error("Guest details changed");
        }
        return verified;
      }
      const response = await apiRequest("POST", "/api/auth/guest-contact", value);
      const saved = await response.json() as GuestContactContext;
      const validated = validateGuestContact(saved.guestContact);
      queryClient.setQueryData<AuthUser | null>(["/api/auth/me"], (old) => old ? { ...old, ...saved } : old);
      return validated;
    },
    onSuccess: (saved) => {
      setContact(saved);
      setReadyContact(saved);
    },
    onError: (e) => setError(contactError(e, readOnly
      ? "Unable to verify your current stay. No information has been shared. Please close this window and try again, or contact reception."
      : "Unable to save your guest details. Please check your connection and try again.")),
  });
  let recipient = "";
  let serviceError = "";
  try { recipient = whatsappPhone(service.url); }
  catch { serviceError = "This WhatsApp recipient is not configured correctly. Please contact the hotel directly."; }
  const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white focus:outline-none focus:border-primary read-only:text-gray-400";
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      setError("");
      setReadyContact(null);
      try {
        const validated = validateGuestContact(contact);
        buildWhatsAppUrl(service.url, validated);
        save.mutate(validated);
      } catch (e) { setError(e instanceof Error ? e.message : "Please check your guest details."); }
    }}>
      <p className="text-sm text-gray-400" data-testid="text-whatsapp-recipient">Department: {service.label}{recipient && ` · +${recipient}`}</p>
      {readOnly && <p className="text-sm text-gray-400">These details are verified against your hotel stay and cannot be edited here. Contact reception if they are incorrect.</p>}
      <div className="space-y-2">
        <label htmlFor="whatsapp-guest-name" className="text-sm text-gray-300">Guest name</label>
        <input id="whatsapp-guest-name" value={contact.guestName} readOnly={readOnly} disabled={save.isPending} maxLength={100}
          onChange={(e) => { setContact({ ...contact, guestName: e.target.value }); setReadyContact(null); setError(""); }}
          autoComplete="off" className={inputClass} data-testid="input-whatsapp-guest-name" />
      </div>
      <div className="space-y-2">
        <label htmlFor="whatsapp-room-number" className="text-sm text-gray-300">Room number</label>
        <input id="whatsapp-room-number" value={contact.roomNumber} readOnly={readOnly} disabled={save.isPending} maxLength={40}
          onChange={(e) => { setContact({ ...contact, roomNumber: e.target.value }); setReadyContact(null); setError(""); }}
          autoComplete="off" className={inputClass} data-testid="input-whatsapp-room-number" />
      </div>
      <p className="text-sm text-gray-400" data-testid="text-whatsapp-sharing-notice">
        Your guest name and room number will be shared with {service.label} through WhatsApp. Your login credentials are never included.
        {!readOnly && " These details are saved only for this signed-in session."}
      </p>
      {(error || serviceError) && <p role="alert" className="text-sm text-destructive" data-testid="whatsapp-confirm-error">{serviceError || error}</p>}
      {!readyContact ? (
        <button type="submit" disabled={save.isPending || !!serviceError} className="w-full rounded-xl bg-primary px-5 py-3 font-semibold text-white hover:bg-primary/90 disabled:opacity-50" data-testid="button-confirm-whatsapp">
          {save.isPending ? "Saving guest details…" : readOnly ? "Confirm details" : "Save details and continue"}
        </button>
      ) : (
        <div className="space-y-3" aria-live="polite">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-400">Message preview</p>
            <p className="break-words text-sm text-white" data-testid="text-whatsapp-message">I am {readyContact.guestName} from Room {readyContact.roomNumber}</p>
          </div>
          <a href={buildWhatsAppUrl(service.url, readyContact)} target="_blank" rel="noopener noreferrer"
            className="block w-full rounded-xl bg-primary px-5 py-3 text-center font-semibold text-white hover:bg-primary/90" data-testid="link-open-whatsapp">
            Open WhatsApp
          </a>
          <p className="text-sm text-gray-400">You must press Send in WhatsApp to send this message. If WhatsApp does not open, use the link above to try again.</p>
        </div>
      )}
    </form>
  );
}
