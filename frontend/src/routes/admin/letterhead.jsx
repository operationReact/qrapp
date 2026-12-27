import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileDocIcon, FilePdfIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { apiClient } from "@/services";
import "@/styles/letterhead.css";

export const Route = createFileRoute("/admin/letterhead")({ component: () => <RoleGuard roles={[ROLE.SUPER_ADMIN]}><Letterhead /></RoleGuard> });
const file = kind => apiClient.get(`/api/admin/letterhead/${kind}`, { responseType: "blob" }).then(response => response.data);
const asImage = blob => new Promise((done, failed) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.onerror = failed; reader.readAsDataURL(blob); });

function Letterhead() {
  const picture = useQuery({ queryKey: ["admin", "letterhead"], queryFn: () => file("preview").then(asImage), staleTime: Infinity });
  const save = useMutation({
    mutationFn: file,
    onSuccess: (blob, kind) => {
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = `BroAndBro-Letterhead.${kind === "pdf" ? "pdf" : "docx"}`;
      document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    onError: () => toast.error("The letterhead was not downloaded. Please try again."),
  });
  return <main className="lh" data-testid="letterhead">
    <div className="lh-side"><h1>Company Letterhead</h1><p>Blank A4 page with your logo, address and registration numbers.</p>
      <button type="button" className="lh-main" disabled={save.isPending} onClick={() => save.mutate("pdf")}><FilePdfIcon size={24} weight="fill" aria-hidden="true" /><span><b>{save.isPending && save.variables === "pdf" ? "Downloading…" : "Download PDF"}</b><small>To print, then write on</small></span></button>
      <button type="button" disabled={save.isPending} onClick={() => save.mutate("word")}><FileDocIcon size={24} weight="fill" aria-hidden="true" /><span><b>{save.isPending && save.variables === "word" ? "Downloading…" : "Download Word file"}</b><small>To type your letter in</small></span></button></div>
    <div className="lh-page">{picture.data ? <img src={picture.data} alt="Bro & Bro letterhead with the logo at the top and the address at the bottom" /> : picture.isError ? <p role="alert">The picture could not be loaded. <button type="button" onClick={() => picture.refetch()}>Try again</button></p> : <p role="status">Loading…</p>}</div>
  </main>;
}
