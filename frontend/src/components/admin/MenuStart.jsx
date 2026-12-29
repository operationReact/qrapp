import PropTypes from "prop-types";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CaretRightIcon, ChatCircleDotsIcon, ClockCountdownIcon, MicrosoftExcelLogoIcon, PlusIcon } from "@phosphor-icons/react";
import { Art } from "@/components/menu-reviews/Art";
import { getMyMenuItems } from "@/services/menu-review-service";
import "@/styles/menu-start.css";

/** The top of Menu Items: what the menu has, and the two ways to add to it. `asksFirst`: Bro & Bro approves each item. */
export default function MenuStart({ locationId, items, categories, profit, loading, asksFirst, onAdd }) {
  const empty = !loading && !items;
  return <section className="ms" data-empty={empty || undefined}>
    <div className="ms-card">
      {empty ? <div className="ms-hello"><h2>Build your menu</h2><p>{asksFirst ? "Each item goes on sale once Bro & Bro approves it." : "Add one item, or upload the whole menu."}</p><Art /></div>
        : <dl><div><dt>Items</dt><dd>{loading ? "…" : items}</dd></div><div><dt>Categories</dt><dd>{loading ? "…" : categories}</dd></div><div><dt>Avg. profit</dt><dd>{profit == null ? "Not set" : `${profit}%`}</dd></div></dl>}
      <div className="ms-add">
        <button type="button" onClick={onAdd}><PlusIcon weight="bold" aria-hidden="true" /><span><b>Add item</b><small>One at a time</small></span></button>
        <Link to="/admin/menu-bulk-upload"><MicrosoftExcelLogoIcon weight="fill" aria-hidden="true" /><span><b>Upload Excel</b><small>Many at once</small></span></Link>
      </div>
    </div>
    {asksFirst && locationId && <Sent locationId={locationId} />}
  </section>;
}
MenuStart.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), items: PropTypes.number.isRequired, categories: PropTypes.number.isRequired, profit: PropTypes.number, loading: PropTypes.bool, asksFirst: PropTypes.bool, onAdd: PropTypes.func.isRequired };

/** Items that were sent but aren't on this page yet. */
function Sent({ locationId }) {
  const { data = [] } = useQuery({ queryKey: ["my-menu-items", locationId], queryFn: () => getMyMenuItems(locationId) });
  const asked = data.filter(item => item.status === "ASKED").length, waiting = data.filter(item => item.status === "WAITING").length;
  if (!asked && !waiting) return null;
  const items = count => `${count} ${count === 1 ? "item" : "items"}`;
  return <Link to="/admin/menu-reviews" className="ms-sent" data-asked={asked > 0 || undefined}>
    {asked ? <ChatCircleDotsIcon weight="fill" aria-hidden="true" /> : <ClockCountdownIcon weight="fill" aria-hidden="true" />}
    <span><b>{asked ? `${items(asked)} ${asked === 1 ? "needs" : "need"} your answer` : `${items(waiting)} with Bro & Bro`}</b><small>{asked ? (waiting ? `${waiting} more with Bro & Bro` : "Bro & Bro asked you something") : "Waiting for approval"}</small></span>
    <CaretRightIcon weight="bold" aria-hidden="true" />
  </Link>;
}
Sent.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired };
