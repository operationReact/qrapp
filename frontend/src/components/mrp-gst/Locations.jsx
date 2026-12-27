import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/services";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { COMPANY, OPERATOR, OWN, cleanGstin, gstinOk, mrpGstError, percentOk, rateText, sellerOf } from "@/lib/mrpGst";
import { FollowSale } from "./FollowSale";

const base = "/api/admin/mrp-gst";

export function Locations({ setup, onSaved }) {
  const [openId, setOpenId] = useState(null), location = setup.locations.find(l => l.id === openId);
  const rates = { commissionTax: setup.commissionTax, tcsPercent: setup.tcsPercent, gatewayFee: setup.gatewayFee, gatewayTax: setup.gatewayTax };
  return <>
    {!setup.companyGstin && <p className="mg-alert">Bro &amp; Bro’s GST number isn’t in the app yet, so bills can’t be checked against it. <Link to="/admin/control-center/invoice-management">Add it in Invoice Management</Link></p>}
    <ul className="mg-slips">{setup.locations.map(l => <li key={l.id}><Slip location={l} companyGstin={setup.companyGstin} onOpen={() => setOpenId(l.id)} /></li>)}</ul>
    <Charges setup={setup} onSaved={onSaved} />
    {location && <Terms key={location.revisionId ?? location.id} location={location} setup={setup} rates={rates} onClose={() => setOpenId(null)} onSaved={() => { onSaved(); setOpenId(null); }} />}
  </>;
}
Locations.propTypes = { setup: PropTypes.object.isRequired, onSaved: PropTypes.func.isRequired };

/** A location shown as the bill its stock arrives with. */
function Slip({ location: l, companyGstin, onOpen }) {
  const seller = sellerOf(l), theirs = seller === OPERATOR;
  const who = { [OWN]: "Self-operated", [OPERATOR]: l.operatorName, [COMPANY]: l.operatorName }[seller] || (l.operatorName ?? "Not set");
  return <button type="button" className={`mg-slip ${seller ? "" : "mg-unset"}`} data-seller={seller || "none"} onClick={onOpen}>
    <span className="mg-place"><b>{l.name}</b><small>{who}{l.products > 0 && ` · ${l.products} MRP ${Number(l.products) === 1 ? "product" : "products"}`}</small></span>
    {seller ? <><span className="mg-billed"><small>Supplier’s bill to</small><b>{theirs ? l.operatorName : "Bro & Bro"}</b><small>{(theirs ? l.operatorGstin : companyGstin) || "GST number missing"}</small></span>
      <span className="mg-gets">{seller === OWN ? <><b>100%</b><small>of the sale stays with us</small></> : theirs ? <><b>{rateText(l.mrpCommission)}</b><small>is our share</small></> : <><b>{rateText(l.mrpCommission)}</b><small>goes to them for selling</small></>}</span></>
      : <span className="mg-choose">{l.operatingModel ? "Choose who buys the stock" : "Choose who runs this location"}</span>}
  </button>;
}
Slip.propTypes = { location: PropTypes.object.isRequired, companyGstin: PropTypes.string, onOpen: PropTypes.func.isRequired };

function Terms({ location: l, setup, rates, onClose, onSaved }) {
  const operated = l.operatingModel === "OPERATOR_MANAGED";
  const [seller, setSeller] = useState(operated ? l.mrpSeller || (l.operatorGstin ? OPERATOR : "") : OWN), [share, setShare] = useState(l.mrpCommission == null ? "5" : String(Number(l.mrpCommission)));
  const [gstin, setGstin] = useState(l.operatorGstin || ""), [address, setAddress] = useState(l.operatorAddress || "");
  const needsGst = seller === OPERATOR, gstChanged = cleanGstin(gstin) !== (l.operatorGstin || "") || address.trim() !== (l.operatorAddress || "");
  const ready = operated && seller && percentOk(share) && (!needsGst || (gstinOk(gstin) && address.trim()));
  const save = useMutation({
    mutationFn: async () => {
      if (needsGst && gstChanged) await apiClient.put(`${base}/operators/${l.operatorId}`, { gstin: cleanGstin(gstin), businessAddress: address.trim() });
      await apiClient.put(`${base}/locations/${l.id}`, { mrpSeller: seller, mrpCommission: Number(share), expectedRevisionId: l.revisionId });
    },
    onSuccess: () => { toast.success("Saved. It applies from the next order."); onSaved(); },
  });
  const choices = [[OPERATOR, l.operatorName, "They pay the supplier and keep the sale. We take a share."], [COMPANY, "Bro & Bro", "We pay the supplier and keep the sale. They get a fee for selling."]];
  return <Dialog open onOpenChange={o => { if (!o && !save.isPending) onClose(); }}>
    <DialogContent className="kh kh-sheet mg mg-sheet sm:max-w-lg">
      <DialogTitle className="kh-title">{l.name}</DialogTitle>
      {!l.operatingModel ? <><p className="kh-note">First say whether this location is self-operated or run by an operator.</p><Link to="/admin/operators" className="kh-btn kh-go">Open Food Court Operators</Link></>
        : !operated ? <><p className="kh-note">Bro &amp; Bro runs this location, so the bill is always yours and there is no share to set. Upload each bill in <Link to="/admin/location-expenses" className="mg-link">Bills &amp; Expenses</Link> as “MRP stock” so its GST comes off what you pay.</p>
          <FollowSale seller={OWN} rates={{ ...rates, share: 0 }} gstRates={setup.rates} /></>
          : <form className="mg-form" onSubmit={e => { e.preventDefault(); if (ready) save.mutate(); }}>
            <fieldset className="mg-who"><legend>Whose name is on the supplier’s bill?</legend>{choices.map(([value, name, note]) => <label key={value} data-on={seller === value || undefined}><input type="radio" name="seller" value={value} checked={seller === value} onChange={() => setSeller(value)} /><span><b>{name}</b><small>{note}</small></span></label>)}</fieldset>
            {seller && <label className="mg-share"><span>{needsGst ? "Our share of each sale" : `${l.operatorName}’s fee for selling`}<small>Of the price without GST. Food keeps its own {rateText(Number(l.platformFee) + Number(l.revenueShare))}.</small></span><span className="mg-percent"><input type="number" inputMode="decimal" min="0" max="100" step="0.01" aria-label="Share, percent" value={share} onChange={e => setShare(e.target.value)} /><i>%</i></span></label>}
            {needsGst && <div className="kh-fields mg-gst"><label className="kh-field kh-wide">{l.operatorName}’s GST number<input maxLength={20} autoCapitalize="characters" autoComplete="off" placeholder="15 letters and numbers" value={gstin} aria-invalid={gstin && !gstinOk(gstin) ? true : undefined} onChange={e => setGstin(e.target.value)} /></label>
              <label className="kh-field kh-wide">Address on their bills<input maxLength={1000} value={address} onChange={e => setAddress(e.target.value)} /></label>
              {!l.operatorGstin && <p className="kh-note kh-wide">No GST number? Then choose Bro &amp; Bro above: only a GST-registered operator can sell their own stock this way.</p>}</div>}
            {seller && percentOk(share) && <FollowSale seller={seller} rates={{ ...rates, share: Number(share) }} operator={l.operatorName} gstRates={setup.rates} />}
            {save.isError && <p role="alert" className="kh-error">{mrpGstError(save.error)}</p>}
            <button type="submit" className="kh-btn kh-go" disabled={!ready || save.isPending}>{save.isPending ? "Saving…" : "Save for new orders"}</button>
            <p className="kh-note">Put the same share in your signed agreement with {l.operatorName}. Earlier orders keep their old terms.</p>
          </form>}
    </DialogContent>
  </Dialog>;
}
Terms.propTypes = { location: PropTypes.object.isRequired, setup: PropTypes.object.isRequired, rates: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };

/** The government's rates used in every settlement. */
function Charges({ setup, onSaved }) {
  const [edits, setEdits] = useState({}), value = key => edits[key] ?? String(Number(setup[key]));
  const valid = percentOk(value("tcsPercent")) && Number(value("tcsPercent")) <= 10 && percentOk(value("commissionTax"));
  const save = useMutation({
    mutationFn: async () => {
      if (edits.tcsPercent != null) await apiClient.put(`${base}/tcs`, { tcsPercent: Number(edits.tcsPercent) });
      if (edits.commissionTax != null) await apiClient.put("/api/admin/item-pricing/rates", { gatewayFee: setup.gatewayFee, gatewayTax: setup.gatewayTax, commissionTax: Number(edits.commissionTax) });
    },
    onSuccess: () => { toast.success("Rates saved"); setEdits({}); onSaved(); },
  });
  return <form className="mg-charges" onSubmit={e => { e.preventDefault(); if (valid) save.mutate(); }}>
    <h2 className="kh-h">Government rates in settlements</h2>
    {[["commissionTax", "GST on our share and fees", "Also used for food fees"], ["tcsPercent", "TCS on operators’ own MRP sales", "We deduct it and pay it in GSTR-8"]].map(([key, label, note]) => <label key={key} className="mg-share"><span>{label}<small>{note}</small></span><span className="mg-percent"><input type="number" inputMode="decimal" min="0" step="0.01" aria-label={label} value={value(key)} onChange={e => setEdits(s => ({ ...s, [key]: e.target.value }))} /><i>%</i></span></label>)}
    {Number(value("commissionTax")) === 0 && <p className="mg-alert">GST on our share is 0%, so operators aren’t being charged it. It is normally 18%.</p>}
    {save.isError && <p role="alert" className="kh-error">{mrpGstError(save.error)}</p>}
    {Object.keys(edits).length > 0 && <button type="submit" className="kh-btn kh-go" disabled={!valid || save.isPending}>{save.isPending ? "Saving…" : "Save rates"}</button>}
  </form>;
}
Charges.propTypes = { setup: PropTypes.object.isRequired, onSaved: PropTypes.func.isRequired };
