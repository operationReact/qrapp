import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PackageIcon } from "@phosphor-icons/react";
import FastImage from "@/components/shared/FastImage";
import { productImage } from "@/components/mrp/ProductPhoto";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { saleParts } from "@/lib/exclusiveMenu";
import { exclusiveError } from "@/services/exclusive-menu-service";

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
export const money = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2, maximumFractionDigits: 2 }).format(Number(value) || 0);
export const day = value => new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(value.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }) });

/** Three jars of our own on a shelf. */
export const Shelf = () => <svg className="xm-art" viewBox="0 0 220 150" aria-hidden="true">
  <path d="M6 126h208v10H6z" fill="#f0c97a" /><path d="M22 136h10v14H22zm166 0h10v14h-10z" fill="#c99b45" />
  <g><path d="M24 54h46a7 7 0 0 1 7 7v65H17V61a7 7 0 0 1 7-7z" fill="#e8834a" /><path d="M21 42h52v13H21z" fill="#fbf3ec" /><path d="M17 78h60v28H17z" fill="#fbf3ec" /><path d="M27 86h40v5H27zm0 9h26v4H27z" fill="#8f1430" /></g>
  <g><path d="M96 26h42a9 9 0 0 1 9 9v91H87V35a9 9 0 0 1 9-9z" fill="#2fb57f" /><path d="M92 12h50v15H92z" fill="#f0c97a" /><circle cx="117" cy="80" r="20" fill="#fbf3ec" /><path d="m117 67 4 8.600 9.400 1.200-6.900 6.500 1.700 9.300-8.200-4.600-8.200 4.600 1.700-9.300-6.900-6.500 9.400-1.200z" fill="#c4122f" /></g>
  <g><path d="M164 66h36a6 6 0 0 1 6 6v54h-48V72a6 6 0 0 1 6-6z" fill="#f3b63f" /><path d="M161 55h42v12h-42z" fill="#fbf3ec" /><path d="M158 86h48v22h-48z" fill="#fbf3ec" /><path d="M167 94h30v5h-30z" fill="#0c4a37" /></g>
</svg>;

export function Photo({ item, src }) {
  const url = src || productImage(item);
  return <span className="xm-photo" aria-hidden="true">{url ? <FastImage src={url} alt="" sizes="72px" loading="lazy" /> : <PackageIcon weight="duotone" />}</span>;
}
Photo.propTypes = { item: PropTypes.object, src: PropTypes.string };

/** Where every rupee of a sale goes. The bar is for the eye; the legend says it in words. */
export function Split({ split, legend = true }) {
  const parts = saleParts(split), size = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  return <div className="xm-split"><div className="xm-bar" aria-hidden="true">{parts.map(part => part.value > 0 && <i key={part.key} data-part={part.key} style={{ width: `${part.value / size * 100}%` }} />)}</div>
    {legend && <dl>{parts.map(part => <div key={part.key} data-part={part.key} data-loss={part.value < 0 || undefined}><dt>{part.name}</dt><dd>{money(part.value)}</dd></div>)}</dl>}</div>;
}
Split.propTypes = { split: PropTypes.object.isRequired, legend: PropTypes.bool };

export function Sheet({ title, note, onClose, busy, children }) {
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="xm xm-sheet sm:max-w-lg" initialFocus={false}><header><DialogTitle>{title}</DialogTitle>{note && <p>{note}</p>}</header>{children}</DialogContent></Dialog>;
}
Sheet.propTypes = { title: PropTypes.node.isRequired, note: PropTypes.node, onClose: PropTypes.func.isRequired, busy: PropTypes.bool, children: PropTypes.node };

export function Field({ label, error, hint, wide, prefix, suffix, children, ...input }) {
  return <label className="xm-field" data-wide={wide || undefined}><span>{label}</span>{children || <span className="xm-input">{prefix && <i>{prefix}</i>}<input autoComplete="off" aria-invalid={Boolean(error) || undefined} {...input} />{suffix && <i>{suffix}</i>}</span>}{error ? <em role="alert">{error}</em> : hint && <small>{hint}</small>}</label>;
}
Field.propTypes = { label: PropTypes.node.isRequired, error: PropTypes.string, hint: PropTypes.node, wide: PropTypes.bool, prefix: PropTypes.string, suffix: PropTypes.string, children: PropTypes.node };

export const Choice = ({ label, value, options, onChange }) => <div className="xm-choice" role="group" aria-label={label}>{options.map(([key, name]) => <button key={String(key)} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{name}</button>)}</div>;
Choice.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.any, options: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };
export const Tick = ({ checked, onChange, children, note }) => <label className="xm-tick"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /><span>{children}{note && <small>{note}</small>}</span></label>;
Tick.propTypes = { checked: PropTypes.bool.isRequired, onChange: PropTypes.func.isRequired, children: PropTypes.node, note: PropTypes.node };
export const digits = value => value.replace(/[^\d.]/g, "");

/** A change to this menu. Everything that shows it is read again afterwards. */
export function useMenuChange(locationId, options) {
  const client = useQueryClient();
  return useMutation({ ...options, onSuccess: async (...args) => {
    ["mrp-products", "mrp-purchases", "extra-income", "vendors", "location-expenses"].forEach(key => client.invalidateQueries({ queryKey: [key] }));
    await client.invalidateQueries({ queryKey: ["exclusive-menu", locationId] });
    options.onSuccess?.(...args);
  } });
}
/** Asks once more before undoing. */
export function Undo({ label, question, run, locationId }) {
  const [asking, setAsking] = useState(false), undo = useMenuChange(locationId, { mutationFn: run, onSuccess: () => setAsking(false) });
  if (!asking) return <button type="button" className="xm-link" onClick={() => setAsking(true)}>{label}</button>;
  return <div className="xm-ask" role="alertdialog" aria-label={question}><p>{question}</p>{undo.isError && <p role="alert" className="xm-wrong">{exclusiveError(undo.error, "That didn't work. Try again.")}</p>}<button type="button" disabled={undo.isPending} onClick={() => setAsking(false)}>Keep it</button><button type="button" data-go disabled={undo.isPending} onClick={() => undo.mutate()}>{undo.isPending ? "Wait…" : label}</button></div>;
}
Undo.propTypes = { label: PropTypes.string.isRequired, question: PropTypes.string.isRequired, run: PropTypes.func.isRequired, locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired };
