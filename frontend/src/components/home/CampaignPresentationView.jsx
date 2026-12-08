import PropTypes from "prop-types";
import CampaignMotionScene from "./CampaignMotionScene";
import { resolveCampaignScene } from "./campaignScenes";
import { CaretRightIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import "@/styles/campaign-hero-polish.css";
import { isCampaignActionable, runCampaignAction } from "./campaignActions";
import {
  DEFAULT_TYPOGRAPHY,
  getCampaignAnimationConfig,
  getCampaignImage,
  getEffectiveCampaignStyle,
  getTypographyPreset,
} from "./campaignPresentation";

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1601050690597-df0568f70950?q=80&w=1200&auto=format&fit=crop";

function textStyle(preset) {
  const typography = getTypographyPreset(preset);
  return {
    fontFamily: typography.cssFamily,
    fontWeight: typography.weight,
  };
}

export default function CampaignPresentation({
  campaign,
  handlers,
  preview = false,
  previewMode = "desktop",
  replayKey = 0,
  fallbackImage = FALLBACK_IMAGE,
  className,
  eager = false,
}) {
  const placement = campaign?.type ?? "HERO";
  const style = getEffectiveCampaignStyle(campaign);
  const animation = getCampaignAnimationConfig({
    animationPreset: style.animationPreset,
    animationIntensity: style.animationIntensity,
    isActive: campaign?.isActive !== false,
    placement,
  });
  const actionable = isCampaignActionable(campaign);
  const image = getCampaignImage(campaign, preview ? previewMode : "desktop") || fallbackImage;
  const mobileImage = campaign?.mobileImageUrl || campaign?.imageUrl || fallbackImage;
  const showCta = Boolean(campaign?.ctaLabel) && (preview || actionable);
  const scene = placement==="HERO" ? resolveCampaignScene(campaign) : null;
  if(scene) return <CampaignMotionScene campaign={{...campaign,animationPreset:campaign.animationPreset??(style.animationPreset==="NONE"?"PREMIUM_REVEAL":style.animationPreset)}} scene={scene} handlers={handlers} preview={preview} replayKey={replayKey}/>;

  return (
    <div
      key={replayKey}
      data-placement={placement}
      data-style-preset={campaign?.stylePreset || "CUSTOM"}
      data-target-type={campaign?.targetType || "NONE"}
      data-copy-length={(campaign?.title?.length ?? 0) > 28 ? "long" : "standard"}
      data-has-copy={Boolean(campaign?.title || campaign?.subtitle || campaign?.badge || showCta)}
      data-campaign-active={campaign?.isActive !== false}
      data-animation={animation.value}
      data-animation-intensity={animation.intensity}
      data-animation-group={animation.group}
      className={cn(
        "campaign-presentation relative h-full w-full overflow-hidden bg-zinc-800",
        `campaign-placement-${placement.toLowerCase()}`,
        placement === "HERO" && "bb-campaign-artboard",
        className,
      )}
    >
      <picture className={cn("absolute inset-0 block h-full w-full",placement==="HERO" && "bb-cinematic-photo-layer")}>
        {mobileImage && (!preview || previewMode === "mobile") && (
          <source media="(max-width: 639px)" srcSet={mobileImage} />
        )}
        <img
          src={image}
          alt=""
          aria-hidden
          draggable="false"
          loading={eager ? "eager" : "lazy"}
          className={cn(
            "campaign-background absolute inset-0 h-full w-full object-cover",
            animation.enabled &&
              ["zoom", "drift", "parallax", "focus"].includes(animation.effect) &&
              "campaign-effect-background",
          )}
        />
      </picture>
      {placement==="HERO" && animation.enabled && <div className="bb-cinematic-light" aria-hidden="true"/>}
      <div
        className={cn(
          "campaign-scrim absolute inset-0",
          animation.enabled && animation.effect === "sweep" && "campaign-effect-sweep",
        )}
        style={{
          background:
             "linear-gradient(to top, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.14) 40%, rgba(0,0,0,0) 65%, rgba(0,0,0,0.08) 100%)",
        }}
      />
      <div
        className={cn(
          "campaign-content absolute inset-x-0 top-[58%] -translate-y-1/2 z-10 px-4 flex flex-col items-start lg:inset-x-auto lg:left-0 lg:right-auto lg:top-1/2 lg:-translate-y-1/2 lg:mx-0 lg:max-w-5xl lg:px-12",
          animation.effectClass,
        )}
        style={{
          maxWidth: window.innerWidth >= 1024 ? "560px" : "100%",
        }}
      >
        {campaign?.badge && (
          <span
            className={cn(
              "campaign-badge mb-2 inline-block rounded-md bg-primary px-2.5 py-1 text-[11px] uppercase tracking-wide text-primary-foreground shadow-lg",
              animation.enabled && animation.effect === "premium" && "campaign-effect-badge",
              animation.enabled && animation.effect === "pulse" && "campaign-effect-pulse",
            )}
            style={textStyle(campaign.badgeTypographyPreset ?? style.titleTypographyPreset ?? DEFAULT_TYPOGRAPHY)}
          >
            {campaign.badge}
          </span>
        )}
        {campaign?.title && (
          <h2
            className={cn(
              "campaign-title max-w-[78%] text-3xl leading-none text-white drop-shadow-lg sm:text-4xl",
              animation.enabled && animation.effect === "premium" && "campaign-effect-title",
            )}
            title={campaign.title}
            style={textStyle(style.titleTypographyPreset)}
          >
            {campaign.title}
          </h2>
        )}
        {campaign?.subtitle && (
          <p
            className={cn(
              "campaign-subtitle mt-1.5 max-w-[78%] text-sm text-white/90 drop-shadow",
              animation.enabled && animation.effect === "premium" && "campaign-effect-subtitle",
            )}
            title={campaign.subtitle}
            style={textStyle(style.subtitleTypographyPreset)}
          >
            {campaign.subtitle}
          </p>
        )}
        {showCta && (
          <Button
            size="sm"
            className={cn(
              "campaign-cta mt-3 rounded-full bg-amber-400 text-zinc-900 shadow-lg hover:bg-amber-300",
              preview && !actionable && "pointer-events-none opacity-80",
              animation.enabled && animation.effect === "premium" && "campaign-effect-cta",
              animation.enabled && animation.effect === "pulse" && "campaign-effect-pulse",
            )}
            aria-disabled={preview && !actionable ? "true" : undefined}
            onClick={() => actionable && runCampaignAction(campaign, handlers)}
          >
            <span style={textStyle(style.ctaTypographyPreset)}>{campaign.ctaLabel}</span>
            <CaretRightIcon weight="bold" />
          </Button>
        )}
      </div>
    </div>
  );
}

CampaignPresentation.propTypes = {
  campaign: PropTypes.object,
  handlers: PropTypes.object,
  preview: PropTypes.bool,
  previewMode: PropTypes.oneOf(["mobile", "desktop"]),
  replayKey: PropTypes.number,
  fallbackImage: PropTypes.string,
  className: PropTypes.string,
  eager: PropTypes.bool,
};
