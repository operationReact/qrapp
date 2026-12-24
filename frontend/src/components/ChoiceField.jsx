import PropTypes from "prop-types";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxTrigger, ComboboxValue } from "@/components/ui/combobox";
import "@/styles/choice-field.css";

const SHORT_LIST = 6;

/**
 * Choose one thing from a list. A short list is shown in full, so it takes one tap and never opens the phone's keyboard.
 * A long one opens from a button, with a search box that waits to be tapped on touch screens.
 */
export function ChoiceField({ id, label, options, value, onChange, error, hint, placeholder = "Choose one", searchLabel = "Search", keep }) {
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  const notes = <>{error && <p id={`${id}-error`} role="alert" className="choice-error">{error}</p>}{hint && <p id={`${id}-hint`} className="choice-hint">{hint}</p>}</>;
  if (options.length <= SHORT_LIST) return (
    <fieldset className={`choice ${error ? "is-bad" : ""}`} aria-describedby={described}>
      <legend>{label}</legend>
      <div className="choice-list">
        {options.map((option, index) => (
          <label key={option.id} className="choice-row">
            <input type="radio" id={index === 0 ? id : undefined} name={id} value={option.id} required checked={option.id === value} onChange={() => onChange(option.id)} />
            <span>{option.name}</span>
          </label>
        ))}
      </div>
      {notes}
    </fieldset>
  );
  const selected = options.find((option) => option.id === value) || null;
  return (
    <div className={`choice ${error ? "is-bad" : ""}`}>
      <span className="choice-label" id={`${id}-label`}>{label}</span>
      <Combobox items={options} value={selected} onValueChange={(option) => option && onChange(option.id)}
        itemToStringLabel={(option) => option.name} isItemEqualToValue={(a, b) => a.id === b.id}
        filter={(option, query) => option.name === keep || option.name.toLowerCase().includes(query.trim().toLowerCase())}>
        <ComboboxTrigger id={id} className="choice-trigger" aria-labelledby={`${id}-label ${id}`} aria-describedby={described} aria-invalid={error ? true : undefined}>
          <span className={selected ? "" : "is-empty"}><ComboboxValue>{(option) => option?.name || placeholder}</ComboboxValue></span>
        </ComboboxTrigger>
        <ComboboxContent className="choice-popup" aria-label={label}>
          <div className="choice-search"><MagnifyingGlassIcon aria-hidden="true" /><ComboboxInput showTrigger={false} aria-label={searchLabel} placeholder={searchLabel} enterKeyHint="done" autoCorrect="off" spellCheck={false} /></div>
          <ComboboxEmpty>No match. Check the spelling.</ComboboxEmpty>
          <ComboboxList className="choice-options">{(option) => <ComboboxItem key={option.id} value={option} className="choice-option">{option.name}</ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {notes}
    </div>
  );
}
ChoiceField.propTypes = {
  id: PropTypes.string.isRequired, label: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.string.isRequired, name: PropTypes.string.isRequired })).isRequired,
  value: PropTypes.string, onChange: PropTypes.func.isRequired, error: PropTypes.string, hint: PropTypes.string,
  placeholder: PropTypes.string, searchLabel: PropTypes.string, keep: PropTypes.string,
};
