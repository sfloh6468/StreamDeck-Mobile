import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type Settings = { email: string | null; videoHealthEmailsEnabled: boolean; deliveryConfigured: boolean };
const endpoint = "/api/manager/video-health-emails";

export function VideoHealthEmailSettings() {
  const { data, isLoading, isError } = useQuery<Settings>({ queryKey: [endpoint] });
  const [email, setEmail] = useState("");
  const [enabled, setEnabled] = useState(true);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  useEffect(() => {
    if (data) { setEmail(data.email || ""); setEnabled(data.videoHealthEmailsEnabled); }
  }, [data]);
  const save = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("PATCH", endpoint, { email, videoHealthEmailsEnabled: enabled });
      return await response.json() as Settings;
    },
    onSuccess: result => {
      queryClient.setQueryData([endpoint], result);
      toast({ title: "Email preferences saved" });
    },
    onError: () => toast({ title: "Could not save email preferences", description: "Check the email address and try again.", variant: "destructive" }),
  });
  return <section className="rounded-2xl border border-white/10 bg-secondary/20 p-5 mb-6" aria-label="Video health emails">
    <h2 className="text-lg font-bold mb-2">Video health emails</h2>
    <p className="text-sm text-gray-400 mb-4">Get one summary when scheduled checks find newly unavailable videos across your hotel libraries.</p>
    {isLoading ? <p role="status">Loading email preferences…</p> : isError ? <p role="alert">Could not load email preferences. Refresh to try again.</p> : <form onSubmit={event => { event.preventDefault(); save.mutate(); }} className="space-y-3">
      <label className="block text-sm">Manager email
        <input type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)}
          className="mt-1 block w-full max-w-md rounded-lg bg-background border border-white/20 px-3 py-2" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
        Email me when videos go unavailable
      </label>
      {!email && <p className="text-sm text-gray-400">Add an email address to receive digests.</p>}
      {!data?.deliveryConfigured && <p role="status" className="text-sm text-amber-300">Email delivery is not configured. Preferences can be saved, but digests will remain queued until a sender is configured.</p>}
      <button type="submit" disabled={save.isPending} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground font-medium disabled:opacity-50">
        {save.isPending ? "Saving…" : "Save email preferences"}
      </button>
    </form>}
  </section>;
}
