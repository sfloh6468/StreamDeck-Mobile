import { useId } from "react";
import { normalizeServiceUrl, whatsappPhone } from "@shared/service-links";

export type ServiceLinkKind = "external" | "whatsapp";

export function normalizeConfiguredServiceUrl(value: string | null, kind: ServiceLinkKind) {
  try {
    return kind === "whatsapp"
      ? `https://wa.me/${whatsappPhone(value || "")}`
      : normalizeServiceUrl(value?.trim() || null);
  } catch (error) {
    if (error instanceof TypeError || error instanceof URIError) {
      throw new Error(kind === "whatsapp"
        ? "Enter an international phone number or an https://wa.me/ link."
        : "Enter a complete HTTP or HTTPS URL without embedded credentials.");
    }
    throw error;
  }
}

export function ServiceLinkInput({ value, onChange, kind, onKindChange, testId, inputClass }: {
  value: string;
  onChange: (value: string) => void;
  kind: ServiceLinkKind;
  onKindChange: (kind: ServiceLinkKind) => void;
  testId: string;
  inputClass: string;
}) {
  const id = useId();
  let error = "";
  if (value.trim()) {
    try { normalizeConfiguredServiceUrl(value, kind); }
    catch (e) { error = e instanceof Error ? e.message : "Please check this service link."; }
  }
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <label htmlFor={`${id}-kind`} className="text-sm font-medium text-gray-400">Link type</label>
      <select id={`${id}-kind`} value={kind} onChange={(e) => {
        onKindChange(e.target.value as ServiceLinkKind);
        onChange("");
      }} className={inputClass} data-testid={`${testId}-type`}>
        <option value="external">External link / WebRTC</option>
        <option value="whatsapp">WhatsApp</option>
      </select>
      <label htmlFor={id} className="block text-sm font-medium text-gray-400">
        {kind === "whatsapp" ? "WhatsApp phone number" : "Service URL"}
      </label>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)}
        className={inputClass} autoComplete="off" spellCheck={false}
        placeholder={kind === "whatsapp" ? "+60 12 345 6789 or https://wa.me/..." : "https://example.com/service"}
        aria-invalid={!!error} aria-describedby={`${id}-hint`} data-testid={testId} />
      <p id={`${id}-hint`} className={`text-xs ${error ? "text-destructive" : "text-gray-400"}`}>
        {error || (kind === "whatsapp"
          ? "Include the country code (7–15 digits). Pasted WhatsApp links are accepted; existing message text is removed."
          : "Use an HTTP or HTTPS link. Guests open external links directly.")}
      </p>
    </div>
  );
}
