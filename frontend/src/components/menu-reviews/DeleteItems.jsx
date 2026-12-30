import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, TrashIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { deleteWords, reviewError } from "@/lib/menuReviews";
import { deleteItems, MENU_REVIEW_KEYS, restoreItems } from "@/services/menu-review-service";
import { Find, Sheet } from "./ReviewParts";

const LEAVING = 320; // the row folds away before the list is read again

/** Choosing items, deleting them for both sides, and undoing it. */
export function useDeletion(locationId) {
  const queryClient = useQueryClient(), [asking, setAsking] = useState(null), [gone, setGone] = useState([]), [picked, setPicked] = useState(null); // null: not choosing
  const refresh = () => MENU_REVIEW_KEYS.forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
  const undo = useMutation({ mutationFn: ids => restoreItems(locationId, ids), onSuccess: () => { setGone([]); refresh(); toast.success("Put back", { position: "top-center" }); }, onError: error => { refresh(); toast.error(reviewError(error, "It couldn't be put back. Try again."), { position: "top-center" }); } });
  const remove = useMutation({ mutationFn: items => deleteItems(locationId, items.map(({ id }) => id)), onSuccess: ({ ids }, items) => {
    setAsking(null); setPicked(null); setGone(ids); setTimeout(refresh, LEAVING);
    toast.success(items.length === 1 ? `${items[0].name} deleted` : `${items.length} items deleted`, { position: "top-center", duration: 8000, action: { label: "Undo", onClick: () => undo.mutate(ids) } });
  } });
  return {
    asking, picked, remove, choosing: picked !== null, isGone: id => gone.includes(id),
    ask: items => { remove.reset(); setAsking(items); }, keep: () => setAsking(null),
    choose: on => setPicked(on ? [] : null), pick: id => setPicked(now => (now.includes(id) ? now.filter(one => one !== id) : [...now, id])), pickAll: ids => setPicked(ids),
  };
}

export function DeleteSheet({ deletion, them }) {
  const { asking, remove, keep } = deletion;
  if (!asking) return null;
  const { title, text } = deleteWords(asking, them);
  return <Sheet title={title} busy={remove.isPending} onClose={keep}>
    <div className="pf-body mr-item"><p className="mr-say">{text}</p></div>
    {remove.isError && <p role="alert" className="iv-alert">{reviewError(remove.error, "Nothing was deleted. Try again.")}</p>}
    <footer className="iv-foot"><button type="button" className="kh-btn" disabled={remove.isPending} onClick={keep}>Keep</button><button type="button" className="kh-btn kh-go" disabled={remove.isPending} onClick={() => remove.mutate(asking)}><TrashIcon weight="bold" />{remove.isPending ? "Deleting…" : "Delete"}</button></footer>
  </Sheet>;
}
DeleteSheet.propTypes = { deletion: PropTypes.object.isRequired, them: PropTypes.string.isRequired };

const SelectButton = ({ deletion }) => <button type="button" className="mr-select" aria-pressed={deletion.choosing} onClick={() => deletion.choose(!deletion.choosing)}>{deletion.choosing ? "Done" : "Select"}</button>;
SelectButton.propTypes = { deletion: PropTypes.object.isRequired };

export const Box = ({ on }) => <span className="mr-box" data-on={on || undefined} aria-hidden="true"><CheckIcon weight="bold" /></span>;
Box.propTypes = { on: PropTypes.bool };

/** Above the list: search, choosing, and what the sums on the right are. */
export const Line = ({ search, onSearch, deletion, sums }) => <div className="mr-line"><Find value={search} onChange={onSearch} /><SelectButton deletion={deletion} /><span>{sums}</span></div>;
Line.propTypes = { search: PropTypes.string.isRequired, onSearch: PropTypes.func.isRequired, deletion: PropTypes.object.isRequired, sums: PropTypes.string.isRequired };

/** At the bottom while choosing. `shown` is what the filter and the search leave. */
export function SelectDock({ deletion, shown }) {
  const { picked } = deletion, chosen = shown.filter(({ id }) => picked.includes(id)), all = chosen.length === shown.length && shown.length > 0;
  return <div className="mr-dock"><button type="button" className="kh-btn" onClick={() => deletion.pickAll(all ? [] : shown.map(({ id }) => id))}>{all ? "None" : "All"}</button>
    <button type="button" className="kh-btn kh-go" disabled={!chosen.length} onClick={() => deletion.ask(chosen)}><TrashIcon weight="bold" />{chosen.length ? `Delete ${chosen.length}` : "Delete"}</button></div>;
}
SelectDock.propTypes = { deletion: PropTypes.object.isRequired, shown: PropTypes.array.isRequired };
