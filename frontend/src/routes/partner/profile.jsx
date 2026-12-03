import { createFileRoute } from "@tanstack/react-router";
import { usePartner } from "@/context/PartnerContext";
import { Building2, CreditCard, FileCheck2, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import { getPartnerPortal } from "@/services/partner-portal-service";
import { PartnerBrand } from "@/components/partner/PartnerComponents";
import { PartnerEmptyState, SectionHeader } from "@/routes/partner";
import { getPartnerDisplayName, getPartnerLogoUrl, getPartnerReference } from "@/lib/partnerBranding";

export const Route = createFileRoute("/partner/profile")({ component: Profile });
function Profile() {
  const query = usePartner();
  if (query.isLoading) return <div className="partner-page-skeleton"><div /><div /><div /></div>;
  if (query.isError || !query.data?.partner) return <p className="partner-inline-error">Partner profile is temporarily unavailable.</p>;
  const { partner, locations } = query.data;
  return <section className="partner-route-page"><section className="partner-profile-hero"><PartnerBrand name={getPartnerDisplayName(partner)} logo={getPartnerLogoUrl(partner)} code={getPartnerReference(partner)} status={partner.status} /></section><div className="partner-profile-grid"><ProfileSection icon={Building2} title="Business information"><Info label="Legal name" value={partner.legalName} /><Info label="Partner reference" value={getPartnerReference(partner)} /></ProfileSection><ProfileSection icon={Mail} title="Contact information"><Info label="Primary contact" value={partner.primaryContactName} /><Info label="Email" value={partner.primaryContactEmail} /><Info label="Phone" value={partner.primaryContactPhone} /></ProfileSection></div><section className="partner-profile-locations"><SectionHeader eyebrow="Assigned footprint" title="Locations" />{locations.length ? locations.map((location) => <div className="partner-profile-location-row" key={location.id}><MapPin className="size-4" /><strong>{location.locationName}</strong><em>{location.relationshipType} · {location.status}</em></div>) : <PartnerEmptyState icon={MapPin} title="No locations assigned" description="Assigned locations will appear here." compact />}</section></section>;
}
function ProfileSection({ icon, title, children }) { const Icon = icon; return <section className="partner-profile-section"><div className="partner-profile-section-title"><Icon className="size-4" /><h2>{title}</h2></div><div className="partner-profile-info-grid">{children}</div></section>; }
function Info({ label, value }) { return <div><p>{label}</p><strong>{value || "--"}</strong></div>; }
