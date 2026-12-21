import { CalendarBlankIcon, ClockIcon, ArrowRightIcon, ForkKnifeIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { buildHeroCalendar } from "./preOrderHeroCalendar";
import "@/styles/preorder-calendar-hero.css";

export default function PreOrderCalendarHero({ rootRef, active, playing, enabled, replayKey, onAction, subtitle }) {
  const {days,selected,month} = buildHeroCalendar();
  return <div ref={rootRef} className="bb-calendar-hero campaign-presentation campaign-placement-hero" data-motion-scene="preorder" data-scene-layout="calendar-serve" data-campaign-active={active} data-playing={playing} data-animation={enabled?"LAYERED":"NONE"} data-has-copy="true" data-placement="HERO">
    <div className="bb-banner">
      <div className="bb-copy bb-preorder-copy campaign-content">
        <span className="bb-eyebrow"><CalendarBlankIcon weight="bold"/> PRE-ORDER</span>
        <h2 className="bb-hero-headline campaign-title">Tomorrow<br/>looks<br/><em>delicious.</em></h2>
        <p className="campaign-subtitle">{subtitle || "Plan ahead. Pick up fresh."}</p>
        <button type="button" className="bb-mainbutton campaign-cta" onClick={onAction} disabled={!active} tabIndex={active?0:-1}>Pre-order <ArrowRightIcon weight="bold"/></button>
      </div>
      <div className="bb-art bb-motion-stage" key={replayKey} aria-hidden="true">
        <div className="bb-ambient"/>
        <div className="bb-calendar3d">
          <div className="bb-pageback"/><div className="bb-pageback bb-secondpage"/>
          <div className="bb-pagefront">
            <div className="bb-calendarbar"><strong>{month}</strong><CalendarBlankIcon weight="bold"/></div>
            <div className="bb-dateslabels">{days.map((d,i)=><span key={i}>{d.label.toUpperCase()}</span>)}</div>
            <div className="bb-datecells">{days.map((d,i)=><span key={i} className={d.weekend?"bb-weekend":i===selected?"bb-selected-date":""}>{d.date}</span>)}</div>
            <div className="bb-calendarfoot"><ClockIcon weight="bold"/> Pick a date &amp; time</div>
          </div>
          <span className="bb-binder bb-binder-a"/><span className="bb-binder bb-binder-b"/>
          <span className="bb-date-token" style={{left:(10+selected*16)+"%"}}>{days[selected]?.date}</span>
        </div>
        <div className="bb-table-shadow"/>
        <div className="bb-serving">
          <div className="bb-tray"><div className="bb-tray-top"/><div className="bb-tray-rim"/></div>
          <div className="bb-food-mini"><div className="bb-porcelain"/><div className="bb-dumpling bb-dumpling-one"/><div className="bb-dumpling bb-dumpling-two"/><div className="bb-dumpling bb-dumpling-three"/><div className="bb-sauce"/><div className="bb-garnish"/></div>
          <div className="bb-steam"><span/><span/><span/></div>
          <div className="bb-cloche"><div className="bb-dome"/><div className="bb-dome-rim"/><div className="bb-knob"/><div className="bb-dome-highlight"/></div>
          <div className="bb-fork"><ForkKnifeIcon weight="regular"/></div>
        </div>
        <div className="bb-ready-chip"><CheckCircleIcon weight="fill"/> Pick up later</div>
      </div>
    </div>
  </div>;
}
