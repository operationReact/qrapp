import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CaretRightIcon, FlagIcon, HeartIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { hallOfHappinessConfigOptions, hallOfHappinessOptions } from "@/query/options/hall-of-happiness";
import { useLocation as useActiveLocation } from "@/context/LocationContext";
import { Carousel, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { Skeleton } from "@/components/ui/skeleton";
import "@/styles/hall-of-happiness.css";
import PhotoSafetyActions from "@/components/hall-of-happiness/PhotoSafetyActions";
import { meaningfulMemoryText } from "@/lib/customerHomePresentation";

function formatEventDate(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function HappinessCard({ photo, onView, onReport }) {
  const [failed, setFailed] = useState(false);
  const title = [photo.caption, photo.description, photo.eventLabel, photo.eventType].map(meaningfulMemoryText).find(Boolean) || "A Bro & Bro celebration";
  const eventDate = formatEventDate(photo.eventDateTime);
  const context = meaningfulMemoryText(photo.eventLabel) || meaningfulMemoryText(photo.eventType);

  return (
    <article className="bb-community-card bb-memory-card overflow-hidden">
      <button type="button" onClick={onView} aria-label={`View memory: ${title}`} className="bb-live-memory-link bb-memory-action">
        <div className="bb-community-photo relative w-full overflow-hidden aspect-[16/10]">
        {failed || !(photo.thumbnailUrl || photo.imageUrl) ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-muted p-3 text-center text-muted-foreground">
            <HeartIcon size={24} weight="duotone" className="text-rose-400" />
            <span className="text-xs">Memory temporarily unavailable</span>
          </div>
        ) : (
          <img src={photo.thumbnailUrl || photo.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" />
        )}
        </div>
        <div className="bb-community-details">
          <div className="bb-memory-copy">
            <p>{title}</p>
            <div className="bb-community-meta">
          {context && context !== title && <span>{context}</span>}
          {eventDate && <span>{context && context !== title ? " · " : ""}{eventDate}</span>}
            </div>
          </div>
          <CaretRightIcon size={16} weight="bold" aria-hidden="true" />
        </div>
      </button>
      {photo.sourceType === "CUSTOMER" && <button type="button" onClick={onReport} className="bb-memory-report inline-flex items-center gap-1 text-[10px] text-primary underline" aria-label={`Report Hall of Happiness content: ${title}`}><FlagIcon size={12}/>Report</button>}
    </article>
  );
}

export default function HallOfHappinessSection() {
  const { activeLocationId } = useActiveLocation();
  const configQuery = useQuery(hallOfHappinessConfigOptions(activeLocationId));
  const query = useQuery(hallOfHappinessOptions({
    size: 8,
    locationId: activeLocationId,
    enabled: true,
  }));
  const photos = query.data?.content || [];
  const [storyId,setStoryId]=useState(null);
  const [reporting,setReporting]=useState(false);
  const openStory=(id,report=false)=>{setReporting(report);setStoryId(id);};
  const storyIndex=photos.findIndex(photo=>photo.id===storyId);
  const story=photos[storyIndex];
  const storyTitle=story ? [story.caption,story.description,story.eventLabel,story.eventType].map(meaningfulMemoryText).find(Boolean)||"A Bro & Bro celebration" : "";
  const moveStory=delta=>{const next=photos[storyIndex+delta];if(next)openStory(next.id);};

  if (configQuery.isLoading || configQuery.data?.enabled === false) return null;
  if (!query.isLoading && !query.isError && photos.length === 0) return null;

  return (
    <section
      data-testid="hall-of-happiness-section"
      data-memory-count={photos.length}
      aria-labelledby="hall-of-happiness-heading"
      className="bb-happiness-section home-desktop-align mx-auto w-full min-w-0 max-w-[1280px] overflow-hidden px-[15px] pt-3 sm:px-6 sm:pt-5 lg:overflow-visible lg:px-8"
    >
      <div className="bb-memory-header flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 id="hall-of-happiness-heading" className="text-lg font-extrabold leading-tight tracking-tight">Hall of Happiness</h2>
            <p className="bb-community-caption">Little moments. Beautiful memories.</p>
          </div>
        <Link to="/hall-of-happiness" className="bb-store-view-all whitespace-nowrap">View All <CaretRightIcon size={14} weight="bold"/></Link>
      </div>

      {query.isError && (
        <div className="mx-3 mb-3 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 md:mx-0">
          <WarningCircleIcon size={20} weight="duotone" />
          Some happiness memories are temporarily unavailable.
        </div>
      )}
      {query.isLoading && (
        <div className="flex gap-3 overflow-hidden">
          <Skeleton className="bb-memory-skeleton w-full shrink-0 rounded-xl" />
        </div>
      )}
      {!query.isLoading && photos.length === 1 && <HappinessCard photo={photos[0]} onView={()=>openStory(photos[0].id)} onReport={()=>openStory(photos[0].id,true)} />}
      {!query.isLoading && photos.length > 1 && (
        <Carousel className="bb-community-carousel"
          opts={{ align: "start", loop: false }}
        >
          <CarouselContent className="no-scrollbar hall-carousel-content overflow-visible px-0">
            {photos.map((photo) => (
              <CarouselItem
                key={photo.id}
                className="basis-[82%] pl-3 sm:basis-[48%] md:basis-[38%] lg:basis-[30%]"
              >
                <HappinessCard photo={photo} onView={()=>openStory(photo.id)} onReport={()=>openStory(photo.id,true)} />
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
      )}
      <Dialog open={Boolean(story)} onOpenChange={open=>{if(!open)setStoryId(null);}}>
        <DialogContent className="bb-story-dialog" onKeyDown={event=>{if(event.key==="ArrowLeft")moveStory(-1);if(event.key==="ArrowRight")moveStory(1);}}>
          <DialogTitle>Hall of Happiness</DialogTitle>
          <DialogDescription>Memories from your food court</DialogDescription>
          {story && <><div className="bb-story-progress" aria-label={`Story ${storyIndex+1} of ${photos.length}`}>{photos.map((photo,i)=><span key={photo.id} data-active={i===storyIndex}/>)}</div>
          <div className="bb-story-photo" key={story.id}>{story.imageUrl||story.thumbnailUrl ? <img src={story.imageUrl||story.thumbnailUrl} alt={storyTitle} onError={event=>{event.currentTarget.style.display="none";}}/> : null}</div>
          <div className="bb-story-copy"><strong>{storyTitle}</strong><span>{formatEventDate(story.eventDateTime)}</span></div>
          <div className="bb-story-nav"><button type="button" disabled={storyIndex===0} onClick={()=>moveStory(-1)}>Previous</button><span>{storyIndex+1} / {photos.length}</span><button type="button" disabled={storyIndex===photos.length-1} onClick={()=>moveStory(1)}>Next</button></div>
          <PhotoSafetyActions key={`${story.id}-${reporting}`} photo={story} initialStep={reporting ? "report" : "menu"} onDone={()=>setStoryId(null)}/></>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
