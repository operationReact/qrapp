import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon, GiftIcon } from "@phosphor-icons/react";
import { exact } from "@/lib/mrpGst";
import { earnedOf, extraIncomeOptions } from "@/services/extra-income-service";
import "@/styles/extra-income.css";

/** On the operator's dashboard: what Bro & Bro's own products earned them this month. */
export default function ExtraIncomeCard({ locationId }) {
  const { data } = useQuery(extraIncomeOptions(locationId));
  if (!data?.products?.length) return null;
  return <Link to="/admin/extra-income" className="ex-card"><GiftIcon weight="duotone" /><span>Extra income this month<strong>{exact(earnedOf(data))}</strong><small>Your share of Bro &amp; Bro products</small></span><CaretRightIcon weight="bold" /></Link>;
}
ExtraIncomeCard.propTypes = { locationId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired };
