import PropTypes from "prop-types";
import { CaretRightIcon, MinusIcon, PlusIcon, WarningIcon } from "@phosphor-icons/react";
import { rupees } from "@/lib/expenseBills";
import { gstChoices, isTaxCode, itemAmount, newItem, TAX_CODES } from "@/lib/manualInvoice";

/** The billed items: one is open for editing, the rest read like printed lines. */
export function InvoiceItems({ items, open, onOpen, onChange, problem }) {
  const edit = (index, patch) => onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const add = () => { onChange([...items, newItem(items.at(-1))]); onOpen(items.length); };
  const remove = index => { onChange(items.filter((_, i) => i !== index)); onOpen(-1); };
  return <>
    <ul className="iv-items">{items.map((item, index) => index === open
      ? <Editor key={index} index={index} item={item} edit={patch => edit(index, patch)} problem={problem?.item === index ? problem : null} onDone={items.length > 1 ? () => onOpen(-1) : null} onRemove={items.length > 1 ? () => remove(index) : null} />
      : <li key={index}><button type="button" className="kh-line" aria-label={`Edit ${item.description || `item ${index + 1}`}`} onClick={() => onOpen(index)}>
        <span className="kh-main"><span className="kh-name">{item.description || "Unnamed item"}</span><span className="kh-sub">{Number(item.quantity || 0)} × {rupees(item.unitPrice)}{item.gstRate !== "" && `, ${item.gstRate}% GST`}</span></span>
        <span className="kh-amount">{rupees(itemAmount(item))}</span><CaretRightIcon />
      </button></li>)}</ul>
    <button type="button" className="kh-btn iv-add" onClick={add}><PlusIcon weight="bold" />Add another item</button>
  </>;
}
InvoiceItems.propTypes = { items: PropTypes.array.isRequired, open: PropTypes.number.isRequired, onOpen: PropTypes.func.isRequired, onChange: PropTypes.func.isRequired, problem: PropTypes.object };

function Editor({ index, item, edit, problem, onDone, onRemove }) {
  const bad = name => problem?.field === name;
  const field = (name, extra) => ({ id: `iv-${name}`, "aria-invalid": bad(name) || undefined, value: item[name], onChange: e => edit({ [name]: e.target.value }), ...extra });
  const note = name => bad(name) && <span className="pf-bad">{problem.message}</span>;
  const count = Number(item.quantity || 0), code = item.hsnSac.trim();
  return <li className="iv-open">
    <label className="kh-field">What did you supply?<input type="text" maxLength={300} placeholder="Lunch" autoComplete="off" {...field("description")} />{note("description")}</label>
    <div className="pf-grid">
      <div className="kh-field"><label htmlFor="iv-quantity">Quantity</label><span className="iv-step">
        <button type="button" aria-label="One less" disabled={count <= 1} onClick={() => edit({ quantity: String(count - 1) })}><MinusIcon weight="bold" /></button>
        <input type="number" inputMode="decimal" min="0" step="any" {...field("quantity")} />
        <button type="button" aria-label="One more" onClick={() => edit({ quantity: String(count + 1) })}><PlusIcon weight="bold" /></button>
      </span>{note("quantity")}</div>
      <label className="kh-field">Price of one, before GST<span className="pf-money pf-pre"><i>₹</i><input type="number" inputMode="decimal" min="0" step="any" placeholder="0" {...field("unitPrice")} /></span>{note("unitPrice")}</label>
    </div>
    <span className="iv-label" id={`iv-gst-${index}`}>GST rate</span>
    <div className="pf-seg" role="group" aria-labelledby={`iv-gst-${index}`}>{gstChoices(item.gstRate).map((rate, i) => <button key={rate} id={i ? undefined : "iv-gstRate"} type="button" aria-pressed={item.gstRate === rate} onClick={() => edit({ gstRate: rate })}>{rate}%</button>)}</div>
    {note("gstRate")}
    <label className="kh-field" style={{ marginTop: 14 }}>Tax code (HSN/SAC)<input type="text" inputMode="numeric" maxLength={20} autoComplete="off" placeholder="996331" {...field("hsnSac")} />{note("hsnSac")}</label>
    <div className="pf-chips">{TAX_CODES.map(([value, label]) => <button key={value} type="button" className="pf-chip" aria-pressed={code === value} onClick={() => edit({ hsnSac: value })}>{label}</button>)}</div>
    {code && !isTaxCode(code) && <p className="pf-caution"><WarningIcon weight="fill" />“{code}” isn't a tax code. A code has 4 to 8 digits; pick one above or ask your accountant.</p>}
    <div className="iv-amount"><span>Amount before GST</span><b>{rupees(itemAmount(item))}</b></div>
    {(onDone || onRemove) && <div className="iv-duo">{onRemove && <button type="button" className="kh-btn kh-danger" onClick={onRemove}>Remove item</button>}{onDone && <button type="button" className="kh-btn" onClick={onDone}>Done</button>}</div>}
  </li>;
}
Editor.propTypes = { index: PropTypes.number, item: PropTypes.object, edit: PropTypes.func, problem: PropTypes.object, onDone: PropTypes.func, onRemove: PropTypes.func };
