import PropTypes from "prop-types";
import { WarningCircleIcon, WarningIcon, WifiSlashIcon } from "@phosphor-icons/react";
import "@/styles/form-notice.css";

const ICONS = { error: WarningIcon, offline: WifiSlashIcon };

/** What went wrong with a form: a clear title, what to do about it, and a button when there is a way out. Sits right above the form's button. */
export function FormNotice({ title, children, action, kind = "error" }) {
  const Icon = ICONS[kind];
  return <div className="fn" role="alert" data-testid="form-notice"><i aria-hidden="true"><Icon size={20} weight="fill" /></i><div>{title && <strong>{title}</strong>}{children && <p>{children}</p>}{action}</div></div>;
}
FormNotice.propTypes = { title: PropTypes.string, children: PropTypes.node, action: PropTypes.node, kind: PropTypes.oneOf(["error", "offline"]) };

/** What is wrong with one field, right under it. */
export function FieldNote({ id, children }) {
  return children ? <p id={id} className="fn-field" role="alert"><WarningCircleIcon size={17} weight="fill" aria-hidden="true" />{children}</p> : null;
}
FieldNote.propTypes = { id: PropTypes.string, children: PropTypes.node };
