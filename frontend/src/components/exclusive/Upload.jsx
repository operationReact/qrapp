import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckCircleIcon, CircleNotchIcon, DownloadSimpleIcon, MicrosoftExcelLogoIcon, UploadSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { checkExclusiveSheet, exclusiveError, getExclusiveSheet, saveExclusiveSheet } from "@/services/exclusive-menu-service";
import { Shelf, money, useMenuChange } from "./Parts";
import "@/styles/menu-upload.css";

/** The whole exclusive menu from one Excel sheet: get it, fill it in, check it, put it on the menu. */
export default function Upload({ locationId, operatorRun, onClose }) {
  const input = useRef(null), [file, setFile] = useState(null), [wrong, setWrong] = useState(""), [over, setOver] = useState(false), [onlyWrong, setOnlyWrong] = useState(false);
  const template = useMutation({ mutationFn: async () => { const url = URL.createObjectURL(await getExclusiveSheet(locationId)), link = document.createElement("a"); link.href = url; link.download = "exclusive-menu.xlsx"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } });
  const check = useMutation({ mutationFn: chosen => checkExclusiveSheet(locationId, chosen), onSuccess: rows => setOnlyWrong(rows.some(row => row.errors.length)) }), rows = check.data, bad = rows?.filter(row => row.errors.length).length || 0, ready = rows?.length > 0 && !bad, fresh = [...new Set((rows || []).filter(row => row.newSupplier).map(row => row.supplierName))];
  const save = useMenuChange(locationId, { mutationFn: () => saveExclusiveSheet(locationId, rows.map(row => row.typed)), onSuccess: done => { toast.success([done.added && `${done.added} added`, done.updated && `${done.updated} updated`].filter(Boolean).join(", ")); onClose(); } });
  const pick = chosen => {
    if (input.current) input.current.value = ""; // So that the same file, once corrected, can be chosen again.
    if (!chosen) return;
    if (!/\.xlsx?$/i.test(chosen.name)) { setWrong("Choose an Excel file. Its name ends in .xlsx or .xls."); return; }
    setWrong(""); setFile(chosen); save.reset(); check.mutate(chosen);
  };
  return <div className="mu xm-upload"><input ref={input} type="file" accept=".xlsx,.xls" hidden onChange={event => pick(event.target.files[0])} />
    {!rows ? <><header className="mu-top"><button type="button" onClick={onClose} aria-label="Back to the exclusive menu"><ArrowLeftIcon weight="bold" /></button><h2>Upload your exclusive menu</h2><p>One sheet for every item, supplier and price.</p><Shelf /></header>
      <ol className="mu-steps"><li><i>1</i><div><b>Fill in the Excel sheet</b><p>Type each item&apos;s supplier, cost and the profit you want{operatorRun ? ", and the operator's share" : ""}. The price and what everyone gets fill in by themselves.</p>
        <button type="button" className="mu-get" disabled={template.isPending} onClick={() => template.mutate()}><DownloadSimpleIcon weight="bold" />{template.isPending ? "Getting it…" : "Get the sheet"}</button>{template.isError && <p role="alert" className="mu-wrong">The sheet couldn&apos;t be downloaded. Try again.</p>}</div></li>
        <li><i>2</i><div><b>Choose the filled sheet</b><p>You see every price before it&apos;s saved. New suppliers are added for you.</p>
          <button type="button" className="mu-drop" data-over={over || undefined} disabled={check.isPending} onClick={() => input.current?.click()} onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={event => { event.preventDefault(); setOver(false); pick(event.dataTransfer.files[0]); }}>
            {check.isPending ? <><CircleNotchIcon className="animate-spin" /><span><b>Checking {file?.name}</b></span></> : <><UploadSimpleIcon weight="bold" /><span><b>Choose Excel file</b><small>.xlsx or .xls</small></span></>}</button>
          {(wrong || check.isError) && <p role="alert" className="mu-wrong">{wrong || exclusiveError(check.error, "This file couldn't be checked. Try again.")}</p>}</div></li></ol></>
      : <><header className="mu-result" data-bad={bad > 0 || !rows.length || undefined}>{ready ? <CheckCircleIcon weight="fill" /> : <WarningCircleIcon weight="fill" />}<div><h2>{bad ? `Fix ${bad} ${bad === 1 ? "row" : "rows"} first` : rows.length ? `${rows.length} ${rows.length === 1 ? "item" : "items"} ready` : "This sheet is empty"}</h2>
          <p>{bad ? "Correct your Excel sheet, then choose it again." : !rows.length ? "Add your items to it, then choose it again." : operatorRun && rows.some(row => row.operatorGets == null) ? "Items without an operator's share stay hidden until you set it." : "They go on the menu as soon as you save."}</p><small><MicrosoftExcelLogoIcon weight="fill" />{file?.name}</small></div></header>
        {fresh.length > 0 && ready && <p className="mu-pay"><span><b>{fresh.length === 1 ? "New supplier" : `${fresh.length} new suppliers`}:</b> {fresh.join(", ")}</span></p>}
        {bad > 0 && bad < rows.length && <div className="mu-tabs" role="group" aria-label="Show"><button type="button" aria-pressed={onlyWrong} onClick={() => setOnlyWrong(true)}>To fix <b>{bad}</b></button><button type="button" aria-pressed={!onlyWrong} onClick={() => setOnlyWrong(false)}>All rows <b>{rows.length}</b></button></div>}
        <ul className="mu-rows">{rows.filter(row => !onlyWrong || row.errors.length).map(row => <li key={row.typed.row} data-bad={row.errors.length > 0 || undefined}><span><b>{row.typed.name || `Row ${row.typed.row} has no name`}</b><small>{[row.typed.brand, row.typed.pack, row.supplierName].filter(Boolean).join(", ")}</small>
          {!row.errors.length && <small>{money(row.item.cost)} cost{row.operatorGets != null && `, operator gets ${money(row.operatorGets)}`}, you keep {money(row.ours)}</small>}</span>
          {!row.errors.length && <span className="mu-sum"><b>{money(row.item.price)}</b><small>{row.update ? "updates it" : "new item"}</small></span>}{row.errors.length > 0 && <ul>{row.errors.map(error => <li key={error}>Row {row.typed.row}: {error}</li>)}</ul>}</li>)}</ul>
        <footer className="mu-foot">{save.isError && <p role="alert" className="mu-wrong">{exclusiveError(save.error, "It wasn't saved. Try again.")}</p>}<button type="button" className={ready ? "mu-other" : "mu-go"} disabled={save.isPending} onClick={() => input.current?.click()}>{ready ? "Change file" : "Choose the corrected sheet"}</button>
          {ready && <button type="button" className="mu-go" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Put on the menu"}</button>}</footer></>}
  </div>;
}
Upload.propTypes = { locationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, operatorRun: PropTypes.bool, onClose: PropTypes.func.isRequired };
