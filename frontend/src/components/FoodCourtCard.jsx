import PropTypes from "prop-types";
import { MapPinIcon, StorefrontIcon } from "@phosphor-icons/react";
import { useLocation } from "@/context/LocationContext";
import { freshLocation, operatorNameOf, placeOf, spotOf } from "@/lib/foodCourtIdentity";
import { isAllLocationsSelection } from "@/lib/allLocations";
import "@/styles/food-court-identity.css";

export function OperatorBadge({ name }) {
  return <span className="fc-operator"><StorefrontIcon weight="fill" aria-hidden="true" /><span>Operated by <b>{name}</b></span></span>;
}
OperatorBadge.propTypes = { name: PropTypes.string.isRequired };

function useFoodCourt() {
  const { activeLocation, availableLocations } = useLocation();
  return isAllLocationsSelection(activeLocation) ? null : freshLocation(activeLocation, availableLocations);
}

/** Says which food court this order is for. `action` is an optional button, such as Change. */
export function FoodCourtCard({ title = "You're ordering from", action }) {
  const location = useFoodCourt();
  if (!location?.name) return null;
  const place = placeOf(location), operator = operatorNameOf(location);
  return <section className="fc-card" aria-label={title}>
    <MapPinIcon weight="fill" className="fc-pin" aria-hidden="true" />
    <div><p>{title}</p><h2>{location.name}</h2>{place && <p className="fc-place">{place}</p>}{operator && <OperatorBadge name={operator} />}</div>
    {action}
  </section>;
}
FoodCourtCard.propTypes = { title: PropTypes.string, action: PropTypes.node };

/** One line for the payment bar. */
export function CollectFromLine() {
  const location = useFoodCourt();
  if (!location?.name) return null;
  const spot = spotOf(location);
  return <p className="fc-collect"><MapPinIcon weight="fill" aria-hidden="true" /><span>Collect from <b>{location.name}</b>{spot && `, ${spot}`}</span></p>;
}
